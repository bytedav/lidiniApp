import crypto from 'node:crypto';
import express from 'express';
import { markIfNotSeenDistributed } from '../../core';
import {
  getEvolutionConfig,
  isLidJid,
  normalizeWhatsappNumber,
  normalizeWhatsappTarget,
  getEvolutionConnectionState,
  listAllEvolutionGoInstances,
  downloadEvolutionMedia,
  extractQrFromPayload,
  consumeOutgoingEcho,
  isBotSentMessageIdAsync,
} from '../../chatbot/evolutionClient';
import { transcribeChatbotAudio } from '../../chatbot/aiProvider';
import type { ChatbotMediaType } from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { redactStorageKeyForLog } from '../../privateMediaCrypto';
import {
  appendChatMessage,
  computeAutoResumeAt,
  findMessageByExternalId,
  findStoreIdByEvolutionInstanceInRepo,
  formatChatbotMessagePreview,
  getAgentConfigForStore,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isPhoneExcludedFromBot,
  resolveResumeModeForPauseReason,
  updateChatbotConfig,
  updateConversationFields,
  updateMessageDeliveryStatusByExternalId,
} from './chatbotRepo';
import {
  FALLBACK_MEDIA_DEDUP_WINDOW_MS,
  QR_WEBHOOK_TIMEOUT_COOLDOWN_MS,
  TEN_MINUTES_MS,
  TWENTY_FOUR_HOURS_MS,
  buildWebhookUrl,
  checkAndMarkTimedKey,
  decodeBase64MediaPayload,
  getCanonicalQueueKey,
  getFallbackMediaText,
  getMediaDedupWindowMs,
  getPublicBaseUrl,
  inferChatbotMediaExtension,
  isSameQrPayload,
  type ChatbotRuntime,
} from './chatbotRuntime';
import { hasActiveStoreSubscribers } from '../../chatbot/chatbotRealtime';

const EVOLUTION_MESSAGE_WRAPPER_KEYS = [
  'ephemeralMessage',
  'EphemeralMessage',
  'viewOnceMessage',
  'ViewOnceMessage',
  'viewOnceMessageV2',
  'ViewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'ViewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'DocumentWithCaptionMessage',
  'editedMessage',
  'EditedMessage',
  'associatedChildMessage',
  'AssociatedChildMessage',
  'botInvokeMessage',
  'BotInvokeMessage',
  'groupMentionedMessage',
  'GroupMentionedMessage',
  'lottieStickerMessage',
  'LottieStickerMessage',
] as const;

export function unwrapEvolutionMessage(rawMsg: any): any {
  let current = rawMsg && typeof rawMsg === 'object' ? rawMsg : {};
  for (let depth = 0; depth < 8; depth++) {
    let next: any = null;
    for (const key of EVOLUTION_MESSAGE_WRAPPER_KEYS) {
      const wrapper = current?.[key];
      if (wrapper && typeof wrapper === 'object') {
        const inner = wrapper.message || wrapper.Message;
        if (inner && typeof inner === 'object') {
          next = inner;
          break;
        }
      }
    }
    if (!next) break;
    current = next;
  }
  return current;
}

function normalizeBinaryMediaToken(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    try {
      const buf = Buffer.from(clean, 'base64');
      if (
        buf.length >= 8 &&
        buf.toString('base64').replace(/=+$/, '') === clean.replace(/=+$/, '')
      ) {
        return buf.toString('hex');
      }
    } catch {
      // fall through
    }
    return clean.toLowerCase();
  }
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    return raw.length > 0 ? Buffer.from(raw).toString('hex') : null;
  }
  if (Array.isArray(raw)) {
    const bytes = raw
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
    return bytes.length > 0 ? Buffer.from(bytes).toString('hex') : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.type === 'Buffer' && Array.isArray(obj.data)) {
      const bytes = obj.data
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
      return bytes.length > 0 ? Buffer.from(bytes).toString('hex') : null;
    }
    const numericKeys = Object.keys(obj)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b));
    if (numericKeys.length > 0) {
      const bytes = numericKeys
        .map((k) => Number(obj[k]))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
      return bytes.length > 0 ? Buffer.from(bytes).toString('hex') : null;
    }
  }
  return null;
}

export function extractWebhookMediaTokens(mediaObj: any): {
  token: string | null;
  fallbackHint: string;
} {
  if (!mediaObj || typeof mediaObj !== 'object') {
    return { token: null, fallbackHint: '' };
  }
  const fileSha = normalizeBinaryMediaToken(
    mediaObj.fileSha256 ?? mediaObj.FileSha256 ?? mediaObj.fileSHA256 ?? mediaObj.FileSHA256
  );
  const fileEncSha = normalizeBinaryMediaToken(
    mediaObj.fileEncSha256 ??
      mediaObj.FileEncSha256 ??
      mediaObj.fileEncSHA256 ??
      mediaObj.FileEncSHA256
  );
  const mediaKey = normalizeBinaryMediaToken(mediaObj.mediaKey ?? mediaObj.MediaKey);

  const token = fileSha
    ? `sha:${fileSha}`
    : fileEncSha
      ? `enc:${fileEncSha}`
      : mediaKey
        ? `key:${mediaKey}`
        : null;

  const fileLength = String(mediaObj.fileLength ?? mediaObj.FileLength ?? '').trim();
  const seconds = String(mediaObj.seconds ?? mediaObj.Seconds ?? '').trim();
  const pageCount = String(mediaObj.pageCount ?? mediaObj.PageCount ?? '').trim();
  const directPath = String(mediaObj.directPath ?? mediaObj.DirectPath ?? '').trim();

  return {
    token,
    fallbackHint: `${fileLength}:${seconds}:${pageCount}:${directPath}`,
  };
}

