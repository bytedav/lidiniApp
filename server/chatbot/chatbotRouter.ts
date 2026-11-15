import crypto from 'node:crypto';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import {
  getEvolutionConfig,
  normalizeEvolutionInstanceName,
  normalizeWhatsappNumber,
  createOrFetchEvolutionInstance,
  connectEvolutionInstance,
  getEvolutionConnectionState,
  findEvolutionGoInstance,
  setEvolutionWebhook,
  logoutEvolutionInstance,
  sendEvolutionTextMessage,
  extractQrFromPayload,
} from './evolutionClient';
import {
  buildStoreContextFromFullStore,
  generateOrderCode,
} from './storeContext';
import {
  createEmptyCartState,
  runChatbotAiTurn,
} from './aiEngine';
import { getAiProvider } from './aiProvider';
import {
  ChatbotConfigRecord,
  ChatbotConversationRecord,
  appendChatMessage,
  createChatbotPaymentRequest,
  getConversationById,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isServiceActiveNow,
  listAllChatbotPaymentRequestsForAdmin,
  listConversationsForStore,
  listPaymentRequestsForStore,
  reviewChatbotPaymentRequest,
  updateChatbotConfig,
  updateConversation,
  updateMessageDeliveryStatusByExternalId,
} from './chatbotStoreRepo';

export interface ChatbotRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getVerifiedAdminUser: (req: express.Request, res: express.Response) => Promise<any>;
  isStoreOwnerOrAdmin: (auth: any, ownerUserId?: string | null) => boolean;
  fetchFullStoreBySlug: (slugOrId: string) => Promise<any>;
  fetchFullStoreByOwner: (userId: string, cleanEmail: string, extraUserId?: string) => Promise<any>;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MAX_MESSAGES_PER_MINUTE = 20;

const STATUS_WA_TEMPLATES: Record<string, (storeName: string) => string> = {
  Confirmado: (t) => `${t} confirmó tu pedido. Te avisaremos por aquí cuando salga.`,
  Enviado: () => '¡Tu pedido está en camino!',
  Entregado: () => 'Tu pedido fue entregado. ¡Gracias por tu compra!',
  Rechazado: () => 'Tu pedido fue rechazado por la tienda. Escríbenos por aquí si quieres saber más.',
  Cancelado: () => 'Tu pedido fue cancelado. Escríbenos por aquí ante cualquier duda.',
};

function getPublicBaseUrl(req?: express.Request): string {
  const configured = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    if (host) return `${proto}://${host}`;
  }
  return 'https://lidini.com';
}

function isUnreachableWebhookHost(host: string): boolean {
  const cleanHost = host.toLowerCase().split(':')[0];
  if (!cleanHost) return true;
  if (
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1' ||
    cleanHost === '0.0.0.0' ||
    cleanHost === '::1'
  ) {
    return true;
  }
  if (cleanHost.startsWith('ais-dev-') && cleanHost.endsWith('.run.app')) {
    return true;
  }
  return false;
}

