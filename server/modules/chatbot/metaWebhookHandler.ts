import crypto from 'node:crypto';
import express from 'express';
import {
  META_CLOUD_PROVIDER_KEY,
  WebhookProcessor,
  downloadMetaMediaById,
  extractMessageText,
  extractMetaConfigFromIntegrationJson,
  findStoreIdByMetaPhoneNumberId,
  findStoreIdByMetaWabaId,
  getGlobalMetaCloudConfig,
  getInteractiveReply,
  getLocationInfo,
  getMediaInfo,
  getReactionInfo,
  markMetaMessageReadAndTyping,
  normalizeMetaPhoneNumber,
  resolveMessageStatus,
  resolveStoreMetaCloudConfig,
  verifyWebhookSignature,
  type MetaCloudResolvedConfig,
  type WhatsAppMessage,
} from '../../chatbot/metaCloudClient';
import { transcribeChatbotAudio } from '../../chatbot/aiProvider';
import type { ChatbotMediaType } from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { MAX_AV_MEDIA_BYTES, detectFileSignature } from '../../privateMediaCrypto';
import {
  appendChatMessage,
  computeAutoResumeAt,
  findMessageByExternalId,
  formatChatbotMessagePreview,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isPhoneExcludedFromBot,
  resolveResumeModeForPauseReason,
  updateChatbotConfig,
  updateConversationFields,
  updateMessageDeliveryStatusByExternalId,
} from './chatbotRepo';
import {
  TEN_MINUTES_MS,
  checkAndMarkTimedKey,
  getFallbackMediaText,
  getPublicBaseUrl,
  inferChatbotMediaExtension,
  type ChatbotRuntime,
} from './chatbotRuntime';

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function nodeHeadersToWebHeaders(headers: express.Request['headers']): Headers {
  const out = new Headers();
  for (const [k, v] of Object.entries(headers || {})) {
    if (typeof v === 'string') {
      out.set(k, v);
    } else if (Array.isArray(v)) {
      for (const item of v) {
        if (typeof item === 'string') out.append(k, item);
      }
    }
  }
  return out;
}