const MIN_VALID_TIMESTAMP_MS = Date.UTC(2020, 0, 1);

function parseSingleTimestampCandidateMs(rawTs: unknown): number | null {
  if (rawTs === null || rawTs === undefined || rawTs === '') return null;

  let ms: number | null = null;
  if (typeof rawTs === 'number') {
    if (Number.isFinite(rawTs) && rawTs > 0) {
      ms = rawTs > 1e12 ? rawTs : rawTs * 1000;
    }
  } else if (typeof rawTs === 'string') {
    const trimmed = rawTs.trim();
    if (!trimmed) return null;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num) && num > 0) {
        ms = num > 1e12 ? num : num * 1000;
      }
    } else {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) {
        ms = parsed;
      }
    }
  } else if (typeof rawTs === 'object') {
    const low = (rawTs as any).low;
    const high = (rawTs as any).high;
    if (typeof low === 'number' && Number.isFinite(low)) {
      const hi = typeof high === 'number' && Number.isFinite(high) ? high : 0;
      const combined = hi * 0x100000000 + (low >>> 0);
      if (combined > 0) {
        ms = combined > 1e12 ? combined : combined * 1000;
      }
    }
  }

  if (ms === null || !Number.isFinite(ms)) return null;
  if (ms < MIN_VALID_TIMESTAMP_MS || ms > Date.now() + TWENTY_FOUR_HOURS_MS) {
    return null;
  }
  return Math.round(ms);
}

export function extractWebhookMessageTimestampMs(body: any, msgData: any, info: any): number {
  const candidates = [
    info?.Timestamp,
    info?.timestamp,
    info?.MsgTimestamp,
    info?.msgTimestamp,
    msgData?.messageTimestamp,
    msgData?.Timestamp,
    msgData?.timestamp,
    body?.timestamp,
    body?.Timestamp,
    body?.date_time,
  ];
  for (const cand of candidates) {
    const parsed = parseSingleTimestampCandidateMs(cand);
    if (parsed !== null) return parsed;
  }
  return Date.now();
}

export function extractWebhookCustomerIdentity(
  msgData: any,
  isFromMe = false
): {
  isGroupOrChannel: boolean;
  customerPhone: string;
  realPhone: string | null;
} {
  const info = msgData?.Info || msgData?.info || {};
  const key = msgData?.key || {};

  const rawPrimaryCandidates = (
    isFromMe
      ? [
          key.remoteJid,
          info.Chat,
          info.chat,
          info.RemoteJid,
          msgData?.RemoteJid,
          msgData?.remoteJid,
        ]
      : [
          key.remoteJid,
          info.Chat,
          info.chat,
          info.RemoteJid,
          msgData?.RemoteJid,
          msgData?.remoteJid,
          info.Sender,
          info.sender,
        ]
  )
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  const primaryChatJid = rawPrimaryCandidates[0] || '';
  const lowerPrimary = primaryChatJid.toLowerCase();

  const isGroupOrChannel = Boolean(
    info.IsGroup ||
      info.isGroup ||
      lowerPrimary.endsWith('@g.us') ||
      lowerPrimary.endsWith('@newsletter') ||
      lowerPrimary === 'status@broadcast' ||
      lowerPrimary.endsWith('@broadcast')
  );

  if (isGroupOrChannel || rawPrimaryCandidates.length === 0) {
    return { isGroupOrChannel, customerPhone: '', realPhone: null };
  }

  const customerPhone =
    rawPrimaryCandidates.map((cand) => normalizeWhatsappTarget(cand)).find(Boolean) || '';
  if (!customerPhone) {
    return { isGroupOrChannel: false, customerPhone: '', realPhone: null };
  }

  const altPhoneJidCandidates = (
    isFromMe
      ? [
          key.remoteJidAlt,
          info.RecipientAlt,
          info.recipientAlt,
          info.ChatPN,
          info.chatPN,
          key.remoteJid,
          info.Chat,
          info.chat,
          info.RemoteJid,
          msgData?.RemoteJid,
          msgData?.remoteJid,
        ]
      : [
          key.remoteJidAlt,
          key.senderPn,
          key.participantPn,
          info.SenderAlt,
          info.senderAlt,
          info.SenderPN,
          info.senderPN,
          info.SenderPn,
          info.senderPn,
          info.ChatPN,
          info.chatPN,
          info.RecipientAlt,
          info.recipientAlt,
          info.ParticipantAlt,
          info.participantAlt,
          msgData?.senderPn,
          msgData?.participantPn,
          key.remoteJid,
          info.Chat,
          info.chat,
          info.Sender,
          info.sender,
          info.RemoteJid,
          msgData?.RemoteJid,
          msgData?.remoteJid,
        ]
  )
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  let realPhone: string | null = null;
  for (const cand of altPhoneJidCandidates) {
    const normalized = normalizeWhatsappTarget(cand);
    if (!normalized) continue;
    const atIdx = normalized.indexOf('@');
    if (atIdx !== -1) {
      const server = normalized.slice(atIdx + 1).toLowerCase();
      if (server === 's.whatsapp.net' || server === 'c.us' || server === 'hosted') {
        const digits = normalizeWhatsappNumber(normalized);
        if (digits.length >= 7 && digits.length <= 15) {
          realPhone = digits;
          break;
        }
      }
    }
  }

  if (!realPhone) {
    const pnOnlyFields = (
      isFromMe
        ? [info.ChatPN, info.chatPN]
        : [
            key.senderPn,
            key.participantPn,
            info.SenderPN,
            info.senderPN,
            info.SenderPn,
            info.senderPn,
            info.ChatPN,
            info.chatPN,
            msgData?.senderPn,
            msgData?.participantPn,
          ]
    )
      .map((v) => String(v || '').trim())
      .filter(Boolean);

    const customerDigits = normalizeWhatsappNumber(customerPhone);
    const isCustomerLid = isLidJid(customerPhone);

    for (const cand of pnOnlyFields) {
      const digits = normalizeWhatsappNumber(cand);
      if (
        digits.length >= 7 &&
        digits.length <= 15 &&
        (!isCustomerLid || digits !== customerDigits)
      ) {
        realPhone = digits;
        break;
      }
    }
  }

  if (
    !realPhone &&
    !customerPhone.includes('@') &&
    customerPhone.length >= 7 &&
    customerPhone.length < 13
  ) {
    realPhone = customerPhone;
  }

  return { isGroupOrChannel: false, customerPhone, realPhone };
}