function resolveWebhookBaseUrl(req?: express.Request): {
  baseUrl: string;
  isReachable: boolean;
} {
  const explicit = (
    process.env.CHATBOT_WEBHOOK_URL ||
    process.env.WEBHOOK_BASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (explicit) {
    return { baseUrl: explicit, isReachable: true };
  }

  if (req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (host && !isUnreachableWebhookHost(host)) {
      return { baseUrl: `${proto}://${host}`, isReachable: true };
    }
  }

  return { baseUrl: getPublicBaseUrl(req), isReachable: false };
}

function buildWebhookUrl(storeId: string, req?: express.Request): {
  webhookUrl: string;
  isReachable: boolean;
} {
  const { baseUrl, isReachable } = resolveWebhookBaseUrl(req);
  const base = `${baseUrl}/api/chatbot/webhook/${encodeURIComponent(storeId)}`;
  const secret = getEvolutionConfig().webhookSecret;
  return {
    webhookUrl: secret ? `${base}?secret=${encodeURIComponent(secret)}` : base,
    isReachable,
  };
}

async function sendDisconnectSingleAlert(
  prisma: PrismaClient,
  store: { id: string; businessName: string; personalPhone?: string | null; whatsappNumber?: string | null },
  cfg: ChatbotConfigRecord
): Promise<void> {
  if (cfg.disconnectNotifiedAt) return; // Already sent once for this disconnection
  await updateChatbotConfig(prisma, store.id, {
    disconnectNotifiedAt: new Date(),
  });

  const alertInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
  const targetPhone = normalizeWhatsappNumber(store.personalPhone || store.whatsappNumber || '');
  if (alertInstance && targetPhone) {
    const text = `⚠️ Aviso de LIDINI: El WhatsApp del chatbot de *${store.businessName}* se desconectó y el bot dejó de responder. Ingresa a la pestaña Chatbot de tu panel y vuelve a escanear el código QR para reconectarlo.`;
    await sendEvolutionTextMessage(alertInstance, targetPhone, text).catch(() => {});
  }
}

export function createChatbotModule(deps: ChatbotRouterDeps) {
  // Inicializa la configuración de IA una sola vez al arrancar (emite un único warn si falta)
  getAiProvider();
  const router = express.Router();
  const adminRouter = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getVerifiedAdminUser,
    isStoreOwnerOrAdmin,
    fetchFullStoreBySlug,
    fetchFullStoreByOwner,
  } = deps;

  async function resolveAuthorizedStore(req: express.Request, res: express.Response) {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      return null;
    }

    const slugOrId = String(
      req.query.storeSlug || req.body?.storeSlug || req.query.storeId || req.body?.storeId || ''
    ).trim();

    let fullStore = slugOrId ? await fetchFullStoreBySlug(slugOrId) : null;
    if (!fullStore) {
      const cleanEmail = String(auth.user.email || '').toLowerCase().trim();
      fullStore = await fetchFullStoreByOwner(auth.user.id, cleanEmail, auth.dbUser?.id);
    }

    if (!fullStore) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }

    if (!isStoreOwnerOrAdmin(auth, fullStore.userId)) {
      res.status(403).json({ success: false, error: 'Acceso denegado' });
      return null;
    }

    return { auth, fullStore };
  }

  async function processIncomingCustomerMessage(params: {
    storeId: string;
    fullStore: any;
    customerPhone: string;
    customerName?: string | null;
    text: string;
    isUnsupportedMedia?: boolean;
    messageTimestampMs?: number | null;
    externalMessageId?: string | null;
    isSimulated?: boolean;
    baseUrl?: string;
  }): Promise<{
    conversation: ChatbotConversationRecord;
    botReplied: boolean;
    botReplyText?: string;
    createdOrderId?: string;
  }> {
    const {
      storeId,
      fullStore,
      customerPhone,
      customerName,
      text,
      isUnsupportedMedia,
      messageTimestampMs,
      externalMessageId,
      isSimulated,
      baseUrl,
    } = params;

    const cfg = await getOrCreateChatbotConfig(prisma, storeId);
    const { conversation: initialConv, isNew } = await getOrCreateConversation(
      prisma,
      storeId,
      customerPhone,
      customerName
    );
    let conv = initialConv;

    // Save incoming message to inbox first (deduplicates via @@unique([conversationId, externalMessageId]) -> P2002)
    const savedIncoming = await appendChatMessage(prisma, {
      conversationId: conv.id,
      sender: 'client',
      text: isUnsupportedMedia ? '[Archivo multimedia / audio / sticker recibido]' : text,
      externalMessageId: externalMessageId || null,
      deliveryStatus: 'delivered',
      incrementUnread: true,
    });

    if (!savedIncoming) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: false };
    }

    // If conversation was COMPLETADO, any new incoming client message reopens it strictly in IA mode
    let reopenedFromCompleted = false;
    if (conv.completed) {
      reopenedFromCompleted = true;
      conv =
        (await updateConversation(prisma, conv.id, {
          completed: false,
          mode: 'IA',
          cartData: createEmptyCartState(),
          cartUpdatedAt: null,
        })) || conv;
    }

    if (customerName && (!conv.customerName || conv.customerName === 'Cliente de prueba')) {
      await updateConversation(prisma, conv.id, { customerName });
    }

    // Protection 1: Stale message (>10 minutes old) -> save in inbox, do NOT auto-reply
    if (messageTimestampMs && Date.now() - messageTimestampMs > TEN_MINUTES_MS) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: false };
    }

    // Only auto-reply if mode is IA, service is active (trial or paid), and (connected OR simulator)
    const serviceActive = isServiceActiveNow(cfg);
    const canAutoReply =
      conv.mode === 'IA' &&
      serviceActive &&
      (isSimulated || cfg.connectionStatus === 'connected');

    if (!canAutoReply) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: false };
    }

    // Protection 2: Rate limit (>20 messages per minute)
    const now = new Date();
    if (conv.rateLimitBlockedUntil && new Date(conv.rateLimitBlockedUntil).getTime() > now.getTime()) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: false };
    }
    const winStartMs = conv.rateLimitWindowStart ? new Date(conv.rateLimitWindowStart).getTime() : 0;
    let nextCount = 1;
    let nextWindowStart = now;
    if (winStartMs && now.getTime() - winStartMs < ONE_MINUTE_MS) {
      nextCount = (conv.rateLimitCount || 0) + 1;
      nextWindowStart = new Date(winStartMs);
    }
    if (nextCount > MAX_MESSAGES_PER_MINUTE) {
      const blockedUntil = new Date(now.getTime() + FIVE_MINUTES_MS);
      await updateConversation(prisma, conv.id, {
        rateLimitWindowStart: nextWindowStart,
        rateLimitCount: nextCount,
        rateLimitBlockedUntil: blockedUntil,
      });
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: false };
    }
    await updateConversation(prisma, conv.id, {
      rateLimitWindowStart: nextWindowStart,
      rateLimitCount: nextCount,
      rateLimitBlockedUntil: null,
    });

    // Helper to send outbound bot reply via Evolution (when not simulated & connected) and persist in DB
    const dispatchBotReply = async (replyText: string) => {
      let extId: string | null = null;
      let deliveryStatus: 'sent' | 'failed' = 'sent';
      if (!isSimulated && cfg.evolutionInstanceName && cfg.connectionStatus === 'connected') {
        const sent = await sendEvolutionTextMessage(cfg.evolutionInstanceName, customerPhone, replyText);
        if (sent.ok) {
          extId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
          console.error('[Chatbot] Error enviando respuesta por WhatsApp:', sent.error);
        }
      }
      await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: replyText,
        externalMessageId: extId,
        deliveryStatus,
      });
    };

    // Unsupported media (audio, photo, sticker)
    if (isUnsupportedMedia) {
      const mediaReply =
        'Por ahora no puedo escuchar audios ni ver imágenes o stickers. ¿Me lo escribes en un mensaje de texto, por favor?';
      await dispatchBotReply(mediaReply);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: true, botReplyText: mediaReply };
    }

    // 24-hour cart expiry check
    let currentCartData = conv.cartData;
    if (
      conv.cartUpdatedAt &&
      Date.now() - new Date(conv.cartUpdatedAt).getTime() > TWENTY_FOUR_HOURS_MS
    ) {
      currentCartData = createEmptyCartState();
      await updateConversation(prisma, conv.id, {
        cartData: currentCartData,
        cartUpdatedAt: null,
      });
    }

    const enrichedStore = {
      ...fullStore,
      chatbotTrialActive: cfg.planStatus === 'trial',
    };
    const ctx = buildStoreContextFromFullStore(enrichedStore, baseUrl);

    const turn = await runChatbotAiTurn({
      message: text,
      customerPhone,
      rawState: currentCartData,
      ctx,
      recentHistory: conv.messages.map((m) => ({ sender: m.sender, text: m.text })),
      isFirstMessageEver: isNew || reopenedFromCompleted || conv.messages.length === 0,
    });

    if (turn.escalateToPersonal) {
      await updateConversation(prisma, conv.id, {
        mode: 'PERSONAL',
        cartData: turn.nextState,
      });
      await dispatchBotReply(turn.replyText);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: true, botReplyText: turn.replyText };
    }

    if (turn.createOrderPayload) {
      const payload = turn.createOrderPayload;
      const orderCode = generateOrderCode(ctx.businessName);
      let createdOrderId: string | undefined;

      try {
        if (process.env.DATABASE_URL) {
          const created = await prisma.order.create({
            data: {
              id: orderCode,
              storeId: ctx.storeId,
              amount: payload.amount,
              currency: payload.currency,
              status: 'Pendiente',
              customerName: payload.customerName,
              customerPhone: payload.customerPhone,
              paymentMethod: payload.paymentMethod,
              deliveryMethod: payload.deliveryMethod,
              shippingAddress: payload.shippingAddress,
              notes: payload.notes,
              additionalFieldValues: payload.additionalFieldValues || undefined,
              chatbotConversationId: conv.id,
              items: {
                create: payload.items.map((it) => ({
                  name: it.name,
                  price: it.price,
                  quantity: it.quantity,
                  productId: it.productId || null,
                  variantOptionIds: it.variantOptionIds || [],
                })),
              },
            },
          });
          createdOrderId = created.id;
        } else {
          createdOrderId = orderCode;
        }

        const appRoot = (baseUrl || getPublicBaseUrl()).replace(/\/+$/, '');
        const trackingLine = ctx.canSendTrackingLink
          ? `\n\nPuedes seguir el estado de tu pedido aquí:\n${appRoot}/?track=${encodeURIComponent(createdOrderId)}`
          : '';
        const mpLine = payload.hasMercadoPago
          ? `\n\n💳 Elegiste Mercado Pago: el equipo de ${ctx.businessName} te enviará el link de pago por este chat.`
          : '';

        const confirmMsg = `✅ ¡Pedido confirmado! Tu número de orden es *${createdOrderId}*. ${ctx.businessName} ya lo recibió y se contactará por aquí para coordinar. ¡Gracias!${mpLine}${trackingLine}`;

        await updateConversation(prisma, conv.id, {
          completed: true,
          unreadCount: 0,
          cartData: createEmptyCartState(),
          cartUpdatedAt: null,
        });
        await dispatchBotReply(confirmMsg);

        const updated = (await getConversationById(prisma, conv.id)) || conv;
        return {
          conversation: updated,
          botReplied: true,
          botReplyText: confirmMsg,
          createdOrderId,
        };
      } catch (err) {
        console.error('[Chatbot] Error guardando pedido:', err);
        const failMsg = `Tu pedido quedó pendiente de confirmación manual por un inconveniente técnico. Le aviso al equipo de ${ctx.businessName} para que te responda por aquí.`;
        await updateConversation(prisma, conv.id, { mode: 'PERSONAL' });
        await dispatchBotReply(failMsg);
        const updated = (await getConversationById(prisma, conv.id)) || conv;
        return { conversation: updated, botReplied: true, botReplyText: failMsg };
      }
    }

    // Persist updated cart & send bot reply
    await updateConversation(prisma, conv.id, {
      cartData: turn.nextState,
      cartUpdatedAt: turn.nextState.items.length > 0 ? new Date() : null,
    });
    await dispatchBotReply(turn.replyText);

    const updated = (await getConversationById(prisma, conv.id)) || conv;
    return { conversation: updated, botReplied: true, botReplyText: turn.replyText };
  }

  // ---------------------------------------------------------------------------
  // Store Owner Routes (/api/chatbot/*)
  // ---------------------------------------------------------------------------

  router.get('/status', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
      const evoCfg = getEvolutionConfig();

      // If Evolution is configured and instance exists, optionally check live connection state
      if (evoCfg.isConfigured && cfg.evolutionInstanceName && cfg.connectionStatus !== 'disconnected') {
        const instanceName = cfg.evolutionInstanceName;
        const liveState = await getEvolutionConnectionState(instanceName);
        if (liveState.ok && liveState.state) {
          if (liveState.state === 'open') {
            const needsConnectUpdate = cfg.connectionStatus !== 'connected';
            const needsPhoneSync = Boolean(liveState.phone && liveState.phone !== cfg.connectedPhone);
            if (needsConnectUpdate || needsPhoneSync) {
              cfg = await updateChatbotConfig(prisma, fullStore.id, {
                connectionStatus: 'connected',
                hasConnectedBefore: true,
                connectedPhone: liveState.phone || cfg.connectedPhone,
                lastQrCode: null,
                disconnectNotifiedAt: null,
              });
            }

            // Si tenemos una URL pública real para este backend y difiere del webhook en Evolution Go, auto-reparar
            const webhookTarget = buildWebhookUrl(fullStore.id, req);
            if (webhookTarget.isReachable) {
              let registeredWebhook = liveState.webhook ?? null;
              if (registeredWebhook === null) {
                const summary = await findEvolutionGoInstance(instanceName).catch(() => null);
                registeredWebhook = summary?.webhook || null;
              }
              if (registeredWebhook !== webhookTarget.webhookUrl) {
                await setEvolutionWebhook(instanceName, webhookTarget.webhookUrl).catch(() => {});
              }
            }
          } else if (liveState.state === 'close' && cfg.connectionStatus === 'connected') {
            cfg = await updateChatbotConfig(prisma, fullStore.id, {
              connectionStatus: 'disconnected',
            });
            await sendDisconnectSingleAlert(prisma, fullStore, cfg);
          }
        }
      }

      const [conversations, paymentRequests] = await Promise.all([
        listConversationsForStore(prisma, fullStore.id),
        listPaymentRequestsForStore(prisma, fullStore.id),
      ]);

      return res.json({
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        serviceActive: isServiceActiveNow(cfg),
        config: cfg,
        conversations,
        paymentRequests,
      });
    } catch (err: any) {
      console.error('[Chatbot /status]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando estado del chatbot' });
    }
  });

  router.post('/activate-trial', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      const cur = await getOrCreateChatbotConfig(prisma, fullStore.id);
      if (cur.trialUsed) {
        return res.status(400).json({
          success: false,
          error: 'Tu tienda ya utilizó la prueba gratuita de 15 días.',
        });
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
      const instanceName = cur.evolutionInstanceName || normalizeEvolutionInstanceName(fullStore.username || fullStore.id);

      const updated = await updateChatbotConfig(prisma, fullStore.id, {
        isEnabled: true,
        trialUsed: true,
        trialStartedAt: now,
        serviceExpiresAt: expiresAt,
        planStatus: 'trial',
        evolutionInstanceName: instanceName,
      });

      return res.json({ success: true, config: updated, serviceActive: true });
    } catch (err: any) {
      console.error('[Chatbot /activate-trial]', err);
      return res.status(500).json({ success: false, error: err?.message || 'No se pudo activar la prueba gratuita' });
    }
  });

  router.post('/connect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
      if (!isServiceActiveNow(cfg)) {
        return res.status(403).json({
          success: false,
          error: 'Activa la prueba gratuita o renueva el servicio para vincular WhatsApp.',
        });
      }

      const instanceName =
        cfg.evolutionInstanceName || normalizeEvolutionInstanceName(fullStore.username || fullStore.id);
      const evoCfg = getEvolutionConfig();

      if (!evoCfg.isConfigured) {
        return res.status(400).json({
          success: false,
          evolutionConfigured: false,
          error:
            'Evolution Go aún no está configurado en el servidor (EVOLUTION_GO_URL y EVOLUTION_GO_API_KEY). Puedes usar el simulador integrado para probar el bot mientras tanto.',
        });
      }

      await updateChatbotConfig(prisma, fullStore.id, {
        evolutionInstanceName: instanceName,
        connectionStatus: 'connecting',
      });

      const { webhookUrl, isReachable } = buildWebhookUrl(fullStore.id, req);
      if (!isReachable) {
        console.warn(
          `[Chatbot Webhook] Atención: no se detectó URL pública alcanzable para este backend (fallback actual: ${webhookUrl.split('?')[0]}). Configura WEBHOOK_BASE_URL o abre el panel desde el dominio desplegado de este servidor.`
        );
      }
      const evoRes = await createOrFetchEvolutionInstance(instanceName, webhookUrl);

      if (!evoRes.ok) {
        await updateChatbotConfig(prisma, fullStore.id, { connectionStatus: 'disconnected' });
        return res.status(502).json({
          success: false,
          error: evoRes.error || 'No se pudo iniciar la instancia en Evolution Go',
        });
      }

      if (evoRes.state === 'open') {
        cfg = await updateChatbotConfig(prisma, fullStore.id, {
          evolutionInstanceName: instanceName,
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: evoRes.phone || cfg.connectedPhone,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        return res.json({ success: true, config: cfg, qr: null });
      }

      const qrPayload = evoRes.qrBase64 || evoRes.qrCode || null;
      cfg = await updateChatbotConfig(prisma, fullStore.id, {
        evolutionInstanceName: instanceName,
        connectionStatus: 'qr',
        lastQrCode: qrPayload,
        lastQrAt: new Date(),
      });

      return res.json({
        success: true,
        config: cfg,
        qrBase64: evoRes.qrBase64 || null,
        qrCode: evoRes.qrCode || null,
        pairingCode: evoRes.pairingCode || null,
      });
    } catch (err: any) {
      console.error('[Chatbot /connect]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al vincular WhatsApp' });
    }
  });

  router.get('/qr', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
      const evoCfg = getEvolutionConfig();
      if (!evoCfg.isConfigured || !cfg.evolutionInstanceName) {
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }

      const stateRes = await getEvolutionConnectionState(cfg.evolutionInstanceName);
      if (stateRes.ok && stateRes.state === 'open') {
        cfg = await updateChatbotConfig(prisma, fullStore.id, {
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: stateRes.phone || cfg.connectedPhone,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        return res.json({ success: true, config: cfg, connected: true });
      }

      const { webhookUrl } = buildWebhookUrl(fullStore.id, req);
      const qrRes = await connectEvolutionInstance(cfg.evolutionInstanceName, webhookUrl);
      if (qrRes.ok) {
        const qrPayload = qrRes.qrBase64 || qrRes.qrCode || cfg.lastQrCode;
        cfg = await updateChatbotConfig(prisma, fullStore.id, {
          connectionStatus: 'qr',
          lastQrCode: qrPayload,
          lastQrAt: new Date(),
        });
        return res.json({
          success: true,
          config: cfg,
          qrBase64: qrRes.qrBase64 || null,
          qrCode: qrRes.qrCode || null,
          pairingCode: qrRes.pairingCode || null,
        });
      }

      return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando QR' });
    }
  });

  router.post('/disconnect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      const cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
      if (cfg.evolutionInstanceName && getEvolutionConfig().isConfigured) {
        await logoutEvolutionInstance(cfg.evolutionInstanceName).catch(() => {});
      }

      const updated = await updateChatbotConfig(prisma, fullStore.id, {
        connectionStatus: 'disconnected',
        lastQrCode: null,
      });

      return res.json({ success: true, config: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al desvincular WhatsApp' });
    }
  });

  router.post('/payment-request', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      const { amount, days = 30, receiptUrl, receiptName, operationCode, notes } = req.body || {};
      if (!receiptUrl && !operationCode) {
        return res.status(400).json({
          success: false,
          error: 'Adjunta el comprobante o ingresa el código de operación.',
        });
      }

      const created = await createChatbotPaymentRequest(prisma, {
        storeId: fullStore.id,
        amount: Number(amount) || 0,
        days: Number(days) || 30,
        receiptUrl: receiptUrl ? String(receiptUrl) : null,
        receiptName: receiptName ? String(receiptName) : null,
        operationCode: operationCode ? String(operationCode).trim() : null,
        notes: notes ? String(notes).trim() : null,
      });

      const cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
      return res.status(201).json({ success: true, paymentRequest: created, config: cfg });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error enviando comprobante' });
    }
  });

  router.get('/conversations', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const conversations = await listConversationsForStore(prisma, authCtx.fullStore.id);
      return res.json({ success: true, conversations });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando conversaciones' });
    }
  });

  router.post('/conversations/:id/read', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.fullStore.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      const updated = await updateConversation(prisma, conv.id, { unreadCount: 0 });
      return res.json({ success: true, conversation: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error marcando como leída' });
    }
  });

  router.post('/conversations/:id/mode', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== fullStore.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      if (conv.completed) {
        return res.status(400).json({
          success: false,
          error: 'Desde Completado no se vuelve a IA con un botón: primero reabre en Personal o espera a que escriba el cliente.',
        });
      }

      const nextMode: 'IA' | 'PERSONAL' =
        req.body?.mode === 'IA' || req.body?.mode === 'PERSONAL'
          ? req.body.mode
          : conv.mode === 'IA'
            ? 'PERSONAL'
            : 'IA';

      await updateConversation(prisma, conv.id, { mode: nextMode, unreadCount: 0 });
      const updated = await getConversationById(prisma, conv.id);
      return res.json({ success: true, conversation: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cambiando modo' });
    }
  });

  router.post('/conversations/:id/complete', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.fullStore.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      const updated = await updateConversation(prisma, conv.id, {
        completed: true,
        unreadCount: 0,
      });
      return res.json({ success: true, conversation: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error completando conversación' });
    }
  });

  router.post('/conversations/:id/reopen', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.fullStore.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      // Rule from guide: Reabrir always goes to PERSONAL (never IA directly)
      const updated = await updateConversation(prisma, conv.id, {
        completed: false,
        mode: 'PERSONAL',
        unreadCount: 0,
      });
      return res.json({ success: true, conversation: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error reabriendo conversación' });
    }
  });

  router.post('/conversations/:id/reply', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== fullStore.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      if (conv.completed) {
        return res.status(400).json({
          success: false,
          error: 'Este chat está completado. Reábrelo para volver a responder.',
        });
      }

      const text = String(req.body?.text || '').trim();
      if (!text) {
        return res.status(400).json({ success: false, error: 'El mensaje no puede estar vacío' });
      }

      const cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);

      // Sending from admin automatically moves the chat to PERSONAL so the bot stops replying
      if (conv.mode !== 'PERSONAL') {
        await updateConversation(prisma, conv.id, { mode: 'PERSONAL', unreadCount: 0 });
      } else {
        await updateConversation(prisma, conv.id, { unreadCount: 0 });
      }

      let externalMessageId: string | null = null;
      let deliveryStatus: 'sent' | 'failed' = 'sent';

      if (cfg.evolutionInstanceName && cfg.connectionStatus === 'connected' && getEvolutionConfig().isConfigured) {
        const sent = await sendEvolutionTextMessage(cfg.evolutionInstanceName, conv.customerPhone, text);
        if (sent.ok) {
          externalMessageId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
        }
      }

      await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'store',
        text,
        externalMessageId,
        deliveryStatus,
      });

      const updated = await getConversationById(prisma, conv.id);
      return res.json({ success: true, conversation: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error enviando respuesta' });
    }
  });

  // Live simulator endpoint so store owners can test their catalog & AI bot right inside ChatbotView
  router.post('/simulate', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStore(req, res);
      if (!authCtx) return;
      const { fullStore } = authCtx;

      const text = String(req.body?.text || '').trim();
      const simPhone = normalizeWhatsappNumber(req.body?.phone || '51999000111') || '51999000111';
      if (!text) {
        return res.status(400).json({ success: false, error: 'Escribe un mensaje para probar' });
      }

      const result = await processIncomingCustomerMessage({
        storeId: fullStore.id,
        fullStore,
        customerPhone: simPhone,
        customerName: 'Cliente de prueba',
        text,
        isSimulated: true,
        baseUrl: getPublicBaseUrl(req),
      });

      return res.json({
        success: true,
        conversation: result.conversation,
        botReplied: result.botReplied,
        botReplyText: result.botReplyText || null,
        createdOrderId: result.createdOrderId || null,
      });
    } catch (err: any) {
      console.error('[Chatbot /simulate]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error simulando mensaje' });
    }
  });

  // ---------------------------------------------------------------------------
  // Evolution Go Webhook (/api/chatbot/webhook/:storeId)
  // ---------------------------------------------------------------------------

  const handleWebhook = async (req: express.Request, res: express.Response) => {
    try {
      const evoCfg = getEvolutionConfig();
      if (!evoCfg.webhookSecret) {
        return res.status(503).json({ success: false, error: 'Webhook secret not configured' });
      }
      const rawHeader = req.headers['x-evolution-secret'];
      const headerSecret = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
      const rawQuery = req.query.secret;
      const querySecret = Array.isArray(rawQuery) ? rawQuery[0] : rawQuery;
      const incomingSecret = String(
        typeof headerSecret === 'string' && headerSecret.trim()
          ? headerSecret
          : typeof querySecret === 'string'
            ? querySecret
            : ''
      ).trim();
      const expectedBuf = Buffer.from(evoCfg.webhookSecret, 'utf8');
      const incomingBuf = Buffer.from(incomingSecret, 'utf8');
      if (
        expectedBuf.length !== incomingBuf.length ||
        !crypto.timingSafeEqual(expectedBuf, incomingBuf)
      ) {
        return res.status(401).json({ success: false, error: 'Invalid webhook secret' });
      }

      const body = req.body || {};
      const event = String(body.event || body.Event || body.type || '')
        .trim()
        .toUpperCase()
        .replace(/[\.\-]/g, '_');
      const instanceName = String(
        body.instance || body.instanceName || body.data?.instanceName || ''
      ).trim();
      let storeId = String(req.params.storeId || '').trim();

      if (!storeId && instanceName && process.env.DATABASE_URL) {
        const foundCfg = await prisma.chatbotConfig.findUnique({
          where: { evolutionInstanceName: instanceName },
          select: { storeId: true },
        });
        if (foundCfg) storeId = foundCfg.storeId;
      }

      if (!storeId) {
        return res.status(200).json({ received: true, ignored: 'missing_store' });
      }

      const fullStore = await fetchFullStoreBySlug(storeId);
      if (!fullStore) {
        return res.status(200).json({ received: true, ignored: 'store_not_found' });
      }

      // 1. QRCODE / QR / QRCODE_UPDATED
      if (event === 'QRCODE' || event === 'QR' || event === 'QRCODE_UPDATED') {
        const qr = extractQrFromPayload(body.data || body);
        const qrPayload = qr.base64 || qr.code;
        if (qrPayload) {
          await updateChatbotConfig(prisma, fullStore.id, {
            connectionStatus: 'qr',
            lastQrCode: qrPayload,
            lastQrAt: new Date(),
          });
        }
        return res.status(200).json({ received: true });
      }

      // 2. CONNECTION / CONNECTED / DISCONNECTED / LOGGEDOUT / PAIRSUCCESS
      if (
        event === 'CONNECTION' ||
        event === 'CONNECTION_UPDATE' ||
        event === 'CONNECTED' ||
        event === 'DISCONNECTED' ||
        event === 'LOGGEDOUT' ||
        event === 'LOGGED_OUT' ||
        event === 'PAIRSUCCESS' ||
        event === 'PAIR_SUCCESS'
      ) {
        const dataObj = body.data || body;
        const stateRaw = String(
          dataObj?.state || dataObj?.connection || dataObj?.status || ''
        ).toLowerCase();
        const cfg = await getOrCreateChatbotConfig(prisma, fullStore.id);
        const connectedBool = dataObj?.Connected === true && dataObj?.LoggedIn !== false;
        const isNowConnected =
          event === 'CONNECTED' ||
          event === 'PAIRSUCCESS' ||
          event === 'PAIR_SUCCESS' ||
          stateRaw === 'open' ||
          stateRaw === 'connected' ||
          connectedBool;
        const isNowDisconnected =
          event === 'DISCONNECTED' ||
          event === 'LOGGEDOUT' ||
          event === 'LOGGED_OUT' ||
          stateRaw === 'close' ||
          stateRaw === 'closed' ||
          stateRaw === 'refused' ||
          stateRaw === 'disconnected';

        if (isNowConnected) {
          const phoneRaw = dataObj?.phone || dataObj?.Jid || dataObj?.jid || null;
          await updateChatbotConfig(prisma, fullStore.id, {
            connectionStatus: 'connected',
            hasConnectedBefore: true,
            ...(phoneRaw ? { connectedPhone: normalizeWhatsappNumber(String(phoneRaw)) } : {}),
            lastQrCode: null,
            disconnectNotifiedAt: null,
          });
        } else if (isNowDisconnected) {
          const wasConnected = cfg.connectionStatus === 'connected';
          const nextCfg = await updateChatbotConfig(prisma, fullStore.id, {
            connectionStatus: 'disconnected',
          });
          if (wasConnected) {
            await sendDisconnectSingleAlert(prisma, fullStore, nextCfg);
          }
        }
        return res.status(200).json({ received: true });
      }

      // 3. READ_RECEIPT / RECEIPT / MESSAGES_UPDATE (delivered / read ticks)
      if (
        event === 'READ_RECEIPT' ||
        event === 'RECEIPT' ||
        event === 'READRECEIPT' ||
        event === 'MESSAGES_UPDATE'
      ) {
        const updates = Array.isArray(body.data) ? body.data : [body.data || body];
        for (const u of updates) {
          if (!u) continue;
          const statusRaw = String(
            u?.Type || u?.type || u?.update?.status || u?.status || ''
          ).toUpperCase();
          const targetStatus: 'read' | 'delivered' | null =
            statusRaw === 'READ' ||
            statusRaw === 'READ_SELF' ||
            statusRaw === 'PLAYED' ||
            statusRaw === '4' ||
            statusRaw === '5'
              ? 'read'
              : statusRaw === 'DELIVERY' ||
                  statusRaw === 'DELIVERED' ||
                  statusRaw === 'DELIVERY_ACK' ||
                  statusRaw === 'SERVER_ACK' ||
                  statusRaw === '3'
                ? 'delivered'
                : null;

          if (!targetStatus) continue;

          // Evolution Go sends MessageIDs array in ReadReceipt events
          const idList: string[] = Array.isArray(u?.MessageIDs)
            ? u.MessageIDs.map(String)
            : Array.isArray(u?.messageIds)
              ? u.messageIds.map(String)
              : [];
          const singleId = u?.key?.id || u?.keyId || u?.id || u?.Id || u?.ID;
          if (singleId) idList.push(String(singleId));

          for (const extId of idList) {
            if (!extId) continue;
            await updateMessageDeliveryStatusByExternalId(prisma, extId, targetStatus);
          }
        }
        return res.status(200).json({ received: true });
      }

      // 4. MESSAGE / MESSAGES_UPSERT (supports standard Evolution & Go whatsmeow Info+Message structs)
      if (event === 'MESSAGE' || event === 'MESSAGES_UPSERT') {
        const msgData =
          body.data?.message || body.data?.Message || body.data?.Info || body.data?.info
            ? body.data
            : Array.isArray(body.data)
              ? body.data[0]
              : body.data || body;
        if (!msgData) return res.status(200).json({ received: true });

        const info = msgData.Info || msgData.info || {};
        const key = msgData.key || {};

        const isFromMe = Boolean(
          key.fromMe ?? info.IsFromMe ?? info.isFromMe ?? msgData.IsFromMe ?? msgData.fromMe
        );
        if (isFromMe) {
          return res.status(200).json({ received: true, ignored: 'from_me' });
        }

        const primaryChatJid = String(
          key.remoteJid ||
            info.Chat ||
            info.chat ||
            info.RemoteJid ||
            msgData.RemoteJid ||
            msgData.remoteJid ||
            ''
        );
        const jidCandidates = [
          key.remoteJid,
          key.remoteJidAlt,
          info.Chat,
          info.chat,
          info.SenderAlt,
          info.senderAlt,
          info.Sender,
          info.sender,
          info.RecipientAlt,
          info.recipientAlt,
          info.RemoteJid,
          msgData.RemoteJid,
          msgData.remoteJid,
        ]
          .map((v) => String(v || '').trim())
          .filter(Boolean);

        const isGroupOrChannel = Boolean(
          info.IsGroup ||
            info.isGroup ||
            primaryChatJid.endsWith('@g.us') ||
            primaryChatJid.endsWith('@newsletter') ||
            primaryChatJid === 'status@broadcast'
        );
        const preferredPhoneJid =
          jidCandidates.find((j) => j.endsWith('@s.whatsapp.net') || j.endsWith('@c.us')) ||
          jidCandidates.find(
            (j) =>
              !j.endsWith('@g.us') &&
              !j.endsWith('@newsletter') &&
              !j.endsWith('@lid') &&
              j !== 'status@broadcast'
          ) ||
          primaryChatJid ||
          jidCandidates[0] ||
          '';

        if (!preferredPhoneJid || isGroupOrChannel) {
          return res.status(200).json({ received: true, ignored: 'group_or_status' });
        }

        const customerPhone = normalizeWhatsappNumber(preferredPhoneJid);
        if (!customerPhone) {
          return res.status(200).json({ received: true, ignored: 'invalid_phone' });
        }

        const rawMsg = msgData.message || msgData.Message || {};
        const m =
          rawMsg.ephemeralMessage?.message ||
          rawMsg.EphemeralMessage?.Message ||
          rawMsg.viewOnceMessage?.message ||
          rawMsg.ViewOnceMessage?.Message ||
          rawMsg.viewOnceMessageV2?.message ||
          rawMsg.ViewOnceMessageV2?.Message ||
          rawMsg.documentWithCaptionMessage?.message ||
          rawMsg.DocumentWithCaptionMessage?.Message ||
          rawMsg.editedMessage?.message ||
          rawMsg.EditedMessage?.Message ||
          rawMsg;

        const text =
          m.conversation ||
          m.Conversation ||
          m.extendedTextMessage?.text ||
          m.ExtendedTextMessage?.text ||
          m.ExtendedTextMessage?.Text ||
          m.extendedTextMessage?.Text ||
          m.buttonsResponseMessage?.selectedDisplayText ||
          m.ButtonsResponseMessage?.SelectedDisplayText ||
          m.listResponseMessage?.title ||
          m.ListResponseMessage?.Title ||
          msgData.text ||
          msgData.body ||
          '';

        const isUnsupportedMedia =
          !text &&
          Boolean(
            m.audioMessage ||
              m.AudioMessage ||
              m.imageMessage ||
              m.ImageMessage ||
              m.stickerMessage ||
              m.StickerMessage ||
              m.videoMessage ||
              m.VideoMessage ||
              m.documentMessage ||
              m.DocumentMessage
          );

        if (!text && !isUnsupportedMedia) {
          return res.status(200).json({ received: true, ignored: 'empty_payload' });
        }

        const rawTs =
          msgData.messageTimestamp || info.Timestamp || info.timestamp || body.timestamp || 0;
        let msgTimestampMs = Date.now();
        if (typeof rawTs === 'string' && rawTs.trim()) {
          const parsedIso = Date.parse(rawTs);
          if (!isNaN(parsedIso)) {
            msgTimestampMs = parsedIso;
          } else {
            const num = Number(rawTs);
            if (num > 0) msgTimestampMs = num > 1e12 ? num : num * 1000;
          }
        } else if (typeof rawTs === 'number' && rawTs > 0) {
          msgTimestampMs = rawTs > 1e12 ? rawTs : rawTs * 1000;
        }

        const pushName = msgData.pushName || info.PushName || info.pushName || null;
        const extMsgId = key.id || info.ID || info.Id || info.id || msgData.id || null;

        await processIncomingCustomerMessage({
          storeId: fullStore.id,
          fullStore,
          customerPhone,
          customerName: pushName ? String(pushName) : null,
          text: String(text || '').trim(),
          isUnsupportedMedia,
          messageTimestampMs: msgTimestampMs,
          externalMessageId: extMsgId ? String(extMsgId) : null,
          isSimulated: false,
          baseUrl: getPublicBaseUrl(req),
        });

        return res.status(200).json({ received: true });
      }

      return res.status(200).json({ received: true });
    } catch (err: any) {
      console.error('[Chatbot Webhook Error]', err);
      return res.status(200).json({ received: true, error: err?.message });
    }
  };

  // Webhook routes (/api/chatbot/webhook and /api/chatbot/webhook/:storeId) are mounted
  // directly in server.ts with express.json({ limit: '1mb' }) before the global 50mb parser.

  // ---------------------------------------------------------------------------
  // Admin Routes (/api/admin/chatbot/*)
  // ---------------------------------------------------------------------------

  adminRouter.get('/overview', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const requests = await listAllChatbotPaymentRequestsForAdmin(prisma);
      let configs: any[] = [];
      if (process.env.DATABASE_URL) {
        const rows = await prisma.chatbotConfig.findMany({
          orderBy: { updatedAt: 'desc' },
          include: {
            store: {
              select: { id: true, businessName: true, username: true, whatsappNumber: true, email: true },
            },
          },
        });
        configs = rows.map((r) => ({
          id: r.id,
          storeId: r.storeId,
          storeName: r.store.businessName,
          storeUsername: r.store.username,
          whatsappNumber: r.store.whatsappNumber,
          email: r.store.email,
          isEnabled: r.isEnabled,
          trialUsed: r.trialUsed,
          planStatus: r.planStatus,
          connectionStatus: r.connectionStatus,
          serviceExpiresAt: r.serviceExpiresAt ? r.serviceExpiresAt.toISOString() : null,
          evolutionInstanceName: r.evolutionInstanceName,
        }));
      }

      return res.json({
        success: true,
        evolutionConfigured: getEvolutionConfig().isConfigured,
        requests,
        configs,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando chatbot admin' });
    }
  });

  adminRouter.post('/review', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { requestId, approve, adminNotes, days } = req.body || {};
      if (!requestId || typeof approve !== 'boolean') {
        return res.status(400).json({ success: false, error: 'Falta requestId o approve' });
      }

      const result = await reviewChatbotPaymentRequest(prisma, {
        requestId: String(requestId),
        approve,
        adminUserId: adminCheck.user.id,
        adminNotes: adminNotes ? String(adminNotes) : undefined,
        daysOverride: days ? Number(days) : undefined,
      });

      if (!result.ok) {
        return res.status(400).json({ success: false, error: result.error });
      }

      return res.json({ success: true, request: result.request });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error revisando comprobante' });
    }
  });

  adminRouter.post('/manage-store', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const { storeId, action, days = 30 } = req.body || {};
      if (!storeId || !['activate', 'deactivate'].includes(action)) {
        return res.status(400).json({ success: false, error: 'Parámetros inválidos' });
      }

      if (action === 'activate') {
        const cfg = await getOrCreateChatbotConfig(prisma, String(storeId));
        const baseDate =
          cfg.serviceExpiresAt && new Date(cfg.serviceExpiresAt).getTime() > Date.now()
            ? new Date(cfg.serviceExpiresAt)
            : new Date();
        const nextExp = new Date(baseDate.getTime() + Number(days) * 24 * 60 * 60 * 1000);
        const updated = await updateChatbotConfig(prisma, String(storeId), {
          isEnabled: true,
          planStatus: 'active',
          serviceExpiresAt: nextExp,
        });
        return res.json({ success: true, config: updated });
      } else {
        const updated = await updateChatbotConfig(prisma, String(storeId), {
          isEnabled: false,
          planStatus: 'expired',
        });
        return res.json({ success: true, config: updated });
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando tienda' });
    }
  });

  // ---------------------------------------------------------------------------
  // Order Status Notification Hook & Hourly Health Check
  // ---------------------------------------------------------------------------

  async function notifyOrderStatusChangeToWhatsapp(orderId: string, newStatus: string): Promise<void> {
    try {
      if (!process.env.DATABASE_URL) return;
      const templateFn = STATUS_WA_TEMPLATES[newStatus];
      if (!templateFn) return;

      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          store: {
            select: { id: true, businessName: true },
          },
        },
      });
      if (!order || !order.store) return;

      const cfg = await getOrCreateChatbotConfig(prisma, order.store.id);
      if (!isServiceActiveNow(cfg) || cfg.connectionStatus !== 'connected') {
        return; // Guide rule: when expired or disconnected, do not send order status notifications
      }

      let conv: ChatbotConversationRecord | null = null;
      if (order.chatbotConversationId) {
        conv = await getConversationById(prisma, order.chatbotConversationId);
      } else if (order.customerPhone) {
        const cleanPhone = normalizeWhatsappNumber(order.customerPhone);
        if (cleanPhone) {
          const found = await prisma.chatbotConversation.findUnique({
            where: {
              storeId_customerPhone: { storeId: order.store.id, customerPhone: cleanPhone },
            },
          });
          if (found) conv = await getConversationById(prisma, found.id);
        }
      }

      if (!conv) return;

      const messageText = templateFn(order.store.businessName);
      let externalMessageId: string | null = null;
      let deliveryStatus: 'sent' | 'failed' = 'sent';
      if (cfg.evolutionInstanceName && getEvolutionConfig().isConfigured) {
        const sent = await sendEvolutionTextMessage(
          cfg.evolutionInstanceName,
          conv.customerPhone,
          messageText
        );
        if (sent.ok) {
          externalMessageId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
          console.error('[Chatbot] Error enviando aviso de estado por WhatsApp:', sent.error);
        }
      }

      await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: messageText,
        externalMessageId,
        deliveryStatus,
      });
    } catch (err) {
      console.warn('[Chatbot] No se pudo enviar aviso de estado de pedido:', (err as any)?.message || err);
    }
  }

  function startChatbotHealthMonitor(): void {
    const ONE_HOUR_MS = 60 * 60 * 1000;
    const runCheck = async () => {
      if (!process.env.DATABASE_URL || !getEvolutionConfig().isConfigured) return;
      try {
        const connectedConfigs = await prisma.chatbotConfig.findMany({
          where: { connectionStatus: 'connected', evolutionInstanceName: { not: null } },
          include: {
            store: {
              select: { id: true, businessName: true, personalPhone: true, whatsappNumber: true },
            },
          },
        });
        for (const row of connectedConfigs) {
          if (!row.evolutionInstanceName) continue;
          const st = await getEvolutionConnectionState(row.evolutionInstanceName);
          await prisma.chatbotConfig.update({
            where: { id: row.id },
            data: { lastHealthCheckAt: new Date() },
          });
          if (st.ok && st.state === 'close') {
            const updatedCfg = await updateChatbotConfig(prisma, row.storeId, {
              connectionStatus: 'disconnected',
            });
            await sendDisconnectSingleAlert(prisma, row.store, updatedCfg);
          }
        }
      } catch (err) {
        console.warn('[Chatbot HealthCheck]', (err as any)?.message || err);
      }
    };

    const timer = setInterval(() => {
      void runCheck();
    }, ONE_HOUR_MS);
    timer.unref?.();
  }

  return {
    router,
    adminRouter,
    handleWebhook,
    notifyOrderStatusChangeToWhatsapp,
    startChatbotHealthMonitor,
  };
}
