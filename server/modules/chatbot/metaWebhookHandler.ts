import crypto from 'node:crypto';
import express from 'express';
import {
  META_CLOUD_PROVIDER_KEY,
  WebhookProcessor,
  downloadMetaMediaById,
  extractMessageText,
  extractMetaConfigFromIntegrationJson,
  findStoreIdByMetaPhoneNumberId,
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
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  updateChatbotConfig,
  updateMessageDeliveryStatusByExternalId,
} from './chatbotRepo';
import {
  TEN_MINUTES_MS,
  checkAndMarkTimedKey,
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