function extractMetaPhoneNumberIdFromBody(body: any): string {
  try {
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const ch of changes) {
        const pnId = String(ch?.value?.metadata?.phone_number_id || '').trim();
        if (pnId) return pnId;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

function extractMetaWabaIdFromBody(body: any): string {
  try {
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    for (const entry of entries) {
      const wabaId = String(entry?.id || '').trim();
      if (wabaId) return wabaId;
    }
  } catch {
    // ignore
  }
  return '';
}

function parseMetaTimestampMs(rawTs: unknown): number | null {
  const clean = String(rawTs || '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const num = Number(clean);
    if (Number.isFinite(num) && num > 0) {
      return num > 1e12 ? num : num * 1000;
    }
  }
  const parsed = Date.parse(clean);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapMetaMediaType(rawType: string | undefined): ChatbotMediaType | null {
  switch (String(rawType || '').toLowerCase()) {
    case 'image':
      return 'image';
    case 'audio':
    case 'voice':
      return 'audio';
    case 'video':
      return 'video';
    case 'document':
      return 'document';
    case 'sticker':
      return 'sticker';
    default:
      return null;
  }
}

function extractIncomingMetaText(msg: WhatsAppMessage): string {
  const baseText = extractMessageText(msg);
  if (baseText && baseText.trim()) return baseText.trim();

  const interactive = getInteractiveReply(msg);
  if (interactive) {
    if (interactive.title && interactive.title.trim()) return interactive.title.trim();
    if (interactive.id && interactive.id.trim()) return interactive.id.trim();
  }

  const location = getLocationInfo(msg);
  if (location) {
    const label = [location.name, location.address].filter(Boolean).join(' - ');
    return label
      ? `[Ubicación: ${label} (${location.latitude}, ${location.longitude})]`
      : `[Ubicación: ${location.latitude}, ${location.longitude}]`;
  }

  const reaction = getReactionInfo(msg);
  if (reaction?.emoji) {
    return `[Reacción: ${reaction.emoji}]`;
  }

  if (msg.type === 'button' && (msg as any).button?.text) {
    return String((msg as any).button.text).trim();
  }

  return '';
}

function extractGenericMetaPayloadTextAndMedia(item: any): {
  text: string;
  mediaType: ChatbotMediaType | null;
  mediaId: string | null;
  mediaMimeType: string | null;
  mediaFileName: string | null;
  captionText: string;
} {
  if (!item || typeof item !== 'object') {
    return {
      text: '',
      mediaType: null,
      mediaId: null,
      mediaMimeType: null,
      mediaFileName: null,
      captionText: '',
    };
  }

  let text = '';
  if (typeof item?.text?.body === 'string' && item.text.body.trim()) {
    text = item.text.body.trim();
  } else if (item?.interactive?.button_reply?.title) {
    text = String(item.interactive.button_reply.title).trim();
  } else if (item?.interactive?.list_reply?.title) {
    text = String(item.interactive.list_reply.title).trim();
  } else if (item?.button?.text) {
    text = String(item.button.text).trim();
  } else if (item?.location && (item.location.latitude !== undefined || item.location.name)) {
    const label = [item.location.name, item.location.address].filter(Boolean).join(' - ');
    text = label
      ? `[Ubicación: ${label} (${item.location.latitude}, ${item.location.longitude})]`
      : `[Ubicación: ${item.location.latitude}, ${item.location.longitude}]`;
  } else if (item?.reaction?.emoji) {
    text = `[Reacción: ${item.reaction.emoji}]`;
  }

  const mediaCandidates: Array<{ key: string; type: ChatbotMediaType }> = [
    { key: 'image', type: 'image' },
    { key: 'video', type: 'video' },
    { key: 'audio', type: 'audio' },
    { key: 'voice', type: 'audio' },
    { key: 'document', type: 'document' },
    { key: 'sticker', type: 'sticker' },
  ];

  for (const cand of mediaCandidates) {
    const payload = item?.[cand.key];
    if (payload && typeof payload === 'object') {
      return {
        text,
        mediaType: cand.type,
        mediaId: payload.id ? String(payload.id).trim() : null,
        mediaMimeType: payload.mime_type ? String(payload.mime_type).trim() : null,
        mediaFileName: payload.filename ? String(payload.filename).trim() : null,
        captionText: payload.caption ? String(payload.caption).trim() : '',
      };
    }
  }

  return {
    text,
    mediaType: null,
    mediaId: null,
    mediaMimeType: null,
    mediaFileName: null,
    captionText: '',
  };
}

export function createMetaWebhookHandlers(
  runtime: ChatbotRuntime,
  processIncomingCustomerMessage: (params: any) => Promise<any>
) {
  const {
    deps,
    prisma,
    seenWebhookExtIds,
    isDuplicateWebhookDeliveryAsync,
    getStoreLiteBySlugOrId,
    enqueueCustomerMessage,
  } = runtime;

  async function resolveRawStoreVerifyToken(storeId: string): Promise<string> {
    if (
      process.env.DATABASE_URL &&
      storeId &&
      typeof (prisma as any)?.storeIntegration?.findUnique === 'function'
    ) {
      const row = await prisma.storeIntegration
        .findUnique({
          where: {
            storeId_providerKey: {
              storeId,
              providerKey: META_CLOUD_PROVIDER_KEY,
            },
          },
          select: { configJson: true },
        })
        .catch(() => null);
      if (row?.configJson && typeof row.configJson === 'object') {
        const extracted = extractMetaConfigFromIntegrationJson(
          row.configJson as Record<string, any>
        );
        if (extracted?.webhookVerificationToken) {
          return extracted.webhookVerificationToken;
        }
      }
    }
    return getGlobalMetaCloudConfig().webhookVerificationToken;
  }

  async function handleVerifyGet(req: express.Request, res: express.Response) {
    try {
      const mode = String(req.query['hub.mode'] || '').trim();
      const token = String(req.query['hub.verify_token'] || '').trim();
      const challenge = String(req.query['hub.challenge'] || '').trim();
      const rawStoreKey = String(req.params.storeId || req.query.storeId || '').trim();

      let expectedToken = getGlobalMetaCloudConfig().webhookVerificationToken;
      if (rawStoreKey) {
        const store = await getStoreLiteBySlugOrId(rawStoreKey);
        if (store) {
          expectedToken = await resolveRawStoreVerifyToken(store.id);
        }
      }

      if (!expectedToken) {
        return res
          .status(503)
          .json({ success: false, error: 'Meta webhook verification token not configured' });
      }

      if (mode === 'subscribe' && timingSafeEqualStr(token, expectedToken)) {
        return res.status(200).type('text/plain').send(challenge);
      }

      return res.status(403).type('text/plain').send('Forbidden');
    } catch (err: any) {
      console.error('[Meta Webhook GET]', err?.message || err);
      return res.status(500).type('text/plain').send('Internal Server Error');
    }
  }

  async function handleEventPost(req: express.Request, res: express.Response) {
    try {
      const rawBody =
        typeof (req as any).rawBody === 'string'
          ? (req as any).rawBody
          : JSON.stringify(req.body || {});
      const body =
        req.body && typeof req.body === 'object'
          ? req.body
          : (() => {
              try {
                return JSON.parse(rawBody || '{}');
              } catch {
                return {};
              }
            })();

      const rawStoreKey = String(req.params.storeId || req.query.storeId || '').trim();
      const payloadPhoneNumberId = extractMetaPhoneNumberIdFromBody(body);

      let store = rawStoreKey ? await getStoreLiteBySlugOrId(rawStoreKey) : null;
      if (!store && payloadPhoneNumberId) {
        const matchedStoreId = await findStoreIdByMetaPhoneNumberId(prisma, payloadPhoneNumberId);
        if (matchedStoreId) {
          store = await getStoreLiteBySlugOrId(matchedStoreId);
        }
      }
      if (!store) {
        const payloadWabaId = extractMetaWabaIdFromBody(body);
        if (payloadWabaId) {
          const matchedStoreId = await findStoreIdByMetaWabaId(prisma, payloadWabaId);
          if (matchedStoreId) {
            store = await getStoreLiteBySlugOrId(matchedStoreId);
          }
        }
      }

      const globalMeta = getGlobalMetaCloudConfig();
      const metaConfig: MetaCloudResolvedConfig = store
        ? await resolveStoreMetaCloudConfig(prisma, store.id)
        : globalMeta;

      const appSecret = metaConfig.appSecret || globalMeta.appSecret;
      if (process.env.NODE_ENV === 'production' && !appSecret) {
        return res.status(503).json({
          success: false,
          error: 'Meta app secret (M4D_APP_SECRET) not configured',
        });
      }

      if (appSecret) {
        const rawSig = req.headers['x-hub-signature-256'];
        const sigHeader = Array.isArray(rawSig) ? rawSig[0] : rawSig;
        const validSig = await verifyWebhookSignature(
          rawBody,
          typeof sigHeader === 'string' ? sigHeader : null,
          appSecret
        );
        if (!validSig) {
          return res.status(401).json({
            success: false,
            error: 'Invalid Meta webhook signature',
          });
        }
      }

      if (!store) {
        return res.status(200).json({ received: true, ignored: 'missing_store' });
      }

      const activeStore = store;
      const baseUrl = getPublicBaseUrl(req);

      const processor = new WebhookProcessor({
        accessToken: metaConfig.accessToken || 'unconfigured',
        ...(metaConfig.phoneNumberIdNum !== undefined
          ? { phoneNumberId: metaConfig.phoneNumberIdNum }
          : {}),
        ...(metaConfig.businessAcctId ? { businessAcctId: metaConfig.businessAcctId } : {}),
        ...(metaConfig.appId ? { appId: metaConfig.appId } : {}),
        ...(appSecret ? { appSecret } : {}),
        apiVersion: metaConfig.apiVersion,
        verifyWebhookSignature: false,
        dedupe: false,
      });

      processor.onStatus(async (_wa, processed) => {
        try {
          const extId = String(processed.status?.id || '').trim();
          const rawStatus = String(processed.status?.status || '').toLowerCase();
          if (!extId || !rawStatus) return;

          const incomingStatus: 'sent' | 'delivered' | 'read' | 'failed' =
            rawStatus === 'failed'
              ? 'failed'
              : rawStatus === 'read'
                ? 'read'
                : rawStatus === 'delivered'
                  ? 'delivered'
                  : 'sent';

          const resolvedStatus = resolveMessageStatus(undefined, incomingStatus) as
            | 'sent'
            | 'delivered'
            | 'read'
            | 'failed';

          const affected = await updateMessageDeliveryStatusByExternalId(
            prisma,
            extId,
            resolvedStatus
          );
          for (const m of affected) {
            publishStoreEvent({
              type: 'message:status',
              storeId: activeStore.id,
              conversationId: m.conversationId,
              messageId: m.id,
              externalMessageId: extId,
              deliveryStatus: resolvedStatus,
            });
          }
        } catch (err: any) {
          console.warn('[Meta Webhook status]', err?.message || err);
        }
      });

      processor.onMessagePreProcess(async (_wa, processed) => {
        try {
          const msg = processed.message;
          const extMsgId = String(processed.messageId || msg.id || '').trim() || null;

          if (extMsgId) {
            const seenLocal = checkAndMarkTimedKey(
              seenWebhookExtIds,
              `${activeStore.id}:meta:${extMsgId}`,
              TEN_MINUTES_MS
            );
            const seenDist = await isDuplicateWebhookDeliveryAsync(
              activeStore.id,
              extMsgId,
              `${activeStore.id}:meta:${extMsgId}`
            );
            if (seenLocal || seenDist) {
              return;
            }
          }

          const customerPhone = normalizeMetaPhoneNumber(msg.from || '');
          const ownDigits = normalizeMetaPhoneNumber(processed.displayPhoneNumber || '');
          if (!customerPhone || (ownDigits && customerPhone === ownDigits)) {
            return;
          }

          const cfg = await getOrCreateChatbotConfig(prisma, activeStore.id);
          if (cfg.connectionStatus !== 'connected' && metaConfig.isConfigured) {
            const nextCfg = await updateChatbotConfig(prisma, activeStore.id, {
              connectionStatus: 'connected',
              hasConnectedBefore: true,
              ...(ownDigits && !cfg.connectedPhone ? { connectedPhone: ownDigits } : {}),
              disconnectNotifiedAt: null,
            });
            publishStoreEvent({
              type: 'config:updated',
              storeId: activeStore.id,
              config: nextCfg,
            });
          }

          const msgTimestampMs = parseMetaTimestampMs(msg.timestamp);
          const isStaleMessage = Boolean(
            msgTimestampMs && Date.now() - msgTimestampMs > TEN_MINUTES_MS
          );
          const isExcluded = isPhoneExcludedFromBot(
            cfg.excludedPhones,
            customerPhone,
            customerPhone
          );

          if (extMsgId && metaConfig.isConfigured) {
            const willAutoReply =
              cfg.isEnabled &&
              cfg.sellerActive &&
              cfg.channels.whatsapp &&
              !isExcluded &&
              !isStaleMessage;
            void markMetaMessageReadAndTyping(metaConfig, extMsgId, willAutoReply);
          }

          const cleanText = extractIncomingMetaText(msg);
          const mediaInfo = getMediaInfo(msg);
          const mediaType = mediaInfo ? mapMetaMediaType(msg.type) : null;

          let mediaUrl: string | null = null;
          let mediaBuffer: Buffer | null = null;
          let effectiveMimeType: string | null = mediaInfo?.mimeType || null;
          let mediaFileName: string | null = mediaInfo?.filename || null;
          let audioTranscript = '';
          const shouldTranscribeAudio = Boolean(
            mediaType === 'audio' && !isStaleMessage && !cleanText
          );

          if (mediaType && mediaInfo?.id && metaConfig.isConfigured) {
            const downloaded = await downloadMetaMediaById(metaConfig, mediaInfo.id);
            if (downloaded.ok && downloaded.buffer && downloaded.buffer.length > 0) {
              if (downloaded.buffer.length <= MAX_AV_MEDIA_BYTES) {
                const sig = detectFileSignature(
                  downloaded.buffer,
                  downloaded.mimeType || mediaInfo.mimeType
                );
                effectiveMimeType =
                  sig?.mimeType || downloaded.mimeType || mediaInfo.mimeType || null;
                const ext = inferChatbotMediaExtension(effectiveMimeType, mediaType);
                const resolvedName =
                  mediaFileName || `meta-${mediaType}-${Date.now()}${ext || ''}`;
                mediaFileName = resolvedName;
                mediaBuffer = downloaded.buffer;

                if (deps.uploadMediaBuffer && effectiveMimeType) {
                  try {
                    const uploaded = await deps.uploadMediaBuffer(
                      downloaded.buffer,
                      resolvedName,
                      effectiveMimeType
                    );
                    mediaUrl = uploaded?.url || null;
                  } catch (uploadErr: any) {
                    console.warn(
                      '[Meta Webhook media upload]',
                      uploadErr?.message || uploadErr
                    );
                  }
                }

                if (shouldTranscribeAudio && effectiveMimeType) {
                  try {
                    audioTranscript =
                      (await transcribeChatbotAudio(downloaded.buffer, effectiveMimeType)) || '';
                  } catch {
                    audioTranscript = '';
                  }
                }
              }
            }
          }

          const captionText = mediaInfo?.caption ? String(mediaInfo.caption).trim() : '';
          const resolvedText = audioTranscript || cleanText || captionText;
          const canonicalKey = `${activeStore.id}:${customerPhone}`;

          enqueueCustomerMessage(canonicalKey, async () => {
            await processIncomingCustomerMessage({
              storeId: activeStore.id,
              customerPhone,
              realPhone: customerPhone,
              customerName: processed.profileName ? String(processed.profileName) : null,
              text: resolvedText,
              mediaUrl,
              mediaType,
              mediaMimeType: effectiveMimeType,
              mediaFileName,
              mediaBuffer,
              audioTranscriptionAttempted: shouldTranscribeAudio,
              isUnsupportedMedia: Boolean(mediaType && !mediaUrl && !resolvedText),
              messageTimestampMs: msgTimestampMs,
              externalMessageId: extMsgId,
              isSimulated: false,
              baseUrl,
            });
          });
        } catch (err: any) {
          console.error('[Meta Webhook message]', err?.message || err);
        }
      });

      processor.onSmbMessageEchoes(async (_wa, processed) => {
        try {
          const echoes = Array.isArray(processed.value?.message_echoes)
            ? processed.value.message_echoes
            : [];
          const ownDigits = normalizeMetaPhoneNumber(
            processed.value?.metadata?.display_phone_number || ''
          );
          const cfg = await getOrCreateChatbotConfig(prisma, activeStore.id);

          for (const echo of echoes) {
            const extMsgId = String(echo?.id || '').trim() || null;
            if (extMsgId) {
              const seenLocal = checkAndMarkTimedKey(
                seenWebhookExtIds,
                `${activeStore.id}:meta_echo:${extMsgId}`,
                TEN_MINUTES_MS
              );
              const seenDist = await isDuplicateWebhookDeliveryAsync(
                activeStore.id,
                extMsgId,
                `${activeStore.id}:meta_echo:${extMsgId}`
              );
              if (seenLocal || seenDist) continue;
            }

            const customerPhone = normalizeMetaPhoneNumber(echo?.to || '');
            const echoFromDigits = normalizeMetaPhoneNumber(echo?.from || '');
            const resolvedOwnDigits = ownDigits || echoFromDigits;
            if (!customerPhone || (resolvedOwnDigits && customerPhone === resolvedOwnDigits)) {
              continue;
            }

            const canonicalKey = `${activeStore.id}:${customerPhone}`;
            const msgTimestampMs = parseMetaTimestampMs(echo?.timestamp);
            const extracted = extractGenericMetaPayloadTextAndMedia(echo);

            enqueueCustomerMessage(canonicalKey, async () => {
              if (extMsgId) {
                const existingRecheck = await findMessageByExternalId(
                  prisma,
                  extMsgId,
                  activeStore.id
                );
                if (existingRecheck) return;
              }

              const convRes = await getOrCreateConversation(
                prisma,
                activeStore.id,
                customerPhone,
                null,
                customerPhone
              );
              const conv = convRes.conversation;

              const cleanText = extracted.text || extracted.captionText;
              if (cleanText && !extracted.mediaType) {
                const nowMs = Date.now();
                const normClean = cleanText.replace(/\s+/g, ' ').trim();
                const recentBotMatch = conv.messages.some((prevMsg) => {
                  if (prevMsg.sender !== 'bot') return false;
                  if (nowMs - new Date(prevMsg.createdAt).getTime() >= 60_000) return false;
                  const normPrev = prevMsg.text.replace(/\s+/g, ' ').trim();
                  return (
                    normPrev === normClean ||
                    (normClean.length >= 20 && normPrev.includes(normClean))
                  );
                });
                if (recentBotMatch) return;
              }

              let mediaUrl: string | null = null;
              let effectiveMimeType: string | null = extracted.mediaMimeType;
              let mediaFileName: string | null = extracted.mediaFileName;

              if (extracted.mediaType && extracted.mediaId && metaConfig.isConfigured) {
                const downloaded = await downloadMetaMediaById(metaConfig, extracted.mediaId);
                if (
                  downloaded.ok &&
                  downloaded.buffer &&
                  downloaded.buffer.length > 0 &&
                  downloaded.buffer.length <= MAX_AV_MEDIA_BYTES
                ) {
                  const sig = detectFileSignature(
                    downloaded.buffer,
                    downloaded.mimeType || extracted.mediaMimeType || undefined
                  );
                  effectiveMimeType =
                    sig?.mimeType || downloaded.mimeType || extracted.mediaMimeType || null;
                  const ext = inferChatbotMediaExtension(effectiveMimeType, extracted.mediaType);
                  const resolvedName =
                    mediaFileName || `meta-echo-${extracted.mediaType}-${Date.now()}${ext || ''}`;
                  mediaFileName = resolvedName;

                  if (deps.uploadMediaBuffer && effectiveMimeType) {
                    try {
                      const uploaded = await deps.uploadMediaBuffer(
                        downloaded.buffer,
                        resolvedName,
                        effectiveMimeType
                      );
                      mediaUrl = uploaded?.url || null;
                    } catch (uploadErr: any) {
                      console.warn(
                        '[Meta Coexistence echo media upload]',
                        uploadErr?.message || uploadErr
                      );
                    }
                  }
                }
              }

              const ownerMsgText =
                extracted.mediaType && !mediaUrl && !cleanText
                  ? getFallbackMediaText(extracted.mediaType, true, mediaFileName)
                  : cleanText;

              if (!ownerMsgText && !mediaUrl) return;

              const savedStoreMsg = await appendChatMessage(prisma, {
                conversationId: conv.id,
                sender: 'store',
                text: ownerMsgText,
                mediaUrl,
                mediaType: extracted.mediaType,
                mediaMimeType: effectiveMimeType,
                mediaFileName,
                externalMessageId: extMsgId,
                deliveryStatus: 'sent',
                incrementUnread: false,
              });
              if (!savedStoreMsg) return;

              const isStaleFromMe = Boolean(
                msgTimestampMs && Date.now() - msgTimestampMs > TEN_MINUTES_MS
              );
              const isExcluded = isPhoneExcludedFromBot(
                cfg.excludedPhones,
                conv.customerPhone,
                conv.realPhone,
                customerPhone,
                customerPhone
              );

              let nextCellMode: 'IA' | 'PERSONAL' = conv.mode;
              let nextCompleted = conv.completed;
              let nextUnreadCount = conv.unreadCount || 0;
              let nextPauseReason = conv.pauseReason;
              let nextCellAutoResumeAt: Date | null = conv.autoResumeAt
                ? new Date(conv.autoResumeAt)
                : null;
              let stateChanged = false;

              const parsedSavedDate = new Date(savedStoreMsg.createdAt);
              const savedMsgAnchor = Number.isFinite(parsedSavedDate.getTime())
                ? parsedSavedDate
                : new Date();

              if (isExcluded) {
                nextCellMode = 'PERSONAL';
                nextCompleted = false;
                nextUnreadCount = 0;
                nextCellAutoResumeAt = null;
                stateChanged =
                  conv.mode !== 'PERSONAL' ||
                  conv.completed ||
                  (conv.unreadCount || 0) > 0 ||
                  conv.autoResumeAt !== null;
              } else if (isStaleFromMe) {
                if (
                  convRes.isNew &&
                  cfg.rules.historyWhenOccurs !== 'No se pausa por este motivo'
                ) {
                  nextCellMode = 'PERSONAL';
                  nextCompleted = false;
                  nextUnreadCount = 0;
                  nextPauseReason = 'history';
                  nextCellAutoResumeAt = computeAutoResumeAt(
                    cfg.rules.historyResumeMode,
                    savedMsgAnchor
                  );
                  stateChanged = true;
                }
              } else {
                const shouldPauseOnCellReply =
                  cfg.rules.cellReplyWhenOccurs !== 'No se pausa por este motivo';
                const hasStricterExistingPause =
                  conv.mode === 'PERSONAL' &&
                  conv.autoResumeAt === null &&
                  (conv.pauseReason === 'manual' ||
                    (conv.pauseReason === 'sale' &&
                      cfg.rules.saleWhenOccurs === 'El vendedor se pausa'));
                const applyCellPause = shouldPauseOnCellReply && !hasStricterExistingPause;
                nextCompleted = false;
                nextUnreadCount = 0;
                if (applyCellPause) {
                  nextCellMode = 'PERSONAL';
                  nextPauseReason = 'cell_reply';
                  nextCellAutoResumeAt = computeAutoResumeAt(
                    cfg.rules.cellReplyResumeMode,
                    savedMsgAnchor
                  );
                  stateChanged = true;
                } else {
                  let timerChanged = false;
                  if (conv.mode === 'PERSONAL' && conv.pauseReason !== 'sale') {
                    const activeResumeMode = resolveResumeModeForPauseReason(
                      cfg.rules,
                      conv.pauseReason
                    );
                    const refreshedResumeAt = activeResumeMode
                      ? computeAutoResumeAt(activeResumeMode, savedMsgAnchor)
                      : null;
                    const prevIso = conv.autoResumeAt
                      ? new Date(conv.autoResumeAt).toISOString()
                      : null;
                    const nextIso = refreshedResumeAt ? refreshedResumeAt.toISOString() : null;
                    if (nextIso !== prevIso) {
                      nextCellAutoResumeAt = refreshedResumeAt;
                      timerChanged = true;
                    }
                  }
                  stateChanged =
                    timerChanged ||
                    conv.mode !== nextCellMode ||
                    conv.completed ||
                    (conv.unreadCount || 0) > 0;
                }
              }

              if (stateChanged) {
                await updateConversationFields(prisma, conv.id, {
                  mode: nextCellMode,
                  completed: nextCompleted,
                  unreadCount: nextUnreadCount,
                  autoResumeAt: nextCellAutoResumeAt,
                  pauseReason: nextPauseReason,
                });
              }

              publishStoreEvent({
                type: 'message:created',
                storeId: activeStore.id,
                conversationId: conv.id,
                message: savedStoreMsg,
                conversationPatch: {
                  customerPhone: conv.customerPhone,
                  realPhone: conv.realPhone,
                  customerName: conv.customerName,
                  mode: nextCellMode,
                  completed: nextCompleted,
                  unreadCount: nextUnreadCount,
                  autoResumeAt: nextCellAutoResumeAt ? nextCellAutoResumeAt.toISOString() : null,
                  pauseReason: nextPauseReason,
                  lastMessageAt: savedStoreMsg.createdAt,
                  lastMessagePreview: formatChatbotMessagePreview(
                    savedStoreMsg.text,
                    savedStoreMsg.mediaType,
                    savedStoreMsg.mediaFileName
                  ),
                },
              });
            });
          }
        } catch (err: any) {
          console.error('[Meta Webhook smb_message_echoes]', err?.message || err);
        }
      });

      processor.onHistory(async (_wa, processed) => {
        try {
          const cfg = await getOrCreateChatbotConfig(prisma, activeStore.id);
          const ownDigits = normalizeMetaPhoneNumber(cfg.connectedPhone || '');
          const value = processed.value;

          const importHistoryItem = (params: {
            customerPhone: string;
            sender: 'client' | 'store';
            item: any;
          }) => {
            const customerPhone = normalizeMetaPhoneNumber(params.customerPhone);
            if (!customerPhone || (ownDigits && customerPhone === ownDigits)) return;
            const extMsgId = String(params.item?.id || '').trim() || null;
            if (extMsgId) {
              const seenLocal = checkAndMarkTimedKey(
                seenWebhookExtIds,
                `${activeStore.id}:meta_hist:${extMsgId}`,
                TEN_MINUTES_MS
              );
              if (seenLocal) return;
            }

            const extracted = extractGenericMetaPayloadTextAndMedia(params.item);
            const text =
              extracted.text ||
              extracted.captionText ||
              (extracted.mediaType
                ? getFallbackMediaText(
                    extracted.mediaType,
                    params.sender === 'store',
                    extracted.mediaFileName
                  )
                : '');
            if (!text) return;

            const msgTimestampMs = parseMetaTimestampMs(params.item?.timestamp);
            const customCreatedAt = msgTimestampMs ? new Date(msgTimestampMs) : undefined;
            const canonicalKey = `${activeStore.id}:${customerPhone}`;

            enqueueCustomerMessage(canonicalKey, async () => {
              if (extMsgId) {
                const existingRecheck = await findMessageByExternalId(
                  prisma,
                  extMsgId,
                  activeStore.id
                );
                if (existingRecheck) return;
              }
              const convRes = await getOrCreateConversation(
                prisma,
                activeStore.id,
                customerPhone,
                null,
                customerPhone
              );
              const conv = convRes.conversation;
              const prevLastMs = conv.lastMessageAt
                ? new Date(conv.lastMessageAt).getTime()
                : 0;
              const savedMsg = await appendChatMessage(prisma, {
                conversationId: conv.id,
                sender: params.sender,
                text,
                mediaType: extracted.mediaType,
                mediaMimeType: extracted.mediaMimeType,
                mediaFileName: extracted.mediaFileName,
                externalMessageId: extMsgId,
                deliveryStatus: 'sent',
                incrementUnread: false,
                ...(customCreatedAt ? { createdAt: customCreatedAt } : {}),
              });
              if (!savedMsg) return;

              const isExcluded = isPhoneExcludedFromBot(
                cfg.excludedPhones,
                conv.customerPhone,
                conv.realPhone,
                customerPhone,
                customerPhone
              );
              let nextMode = conv.mode;
              let nextPauseReason = conv.pauseReason;
              let nextAutoResumeAt: Date | null = conv.autoResumeAt
                ? new Date(conv.autoResumeAt)
                : null;
              let stateChanged = false;

              if (isExcluded && conv.mode !== 'PERSONAL') {
                nextMode = 'PERSONAL';
                nextAutoResumeAt = null;
                stateChanged = true;
              } else if (
                convRes.isNew &&
                cfg.rules.historyWhenOccurs !== 'No se pausa por este motivo'
              ) {
                const parsedDate = new Date(savedMsg.createdAt);
                const anchor = Number.isFinite(parsedDate.getTime()) ? parsedDate : new Date();
                nextMode = 'PERSONAL';
                nextPauseReason = 'history';
                nextAutoResumeAt = computeAutoResumeAt(cfg.rules.historyResumeMode, anchor);
                stateChanged = true;
              }

              if (stateChanged) {
                await updateConversationFields(prisma, conv.id, {
                  mode: nextMode,
                  pauseReason: nextPauseReason,
                  autoResumeAt: nextAutoResumeAt,
                });
              }

              const savedMs = new Date(savedMsg.createdAt).getTime();
              const isLatestMsg =
                convRes.isNew || !Number.isFinite(prevLastMs) || savedMs >= prevLastMs;

              publishStoreEvent({
                type: 'message:created',
                storeId: activeStore.id,
                conversationId: conv.id,
                message: savedMsg,
                conversationPatch: {
                  customerPhone: conv.customerPhone,
                  realPhone: conv.realPhone,
                  customerName: conv.customerName,
                  mode: nextMode,
                  pauseReason: nextPauseReason,
                  autoResumeAt: nextAutoResumeAt ? nextAutoResumeAt.toISOString() : null,
                  ...(isLatestMsg
                    ? {
                        lastMessageAt: savedMsg.createdAt,
                        lastMessagePreview: formatChatbotMessagePreview(
                          savedMsg.text,
                          savedMsg.mediaType,
                          savedMsg.mediaFileName
                        ),
                      }
                    : {}),
                },
              });
            });
          };

          const chunks = Array.isArray(value?.history) ? value.history : [];
          for (const chunk of chunks) {
            const threads = Array.isArray(chunk?.threads) ? chunk.threads : [];
            for (const thread of threads) {
              const threadPhone = normalizeMetaPhoneNumber(thread?.id || '');
              const msgs = Array.isArray(thread?.messages) ? thread.messages : [];
              for (const msg of msgs) {
                const fromPhone = normalizeMetaPhoneNumber((msg as any)?.from || '');
                const toPhone = normalizeMetaPhoneNumber((msg as any)?.to || '');
                const isFromStore =
                  Boolean(ownDigits && fromPhone === ownDigits) ||
                  Boolean(threadPhone && fromPhone && fromPhone !== threadPhone);
                const targetPhone = threadPhone || (isFromStore ? toPhone : fromPhone);
                importHistoryItem({
                  customerPhone: targetPhone,
                  sender: isFromStore ? 'store' : 'client',
                  item: msg,
                });
              }
            }
          }

          if (Array.isArray(value?.messages)) {
            for (const msg of value.messages) {
              const fromPhone = normalizeMetaPhoneNumber((msg as any)?.from || '');
              const toPhone = normalizeMetaPhoneNumber((msg as any)?.to || '');
              const isFromStore = Boolean(ownDigits && fromPhone === ownDigits);
              importHistoryItem({
                customerPhone: isFromStore ? toPhone : fromPhone,
                sender: isFromStore ? 'store' : 'client',
                item: msg,
              });
            }
          }

          if (Array.isArray(value?.message_echoes)) {
            for (const echo of value.message_echoes) {
              importHistoryItem({
                customerPhone: String(echo?.to || ''),
                sender: 'store',
                item: echo,
              });
            }
          }
        } catch (err: any) {
          console.error('[Meta Webhook history]', err?.message || err);
        }
      });

      processor.onSmbAppStateSync(async (_wa, processed) => {
        try {
          const items = Array.isArray(processed.value?.state_sync)
            ? processed.value.state_sync
            : [];
          if (
            items.length === 0 ||
            !process.env.DATABASE_URL ||
            typeof (prisma as any)?.chatbotConversation?.findFirst !== 'function'
          ) {
            return;
          }

          for (const item of items) {
            if (item?.type !== 'contact' || !item?.contact?.phone_number) continue;
            const phone = normalizeMetaPhoneNumber(item.contact.phone_number);
            const contactName = String(
              item.contact.full_name || item.contact.first_name || ''
            ).trim();
            if (!phone || !contactName) continue;

            const existingConv = await prisma.chatbotConversation
              .findFirst({
                where: {
                  storeId: activeStore.id,
                  OR: [{ customerPhone: phone }, { realPhone: phone }],
                },
                select: { id: true, customerName: true },
              })
              .catch(() => null);
            if (!existingConv) continue;

            const currentDigits = normalizeMetaPhoneNumber(existingConv.customerName || '');
            if (!existingConv.customerName || currentDigits === phone) {
              await updateConversationFields(prisma, existingConv.id, {
                customerName: contactName,
              });
              publishStoreEvent({
                type: 'conversation:updated',
                storeId: activeStore.id,
                conversationId: existingConv.id,
                patch: { customerName: contactName },
              });
            }
          }
        } catch (err: any) {
          console.warn('[Meta Webhook smb_app_state_sync]', err?.message || err);
        }
      });

      const fullUrl = `${baseUrl}${req.originalUrl || req.url}`;
      const webReq = new Request(fullUrl, {
        method: 'POST',
        headers: nodeHeadersToWebHeaders(req.headers),
        body: rawBody,
      });
      const result = await processor.processWebhook(webReq);
      return res.status(result.status).set(result.headers).send(result.body);
    } catch (err: any) {
      console.error('[Meta Webhook POST Error]', err);
      return res.status(200).json({ received: true, error: err?.message });
    }
  }

  return {
    handleVerifyGet,
    handleEventPost,
  };
}