export function createEvolutionWebhookHandler(
  runtime: ChatbotRuntime,
  processIncomingCustomerMessage: (params: any) => Promise<any>
) {
  const {
    deps,
    prisma,
    lastQrResetAttemptAtByStore,
    seenWebhookExtIds,
    seenIncomingMediaTokens,
    seenIncomingMediaHashes,
    seenFallbackMediaKeys,
    isDuplicateWebhookDeliveryAsync,
    cancelPendingDebounce,
    getStoreLiteBySlugOrId,
    enqueueCustomerMessage,
    markStoreConnected,
    unlinkAndDeleteInstance,
    verifyOrRecoverWhatsappConnection,
    renewStoreQrSession,
  } = runtime;

  return async (req: express.Request, res: express.Response) => {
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
      const event = String(body.event || body.Event || '')
        .trim()
        .toUpperCase()
        .replace(/[\.\-]/g, '_');
      let instanceName = String(
        body.instanceName || body.instance || body.data?.instanceName || ''
      ).trim();
      const instanceId = String(body.instanceId || '').trim();
      let storeId = String(req.params.storeId || '').trim();

      if (!storeId && !instanceName && instanceId && evoCfg.isConfigured) {
        const evoList = await listAllEvolutionGoInstances().catch(() => null);
        const match = evoList?.ok ? evoList.instances.find((it) => it.id === instanceId) : null;
        if (match?.name) instanceName = match.name;
      }

      if (!storeId && instanceName) {
        storeId = (await findStoreIdByEvolutionInstanceInRepo(prisma, instanceName)) || '';
      }

      if (!storeId) {
        return res.status(200).json({ received: true, ignored: 'missing_store' });
      }

      const store = await getStoreLiteBySlugOrId(storeId);
      if (!store) {
        return res.status(200).json({ received: true, ignored: 'store_not_found' });
      }

      if (event === 'QRCODE') {
        const qr = extractQrFromPayload(body.data || body);
        const qrPayload = qr.base64 || qr.code;
        if (qrPayload) {
          const cfg = await getOrCreateChatbotConfig(prisma, store.id);
          if (instanceName && cfg.evolutionInstanceName && instanceName !== cfg.evolutionInstanceName) {
            return res.status(200).json({ received: true, ignored: 'instance_mismatch' });
          }
          if (!cfg.evolutionInstanceName || cfg.connectionStatus === 'disconnected') {
            return res.status(200).json({ received: true, ignored: 'not_expecting_qr' });
          }
          if (cfg.connectionStatus === 'connected') {
            const liveState = await getEvolutionConnectionState(cfg.evolutionInstanceName).catch(
              () => null
            );
            if (
              !liveState ||
              !liveState.ok ||
              liveState.state === 'open' ||
              liveState.state === 'connecting' ||
              liveState.loggedIn === true
            ) {
              return res.status(200).json({ received: true, ignored: 'already_connected' });
            }
          }
          if (!isSameQrPayload(cfg.lastQrCode, qr.base64, qr.code)) {
            const nextCfg = await updateChatbotConfig(prisma, store.id, {
              connectionStatus: 'qr',
              lastQrCode: qrPayload,
              lastQrAt: new Date(),
            });
            publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
          }
        }
        return res.status(200).json({ received: true });
      }
      if (event === 'QRTIMEOUT' || event === 'QR_TIMEOUT') {
        const cfg = await getOrCreateChatbotConfig(prisma, store.id);
        if (instanceName && cfg.evolutionInstanceName && instanceName !== cfg.evolutionInstanceName) {
          return res.status(200).json({ received: true, ignored: 'instance_mismatch' });
        }
        if (cfg.connectionStatus === 'qr' && cfg.evolutionInstanceName) {
          const liveState = await getEvolutionConnectionState(cfg.evolutionInstanceName).catch(
            () => null
          );
          if (liveState?.ok && liveState.state === 'open') {
            markStoreConnected(store.id);
            const connectedCfg = await updateChatbotConfig(prisma, store.id, {
              connectionStatus: 'connected',
              hasConnectedBefore: true,
              connectedPhone: liveState.phone || cfg.connectedPhone || null,
              lastQrCode: null,
              disconnectNotifiedAt: null,
            });
            publishStoreEvent({ type: 'config:updated', storeId: store.id, config: connectedCfg });
            return res.status(200).json({ received: true, synced: 'connected' });
          }
          if (liveState?.ok && (liveState.state === 'connecting' || liveState.loggedIn)) {
            return res.status(200).json({ received: true, ignored: 'pairing_in_progress' });
          }

          const clearedCfg = await updateChatbotConfig(prisma, store.id, {
            connectionStatus: 'qr',
            lastQrCode: null,
            lastQrAt: null,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: clearedCfg });

          const lastResetMs = lastQrResetAttemptAtByStore.get(store.id) || 0;
          if (
            hasActiveStoreSubscribers(store.id) &&
            Date.now() - lastResetMs >= QR_WEBHOOK_TIMEOUT_COOLDOWN_MS
          ) {
            const { webhookUrl } = buildWebhookUrl(store.id, req);
            void renewStoreQrSession({
              storeId: store.id,
              storeUsername: store.username,
              cfg: clearedCfg,
              webhookUrl,
            }).catch(() => {});
          }
        }
        return res.status(200).json({ received: true });
      }
      if (event === 'QRSUCCESS' || event === 'QR_SUCCESS') {
        return res.status(200).json({ received: true });
      }

      if (
        event === 'CONNECTION' ||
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
        const cfg = await getOrCreateChatbotConfig(prisma, store.id);
        if (instanceName && cfg.evolutionInstanceName && instanceName !== cfg.evolutionInstanceName) {
          return res.status(200).json({ received: true, ignored: 'instance_mismatch' });
        }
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
          if (!cfg.evolutionInstanceName && cfg.connectionStatus === 'disconnected') {
            return res.status(200).json({ received: true, ignored: 'disconnected_store' });
          }
          const phoneRaw = dataObj?.jid || dataObj?.Jid || dataObj?.ID || dataObj?.phone || null;
          const detectedPhone = phoneRaw ? normalizeWhatsappNumber(String(phoneRaw)) : null;
          markStoreConnected(store.id);
          const nextCfg = await updateChatbotConfig(prisma, store.id, {
            ...(cfg.evolutionInstanceName || instanceName
              ? { evolutionInstanceName: cfg.evolutionInstanceName || instanceName }
              : {}),
            connectionStatus: 'connected',
            hasConnectedBefore: true,
            connectedPhone: detectedPhone || cfg.connectedPhone || null,
            lastQrCode: null,
            disconnectNotifiedAt: null,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
        } else if (isNowDisconnected) {
          const reasonRaw = String(
            dataObj?.reason || dataObj?.error || dataObj?.message || dataObj?.statusReason || ''
          ).toLowerCase();
          const loggedInExplicitFalse =
            dataObj?.LoggedIn === false || dataObj?.loggedIn === false;
          const isPermanentLogoutSignal =
            event === 'LOGGEDOUT' ||
            event === 'LOGGED_OUT' ||
            stateRaw === 'refused' ||
            reasonRaw.includes('logged_out') ||
            reasonRaw.includes('loggedout') ||
            reasonRaw.includes('logout') ||
            reasonRaw.includes('device_removed') ||
            reasonRaw.includes('bad_session') ||
            reasonRaw.includes('conflict') ||
            reasonRaw.includes('replaced') ||
            reasonRaw.includes('401') ||
            reasonRaw.includes('403') ||
            (event === 'DISCONNECTED' && loggedInExplicitFalse);

          const targetInstance = cfg.evolutionInstanceName || instanceName;
          if (cfg.connectionStatus === 'connected' && targetInstance) {
            const { webhookUrl } = buildWebhookUrl(store.id, req);
            await verifyOrRecoverWhatsappConnection({
              store,
              instanceName: targetInstance,
              webhookUrl,
              reason: 'webhook',
              permanentSignal: isPermanentLogoutSignal,
            });
          } else if (
            (cfg.connectionStatus === 'qr' || cfg.connectionStatus === 'connecting') &&
            isPermanentLogoutSignal
          ) {
            await unlinkAndDeleteInstance(store.id, targetInstance);
          }
        }
        return res.status(200).json({ received: true });
      }

      if (event === 'RECEIPT' || event === 'READ_RECEIPT') {
        const rootState = String(body.state || '').trim();
        const updates = Array.isArray(body.data) ? body.data : [body.data || body];
        for (const u of updates) {
          if (!u) continue;
          const statusCandidates = [rootState, u?.state, u?.Type, u?.type, u?.status]
            .map((v) =>
              String(v || '')
                .trim()
                .toUpperCase()
                .replace(/[\.\-]/g, '_')
            )
            .filter(Boolean);

          let targetStatus: 'read' | 'delivered' | null = null;
          for (const candidate of statusCandidates) {
            if (
              candidate === 'READ' ||
              candidate === 'READSELF' ||
              candidate === 'READ_SELF' ||
              candidate === 'PLAYED'
            ) {
              targetStatus = 'read';
              break;
            }
            if (
              candidate === 'DELIVERED' ||
              candidate === 'DELIVERY' ||
              candidate === 'DELIVERY_ACK' ||
              candidate === 'SERVER_ACK'
            ) {
              targetStatus = 'delivered';
              break;
            }
          }

          if (!targetStatus) continue;

          const idList: string[] = Array.isArray(u?.MessageIDs)
            ? u.MessageIDs.map(String)
            : Array.isArray(u?.messageIds)
              ? u.messageIds.map(String)
              : [];
          const singleId = u?.ID || u?.Id || u?.id;
          if (singleId) idList.push(String(singleId));

          for (const extId of idList) {
            if (!extId) continue;
            const affected = await updateMessageDeliveryStatusByExternalId(
              prisma,
              extId,
              targetStatus
            );
            for (const m of affected) {
              publishStoreEvent({
                type: 'message:status',
                storeId: store.id,
                conversationId: m.conversationId,
                messageId: m.id,
                externalMessageId: extId,
                deliveryStatus: targetStatus,
              });
            }
          }
        }
        return res.status(200).json({ received: true });
      }

      if (event === 'MESSAGE') {
        const msgData =
          body.data?.message || body.data?.Message || body.data?.Info || body.data?.info
            ? body.data
            : Array.isArray(body.data)
              ? body.data[0]
              : body.data || body;
        if (!msgData) return res.status(200).json({ received: true });

        const info = msgData.Info || msgData.info || {};
        const key = msgData.key || {};

        if (
          info.IsHistorical ||
          info.isHistorical ||
          msgData.isHistory ||
          body.isHistory ||
          body.isHistorical
        ) {
          return res.status(200).json({ received: true, ignored: 'historical' });
        }

        const cfg = await getOrCreateChatbotConfig(prisma, store.id);
        if (instanceName && cfg.evolutionInstanceName && instanceName !== cfg.evolutionInstanceName) {
          return res.status(200).json({ received: true, ignored: 'instance_mismatch' });
        }

        const isFromMe = Boolean(
          key.fromMe ?? info.IsFromMe ?? info.isFromMe ?? msgData.IsFromMe ?? msgData.fromMe
        );

        const identity = extractWebhookCustomerIdentity(msgData, isFromMe);
        if (identity.isGroupOrChannel) {
          return res.status(200).json({ received: true, ignored: 'group_or_status' });
        }
        const { customerPhone, realPhone } = identity;
        if (!customerPhone) {
          return res.status(200).json({ received: true, ignored: 'invalid_phone' });
        }

        const rawMsg = msgData.message || msgData.Message || {};
        const m = unwrapEvolutionMessage(rawMsg);

        const imageMsg = m.imageMessage || m.ImageMessage || null;
        const audioMsg = m.audioMessage || m.AudioMessage || null;
        const videoMsg =
          m.videoMessage || m.VideoMessage || m.ptvMessage || m.PtvMessage || null;
        const stickerMsg = m.stickerMessage || m.StickerMessage || null;
        const documentMsg = m.documentMessage || m.DocumentMessage || null;

        let mediaType: ChatbotMediaType | null = null;
        let mediaMimeType: string | null = null;
        let mediaFileName: string | null = null;
        let mediaCaption = '';
        let canonicalDownloadMessage: Record<string, any> | null = null;
        let activeMediaObj: any = null;

        if (imageMsg) {
          mediaType = 'image';
          mediaMimeType = String(imageMsg.mimetype || imageMsg.Mimetype || 'image/jpeg').trim();
          mediaCaption = String(imageMsg.caption || imageMsg.Caption || '').trim();
          canonicalDownloadMessage = { imageMessage: imageMsg };
          activeMediaObj = imageMsg;
        } else if (audioMsg) {
          mediaType = 'audio';
          mediaMimeType = String(audioMsg.mimetype || audioMsg.Mimetype || 'audio/ogg').trim();
          canonicalDownloadMessage = { audioMessage: audioMsg };
          activeMediaObj = audioMsg;
        } else if (videoMsg) {
          mediaType = 'video';
          mediaMimeType = String(videoMsg.mimetype || videoMsg.Mimetype || 'video/mp4').trim();
          mediaCaption = String(videoMsg.caption || videoMsg.Caption || '').trim();
          canonicalDownloadMessage = { videoMessage: videoMsg };
          activeMediaObj = videoMsg;
        } else if (stickerMsg) {
          mediaType = 'sticker';
          mediaMimeType = String(stickerMsg.mimetype || stickerMsg.Mimetype || 'image/webp').trim();
          canonicalDownloadMessage = { stickerMessage: stickerMsg };
          activeMediaObj = stickerMsg;
        } else if (documentMsg) {
          mediaType = 'document';
          mediaMimeType = String(
            documentMsg.mimetype || documentMsg.Mimetype || 'application/octet-stream'
          ).trim();
          mediaFileName =
            String(
              documentMsg.fileName ||
                documentMsg.FileName ||
                documentMsg.title ||
                documentMsg.Title ||
                ''
            ).trim() || null;
          mediaCaption = String(documentMsg.caption || documentMsg.Caption || '').trim();
          canonicalDownloadMessage = { documentMessage: documentMsg };
          activeMediaObj = documentMsg;
        }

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
          mediaCaption ||
          msgData.text ||
          msgData.body ||
          '';

        if (!String(text || '').trim() && !mediaType) {
          return res.status(200).json({ received: true, ignored: 'empty_payload' });
        }

        const msgTimestampMs = extractWebhookMessageTimestampMs(body, msgData, info);

        const pushName = msgData.pushName || info.PushName || info.pushName || null;
        const rawExtMsgId =
          key.id ||
          info.ID ||
          info.Id ||
          info.id ||
          info.MessageID ||
          info.messageId ||
          msgData.id ||
          msgData.messageId ||
          msgData.ID ||
          body.id ||
          null;
        const extMsgId = rawExtMsgId ? String(rawExtMsgId).trim() || null : null;
        const cleanText = String(text || '').trim();
        const canonicalKey = getCanonicalQueueKey(store.id, customerPhone, realPhone);
        const dedupFingerprint = `${canonicalKey}:${isFromMe ? 'me' : 'in'}:${msgTimestampMs}:${mediaType || 'text'}:${cleanText}`;

        if (await isDuplicateWebhookDeliveryAsync(store.id, extMsgId, dedupFingerprint)) {
          return res.status(200).json({ received: true, ignored: 'duplicate_webhook' });
        }

        const editWrapper = rawMsg.editedMessage || rawMsg.EditedMessage || null;
        const protocolMsg =
          editWrapper?.message?.protocolMessage ||
          editWrapper?.Message?.ProtocolMessage ||
          m.protocolMessage ||
          m.ProtocolMessage ||
          rawMsg.protocolMessage ||
          rawMsg.ProtocolMessage ||
          null;
        const editTargetId = String(
          protocolMsg?.key?.id || protocolMsg?.Key?.ID || protocolMsg?.key?.ID || ''
        ).trim();
        if ((editWrapper || info.Edit || info.edit) && editTargetId) {
          const targetKnown =
            seenWebhookExtIds.has(`${store.id}:${editTargetId}`) ||
            Boolean(await findMessageByExternalId(prisma, editTargetId, store.id));
          if (targetKnown && mediaType) {
            return res.status(200).json({ received: true, ignored: 'duplicate_edited_media' });
          }
        }

        const mediaAssoc =
          activeMediaObj?.contextInfo?.messageAssociation ||
          m?.messageContextInfo?.messageAssociation ||
          rawMsg?.messageContextInfo?.messageAssociation ||
          null;
        if (mediaAssoc && mediaType) {
          const assocType = String(
            mediaAssoc.associationType ?? mediaAssoc.AssociationType ?? ''
          )
            .trim()
            .toUpperCase();
          const assocParentId = String(
            mediaAssoc.parentMessageKey?.id ||
              mediaAssoc.parentMessageKey?.ID ||
              mediaAssoc.ParentMessageKey?.ID ||
              ''
          ).trim();
          const isHdDuplicateAssociation =
            assocType === 'HD_MEDIA' ||
            assocType === 'HD_IMAGE' ||
            assocType === 'HD_VIDEO' ||
            assocType === 'MEDIA_HD';
          if (
            isHdDuplicateAssociation &&
            assocParentId &&
            (seenWebhookExtIds.has(`${store.id}:${assocParentId}`) ||
              Boolean(await findMessageByExternalId(prisma, assocParentId, store.id)))
          ) {
            return res
              .status(200)
              .json({ received: true, ignored: 'duplicate_hd_media_association' });
          }
        }

        const directionTag = isFromMe ? 'me' : 'in';
        const mediaTokens = mediaType
          ? extractWebhookMediaTokens(activeMediaObj)
          : { token: null, fallbackHint: '' };

        const checkPreDownloadMediaTokenDup = async (): Promise<boolean> => {
          if (!mediaType || !mediaTokens.token) return false;
          const tokenKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaTokens.token}:${cleanText}`;
          const windowMs = getMediaDedupWindowMs(mediaType);
          const dup =
            checkAndMarkTimedKey(seenIncomingMediaTokens, tokenKey, windowMs) ||
            (await markIfNotSeenDistributed('chatbot_media_token', tokenKey, windowMs));
          if (dup) {
            console.warn(
              `[Chatbot Media] Webhook multimedia duplicado bloqueado pre-descarga (store=${store.id}, tipo=${mediaType}, msgId=${extMsgId || 'N/A'})`
            );
          }
          return dup;
        };

        const downloadAndStoreWebhookMedia = async (opts?: {
          shouldTranscribeAudio?: boolean;
        }): Promise<{
          duplicate: boolean;
          mediaUrl: string | null;
          mediaBuffer: Buffer | null;
          effectiveMimeType: string | null;
          audioTranscript: string | null;
        }> => {
          if (!mediaType) {
            return {
              duplicate: false,
              mediaUrl: null,
              mediaBuffer: null,
              effectiveMimeType: null,
              audioTranscript: null,
            };
          }
          const resolvedInstance = instanceName || cfg.evolutionInstanceName;
          let buffer: Buffer | null = null;
          let effectiveMime =
            String(rawMsg.mimetype || m.mimetype || '').trim() || mediaMimeType;

          const inlineBase64Candidates = [m.base64, rawMsg.base64, msgData.base64, body.base64];
          for (const candidate of inlineBase64Candidates) {
            const decoded = decodeBase64MediaPayload(candidate, effectiveMime);
            if (decoded && decoded.buffer.length > 0) {
              buffer = decoded.buffer;
              if (decoded.mimeType) effectiveMime = decoded.mimeType;
              break;
            }
          }

          const rawInlineMediaUrl = m.mediaUrl || rawMsg.mediaUrl || msgData.mediaUrl || null;
          const inlineMediaUrl =
            typeof rawInlineMediaUrl === 'string' && /^https?:\/\//i.test(rawInlineMediaUrl.trim())
              ? rawInlineMediaUrl.trim()
              : null;

          if (!buffer && inlineMediaUrl) {
            try {
              const directResp = await fetch(inlineMediaUrl, {
                signal: AbortSignal.timeout(20_000),
              });
              if (directResp.ok) {
                const arrBuf = await directResp.arrayBuffer();
                const directBuf = Buffer.from(arrBuf);
                if (directBuf.length > 0) {
                  buffer = directBuf;
                  const ct = directResp.headers.get('content-type')?.split(';')[0].trim();
                  if (ct && !ct.includes('octet-stream')) effectiveMime = ct;
                }
              }
            } catch (directErr: any) {
              console.warn(
                `[Chatbot Media] No se pudo descargar mediaUrl inline (${redactStorageKeyForLog(inlineMediaUrl)}):`,
                directErr?.message || directErr
              );
            }
          }

          if (!buffer && resolvedInstance && getEvolutionConfig().isConfigured) {
            const targetPayload = canonicalDownloadMessage || m;
            let dl = await downloadEvolutionMedia(resolvedInstance, targetPayload).catch(
              (err: any) => ({
                ok: false as const,
                error: err?.message || 'Error inesperado llamando a downloadEvolutionMedia',
              })
            );
            if (!dl.ok && targetPayload !== m) {
              dl = await downloadEvolutionMedia(resolvedInstance, m).catch((err: any) => ({
                ok: false as const,
                error: err?.message || 'Error inesperado llamando a downloadEvolutionMedia',
              }));
            }
            if (dl.ok && dl.buffer && dl.buffer.length > 0) {
              buffer = dl.buffer;
              if (dl.mimeType) effectiveMime = dl.mimeType;
            } else if (!dl.ok) {
              console.warn(
                `[Chatbot Media] Falló descarga Evolution Go (instancia=${resolvedInstance}, tipo=${mediaType}, msgId=${extMsgId || 'N/A'}): ${dl.error || 'Error desconocido'}`
              );
            }
          }

          if (buffer && buffer.length > 0) {
            const mediaSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
            const contentKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaSha256}:${cleanText}`;
            const mediaWindowMs = getMediaDedupWindowMs(mediaType);
            if (
              checkAndMarkTimedKey(seenIncomingMediaHashes, contentKey, mediaWindowMs) ||
              (await markIfNotSeenDistributed('chatbot_media_hash', contentKey, mediaWindowMs))
            ) {
              console.warn(
                `[Chatbot Media] Archivo duplicado omitido antes de subir/guardar (store=${store.id}, tipo=${mediaType}, sha256=${mediaSha256.slice(0, 12)}, msgId=${extMsgId || 'N/A'})`
              );
              return {
                duplicate: true,
                mediaUrl: null,
                mediaBuffer: null,
                effectiveMimeType: effectiveMime,
                audioTranscript: null,
              };
            }
          } else if (!inlineMediaUrl) {
            const fallbackKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaTokens.fallbackHint}:${cleanText}`;
            if (
              checkAndMarkTimedKey(
                seenFallbackMediaKeys,
                fallbackKey,
                FALLBACK_MEDIA_DEDUP_WINDOW_MS
              ) ||
              (await markIfNotSeenDistributed(
                'chatbot_media_fallback',
                fallbackKey,
                FALLBACK_MEDIA_DEDUP_WINDOW_MS
              ))
            ) {
              console.warn(
                `[Chatbot Media] Fallback multimedia duplicado omitido (store=${store.id}, tipo=${mediaType}, msgId=${extMsgId || 'N/A'})`
              );
              return {
                duplicate: true,
                mediaUrl: null,
                mediaBuffer: null,
                effectiveMimeType: effectiveMime,
                audioTranscript: null,
              };
            }
          }

          const uploadPromise =
            buffer && deps.uploadMediaBuffer
              ? (async () => {
                  const uploadName =
                    mediaFileName ||
                    `${mediaType}${inferChatbotMediaExtension(effectiveMime, mediaType)}`;
                  try {
                    const up = await deps.uploadMediaBuffer!(
                      buffer!,
                      uploadName,
                      effectiveMime || 'application/octet-stream'
                    );
                    return up?.url || null;
                  } catch (uploadErr: any) {
                    console.warn(
                      '[Chatbot Media] Error guardando multimedia recibido:',
                      uploadErr?.message || uploadErr
                    );
                    return null;
                  }
                })()
              : Promise.resolve<string | null>(null);

          const transcribePromise =
            opts?.shouldTranscribeAudio && buffer && mediaType === 'audio'
              ? (async () => {
                  const agentBundle = await getAgentConfigForStore(
                    prisma,
                    store.id,
                    store.businessName || 'Tu Tienda',
                    store.username
                  ).catch(() => null);
                  const snapshot = getEffectivePublishedAgentSnapshot(
                    agentBundle,
                    store.businessName || 'Tu Tienda',
                    'publicado',
                    store.username
                  );
                  const mediaCfg = snapshot.messages?.mediaInstructions;
                  return transcribeChatbotAudio(buffer!, effectiveMime, {
                    instruction: mediaCfg?.audioInstruction,
                    silenceToken: mediaCfg?.audioSilenceToken,
                  });
                })().catch(() => null)
              : Promise.resolve<string | null>(null);

          const [storedMediaUrl, audioTranscript] = await Promise.all([
            uploadPromise,
            transcribePromise,
          ]);

          if (!storedMediaUrl && inlineMediaUrl) {
            console.warn(
              `[Chatbot Media] Omitiendo persistencia de URL no cifrada en BD (${redactStorageKeyForLog(inlineMediaUrl)})`
            );
          }

          return {
            duplicate: false,
            mediaUrl: storedMediaUrl,
            mediaBuffer: buffer,
            effectiveMimeType: effectiveMime,
            audioTranscript,
          };
        };

        if (isFromMe) {
          const activeInstance = instanceName || cfg.evolutionInstanceName;
          const isBotApiMessage = Boolean(
            (extMsgId && (await isBotSentMessageIdAsync(extMsgId, activeInstance))) ||
              consumeOutgoingEcho({
                instanceName: activeInstance,
                recipients: [customerPhone, realPhone, normalizeWhatsappNumber(customerPhone)],
                externalMessageId: extMsgId,
                text: cleanText,
                mediaType,
              })
          );
          if (isBotApiMessage) {
            return res.status(200).json({ received: true, ignored: 'from_me_echo' });
          }

          if (extMsgId) {
            const existingByExt = await findMessageByExternalId(prisma, extMsgId, store.id);
            if (existingByExt) {
              return res.status(200).json({ received: true, ignored: 'from_me_echo' });
            }
          }

          if (await checkPreDownloadMediaTokenDup()) {
            return res.status(200).json({ received: true, ignored: 'duplicate_media_token' });
          }

          enqueueCustomerMessage(canonicalKey, async () => {
            if (extMsgId) {
              if (await isBotSentMessageIdAsync(extMsgId, activeInstance)) return;
              const existingRecheck = await findMessageByExternalId(prisma, extMsgId, store.id);
              if (existingRecheck) return;
            }

            const convRes = await getOrCreateConversation(
              prisma,
              store.id,
              customerPhone,
              null,
              realPhone
            );
            const conv = convRes.conversation;

            if (cleanText && !mediaType) {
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

            cancelPendingDebounce(store.id, customerPhone, realPhone);

            const { duplicate, mediaUrl, effectiveMimeType } =
              await downloadAndStoreWebhookMedia();
            if (duplicate) return;

            const ownerMsgText =
              mediaType && !mediaUrl && !cleanText
                ? getFallbackMediaText(mediaType, true, mediaFileName)
                : cleanText;

            const savedStoreMsg = await appendChatMessage(prisma, {
              conversationId: conv.id,
              sender: 'store',
              text: ownerMsgText,
              mediaUrl,
              mediaType,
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
              realPhone
            );

            let nextCellMode: 'IA' | 'PERSONAL' = conv.mode;
            let nextCompleted = conv.completed;
            let nextUnreadCount = conv.unreadCount || 0;
            let nextPauseReason = conv.pauseReason;
            let nextCellAutoResumeAt: Date | null = conv.autoResumeAt
              ? new Date(conv.autoResumeAt)
              : null;
            let stateChanged = false;

            const parsedSavedStoreDate = new Date(savedStoreMsg.createdAt);
            const savedStoreMsgAnchor = Number.isFinite(parsedSavedStoreDate.getTime())
              ? parsedSavedStoreDate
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
                  savedStoreMsgAnchor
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
                  savedStoreMsgAnchor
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
                    ? computeAutoResumeAt(activeResumeMode, savedStoreMsgAnchor)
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

            const nextCellAutoResumeIso = nextCellAutoResumeAt
              ? nextCellAutoResumeAt.toISOString()
              : null;
            publishStoreEvent({
              type: 'message:created',
              storeId: store.id,
              conversationId: conv.id,
              message: savedStoreMsg,
              conversationPatch: {
                customerPhone: conv.customerPhone,
                realPhone: conv.realPhone,
                customerName: conv.customerName,
                mode: nextCellMode,
                completed: nextCompleted,
                unreadCount: nextUnreadCount,
                autoResumeAt: nextCellAutoResumeIso,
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

          return res.status(200).json({ received: true, synced: 'store_whatsapp' });
        }

        if (await checkPreDownloadMediaTokenDup()) {
          return res.status(200).json({ received: true, ignored: 'duplicate_media_token' });
        }

        const baseUrl = getPublicBaseUrl(req);

        enqueueCustomerMessage(canonicalKey, async () => {
          const isStaleMessage = Boolean(
            msgTimestampMs && Date.now() - msgTimestampMs > TEN_MINUTES_MS
          );
          const shouldTranscribeAudio = Boolean(
            mediaType === 'audio' && !isStaleMessage && !cleanText
          );
          const { duplicate, mediaUrl, mediaBuffer, effectiveMimeType, audioTranscript } =
            await downloadAndStoreWebhookMedia({
              shouldTranscribeAudio,
            });
          if (duplicate) return;

          const resolvedText = audioTranscript || cleanText;

          await processIncomingCustomerMessage({
            storeId: store.id,
            customerPhone,
            realPhone,
            customerName: pushName ? String(pushName) : null,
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

        return res.status(200).json({ received: true });
      }

      return res.status(200).json({ received: true });
    } catch (err: any) {
      console.error('[Chatbot Webhook Error]', err);
      return res.status(200).json({ received: true, error: err?.message });
    }
  };
}
