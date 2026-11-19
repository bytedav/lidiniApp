import express from 'express';
import {
  buildStoreContextFromFullStore,
  evaluateOfflineSchedule,
  generateOrderCode,
} from '../../chatbot/storeContext';
import { createEmptyCartState, runChatbotAiTurn } from '../../chatbot/aiEngine';
import { sanitizeAgentConfigBundle } from '../../chatbot/agentConfigTypes';
import { getAiProvider } from '../../chatbot/aiProvider';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { domainEventBus } from '../../core';
import {
  getAgentConfigForStore,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  listConversationsForStore,
  saveAgentConfigForStore,
} from './chatbotRepo';
import { simulateTurnRequestSchema } from './chatbotSchemas';
import { getPublicBaseUrl, type ChatbotRuntime } from './chatbotRuntime';

export function registerChatbotAgentConfigRoutes(router: express.Router, runtime: ChatbotRuntime) {
  const {
    prisma,
    fullStoreCache,
    getCachedFullStoreForChatbot,
    resolveAuthorizedStoreLite,
  } = runtime;

  router.get('/agent-config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const [bundle, fullStore, sellerCfg] = await Promise.all([
        getAgentConfigForStore(prisma, store.id, store.businessName),
        getCachedFullStoreForChatbot(store.id),
        getOrCreateChatbotConfig(prisma, store.id),
      ]);

      if (!bundle.publishedSnapshot && sellerCfg?.rules?.handoffWhenOccurs) {
        bundle.messages.pauseOnTransfer =
          sellerCfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
      }

      const ctx = fullStore ? buildStoreContextFromFullStore(fullStore, getPublicBaseUrl(req)) : null;
      return res.json({
        success: true,
        bundle,
        dbSummary: {
          productsCount: ctx?.products.length || 0,
          unavailableProductsCount: ctx?.unavailableProducts?.length || 0,
          categoriesCount: ctx?.allCategories?.length || ctx?.categories.length || 0,
          shippingZonesCount: ctx?.shippingZones.length || 0,
          paymentMethodsCount:
            (ctx?.paymentConfig?.manualMethods.length || 0) +
            (ctx?.paymentConfig?.onlinePaymentEnabled && ctx?.paymentConfig?.mercadoPagoConnected
              ? 1
              : 0),
          activePromotionsCount: ctx?.activePromotions?.length || 0,
          hasAiProvider: Boolean(getAiProvider()),
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error cargando configuración del Agente AI',
      });
    }
  });

  router.put('/agent-config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store, auth } = authCtx;
      const body = req.body || {};

      const bundle = await saveAgentConfigForStore(prisma, store.id, {
        storeName: store.businessName,
        patch: body.patch && typeof body.patch === 'object' ? body.patch : body,
        publish: Boolean(body.publish),
        publishedAt: typeof body.publishedAt === 'string' ? body.publishedAt : undefined,
      });

      if (body.publish) {
        fullStoreCache.delete(store.id);
        const updatedSellerCfg = await getOrCreateChatbotConfig(prisma, store.id);
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: updatedSellerCfg });
      }

      void domainEventBus.emit(
        'agent.config_changed',
        {
          storeId: store.id,
          scope: body.publish ? 'published' : 'draft',
          publishedAt: typeof body.publishedAt === 'string' ? body.publishedAt : null,
          actor: auth.user?.email || 'owner',
          changedAt: new Date().toISOString(),
        },
        'chatbot'
      );

      return res.json({ success: true, bundle });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando configuración del Agente AI',
      });
    }
  });

  router.post('/simulate', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const parsed = simulateTurnRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Ingresa un mensaje para simular' });
      }
      const body = parsed.data;
      const message = body.message;
      const mode: 'publicado' | 'borrador' = body.mode === 'borrador' ? 'borrador' : 'publicado';

      const [fullStore, storedBundle] = await Promise.all([
        getCachedFullStoreForChatbot(store.id),
        getAgentConfigForStore(prisma, store.id, store.businessName),
      ]);

      if (!fullStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      let effectiveBundle = storedBundle;
      if (mode === 'borrador' && body.draftOverride && typeof body.draftOverride === 'object') {
        effectiveBundle = sanitizeAgentConfigBundle(
          {
            ...storedBundle,
            ...body.draftOverride,
          },
          store.businessName
        );
      }

      const snapshot = getEffectivePublishedAgentSnapshot(
        effectiveBundle,
        store.businessName,
        mode
      );

      const baseUrl = getPublicBaseUrl(req);
      const ctx = buildStoreContextFromFullStore(fullStore, baseUrl, {
        agentConfig: snapshot,
        customerContext: body.customerName ? { name: String(body.customerName) } : null,
      });

      const offlineEval = evaluateOfflineSchedule(
        snapshot.messages,
        ctx.openStatus,
        ctx.businessHoursTimezone
      );

      if (offlineEval.isOffline && offlineEval.replyText) {
        return res.json({
          success: true,
          mode,
          replyText: offlineEval.replyText,
          nextState: body.conversationState || createEmptyCartState(),
          escalateToPersonal: false,
          activeNodeId: 'offline',
          activeNodeTitle: 'Fuera de horario',
          matchedSources: ['Mensajes: Fuera de horario'],
          dbSummary: {
            productsCount: ctx.products.length,
            shippingZonesCount: ctx.shippingZones.length,
            paymentMethodsCount: ctx.paymentConfig?.manualMethods.length || 0,
            activePromotionsCount: ctx.activePromotions?.length || 0,
          },
        });
      }

      const recentHistory = Array.isArray(body.recentHistory)
        ? body.recentHistory
            .filter((m: any) => m && typeof m.text === 'string')
            .slice(-10)
            .map((m: any) => ({ sender: String(m.sender || 'customer'), text: String(m.text) }))
        : [];

      const turn = await runChatbotAiTurn({
        message,
        customerPhone: 'simulador-web',
        customerName:
          typeof body.customerName === 'string' ? body.customerName : 'Cliente de prueba',
        rawState: body.conversationState || createEmptyCartState(),
        ctx,
        recentHistory,
        isFirstMessageEver: recentHistory.length === 0,
        lookupOrderStatus: async (code) => ({
          found: false,
          requestedOrderCode: code || null,
          order: null,
        }),
      });

      let replyText = turn.replyText;
      if (turn.createOrderPayload) {
        const fakeCode = generateOrderCode(ctx.businessName);
        replyText = `✅ ¡Pedido simulado listo! (Código de ejemplo *#${fakeCode}*) para *${ctx.businessName}* por ${ctx.currencySymbol}${turn.createOrderPayload.amount}.`;
      } else if (!replyText.trim() && turn.escalateToPersonal) {
        replyText =
          snapshot.messages.transferMessage?.trim() ||
          '(La conversación se derivaría a un asesor humano en tu bandeja).';
      } else if (!replyText.trim()) {
        replyText =
          'No identifiqué una consulta de tienda en ese mensaje. Prueba preguntar por un producto, precio, envío, método de pago o una FAQ cargada.';
      }

      return res.json({
        success: true,
        mode,
        replyText,
        nextState: turn.nextState,
        escalateToPersonal: Boolean(turn.escalateToPersonal),
        activeNodeId: turn.activeNodeId || 'asesoria',
        activeNodeTitle: turn.activeNodeTitle || 'Asesoría',
        matchedSources: turn.matchedSources || ['Base de datos de la tienda'],
        dbSummary: {
          productsCount: ctx.products.length,
          shippingZonesCount: ctx.shippingZones.length,
          paymentMethodsCount: ctx.paymentConfig?.manualMethods.length || 0,
          activePromotionsCount: ctx.activePromotions?.length || 0,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error ejecutando simulación',
      });
    }
  });

  router.get('/reminders-preview', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const [bundle, conversations] = await Promise.all([
        getAgentConfigForStore(prisma, store.id, store.businessName),
        listConversationsForStore(prisma, store.id),
      ]);
      const snap = getEffectivePublishedAgentSnapshot(bundle, store.businessName, 'publicado');
      const now = Date.now();
      const activeRules = (snap.reminders.rules || []).filter((r) => r.enabled);
      const candidates =
        !snap.reminders.enabled || activeRules.length === 0
          ? []
          : conversations
              .filter((c) => c.mode === 'IA' && !c.completed && !c.unsubscribed)
              .filter((c) => {
                const lastAt = new Date(c.lastMessageAt).getTime();
                const idleMin = Math.floor((now - lastAt) / 60000);
                return activeRules.some((r) => idleMin >= r.delayMinutes);
              })
              .slice(0, 20)
              .map((c) => ({
                conversationId: c.id,
                customerName: c.customerName || c.customerPhone,
                lastMessageAt: c.lastMessageAt,
              }));
      return res.json({
        success: true,
        enabled: snap.reminders.enabled,
        activeRulesCount: activeRules.length,
        candidates,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error evaluando recordatorios',
      });
    }
  });
}
