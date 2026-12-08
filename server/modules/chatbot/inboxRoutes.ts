import express from 'express';
import multer from 'multer';
import {
  getEvolutionConfig,
  sendQueuedEvolutionAlert,
  sendQueuedEvolutionMedia,
  type OutgoingWhatsappMediaType,
} from '../../chatbot/evolutionClient';
import {
  resolveWhatsappTransportForStore,
  sendMetaMediaMessage,
  sendMetaTextMessage,
} from '../../chatbot/metaCloudClient';
import { getAiProvider } from '../../chatbot/aiProvider';
import type {
  ChatbotConfigRecord,
  ChatbotLeadTemperatureType,
  ChatbotMediaType,
  ChatbotPauseReasonType,
} from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import {
  MAX_AV_MEDIA_BYTES,
  StorageValidationError,
  detectFileSignature,
} from '../../privateMediaCrypto';
import { domainEventBus, sendWithConditionalEtag } from '../../core';
import {
  appendChatMessage,
  autoResumeExpiredConversations,
  computeAutoResumeAt,
  createStoreTag,
  deleteStoreTag,
  formatChatbotMessagePreview,
  getAgentConfigForStore,
  getConversationById,
  getConversationMetaById,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  listConversationsForStore,
  listMessagesForConversation,
  listTagsForStore,
  removeMatchingExcludedPhones,
  setConversationTags,
  syncConversationMetadataToCustomerInRepo,
  syncConversationTagsToCustomerInRepo,
  syncExcludedConversationsToPersonal,
  updateChatbotConfig,
  updateConversationFields,
  updateMessageById,
  updateStoreTag,
} from './chatbotRepo';
import {
  createTagRequestSchema,
  replyTextRequestSchema,
  updateConversationModeRequestSchema,
  updateConversationTagsRequestSchema,
  updateTagRequestSchema,
} from './chatbotSchemas';
import { inferChatbotMediaExtension, type ChatbotRuntime } from './chatbotRuntime';

const chatbotMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AV_MEDIA_BYTES },
});

