import fs from 'node:fs';
import path from 'node:path';
import { acquireDistributedLock } from '../../core';
import {
  HUMAN_CHUNK_GAP_MAX_MS,
  getEvolutionConfig,
  isLidJid,
  normalizeWhatsappNumber,
  sendEvolutionPresence,
  sendHumanLikeReply,
  sendQueuedEvolutionMedia,
  type OutgoingWhatsappMediaType,
} from '../../chatbot/evolutionClient';
import {
  markMetaMessageReadAndTyping,
  resolveWhatsappTransportForStore,
  sendMetaMediaMessage,
  sendMetaTextMessage,
} from '../../chatbot/metaCloudClient';
import {
  buildStoreContextFromFullStore,
  evaluateOfflineSchedule,
  formatMoney,
  generateOrderCode,
  getCachedStoreContext,
  setCachedStoreContext,
} from '../../chatbot/storeContext';
import {
  createEmptyCartState,
  detectStorefrontOnlineOrder,
  formatConfiguredOnlinePaymentMessage,
  preserveSessionMediaHistory,
  runChatbotAiTurn,
  type ExistingOnlineOrderInfo,
  type OrderLookupResult,
  type OutboundMediaItem,
  type OutboundTurnMessage,
} from '../../chatbot/aiEngine';
import { describeChatbotMedia, transcribeChatbotAudio } from '../../chatbot/aiProvider';
import { DEFAULT_MEDIA_INSTRUCTIONS } from '../../chatbot/agentConfigTypes';
import type {
  ChatbotConversationRecord,
  ChatbotMediaType,
} from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { dispatchPaymentReceiptPush } from '../../push/pushService';
import {
  decryptPrivatePayload,
  detectFileSignature,
  isValidPrivateMediaUrl,
  redactStorageKeyForLog,
} from '../../privateMediaCrypto';
import {
  extractStorageKey,
  localUploadsDir,
  readPrivateObjectFromStorage,
} from '../media_r2/mediaR2Service';
import { createFullOrder } from '../orders';
import { createMercadoPagoOrderPaymentLink } from '../shipping_payments/mercadoPagoOrdersService';
import {
  appendChatMessage,
  computeAutoResumeAt,
  findCustomerContextForChatbotInRepo,
  findOrderForChatbotLookupInRepo,
  findOrderForOnlineIntakeInRepo,
  formatChatbotMessagePreview,
  getAgentConfigForStore,
  getConversationById,
  getConversationMetaById,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isPhoneExcludedFromBot,
  preserveCartCrmMeta,
  resolveResumeModeForPauseReason,
  updateConversationFields,
  updateMessageById,
  upsertCustomerMemorySummaryInRepo,
} from './chatbotRepo';
import {
  FIVE_MINUTES_MS,
  MAX_DEBOUNCE_WAIT_MS,
  MAX_MESSAGES_PER_MINUTE,
  ONE_MINUTE_MS,
  TEN_MINUTES_MS,
  TWENTY_FOUR_HOURS_MS,
  buildOrderTrackingUrl,
  computeAdaptiveDebounceMs,
  decodeBase64MediaPayload,
  getCanonicalQueueKey,
  getFallbackMediaText,
  type ChatbotRuntime,
  type DebouncedIncomingItem,
} from './chatbotRuntime';

