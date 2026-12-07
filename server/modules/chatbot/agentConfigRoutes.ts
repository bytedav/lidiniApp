import express from 'express';
import {
  buildStoreContextFromFullStore,
  evaluateOfflineSchedule,
  generateOrderCode,
  interpolateStoreTemplateVars,
  invalidateStoreContextCache,
} from '../../chatbot/storeContext';
import {
  createEmptyCartState,
  extractFirstJsonObject,
  formatConfiguredOnlinePaymentMessage,
  generateAiReminderMessage,
  runChatbotAiTurn,
} from '../../chatbot/aiEngine';
import { sanitizeAgentConfigBundle } from '../../chatbot/agentConfigTypes';
import { getAiProvider, getAiRequestOptions } from '../../chatbot/aiProvider';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { domainEventBus, sendWithConditionalEtag } from '../../core';
import {
  appendCopilotMessageForStore,
  createCopilotSessionForStore,
  getAgentConfigForStore,
  getConversationById,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  listConversationsForStore,
  listCopilotSessionsForStore,
  markCopilotMessageAppliedForStore,
  saveAgentConfigForStore,
  updateCopilotAuthorizationForStore,
  updateSellerConfig,
} from './chatbotRepo';
import { generateReminderRequestSchema, simulateTurnRequestSchema } from './chatbotSchemas';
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
        getAgentConfigForStore(prisma, store.id, store.businessName, store.username),
        getCachedFullStoreForChatbot(store.id),
        getOrCreateChatbotConfig(prisma, store.id),
      ]);

      if (!bundle.publishedSnapshot && sellerCfg?.rules?.handoffWhenOccurs) {
        bundle.messages.pauseOnTransfer =
          sellerCfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
      }

      const ctx = fullStore ? buildStoreContextFromFullStore(fullStore, getPublicBaseUrl(req)) : null;
      return sendWithConditionalEtag(
        req,
        res,
        {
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
        },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error cargando configuración del Agente AI',
      });
    }
  });

  router.put('/agent-config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store, auth } = authCtx;
      const body = req.body || {};

      const rawPatch = body.patch && typeof body.patch === 'object' ? body.patch : body;
      const bundle = await saveAgentConfigForStore(prisma, store.id, {
        storeName: store.businessName,
        storeSlug: store.username,
        patch: rawPatch,
        publish: Boolean(body.publish),
        publishedAt: typeof body.publishedAt === 'string' ? body.publishedAt : undefined,
      });

      if (body.publish) {
        if (typeof rawPatch?.messages?.pauseOnTransfer === 'boolean') {
          await updateSellerConfig(prisma, store.id, {
            rules: {
              handoffWhenOccurs: rawPatch.messages.pauseOnTransfer
                ? 'El vendedor se pausa'
                : 'No se pausa por este motivo',
            },
          }).catch(() => {});
        }
        fullStoreCache.delete(store.id);
        invalidateStoreContextCache(store.id);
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
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;
      const parsed = simulateTurnRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Ingresa un mensaje para simular' });
      }
      const body = parsed.data;
      const message = body.message;
      const mode: 'publicado' | 'borrador' = body.mode === 'borrador' ? 'borrador' : 'publicado';

      const [fullStore, storedBundle, sellerCfg] = await Promise.all([
        getCachedFullStoreForChatbot(store.id),
        getAgentConfigForStore(prisma, store.id, store.businessName, store.username),
        getOrCreateChatbotConfig(prisma, store.id),
      ]);

      if (!fullStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      const isSellerGloballyPaused = !sellerCfg.sellerActive || !sellerCfg.isEnabled;
      const isWhatsappChannelPaused = !sellerCfg.channels.whatsapp;
      if (mode === 'publicado' && (isSellerGloballyPaused || isWhatsappChannelPaused)) {
        return res.json({
          success: true,
          mode,
          sellerPaused: true,
          sellerActive: sellerCfg.sellerActive,
          channelWhatsappEnabled: sellerCfg.channels.whatsapp,
          pausedBlocked: true,
          replyText: isSellerGloballyPaused
            ? 'El vendedor IA está pausado globalmente en este momento. Actívalo para que vuelva a responder a tus clientes.'
            : 'El canal de WhatsApp está pausado en este momento. Actívalo para que tu vendedor vuelva a responder por WhatsApp.',
          mediaAttachments: [],
          skippedAsPersonal: false,
          nextState: body.conversationState || createEmptyCartState(),
          escalateToPersonal: false,
          matchedSources: [isSellerGloballyPaused ? 'Estado: Vendedor pausado' : 'Canal WhatsApp pausado'],
        });
      }

      let effectiveBundle = storedBundle;
      if (mode === 'borrador' && body.draftOverride && typeof body.draftOverride === 'object') {
        effectiveBundle = sanitizeAgentConfigBundle(
          {
            ...storedBundle,
            ...body.draftOverride,
          },
          store.businessName,
          store.username
        );
      }

      const rawSnapshot = getEffectivePublishedAgentSnapshot(
        effectiveBundle,
        store.businessName,
        mode,
        store.username
      );
      const snapshot =
        mode === 'borrador' && rawSnapshot.visualCatalog?.draftItems
          ? {
              ...rawSnapshot,
              visualCatalog: {
                ...rawSnapshot.visualCatalog,
                publishedItems: rawSnapshot.visualCatalog.draftItems,
              },
            }
          : rawSnapshot;

      const baseUrl = getPublicBaseUrl(req);
      const ctx = buildStoreContextFromFullStore(fullStore, baseUrl, {
        agentConfig: snapshot,
        customerContext: body.customerName ? { name: String(body.customerName) } : null,
      });

      const offlineEval = evaluateOfflineSchedule(
        snapshot.messages,
        ctx.openStatus,
        ctx.businessHoursTimezone,
        {
          businessName: ctx.businessName,
          sellerName: snapshot.personality?.sellerName,
          customerName: typeof body.customerName === 'string' ? body.customerName : null,
          useCustomerName: snapshot.personality?.useCustomerName,
        }
      );

      if (offlineEval.isOffline && offlineEval.replyText) {
        return res.json({
          success: true,
          mode,
          sellerPaused: isSellerGloballyPaused || isWhatsappChannelPaused,
          sellerActive: sellerCfg.sellerActive,
          channelWhatsappEnabled: sellerCfg.channels.whatsapp,
          replyText: offlineEval.replyText,
          mediaAttachments: [],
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

      if (turn.aiError) {
        return res.status(503).json({
          success: false,
          code: turn.aiError,
          error:
            turn.aiError === 'AI_NOT_CONFIGURED'
              ? 'La IA no está configurada en el servidor (falta AI_API_KEY o AI_MODEL). Configúrala para probar respuestas reales.'
              : 'El proveedor de IA no pudo generar una respuesta en este momento. Intenta nuevamente.',
        });
      }

      let replyText = turn.replyText;
      let replyMessages = turn.replyMessages ? [...turn.replyMessages] : replyText.trim() ? [replyText.trim()] : [];
      let outboundMessages = turn.outboundMessages ? [...turn.outboundMessages] : [];
      if (turn.createOrderPayload) {
        const fakeCode = generateOrderCode(ctx.businessName);
        const aiIntro = replyText?.trim();
        const isMpSimOrder =
          /mercado\s*pago/i.test(String(turn.createOrderPayload.paymentMethod || '')) &&
          Boolean(ctx.paymentConfig?.onlinePaymentEnabled);
        const simSuffix = `📋 *(Simulación — pedido de ejemplo #${fakeCode} por ${ctx.currencySymbol}${turn.createOrderPayload.amount})*`;
        const mpSimPaymentMsg = isMpSimOrder
          ? formatConfiguredOnlinePaymentMessage({
              configuredInstructions: snapshot.messages?.onlinePaymentInstructions,
              checkoutUrl: `https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=simulacion-${fakeCode}`,
              ctx,
              customerName:
                turn.createOrderPayload.customerName ||
                (typeof body.customerName === 'string' ? body.customerName : null),
              orderId: fakeCode,
              amountFormatted: `${ctx.currencySymbol} ${Number(turn.createOrderPayload.amount || 0).toFixed(2)}`,
            })
          : '';
        const introWithSuffix = aiIntro ? `${aiIntro}\n\n${simSuffix}` : simSuffix;
        replyText = mpSimPaymentMsg
          ? `${introWithSuffix}\n\n${mpSimPaymentMsg}`
          : introWithSuffix;
        replyMessages = mpSimPaymentMsg ? [introWithSuffix, mpSimPaymentMsg] : [introWithSuffix];
        if (outboundMessages.length > 0) {
          const lastIdx = outboundMessages.length - 1;
          outboundMessages[lastIdx] = {
            ...outboundMessages[lastIdx],
            text: outboundMessages[lastIdx].text
              ? `${outboundMessages[lastIdx].text}\n\n${simSuffix}`
              : simSuffix,
          };
          if (mpSimPaymentMsg) {
            outboundMessages.push({ text: mpSimPaymentMsg });
          }
        } else {
          outboundMessages = replyMessages.map((t) => ({ text: t }));
        }
      } else if (!replyText.trim() && turn.escalateToPersonal) {
        const rawTransfer = snapshot.messages.transferMessage?.trim();
        replyText = rawTransfer
          ? interpolateStoreTemplateVars(rawTransfer, {
              businessName: ctx.businessName,
              sellerName: snapshot.personality?.sellerName,
              customerName: typeof body.customerName === 'string' ? body.customerName : null,
              useCustomerName: snapshot.personality?.useCustomerName,
            })
          : '(La conversación se derivaría a un asesor humano en tu bandeja).';
        replyMessages = [replyText];
        outboundMessages = [{ text: replyText }];
      }

      const activeFlowNodes = (snapshot.flows?.nodes || []).filter(
        (n: any) => n && n.isActive !== false && n.active !== false && n.id !== 'start' && n.uiKind !== 'start'
      );
      const fallbackNode = activeFlowNodes[0];

      const hasOutboundMedia = Boolean(turn.outboundMedia && turn.outboundMedia.length > 0);
      const hasOutboundMessages = outboundMessages.length > 0;
      const antiSpamActive = snapshot.messages?.antiSpamEnabled !== false;
      return res.json({
        success: true,
        mode,
        sellerPaused: isSellerGloballyPaused || isWhatsappChannelPaused,
        sellerActive: sellerCfg.sellerActive,
        channelWhatsappEnabled: sellerCfg.channels.whatsapp,
        replyText,
        replyMessages,
        outboundMessages,
        mediaAttachments: turn.outboundMedia || [],
        skippedAsPersonal:
          antiSpamActive &&
          !replyText.trim() &&
          !hasOutboundMedia &&
          !hasOutboundMessages &&
          !turn.createOrderPayload &&
          !turn.escalateToPersonal,
        nextState: turn.nextState,
        escalateToPersonal: Boolean(turn.escalateToPersonal),
        activeNodeId: turn.activeNodeId || fallbackNode?.id || '',
        activeNodeTitle: turn.activeNodeTitle || fallbackNode?.title || 'Asistente',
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

  router.post('/flows/copilot', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;
      const body = req.body || {};
      const prompt = String(body.prompt || '').trim();
      if (!prompt) {
        return res.status(400).json({ success: false, error: 'Escribe una instrucción para el Copiloto.' });
      }

      const provider = getAiProvider();
      if (!provider) {
        return res.status(503).json({
          success: false,
          code: 'AI_NOT_CONFIGURED',
          error:
            'La IA no está configurada en el servidor (falta AI_API_KEY o AI_MODEL) para usar el Copiloto.',
        });
      }

      const copilotSchema = {
        type: 'object',
        properties: {
          replyText: { type: 'string' },
          operations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                action: {
                  type: 'string',
                  enum: ['add_node', 'update_node', 'toggle_node', 'delete_node', 'add_edge'],
                },
                nodeId: { type: 'string' },
                targetTitleHint: { type: 'string' },
                isActive: { type: 'boolean' },
                connectAfterNodeId: { type: 'string' },
                title: { type: 'string' },
                subtitle: { type: 'string' },
                uiKind: { type: 'string', enum: ['greeting', 'flow', 'handoff'] },
                promptText: { type: 'string' },
                stepsInstructions: { type: 'string' },
                additionalInstructions: { type: 'string' },
                messages: { type: 'array', items: { type: 'string' } },
                accessibleFromAnywhere: { type: 'boolean' },
                structuredSlots: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      type: { type: 'string' },
                      required: { type: 'boolean' },
                      description: { type: 'string' },
                    },
                    required: ['name'],
                    additionalProperties: false,
                  },
                },
                autoRules: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      when: { type: 'string' },
                      action: { type: 'string', enum: ['send_product', 'send_category', 'other'] },
                      productId: { type: 'string' },
                      categoryName: { type: 'string' },
                      customInstruction: { type: 'string' },
                    },
                    required: ['when', 'action'],
                    additionalProperties: false,
                  },
                },
                productPresentation: {
                  type: 'object',
                  properties: {
                    presentationMode: {
                      type: 'string',
                      enum: ['detalle', 'solo_cierre', 'sin_texto_final'],
                    },
                    photoCaptionMode: {
                      type: 'string',
                      enum: ['nombre_precio', 'solo_nombre', 'sin_texto'],
                    },
                    minPhotos: { type: 'number' },
                    maxPhotos: { type: 'number' },
                  },
                  additionalProperties: false,
                },
                edgeFrom: { type: 'string' },
                edgeTo: { type: 'string' },
                edgeCondition: { type: 'string' },
                edgeConditionType: {
                  type: 'string',
                  enum: ['ai_conversation', 'all_instructions', 'structured_conditions'],
                },
                autoSkipMatch: { type: 'string', enum: ['all', 'any'] },
                autoSkipRules: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      kind: {
                        type: 'string',
                        enum: ['tools_used', 'required_fields_filled'],
                      },
                      tools: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['kind'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['action'],
              additionalProperties: false,
            },
          },
        },
        required: ['replyText', 'operations'],
        additionalProperties: false,
      };

      const systemPrompt = [
        `Eres el Copiloto de edición de flujos conversacionales para la tienda "${store.businessName}".`,
        `El comerciante te pedirá en español crear, editar, activar, desactivar, agregar mensajes/datos/reglas automáticas/pasos o conectar rutas en su flujo del Agente AI.`,
        `Analiza los nodos y transiciones actuales provistos en el JSON del usuario y genera un resumen claro en "replyText" más la lista exacta de "operations" para aplicar en el flujo.`,
        `Reglas:`,
        `- Usa los "id" reales de nodos existentes en "nodeId" cuando edites, actives/desactives o elimines un nodo existente.`,
        `- Para "add_node", incluye "title", "subtitle", "uiKind" ("greeting" | "flow" | "handoff"), "promptText", opcionalmente "stepsInstructions", "additionalInstructions", "messages", "accessibleFromAnywhere", "structuredSlots", "autoRules", "productPresentation" y "connectAfterNodeId" si corresponde.`,
        `- Para "update_node", incluye "nodeId" y SOLO los campos a modificar o enriquecer.`,
        `- Para "add_edge", usa "edgeTo": "__end__" si la ruta debe terminar la conversación.`,
        `- Si la solicitud es ambigua o es solo una pregunta sin cambios al flujo, devuelve "operations": [] y responde útilmente en "replyText".`,
        `Responde ÚNICAMENTE con JSON válido cumpliendo el schema:`,
        JSON.stringify(copilotSchema),
      ].join('\n');

      const userPayload = {
        storeName: store.businessName,
        flows: body.flows || null,
        personality: body.personality || null,
        recentHistory: Array.isArray(body.recentHistory) ? body.recentHistory.slice(-6) : [],
        instruction: prompt,
      };

      const raw = await provider.completeJson(
        {
          system: systemPrompt,
          user: `DATOS DEL FLUJO E INSTRUCCIÓN:\n${JSON.stringify(userPayload)}`,
          jsonSchema: copilotSchema,
        },
        getAiRequestOptions()
      );

      const parsed = extractFirstJsonObject(raw);
      if (!parsed || typeof parsed.replyText !== 'string') {
        return res.status(502).json({
          success: false,
          code: 'AI_PROVIDER_ERROR',
          error: 'El proveedor de IA devolvió una respuesta inválida para el Copiloto.',
        });
      }

      const ops = Array.isArray(parsed.operations) ? parsed.operations : [];
      const suggestedProductIds = Array.isArray(body.suggestedProductIds)
        ? body.suggestedProductIds.map(String)
        : [];
      let persistedSessionId: string | null = typeof body.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim()
        : null;
      let userMessageId: string | null = null;
      let mayaMessageId: string | null = null;

      if (persistedSessionId) {
        const uRes = await appendCopilotMessageForStore(prisma, store.id, persistedSessionId, {
          role: 'user',
          text: prompt,
          timeLabel: typeof body.timeLabel === 'string' ? body.timeLabel : '',
        }).catch(() => null);
        if (uRes) {
          const activeSid: string = uRes.sessionId;
          persistedSessionId = activeSid;
          userMessageId = uRes.messageId;
          const mRes = await appendCopilotMessageForStore(prisma, store.id, activeSid, {
            role: 'maya',
            text: parsed.replyText,
            timeLabel: typeof body.timeLabel === 'string' ? body.timeLabel : '',
            appliedSummary: body.autoApplied && ops.length > 0 ? 'Cambios aplicados automáticamente' : null,
            pendingOperations: body.autoApplied ? null : ops.length > 0 ? ops : null,
            suggestedProductIds,
          }).catch(() => null);
          if (mRes) mayaMessageId = mRes.messageId;
        }
      }

      return res.json({
        success: true,
        replyText: parsed.replyText,
        operations: ops,
        ...(persistedSessionId ? { sessionId: persistedSessionId, userMessageId, mayaMessageId } : {}),
      });
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      const isProviderFailure = /\b(?:HTTP\s*\d{3}|TIMEOUT|NETWORK_ERROR|AI provider)\b/i.test(errMsg);
      return res.status(isProviderFailure ? 503 : 500).json({
        success: false,
        code: 'AI_PROVIDER_ERROR',
        error: isProviderFailure
          ? 'El proveedor de IA no pudo responder en este momento. Intenta nuevamente.'
          : errMsg || 'Error ejecutando Copiloto de Flujos',
      });
    }
  });

  router.get('/flows/copilot/sessions', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const sessions = await listCopilotSessionsForStore(prisma, authCtx.store.id);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, sessions },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error cargando historial de Copiloto',
      });
    }
  });

  router.post('/flows/copilot/sessions', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const title = typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 80)
        : 'Nueva conversación';
      const session = await createCopilotSessionForStore(prisma, authCtx.store.id, title);
      return res.json({ success: true, session });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error creando conversación de Copiloto',
      });
    }
  });

  router.patch('/flows/copilot/sessions/:sessionId/messages/:messageId/applied', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const appliedSummary = String(req.body?.appliedSummary || 'Aplicado al flujo').slice(0, 200);
      const updated = await markCopilotMessageAppliedForStore(
        prisma,
        authCtx.store.id,
        req.params.sessionId,
        req.params.messageId,
        appliedSummary
      );
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Mensaje de Copiloto no encontrado' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error actualizando mensaje de Copiloto',
      });
    }
  });

  router.patch('/flows/copilot/auth', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const enabled = Boolean(req.body?.enabled);
      const result = await updateCopilotAuthorizationForStore(
        prisma,
        authCtx.store.id,
        enabled,
        authCtx.store.businessName
      );
      return res.json({ success: true, ...result });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error actualizando autorización de Maya',
      });
    }
  });

  router.post('/reminders/generate-message', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;
      const parsed = generateReminderRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'Parámetros inválidos para generar el recordatorio con IA.',
        });
      }
      const body = parsed.data;

      const [fullStore, storedBundle] = await Promise.all([
        getCachedFullStoreForChatbot(store.id),
        getAgentConfigForStore(prisma, store.id, store.businessName, store.username),
      ]);

      if (!fullStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      let effectiveBundle = storedBundle;
      if (body.draftOverride && typeof body.draftOverride === 'object') {
        effectiveBundle = sanitizeAgentConfigBundle(
          {
            ...storedBundle,
            ...body.draftOverride,
          },
          store.businessName,
          store.username
        );
      }

      const snapshot = getEffectivePublishedAgentSnapshot(
        effectiveBundle,
        store.businessName,
        'borrador',
        store.username
      );

      let recentHistory = body.recentHistory || [];
      let customerName = body.customerName || null;

      if (body.conversationId) {
        const conv = await getConversationById(prisma, body.conversationId);
        if (!conv || conv.storeId !== store.id) {
          return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
        }
        customerName = customerName || conv.customerName || null;
        if (recentHistory.length === 0 && Array.isArray(conv.messages)) {
          recentHistory = conv.messages.slice(-10).map((m) => ({
            sender: m.sender,
            text: m.text,
          }));
        }
      }

      const ctx = buildStoreContextFromFullStore(fullStore, getPublicBaseUrl(req), {
        agentConfig: snapshot,
        customerContext: customerName ? { name: customerName } : null,
      });

      const result = await generateAiReminderMessage({
        ctx,
        temperature: body.temperature,
        stepKey: body.stepKey,
        sellerWrites: body.sellerWrites,
        writingStyle: body.writingStyle,
        fixedMessage: body.fixedMessage,
        sendCases: body.sendCases,
        customRules: body.customRules?.map((cr) => ({
          when: cr.when,
          whatToDo: cr.whatToDo,
        })),
        attachmentName: body.attachmentName,
        scenarioKey: body.scenarioKey,
        recentHistory,
        customerName,
        mode: body.mode,
      });

      if (result.aiError) {
        return res.status(result.aiError === 'AI_NOT_CONFIGURED' ? 503 : 502).json({
          success: false,
          code: result.aiError,
          error:
            result.aiError === 'AI_NOT_CONFIGURED'
              ? 'La IA no está configurada en el servidor (falta AI_API_KEY o AI_MODEL). Configúrala para generar recordatorios con IA.'
              : 'El proveedor de IA no pudo generar el recordatorio en este momento. Intenta nuevamente.',
        });
      }

      return res.json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error generando recordatorio con IA',
      });
    }
  });

  router.get('/reminders-preview', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;
      const [bundle, conversations, sellerCfg] = await Promise.all([
        getAgentConfigForStore(prisma, store.id, store.businessName, store.username),
        listConversationsForStore(prisma, store.id),
        getOrCreateChatbotConfig(prisma, store.id),
      ]);
      const sellerPaused =
        !sellerCfg.isEnabled || !sellerCfg.sellerActive || !sellerCfg.channels.whatsapp;
      const snap = getEffectivePublishedAgentSnapshot(
        bundle,
        store.businessName,
        'publicado',
        store.username
      );
      const now = Date.now();
      const activeRules = (snap.reminders.rules || []).filter((r) => r.enabled);
      const mapLeadTempKey = (raw?: string | null): 'frio' | 'tibio' | 'caliente' => {
        const up = String(raw || '').toUpperCase();
        if (up === 'FRIO') return 'frio';
        if (up === 'TIBIO') return 'tibio';
        return 'caliente';
      };

      const candidates =
        sellerPaused || !snap.reminders.enabled || activeRules.length === 0
          ? []
          : conversations
              .filter(
                (c) =>
                  c.mode === 'IA' &&
                  !c.completed &&
                  !c.unsubscribed &&
                  !isPhoneExcludedFromBot(sellerCfg.excludedPhones, c.customerPhone, c.realPhone)
              )
              .filter((c) => {
                const lastAt = new Date(c.lastMessageAt).getTime();
                const idleMin = Math.floor((now - lastAt) / 60000);
                const convTemp = mapLeadTempKey(c.leadTemperature);
                return activeRules.some(
                  (r) => (!r.temperature || r.temperature === convTemp) && idleMin >= r.delayMinutes
                );
              })
              .slice(0, 20)
              .map((c) => ({
                conversationId: c.id,
                customerName: c.customerName || c.customerPhone,
                leadTemperature: c.leadTemperature || null,
                lastMessageAt: c.lastMessageAt,
              }));
      return sendWithConditionalEtag(
        req,
        res,
        {
          success: true,
          enabled: snap.reminders.enabled,
          sellerPaused,
          activeRulesCount: activeRules.length,
          candidates,
        },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error evaluando recordatorios',
      });
    }
  });
}