export function registerChatbotInboxRoutes(router: express.Router, runtime: ChatbotRuntime) {
  const {
    deps,
    prisma,
    runChatbotRetentionCleanup,
    cancelPendingDebounce,
    resolveAuthorizedStoreLite,
  } = runtime;

  router.get('/tags', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const tags = await listTagsForStore(prisma, authCtx.store.id);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, tags },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error listando etiquetas' });
    }
  });

  router.post('/tags', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const parsed = createTagRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'El nombre de la etiqueta es requerido' });
      }
      const name = parsed.data.name;
      const color = parsed.data.color ? parsed.data.color.trim() : '#164e43';

      const result = await createStoreTag(prisma, store.id, name, color);
      const tags = await listTagsForStore(prisma, store.id);
      if (result.created) {
        publishStoreEvent({ type: 'tags:updated', storeId: store.id, tags });
      }

      return res.json({ success: true, tag: result.tag, created: result.created, tags });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error creando etiqueta' });
    }
  });

  router.patch('/tags/:tagId', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;
      const parsed = updateTagRequestSchema.safeParse(req.body || {});
      const rawBody = parsed.success ? parsed.data : req.body || {};
      const rawName = typeof rawBody.name === 'string' ? rawBody.name.trim() : undefined;
      const rawColor = typeof rawBody.color === 'string' ? rawBody.color.trim() : undefined;

      if (rawName !== undefined && !rawName) {
        return res.status(400).json({ success: false, error: 'El nombre de la etiqueta es requerido' });
      }

      const result = await updateStoreTag(prisma, store.id, req.params.tagId, {
        ...(rawName ? { name: rawName } : {}),
        ...(rawColor ? { color: rawColor } : {}),
      });

      if (result.notFound) {
        return res.status(404).json({ success: false, error: 'Etiqueta no encontrada' });
      }
      if (result.duplicate) {
        return res.status(409).json({ success: false, error: 'Ya existe una etiqueta con ese nombre' });
      }

      const tags = await listTagsForStore(prisma, store.id);
      publishStoreEvent({ type: 'tags:updated', storeId: store.id, tags });

      return res.json({ success: true, tag: result.tag, tags });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando etiqueta' });
    }
  });

  router.delete('/tags/:tagId', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      const deleted = await deleteStoreTag(prisma, store.id, req.params.tagId);
      const tags = await listTagsForStore(prisma, store.id);
      if (deleted) {
        publishStoreEvent({ type: 'tags:updated', storeId: store.id, tags });
      }

      return res.json({ success: true, deleted, tags });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error eliminando etiqueta' });
    }
  });

  router.put('/conversations/:id/tags', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      const parsed = updateConversationTagsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Formato de etiquetas inválido' });
      }

      const tagIds = await setConversationTags(prisma, conv.id, store.id, parsed.data.tagIds);
      await syncConversationTagsToCustomerInRepo(prisma, store.id, conv.id, tagIds);

      publishStoreEvent({
        type: 'conversation:updated',
        storeId: store.id,
        conversationId: conv.id,
        patch: { tagIds },
      });

      return res.json({
        success: true,
        tagIds,
        conversationPatch: { id: conv.id, tagIds },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando etiquetas' });
    }
  });

  router.patch('/conversations/:id/metadata', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store, auth } = authCtx;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }

      const body = req.body || {};
      const updateData: {
        customerName?: string | null;
        leadTemperature?: ChatbotLeadTemperatureType | null;
        isSale?: boolean;
        mode?: 'IA' | 'PERSONAL';
        pauseReason?: ChatbotPauseReasonType | null;
        autoResumeAt?: Date | null;
        unsubscribed?: boolean;
        contactEmail?: string | null;
        contactCountry?: string | null;
        contactLanguage?: string | null;
        contactPermission?: boolean;
      } = {};
      const eventPatch: Record<string, any> = {};

      if ('leadTemperature' in body) {
        const rawTemp = body.leadTemperature;
        if (rawTemp === null || rawTemp === '') {
          updateData.leadTemperature = null;
          eventPatch.leadTemperature = null;
        } else if (rawTemp === 'frio' || rawTemp === 'tibio' || rawTemp === 'caliente') {
          updateData.leadTemperature = rawTemp;
          eventPatch.leadTemperature = rawTemp;
        } else {
          return res.status(400).json({ success: false, error: 'Temperatura no válida' });
        }
      }

      if ('customerName' in body) {
        updateData.customerName =
          typeof body.customerName === 'string' && body.customerName.trim()
            ? body.customerName.trim().slice(0, 120)
            : null;
        eventPatch.customerName = updateData.customerName;
      }

      if ('isSale' in body) {
        updateData.isSale = Boolean(body.isSale);
        eventPatch.isSale = updateData.isSale;
        if (updateData.isSale && !conv.completed) {
          const cfg = await getOrCreateChatbotConfig(prisma, store.id);
          if (cfg.rules.saleWhenOccurs === 'El vendedor se pausa') {
            updateData.mode = 'PERSONAL';
            updateData.pauseReason = 'sale';
            updateData.autoResumeAt = null;
            eventPatch.mode = 'PERSONAL';
            eventPatch.pauseReason = 'sale';
            eventPatch.autoResumeAt = null;
            cancelPendingDebounce(store.id, conv.customerPhone, conv.realPhone);
          }
        }
      }

      if ('pauseReason' in body) {
        const pr = body.pauseReason;
        const validPr: ChatbotPauseReasonType | null =
          pr === 'manual' || pr === 'handoff' || pr === 'sale' || pr === 'cell_reply' || pr === 'history'
            ? pr
            : null;
        updateData.pauseReason = validPr;
        eventPatch.pauseReason = validPr;
      }

      if ('unsubscribed' in body) {
        updateData.unsubscribed = Boolean(body.unsubscribed);
        eventPatch.unsubscribed = updateData.unsubscribed;
      }

      if ('contactEmail' in body) {
        updateData.contactEmail =
          typeof body.contactEmail === 'string' && body.contactEmail.trim()
            ? body.contactEmail.trim().slice(0, 160)
            : null;
        eventPatch.contactEmail = updateData.contactEmail;
      }

      if ('contactCountry' in body) {
        updateData.contactCountry =
          typeof body.contactCountry === 'string' && body.contactCountry.trim()
            ? body.contactCountry.trim().slice(0, 100)
            : null;
        eventPatch.contactCountry = updateData.contactCountry;
      }

      if ('contactLanguage' in body) {
        updateData.contactLanguage =
          typeof body.contactLanguage === 'string' && body.contactLanguage.trim()
            ? body.contactLanguage.trim().slice(0, 80)
            : null;
        eventPatch.contactLanguage = updateData.contactLanguage;
      }

      if ('contactPermission' in body) {
        updateData.contactPermission = Boolean(body.contactPermission);
        eventPatch.contactPermission = updateData.contactPermission;
      }

      if (Object.keys(updateData).length > 0) {
        await updateConversationFields(prisma, conv.id, updateData);
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: conv.id,
          patch: eventPatch,
        });
      }

      if (
        'customerName' in body ||
        'contactEmail' in body ||
        'contactCountry' in body ||
        'contactLanguage' in body ||
        'unsubscribed' in body ||
        'contactPermission' in body
      ) {
        const phoneDigits = String(conv.realPhone || conv.customerPhone || '')
          .split('@')[0]
          .replace(/\D/g, '');
        if (phoneDigits.length >= 6) {
          const nextName =
            'customerName' in body
              ? updateData.customerName || phoneDigits
              : conv.customerName || phoneDigits;
          await syncConversationMetadataToCustomerInRepo(prisma, {
            storeId: store.id,
            conversationId: conv.id,
            phoneDigits,
            nextName,
            hasCustomerName: 'customerName' in body,
            customerNameValue: updateData.customerName,
            hasContactEmail: 'contactEmail' in body,
            resolvedEmail:
              'contactEmail' in body ? updateData.contactEmail ?? null : conv.contactEmail ?? null,
            hasContactCountry: 'contactCountry' in body,
            resolvedCountry:
              'contactCountry' in body ? updateData.contactCountry ?? null : conv.contactCountry ?? null,
            hasContactLanguage: 'contactLanguage' in body,
            resolvedLanguage:
              'contactLanguage' in body ? updateData.contactLanguage ?? null : conv.contactLanguage ?? null,
            hasUnsubscribed: 'unsubscribed' in body,
            unsubscribedValue: updateData.unsubscribed,
          });
          void domainEventBus.emit(
            'contact.updated',
            {
              storeId: store.id,
              customerId: conv.id,
              changedFields: Object.keys(eventPatch),
              source: 'chatbot',
              actor: auth.user?.email || 'owner',
              updatedAt: new Date().toISOString(),
            },
            'chatbot'
          );
        }
      }

      return res.json({
        success: true,
        conversationPatch: { id: conv.id, ...eventPatch },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando metadatos' });
    }
  });

  router.get('/conversations', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      void runChatbotRetentionCleanup(false).catch(() => {});
      const rawLimit = Number(req.query.messagesLimit);
      const messagesLimit =
        Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.max(Math.trunc(rawLimit), 1), 150) : undefined;
      const [cfg, rawConversations, tags] = await Promise.all([
        getOrCreateChatbotConfig(prisma, authCtx.store.id),
        listConversationsForStore(prisma, authCtx.store.id, { messagesLimit }),
        listTagsForStore(prisma, authCtx.store.id),
      ]);
      let conversations = rawConversations;
      const shouldResume = cfg.isEnabled && cfg.sellerActive && cfg.channels.whatsapp;
      const shouldSyncExcluded = cfg.excludedPhones.length > 0;

      const [resumedIds, syncedIds] = await Promise.all([
        shouldResume
          ? autoResumeExpiredConversations(prisma, authCtx.store.id, cfg.excludedPhones)
          : Promise.resolve<string[]>([]),
        shouldSyncExcluded
          ? syncExcludedConversationsToPersonal(prisma, authCtx.store.id, cfg.excludedPhones)
          : Promise.resolve<string[]>([]),
      ]);

      if (resumedIds.length > 0) {
        const resumedSet = new Set(resumedIds);
        conversations = conversations.map((c) =>
          resumedSet.has(c.id)
            ? { ...c, mode: 'IA', pauseReason: null, autoResumeAt: null }
            : c
        );
      }
      if (syncedIds.length > 0) {
        const syncedSet = new Set(syncedIds);
        conversations = conversations.map((c) =>
          syncedSet.has(c.id) ? { ...c, mode: 'PERSONAL', autoResumeAt: null } : c
        );
      }
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, conversations, tags },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando conversaciones' });
    }
  });

  router.get('/conversations/:id/messages', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.max(Math.trunc(rawLimit), 1), 300) : 120;
      const result = await listMessagesForConversation(prisma, authCtx.store.id, req.params.id, limit);
      if (!result.found) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, messages: result.messages },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando mensajes' });
    }
  });

  router.post('/conversations/:id/read', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      await updateConversationFields(prisma, conv.id, { unreadCount: 0 });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: authCtx.store.id,
        conversationId: conv.id,
        patch: { unreadCount: 0 },
      });
      return res.json({ success: true, conversationPatch: { id: conv.id, unreadCount: 0 } });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error marcando como leída' });
    }
  });

  router.post('/conversations/:id/unread', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      const nextUnread = Math.max(1, conv.unreadCount || 0);
      await updateConversationFields(prisma, conv.id, { unreadCount: nextUnread });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: authCtx.store.id,
        conversationId: conv.id,
        patch: { unreadCount: nextUnread },
      });
      return res.json({ success: true, conversationPatch: { id: conv.id, unreadCount: nextUnread } });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error marcando como no atendido' });
    }
  });

  router.post('/conversations/:id/analyze', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const conv = await getConversationById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }

      const recentMsgs = conv.messages.slice(-25);
      const clientName = conv.customerName || conv.realPhone || conv.customerPhone;
      const transcript = recentMsgs
        .map((m) => {
          const who = m.sender === 'client' ? 'Cliente' : m.sender === 'bot' ? 'Bot IA' : 'Tienda';
          const body = m.text?.trim() || (m.mediaType ? `[${m.mediaType}]` : '');
          return `${who}: ${body}`;
        })
        .filter(Boolean)
        .join('\n');

      const agentBundle = await getAgentConfigForStore(
        prisma,
        authCtx.store.id,
        authCtx.store.businessName || 'la tienda',
        authCtx.store.username
      ).catch(() => null);
      const agentSnapshot = getEffectivePublishedAgentSnapshot(
        agentBundle,
        authCtx.store.businessName || 'la tienda',
        'publicado',
        authCtx.store.username
      );
      const sellerName = String(agentSnapshot.personality.sellerName || '').trim();
      const storeDisplayName = String(authCtx.store.businessName || 'la tienda').trim();

      const aiProvider = getAiProvider();
      if (aiProvider && transcript) {
        try {
          const rawJson = await aiProvider.completeJson(
            {
              system: [
                sellerName
                  ? `Eres ${sellerName}, asistente estratégico de ventas de "${storeDisplayName}".`
                  : `Eres el asistente estratégico de ventas de "${storeDisplayName}".`,
                `La respuesta sugerida (suggestedReply) debe respetar el tono "${agentSnapshot.personality.tone}" y el estilo configurado de la tienda.`,
                'Analiza esta conversación de WhatsApp/chat con un cliente y devuelve ÚNICAMENTE JSON válido en español, conciso y accionable para ayudar al dueño a cerrar la venta.',
              ].join(' '),
              user: `Cliente: ${clientName}\nEstado actual: ${conv.completed ? 'Completado' : conv.mode}\nMarca de venta: ${conv.isSale ? 'Sí' : 'No'}\n\nMensajes:\n${transcript}`,
              jsonSchema: {
                type: 'object',
                properties: {
                  summary: { type: 'string' },
                  intent: { type: 'string' },
                  suggestedReply: { type: 'string' },
                  recommendedTemp: { type: 'string', enum: ['frio', 'tibio', 'caliente'] },
                  nextSteps: { type: 'array', items: { type: 'string' } },
                },
                required: ['summary', 'intent', 'suggestedReply', 'recommendedTemp', 'nextSteps'],
              },
            },
            { timeoutMs: 12000, temperature: 0.2 }
          );
          const cleaned = rawJson.replace(/```json\s*|\s*```/g, '').trim();
          const parsed = JSON.parse(cleaned);
          return res.json({
            success: true,
            analysis: {
              summary: String(parsed.summary || '').trim(),
              intent: String(parsed.intent || '').trim(),
              suggestedReply: String(parsed.suggestedReply || '').trim(),
              recommendedTemp:
                parsed.recommendedTemp === 'caliente' || parsed.recommendedTemp === 'tibio'
                  ? parsed.recommendedTemp
                  : 'frio',
              nextSteps: Array.isArray(parsed.nextSteps)
                ? parsed.nextSteps.map((s: any) => String(s)).slice(0, 4)
                : [],
            },
          });
        } catch (aiErr) {
          console.warn('[Chatbot /analyze] AI fallback:', aiErr);
        }
      }

      const lastClientMsg = [...recentMsgs].reverse().find((m) => m.sender === 'client');
      const clientText = (lastClientMsg?.text || '').toLowerCase();
      const clientMsgCount = recentMsgs.filter((m) => m.sender === 'client').length;
      const hasOrderSignal =
        conv.isSale ||
        /pedido|orden|pag|yape|plin|precio|env[ií]o|quiero|compro|talla|stock/.test(clientText);
      const recommendedTemp: ChatbotLeadTemperatureType =
        conv.leadTemperature ||
        (hasOrderSignal ? 'caliente' : clientMsgCount >= 2 ? 'tibio' : 'frio');

      const summary =
        recentMsgs.length === 0
          ? `Aún no hay mensajes recientes en esta conversación con ${clientName}.`
          : `Conversación con ${clientName} (${recentMsgs.length} mensajes recientes). ${
              lastClientMsg?.text
                ? `Último mensaje del cliente: "${lastClientMsg.text.slice(0, 120)}".`
                : 'El cliente envió contenido multimedia reciente.'
            }`;
      const intent = conv.isSale
        ? 'Venta en curso / pedido registrado'
        : hasOrderSignal
          ? 'Alta intención de compra o consulta de producto'
          : 'Consulta general / seguimiento inicial';
      const suggestedReply = lastClientMsg?.text
        ? `¡Hola ${conv.customerName || ''}! Con gusto te ayudo con tu consulta. ¿Te gustaría que te confirmemos disponibilidad y coordinemos tu pedido por aquí?`.replace(
            /\s+!/g,
            '!'
          )
        : `¡Hola! ¿Cómo estás? Seguimos atentos por aquí para ayudarte con cualquier producto de la tienda.`;

      return res.json({
        success: true,
        analysis: {
          summary,
          intent,
          suggestedReply,
          recommendedTemp,
          nextSteps: [
            hasOrderSignal
              ? 'Confirmar disponibilidad, variantes y método de entrega.'
              : 'Responder brevemente ofreciendo opciones del catálogo.',
            conv.isSale
              ? 'Verificar estado de pago y envío del pedido.'
              : 'Si confirma compra, registrar pedido con el botón +.',
          ],
        },
      });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error analizando conversación' });
    }
  });

  router.post('/conversations/:id/mode', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      if (conv.completed) {
        return res.status(400).json({
          success: false,
          error:
            'Desde Completado no se vuelve a IA con un botón: primero reabre en Personal o espera a que escriba el cliente.',
        });
      }

      const parsed = updateConversationModeRequestSchema.safeParse(req.body || {});
      const requestedMode = parsed.success ? parsed.data.mode : undefined;
      const nextMode: 'IA' | 'PERSONAL' =
        requestedMode === 'IA' || requestedMode === 'PERSONAL'
          ? requestedMode
          : conv.mode === 'IA'
            ? 'PERSONAL'
            : 'IA';

      const cfg = await getOrCreateChatbotConfig(prisma, store.id);
      let updatedConfig: ChatbotConfigRecord | undefined;
      let nextAutoResumeAt: Date | null = null;
      const nextPauseReason: ChatbotPauseReasonType | null =
        nextMode === 'PERSONAL' ? 'manual' : null;

      if (nextMode === 'PERSONAL') {
        cancelPendingDebounce(store.id, conv.customerPhone, conv.realPhone);
        nextAutoResumeAt = computeAutoResumeAt(cfg.rules.manualResumeMode);
      } else if (nextMode === 'IA') {
        if (isPhoneExcludedFromBot(cfg.excludedPhones, conv.customerPhone, conv.realPhone)) {
          const nextExcluded = removeMatchingExcludedPhones(
            cfg.excludedPhones,
            conv.customerPhone,
            conv.realPhone
          );
          updatedConfig = await updateChatbotConfig(prisma, store.id, {
            excludedPhones: nextExcluded,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: updatedConfig });
        }
      }

      await updateConversationFields(prisma, conv.id, {
        mode: nextMode,
        unreadCount: 0,
        autoResumeAt: nextAutoResumeAt,
        pauseReason: nextPauseReason,
      });
      const autoResumeAtIso = nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null;
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: store.id,
        conversationId: conv.id,
        patch: {
          mode: nextMode,
          unreadCount: 0,
          autoResumeAt: autoResumeAtIso,
          pauseReason: nextPauseReason,
        },
      });
      return res.json({
        success: true,
        ...(updatedConfig ? { config: updatedConfig } : {}),
        conversationPatch: {
          id: conv.id,
          mode: nextMode,
          unreadCount: 0,
          autoResumeAt: autoResumeAtIso,
          pauseReason: nextPauseReason,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cambiando modo' });
    }
  });

  router.post('/conversations/:id/complete', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      cancelPendingDebounce(authCtx.store.id, conv.customerPhone, conv.realPhone);
      await updateConversationFields(prisma, conv.id, { completed: true, unreadCount: 0 });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: authCtx.store.id,
        conversationId: conv.id,
        patch: { completed: true, unreadCount: 0 },
      });
      return res.json({
        success: true,
        conversationPatch: { id: conv.id, completed: true, unreadCount: 0 },
      });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error completando conversación' });
    }
  });

  router.post('/conversations/:id/reopen', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const [conv, cfg] = await Promise.all([
        getConversationMetaById(prisma, req.params.id),
        getOrCreateChatbotConfig(prisma, authCtx.store.id),
      ]);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      const isExcluded = isPhoneExcludedFromBot(
        cfg.excludedPhones,
        conv.customerPhone,
        conv.realPhone
      );
      const preserveSalePause =
        !isExcluded &&
        conv.pauseReason === 'sale' &&
        cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
      const nextPauseReason: ChatbotPauseReasonType | null = isExcluded
        ? conv.pauseReason
        : preserveSalePause
          ? 'sale'
          : 'manual';
      const nextAutoResumeAt = isExcluded || preserveSalePause
        ? null
        : computeAutoResumeAt(cfg.rules.manualResumeMode);
      const nextAutoResumeIso = nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null;

      await updateConversationFields(prisma, conv.id, {
        completed: false,
        mode: 'PERSONAL',
        pauseReason: nextPauseReason,
        autoResumeAt: nextAutoResumeAt,
        unreadCount: 0,
      });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: authCtx.store.id,
        conversationId: conv.id,
        patch: {
          completed: false,
          mode: 'PERSONAL',
          pauseReason: nextPauseReason,
          autoResumeAt: nextAutoResumeIso,
          unreadCount: 0,
        },
      });
      return res.json({
        success: true,
        conversationPatch: {
          id: conv.id,
          completed: false,
          mode: 'PERSONAL',
          pauseReason: nextPauseReason,
          autoResumeAt: nextAutoResumeIso,
          unreadCount: 0,
        },
      });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error reabriendo conversación' });
    }
  });

  router.post('/conversations/:id/reply', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const parsed = replyTextRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'El mensaje no puede estar vacío' });
      }
      const text = parsed.data.text;

      const [conv, cfg] = await Promise.all([
        getConversationMetaById(prisma, req.params.id),
        getOrCreateChatbotConfig(prisma, store.id),
      ]);

      if (!conv || conv.storeId !== store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      if (conv.completed) {
        return res.status(400).json({
          success: false,
          error: 'Este chat está completado. Reábrelo para volver a responder.',
        });
      }

      cancelPendingDebounce(store.id, conv.customerPhone, conv.realPhone);

      const preserveSalePause =
        conv.mode === 'PERSONAL' &&
        conv.pauseReason === 'sale' &&
        cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
      const nextPauseReason: ChatbotPauseReasonType = preserveSalePause ? 'sale' : 'manual';
      const savedMsg = await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'store',
        text,
        externalMessageId: null,
        deliveryStatus: 'sent',
      });
      const parsedReplyDate = savedMsg?.createdAt ? new Date(savedMsg.createdAt) : new Date();
      const replyAnchor = Number.isFinite(parsedReplyDate.getTime())
        ? parsedReplyDate
        : new Date();
      const nextAutoResumeAt = preserveSalePause
        ? null
        : computeAutoResumeAt(cfg.rules.manualResumeMode, replyAnchor);
      const nextAutoResumeIso = nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null;

      await updateConversationFields(prisma, conv.id, {
        mode: 'PERSONAL',
        pauseReason: nextPauseReason,
        autoResumeAt: nextAutoResumeAt,
        unreadCount: 0,
      });

      if (savedMsg) {
        publishStoreEvent({
          type: 'message:created',
          storeId: store.id,
          conversationId: conv.id,
          message: savedMsg,
          conversationPatch: {
            mode: 'PERSONAL',
            pauseReason: nextPauseReason,
            autoResumeAt: nextAutoResumeIso,
            unreadCount: 0,
            lastMessageAt: savedMsg.createdAt,
            lastMessagePreview: text.replace(/\n+/g, ' ').slice(0, 140),
          },
        });
      }

      if (savedMsg && cfg.connectionStatus === 'connected') {
        const transport = await resolveWhatsappTransportForStore(
          prisma,
          store.id,
          cfg.evolutionInstanceName
        );
        const targetPhone = conv.customerPhone;
        const sendPromise =
          transport.provider === 'meta_cloud'
            ? sendMetaTextMessage(transport.metaConfig, targetPhone, text, {
                realPhone: conv.realPhone,
              })
            : transport.provider === 'evolution' &&
                cfg.evolutionInstanceName &&
                getEvolutionConfig().isConfigured
              ? sendQueuedEvolutionAlert(
                  cfg.evolutionInstanceName,
                  targetPhone,
                  text,
                  conv.realPhone
                )
              : null;

        if (sendPromise) {
          void sendPromise
            .then(async (sent) => {
              if (sent.ok) {
                if (sent.resolvedTarget && sent.resolvedTarget !== targetPhone) {
                  await updateConversationFields(prisma, conv.id, {
                    customerPhone: sent.resolvedTarget,
                  }).catch(() => {});
                  publishStoreEvent({
                    type: 'conversation:updated',
                    storeId: store.id,
                    conversationId: conv.id,
                    patch: { customerPhone: sent.resolvedTarget },
                  });
                }
                if (sent.externalMessageId) {
                  await updateMessageById(prisma, savedMsg.id, {
                    externalMessageId: sent.externalMessageId,
                  });
                }
              } else {
                console.error('[Chatbot /reply] Error enviando a WhatsApp:', sent.error);
                await updateMessageById(prisma, savedMsg.id, { deliveryStatus: 'failed' });
                publishStoreEvent({
                  type: 'message:status',
                  storeId: store.id,
                  conversationId: conv.id,
                  messageId: savedMsg.id,
                  deliveryStatus: 'failed',
                });
              }
            })
            .catch(async (err) => {
              console.error('[Chatbot /reply] Error inesperado enviando a WhatsApp:', err);
              await updateMessageById(prisma, savedMsg.id, { deliveryStatus: 'failed' });
              publishStoreEvent({
                type: 'message:status',
                storeId: store.id,
                conversationId: conv.id,
                messageId: savedMsg.id,
                deliveryStatus: 'failed',
              });
            });
        }
      }

      return res.json({
        success: true,
        message: savedMsg,
        conversationPatch: {
          id: conv.id,
          mode: 'PERSONAL',
          pauseReason: nextPauseReason,
          autoResumeAt: nextAutoResumeIso,
          unreadCount: 0,
          lastMessageAt: savedMsg?.createdAt || new Date().toISOString(),
          lastMessagePreview: text.replace(/\n+/g, ' ').slice(0, 140),
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error enviando respuesta' });
    }
  });

  router.post(
    '/conversations/:id/reply-media',
    (req, res, next) => {
      chatbotMediaUpload.single('file')(req, res, (err: any) => {
        if (err) {
          if (err?.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
              success: false,
              error: 'El archivo supera el límite permitido de 16 MB',
            });
          }
          const msg = err?.message || 'Error procesando el archivo adjunto';
          return res.status(400).json({ success: false, error: msg });
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const authCtx = await resolveAuthorizedStoreLite(req, res);
        if (!authCtx) return;
        const { store } = authCtx;

        const file = (req as any).file as Express.Multer.File | undefined;
        if (!file || !file.buffer || file.buffer.length === 0) {
          return res
            .status(400)
            .json({ success: false, error: 'Adjunta un archivo multimedia o audio' });
        }

        const caption = String(req.body?.caption || '').trim();
        const requestedType = String(req.body?.mediaType || '').trim().toLowerCase();
        const rawMime = String(file.mimetype || 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const detectedSig = detectFileSignature(file.buffer, rawMime);
        const mime =
          detectedSig?.mimeType ||
          (rawMime && rawMime !== 'application/octet-stream' ? rawMime : 'application/octet-stream');

        let storedMediaType: ChatbotMediaType = 'document';
        if (
          detectedSig?.category === 'image' ||
          requestedType === 'image' ||
          mime.startsWith('image/') ||
          /\.avif$/i.test(String(file.originalname || '').trim())
        ) {
          storedMediaType = 'image';
        } else if (
          detectedSig?.category === 'video' ||
          requestedType === 'video' ||
          mime.startsWith('video/')
        ) {
          storedMediaType = 'video';
        } else if (
          detectedSig?.category === 'audio' ||
          requestedType === 'audio' ||
          mime.startsWith('audio/')
        ) {
          storedMediaType = 'audio';
        }

        let outgoingMediaType: OutgoingWhatsappMediaType = 'document';
        if (
          storedMediaType === 'image' &&
          (detectedSig?.category === 'image' ||
            [
              'image/jpeg',
              'image/jpg',
              'image/png',
              'image/webp',
              'image/avif',
              'image/gif',
            ].includes(mime))
        ) {
          outgoingMediaType = 'image';
        } else if (storedMediaType === 'video' && mime === 'video/mp4') {
          outgoingMediaType = 'video';
        } else if (storedMediaType === 'audio') {
          outgoingMediaType = 'audio';
        }

        const [conv, cfg] = await Promise.all([
          getConversationMetaById(prisma, req.params.id),
          getOrCreateChatbotConfig(prisma, store.id),
        ]);

        if (!conv || conv.storeId !== store.id) {
          return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
        }
        if (conv.completed) {
          return res.status(400).json({
            success: false,
            error: 'Este chat está completado. Reábrelo para volver a responder.',
          });
        }

        cancelPendingDebounce(store.id, conv.customerPhone, conv.realPhone);

        const rawOriginalName = String(file.originalname || '').trim();
        const fallbackExt = inferChatbotMediaExtension(mime, storedMediaType);
        const cleanFileName =
          rawOriginalName && rawOriginalName !== 'blob'
            ? rawOriginalName
            : `${storedMediaType === 'audio' ? 'nota-voz' : storedMediaType}${fallbackExt}`;

        let mediaUrl: string | null = null;
        if (deps.uploadMediaBuffer) {
          const uploaded = await deps.uploadMediaBuffer(file.buffer, cleanFileName, mime);
          mediaUrl = uploaded?.url || null;
        }

        const preserveSalePause =
          conv.mode === 'PERSONAL' &&
          conv.pauseReason === 'sale' &&
          cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
        const nextPauseReason: ChatbotPauseReasonType = preserveSalePause ? 'sale' : 'manual';
        const savedMsg = await appendChatMessage(prisma, {
          conversationId: conv.id,
          sender: 'store',
          text: caption,
          mediaUrl,
          mediaType: storedMediaType,
          mediaMimeType: mime,
          mediaFileName: cleanFileName,
          externalMessageId: null,
          deliveryStatus: 'sent',
        });
        const parsedReplyDate = savedMsg?.createdAt ? new Date(savedMsg.createdAt) : new Date();
        const replyAnchor = Number.isFinite(parsedReplyDate.getTime())
          ? parsedReplyDate
          : new Date();
        const nextAutoResumeAt = preserveSalePause
          ? null
          : computeAutoResumeAt(cfg.rules.manualResumeMode, replyAnchor);
        const nextAutoResumeIso = nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null;

        await updateConversationFields(prisma, conv.id, {
          mode: 'PERSONAL',
          pauseReason: nextPauseReason,
          autoResumeAt: nextAutoResumeAt,
          unreadCount: 0,
        });

        const preview = formatChatbotMessagePreview(caption, storedMediaType, cleanFileName);

        if (savedMsg) {
          publishStoreEvent({
            type: 'message:created',
            storeId: store.id,
            conversationId: conv.id,
            message: savedMsg,
            conversationPatch: {
              mode: 'PERSONAL',
              pauseReason: nextPauseReason,
              autoResumeAt: nextAutoResumeIso,
              unreadCount: 0,
              lastMessageAt: savedMsg.createdAt,
              lastMessagePreview: preview,
            },
          });
        }

        if (savedMsg && cfg.connectionStatus === 'connected') {
          const transport = await resolveWhatsappTransportForStore(
            prisma,
            store.id,
            cfg.evolutionInstanceName
          );
          const targetPhone = conv.customerPhone;
          const sendMediaPromise =
            transport.provider === 'meta_cloud'
              ? sendMetaMediaMessage(transport.metaConfig, targetPhone, {
                  buffer: file.buffer,
                  mediaType: outgoingMediaType,
                  mimeType: mime,
                  caption: caption || undefined,
                  filename: cleanFileName,
                  realPhone: conv.realPhone,
                })
              : transport.provider === 'evolution' &&
                  cfg.evolutionInstanceName &&
                  getEvolutionConfig().isConfigured
                ? sendQueuedEvolutionMedia(
                    cfg.evolutionInstanceName,
                    targetPhone,
                    {
                      buffer: file.buffer,
                      mediaType: outgoingMediaType,
                      caption: caption || undefined,
                      filename: cleanFileName,
                    },
                    conv.realPhone
                  )
                : null;

          if (sendMediaPromise) {
            void sendMediaPromise
              .then(async (sent) => {
                if (sent.ok) {
                  if (sent.resolvedTarget && sent.resolvedTarget !== targetPhone) {
                    await updateConversationFields(prisma, conv.id, {
                      customerPhone: sent.resolvedTarget,
                    }).catch(() => {});
                    publishStoreEvent({
                      type: 'conversation:updated',
                      storeId: store.id,
                      conversationId: conv.id,
                      patch: { customerPhone: sent.resolvedTarget },
                    });
                  }
                  if (sent.externalMessageId) {
                    await updateMessageById(prisma, savedMsg.id, {
                      externalMessageId: sent.externalMessageId,
                    });
                  }
                } else {
                  console.error('[Chatbot /reply-media] Error enviando a WhatsApp:', sent.error);
                  await updateMessageById(prisma, savedMsg.id, { deliveryStatus: 'failed' });
                  publishStoreEvent({
                    type: 'message:status',
                    storeId: store.id,
                    conversationId: conv.id,
                    messageId: savedMsg.id,
                    deliveryStatus: 'failed',
                  });
                }
              })
              .catch(async (err) => {
                console.error(
                  '[Chatbot /reply-media] Error inesperado enviando a WhatsApp:',
                  err
                );
                await updateMessageById(prisma, savedMsg.id, { deliveryStatus: 'failed' });
                publishStoreEvent({
                  type: 'message:status',
                  storeId: store.id,
                  conversationId: conv.id,
                  messageId: savedMsg.id,
                  deliveryStatus: 'failed',
                });
              });
          }
        }

        return res.json({
          success: true,
          message: savedMsg,
          conversationPatch: {
            id: conv.id,
            mode: 'PERSONAL',
            pauseReason: nextPauseReason,
            autoResumeAt: nextAutoResumeIso,
            unreadCount: 0,
            lastMessageAt: savedMsg?.createdAt || new Date().toISOString(),
            lastMessagePreview: preview,
          },
        });
      } catch (err: any) {
        if (err instanceof StorageValidationError) {
          return res.status(err.statusCode).json({
            success: false,
            error: err.message,
          });
        }
        return res.status(500).json({
          success: false,
          error: err?.message || 'Error enviando archivo multimedia',
        });
      }
    }
  );
}