export function createChatbotAiOrchestrator(runtime: ChatbotRuntime) {
  const {
    prisma,
    pendingDebounceByKey,
    readyBatchesByKey,
    activeAiRunnerKeys,
    resolveStoreDebounceMs,
    resolveStoreMaxMessagesBeforeGrouping,
    cancelPendingDebounce,
    getCachedFullStoreForChatbot,
  } = runtime;

  const emitBotTyping = (storeId: string, conversationId: string, isTyping: boolean) => {
    publishStoreEvent({
      type: 'conversation:typing',
      storeId,
      conversationId,
      sender: 'bot',
      isTyping,
    });
  };

  const hasPendingDebounceForConversation = (storeId: string, conversationId: string): boolean => {
    for (const bucket of pendingDebounceByKey.values()) {
      if (bucket.storeId === storeId && bucket.conversationId === conversationId) {
        return true;
      }
    }
    return false;
  };

  const hasQueuedReadyForConversation = (storeId: string, conversationId: string): boolean => {
    for (const entry of readyBatchesByKey.values()) {
      if (entry.storeId === storeId && entry.conversationId === conversationId) {
        return true;
      }
    }
    return false;
  };

  const consumeNewerQueuedItemsForKey = (
    key: string,
    existingItems: DebouncedIncomingItem[]
  ): DebouncedIncomingItem[] => {
    const seenIds = new Set(existingItems.map((it) => it.savedMessageId));
    const collected: DebouncedIncomingItem[] = [];

    const ready = readyBatchesByKey.get(key);
    if (ready) {
      readyBatchesByKey.delete(key);
      for (const it of ready.items) {
        if (!seenIds.has(it.savedMessageId)) {
          seenIds.add(it.savedMessageId);
          collected.push(it);
        }
      }
    }

    const pending = pendingDebounceByKey.get(key);
    if (pending) {
      if (pending.timer) {
        clearTimeout(pending.timer);
        pending.timer = null;
      }
      pendingDebounceByKey.delete(key);
      for (const it of pending.items) {
        if (!seenIds.has(it.savedMessageId)) {
          seenIds.add(it.savedMessageId);
          collected.push(it);
        }
      }
    }

    return collected;
  };

  async function ingestIncomingCustomerMessage(params: {
    storeId: string;
    customerPhone: string;
    realPhone?: string | null;
    customerName?: string | null;
    text: string;
    mediaUrl?: string | null;
    mediaType?: ChatbotMediaType | null;
    mediaMimeType?: string | null;
    mediaFileName?: string | null;
    isUnsupportedMedia?: boolean;
    messageTimestampMs?: number | null;
    externalMessageId?: string | null;
    isSimulated?: boolean;
  }): Promise<{
    shouldReply: boolean;
    conversation: ChatbotConversationRecord;
    savedMessageId?: string;
    isNew?: boolean;
    reopenedFromCompleted?: boolean;
  }> {
    const {
      storeId,
      customerPhone,
      realPhone,
      customerName,
      text,
      mediaUrl,
      mediaType,
      mediaMimeType,
      mediaFileName,
      isUnsupportedMedia,
      messageTimestampMs,
      externalMessageId,
      isSimulated,
    } = params;

    const [cfg, convResult] = await Promise.all([
      getOrCreateChatbotConfig(prisma, storeId),
      getOrCreateConversation(prisma, storeId, customerPhone, customerName, realPhone),
    ]);
    const conv = convResult.conversation;
    const isNew = convResult.isNew;

    const messageTextToSave =
      isUnsupportedMedia && !mediaUrl && !text
        ? mediaType
          ? getFallbackMediaText(mediaType, false, mediaFileName)
          : '[Archivo multimedia / audio / sticker recibido]'
        : text;

    const savedIncoming = await appendChatMessage(prisma, {
      conversationId: conv.id,
      sender: 'client',
      text: messageTextToSave,
      mediaUrl: mediaUrl ?? null,
      mediaType: mediaType ?? null,
      mediaMimeType: mediaMimeType ?? null,
      mediaFileName: mediaFileName ?? null,
      externalMessageId: externalMessageId || null,
      deliveryStatus: 'delivered',
      incrementUnread: true,
    });

    if (!savedIncoming) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    const isExcluded = isPhoneExcludedFromBot(
      cfg.excludedPhones,
      conv.customerPhone,
      conv.realPhone,
      customerPhone,
      realPhone
    );

    const isStaleIncoming = Boolean(
      messageTimestampMs && Date.now() - messageTimestampMs > TEN_MINUTES_MS
    );

    const parsedSavedIncomingDate = new Date(savedIncoming.createdAt);
    const savedMsgAnchor = Number.isFinite(parsedSavedIncomingDate.getTime())
      ? parsedSavedIncomingDate
      : new Date();

    let reopenedFromCompleted = false;
    const convPatch: Record<string, any> = {};
    if (conv.completed) {
      const preserveSalePause =
        !isExcluded &&
        conv.pauseReason === 'sale' &&
        cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
      const reopenedMode: 'IA' | 'PERSONAL' =
        isExcluded || preserveSalePause ? 'PERSONAL' : 'IA';
      reopenedFromCompleted = true;
      conv.completed = false;
      conv.mode = reopenedMode;
      if (isExcluded) {
        conv.autoResumeAt = null;
        convPatch.autoResumeAt = null;
      } else if (preserveSalePause) {
        conv.pauseReason = 'sale';
        conv.autoResumeAt = null;
        convPatch.pauseReason = 'sale';
        convPatch.autoResumeAt = null;
      } else {
        conv.pauseReason = null;
        conv.autoResumeAt = null;
        convPatch.pauseReason = null;
        convPatch.autoResumeAt = null;
      }
      conv.cartData = preserveCartCrmMeta(conv.cartData, createEmptyCartState());
      conv.cartUpdatedAt = null;
      convPatch.completed = false;
      convPatch.mode = reopenedMode;
      convPatch.cartData = conv.cartData;
      convPatch.cartUpdatedAt = null;
    } else if (isExcluded && (conv.mode !== 'PERSONAL' || conv.autoResumeAt !== null)) {
      conv.mode = 'PERSONAL';
      conv.autoResumeAt = null;
      convPatch.mode = 'PERSONAL';
      convPatch.autoResumeAt = null;
    } else if (
      cfg.isEnabled &&
      cfg.sellerActive &&
      cfg.channels.whatsapp &&
      !isExcluded &&
      conv.mode === 'PERSONAL' &&
      conv.autoResumeAt &&
      new Date(conv.autoResumeAt).getTime() <= Date.now()
    ) {
      conv.mode = 'IA';
      conv.pauseReason = null;
      conv.autoResumeAt = null;
      convPatch.mode = 'IA';
      convPatch.pauseReason = null;
      convPatch.autoResumeAt = null;
    } else if (
      isNew &&
      !isSimulated &&
      isStaleIncoming &&
      !isExcluded &&
      cfg.rules.historyWhenOccurs !== 'No se pausa por este motivo'
    ) {
      const historyResumeAt = computeAutoResumeAt(cfg.rules.historyResumeMode, savedMsgAnchor);
      conv.mode = 'PERSONAL';
      conv.pauseReason = 'history';
      conv.autoResumeAt = historyResumeAt ? historyResumeAt.toISOString() : null;
      convPatch.mode = 'PERSONAL';
      convPatch.pauseReason = 'history';
      convPatch.autoResumeAt = historyResumeAt;
    } else if (
      !isExcluded &&
      !isStaleIncoming &&
      conv.mode === 'PERSONAL' &&
      conv.pauseReason !== 'sale'
    ) {
      const activeResumeMode = resolveResumeModeForPauseReason(cfg.rules, conv.pauseReason);
      const nextAutoResumeAt = activeResumeMode
        ? computeAutoResumeAt(activeResumeMode, savedMsgAnchor)
        : null;
      const nextAutoResumeIso = nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null;
      if (nextAutoResumeIso !== conv.autoResumeAt) {
        conv.autoResumeAt = nextAutoResumeIso;
        convPatch.autoResumeAt = nextAutoResumeAt;
      }
    }

    if (customerName && (!conv.customerName || conv.customerName === 'Cliente de prueba')) {
      conv.customerName = customerName;
      convPatch.customerName = customerName;
    }

    if (Object.keys(convPatch).length > 0) {
      await updateConversationFields(prisma, conv.id, convPatch);
    }

    publishStoreEvent({
      type: 'message:created',
      storeId,
      conversationId: conv.id,
      message: savedIncoming,
      conversationPatch: {
        channel: conv.channel,
        customerPhone: conv.customerPhone,
        realPhone: conv.realPhone,
        customerName: conv.customerName,
        mode: conv.mode,
        pauseReason: conv.pauseReason,
        completed: conv.completed,
        unreadCount: (conv.unreadCount || 0) + 1,
        leadTemperature: conv.leadTemperature,
        autoResumeAt: conv.autoResumeAt,
        tagIds: conv.tagIds,
        lastMessageAt: savedIncoming.createdAt,
        lastMessagePreview: formatChatbotMessagePreview(
          savedIncoming.text,
          savedIncoming.mediaType,
          savedIncoming.mediaFileName
        ),
      },
    });

    if (isStaleIncoming) {
      console.warn(`[Chatbot AI] Skip auto-reply: mensaje antiguo/stale conv=${conv.id}`);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    if (isExcluded) {
      console.warn(`[Chatbot AI] Skip auto-reply: número excluido conv=${conv.id}`);
      cancelPendingDebounce(storeId, conv.customerPhone, conv.realPhone, customerPhone, realPhone);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    const canAutoReply =
      cfg.isEnabled &&
      cfg.sellerActive &&
      cfg.channels.whatsapp &&
      conv.mode === 'IA' &&
      (isSimulated || cfg.connectionStatus === 'connected');

    if (!canAutoReply) {
      console.info(
        `[Chatbot AI] Skip auto-reply: canAutoReply=false conv=${conv.id} mode=${conv.mode} enabled=${cfg.isEnabled} sellerActive=${cfg.sellerActive} wa=${cfg.channels.whatsapp} status=${cfg.connectionStatus}`
      );
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    const now = new Date();
    if (conv.rateLimitBlockedUntil && new Date(conv.rateLimitBlockedUntil).getTime() > now.getTime()) {
      console.warn(`[Chatbot AI] Skip auto-reply: rate-limit activo conv=${conv.id} hasta=${conv.rateLimitBlockedUntil}`);
      cancelPendingDebounce(storeId, conv.customerPhone, conv.realPhone, customerPhone, realPhone);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }
    const winStartMs = conv.rateLimitWindowStart ? new Date(conv.rateLimitWindowStart).getTime() : 0;
    let nextCount = 1;
    let nextWindowStart = now;
    if (winStartMs && now.getTime() - winStartMs < ONE_MINUTE_MS) {
      nextCount = (conv.rateLimitCount || 0) + 1;
      nextWindowStart = new Date(winStartMs);
    }
    if (nextCount > MAX_MESSAGES_PER_MINUTE) {
      console.warn(`[Chatbot AI] Skip auto-reply: excedió ${MAX_MESSAGES_PER_MINUTE} msgs/min conv=${conv.id}`);
      cancelPendingDebounce(storeId, conv.customerPhone, conv.realPhone, customerPhone, realPhone);
      const blockedUntil = new Date(now.getTime() + FIVE_MINUTES_MS);
      await updateConversationFields(prisma, conv.id, {
        rateLimitWindowStart: nextWindowStart,
        rateLimitCount: nextCount,
        rateLimitBlockedUntil: blockedUntil,
      });
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }
    await updateConversationFields(prisma, conv.id, {
      rateLimitWindowStart: nextWindowStart,
      rateLimitCount: nextCount,
      rateLimitBlockedUntil: null,
    });

    if (!isSimulated) {
      const isFirstBurstMessage = !hasPendingDebounceForConversation(storeId, conv.id);
      if (isFirstBurstMessage) {
        emitBotTyping(storeId, conv.id, true);
        if (
          cfg.evolutionInstanceName &&
          cfg.connectionStatus === 'connected' &&
          getEvolutionConfig().isConfigured
        ) {
          void sendEvolutionPresence(
            cfg.evolutionInstanceName,
            conv.customerPhone,
            'composing',
            false,
            conv.realPhone ?? realPhone
          );
        }
      }
    }

    return {
      shouldReply: true,
      conversation: conv,
      savedMessageId: savedIncoming.id,
      isNew,
      reopenedFromCompleted,
    };
  }

  async function executeBotTurnForBatch(params: {
    queueKey?: string;
    storeId: string;
    fullStore?: any;
    customerPhone: string;
    realPhone?: string | null;
    items: DebouncedIncomingItem[];
    isNewConversation: boolean;
    reopenedFromCompleted: boolean;
    isSimulated?: boolean;
    baseUrl?: string;
  }): Promise<{
    conversation: ChatbotConversationRecord;
    botReplied: boolean;
    botReplyText?: string;
    createdOrderId?: string;
  }> {
    const {
      queueKey: providedQueueKey,
      storeId,
      fullStore: providedFullStore,
      customerPhone,
      realPhone,
      items: initialItems,
      isNewConversation,
      reopenedFromCompleted,
      isSimulated,
      baseUrl,
    } = params;

    let activeItems = [...initialItems];
    const [cfg, initialConvResult] = await Promise.all([
      getOrCreateChatbotConfig(prisma, storeId),
      getOrCreateConversation(prisma, storeId, customerPhone, undefined, realPhone),
    ]);
    let conv = initialConvResult.conversation;
    const replyTarget = conv.customerPhone;
    const fallbackRealPhone = conv.realPhone ?? realPhone ?? null;
    const queueKey =
      providedQueueKey || getCanonicalQueueKey(storeId, customerPhone, fallbackRealPhone);

    let emittedTyping = false;
    try {
      const isExcludedNow = isPhoneExcludedFromBot(
        cfg.excludedPhones,
        conv.customerPhone,
        conv.realPhone,
        customerPhone,
        realPhone
      );
      const isRateLimitedNow = Boolean(
        conv.rateLimitBlockedUntil && new Date(conv.rateLimitBlockedUntil).getTime() > Date.now()
      );
      const canAutoReply =
        cfg.isEnabled &&
        cfg.sellerActive &&
        cfg.channels.whatsapp &&
        !isExcludedNow &&
        !isRateLimitedNow &&
        !conv.completed &&
        conv.mode === 'IA' &&
        (isSimulated || cfg.connectionStatus === 'connected');

      if (!canAutoReply || activeItems.length === 0) {
        return { conversation: conv, botReplied: false };
      }

      const initialTextParts = activeItems
        .filter((it) => !it.isUnsupportedMedia && it.text.trim())
        .map((it) => it.text.trim());
      const initialCombinedText = initialTextParts.join('\n').trim();
      const onlyUnsupportedMedia =
        initialTextParts.length === 0 && activeItems.some((it) => it.isUnsupportedMedia);

      if (!initialCombinedText && !onlyUnsupportedMedia) {
        return { conversation: conv, botReplied: false };
      }

      if (!isSimulated) {
        emitBotTyping(storeId, conv.id, true);
        emittedTyping = true;
      }

    const dispatchBotReply = async (
      replyText: string,
      sendOpts?: { skipReadDelay?: boolean; skipMarkRead?: boolean }
    ) => {
      const incomingIdForRead =
        [...activeItems].reverse().find((it) => it.externalMessageId)?.externalMessageId || null;
      const savedBot = await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: replyText,
        externalMessageId: null,
        deliveryStatus: 'sent',
      });

      if (savedBot) {
        publishStoreEvent({
          type: 'message:created',
          storeId,
          conversationId: conv.id,
          message: savedBot,
          conversationPatch: {
            customerPhone: replyTarget,
            realPhone: fallbackRealPhone,
            mode: conv.mode,
            completed: conv.completed,
            lastMessageAt: savedBot.createdAt,
            lastMessagePreview: savedBot.text.replace(/\n+/g, ' ').slice(0, 140),
          },
        });
      }

      if (!isSimulated && cfg.connectionStatus === 'connected') {
        const transport = await resolveWhatsappTransportForStore(
          prisma,
          storeId,
          cfg.evolutionInstanceName
        );
        try {
          if (transport.provider === 'meta_cloud') {
            if (!sendOpts?.skipMarkRead && incomingIdForRead) {
              void markMetaMessageReadAndTyping(transport.metaConfig, incomingIdForRead, false);
            }
            const sent = await sendMetaTextMessage(
              transport.metaConfig,
              replyTarget,
              replyText,
              { realPhone: fallbackRealPhone }
            );
            if (savedBot) {
              if (sent.ok) {
                if (sent.resolvedTarget && sent.resolvedTarget !== replyTarget) {
                  await updateConversationFields(prisma, conv.id, {
                    customerPhone: sent.resolvedTarget,
                  }).catch(() => {});
                  publishStoreEvent({
                    type: 'conversation:updated',
                    storeId,
                    conversationId: conv.id,
                    patch: { customerPhone: sent.resolvedTarget },
                  });
                }
                if (sent.externalMessageId) {
                  await updateMessageById(prisma, savedBot.id, {
                    externalMessageId: sent.externalMessageId,
                  });
                }
              } else {
                console.error('[Chatbot] Error enviando respuesta por Meta Cloud API:', sent.error);
                await updateMessageById(prisma, savedBot.id, { deliveryStatus: 'failed' });
                publishStoreEvent({
                  type: 'message:status',
                  storeId,
                  conversationId: conv.id,
                  messageId: savedBot.id,
                  deliveryStatus: 'failed',
                });
              }
            }
          } else if (
            transport.provider === 'evolution' &&
            cfg.evolutionInstanceName &&
            getEvolutionConfig().isConfigured
          ) {
            const instanceName = cfg.evolutionInstanceName;
            const sent = await sendHumanLikeReply(
              instanceName,
              replyTarget,
              replyText,
              incomingIdForRead,
              fallbackRealPhone,
              sendOpts
            );
            if (savedBot) {
              if (sent.ok) {
                if (sent.resolvedTarget && sent.resolvedTarget !== replyTarget) {
                  await updateConversationFields(prisma, conv.id, {
                    customerPhone: sent.resolvedTarget,
                  }).catch(() => {});
                  publishStoreEvent({
                    type: 'conversation:updated',
                    storeId,
                    conversationId: conv.id,
                    patch: { customerPhone: sent.resolvedTarget },
                  });
                }
                if (sent.externalMessageId) {
                  await updateMessageById(prisma, savedBot.id, {
                    externalMessageId: sent.externalMessageId,
                  });
                }
              } else {
                console.error('[Chatbot] Error enviando respuesta por WhatsApp:', sent.error);
                await updateMessageById(prisma, savedBot.id, { deliveryStatus: 'failed' });
                publishStoreEvent({
                  type: 'message:status',
                  storeId,
                  conversationId: conv.id,
                  messageId: savedBot.id,
                  deliveryStatus: 'failed',
                });
              }
            }
          }
        } catch (err) {
          console.error('[Chatbot] Error inesperado en envío por WhatsApp:', err);
          if (savedBot) {
            await updateMessageById(prisma, savedBot.id, { deliveryStatus: 'failed' });
            publishStoreEvent({
              type: 'message:status',
              storeId,
              conversationId: conv.id,
              messageId: savedBot.id,
              deliveryStatus: 'failed',
            });
          }
        }
      }
    };

    const extractExtFromMediaSource = (rawUrl: string): string => {
      const clean = String(rawUrl || '').trim();
      if (!clean) return '';
      const dataMatch = clean.match(/^data:[^/;]+\/([a-z0-9.+-]+)(?:;[^,]*)?,/i);
      if (dataMatch) {
        const sub = dataMatch[1].toLowerCase().replace(/^x-/, '').split('+')[0];
        if (sub === 'jpeg') return 'jpg';
        if (/^[a-z0-9]{1,8}$/.test(sub)) return sub;
        return '';
      }
      try {
        const parsed = new URL(clean, 'http://local');
        if (parsed.pathname === '/api/media/private') {
          const privKey = parsed.searchParams.get('key') || '';
          const privExt = path.extname(privKey).slice(1).toLowerCase();
          if (/^[a-z0-9]{1,8}$/.test(privExt)) return privExt;
        }
        const pathExt = path.extname(parsed.pathname).slice(1).toLowerCase();
        if (/^[a-z0-9]{1,8}$/.test(pathExt)) return pathExt;
      } catch {
        // ignore URL parse error
      }
      return '';
    };

    const resolveOutboundMediaBuffer = async (
      rawUrl: string
    ): Promise<{ buffer: Buffer; mimeType?: string } | null> => {
      const cleanUrl = String(rawUrl || '').trim();
      if (!cleanUrl) return null;
      if (/^data:/i.test(cleanUrl)) {
        return decodeBase64MediaPayload(cleanUrl);
      }

      try {
        const parsed = new URL(cleanUrl, 'http://local');
        if (parsed.pathname === '/api/media/private') {
          const privUrl = `/api/media/private?${parsed.searchParams.toString()}`;
          if (isValidPrivateMediaUrl(privUrl)) {
            const key = (parsed.searchParams.get('key') || '').trim().replace(/^\/+/, '');
            const stored = key ? await readPrivateObjectFromStorage(key) : null;
            if (stored && stored.raw.length > 0) {
              const dec = decryptPrivatePayload(stored.raw);
              if (dec.data.length > 0) {
                const sig = detectFileSignature(dec.data, dec.meta?.mimeType);
                return {
                  buffer: dec.data,
                  mimeType: sig?.mimeType || dec.meta?.mimeType,
                };
              }
            }
          }
          return null;
        }

        if (parsed.pathname.startsWith('/uploads/')) {
          const relPath = decodeURIComponent(parsed.pathname).replace(/^\/uploads\//i, '');
          const fullPath = path.resolve(localUploadsDir, relPath);
          if (fullPath.startsWith(localUploadsDir + path.sep) && fs.existsSync(fullPath)) {
            const buf = fs.readFileSync(fullPath);
            if (buf.length > 0) {
              const sig = detectFileSignature(buf);
              return { buffer: buf, mimeType: sig?.mimeType };
            }
          }
        }
      } catch {
        // Fall back to HTTP fetch / R2 read below
      }

      let targetUrl = cleanUrl;
      if (targetUrl.startsWith('/') && baseUrl) {
        targetUrl = `${baseUrl.replace(/\/+$/, '')}${targetUrl}`;
      }
      if (/^https?:\/\//i.test(targetUrl)) {
        try {
          const resp = await fetch(targetUrl, {
            signal: AbortSignal.timeout(15_000),
          });
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            const buffer = Buffer.from(arr);
            if (buffer.length > 0) {
              const ct = resp.headers.get('content-type') || undefined;
              return { buffer, mimeType: ct };
            }
          } else {
            console.warn(
              `[Chatbot Media] HTTP ${resp.status} descargando media saliente (${redactStorageKeyForLog(cleanUrl)})`
            );
          }
        } catch (err: any) {
          console.warn(
            `[Chatbot Media] Error descargando media saliente (${redactStorageKeyForLog(cleanUrl)}):`,
            err?.message || err
          );
        }
      }

      const ownedKey = extractStorageKey(cleanUrl);
      if (ownedKey) {
        try {
          const stored = await readPrivateObjectFromStorage(ownedKey);
          if (stored && stored.raw.length > 0) {
            const sig = detectFileSignature(stored.raw, stored.s3ContentType);
            return {
              buffer: stored.raw,
              mimeType: sig?.mimeType || stored.s3ContentType,
            };
          }
        } catch {
          // ignore fallback read error
        }
      }

      return null;
    };

    const dispatchSingleMediaItem = async (media: OutboundMediaItem, captionOverride?: string) => {
      const cleanTitle = String(media.title || 'Archivo').trim();
      const captionText = String(captionOverride || cleanTitle || 'Archivo').trim();
      const cleanUrl = String(media.url || '').trim();
      if (!cleanUrl) return;

      if (media.type === 'link') {
        const linkText = captionOverride ? `${captionOverride}\n${cleanUrl}` : `🔗 *${cleanTitle}*\n${cleanUrl}`;
        await dispatchBotReply(linkText);
        return;
      }

      const msgMediaType: ChatbotMediaType =
        media.type === 'pdf'
          ? 'document'
          : media.type === 'audio'
            ? 'audio'
            : media.type === 'video'
              ? 'video'
              : 'image';
      const outgoingMediaType: OutgoingWhatsappMediaType =
        media.type === 'pdf'
          ? 'document'
          : media.type === 'audio'
            ? 'audio'
            : media.type === 'video'
              ? 'video'
              : 'image';
      const safeFileBase =
        cleanTitle
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'archivo';
      const inferredExt = extractExtFromMediaSource(cleanUrl);
      const defaultExt =
        media.type === 'pdf'
          ? 'pdf'
          : media.type === 'audio'
            ? inferredExt || 'mp3'
            : media.type === 'video'
              ? inferredExt || 'mp4'
              : inferredExt || 'jpg';
      const fileName = safeFileBase.endsWith(`.${defaultExt}`)
        ? safeFileBase
        : `${safeFileBase}.${defaultExt}`;

      const savedMedia = await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: captionText,
        mediaUrl: cleanUrl,
        mediaType: msgMediaType,
        mediaFileName: fileName,
        externalMessageId: null,
        deliveryStatus: 'sent',
      });

      if (savedMedia) {
        publishStoreEvent({
          type: 'message:created',
          storeId,
          conversationId: conv.id,
          message: savedMedia,
          conversationPatch: {
            customerPhone: replyTarget,
            realPhone: fallbackRealPhone,
            mode: conv.mode,
            completed: conv.completed,
            lastMessageAt: savedMedia.createdAt,
            lastMessagePreview: formatChatbotMessagePreview(captionText, msgMediaType, fileName),
          },
        });
      }

      if (!isSimulated && cfg.connectionStatus === 'connected') {
        const transport = await resolveWhatsappTransportForStore(
          prisma,
          storeId,
          cfg.evolutionInstanceName
        );
        if (transport.provider === 'meta_cloud') {
          const resolved = await resolveOutboundMediaBuffer(cleanUrl);
          const sent = resolved?.buffer
            ? await sendMetaMediaMessage(transport.metaConfig, replyTarget, {
                buffer: resolved.buffer,
                mediaType: outgoingMediaType,
                mimeType: resolved.mimeType,
                caption: captionText,
                filename: fileName,
                realPhone: fallbackRealPhone,
              }).catch((err) => ({ ok: false as const, error: String(err) }))
            : /^https?:\/\//i.test(cleanUrl) && !cleanUrl.includes('/api/media/private')
              ? await sendMetaMediaMessage(transport.metaConfig, replyTarget, {
                  url: cleanUrl,
                  mediaType: outgoingMediaType,
                  caption: captionText,
                  filename: fileName,
                  realPhone: fallbackRealPhone,
                }).catch((err) => ({ ok: false as const, error: String(err) }))
              : { ok: false as const, error: 'Archivo multimedia inaccesible' };

          if (savedMedia) {
            if (sent.ok) {
              if ('resolvedTarget' in sent && sent.resolvedTarget && sent.resolvedTarget !== replyTarget) {
                await updateConversationFields(prisma, conv.id, {
                  customerPhone: sent.resolvedTarget,
                }).catch(() => {});
              }
              if ('externalMessageId' in sent && sent.externalMessageId) {
                await updateMessageById(prisma, savedMedia.id, {
                  externalMessageId: sent.externalMessageId,
                });
              }
            } else {
              console.error(
                `[Chatbot] Error enviando ${outgoingMediaType} (${fileName}) por Meta Cloud API a ${replyTarget}:`,
                sent.error
              );
              await updateMessageById(prisma, savedMedia.id, { deliveryStatus: 'failed' });
              publishStoreEvent({
                type: 'message:status',
                storeId,
                conversationId: conv.id,
                messageId: savedMedia.id,
                deliveryStatus: 'failed',
              });
            }
          }
        } else if (
          transport.provider === 'evolution' &&
          cfg.evolutionInstanceName &&
          getEvolutionConfig().isConfigured
        ) {
          const resolved = await resolveOutboundMediaBuffer(cleanUrl);
          if (resolved?.buffer) {
            const sent = await sendQueuedEvolutionMedia(
              cfg.evolutionInstanceName,
              replyTarget,
              {
                buffer: resolved.buffer,
                mediaType: outgoingMediaType,
                caption: captionText,
                filename: fileName,
              },
              fallbackRealPhone
            ).catch((err) => ({ ok: false as const, error: String(err) }));

            if (savedMedia) {
              if (sent.ok) {
                if ('resolvedTarget' in sent && sent.resolvedTarget && sent.resolvedTarget !== replyTarget) {
                  await updateConversationFields(prisma, conv.id, {
                    customerPhone: sent.resolvedTarget,
                  }).catch(() => {});
                }
                if ('externalMessageId' in sent && sent.externalMessageId) {
                  await updateMessageById(prisma, savedMedia.id, {
                    externalMessageId: sent.externalMessageId,
                  });
                }
              } else {
                console.error(
                  `[Chatbot] Error enviando ${outgoingMediaType} (${fileName}) en ${cfg.evolutionInstanceName} a ${replyTarget}:`,
                  sent.error
                );
                await updateMessageById(prisma, savedMedia.id, { deliveryStatus: 'failed' });
                publishStoreEvent({
                  type: 'message:status',
                  storeId,
                  conversationId: conv.id,
                  messageId: savedMedia.id,
                  deliveryStatus: 'failed',
                });
              }
            }
          } else if (/^https?:\/\//i.test(cleanUrl) && !cleanUrl.includes('/api/media/private')) {
            const mediaFallbackReadId =
              [...activeItems].reverse().find((it) => it.externalMessageId)?.externalMessageId || null;
            await sendHumanLikeReply(
              cfg.evolutionInstanceName,
              replyTarget,
              captionOverride ? `${captionOverride}\n${cleanUrl}` : `📎 *${cleanTitle}*\n${cleanUrl}`,
              mediaFallbackReadId,
              fallbackRealPhone
            ).catch(() => {});
          } else if (savedMedia) {
            console.error(
              `[Chatbot] No se pudo obtener el archivo multimedia (${redactStorageKeyForLog(cleanUrl)}) para ${replyTarget}.`
            );
            await updateMessageById(prisma, savedMedia.id, { deliveryStatus: 'failed' });
            publishStoreEvent({
              type: 'message:status',
              storeId,
              conversationId: conv.id,
              messageId: savedMedia.id,
              deliveryStatus: 'failed',
            });
          }
        }
      }
    };

    const dispatchOutboundMedia = async (mediaItems?: OutboundMediaItem[]) => {
      if (!Array.isArray(mediaItems) || mediaItems.length === 0) return;
      for (const media of mediaItems) {
        await dispatchSingleMediaItem(media);
      }
    };

    const dispatchTurnBubbles = async (
      messages?: OutboundTurnMessage[],
      fallbackText?: string,
      fallbackMedia?: OutboundMediaItem[]
    ) => {
      if (Array.isArray(messages) && messages.length > 0) {
        for (let idx = 0; idx < messages.length; idx++) {
          const msg = messages[idx];
          const textVal = msg.text?.trim() || '';
          if (msg.media) {
            await dispatchSingleMediaItem(msg.media, textVal || undefined);
          } else if (textVal) {
            await dispatchBotReply(textVal, {
              skipReadDelay: idx > 0,
              skipMarkRead: idx > 0,
            });
          }
          if (!isSimulated && idx < messages.length - 1 && HUMAN_CHUNK_GAP_MAX_MS > 0) {
            await new Promise((r) => setTimeout(r, 300));
          }
        }
        return;
      }
      if (fallbackText && fallbackText.trim()) {
        await dispatchBotReply(fallbackText.trim());
      }
      if (fallbackMedia && fallbackMedia.length > 0) {
        await dispatchOutboundMedia(fallbackMedia);
      }
    };

    let batchIds = new Set(activeItems.map((it) => it.savedMessageId));
    let historyBeforeBatch = conv.messages.filter((m) => !batchIds.has(m.id));

    const computeBotMsgsSinceStore = (msgs: typeof historyBeforeBatch) => {
      const out: typeof historyBeforeBatch = [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        const hm = msgs[i];
        if (hm.sender === 'store') break;
        if (hm.sender === 'bot') {
          out.push(hm);
        }
      }
      return out;
    };
    let botMsgsSinceStore = computeBotMsgsSinceStore(historyBeforeBatch);
    let lastBotMsgSinceStore = botMsgsSinceStore[0] || null;

    const isStillReadyToSend = async (): Promise<boolean> => {
      try {
        const [latestCfg, latestConv] = await Promise.all([
          getOrCreateChatbotConfig(prisma, storeId),
          getConversationMetaById(prisma, conv.id),
        ]);
        if (!latestCfg.isEnabled || !latestCfg.sellerActive || !latestCfg.channels.whatsapp) {
          console.info(`[Chatbot AI] Cancelado antes de enviar: config inactiva conv=${conv.id}`);
          return false;
        }
        if (!isSimulated && latestCfg.connectionStatus !== 'connected') {
          console.info(`[Chatbot AI] Cancelado antes de enviar: WhatsApp desconectado (${latestCfg.connectionStatus}) conv=${conv.id}`);
          return false;
        }
        if (!latestConv || latestConv.completed || latestConv.mode !== 'IA') {
          console.info(`[Chatbot AI] Cancelado antes de enviar: conv=${conv.id} mode=${latestConv?.mode} completed=${latestConv?.completed}`);
          return false;
        }
        if (
          isPhoneExcludedFromBot(
            latestCfg.excludedPhones,
            latestConv.customerPhone,
            latestConv.realPhone,
            customerPhone,
            realPhone
          )
        ) {
          console.info(`[Chatbot AI] Cancelado antes de enviar: número excluido conv=${conv.id}`);
          return false;
        }
        return true;
      } catch {
        return true;
      }
    };

    if (onlyUnsupportedMedia) {
      const unreadableKind = activeItems.find((it) => it.isUnsupportedMedia)?.unreadableMediaType || null;
      const quickLang = getCachedStoreContext(storeId)?.language || 'es';
      const UNREADABLE_AUDIO_NOTICE =
        quickLang === 'en'
          ? "I couldn't hear that voice message clearly. Could you send it as text, please?"
          : quickLang === 'pt'
            ? 'Não consegui ouvir bem esse áudio. Pode escrever por mensagem de texto, por favor?'
            : 'No pude escuchar bien ese audio. ¿Me lo escribes en un mensaje de texto, por favor?';
      const UNREADABLE_MEDIA_NOTICE =
        quickLang === 'en'
          ? "I couldn't open that media file properly. Could you tell me by text what you need, please?"
          : quickLang === 'pt'
            ? 'Não consegui abrir bem esse arquivo. Pode me contar por texto o que precisa, por favor?'
            : 'No pude abrir bien ese archivo multimedia. ¿Me cuentas por texto lo que necesitas, por favor?';
      const mediaReply =
        unreadableKind === 'audio' ? UNREADABLE_AUDIO_NOTICE : UNREADABLE_MEDIA_NOTICE;
      const alreadySentMediaNotice = botMsgsSinceStore.slice(0, 3).some(
        (m) =>
          (m.text.trim() === UNREADABLE_AUDIO_NOTICE ||
            m.text.trim() === UNREADABLE_MEDIA_NOTICE) &&
          Date.now() - new Date(m.createdAt).getTime() < TEN_MINUTES_MS
      );
      if (!(await isStillReadyToSend())) {
        return { conversation: conv, botReplied: false };
      }

      const shouldPauseOnHandoff =
        cfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
      if (shouldPauseOnHandoff) {
        const handoffResumeAt = computeAutoResumeAt(cfg.rules.handoffResumeMode);
        conv.mode = 'PERSONAL';
        conv.pauseReason = 'handoff';
        conv.autoResumeAt = handoffResumeAt ? handoffResumeAt.toISOString() : null;
        await updateConversationFields(prisma, conv.id, {
          mode: 'PERSONAL',
          pauseReason: 'handoff',
          autoResumeAt: handoffResumeAt,
        });
        publishStoreEvent({
          type: 'conversation:updated',
          storeId,
          conversationId: conv.id,
          patch: {
            mode: 'PERSONAL',
            pauseReason: 'handoff',
            autoResumeAt: handoffResumeAt ? handoffResumeAt.toISOString() : null,
          },
        });
      }

      if (alreadySentMediaNotice) {
        const updated = (await getConversationById(prisma, conv.id)) || conv;
        return { conversation: updated, botReplied: false };
      }
      await dispatchBotReply(mediaReply);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { conversation: updated, botReplied: true, botReplyText: mediaReply };
    }

    let currentCartData = conv.cartData;
    const isCartExpired = Boolean(
      conv.cartUpdatedAt &&
        Date.now() - new Date(conv.cartUpdatedAt).getTime() > TWENTY_FOUR_HOURS_MS
    );
    if (isCartExpired) {
      currentCartData = createEmptyCartState();
    }

    const customerPhoneDigits = String(conv.realPhone || conv.customerPhone || '').replace(/\D/g, '');
    const [resolvedFullStore, agentBundle, customerContext] = await Promise.all([
      providedFullStore ? Promise.resolve(providedFullStore) : getCachedFullStoreForChatbot(storeId),
      getAgentConfigForStore(
        prisma,
        storeId,
        providedFullStore?.businessName || 'Tu Tienda',
        providedFullStore?.username
      ),
      findCustomerContextForChatbotInRepo(
        prisma,
        storeId,
        customerPhoneDigits,
        conv.customerName
      ),
      isCartExpired
        ? updateConversationFields(prisma, conv.id, {
            cartData: currentCartData,
            cartUpdatedAt: null,
          })
        : Promise.resolve(),
    ]);
    if (!resolvedFullStore) {
      return { conversation: conv, botReplied: false };
    }
    const publishedAgentSnapshot = getEffectivePublishedAgentSnapshot(
      agentBundle,
      String(resolvedFullStore.businessName || 'Tu Tienda'),
      'publicado',
      resolvedFullStore.username
    );

    const cachedBaseCtx =
      !providedFullStore && !baseUrl ? getCachedStoreContext(storeId) : null;
    const baseCtx =
      cachedBaseCtx ||
      buildStoreContextFromFullStore(resolvedFullStore, baseUrl, {
        agentConfig: publishedAgentSnapshot,
      });
    if (!cachedBaseCtx && !providedFullStore && !baseUrl) {
      setCachedStoreContext(storeId, baseCtx);
    }
    const ctx = {
      ...baseCtx,
      agentConfig: publishedAgentSnapshot,
      ...(customerContext !== undefined ? { customerContext } : {}),
    };

    const offlineEval = evaluateOfflineSchedule(
      publishedAgentSnapshot.messages,
      ctx.openStatus,
      ctx.businessHoursTimezone,
      {
        businessName: ctx.businessName,
        sellerName: publishedAgentSnapshot.personality?.sellerName,
        customerName: conv.customerName || customerContext?.name,
        useCustomerName: publishedAgentSnapshot.personality?.useCustomerName,
      }
    );
    if (offlineEval.isOffline && offlineEval.replyText) {
      const alreadySentOffline = botMsgsSinceStore.slice(0, 3).some(
        (m) =>
          m.text.trim() === offlineEval.replyText!.trim() &&
          Date.now() - new Date(m.createdAt).getTime() < TEN_MINUTES_MS
      );
      if (alreadySentOffline) {
        return { conversation: conv, botReplied: false };
      }
      await dispatchBotReply(offlineEval.replyText);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return {
        conversation: updated,
        botReplied: true,
        botReplyText: offlineEval.replyText,
      };
    }

    const orderCustomerPhone =
      fallbackRealPhone ||
      (!isLidJid(replyTarget) ? normalizeWhatsappNumber(replyTarget) || replyTarget : replyTarget);

    const ensurePendingMercadoPagoCheckoutUrlForOrder = async (
      dbOrder: any,
      hintIsMercadoPago = false
    ): Promise<{ checkoutUrl: string | null; isPaid: boolean }> => {
      if (!dbOrder) return { checkoutUrl: null, isPaid: false };
      const payCond = String(dbOrder.paymentCondition || '').toLowerCase();
      const orderStatus = String(dbOrder.status || '');
      const workflowStage = String(dbOrder.workflowStage || '').toLowerCase();
      const onlinePayments = Array.isArray(dbOrder.onlinePayments) ? dbOrder.onlinePayments : [];
      const hasApprovedMp = onlinePayments.some((p: any) => p?.status === 'approved');
      if (payCond === 'completo' || hasApprovedMp) {
        return { checkoutUrl: null, isPaid: true };
      }
      if (
        orderStatus === 'Cancelado' ||
        workflowStage === 'cancelado' ||
        workflowStage === 'rechazado'
      ) {
        return { checkoutUrl: null, isPaid: false };
      }

      const isMpMethod =
        /mercado\s*pago|mercadopago|mercado_pago/i.test(String(dbOrder.paymentMethod || '')) ||
        hintIsMercadoPago;
      if (!isMpMethod) {
        return { checkoutUrl: null, isPaid: false };
      }

      const fullCents = Math.round((Number(dbOrder.amount) || 0) * 100);
      const pendingCents =
        payCond === 'parcial' && dbOrder.pendingPaymentAmount != null
          ? Math.round(Number(dbOrder.pendingPaymentAmount) * 100)
          : fullCents;
      const targetCents =
        pendingCents > 0 && pendingCents <= fullCents ? pendingCents : fullCents;

      const existingPending = onlinePayments.find(
        (p: any) =>
          p?.status === 'pending' &&
          Boolean(p?.checkoutUrl) &&
          Math.round((Number(p?.amount) || 0) * 100) === targetCents
      );
      if (existingPending?.checkoutUrl) {
        return { checkoutUrl: String(existingPending.checkoutUrl), isPaid: false };
      }

      if (!ctx.paymentConfig?.onlinePaymentEnabled || !ctx.paymentConfig?.mercadoPagoConnected) {
        return { checkoutUrl: null, isPaid: false };
      }
      if (targetCents <= 0) {
        return { checkoutUrl: null, isPaid: false };
      }

      const orderCurrency = String(dbOrder.currency || ctx.currencyCode || 'PEN')
        .trim()
        .toUpperCase();
      if (orderCurrency !== 'PEN') {
        return { checkoutUrl: null, isPaid: false };
      }

      try {
        const linkRes = await createMercadoPagoOrderPaymentLink({
          prisma,
          order: {
            id: String(dbOrder.id),
            storeId: String(dbOrder.storeId || ctx.storeId),
            orderNumber: dbOrder.orderNumber ?? null,
            amount: dbOrder.amount,
            currency: orderCurrency,
            status: orderStatus || 'Pendiente',
            workflowStage: workflowStage || 'en_validacion',
            paymentMethod: dbOrder.paymentMethod ?? (hintIsMercadoPago ? 'Mercado Pago' : null),
            paymentCondition: payCond || 'pendiente',
            pendingPaymentAmount: dbOrder.pendingPaymentAmount ?? null,
            shippingCost: dbOrder.shippingCost ?? 0,
            customerName: dbOrder.customerName ?? conv.customerName ?? null,
            customerEmail: dbOrder.customerEmail ?? customerContext?.email ?? null,
            customerPhone:
              dbOrder.customerPhone ?? conv.realPhone ?? conv.customerPhone ?? null,
            customerDocType: dbOrder.customerDocType ?? null,
            customerDocNumber:
              dbOrder.customerDocNumber ?? customerContext?.docNumber ?? null,
            items: Array.isArray(dbOrder.items)
              ? dbOrder.items.map((it: any, idx: number) => ({
                  id: String(it.id || `item_${idx}`),
                  productId: it.productId ?? null,
                  name: String(it.name || 'Producto'),
                  price: it.price ?? 0,
                  quantity: Number(it.quantity) || 1,
                }))
              : [],
            store: dbOrder.store || {
              id: ctx.storeId,
              username: ctx.username,
              businessName: ctx.businessName,
              currency: ctx.currencyCode,
            },
          },
          baseUrl,
        });
        return { checkoutUrl: linkRes.checkoutUrl || null, isPaid: false };
      } catch (mpErr: any) {
        console.warn('[Chatbot AI] No se pudo generar link de Mercado Pago para pedido:', {
          storeId: ctx.storeId,
          orderId: dbOrder.id,
          error: mpErr?.message || mpErr,
        });
        return { checkoutUrl: null, isPaid: false };
      }
    };

    const lookupOrderStatusForConversation = async (
      requestedOrderCode?: string | null
    ): Promise<OrderLookupResult> => {
      const cleanCode = String(requestedOrderCode || '')
        .trim()
        .replace(/^#/, '');

      const orClauses: any[] = [{ chatbotConversationId: conv.id }];
      if (!cleanCode) {
        const rawPhones = [
          orderCustomerPhone,
          conv.realPhone,
          conv.customerPhone,
          fallbackRealPhone,
        ].filter((v): v is string => Boolean(v && String(v).trim()));

        const seenTokens = new Set<string>();
        for (const rawPhone of rawPhones) {
          const trimmed = String(rawPhone).trim();
          const digits = normalizeWhatsappNumber(trimmed) || trimmed.replace(/\D/g, '');
          const candidates = [trimmed];
          if (digits && digits.length >= 6) {
            candidates.push(digits, `+${digits}`);
            if (digits.length >= 9) {
              const last9 = digits.slice(-9);
              candidates.push(last9);
              if (!seenTokens.has(`ends:${last9}`)) {
                seenTokens.add(`ends:${last9}`);
                orClauses.push({ customerPhone: { endsWith: last9 } });
              }
            }
          }
          for (const c of candidates) {
            if (c && !seenTokens.has(`eq:${c}`)) {
              seenTokens.add(`eq:${c}`);
              orClauses.push({ customerPhone: c });
            }
          }
        }
      }

      const dbOrder = await findOrderForChatbotLookupInRepo(prisma, {
        storeId: ctx.storeId,
        cleanCode: cleanCode || undefined,
        orClauses,
      });

      if (!dbOrder) {
        return {
          found: false,
          requestedOrderCode: cleanCode ? cleanCode.toUpperCase() : null,
          order: null,
        };
      }

      const mpLink = await ensurePendingMercadoPagoCheckoutUrlForOrder(dbOrder);

      return {
        found: true,
        requestedOrderCode: cleanCode ? cleanCode.toUpperCase() : String(dbOrder.id),
        order: {
          id: String(dbOrder.id),
          status: String(dbOrder.status),
          amount: Number(dbOrder.amount) || 0,
          currency: dbOrder.currency ? String(dbOrder.currency) : ctx.currencyCode,
          deliveryMethod: dbOrder.deliveryMethod ? String(dbOrder.deliveryMethod) : null,
          paymentMethod: dbOrder.paymentMethod ? String(dbOrder.paymentMethod) : null,
          paymentCondition: mpLink.isPaid
            ? 'completo'
            : dbOrder.paymentCondition
              ? String(dbOrder.paymentCondition)
              : null,
          paymentUrl: mpLink.checkoutUrl,
          createdAt: dbOrder.createdAt || null,
          items: Array.isArray(dbOrder.items)
            ? dbOrder.items.map((it: any) => ({
                name: String(it.name || ''),
                quantity: Number(it.quantity) || 1,
              }))
            : [],
          trackingUrl: buildOrderTrackingUrl(String(dbOrder.id), baseUrl),
        },
      };
    };

    let turn: Awaited<ReturnType<typeof runChatbotAiTurn>>;
    let coalesceCount = 0;

    while (true) {
      if (coalesceCount > 0) {
        const freshConv = await getConversationById(prisma, conv.id);
        if (freshConv) {
          conv = freshConv;
        }
        batchIds = new Set(activeItems.map((it) => it.savedMessageId));
        historyBeforeBatch = conv.messages.filter((m) => !batchIds.has(m.id));
        botMsgsSinceStore = computeBotMsgsSinceStore(historyBeforeBatch);
        lastBotMsgSinceStore = botMsgsSinceStore[0] || null;
      }

      const loopCombinedText = activeItems
        .filter((it) => !it.isUnsupportedMedia && it.text.trim())
        .map((it) => it.text.trim())
        .join('\n')
        .trim();

      const detectedOnlineOrder = detectStorefrontOnlineOrder(loopCombinedText, ctx.storeUrl);
      const dbOnlineOrder = detectedOnlineOrder
        ? await findOrderForOnlineIntakeInRepo(prisma, ctx.storeId, detectedOnlineOrder.orderId)
        : null;
      const hintMpIntake = Boolean(
        detectedOnlineOrder &&
          /\*?\s*(?:pago|metodo de pago|forma de pago)\s*:?\*?\s*mercado\s*pago/i.test(
            loopCombinedText
          )
      );
      const mpIntakeLink = dbOnlineOrder
        ? await ensurePendingMercadoPagoCheckoutUrlForOrder(dbOnlineOrder, hintMpIntake)
        : { checkoutUrl: null, isPaid: false };
      const existingOnlineOrder: ExistingOnlineOrderInfo | null = dbOnlineOrder
        ? {
            id: String(dbOnlineOrder.id),
            status: String(dbOnlineOrder.status),
            paymentMethod: dbOnlineOrder.paymentMethod ? String(dbOnlineOrder.paymentMethod) : null,
            paymentCondition: mpIntakeLink.isPaid
              ? 'completo'
              : dbOnlineOrder.paymentCondition
                ? String(dbOnlineOrder.paymentCondition)
                : null,
            amount: Number(dbOnlineOrder.amount) || 0,
            currency: dbOnlineOrder.currency ? String(dbOnlineOrder.currency) : ctx.currencyCode,
            checkoutUrl: mpIntakeLink.checkoutUrl,
            isPaid: mpIntakeLink.isPaid,
          }
        : null;

      turn = await runChatbotAiTurn({
        message: loopCombinedText || initialCombinedText,
        customerPhone: orderCustomerPhone,
        customerName: conv.customerName || customerContext?.name || null,
        rawState: currentCartData,
        ctx,
        recentHistory: historyBeforeBatch.map((m) => ({
          sender: m.sender,
          text: m.text,
          mediaUrl: m.mediaUrl ?? null,
        })),
        isFirstMessageEver:
          isNewConversation || reopenedFromCompleted || historyBeforeBatch.length === 0,
        existingOnlineOrderStatus: existingOnlineOrder?.status || null,
        existingOnlineOrder,
        lookupOrderStatus: lookupOrderStatusForConversation,
      });

      if (!isSimulated && coalesceCount < 2) {
        const newerItems = consumeNewerQueuedItemsForKey(queueKey, activeItems);
        if (newerItems.length > 0) {
          activeItems = [...activeItems, ...newerItems];
          coalesceCount++;
          console.info(
            `[Chatbot AI] Coalescing ${newerItems.length} mensaje(s) entrante(s) mientras respondía (conv=${conv.id}, ronda=${coalesceCount})`
          );
          continue;
        }
      }
      break;
    }

    if (turn.aiError) {
      console.warn(
        `[Chatbot AI] Sin respuesta automática en WhatsApp (${turn.aiError}) para conv=${conv.id}`
      );
      const cartObj = currentCartData && typeof currentCartData === 'object' ? (currentCartData as any) : null;
      const hasOngoingBotSession =
        historyBeforeBatch.some((m) => m.sender === 'bot') ||
        Boolean(cartObj && (cartObj.items?.length > 0 || (cartObj.step && cartObj.step !== 'menu')));

      const greetingNodeCfg = (publishedAgentSnapshot.flows?.nodes || []).find(
        (nd) =>
          nd &&
          nd.isActive !== false &&
          nd.active !== false &&
          (nd.kind === 'saludo' || nd.uiKind === 'greeting' || nd.id === 'saludo')
      );
      const rawGreetingFallback = String(greetingNodeCfg?.greetingFallbackMessage || '').trim();
      const firstCustomerName = String(conv.customerName || customerContext?.name || '')
        .trim()
        .split(/\s+/)[0];
      const sellerDisplayName = String(publishedAgentSnapshot.personality?.sellerName || '').trim() || 'tu asesor';
      const formattedGreetingFallback = rawGreetingFallback
        ? rawGreetingFallback
            .replace(/\{\{\s*tienda\s*\}\}/gi, ctx.businessName)
            .replace(/\{\{\s*negocio\s*\}\}/gi, ctx.businessName)
            .replace(/\{\{\s*vendedor\s*\}\}/gi, sellerDisplayName)
            .replace(/\{\{\s*cliente\s*\}\}/gi, firstCustomerName || '')
            .replace(/\s{2,}/g, ' ')
            .trim()
        : '';

      const RECOVERY_TEXT =
        ctx.language === 'en'
          ? 'Sorry, I had a brief delay processing your message. Could you repeat or confirm it in a moment?'
          : ctx.language === 'pt'
            ? 'Desculpe, tive um pequeno atraso ao processar sua mensagem. Pode repetir ou confirmar em um instante?'
            : 'Disculpa, tuve una demora momentánea al procesar tu mensaje. ¿Me lo puedes repetir o confirmar en un momento?';

      const latestIncomingText =
        activeItems
          .filter((it) => !it.isUnsupportedMedia && it.text.trim())
          .map((it) => it.text.trim())
          .join('\n')
          .trim() || initialCombinedText;
      const isSimpleGreeting =
        /^(?:hola+|buen(?:os|as)(?:\s*(?:d[ií]as|tardes|noches))?|hey+|hi+|hello+|ola+|qu[eé]\s*tal|saludos)[!?.¡¿,\s]*$/i.test(
          latestIncomingText
        );
      const msSinceLastBot = lastBotMsgSinceStore
        ? Math.max(0, Date.now() - new Date(lastBotMsgSinceStore.createdAt).getTime())
        : Number.POSITIVE_INFINITY;
      const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

      const shouldUseGreetingFallback =
        Boolean(formattedGreetingFallback) &&
        (!hasOngoingBotSession || (isSimpleGreeting && msSinceLastBot >= TWO_HOURS_MS));

      const fallbackReplyToSend = shouldUseGreetingFallback
        ? formattedGreetingFallback
        : hasOngoingBotSession
          ? RECOVERY_TEXT
          : formattedGreetingFallback;

      const lastBotTrimmed = lastBotMsgSinceStore?.text?.trim() || '';
      const alreadySentRecovery =
        Boolean(fallbackReplyToSend) &&
        (lastBotTrimmed === fallbackReplyToSend &&
          (fallbackReplyToSend === RECOVERY_TEXT || msSinceLastBot < FIVE_MINUTES_MS));

      if (
        !isSimulated &&
        turn.aiError === 'AI_PROVIDER_ERROR' &&
        Boolean(fallbackReplyToSend) &&
        !alreadySentRecovery &&
        (await isStillReadyToSend())
      ) {
        await dispatchBotReply(fallbackReplyToSend);
        const updated = (await getConversationById(prisma, conv.id)) || conv;
        return { conversation: updated, botReplied: true, botReplyText: fallbackReplyToSend };
      }
      return { conversation: conv, botReplied: false };
    }

    const hasOutboundMedia = Boolean(turn.outboundMedia && turn.outboundMedia.length > 0);
    if (!turn.replyText.trim() && !hasOutboundMedia && !turn.createOrderPayload && !turn.escalateToPersonal) {
      console.warn(`[Chatbot AI] Skip auto-reply: respuesta vacía devuelta por aiEngine conv=${conv.id}`);
      return { conversation: conv, botReplied: false };
    }

    const DUPLICATE_BURST_SUPPRESS_MS = 20_000;
    if (
      !turn.createOrderPayload &&
      !turn.escalateToPersonal &&
      !hasOutboundMedia &&
      lastBotMsgSinceStore &&
      lastBotMsgSinceStore.text.trim() === turn.replyText.trim() &&
      Date.now() - new Date(lastBotMsgSinceStore.createdAt).getTime() < DUPLICATE_BURST_SUPPRESS_MS
    ) {
      console.info(
        `[Chatbot AI] Skip auto-reply: respuesta idéntica en ráfaga (<20s) conv=${conv.id}`
      );
      return { conversation: conv, botReplied: false };
    }

    if (!(await isStillReadyToSend())) {
      return { conversation: conv, botReplied: false };
    }

    if (turn.isPaymentReceiptDetected) {
      try {
        const cleanDigits = normalizeWhatsappNumber(conv.realPhone || conv.customerPhone || '');
        const orderDelegate = (prisma as any)?.order;
        const orderHistoryDelegate = (prisma as any)?.orderHistory;
        const payConfigDelegate = (prisma as any)?.storePaymentConfig;

        const openOrder =
          typeof orderDelegate?.findFirst === 'function'
            ? await orderDelegate.findFirst({
                where: {
                  storeId,
                  workflowStage: { notIn: ['finalizado', 'cancelado', 'rechazado'] },
                  paymentCondition: { not: 'completo' },
                  OR: [
                    { chatbotConversationId: conv.id },
                    ...(cleanDigits
                      ? [{ customerPhone: { contains: cleanDigits.slice(-9) } }]
                      : []),
                  ],
                },
                orderBy: { createdAt: 'desc' },
                select: {
                  id: true,
                  orderNumber: true,
                  paymentCondition: true,
                  customerName: true,
                  customerPhone: true,
                },
              })
            : null;

        if (openOrder) {
          if (
            openOrder.paymentCondition !== 'por_validar' &&
            typeof orderDelegate?.update === 'function'
          ) {
            await orderDelegate.update({
              where: { id: openOrder.id },
              data: { paymentCondition: 'por_validar' },
            });
          }
          if (typeof orderHistoryDelegate?.create === 'function') {
            await orderHistoryDelegate
              .create({
                data: {
                  orderId: openOrder.id,
                  action: 'payment_updated',
                  title: 'Comprobante de pago recibido por WhatsApp',
                  details: 'El cliente envió un comprobante o referencia de pago para validación.',
                  actor: 'Cliente',
                },
              })
              .catch(() => {});
          }
        }

        const payCfg =
          typeof payConfigDelegate?.findUnique === 'function'
            ? await payConfigDelegate
                .findUnique({
                  where: { storeId },
                  select: { notifyNewReceipts: true },
                })
                .catch(() => null)
            : null;

        if (payCfg?.notifyNewReceipts) {
          const customerName = openOrder?.customerName || conv.customerName || null;
          const customerPhone = openOrder?.customerPhone || conv.realPhone || conv.customerPhone || null;
          publishStoreEvent({
            type: 'receipt:received',
            storeId,
            conversationId: conv.id,
            orderId: openOrder?.id || null,
            orderNumber: openOrder?.orderNumber || null,
            customerName,
            customerPhone,
            receivedAt: new Date().toISOString(),
          });
          void dispatchPaymentReceiptPush(prisma, {
            storeId,
            orderId: openOrder?.id || null,
            orderNumber: openOrder?.orderNumber || null,
            customerName,
            customerPhone,
          });
        }
      } catch (receiptErr: any) {
        console.warn(
          `[Chatbot AI] Error no fatal procesando comprobante conv=${conv.id}:`,
          receiptErr?.message || receiptErr
        );
      }
    }

    if (turn.escalateToPersonal) {
      const shouldPauseOnHandoff =
        cfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
      const handoffResumeAt = shouldPauseOnHandoff
        ? computeAutoResumeAt(cfg.rules.handoffResumeMode)
        : conv.autoResumeAt
          ? new Date(conv.autoResumeAt)
          : null;
      const targetMode: 'IA' | 'PERSONAL' = shouldPauseOnHandoff ? 'PERSONAL' : conv.mode;
      const nextCartData = preserveCartCrmMeta(currentCartData, turn.nextState);
      conv.mode = targetMode;
      conv.cartData = nextCartData;
      if (shouldPauseOnHandoff) {
        conv.pauseReason = 'handoff';
        conv.autoResumeAt = handoffResumeAt ? handoffResumeAt.toISOString() : null;
      }
      await updateConversationFields(prisma, conv.id, {
        mode: targetMode,
        autoResumeAt: handoffResumeAt,
        cartData: nextCartData,
        ...(shouldPauseOnHandoff ? { pauseReason: 'handoff' as const } : {}),
      });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId,
        conversationId: conv.id,
        patch: {
          mode: targetMode,
          autoResumeAt: handoffResumeAt ? handoffResumeAt.toISOString() : null,
          ...(shouldPauseOnHandoff ? { pauseReason: 'handoff' } : {}),
        },
      });
      const hasReply = Boolean(turn.replyText && turn.replyText.trim());
      const hasTurnBubbles = Boolean(turn.outboundMessages && turn.outboundMessages.length > 0);
      await dispatchTurnBubbles(turn.outboundMessages, turn.replyText, turn.outboundMedia);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return {
        conversation: updated,
        botReplied: hasReply || hasOutboundMedia || hasTurnBubbles,
        ...(hasReply ? { botReplyText: turn.replyText } : {}),
      };
    }

    if (turn.createOrderPayload) {
      const payload = turn.createOrderPayload;
      const orderCode = generateOrderCode(ctx.businessName);
      let createdOrderId = orderCode;

      const isMercadoPagoOrder = /mercado\s*pago/i.test(String(payload.paymentMethod || ''));
      const matchedManualMethod = (ctx.paymentConfig?.manualMethods || []).find(
        (m) => m.name.toLowerCase() === String(payload.paymentMethod || '').toLowerCase()
      );
      const isValidationRequiredPayment = isMercadoPagoOrder
        ? false
        : matchedManualMethod
          ? ['billetera', 'transferencia', 'qr', 'digital', 'tarjeta', 'online'].includes(
              String(matchedManualMethod.category || '').toLowerCase()
            )
          : /yape|plin|nequi|daviplata|pix|sinpe|spei|bizum|zelle|pse|transfer|tarjeta|qr/i.test(
              String(payload.paymentMethod || '')
            );

      const addFields = payload.additionalFieldValues || {};
      const extractedEmail =
        addFields['Correo electrónico'] ||
        addFields['Correo'] ||
        customerContext?.email ||
        undefined;
      const extractedDocNumber =
        addFields['Documento de identidad (DNI / RUC)'] ||
        addFields['DNI'] ||
        addFields['RUC'] ||
        customerContext?.docNumber ||
        undefined;
      const orderNotesParts = [
        payload.notes || '',
        payload.giftDescription ? `Regalo por promoción: ${payload.giftDescription}` : '',
      ].filter(Boolean);

      try {
        const orderRes = await createFullOrder(prisma, {
          targetStore: {
            id: ctx.storeId,
            userId: String(resolvedFullStore.userId || ''),
            isDisabled: Boolean(resolvedFullStore.isDisabled),
            username: ctx.username,
            businessName: ctx.businessName,
            currency: ctx.currencyCode,
          },
          isOwnerOrAdminCaller: true,
          baseUrl,
          body: {
            id: orderCode,
            amount: payload.amount,
            currency: payload.currency,
            status: 'Pendiente',
            workflowStage: 'en_validacion',
            paymentCondition: isValidationRequiredPayment ? 'por_validar' : 'pendiente',
            salesChannel: 'WhatsApp',
            orderOrigin: 'Atención de IA',
            customerName: payload.customerName || conv.customerName || undefined,
            customerPhone: payload.customerPhone || conv.realPhone || conv.customerPhone,
            customerEmail: extractedEmail,
            customerDocNumber: extractedDocNumber,
            paymentMethod: payload.paymentMethod,
            deliveryMethod: payload.deliveryMethod,
            shippingAddress: payload.shippingAddress,
            notes: orderNotesParts.length > 0 ? orderNotesParts.join(' | ') : undefined,
            additionalFieldValues: payload.additionalFieldValues || undefined,
            promotionId: payload.promotionId || undefined,
            promotionName: payload.promotionName || undefined,
            discountAmount: payload.discountAmount || 0,
            couponCode: payload.couponCode || undefined,
            chatbotConversationId: conv.id,
            items: payload.items.map((it) => ({
              name: it.name,
              price: it.price,
              quantity: it.quantity,
              productId: it.productId || null,
              skuId: it.skuId || null,
              variantOptionIds: it.variantOptionIds || [],
            })),
          },
        });

        if (!orderRes.ok) {
          throw new Error(orderRes.error || 'No se pudo registrar el pedido en ordersService');
        }
        createdOrderId = orderRes.order?.id || orderCode;

        let mpAutoCheckoutUrl: string | null =
          orderRes.order?.onlinePayments?.find(
            (op: any) => op?.status === 'pending' && Boolean(op?.checkoutUrl)
          )?.checkoutUrl || null;
        if (
          isMercadoPagoOrder &&
          !mpAutoCheckoutUrl &&
          ctx.paymentConfig?.onlinePaymentEnabled &&
          ctx.paymentConfig?.mercadoPagoConnected
        ) {
          const freshOrderForMp = await findOrderForOnlineIntakeInRepo(
            prisma,
            ctx.storeId,
            createdOrderId
          );
          if (freshOrderForMp) {
            const mpRetry = await ensurePendingMercadoPagoCheckoutUrlForOrder(
              freshOrderForMp,
              true
            );
            mpAutoCheckoutUrl = mpRetry.checkoutUrl;
          }
        }
        const trackingUrl = buildOrderTrackingUrl(createdOrderId, baseUrl);
        const aiConfirmIntro = turn.replyText?.trim();
        const trackingBlock = `📋 *Pedido #${createdOrderId}*\n🔎 ${trackingUrl}`;
        const confirmMsg = aiConfirmIntro
          ? `${aiConfirmIntro}\n\n${trackingBlock}`
          : `✅ *Pedido #${createdOrderId}* registrado.\n\n${trackingBlock}`;
        const mpPaymentMsg =
          mpAutoCheckoutUrl && (!aiConfirmIntro || !aiConfirmIntro.includes(mpAutoCheckoutUrl))
            ? formatConfiguredOnlinePaymentMessage({
                configuredInstructions:
                  publishedAgentSnapshot.messages?.onlinePaymentInstructions,
                checkoutUrl: mpAutoCheckoutUrl,
                ctx,
                customerName: payload.customerName || conv.customerName,
                orderId: createdOrderId,
                amountFormatted: formatMoney(
                  payload.amount,
                  ctx.currencySymbol,
                  ctx.hideDecimals
                ),
              })
            : '';

        const shouldPauseOnSale = cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
        const nextSaleMode: 'IA' | 'PERSONAL' = shouldPauseOnSale ? 'PERSONAL' : conv.mode;
        const saleCartData = preserveCartCrmMeta(
          currentCartData,
          preserveSessionMediaHistory(turn.nextState, createEmptyCartState())
        );
        conv.completed = true;
        conv.mode = nextSaleMode;
        conv.isSale = true;
        if (shouldPauseOnSale) {
          conv.pauseReason = 'sale';
          conv.autoResumeAt = null;
        } else if (nextSaleMode === 'IA') {
          conv.pauseReason = null;
          conv.autoResumeAt = null;
        }
        conv.cartData = saleCartData;
        await updateConversationFields(prisma, conv.id, {
          completed: true,
          mode: nextSaleMode,
          unreadCount: 0,
          isSale: true,
          ...(shouldPauseOnSale
            ? { pauseReason: 'sale' as const, autoResumeAt: null }
            : nextSaleMode === 'IA'
              ? { pauseReason: null, autoResumeAt: null }
              : {}),
          cartData: saleCartData,
          cartUpdatedAt: null,
        });
        publishStoreEvent({
          type: 'conversation:updated',
          storeId,
          conversationId: conv.id,
          patch: {
            completed: true,
            mode: nextSaleMode,
            unreadCount: 0,
            isSale: true,
            ...(shouldPauseOnSale
              ? { pauseReason: 'sale', autoResumeAt: null }
              : nextSaleMode === 'IA'
                ? { pauseReason: null, autoResumeAt: null }
                : {}),
          },
        });
        await dispatchBotReply(confirmMsg);
        if (mpPaymentMsg) {
          await dispatchBotReply(mpPaymentMsg, { skipReadDelay: true, skipMarkRead: true });
        }
        if (hasOutboundMedia) {
          await dispatchOutboundMedia(turn.outboundMedia);
        }

        const orderSummaryMem = [
          `Último pedido ${createdOrderId}`,
          payload.items?.length
            ? `productos: ${payload.items
                .slice(0, 4)
                .map((i) => `${i.quantity}x ${i.name}`)
                .join(', ')}`
            : '',
          payload.deliveryMethod ? `entrega: ${payload.deliveryMethod}` : '',
          payload.paymentMethod ? `pago: ${payload.paymentMethod}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        if (orderSummaryMem) {
          void upsertCustomerMemorySummaryInRepo(prisma, {
            storeId,
            customerPhoneDigits,
            customerName: payload.customerName || conv.customerName,
            memorySummary: orderSummaryMem,
          });
        }

        const updated = (await getConversationById(prisma, conv.id)) || conv;
        const combinedBotReplyText = [confirmMsg, mpPaymentMsg].filter(Boolean).join('\n\n');
        return {
          conversation: updated,
          botReplied: true,
          botReplyText: combinedBotReplyText,
          createdOrderId,
        };
      } catch (err) {
        console.error('[Chatbot] Error guardando pedido:', err);
        conv.mode = 'PERSONAL';
        await updateConversationFields(prisma, conv.id, { mode: 'PERSONAL' });
        publishStoreEvent({
          type: 'conversation:updated',
          storeId,
          conversationId: conv.id,
          patch: { mode: 'PERSONAL' },
        });
        const updated = (await getConversationById(prisma, conv.id)) || conv;
        return { conversation: updated, botReplied: false };
      }
    }

    const hasCartActivity =
      turn.nextState.items.length > 0 ||
      Boolean(turn.nextState.pendingProduct) ||
      (turn.nextState.pendingQueue?.length || 0) > 0;
    await updateConversationFields(prisma, conv.id, {
      cartData: preserveCartCrmMeta(currentCartData, turn.nextState),
      cartUpdatedAt: hasCartActivity ? new Date() : null,
    });
    await dispatchTurnBubbles(turn.outboundMessages, turn.replyText, turn.outboundMedia);

    if (hasCartActivity || turn.nextState.checkout?.deliveryMethod || turn.nextState.checkout?.paymentMethod) {
      const activeMem = [
        turn.nextState.items.length > 0
          ? `Interés/carrito: ${turn.nextState.items
              .slice(0, 4)
              .map((i) => `${i.quantity}x ${i.productName}`)
              .join(', ')}`
          : '',
        turn.nextState.checkout?.deliveryMethod
          ? `entrega preferida: ${turn.nextState.checkout.deliveryMethod}`
          : '',
        turn.nextState.checkout?.paymentMethod
          ? `pago preferido: ${turn.nextState.checkout.paymentMethod}`
          : '',
      ]
        .filter(Boolean)
        .join(' | ');
      if (activeMem) {
        void upsertCustomerMemorySummaryInRepo(prisma, {
          storeId,
          customerPhoneDigits,
          customerName: conv.customerName,
          memorySummary: activeMem,
        });
      }
    }

      const updated = (await getConversationById(prisma, conv.id)) || conv;
      const hasTurnBubbles = Boolean(turn.outboundMessages && turn.outboundMessages.length > 0);
      return {
        conversation: updated,
        botReplied: Boolean(turn.replyText.trim() || hasOutboundMedia || hasTurnBubbles),
        botReplyText: turn.replyText,
      };
    } finally {
      if (
        (emittedTyping || !isSimulated) &&
        !hasPendingDebounceForConversation(storeId, conv.id) &&
        !hasQueuedReadyForConversation(storeId, conv.id) &&
        !readyBatchesByKey.has(queueKey)
      ) {
        emitBotTyping(storeId, conv.id, false);
      }
    }
  }

  function runAiTurnLoopForKey(key: string): void {
    if (activeAiRunnerKeys.has(key)) return;
    activeAiRunnerKeys.add(key);

    void (async () => {
      const distLock = await acquireDistributedLock(`chatbot:runner:${key}`, 90_000);
      if (!distLock.acquired) {
        activeAiRunnerKeys.delete(key);
        if (readyBatchesByKey.has(key)) {
          const retryTimer = setTimeout(() => runAiTurnLoopForKey(key), 350);
          retryTimer.unref?.();
        }
        return;
      }

      try {
        while (true) {
          const ready = readyBatchesByKey.get(key);
          if (!ready) break;
          readyBatchesByKey.delete(key);
          if (ready.items.length === 0) continue;

          await executeBotTurnForBatch({
            queueKey: key,
            storeId: ready.storeId,
            customerPhone: ready.customerPhone,
            realPhone: ready.realPhone,
            items: ready.items,
            isNewConversation: ready.hasNewConversation,
            reopenedFromCompleted: ready.hasReopenedFromCompleted,
            isSimulated: false,
            baseUrl: ready.baseUrl,
          });
        }
      } catch (err: any) {
        console.error(`[Chatbot AI Runner] Error en ciclo IA (${key}):`, err?.message || err);
      } finally {
        await distLock.release().catch(() => {});
        activeAiRunnerKeys.delete(key);
        if (readyBatchesByKey.has(key)) {
          runAiTurnLoopForKey(key);
        }
      }
    })();
  }

  function scheduleDebouncedAiTurn(params: {
    key: string;
    storeId: string;
    conversationId: string;
    customerPhone: string;
    realPhone?: string | null;
    baseUrl?: string;
    item: DebouncedIncomingItem;
    isNewConversation: boolean;
    reopenedFromCompleted: boolean;
  }): void {
    const {
      key,
      storeId,
      conversationId,
      customerPhone,
      realPhone,
      baseUrl,
      item,
      isNewConversation,
      reopenedFromCompleted,
    } = params;

    let bucket = pendingDebounceByKey.get(key);
    if (!bucket) {
      bucket = {
        storeId,
        conversationId,
        customerPhone,
        realPhone,
        baseUrl,
        hasNewConversation: isNewConversation,
        hasReopenedFromCompleted: reopenedFromCompleted,
        firstMessageAt: Date.now(),
        items: [],
        timer: null,
      };
      pendingDebounceByKey.set(key, bucket);
    } else {
      bucket.conversationId = conversationId;
      bucket.hasNewConversation = bucket.hasNewConversation || isNewConversation;
      bucket.hasReopenedFromCompleted = bucket.hasReopenedFromCompleted || reopenedFromCompleted;
      if (realPhone) bucket.realPhone = realPhone;
      if (baseUrl) bucket.baseUrl = baseUrl;
      if (bucket.timer) {
        clearTimeout(bucket.timer);
        bucket.timer = null;
      }
    }

    bucket.items.push(item);
    emitBotTyping(storeId, conversationId, true);

    const flush = () => {
      const current = pendingDebounceByKey.get(key);
      if (!current) return;
      pendingDebounceByKey.delete(key);

      const existingReady = readyBatchesByKey.get(key);
      if (existingReady) {
        existingReady.conversationId = current.conversationId || existingReady.conversationId;
        existingReady.realPhone = current.realPhone || existingReady.realPhone;
        existingReady.baseUrl = current.baseUrl || existingReady.baseUrl;
        existingReady.hasNewConversation =
          existingReady.hasNewConversation || current.hasNewConversation;
        existingReady.hasReopenedFromCompleted =
          existingReady.hasReopenedFromCompleted || current.hasReopenedFromCompleted;
        const seenIds = new Set(existingReady.items.map((it) => it.savedMessageId));
        for (const it of current.items) {
          if (!seenIds.has(it.savedMessageId)) {
            existingReady.items.push(it);
            seenIds.add(it.savedMessageId);
          }
        }
      } else {
        readyBatchesByKey.set(key, {
          storeId: current.storeId,
          conversationId: current.conversationId,
          customerPhone: current.customerPhone,
          realPhone: current.realPhone,
          baseUrl: current.baseUrl,
          hasNewConversation: current.hasNewConversation,
          hasReopenedFromCompleted: current.hasReopenedFromCompleted,
          items: [...current.items],
        });
      }

      runAiTurnLoopForKey(key);
    };

    const baseDebounceMs = resolveStoreDebounceMs(storeId);
    const adaptiveDebounceMs = computeAdaptiveDebounceMs(
      baseDebounceMs,
      bucket.items.map((it) => it.text)
    );
    const elapsedSinceFirstMs = Math.max(0, Date.now() - bucket.firstMessageAt);
    const remainingMaxWaitMs = Math.max(0, MAX_DEBOUNCE_WAIT_MS - elapsedSinceFirstMs);
    const waitMs = Math.min(adaptiveDebounceMs, remainingMaxWaitMs);
    const maxBeforeGroup = resolveStoreMaxMessagesBeforeGrouping(storeId);
    if (adaptiveDebounceMs <= 0 || remainingMaxWaitMs <= 0 || bucket.items.length >= maxBeforeGroup) {
      flush();
      return;
    }

    const timer = setTimeout(flush, waitMs);
    timer.unref?.();
    bucket.timer = timer;
  }

  async function processIncomingCustomerMessage(params: {
    storeId: string;
    fullStore?: any;
    customerPhone: string;
    realPhone?: string | null;
    customerName?: string | null;
    text: string;
    mediaUrl?: string | null;
    mediaType?: ChatbotMediaType | null;
    mediaMimeType?: string | null;
    mediaFileName?: string | null;
    mediaBuffer?: Buffer | null;
    audioTranscriptionAttempted?: boolean;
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
    const [ingested, agentBundle] = await Promise.all([
      ingestIncomingCustomerMessage(params),
      getAgentConfigForStore(
        prisma,
        params.storeId,
        params.fullStore?.businessName || 'Tu Tienda',
        params.fullStore?.username
      ).catch(() => null),
      !params.fullStore
        ? getCachedFullStoreForChatbot(params.storeId).catch(() => null)
        : Promise.resolve(params.fullStore),
    ]);
    if (!ingested.shouldReply || !ingested.savedMessageId) {
      return { conversation: ingested.conversation, botReplied: false };
    }

    try {
      let aiInputText = String(params.text || '').trim();
      let isUnreadableMedia = Boolean(params.isUnsupportedMedia && !params.mediaType && !aiInputText);

      if (params.mediaType) {
        if (params.mediaType === 'audio') {
          if (
            !aiInputText &&
            !params.audioTranscriptionAttempted &&
            params.mediaBuffer &&
            params.mediaBuffer.length > 0
          ) {
            const agentSnap = getEffectivePublishedAgentSnapshot(
              agentBundle,
              params.fullStore?.businessName || 'Tu Tienda',
              params.isSimulated ? 'borrador' : 'publicado',
              params.fullStore?.username
            );
            const mediaCfg = agentSnap.messages?.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS;
            const transcript = await transcribeChatbotAudio(
              params.mediaBuffer,
              params.mediaMimeType,
              {
                instruction: mediaCfg.audioInstruction,
                silenceToken: mediaCfg.audioSilenceToken,
              }
            );
            if (transcript) {
              aiInputText = transcript;
            }
          }
          if (!aiInputText) {
            isUnreadableMedia = true;
          }
        } else if (
          params.mediaType === 'image' ||
          params.mediaType === 'sticker' ||
          params.mediaType === 'video'
        ) {
          const agentSnap = getEffectivePublishedAgentSnapshot(
            agentBundle,
            params.fullStore?.businessName || 'Tu Tienda',
            params.isSimulated ? 'borrador' : 'publicado',
            params.fullStore?.username
          );
          const mediaCfg = agentSnap.messages?.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS;
          const baseInstruction =
            params.mediaType === 'sticker'
              ? mediaCfg.stickerInstruction
              : mediaCfg.imageAndVideoInstruction;
          const fullInstruction = aiInputText
            ? `${baseInstruction}\nTexto incluido por el cliente: "${aiInputText}"`
            : baseInstruction;

          let visualSummary: string | null = null;
          if (params.mediaBuffer && params.mediaBuffer.length > 0) {
            visualSummary = await describeChatbotMedia({
              buffer: params.mediaBuffer,
              mimeType: params.mediaMimeType,
              kind: params.mediaType,
              instruction: fullInstruction,
            });
          }
          const prefix =
            params.mediaType === 'sticker'
              ? '[Sticker del cliente]'
              : params.mediaType === 'video'
                ? '[Video enviado por el cliente]'
                : '[Imagen enviada por el cliente]';
          if (visualSummary) {
            aiInputText = aiInputText
              ? `${prefix}: ${visualSummary}\nTexto del cliente: ${aiInputText}`
              : `${prefix}: ${visualSummary}`;
            isUnreadableMedia = false;
          } else if (!aiInputText) {
            if (params.mediaType === 'sticker') {
              aiInputText = '[Sticker del cliente]: reacción casual sin texto';
              isUnreadableMedia = false;
            } else {
              isUnreadableMedia = true;
            }
          } else if (params.mediaType !== 'sticker') {
            aiInputText = `${prefix}: (archivo ilegible o no se pudo analizar)\nTexto del cliente: ${aiInputText}`;
            isUnreadableMedia = false;
          }
        } else if (params.mediaType === 'document') {
          const docLabel = params.mediaFileName || 'documento';
          aiInputText = aiInputText
            ? `[Documento enviado por el cliente: ${docLabel}]\nTexto del cliente: ${aiInputText}`
            : `[Documento enviado por el cliente: ${docLabel}]`;
          isUnreadableMedia = false;
        }
      }

      const item: DebouncedIncomingItem = {
        savedMessageId: ingested.savedMessageId,
        text: aiInputText,
        isUnsupportedMedia: isUnreadableMedia,
        unreadableMediaType: params.mediaType || null,
        externalMessageId: params.externalMessageId || null,
      };

      if (params.isSimulated) {
        return await executeBotTurnForBatch({
          storeId: params.storeId,
          fullStore: params.fullStore,
          customerPhone: params.customerPhone,
          realPhone: params.realPhone ?? ingested.conversation.realPhone,
          items: [item],
          isNewConversation: Boolean(ingested.isNew),
          reopenedFromCompleted: Boolean(ingested.reopenedFromCompleted),
          isSimulated: params.isSimulated,
          baseUrl: params.baseUrl,
        });
      }

      const resolvedRealPhone = params.realPhone ?? ingested.conversation.realPhone;
      const key = getCanonicalQueueKey(params.storeId, params.customerPhone, resolvedRealPhone);
      scheduleDebouncedAiTurn({
        key,
        storeId: params.storeId,
        conversationId: ingested.conversation.id,
        customerPhone: params.customerPhone,
        realPhone: resolvedRealPhone,
        baseUrl: params.baseUrl,
        item,
        isNewConversation: Boolean(ingested.isNew),
        reopenedFromCompleted: Boolean(ingested.reopenedFromCompleted),
      });

      return { conversation: ingested.conversation, botReplied: false };
    } catch (err) {
      if (
        !params.isSimulated &&
        !hasPendingDebounceForConversation(params.storeId, ingested.conversation.id) &&
        !hasQueuedReadyForConversation(params.storeId, ingested.conversation.id)
      ) {
        emitBotTyping(params.storeId, ingested.conversation.id, false);
      }
      throw err;
    }
  }

  return {
    ingestIncomingCustomerMessage,
    executeBotTurnForBatch,
    scheduleDebouncedAiTurn,
    processIncomingCustomerMessage,
  };
}
