import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { PrismaClient } from '@prisma/client';
import {
  OutgoingWhatsappMediaType,
  getEvolutionConfig,
  isLidJid,
  normalizeEvolutionInstanceName,
  normalizeWhatsappNumber,
  normalizeWhatsappTarget,
  createOrFetchEvolutionInstance,
  connectEvolutionInstance,
  fetchEvolutionQrCode,
  getEvolutionConnectionState,
  findEvolutionGoInstance,
  listAllEvolutionGoInstances,
  ensureEvolutionAdvancedSettings,
  hasAllRequiredEvolutionEvents,
  setEvolutionWebhook,
  deleteEvolutionInstance,
  downloadEvolutionMedia,
  sendHumanLikeReply,
  sendQueuedEvolutionAlert,
  sendQueuedEvolutionMedia,
  extractQrFromPayload,
  consumeOutgoingEcho,
} from './evolutionClient';
import {
  ChatbotCustomerContext,
  buildStoreContextFromFullStore,
  evaluateOfflineSchedule,
  generateOrderCode,
} from './storeContext';
import {
  OrderLookupResult,
  createEmptyCartState,
  detectStorefrontOnlineOrder,
  runChatbotAiTurn,
} from './aiEngine';
import { sanitizeAgentConfigBundle } from './agentConfigTypes';
import { getAiProvider } from './aiProvider';
import {
  analyzeChatbotVisualMedia,
  transcribeChatbotAudio,
} from './geminiMedia';
import {
  ChatbotConfigRecord,
  ChatbotConversationRecord,
  ChatbotLeadTemperatureType,
  ChatbotMediaType,
  ChatbotPauseReasonType,
  appendChatMessage,
  autoResumeExpiredConversations,
  computeAutoResumeAt,
  createStoreTag,
  createStoreTemplate,
  deleteStoreTag,
  deleteStoreTemplate,
  findMessageByExternalId,
  formatChatbotMessagePreview,
  getAgentConfigForStore,
  getCachedAgentConfigFast,
  getConversationById,
  getConversationMetaById,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isPhoneExcludedFromBot,
  listConversationsForStore,
  listTagsForStore,
  listTemplatesForStore,
  normalizeExcludedPhonesList,
  preserveCartCrmMeta,
  purgeExpiredChatbotData,
  purgeInMemoryChatbotStore,
  reactivatePausedConversations,
  removeMatchingExcludedPhones,
  saveAgentConfigForStore,
  setConversationTags,
  syncExcludedConversationsToPersonal,
  updateChatbotConfig,
  updateConversationFields,
  updateMessageById,
  updateMessageDeliveryStatusByExternalId,
  updateSellerConfig,
  updateStoreTag,
} from './chatbotStoreRepo';
import {
  disconnectStoreSubscribers,
  hasActiveStoreSubscribers,
  publishStoreEvent,
  subscribeStoreEvents,
} from './chatbotRealtime';
import {
  MAX_AV_MEDIA_BYTES,
  StorageValidationError,
  redactStorageKeyForLog,
} from '../privateMediaCrypto';

export interface ChatbotRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getVerifiedAdminUser: (req: express.Request, res: express.Response) => Promise<any>;
  isStoreOwnerOrAdmin: (auth: any, ownerUserId?: string | null) => boolean;
  fetchFullStoreBySlug: (slugOrId: string) => Promise<any>;
  fetchFullStoreByOwner: (userId: string, cleanEmail: string, extraUserId?: string) => Promise<any>;
  uploadMediaBuffer?: (
    buffer: Buffer,
    originalName: string,
    mimeType: string
  ) => Promise<{ url: string }>;
  deleteMediaUrl?: (urlOrKey: string) => Promise<boolean>;
  promoteMediaToReceipt?: (urlOrKey: string, ownerUserId?: string | null) => Promise<string | null>;
  cleanupExpiredMediaStorage?: (cutoffDate: Date) => Promise<number>;
}

const chatbotMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AV_MEDIA_BYTES },
});

function inferChatbotMediaExtension(mimeType?: string | null, mediaType?: ChatbotMediaType | null): string {
  const m = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return '.jpg';
  if (m === 'image/png') return '.png';
  if (m === 'image/webp') return '.webp';
  if (m === 'image/gif') return '.gif';
  if (m === 'audio/ogg') return '.ogg';
  if (m === 'audio/webm') return '.webm';
  if (m === 'audio/mpeg' || m === 'audio/mp3') return '.mp3';
  if (m === 'audio/mp4' || m === 'audio/m4a' || m === 'audio/x-m4a') return '.m4a';
  if (m === 'audio/wav' || m === 'audio/x-wav') return '.wav';
  if (m === 'video/mp4') return '.mp4';
  if (m === 'video/webm') return '.webm';
  if (m === 'application/pdf') return '.pdf';
  if (mediaType === 'audio') return '.ogg';
  if (mediaType === 'video') return '.mp4';
  if (mediaType === 'sticker') return '.webp';
  if (mediaType === 'image') return '.jpg';
  return '';
}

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

function decodeBase64MediaPayload(
  rawValue: unknown,
  fallbackMime?: string | null
): { buffer: Buffer; mimeType?: string } | null {
  if (typeof rawValue !== 'string') return null;
  let clean = rawValue.trim();
  if (!clean) return null;

  let mimeType = fallbackMime || undefined;
  const dataUrlMatch = clean.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/is);
  if (dataUrlMatch) {
    mimeType = mimeType || dataUrlMatch[1].trim().toLowerCase();
    clean = dataUrlMatch[2].trim();
  }
  clean = clean.replace(/\s+/g, '');
  if (!clean) return null;

  try {
    const buffer = Buffer.from(clean, 'base64');
    if (buffer.length === 0) return null;
    return { buffer, mimeType };
  } catch {
    return null;
  }
}

function normalizeBinaryMediaToken(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    try {
      const buf = Buffer.from(clean, 'base64');
      if (buf.length >= 8 && buf.toString('base64').replace(/=+$/, '') === clean.replace(/=+$/, '')) {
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
    const bytes = raw.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
    return bytes.length > 0 ? Buffer.from(bytes).toString('hex') : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.type === 'Buffer' && Array.isArray(obj.data)) {
      const bytes = obj.data.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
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

function getFallbackMediaText(mediaType: ChatbotMediaType, isFromMe: boolean, fileName?: string | null): string {
  if (isFromMe) {
    if (mediaType === 'audio') return '[Audio enviado]';
    if (mediaType === 'image') return '[Imagen enviada]';
    if (mediaType === 'video') return '[Video enviado]';
    if (mediaType === 'sticker') return '[Sticker enviado]';
    return `[Archivo enviado${fileName ? `: ${fileName}` : ''}]`;
  }
  if (mediaType === 'audio') return '[Nota de voz recibida]';
  if (mediaType === 'image') return '[Imagen recibida]';
  if (mediaType === 'video') return '[Video recibido]';
  if (mediaType === 'sticker') return '[Sticker recibido]';
  return `[Archivo recibido${fileName ? `: ${fileName}` : ''}]`;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MAX_MESSAGES_PER_MINUTE = 20;

const STATUS_WA_TEMPLATES: Record<string, (storeName: string) => string> = {
  Confirmado: (t) => `${t} confirmó tu pedido. Te avisaremos por aquí cuando salga.`,
  Cobrado: (t) => `${t} registró el cobro de tu pedido. ¡Gracias!`,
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

function buildOrderTrackingUrl(orderId: string, baseUrl?: string): string {
  const explicitOrdersUrl = (
    process.env.PUBLIC_ORDERS_URL ||
    process.env.ORDERS_APP_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (explicitOrdersUrl) {
    return `${explicitOrdersUrl}/?id=${encodeURIComponent(orderId)}`;
  }

  const appRoot = (baseUrl || getPublicBaseUrl()).replace(/\/+$/, '');
  try {
    const u = new URL(/^https?:\/\//i.test(appRoot) ? appRoot : `https://${appRoot}`);
    const host = u.hostname.toLowerCase();
    const isLocalOrPreview =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.run.app');
    if (isLocalOrPreview) {
      return `${u.origin}/?id=${encodeURIComponent(orderId)}`;
    }
    const ordersHost = host.startsWith('orders.')
      ? host
      : host.startsWith('www.') || host.startsWith('app.')
        ? `orders.${host.replace(/^(?:www|app)\./, '')}`
        : `orders.${host}`;
    const portSuffix = u.port ? `:${u.port}` : '';
    return `${u.protocol}//${ordersHost}${portSuffix}/?id=${encodeURIComponent(orderId)}`;
  } catch {
    return `${appRoot}/?id=${encodeURIComponent(orderId)}`;
  }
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
    await sendQueuedEvolutionAlert(alertInstance, targetPhone, text).catch(() => {});
  }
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
  // Ignore Go zero-times (e.g. 0001-01-01) or corrupt far-future timestamps
  if (ms < MIN_VALID_TIMESTAMP_MS || ms > Date.now() + TWENTY_FOUR_HOURS_MS) {
    return null;
  }
  return Math.round(ms);
}

export function extractWebhookMessageTimestampMs(
  body: any,
  msgData: any,
  info: any
): number {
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

  // When isFromMe=true, Sender/SenderAlt/SenderPN belong to the store owner, NOT the customer.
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

  // Short in-memory caches so status, reply, and webhooks never repeat heavy SQL joins
  type LiteStore = {
    id: string;
    userId: string;
    username: string;
    businessName: string;
    whatsappNumber: string | null;
    personalPhone: string | null;
  };
  const liteStoreCache = new Map<string, { data: LiteStore; expiresAt: number }>();
  const LITE_CACHE_TTL_MS = 30_000;
  const fullStoreCache = new Map<string, { data: any; expiresAt: number }>();
  const FULL_STORE_CHATBOT_TTL_MS = 15_000;
  const lastLiveStatusCheckByStore = new Map<string, number>();
  const LIVE_STATUS_CHECK_INTERVAL_MS = 60_000;
  const INCOMING_DEBOUNCE_MS = (() => {
    const raw = process.env.CHATBOT_INCOMING_DEBOUNCE_MS;
    if (raw === undefined || raw === null || String(raw).trim() === '') return 3800;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 3800;
  })();
  const hasExplicitDebounceEnv =
    process.env.CHATBOT_INCOMING_DEBOUNCE_MS !== undefined &&
    String(process.env.CHATBOT_INCOMING_DEBOUNCE_MS).trim() !== '';

  function resolveStoreDebounceMs(storeId: string): number {
    if (hasExplicitDebounceEnv && INCOMING_DEBOUNCE_MS <= 0) return 0;
    const agentBundle = getCachedAgentConfigFast(storeId);
    if (agentBundle) {
      const snap = getEffectivePublishedAgentSnapshot(agentBundle);
      if (!snap.messages.antiSpamEnabled) return 0;
      const delaySec = Number(snap.messages.groupingDelaySeconds);
      if (Number.isFinite(delaySec) && delaySec >= 0) {
        return Math.min(30_000, Math.round(delaySec * 1000));
      }
    }
    return INCOMING_DEBOUNCE_MS;
  }

  function invalidateStoreCache(keyOrId?: string): void {
    if (!keyOrId) {
      fullStoreCache.clear();
      liteStoreCache.clear();
      return;
    }
    fullStoreCache.delete(keyOrId);
    const low = String(keyOrId).toLowerCase().trim();
    for (const [k, v] of liteStoreCache.entries()) {
      if (k === low || v.data?.id === keyOrId) {
        liteStoreCache.delete(k);
      }
    }
    for (const [k, v] of fullStoreCache.entries()) {
      if (k === keyOrId || String(v.data?.username || '').toLowerCase() === low) {
        fullStoreCache.delete(k);
      }
    }
  }
  const incomingQueueByKey = new Map<string, Promise<void>>();
  const seenWebhookExtIds = new Map<string, number>();
  const seenWebhookFingerprints = new Map<string, number>();
  const seenIncomingMediaTokens = new Map<string, number>();
  const seenIncomingMediaHashes = new Map<string, number>();
  const seenFallbackMediaKeys = new Map<string, number>();

  const MEDIA_DEDUP_WINDOW_MS = 45_000;
  const STICKER_DEDUP_WINDOW_MS = 10_000;
  const FALLBACK_MEDIA_DEDUP_WINDOW_MS = 20_000;
  const RETENTION_TRIGGER_COOLDOWN_MS = 15 * 60 * 1000;
  let retentionCleanupInFlight: Promise<void> | null = null;
  let lastRetentionCleanupAt = 0;

  async function runChatbotRetentionCleanup(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - lastRetentionCleanupAt < RETENTION_TRIGGER_COOLDOWN_MS) {
      return;
    }
    if (retentionCleanupInFlight) {
      return retentionCleanupInFlight;
    }
    retentionCleanupInFlight = (async () => {
      try {
        const res = await purgeExpiredChatbotData(prisma, {
          deleteMediaUrl: deps.deleteMediaUrl,
          promoteMediaToReceipt: deps.promoteMediaToReceipt,
          cleanupExpiredMediaStorage: deps.cleanupExpiredMediaStorage,
        });
        lastRetentionCleanupAt = Date.now();
        if (
          res.deletedMessages > 0 ||
          res.deletedMediaFiles > 0 ||
          res.sanitizedConversations > 0
        ) {
          console.log(
            `[Chatbot Retention] Limpieza 7d: ${res.deletedMessages} mensajes, ${res.deletedMediaFiles} archivos R2/local, ${res.sanitizedConversations} conversaciones depuradas.`
          );
        }
      } catch (err) {
        console.warn(
          '[Chatbot Retention] Error ejecutando limpieza automática:',
          (err as any)?.message || err
        );
      } finally {
        retentionCleanupInFlight = null;
      }
    })();
    return retentionCleanupInFlight;
  }

  function pruneExpiredCache(cache: Map<string, number>, now: number, maxSize = 1500): void {
    if (cache.size <= maxSize) return;
    for (const [k, exp] of cache.entries()) {
      if (exp <= now) cache.delete(k);
    }
  }

  function getMediaDedupWindowMs(type: ChatbotMediaType): number {
    return type === 'sticker' ? STICKER_DEDUP_WINDOW_MS : MEDIA_DEDUP_WINDOW_MS;
  }

  function checkAndMarkTimedKey(
    cache: Map<string, number>,
    key: string,
    ttlMs: number
  ): boolean {
    const now = Date.now();
    pruneExpiredCache(cache, now);
    const exp = cache.get(key);
    if (exp && exp > now) {
      return true;
    }
    cache.set(key, now + ttlMs);
    return false;
  }

  function getCanonicalQueueKey(
    storeId: string,
    customerPhone: string,
    realPhone?: string | null
  ): string {
    const cleanReal = realPhone ? normalizeWhatsappNumber(realPhone) : '';
    const normTarget = normalizeWhatsappTarget(customerPhone) || customerPhone;
    return `${storeId}:${cleanReal || normTarget}`;
  }

  function isDuplicateWebhookDelivery(
    storeId: string,
    extMsgId: string | null,
    fingerprint: string
  ): boolean {
    const now = Date.now();
    pruneExpiredCache(seenWebhookExtIds, now);
    pruneExpiredCache(seenWebhookFingerprints, now);

    if (extMsgId) {
      const extKey = `${storeId}:${extMsgId}`;
      const existingExp = seenWebhookExtIds.get(extKey);
      if (existingExp && existingExp > now) {
        return true;
      }
      seenWebhookExtIds.set(extKey, now + TEN_MINUTES_MS);
      return false;
    }

    const fpExp = seenWebhookFingerprints.get(fingerprint);
    if (fpExp && fpExp > now) {
      return true;
    }
    seenWebhookFingerprints.set(fingerprint, now + 20_000);
    return false;
  }

  interface DebouncedIncomingItem {
    savedMessageId: string;
    text: string;
    isUnsupportedMedia: boolean;
    unreadableMediaType?: ChatbotMediaType | null;
    externalMessageId: string | null;
  }
  interface PendingDebounceBucket {
    storeId: string;
    customerPhone: string;
    realPhone?: string | null;
    baseUrl?: string;
    hasNewConversation: boolean;
    hasReopenedFromCompleted: boolean;
    items: DebouncedIncomingItem[];
    timer: ReturnType<typeof setTimeout> | null;
  }
  const pendingDebounceByKey = new Map<string, PendingDebounceBucket>();

  function cancelPendingDebounce(
    storeId: string,
    ...identifiers: Array<string | null | undefined>
  ): void {
    const idTokens = new Set<string>();
    for (const raw of identifiers) {
      const val = String(raw || '').trim();
      if (!val) continue;
      idTokens.add(val.toLowerCase());
      const norm = normalizeWhatsappTarget(val);
      if (norm) idTokens.add(norm.toLowerCase());
      const digits = normalizeWhatsappNumber(val);
      if (digits) idTokens.add(digits);
    }
    if (idTokens.size === 0) return;

    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId !== storeId) continue;
      const bucketTokens = [
        bucket.customerPhone,
        normalizeWhatsappTarget(bucket.customerPhone),
        normalizeWhatsappNumber(bucket.customerPhone),
        bucket.realPhone || '',
        bucket.realPhone ? normalizeWhatsappNumber(bucket.realPhone) : '',
      ]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);

      if (bucketTokens.some((bt) => idTokens.has(bt))) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
      }
    }
  }

  function cancelPendingDebounceForExcludedPhones(
    storeId: string,
    excludedPhones: string[]
  ): void {
    if (!excludedPhones || excludedPhones.length === 0) return;
    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId !== storeId) continue;
      if (isPhoneExcludedFromBot(excludedPhones, bucket.customerPhone, bucket.realPhone)) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
      }
    }
  }

  function cacheLiteStore(s: LiteStore) {
    const exp = Date.now() + LITE_CACHE_TTL_MS;
    liteStoreCache.set(`id:${s.id}`, { data: s, expiresAt: exp });
    if (s.username) liteStoreCache.set(`slug:${s.username.toLowerCase()}`, { data: s, expiresAt: exp });
    liteStoreCache.set(`owner:${s.userId}`, { data: s, expiresAt: exp });
  }

  async function getStoreLiteBySlugOrId(slugOrId: string): Promise<LiteStore | null> {
    const key = slugOrId.trim();
    if (!key) return null;
    const hitById = liteStoreCache.get(`id:${key}`);
    if (hitById && hitById.expiresAt > Date.now()) return hitById.data;
    const hitBySlug = liteStoreCache.get(`slug:${key.toLowerCase()}`);
    if (hitBySlug && hitBySlug.expiresAt > Date.now()) return hitBySlug.data;

    if (process.env.DATABASE_URL) {
      const row = await prisma.store.findFirst({
        where: {
          OR: [
            { username: key },
            { id: key },
            { businessName: { equals: key, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          userId: true,
          username: true,
          businessName: true,
          whatsappNumber: true,
          personalPhone: true,
        },
      });
      if (row) {
        cacheLiteStore(row);
        return row;
      }
      return null;
    }

    const full = await fetchFullStoreBySlug(key);
    if (!full) return null;
    const lite: LiteStore = {
      id: full.id,
      userId: full.userId,
      username: full.username || '',
      businessName: full.businessName || '',
      whatsappNumber: full.whatsappNumber || null,
      personalPhone: full.personalPhone || null,
    };
    cacheLiteStore(lite);
    return lite;
  }

  async function getStoreLiteByOwner(
    userId: string,
    cleanEmail: string,
    extraUserId?: string
  ): Promise<LiteStore | null> {
    const hit = liteStoreCache.get(`owner:${userId}`);
    if (hit && hit.expiresAt > Date.now()) return hit.data;

    if (process.env.DATABASE_URL) {
      const ors: any[] = [{ userId }];
      if (cleanEmail) ors.push({ email: { equals: cleanEmail, mode: 'insensitive' } });
      if (extraUserId) ors.push({ userId: extraUserId });
      const row = await prisma.store.findFirst({
        where: { OR: ors },
        select: {
          id: true,
          userId: true,
          username: true,
          businessName: true,
          whatsappNumber: true,
          personalPhone: true,
        },
      });
      if (row) {
        cacheLiteStore(row);
        return row;
      }
      return null;
    }

    const full = await fetchFullStoreByOwner(userId, cleanEmail, extraUserId);
    if (!full) return null;
    const lite: LiteStore = {
      id: full.id,
      userId: full.userId,
      username: full.username || '',
      businessName: full.businessName || '',
      whatsappNumber: full.whatsappNumber || null,
      personalPhone: full.personalPhone || null,
    };
    cacheLiteStore(lite);
    return lite;
  }

  async function getCachedFullStoreForChatbot(storeId: string): Promise<any> {
    const hit = fullStoreCache.get(storeId);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
    const full = await fetchFullStoreBySlug(storeId);
    if (full) {
      fullStoreCache.set(storeId, { data: full, expiresAt: Date.now() + FULL_STORE_CHATBOT_TTL_MS });
    }
    return full;
  }

  function enqueueCustomerMessage(key: string, fn: () => Promise<void>): void {
    const prev = incomingQueueByKey.get(key) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(fn)
      .finally(() => {
        if (incomingQueueByKey.get(key) === next) {
          incomingQueueByKey.delete(key);
        }
      });
    incomingQueueByKey.set(key, next);
  }

  const QR_STALE_RENEW_MS = 45_000;
  const QR_RENEW_COOLDOWN_MS = 12_000;
  const lastQrResetAttemptAtByStore = new Map<string, number>();
  const qrRenewInFlightByStore = new Map<
    string,
    Promise<{
      config: ChatbotConfigRecord;
      qrBase64: string | null;
      qrCode: string | null;
      connected?: boolean;
    }>
  >();

  function isSameQrPayload(
    existingQr: string | null | undefined,
    nextBase64?: string | null,
    nextCode?: string | null
  ): boolean {
    const current = String(existingQr || '').trim();
    if (!current) return false;
    const candB64 = String(nextBase64 || '').trim();
    const candCode = String(nextCode || '').trim();
    return Boolean((candB64 && candB64 === current) || (candCode && candCode === current));
  }

  async function renewStoreQrSession(params: {
    storeId: string;
    storeUsername?: string | null;
    cfg: ChatbotConfigRecord;
    webhookUrl: string;
    forceRecreate?: boolean;
  }): Promise<{
    config: ChatbotConfigRecord;
    qrBase64: string | null;
    qrCode: string | null;
    connected?: boolean;
  }> {
    const { storeId, storeUsername, cfg, webhookUrl, forceRecreate = false } = params;
    const existingPromise = qrRenewInFlightByStore.get(storeId);
    if (existingPromise) {
      return existingPromise;
    }

    const task = (async () => {
      lastQrResetAttemptAtByStore.set(storeId, Date.now());
      const instanceName =
        cfg.evolutionInstanceName || normalizeEvolutionInstanceName(storeUsername || storeId);
      const previousQr = cfg.lastQrCode;

      const markConnected = async (phone?: string | null) => {
        const connectedCfg = await updateChatbotConfig(prisma, storeId, {
          evolutionInstanceName: instanceName,
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: phone || cfg.connectedPhone || null,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId, config: connectedCfg });
        return {
          config: connectedCfg,
          qrBase64: null,
          qrCode: null,
          connected: true,
        };
      };

      let evoQrBase64: string | null = null;
      let evoQrCode: string | null = null;

      if (!forceRecreate && cfg.evolutionInstanceName) {
        const liveState = await getEvolutionConnectionState(instanceName);
        if (liveState.ok && liveState.state === 'open') {
          return markConnected(liveState.phone);
        }
        if (!liveState.notFound) {
          const connRes = await connectEvolutionInstance(instanceName, webhookUrl);
          if (connRes.ok && connRes.state === 'open') {
            return markConnected(connRes.phone);
          }
          if (
            connRes.ok &&
            (connRes.qrBase64 || connRes.qrCode) &&
            !isSameQrPayload(previousQr, connRes.qrBase64, connRes.qrCode)
          ) {
            evoQrBase64 = connRes.qrBase64 || null;
            evoQrCode = connRes.qrCode || null;
          }
        }
      }

      // If reconnecting the existing instance didn't produce a fresh QR, cleanly recreate the unlinked instance
      if (!evoQrBase64 && !evoQrCode) {
        const recreated = await createOrFetchEvolutionInstance(instanceName, webhookUrl);
        if (!recreated.ok) {
          const resetCfg = await clearDisconnectedInstanceConfig(storeId);
          return { config: resetCfg, qrBase64: null, qrCode: null };
        }
        if (recreated.state === 'open') {
          return markConnected(recreated.phone);
        }
        evoQrBase64 = recreated.qrBase64 || null;
        evoQrCode = recreated.qrCode || null;
      }

      // Ensure another request or webhook did not already transition this store to connected
      const latestCfg = await getOrCreateChatbotConfig(prisma, storeId);
      if (latestCfg.connectionStatus === 'connected') {
        return {
          config: latestCfg,
          qrBase64: null,
          qrCode: null,
          connected: true,
        };
      }

      const nextPayload = evoQrBase64 || evoQrCode || null;
      const nextCfg = await updateChatbotConfig(prisma, storeId, {
        evolutionInstanceName: instanceName,
        connectionStatus: 'qr',
        connectedPhone: null,
        lastQrCode: nextPayload,
        lastQrAt: nextPayload ? new Date() : null,
      });
      publishStoreEvent({ type: 'config:updated', storeId, config: nextCfg });

      return {
        config: nextCfg,
        qrBase64: evoQrBase64,
        qrCode: evoQrCode,
      };
    })().finally(() => {
      if (qrRenewInFlightByStore.get(storeId) === task) {
        qrRenewInFlightByStore.delete(storeId);
      }
    });

    qrRenewInFlightByStore.set(storeId, task);
    return task;
  }

  async function clearDisconnectedInstanceConfig(storeId: string): Promise<ChatbotConfigRecord> {
    const nextCfg = await updateChatbotConfig(prisma, storeId, {
      evolutionInstanceName: null,
      connectionStatus: 'disconnected',
      connectedPhone: null,
      lastQrCode: null,
      lastQrAt: null,
    });
    publishStoreEvent({ type: 'config:updated', storeId, config: nextCfg });
    return nextCfg;
  }

  async function unlinkAndDeleteInstance(
    storeId: string,
    instanceName?: string | null
  ): Promise<ChatbotConfigRecord> {
    if (instanceName && getEvolutionConfig().isConfigured) {
      try {
        const deleted = await deleteEvolutionInstance(instanceName);
        if (!deleted) {
          console.error(
            `[Chatbot] No se pudo eliminar la instancia "${instanceName}" de Evolution GO al desvincular la tienda ${storeId}.`
          );
        }
      } catch (err) {
        console.error(
          `[Chatbot] Error inesperado al eliminar la instancia "${instanceName}" de Evolution GO para la tienda ${storeId}:`,
          err
        );
      }
    }
    return clearDisconnectedInstanceConfig(storeId);
  }

  async function resolveAuthorizedStoreLite(
    req: express.Request,
    res: express.Response
  ): Promise<{ auth: any; store: LiteStore } | null> {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      return null;
    }

    const slugOrId = String(
      req.query.storeSlug || req.body?.storeSlug || req.query.storeId || req.body?.storeId || ''
    ).trim();

    let store = slugOrId ? await getStoreLiteBySlugOrId(slugOrId) : null;
    if (!store) {
      const cleanEmail = String(auth.user.email || '').toLowerCase().trim();
      store = await getStoreLiteByOwner(auth.user.id, cleanEmail, auth.dbUser?.id);
    }

    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }

    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      res.status(403).json({ success: false, error: 'Acceso denegado' });
      return null;
    }

    return { auth, store };
  }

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

    // Save incoming message to inbox first (deduplicates via @@unique([conversationId, externalMessageId]) -> P2002)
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
    const isDirectToOwnerMedia =
      !isStaleIncoming && (mediaType === 'audio' || mediaType === 'image' || mediaType === 'video');

    // If conversation was COMPLETADO, any new incoming client message reopens it
    // (in PERSONAL mode when excluded or sending audio/photo/video directly to the owner, otherwise in IA mode).
    let reopenedFromCompleted = false;
    const convPatch: Record<string, any> = {};
    if (conv.completed) {
      const reopenedMode: 'IA' | 'PERSONAL' =
        isExcluded || isDirectToOwnerMedia ? 'PERSONAL' : 'IA';
      reopenedFromCompleted = true;
      conv.completed = false;
      conv.mode = reopenedMode;
      conv.autoResumeAt = null;
      conv.cartData = preserveCartCrmMeta(conv.cartData, createEmptyCartState());
      conv.cartUpdatedAt = null;
      convPatch.completed = false;
      convPatch.mode = reopenedMode;
      convPatch.autoResumeAt = null;
      convPatch.cartData = conv.cartData;
      convPatch.cartUpdatedAt = null;
    } else if ((isExcluded || isDirectToOwnerMedia) && conv.mode !== 'PERSONAL') {
      conv.mode = 'PERSONAL';
      conv.autoResumeAt = null;
      convPatch.mode = 'PERSONAL';
      convPatch.autoResumeAt = null;
    } else if (
      !isExcluded &&
      conv.mode === 'PERSONAL' &&
      conv.autoResumeAt &&
      new Date(conv.autoResumeAt).getTime() <= Date.now()
    ) {
      conv.mode = 'IA';
      conv.autoResumeAt = null;
      convPatch.mode = 'IA';
      convPatch.autoResumeAt = null;
    }

    if (customerName && (!conv.customerName || conv.customerName === 'Cliente de prueba')) {
      conv.customerName = customerName;
      convPatch.customerName = customerName;
    }

    if (Object.keys(convPatch).length > 0) {
      await updateConversationFields(prisma, conv.id, convPatch);
    }

    // Emit incoming message IMMEDIATELY to dashboard UI before waiting for debounce, AI, or WhatsApp send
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
        completed: conv.completed,
        unreadCount: (conv.unreadCount || 0) + 1,
        leadTemperature: conv.leadTemperature,
        adSource: conv.adSource,
        adTitle: conv.adTitle,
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

    // Protection 1: Stale message (>10 minutes old, e.g., reconnect/outage backlog) -> save in inbox, do NOT auto-reply
    if (isStaleIncoming) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    // Protection 1b: Store-excluded phone numbers -> default to PERSONAL, save message in inbox, never auto-reply
    if (isExcluded) {
      cancelPendingDebounce(storeId, conv.customerPhone, conv.realPhone, customerPhone, realPhone);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    // Protection 1c: Incoming audios, photos, and videos are direct for the store owner -> auto-switch to PERSONAL with 0 bot reply
    if (isDirectToOwnerMedia) {
      cancelPendingDebounce(storeId, conv.customerPhone, conv.realPhone, customerPhone, realPhone);
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    // Auto-reply when seller is globally active, WhatsApp channel is enabled, mode is IA, and (connected OR simulator)
    const canAutoReply =
      cfg.sellerActive &&
      cfg.channels.whatsapp &&
      conv.mode === 'IA' &&
      (isSimulated || cfg.connectionStatus === 'connected');

    if (!canAutoReply) {
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return { shouldReply: false, conversation: updated };
    }

    // Protection 2: Rate limit (>20 messages per minute -> pause auto-replies temporarily)
    const now = new Date();
    if (conv.rateLimitBlockedUntil && new Date(conv.rateLimitBlockedUntil).getTime() > now.getTime()) {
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

    return {
      shouldReply: true,
      conversation: conv,
      savedMessageId: savedIncoming.id,
      isNew,
      reopenedFromCompleted,
    };
  }

  async function executeBotTurnForBatch(params: {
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
      storeId,
      fullStore: providedFullStore,
      customerPhone,
      realPhone,
      items,
      isNewConversation,
      reopenedFromCompleted,
      isSimulated,
      baseUrl,
    } = params;

    const [cfg, convResult] = await Promise.all([
      getOrCreateChatbotConfig(prisma, storeId),
      getOrCreateConversation(prisma, storeId, customerPhone, undefined, realPhone),
    ]);
    const conv = convResult.conversation;
    const replyTarget = conv.customerPhone;
    const fallbackRealPhone = conv.realPhone ?? realPhone ?? null;

    // Revalidar en caso la tienda haya tomado el chat manualmente, desconectado o excluido el número durante el debounce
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
      cfg.sellerActive &&
      cfg.channels.whatsapp &&
      !isExcludedNow &&
      !isRateLimitedNow &&
      !conv.completed &&
      conv.mode === 'IA' &&
      (isSimulated || cfg.connectionStatus === 'connected');

    if (!canAutoReply || items.length === 0) {
      return { conversation: conv, botReplied: false };
    }

    const lastIncomingExternalId =
      [...items].reverse().find((it) => it.externalMessageId)?.externalMessageId || null;

    const textParts = items
      .filter((it) => !it.isUnsupportedMedia && it.text.trim())
      .map((it) => it.text.trim());
    const combinedText = textParts.join('\n').trim();
    const onlyUnsupportedMedia = textParts.length === 0 && items.some((it) => it.isUnsupportedMedia);

    if (!combinedText && !onlyUnsupportedMedia) {
      return { conversation: conv, botReplied: false };
    }

    // Guarda la respuesta en BD y la envía al panel al instante; en WhatsApp real despacha con comportamiento humano en cola por instancia
    const dispatchBotReply = async (replyText: string) => {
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

      if (!isSimulated && cfg.evolutionInstanceName && cfg.connectionStatus === 'connected') {
        const instanceName = cfg.evolutionInstanceName;
        void sendHumanLikeReply(
          instanceName,
          replyTarget,
          replyText,
          lastIncomingExternalId,
          fallbackRealPhone
        )
          .then(async (sent) => {
            if (!savedBot) return;
            if (sent.ok) {
              if (sent.resolvedTarget && sent.resolvedTarget !== replyTarget) {
                await updateConversationFields(prisma, conv.id, { customerPhone: sent.resolvedTarget }).catch(() => {});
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
            } else if (!sent.ok) {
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
          })
          .catch(async (err) => {
            console.error('[Chatbot] Error inesperado en envío humano por WhatsApp:', err);
            if (!savedBot) return;
            await updateMessageById(prisma, savedBot.id, { deliveryStatus: 'failed' });
            publishStoreEvent({
              type: 'message:status',
              storeId,
              conversationId: conv.id,
              messageId: savedBot.id,
              deliveryStatus: 'failed',
            });
          });
      }
    };

    const batchIds = new Set(items.map((it) => it.savedMessageId));
    const historyBeforeBatch = conv.messages.filter((m) => !batchIds.has(m.id));

    // Find recent bot messages since last human store intervention (for anti-repeat & anti-spam)
    const botMsgsSinceStore: typeof historyBeforeBatch = [];
    for (let i = historyBeforeBatch.length - 1; i >= 0; i--) {
      const hm = historyBeforeBatch[i];
      if (hm.sender === 'store') break;
      if (hm.sender === 'bot') {
        botMsgsSinceStore.push(hm);
      }
    }
    const lastBotMsgSinceStore = botMsgsSinceStore[0] || null;

    // Unreadable media fallback (when audio couldn't be transcribed or media couldn't be analyzed and has no caption)
    if (onlyUnsupportedMedia) {
      const unreadableKind = items.find((it) => it.isUnsupportedMedia)?.unreadableMediaType || null;
      const UNREADABLE_AUDIO_NOTICE =
        'No pude escuchar bien ese audio. ¿Me lo escribes en un mensaje de texto, por favor?';
      const UNREADABLE_MEDIA_NOTICE =
        'No pude abrir bien ese archivo multimedia. ¿Me cuentas por texto lo que necesitas, por favor?';
      const mediaReply =
        unreadableKind === 'audio' ? UNREADABLE_AUDIO_NOTICE : UNREADABLE_MEDIA_NOTICE;
      const alreadySentMediaNotice = botMsgsSinceStore.slice(0, 3).some(
        (m) =>
          (m.text.trim() === UNREADABLE_AUDIO_NOTICE ||
            m.text.trim() === UNREADABLE_MEDIA_NOTICE) &&
          Date.now() - new Date(m.createdAt).getTime() < TEN_MINUTES_MS
      );
      if (alreadySentMediaNotice) {
        return { conversation: conv, botReplied: false };
      }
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
      await updateConversationFields(prisma, conv.id, {
        cartData: currentCartData,
        cartUpdatedAt: null,
      });
    }

    const [resolvedFullStore, agentBundle] = await Promise.all([
      providedFullStore ? Promise.resolve(providedFullStore) : getCachedFullStoreForChatbot(storeId),
      getAgentConfigForStore(prisma, storeId, providedFullStore?.businessName || 'Tu Tienda'),
    ]);
    if (!resolvedFullStore) {
      return { conversation: conv, botReplied: false };
    }
    const publishedAgentSnapshot = getEffectivePublishedAgentSnapshot(
      agentBundle,
      String(resolvedFullStore.businessName || 'Tu Tienda'),
      'publicado'
    );

    const customerPhoneDigits = String(conv.realPhone || conv.customerPhone || '').replace(/\D/g, '');
    let customerContext: ChatbotCustomerContext | null = conv.customerName
      ? { name: conv.customerName }
      : null;
    if (process.env.DATABASE_URL && typeof (prisma as any)?.storeCustomer?.findFirst === 'function') {
      try {
        const cust = await (prisma as any).storeCustomer.findFirst({
          where: {
            storeId,
            OR: [
              ...(customerPhoneDigits ? [{ phone: customerPhoneDigits }] : []),
              ...(conv.customerName
                ? [{ name: { equals: conv.customerName, mode: 'insensitive' } }]
                : []),
            ],
          },
          select: { name: true, ordersCount: true, totalSpent: true, notes: true },
        });
        if (cust) {
          customerContext = {
            name: cust.name || conv.customerName || null,
            ordersCount: Number(cust.ordersCount) || 0,
            totalSpent: Number(cust.totalSpent) || 0,
            notes: cust.notes || null,
          };
        }
      } catch {}
    }

    const ctx = buildStoreContextFromFullStore(resolvedFullStore, baseUrl, {
      agentConfig: publishedAgentSnapshot,
      customerContext,
    });

    // Offline schedule check configured in Agente AI -> Mensajes
    const offlineEval = evaluateOfflineSchedule(
      publishedAgentSnapshot.messages,
      ctx.openStatus,
      ctx.businessHoursTimezone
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

    const orderRepo = (prisma as any)?.order;
    const canQueryOrders = orderRepo && typeof orderRepo.findFirst === 'function';

    const lookupOrderStatusForConversation = async (
      requestedOrderCode?: string | null
    ): Promise<OrderLookupResult> => {
      const cleanCode = String(requestedOrderCode || '')
        .trim()
        .replace(/^#/, '');

      if (!canQueryOrders) {
        return {
          found: false,
          requestedOrderCode: cleanCode ? cleanCode.toUpperCase() : null,
          order: null,
        };
      }

      let dbOrder: any = null;
      const orderSelect = {
        id: true,
        status: true,
        amount: true,
        currency: true,
        deliveryMethod: true,
        paymentMethod: true,
        createdAt: true,
        items: {
          select: { name: true, quantity: true },
        },
      };

      if (cleanCode) {
        dbOrder = await orderRepo
          .findFirst({
            where: {
              storeId: ctx.storeId,
              id: { equals: cleanCode, mode: 'insensitive' },
            },
            select: orderSelect,
          })
          .catch(() => null);
      } else {
        const rawPhones = [
          orderCustomerPhone,
          conv.realPhone,
          conv.customerPhone,
          fallbackRealPhone,
        ].filter((v): v is string => Boolean(v && String(v).trim()));

        const orClauses: any[] = [{ chatbotConversationId: conv.id }];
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

        dbOrder = await orderRepo
          .findFirst({
            where: {
              storeId: ctx.storeId,
              OR: orClauses,
            },
            orderBy: { createdAt: 'desc' },
            select: orderSelect,
          })
          .catch(() => null);
      }

      if (!dbOrder) {
        return {
          found: false,
          requestedOrderCode: cleanCode ? cleanCode.toUpperCase() : null,
          order: null,
        };
      }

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

    const detectedOnlineOrder = detectStorefrontOnlineOrder(combinedText, ctx.storeUrl);
    let existingOnlineOrderStatus: string | null = null;
    if (detectedOnlineOrder && canQueryOrders) {
      const dbOrder = await orderRepo
        .findFirst({
          where: {
            id: { equals: detectedOnlineOrder.orderId, mode: 'insensitive' },
            storeId: ctx.storeId,
          },
          select: { status: true },
        })
        .catch(() => null);
      if (dbOrder?.status) {
        existingOnlineOrderStatus = String(dbOrder.status);
      }
    }

    const turn = await runChatbotAiTurn({
      message: combinedText,
      customerPhone: orderCustomerPhone,
      customerName: conv.customerName || customerContext?.name || null,
      rawState: currentCartData,
      ctx,
      recentHistory: historyBeforeBatch.map((m) => ({ sender: m.sender, text: m.text })),
      isFirstMessageEver:
        isNewConversation || reopenedFromCompleted || historyBeforeBatch.length === 0,
      existingOnlineOrderStatus,
      lookupOrderStatus: lookupOrderStatusForConversation,
    });

    // If AI engine decides to stay silent (e.g. casual/personal chat unrelated to store)
    if (!turn.replyText.trim() && !turn.createOrderPayload && !turn.escalateToPersonal) {
      return { conversation: conv, botReplied: false };
    }

    // Anti-repeat guard: never send exact same bot response twice within 5 minutes
    if (
      !turn.createOrderPayload &&
      !turn.escalateToPersonal &&
      lastBotMsgSinceStore &&
      lastBotMsgSinceStore.text.trim() === turn.replyText.trim() &&
      Date.now() - new Date(lastBotMsgSinceStore.createdAt).getTime() < FIVE_MINUTES_MS
    ) {
      return { conversation: conv, botReplied: false };
    }

    if (turn.escalateToPersonal) {
      const shouldPauseOnHandoff =
        publishedAgentSnapshot.messages?.pauseOnTransfer !== undefined
          ? publishedAgentSnapshot.messages.pauseOnTransfer &&
            cfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo'
          : cfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
      const handoffResumeAt = shouldPauseOnHandoff
        ? computeAutoResumeAt(cfg.rules.handoffResumeMode)
        : null;
      const targetMode: 'IA' | 'PERSONAL' = shouldPauseOnHandoff ? 'PERSONAL' : conv.mode;
      const nextCartData = preserveCartCrmMeta(currentCartData, turn.nextState);
      conv.mode = targetMode;
      conv.cartData = nextCartData;
      if (shouldPauseOnHandoff) {
        conv.pauseReason = 'handoff';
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
      if (hasReply) {
        await dispatchBotReply(turn.replyText);
      }
      const updated = (await getConversationById(prisma, conv.id)) || conv;
      return {
        conversation: updated,
        botReplied: hasReply,
        ...(hasReply ? { botReplyText: turn.replyText } : {}),
      };
    }

    if (turn.createOrderPayload) {
      const payload = turn.createOrderPayload;
      const orderCode = generateOrderCode(ctx.businessName);
      let createdOrderId: string | undefined;

      try {
        if (process.env.DATABASE_URL) {
          const cleanAiPhone = String(conv.realPhone || payload.customerPhone || conv.customerPhone || '').replace(/\D/g, '');
          const cleanAiName = String(payload.customerName || conv.customerName || '').trim();
          let aiCustomerId: string | null = null;
          if (cleanAiPhone || cleanAiName) {
            const foundCust = cleanAiPhone
              ? await prisma.storeCustomer.findFirst({
                  where: { storeId: ctx.storeId, phone: cleanAiPhone },
                  select: { id: true },
                })
              : await prisma.storeCustomer.findFirst({
                  where: { storeId: ctx.storeId, name: { equals: cleanAiName, mode: 'insensitive' } },
                  select: { id: true },
                });
            if (foundCust) {
              aiCustomerId = foundCust.id;
            } else if (cleanAiPhone) {
              const createdCust = await prisma.storeCustomer.create({
                data: {
                  storeId: ctx.storeId,
                  name: cleanAiName,
                  phone: cleanAiPhone,
                  countryCode: '+51',
                  ordersCount: 0,
                  totalSpent: 0,
                  lastActivityAt: new Date(),
                },
                select: { id: true },
              });
              aiCustomerId = createdCust.id;
            }
          }

          const numericSuffix = String(Math.floor(177500 + (Date.now() % 80000)));
          const created = await prisma.order.create({
            data: {
              id: orderCode,
              storeId: ctx.storeId,
              orderNumber: numericSuffix,
              amount: payload.amount,
              currency: payload.currency,
              status: 'Pendiente',
              workflowStage: 'en_validacion',
              paymentCondition: /yape|plin|transfer|tarjeta|mercado/i.test(String(payload.paymentMethod || ''))
                ? 'por_validar'
                : 'pendiente',
              salesChannel: 'WhatsApp',
              orderOrigin: 'Atención de IA',
              customerId: aiCustomerId,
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
              history: {
                create: {
                  action: 'created',
                  fromStage: null,
                  toStage: 'en_validacion',
                  title: 'Pedido registrado por IA',
                  details: `Pedido #${numericSuffix} generado automáticamente en WhatsApp.`,
                  actor: 'Atención de IA',
                },
              },
            },
          });
          createdOrderId = created.id;
        } else {
          createdOrderId = orderCode;
        }

        const trackingUrl = buildOrderTrackingUrl(createdOrderId, baseUrl);
        const trackingLine = `\n\nPuedes seguir el estado de tu pedido aquí:\n${trackingUrl}`;

        const confirmMsg = `✅ ¡Pedido confirmado! Tu número de orden es *${createdOrderId}*. ${ctx.businessName} ya lo recibió y se contactará por aquí para coordinar. ¡Gracias!${trackingLine}`;

        const shouldPauseOnSale = cfg.rules.saleWhenOccurs === 'El vendedor se pausa';
        const nextSaleMode: 'IA' | 'PERSONAL' = shouldPauseOnSale ? 'PERSONAL' : conv.mode;
        const saleCartData = preserveCartCrmMeta(currentCartData, createEmptyCartState());
        conv.completed = true;
        conv.mode = nextSaleMode;
        conv.isSale = true;
        if (shouldPauseOnSale) {
          conv.pauseReason = 'sale';
        }
        conv.cartData = saleCartData;
        await updateConversationFields(prisma, conv.id, {
          completed: true,
          mode: nextSaleMode,
          unreadCount: 0,
          isSale: true,
          ...(shouldPauseOnSale ? { pauseReason: 'sale' as const } : {}),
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
            ...(shouldPauseOnSale ? { pauseReason: 'sale' } : {}),
          },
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

    // Persist updated cart & send bot reply
    const hasCartActivity =
      turn.nextState.items.length > 0 ||
      Boolean(turn.nextState.pendingProduct) ||
      (turn.nextState.pendingQueue?.length || 0) > 0;
    await updateConversationFields(prisma, conv.id, {
      cartData: preserveCartCrmMeta(currentCartData, turn.nextState),
      cartUpdatedAt: hasCartActivity ? new Date() : null,
    });
    await dispatchBotReply(turn.replyText);

    const updated = (await getConversationById(prisma, conv.id)) || conv;
    return { conversation: updated, botReplied: true, botReplyText: turn.replyText };
  }

  function scheduleDebouncedAiTurn(params: {
    key: string;
    storeId: string;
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
        customerPhone,
        realPhone,
        baseUrl,
        hasNewConversation: isNewConversation,
        hasReopenedFromCompleted: reopenedFromCompleted,
        items: [],
        timer: null,
      };
      pendingDebounceByKey.set(key, bucket);
    } else {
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

    const flush = () => {
      const current = pendingDebounceByKey.get(key);
      if (!current) return;
      pendingDebounceByKey.delete(key);

      enqueueCustomerMessage(key, async () => {
        await executeBotTurnForBatch({
          storeId: current.storeId,
          customerPhone: current.customerPhone,
          realPhone: current.realPhone,
          items: current.items,
          isNewConversation: current.hasNewConversation,
          reopenedFromCompleted: current.hasReopenedFromCompleted,
          isSimulated: false,
          baseUrl: current.baseUrl,
        });
      });
    };

    const debounceMs = resolveStoreDebounceMs(storeId);
    if (debounceMs <= 0) {
      flush();
      return;
    }

    const timer = setTimeout(flush, debounceMs);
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
    const ingested = await ingestIncomingCustomerMessage(params);
    if (!ingested.shouldReply || !ingested.savedMessageId) {
      return { conversation: ingested.conversation, botReplied: false };
    }

    let aiInputText = String(params.text || '').trim();
    let isUnreadableMedia = Boolean(params.isUnsupportedMedia && !params.mediaType && !aiInputText);

    if (params.mediaType) {
      if (params.mediaType === 'audio') {
        // For audio, params.text already carries transcription (or caption) if available
        if (!aiInputText) {
          isUnreadableMedia = true;
        }
      } else if (
        params.mediaType === 'image' ||
        params.mediaType === 'sticker' ||
        params.mediaType === 'video'
      ) {
        let visualSummary: string | null = null;
        if (params.mediaBuffer && params.mediaBuffer.length > 0) {
          visualSummary = await analyzeChatbotVisualMedia({
            buffer: params.mediaBuffer,
            mimeType: params.mediaMimeType,
            kind: params.mediaType,
            caption: aiInputText || undefined,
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

    // Warm up per-store agent config cache before resolving dynamic anti-spam debounce window
    await getAgentConfigForStore(prisma, params.storeId, params.fullStore?.businessName || 'Tu Tienda').catch(
      () => null
    );
    const debounceMs = resolveStoreDebounceMs(params.storeId);
    if (params.isSimulated || debounceMs <= 0) {
      return executeBotTurnForBatch({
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
      customerPhone: params.customerPhone,
      realPhone: resolvedRealPhone,
      baseUrl: params.baseUrl,
      item,
      isNewConversation: Boolean(ingested.isNew),
      reopenedFromCompleted: Boolean(ingested.reopenedFromCompleted),
    });

    return { conversation: ingested.conversation, botReplied: false };
  }

  // ---------------------------------------------------------------------------
  // Store Owner Routes (/api/chatbot/*)
  // ---------------------------------------------------------------------------

  // Real-time Server-Sent Events stream for instant incoming/outgoing chat updates
  router.get('/events', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const unsubscribe = subscribeStoreEvents(authCtx.store.id, res);
      req.on('close', () => {
        unsubscribe();
      });
    } catch {
      if (!res.headersSent) res.status(500).end();
    }
  });

  router.get('/status', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const evoCfg = getEvolutionConfig();

      void runChatbotRetentionCleanup(false).catch(() => {});

      let [cfg, conversations, tags] = await Promise.all([
        getOrCreateChatbotConfig(prisma, store.id),
        listConversationsForStore(prisma, store.id),
        listTagsForStore(prisma, store.id),
      ]);

      const autoResumedIds = await autoResumeExpiredConversations(
        prisma,
        store.id,
        cfg.excludedPhones
      );
      if (autoResumedIds.length > 0) {
        const resumedSet = new Set(autoResumedIds);
        conversations = conversations.map((c) =>
          resumedSet.has(c.id) ? { ...c, mode: 'IA', autoResumeAt: null } : c
        );
      }

      if (cfg.excludedPhones.length > 0) {
        const syncedIds = await syncExcludedConversationsToPersonal(prisma, store.id, cfg.excludedPhones);
        if (syncedIds.length > 0) {
          const syncedSet = new Set(syncedIds);
          conversations = conversations.map((c) =>
            syncedSet.has(c.id) ? { ...c, mode: 'PERSONAL' } : c
          );
        }
      }

      // If config is disconnected but still had a stale instance name or phone, wipe it cleanly
      if (cfg.connectionStatus === 'disconnected' && (cfg.evolutionInstanceName || cfg.connectedPhone)) {
        const staleInstance = cfg.evolutionInstanceName;
        cfg = {
          ...cfg,
          evolutionInstanceName: null,
          connectedPhone: null,
          lastQrCode: null,
          lastQrAt: null,
        };
        void unlinkAndDeleteInstance(store.id, staleInstance).catch(() => {});
      }

      // Never block /status waiting on external Evolution Go HTTP calls when connected;
      // run throttled non-blocking live check at most once per minute in the background.
      if (evoCfg.isConfigured && cfg.evolutionInstanceName && cfg.connectionStatus !== 'disconnected') {
        const lastCheck = lastLiveStatusCheckByStore.get(store.id) || 0;
        const shouldCheckLive =
          cfg.connectionStatus !== 'connected' ||
          Date.now() - lastCheck > LIVE_STATUS_CHECK_INTERVAL_MS;
        if (shouldCheckLive) {
          lastLiveStatusCheckByStore.set(store.id, Date.now());
          const instanceName = cfg.evolutionInstanceName;
          const webhookTarget = buildWebhookUrl(store.id, req);
          void (async () => {
            try {
              const liveState = await getEvolutionConnectionState(instanceName);
              if (liveState.notFound) {
                await clearDisconnectedInstanceConfig(store.id);
                return;
              }
              if (liveState.ok && liveState.state) {
                if (liveState.state === 'open') {
                  const needsConnectUpdate = cfg.connectionStatus !== 'connected';
                  const needsPhoneSync = Boolean(liveState.phone && liveState.phone !== cfg.connectedPhone);
                  if (needsConnectUpdate || needsPhoneSync) {
                    const nextCfg = await updateChatbotConfig(prisma, store.id, {
                      connectionStatus: 'connected',
                      hasConnectedBefore: true,
                      connectedPhone: liveState.phone || cfg.connectedPhone || null,
                      lastQrCode: null,
                      disconnectNotifiedAt: null,
                    });
                    publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
                  }
                  const summary = await findEvolutionGoInstance(instanceName).catch(() => null);
                  if (webhookTarget.isReachable) {
                    const registeredWebhook = summary?.webhook || liveState.webhook || null;
                    const missingEvents = summary
                      ? !hasAllRequiredEvolutionEvents(summary.events)
                      : false;
                    if (registeredWebhook !== webhookTarget.webhookUrl || missingEvents) {
                      await setEvolutionWebhook(instanceName, webhookTarget.webhookUrl).catch(() => {});
                    }
                  }
                  if (summary && (!summary.ignoreGroups || !summary.ignoreStatus)) {
                    await ensureEvolutionAdvancedSettings(instanceName, summary.id).catch(() => false);
                  }
                } else if (liveState.state === 'close' && cfg.connectionStatus === 'connected') {
                  const nextCfg = await unlinkAndDeleteInstance(store.id, instanceName);
                  await sendDisconnectSingleAlert(prisma, store, nextCfg);
                }
              }
            } catch {
              /* ignore background check failure */
            }
          })();
        }
      }

      return res.json({
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        config: cfg,
        conversations,
        tags,
      });
    } catch (err: any) {
      console.error('[Chatbot /status]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando estado del chatbot' });
    }
  });

  router.post('/connect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const evoCfg = getEvolutionConfig();

      if (!evoCfg.isConfigured) {
        return res.status(400).json({
          success: false,
          evolutionConfigured: false,
          error:
            'Evolution Go aún no está configurado en el servidor (EVOLUTION_GO_URL y EVOLUTION_GO_API_KEY).',
        });
      }

      const instanceName =
        cfg.evolutionInstanceName || normalizeEvolutionInstanceName(store.username || store.id);

      const { webhookUrl, isReachable } = buildWebhookUrl(store.id, req);
      if (!isReachable) {
        console.warn(
          `[Chatbot Webhook] Atención: no se detectó URL pública alcanzable para este backend (fallback actual: ${webhookUrl.split('?')[0]}). Configura WEBHOOK_BASE_URL o abre el panel desde el dominio desplegado de este servidor.`
        );
      }

      // Create/fetch clean instance in Evolution Go BEFORE saving evolutionInstanceName in DB
      lastQrResetAttemptAtByStore.set(store.id, Date.now());
      const evoRes = await createOrFetchEvolutionInstance(instanceName, webhookUrl);

      if (!evoRes.ok) {
        await clearDisconnectedInstanceConfig(store.id);
        return res.status(502).json({
          success: false,
          error: evoRes.error || 'No se pudo iniciar la instancia en Evolution Go',
        });
      }

      if (evoRes.state === 'open') {
        cfg = await updateChatbotConfig(prisma, store.id, {
          evolutionInstanceName: instanceName,
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: evoRes.phone || null,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        return res.json({ success: true, config: cfg, qr: null });
      }

      const qrPayload = evoRes.qrBase64 || evoRes.qrCode || null;
      cfg = await updateChatbotConfig(prisma, store.id, {
        evolutionInstanceName: instanceName,
        connectionStatus: 'qr',
        connectedPhone: null,
        lastQrCode: qrPayload,
        lastQrAt: qrPayload ? new Date() : null,
      });
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });

      return res.json({
        success: true,
        config: cfg,
        qrBase64: evoRes.qrBase64 || null,
        qrCode: evoRes.qrCode || null,
      });
    } catch (err: any) {
      console.error('[Chatbot /connect]', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al vincular WhatsApp' });
    }
  });

  router.get('/qr', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const evoCfg = getEvolutionConfig();
      if (!evoCfg.isConfigured) {
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }
      if (!cfg.evolutionInstanceName) {
        if (cfg.connectionStatus === 'qr' || cfg.connectionStatus === 'connecting') {
          cfg = await clearDisconnectedInstanceConfig(store.id);
        }
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }

      const inFlight = qrRenewInFlightByStore.get(store.id);
      if (inFlight) {
        const renewed = await inFlight;
        return res.json({ success: true, ...renewed });
      }

      const stateRes = await getEvolutionConnectionState(cfg.evolutionInstanceName);
      if (stateRes.notFound) {
        const resetCfg = await clearDisconnectedInstanceConfig(store.id);
        return res.json({ success: true, config: resetCfg, qrBase64: null, qrCode: null });
      }
      if (stateRes.ok && stateRes.state === 'open') {
        cfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: stateRes.phone || cfg.connectedPhone || null,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        return res.json({ success: true, config: cfg, connected: true });
      }

      // If DB is already connected and instance is open/connecting, never downgrade back to QR
      if (cfg.connectionStatus === 'connected' && (!stateRes.ok || stateRes.state === 'connecting')) {
        return res.json({ success: true, config: cfg, connected: true });
      }

      // Read-only poll to GET /instance/qr so we never interrupt an active WhatsApp pairing handshake
      const qrRes = await fetchEvolutionQrCode(cfg.evolutionInstanceName);
      if (qrRes.notFound) {
        const resetCfg = await clearDisconnectedInstanceConfig(store.id);
        return res.json({ success: true, config: resetCfg, qrBase64: null, qrCode: null });
      }

      // Re-check latest DB state before persisting any QR update (avoids racing with PairSuccess/Connected webhook)
      const latestBeforeWrite = await getOrCreateChatbotConfig(prisma, store.id);
      if (latestBeforeWrite.connectionStatus === 'connected') {
        return res.json({ success: true, config: latestBeforeWrite, connected: true });
      }

      const fetchedPayload = qrRes.qrBase64 || qrRes.qrCode || null;
      const lastQrAtMs = latestBeforeWrite.lastQrAt ? new Date(latestBeforeWrite.lastQrAt).getTime() : 0;
      const qrAgeMs = Number.isFinite(lastQrAtMs) && lastQrAtMs > 0 ? Date.now() - lastQrAtMs : Infinity;
      const sameAsExisting = isSameQrPayload(latestBeforeWrite.lastQrCode, qrRes.qrBase64, qrRes.qrCode);

      // 1. Evolution Go rotated to a genuinely new QR code
      if (fetchedPayload && !sameAsExisting) {
        cfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'qr',
          lastQrCode: fetchedPayload,
          lastQrAt: new Date(),
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        return res.json({
          success: true,
          config: cfg,
          qrBase64: qrRes.qrBase64 || null,
          qrCode: qrRes.qrCode || null,
        });
      }

      // 2. Current QR code is unchanged and still within WhatsApp's active rotation window (<45s)
      if (fetchedPayload && sameAsExisting && qrAgeMs < QR_STALE_RENEW_MS) {
        if (latestBeforeWrite.connectionStatus !== 'qr') {
          cfg = await updateChatbotConfig(prisma, store.id, { connectionStatus: 'qr' });
        } else {
          cfg = latestBeforeWrite;
        }
        return res.json({
          success: true,
          config: cfg,
          qrBase64: qrRes.qrBase64 || null,
          qrCode: qrRes.qrCode || null,
        });
      }

      // 3. Pairing session expired/timed out or QR remained stuck >= 45s without rotating -> renew automatically
      const lastResetMs = lastQrResetAttemptAtByStore.get(store.id) || 0;
      if (Date.now() - lastResetMs >= QR_RENEW_COOLDOWN_MS) {
        const { webhookUrl } = buildWebhookUrl(store.id, req);
        const renewed = await renewStoreQrSession({
          storeId: store.id,
          storeUsername: store.username,
          cfg: latestBeforeWrite,
          webhookUrl,
        });
        return res.json({ success: true, ...renewed });
      }

      // Within short cooldown after a renewal attempt: clear expired QR so UI waits with spinner
      if (latestBeforeWrite.lastQrCode && (!fetchedPayload || qrAgeMs >= QR_STALE_RENEW_MS)) {
        cfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'qr',
          lastQrCode: null,
          lastQrAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
      }

      return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando QR' });
    }
  });

  router.post('/disconnect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const updated = await unlinkAndDeleteInstance(store.id, cfg.evolutionInstanceName);

      return res.json({ success: true, config: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al desvincular WhatsApp' });
    }
  });

  router.put('/excluded-phones', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      if (!Array.isArray(req.body?.excludedPhones)) {
        return res.status(400).json({
          success: false,
          error: 'El formato de números excluidos no es válido',
        });
      }

      const normalizedPhones = normalizeExcludedPhonesList(req.body.excludedPhones);
      const nextCfg = await updateChatbotConfig(prisma, store.id, {
        excludedPhones: normalizedPhones,
      });

      cancelPendingDebounceForExcludedPhones(store.id, normalizedPhones);
      const personalConversationIds = await syncExcludedConversationsToPersonal(
        prisma,
        store.id,
        normalizedPhones
      );

      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      for (const convId of personalConversationIds) {
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: convId,
          patch: { mode: 'PERSONAL' },
        });
      }

      return res.json({ success: true, config: nextCfg, personalConversationIds });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando números excluidos',
      });
    }
  });

  router.put('/seller-config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const body = req.body || {};
      const patchInput: {
        sellerActive?: boolean;
        channels?: Record<string, boolean>;
        rules?: Record<string, string>;
      } = {};

      if (typeof body.sellerActive === 'boolean') {
        patchInput.sellerActive = body.sellerActive;
      }
      if (body.channels && typeof body.channels === 'object') {
        const cleanChannels: Record<string, boolean> = {};
        for (const key of ['whatsapp', 'instagram', 'messenger', 'tiktok']) {
          if (typeof body.channels[key] === 'boolean') {
            cleanChannels[key] = body.channels[key];
          }
        }
        patchInput.channels = cleanChannels;
      }
      if (body.rules && typeof body.rules === 'object') {
        const cleanRules: Record<string, string> = {};
        const allowedRuleKeys = [
          'manualResumeMode',
          'handoffWhenOccurs',
          'handoffResumeMode',
          'saleWhenOccurs',
          'cellReplyWhenOccurs',
          'cellReplyResumeMode',
          'historyWhenOccurs',
          'historyResumeMode',
        ];
        for (const key of allowedRuleKeys) {
          if (typeof body.rules[key] === 'string' && body.rules[key].trim()) {
            cleanRules[key] = body.rules[key].trim().slice(0, 120);
          }
        }
        patchInput.rules = cleanRules;
      }

      const nextCfg = await updateSellerConfig(prisma, store.id, patchInput);
      if (typeof patchInput.rules?.handoffWhenOccurs === 'string') {
        try {
          const currentBundle = await getAgentConfigForStore(prisma, store.id, store.businessName);
          const nextPause = !patchInput.rules.handoffWhenOccurs.toLowerCase().includes('no se pausa');
          if (currentBundle.messages.pauseOnTransfer !== nextPause) {
            await saveAgentConfigForStore(prisma, store.id, {
              storeName: store.businessName,
              patch: {
                messages: {
                  ...currentBundle.messages,
                  pauseOnTransfer: nextPause,
                },
              },
              publish: Boolean(currentBundle.publishedSnapshot),
            });
          }
        } catch {
          /* non-fatal sync */
        }
      }
      invalidateStoreCache(store.id);
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });

      return res.json({ success: true, config: nextCfg });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando configuración del vendedor',
      });
    }
  });

  router.post('/seller-config/reactivate-paused', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const nextCfg = await updateSellerConfig(prisma, store.id, { sellerActive: true });
      const reactivatedIds = await reactivatePausedConversations(
        prisma,
        store.id,
        nextCfg.excludedPhones
      );

      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      for (const convId of reactivatedIds) {
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: convId,
          patch: { mode: 'IA', autoResumeAt: null },
        });
      }

      return res.json({ success: true, config: nextCfg, reactivatedIds });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error reactivando conversaciones pausadas',
      });
    }
  });

  router.get('/tags', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const tags = await listTagsForStore(prisma, authCtx.store.id);
      return res.json({ success: true, tags });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error listando etiquetas' });
    }
  });

  router.post('/tags', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const name = String(req.body?.name || '').trim();
      const color = typeof req.body?.color === 'string' ? req.body.color.trim() : '#164e43';

      if (!name) {
        return res.status(400).json({ success: false, error: 'El nombre de la etiqueta es requerido' });
      }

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
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
      const rawColor = typeof req.body?.color === 'string' ? req.body.color.trim() : undefined;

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
      const authCtx = await resolveAuthorizedStoreLite(req, res);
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
      if (!Array.isArray(req.body?.tagIds)) {
        return res.status(400).json({ success: false, error: 'Formato de etiquetas inválido' });
      }

      const tagIds = await setConversationTags(prisma, conv.id, store.id, req.body.tagIds);
      if (process.env.DATABASE_URL && typeof (prisma as any)?.storeCustomer?.findFirst === 'function') {
        try {
          const convRow = await prisma.chatbotConversation.findUnique({
            where: { id: conv.id },
            select: { customerId: true, realPhone: true, customerPhone: true },
          });
          let targetCustId = convRow?.customerId || null;
          if (!targetCustId) {
            const digits = String(convRow?.realPhone || convRow?.customerPhone || '')
              .split('@')[0]
              .replace(/\D/g, '');
            if (digits.length >= 6) {
              const found = await prisma.storeCustomer.findFirst({
                where: { storeId: store.id, phone: digits },
                select: { id: true },
              });
              if (found?.id) {
                targetCustId = found.id;
                await prisma.chatbotConversation.update({
                  where: { id: conv.id },
                  data: { customerId: targetCustId },
                });
              }
            }
          }
          if (targetCustId) {
            await prisma.$transaction([
              prisma.storeCustomerTag.deleteMany({ where: { customerId: targetCustId } }),
              ...(tagIds.length > 0
                ? [
                    prisma.storeCustomerTag.createMany({
                      data: tagIds.map((tagId) => ({ customerId: targetCustId!, tagId })),
                      skipDuplicates: true,
                    }),
                  ]
                : []),
            ]);
          }
        } catch {
          // non-fatal mirror
        }
      }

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
      const { store } = authCtx;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }

      const body = req.body || {};
      const updateData: {
        customerName?: string | null;
        leadTemperature?: ChatbotLeadTemperatureType | null;
        adSource?: string | null;
        adTitle?: string | null;
        isSale?: boolean;
        pauseReason?: ChatbotPauseReasonType | null;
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

      if ('adSource' in body) {
        updateData.adSource =
          typeof body.adSource === 'string' && body.adSource.trim()
            ? body.adSource.trim().slice(0, 120)
            : null;
        eventPatch.adSource = updateData.adSource;
      }

      if ('adTitle' in body) {
        updateData.adTitle =
          typeof body.adTitle === 'string' && body.adTitle.trim()
            ? body.adTitle.trim().slice(0, 200)
            : null;
        eventPatch.adTitle = updateData.adTitle;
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

      // Sync edited name/email/country/language/opt-in to StoreCustomer
      if (
        ('customerName' in body ||
          'contactEmail' in body ||
          'contactCountry' in body ||
          'contactLanguage' in body ||
          'unsubscribed' in body ||
          'contactPermission' in body) &&
        process.env.DATABASE_URL &&
        typeof (prisma as any)?.storeCustomer?.findFirst === 'function'
      ) {
        const phoneDigits = String(conv.realPhone || conv.customerPhone || '')
          .split('@')[0]
          .replace(/\D/g, '');
        if (phoneDigits.length >= 6) {
          const nextName =
            'customerName' in body
              ? updateData.customerName || phoneDigits
              : conv.customerName || phoneDigits;
          const resolvedEmail =
            'contactEmail' in body ? updateData.contactEmail ?? null : conv.contactEmail ?? null;
          const resolvedCountry =
            'contactCountry' in body ? updateData.contactCountry ?? null : conv.contactCountry ?? null;
          const resolvedLanguage =
            'contactLanguage' in body ? updateData.contactLanguage ?? null : conv.contactLanguage ?? null;
          const optInPatch: Record<string, any> = {};
          if ('unsubscribed' in body) {
            if (updateData.unsubscribed) {
              optInPatch.optInStatus = 'de_baja';
            } else {
              optInPatch.optInStatus = 'sin_confirmar';
            }
          }
          const existingCust = await prisma.storeCustomer
            .findFirst({
              where: { storeId: store.id, phone: phoneDigits },
              select: { id: true },
            })
            .catch(() => null);
          if (existingCust?.id) {
            await prisma.storeCustomer
              .update({
                where: { id: existingCust.id },
                data: {
                  ...('customerName' in body && updateData.customerName
                    ? { name: updateData.customerName }
                    : {}),
                  ...('contactEmail' in body ? { email: resolvedEmail } : {}),
                  ...('contactCountry' in body ? { country: resolvedCountry } : {}),
                  ...('contactLanguage' in body ? { language: resolvedLanguage } : {}),
                  ...optInPatch,
                },
              })
              .catch(() => {});
            await prisma.chatbotConversation
              .updateMany({
                where: { id: conv.id, customerId: null },
                data: { customerId: existingCust.id },
              })
              .catch(() => {});
          } else {
            const newCust = await prisma.storeCustomer
              .create({
                data: {
                  storeId: store.id,
                  phone: phoneDigits,
                  name: nextName,
                  email: resolvedEmail,
                  country: resolvedCountry,
                  language: resolvedLanguage,
                  ...optInPatch,
                },
              })
              .catch(() => null);
            if (newCust?.id) {
              await prisma.chatbotConversation
                .update({
                  where: { id: conv.id },
                  data: { customerId: newCust.id },
                })
                .catch(() => {});
            }
          }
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
      const [cfg, rawConversations, tags] = await Promise.all([
        getOrCreateChatbotConfig(prisma, authCtx.store.id),
        listConversationsForStore(prisma, authCtx.store.id),
        listTagsForStore(prisma, authCtx.store.id),
      ]);
      let conversations = rawConversations;
      const resumedIds = await autoResumeExpiredConversations(
        prisma,
        authCtx.store.id,
        cfg.excludedPhones
      );
      if (resumedIds.length > 0) {
        const resumedSet = new Set(resumedIds);
        conversations = conversations.map((c) =>
          resumedSet.has(c.id) ? { ...c, mode: 'IA', autoResumeAt: null } : c
        );
      }
      if (cfg.excludedPhones.length > 0) {
        const syncedIds = await syncExcludedConversationsToPersonal(
          prisma,
          authCtx.store.id,
          cfg.excludedPhones
        );
        if (syncedIds.length > 0) {
          const syncedSet = new Set(syncedIds);
          conversations = conversations.map((c) =>
            syncedSet.has(c.id) ? { ...c, mode: 'PERSONAL' } : c
          );
        }
      }
      return res.json({ success: true, conversations, tags });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando conversaciones' });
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

  router.get('/templates', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const templates = await listTemplatesForStore(prisma, authCtx.store.id);
      return res.json({ success: true, templates });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando plantillas' });
    }
  });

  router.post('/templates', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const name = String(req.body?.name || '').trim();
      const content = String(req.body?.content || '').trim();
      if (!name || !content) {
        return res.status(400).json({ success: false, error: 'Nombre y contenido son requeridos' });
      }
      const result = await createStoreTemplate(prisma, authCtx.store.id, name, content);
      return res.json({ success: true, template: result.template, templates: result.templates });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error creando plantilla' });
    }
  });

  router.delete('/templates/:templateId', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const result = await deleteStoreTemplate(prisma, authCtx.store.id, req.params.templateId);
      return res.json({ success: true, deleted: result.deleted, templates: result.templates });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error eliminando plantilla' });
    }
  });

  // ---------------------------------------------------------------------------
  // Agente AI & Seller Knowledge Config + Live Database Simulator
  // ---------------------------------------------------------------------------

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

      // Align pauseOnTransfer with live ChatbotPauseRule 'handoff' if never published yet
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
      const { store } = authCtx;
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
      const body = req.body || {};
      const message = String(body.message || '').trim();
      if (!message) {
        return res.status(400).json({ success: false, error: 'Ingresa un mensaje para simular' });
      }

      const mode: 'publicado' | 'borrador' =
        body.mode === 'borrador' ? 'borrador' : 'publicado';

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
        customerName: typeof body.customerName === 'string' ? body.customerName : 'Cliente de prueba',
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
      const candidates = !snap.reminders.enabled || activeRules.length === 0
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

      const aiProvider = getAiProvider();
      if (aiProvider && transcript) {
        try {
          const rawJson = await aiProvider.completeJson(
            {
              system:
                'Eres Maya, asistente estratégico de ventas de LIDINI. Analiza esta conversación de WhatsApp/chat con un cliente y devuelve ÚNICAMENTE JSON válido en español, conciso y accionable para ayudar al dueño a cerrar la venta.',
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

      // Deterministic intelligent analysis fallback when no LLM API key or on error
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
        ? `¡Hola ${conv.customerName || ''}! Con gusto te ayudo con tu consulta. ¿Te gustaría que te confirmemos disponibilidad y coordinemos tu pedido por aquí?`
            .replace(/\s+!/g, '!')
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
      return res.status(500).json({ success: false, error: err?.message || 'Error analizando conversación' });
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
          error: 'Desde Completado no se vuelve a IA con un botón: primero reabre en Personal o espera a que escriba el cliente.',
        });
      }

      const nextMode: 'IA' | 'PERSONAL' =
        req.body?.mode === 'IA' || req.body?.mode === 'PERSONAL'
          ? req.body.mode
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
      return res.status(500).json({ success: false, error: err?.message || 'Error completando conversación' });
    }
  });

  router.post('/conversations/:id/reopen', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const conv = await getConversationMetaById(prisma, req.params.id);
      if (!conv || conv.storeId !== authCtx.store.id) {
        return res.status(404).json({ success: false, error: 'Conversación no encontrada' });
      }
      // Rule from guide: Reabrir always goes to PERSONAL (never IA directly)
      await updateConversationFields(prisma, conv.id, {
        completed: false,
        mode: 'PERSONAL',
        unreadCount: 0,
      });
      publishStoreEvent({
        type: 'conversation:updated',
        storeId: authCtx.store.id,
        conversationId: conv.id,
        patch: { completed: false, mode: 'PERSONAL', unreadCount: 0 },
      });
      return res.json({
        success: true,
        conversationPatch: { id: conv.id, completed: false, mode: 'PERSONAL', unreadCount: 0 },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error reabriendo conversación' });
    }
  });

  router.post('/conversations/:id/reply', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const text = String(req.body?.text || '').trim();
      if (!text) {
        return res.status(400).json({ success: false, error: 'El mensaje no puede estar vacío' });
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

      // Cancel any pending debounced AI turn so the bot never replies after manual store takeover
      cancelPendingDebounce(store.id, conv.customerPhone, conv.realPhone);

      // Persist message & switch mode to PERSONAL immediately, return HTTP 200 right away (<20ms)
      const [savedMsg] = await Promise.all([
        appendChatMessage(prisma, {
          conversationId: conv.id,
          sender: 'store',
          text,
          externalMessageId: null,
          deliveryStatus: 'sent',
        }),
        updateConversationFields(prisma, conv.id, {
          mode: 'PERSONAL',
          unreadCount: 0,
        }),
      ]);

      if (savedMsg) {
        publishStoreEvent({
          type: 'message:created',
          storeId: store.id,
          conversationId: conv.id,
          message: savedMsg,
          conversationPatch: {
            mode: 'PERSONAL',
            unreadCount: 0,
            lastMessageAt: savedMsg.createdAt,
            lastMessagePreview: text.replace(/\n+/g, ' ').slice(0, 140),
          },
        });
      }

      // Dispatch to WhatsApp asynchronously so the user never waits on external gateway HTTP RTT
      if (savedMsg && cfg.evolutionInstanceName && cfg.connectionStatus === 'connected' && getEvolutionConfig().isConfigured) {
        const instanceName = cfg.evolutionInstanceName;
        const targetPhone = conv.customerPhone;
        void sendQueuedEvolutionAlert(instanceName, targetPhone, text, conv.realPhone)
          .then(async (sent) => {
            if (sent.ok) {
              if (sent.resolvedTarget && sent.resolvedTarget !== targetPhone) {
                await updateConversationFields(prisma, conv.id, { customerPhone: sent.resolvedTarget }).catch(() => {});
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
            } else if (!sent.ok) {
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

      return res.json({
        success: true,
        message: savedMsg,
        conversationPatch: {
          id: conv.id,
          mode: 'PERSONAL',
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
          return res.status(400).json({ success: false, error: 'Adjunta un archivo multimedia o audio' });
        }

        const caption = String(req.body?.caption || '').trim();
        const requestedType = String(req.body?.mediaType || '').trim().toLowerCase();
        const mime = String(file.mimetype || 'application/octet-stream').split(';')[0].trim().toLowerCase();

        let storedMediaType: ChatbotMediaType = 'document';
        if (requestedType === 'image' || mime.startsWith('image/')) {
          storedMediaType = 'image';
        } else if (requestedType === 'video' || mime.startsWith('video/')) {
          storedMediaType = 'video';
        } else if (requestedType === 'audio' || mime.startsWith('audio/')) {
          storedMediaType = 'audio';
        }

        // Evolution Go /send/media acepta JPEG/PNG/WEBP como image, MP4 como video, cualquier audio como audio, o document
        let outgoingMediaType: OutgoingWhatsappMediaType = 'document';
        if (
          storedMediaType === 'image' &&
          ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)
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

        const [savedMsg] = await Promise.all([
          appendChatMessage(prisma, {
            conversationId: conv.id,
            sender: 'store',
            text: caption,
            mediaUrl,
            mediaType: storedMediaType,
            mediaMimeType: mime,
            mediaFileName: cleanFileName,
            externalMessageId: null,
            deliveryStatus: 'sent',
          }),
          updateConversationFields(prisma, conv.id, {
            mode: 'PERSONAL',
            unreadCount: 0,
          }),
        ]);

        const preview = formatChatbotMessagePreview(caption, storedMediaType, cleanFileName);

        if (savedMsg) {
          publishStoreEvent({
            type: 'message:created',
            storeId: store.id,
            conversationId: conv.id,
            message: savedMsg,
            conversationPatch: {
              mode: 'PERSONAL',
              unreadCount: 0,
              lastMessageAt: savedMsg.createdAt,
              lastMessagePreview: preview,
            },
          });
        }

        if (
          savedMsg &&
          cfg.evolutionInstanceName &&
          cfg.connectionStatus === 'connected' &&
          getEvolutionConfig().isConfigured
        ) {
          const instanceName = cfg.evolutionInstanceName;
          const targetPhone = conv.customerPhone;
          void sendQueuedEvolutionMedia(
            instanceName,
            targetPhone,
            {
              buffer: file.buffer,
              mediaType: outgoingMediaType,
              caption: caption || undefined,
              filename: cleanFileName,
            },
            conv.realPhone
          )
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
              console.error('[Chatbot /reply-media] Error inesperado enviando a WhatsApp:', err);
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

        return res.json({
          success: true,
          message: savedMsg,
          conversationPatch: {
            id: conv.id,
            mode: 'PERSONAL',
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
        const match = evoList?.ok
          ? evoList.instances.find((it) => it.id === instanceId)
          : null;
        if (match?.name) instanceName = match.name;
      }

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

      const store = await getStoreLiteBySlugOrId(storeId);
      if (!store) {
        return res.status(200).json({ received: true, ignored: 'store_not_found' });
      }

      // 1. QRCode (official Evolution Go event; QRTimeout clears/renews stale QR; QRSuccess acknowledged cleanly)
      if (event === 'QRCODE') {
        const qr = extractQrFromPayload(body.data || body);
        const qrPayload = qr.base64 || qr.code;
        if (qrPayload) {
          const cfg = await getOrCreateChatbotConfig(prisma, store.id);
          if (cfg.connectionStatus === 'connected' && cfg.evolutionInstanceName) {
            const liveState = await getEvolutionConnectionState(cfg.evolutionInstanceName).catch(() => null);
            if (liveState?.ok && (liveState.state === 'open' || liveState.state === 'connecting')) {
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
        if (cfg.connectionStatus === 'qr' && cfg.evolutionInstanceName) {
          const clearedCfg = await updateChatbotConfig(prisma, store.id, {
            connectionStatus: 'qr',
            lastQrCode: null,
            lastQrAt: null,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: clearedCfg });

          const lastResetMs = lastQrResetAttemptAtByStore.get(store.id) || 0;
          if (
            hasActiveStoreSubscribers(store.id) &&
            Date.now() - lastResetMs >= QR_RENEW_COOLDOWN_MS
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

      // 2. Connection events (Connected, PairSuccess, LoggedOut, Disconnected)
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
          const phoneRaw =
            dataObj?.jid || dataObj?.Jid || dataObj?.ID || dataObj?.phone || null;
          const detectedPhone = phoneRaw ? normalizeWhatsappNumber(String(phoneRaw)) : null;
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
          const wasConnected = cfg.connectionStatus === 'connected';
          const isExplicitUnlink =
            wasConnected ||
            event === 'LOGGEDOUT' ||
            event === 'LOGGED_OUT' ||
            event === 'DISCONNECTED' ||
            stateRaw === 'refused';
          if (isExplicitUnlink) {
            const nextCfg = await unlinkAndDeleteInstance(
              store.id,
              cfg.evolutionInstanceName || instanceName
            );
            if (wasConnected) {
              await sendDisconnectSingleAlert(prisma, store, nextCfg);
            }
          }
        }
        return res.status(200).json({ received: true });
      }

      // 3. Receipt (official Evolution Go event with root `state`: "Read" | "ReadSelf" | "Delivered")
      if (event === 'RECEIPT' || event === 'READ_RECEIPT') {
        const rootState = String(body.state || '').trim();
        const updates = Array.isArray(body.data) ? body.data : [body.data || body];
        for (const u of updates) {
          if (!u) continue;
          const statusCandidates = [
            rootState,
            u?.state,
            u?.Type,
            u?.type,
            u?.status,
          ]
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

          // Evolution Go sends MessageIDs array in Receipt events
          const idList: string[] = Array.isArray(u?.MessageIDs)
            ? u.MessageIDs.map(String)
            : Array.isArray(u?.messageIds)
              ? u.messageIds.map(String)
              : [];
          const singleId = u?.ID || u?.Id || u?.id;
          if (singleId) idList.push(String(singleId));

          for (const extId of idList) {
            if (!extId) continue;
            const affected = await updateMessageDeliveryStatusByExternalId(prisma, extId, targetStatus);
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

      // 4. Message (official Evolution Go whatsmeow Info+Message event)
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

        if (info.IsHistorical || info.isHistorical || msgData.isHistory || body.isHistory || body.isHistorical) {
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

        if (isDuplicateWebhookDelivery(store.id, extMsgId, dedupFingerprint)) {
          return res.status(200).json({ received: true, ignored: 'duplicate_webhook' });
        }

        // Guard against WhatsApp editedMessage/protocolMessage re-deliveries targeting an already-saved media message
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

        // Guard against HD media association duplicates referencing an existing parent (never block MEDIA_ALBUM / MEDIA_POLL)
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
            return res.status(200).json({ received: true, ignored: 'duplicate_hd_media_association' });
          }
        }

        const directionTag = isFromMe ? 'me' : 'in';
        const mediaTokens = mediaType ? extractWebhookMediaTokens(activeMediaObj) : { token: null, fallbackHint: '' };

        const checkPreDownloadMediaTokenDup = (): boolean => {
          if (!mediaType || !mediaTokens.token) return false;
          const tokenKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaTokens.token}:${cleanText}`;
          const dup = checkAndMarkTimedKey(
            seenIncomingMediaTokens,
            tokenKey,
            getMediaDedupWindowMs(mediaType)
          );
          if (dup) {
            console.warn(
              `[Chatbot Media] Webhook multimedia duplicado bloqueado pre-descarga (store=${store.id}, tipo=${mediaType}, msgId=${extMsgId || 'N/A'})`
            );
          }
          return dup;
        };

        const downloadAndStoreWebhookMedia = async (): Promise<{
          duplicate: boolean;
          mediaUrl: string | null;
          mediaBuffer: Buffer | null;
          effectiveMimeType: string | null;
        }> => {
          if (!mediaType) {
            return { duplicate: false, mediaUrl: null, mediaBuffer: null, effectiveMimeType: null };
          }
          const resolvedInstance = instanceName || cfg.evolutionInstanceName;
          let buffer: Buffer | null = null;
          let effectiveMime =
            String(rawMsg.mimetype || m.mimetype || '').trim() || mediaMimeType;

          // 1. Evolution Go (WebhookFiles) puede incluir base64 inline directamente en el webhook
          const inlineBase64Candidates = [
            m.base64,
            rawMsg.base64,
            msgData.base64,
            body.base64,
          ];
          for (const candidate of inlineBase64Candidates) {
            const decoded = decodeBase64MediaPayload(candidate, effectiveMime);
            if (decoded && decoded.buffer.length > 0) {
              buffer = decoded.buffer;
              if (decoded.mimeType) effectiveMime = decoded.mimeType;
              break;
            }
          }

          // 2. Evolution Go (MinioEnabled) puede incluir mediaUrl directo en el webhook
          const rawInlineMediaUrl =
            m.mediaUrl || rawMsg.mediaUrl || msgData.mediaUrl || null;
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

          // 3. Descarga vía Evolution Go POST /message/downloadmedia con mensaje ya desenvuelto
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

          // 4. Deduplicación por hash SHA-256 del archivo ANTES de subir a R2 o guardar en BD
          if (buffer && buffer.length > 0) {
            const mediaSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
            const contentKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaSha256}:${cleanText}`;
            if (
              checkAndMarkTimedKey(
                seenIncomingMediaHashes,
                contentKey,
                getMediaDedupWindowMs(mediaType)
              )
            ) {
              console.warn(
                `[Chatbot Media] Archivo duplicado omitido antes de subir/guardar (store=${store.id}, tipo=${mediaType}, sha256=${mediaSha256.slice(0, 12)}, msgId=${extMsgId || 'N/A'})`
              );
              return { duplicate: true, mediaUrl: null, mediaBuffer: null, effectiveMimeType: effectiveMime };
            }
          } else if (!inlineMediaUrl) {
            const fallbackKey = `${store.id}:${canonicalKey}:${directionTag}:${mediaType}:${mediaTokens.fallbackHint}:${cleanText}`;
            if (
              checkAndMarkTimedKey(
                seenFallbackMediaKeys,
                fallbackKey,
                FALLBACK_MEDIA_DEDUP_WINDOW_MS
              )
            ) {
              console.warn(
                `[Chatbot Media] Fallback multimedia duplicado omitido (store=${store.id}, tipo=${mediaType}, msgId=${extMsgId || 'N/A'})`
              );
              return { duplicate: true, mediaUrl: null, mediaBuffer: null, effectiveMimeType: effectiveMime };
            }
          }

          let mediaUrl: string | null = null;
          if (buffer && deps.uploadMediaBuffer) {
            const uploadName =
              mediaFileName ||
              `${mediaType}${inferChatbotMediaExtension(effectiveMime, mediaType)}`;
            try {
              const up = await deps.uploadMediaBuffer(
                buffer,
                uploadName,
                effectiveMime || 'application/octet-stream'
              );
              mediaUrl = up?.url || null;
            } catch (uploadErr: any) {
              console.warn('[Chatbot Media] Error guardando multimedia recibido:', uploadErr?.message || uploadErr);
            }
          }

          if (!mediaUrl && inlineMediaUrl) {
            console.warn(
              `[Chatbot Media] Omitiendo persistencia de URL no cifrada en BD (${redactStorageKeyForLog(inlineMediaUrl)})`
            );
          }

          return { duplicate: false, mediaUrl, mediaBuffer: buffer, effectiveMimeType: effectiveMime };
        };

        // Messages sent from WhatsApp (by our bot/platform OR manually by store owner from WhatsApp app)
        if (isFromMe) {
          const isBackendEcho = consumeOutgoingEcho({
            instanceName: instanceName || cfg.evolutionInstanceName,
            recipients: [customerPhone, realPhone, normalizeWhatsappNumber(customerPhone)],
            externalMessageId: extMsgId,
            text: cleanText,
            mediaType,
          });
          if (isBackendEcho) {
            return res.status(200).json({ received: true, ignored: 'from_me_echo' });
          }

          if (extMsgId) {
            const existingByExt = await findMessageByExternalId(prisma, extMsgId, store.id);
            if (existingByExt) {
              return res.status(200).json({ received: true, ignored: 'from_me_echo' });
            }
          }

          if (checkPreDownloadMediaTokenDup()) {
            return res.status(200).json({ received: true, ignored: 'duplicate_media_token' });
          }

          // Genuine message typed by the store owner directly on WhatsApp:
          // cancel any pending AI debounce immediately, sync message into dashboard, and deactivate AI (PERSONAL mode).
          cancelPendingDebounce(store.id, customerPhone, realPhone);

          enqueueCustomerMessage(canonicalKey, async () => {
            if (extMsgId) {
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

            // Extra race guard if /send/text returned no externalMessageId
            if (!extMsgId && cleanText && !mediaType) {
              const nowMs = Date.now();
              const recentBotMatch = conv.messages.some(
                (prevMsg) =>
                  prevMsg.sender === 'bot' &&
                  prevMsg.text.trim() === cleanText &&
                  nowMs - new Date(prevMsg.createdAt).getTime() < 20_000
              );
              if (recentBotMatch) return;
            }

            const { duplicate, mediaUrl, effectiveMimeType } = await downloadAndStoreWebhookMedia();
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

            const shouldPauseOnCellReply =
              cfg.rules.cellReplyWhenOccurs !== 'No se pausa por este motivo';
            const nextCellMode: 'IA' | 'PERSONAL' = shouldPauseOnCellReply ? 'PERSONAL' : conv.mode;
            const nextCellAutoResumeAt = shouldPauseOnCellReply
              ? computeAutoResumeAt(cfg.rules.cellReplyResumeMode)
              : conv.autoResumeAt
                ? new Date(conv.autoResumeAt)
                : null;

            if (conv.mode !== nextCellMode || conv.completed || (conv.unreadCount || 0) > 0 || shouldPauseOnCellReply) {
              await updateConversationFields(prisma, conv.id, {
                mode: nextCellMode,
                completed: false,
                unreadCount: 0,
                autoResumeAt: nextCellAutoResumeAt,
                ...(shouldPauseOnCellReply ? { pauseReason: 'cell_reply' as const } : {}),
              });
            }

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
                completed: false,
                unreadCount: 0,
                autoResumeAt: nextCellAutoResumeAt ? nextCellAutoResumeAt.toISOString() : null,
                ...(shouldPauseOnCellReply ? { pauseReason: 'cell_reply' } : {}),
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

        if (checkPreDownloadMediaTokenDup()) {
          return res.status(200).json({ received: true, ignored: 'duplicate_media_token' });
        }

        const baseUrl = getPublicBaseUrl(req);

        // Return 200 OK immediately so Evolution Go never stalls/retries,
        // while preserving per-customer FIFO order and pushing SSE updates in real time.
        enqueueCustomerMessage(canonicalKey, async () => {
          const { duplicate, mediaUrl, mediaBuffer, effectiveMimeType } = await downloadAndStoreWebhookMedia();
          if (duplicate) return;

          let resolvedText = cleanText;

          // Transcribe recent incoming voice notes / audios so both the store dashboard and the AI bot can read them
          const isStaleMessage = Boolean(msgTimestampMs && Date.now() - msgTimestampMs > TEN_MINUTES_MS);
          if (mediaType === 'audio' && mediaBuffer && !isStaleMessage && !resolvedText) {
            const transcript = await transcribeChatbotAudio(mediaBuffer, effectiveMimeType);
            if (transcript) {
              resolvedText = transcript;
            }
          }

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

  // Webhook routes (/api/chatbot/webhook and /api/chatbot/webhook/:storeId) are mounted
  // directly in server.ts with express.json({ limit: '30mb' }) before the global 50mb parser.

  // ---------------------------------------------------------------------------
  // Admin Routes (/api/admin/chatbot/*)
  // ---------------------------------------------------------------------------

  adminRouter.get('/overview', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
      }

      const evoCfg = getEvolutionConfig();
      const evoListRes = evoCfg.isConfigured
        ? await listAllEvolutionGoInstances()
        : { ok: false, instances: [] };
      const evoByName = new Map(evoListRes.instances.map((it) => [it.name, it]));

      let configs: any[] = [];
      if (process.env.DATABASE_URL) {
        const rows = await prisma.chatbotConfig.findMany({
          orderBy: { updatedAt: 'desc' },
          include: {
            store: {
              select: { id: true, businessName: true, username: true, email: true },
            },
          },
        });

        const matchedInstanceNames = new Set<string>();
        for (const r of rows) {
          if (!r.evolutionInstanceName) continue;

          if (evoListRes.ok) {
            const evoInst = evoByName.get(r.evolutionInstanceName);
            if (!evoInst) {
              // Instance does not exist in Evolution Go -> clean DB so phantom instances never appear
              await clearDisconnectedInstanceConfig(r.storeId);
              continue;
            }
            if (!evoInst.connected && r.connectionStatus === 'connected') {
              // Unlinked in Evolution Go -> delete stale instance & clear DB
              await unlinkAndDeleteInstance(r.storeId, r.evolutionInstanceName);
              continue;
            }

            matchedInstanceNames.add(r.evolutionInstanceName);
            const livePhone = evoInst.jid ? normalizeWhatsappNumber(String(evoInst.jid)) : null;
            const liveStatus =
              evoInst.connected && evoInst.loggedIn ? 'connected' : r.connectionStatus;

            if (livePhone !== r.connectedPhone || liveStatus !== r.connectionStatus) {
              await updateChatbotConfig(prisma, r.storeId, {
                connectionStatus: liveStatus,
                connectedPhone: livePhone || null,
                ...(liveStatus === 'connected' ? { hasConnectedBefore: true, lastQrCode: null } : {}),
              });
            }

            configs.push({
              id: r.id,
              storeId: r.storeId,
              storeName: r.store.businessName,
              storeUsername: r.store.username,
              connectedPhone: livePhone || null,
              email: r.store.email,
              connectionStatus: liveStatus,
              evolutionInstanceName: r.evolutionInstanceName,
            });
          } else {
            // Fallback when Evolution Go is temporarily unreachable: only list non-disconnected instances
            if (r.connectionStatus === 'disconnected') continue;
            configs.push({
              id: r.id,
              storeId: r.storeId,
              storeName: r.store.businessName,
              storeUsername: r.store.username,
              connectedPhone: r.connectedPhone || null,
              email: r.store.email,
              connectionStatus: r.connectionStatus,
              evolutionInstanceName: r.evolutionInstanceName,
            });
          }
        }

        // Also show any live Evolution Go instances that aren't yet linked in DB configs
        if (evoListRes.ok) {
          for (const evoInst of evoListRes.instances) {
            if (matchedInstanceNames.has(evoInst.name)) continue;
            const livePhone = evoInst.jid ? normalizeWhatsappNumber(String(evoInst.jid)) : null;
            configs.push({
              id: `evo-${evoInst.id || evoInst.name}`,
              storeId: '',
              storeName: evoInst.name,
              storeUsername: evoInst.name,
              connectedPhone: livePhone || null,
              email: '',
              connectionStatus: evoInst.connected && evoInst.loggedIn ? 'connected' : 'qr',
              evolutionInstanceName: evoInst.name,
            });
          }
        }
      }

      return res.json({
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        configs,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando chatbot admin' });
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
      if (cfg.connectionStatus !== 'connected') {
        return; // Do not send WhatsApp notifications when store WhatsApp is disconnected
      }

      let conv: ChatbotConversationRecord | null = null;
      if (order.chatbotConversationId) {
        conv = await getConversationById(prisma, order.chatbotConversationId);
      } else if (order.customerPhone) {
        const cleanTarget = normalizeWhatsappTarget(order.customerPhone);
        const cleanDigits = normalizeWhatsappNumber(order.customerPhone);
        const candidates = Array.from(
          new Set(
            [
              cleanTarget,
              cleanDigits,
              cleanDigits ? `${cleanDigits}@s.whatsapp.net` : '',
              cleanDigits ? `${cleanDigits}@lid` : '',
            ].filter(Boolean)
          )
        );
        for (const candidate of candidates) {
          const found = await prisma.chatbotConversation.findUnique({
            where: {
              storeId_customerPhone: { storeId: order.store.id, customerPhone: candidate },
            },
          });
          if (found) {
            conv = await getConversationById(prisma, found.id);
            break;
          }
        }
        if (!conv && cleanDigits) {
          const foundByRealPhone = await prisma.chatbotConversation.findFirst({
            where: { storeId: order.store.id, realPhone: cleanDigits },
            orderBy: { lastMessageAt: 'desc' },
          });
          if (foundByRealPhone) {
            conv = await getConversationById(prisma, foundByRealPhone.id);
          }
        }
      }

      if (!conv) return;

      const messageText = templateFn(order.store.businessName);
      let externalMessageId: string | null = null;
      let deliveryStatus: 'sent' | 'failed' = 'sent';
      if (cfg.evolutionInstanceName && getEvolutionConfig().isConfigured) {
        const sent = await sendQueuedEvolutionAlert(
          cfg.evolutionInstanceName,
          conv.customerPhone,
          messageText,
          conv.realPhone
        );
        if (sent.ok) {
          if (sent.resolvedTarget && sent.resolvedTarget !== conv.customerPhone) {
            await updateConversationFields(prisma, conv.id, { customerPhone: sent.resolvedTarget }).catch(() => {});
          }
          externalMessageId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
          console.error('[Chatbot] Error enviando aviso de estado por WhatsApp:', sent.error);
        }
      }

      const savedMsg = await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: messageText,
        externalMessageId,
        deliveryStatus,
      });
      if (savedMsg) {
        publishStoreEvent({
          type: 'message:created',
          storeId: order.store.id,
          conversationId: conv.id,
          message: savedMsg,
          conversationPatch: {
            lastMessageAt: savedMsg.createdAt,
            lastMessagePreview: messageText.replace(/\n+/g, ' ').slice(0, 140),
          },
        });
      }
    } catch (err) {
      console.warn('[Chatbot] No se pudo enviar aviso de estado de pedido:', (err as any)?.message || err);
    }
  }

  function startChatbotHealthMonitor(): void {
    const ONE_HOUR_MS = 60 * 60 * 1000;
    const bootCleanupTimer = setTimeout(() => {
      void runChatbotRetentionCleanup(true).catch(() => {});
    }, 5000);
    bootCleanupTimer.unref?.();

    const runCheck = async () => {
      await runChatbotRetentionCleanup(true);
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
          if (st.notFound || (st.ok && st.state === 'close')) {
            const updatedCfg = await unlinkAndDeleteInstance(row.storeId, row.evolutionInstanceName);
            await sendDisconnectSingleAlert(prisma, row.store, updatedCfg);
          }
        }

        // Limpiar instancias huérfanas en Evolution GO (sin configuración en BD o con connectionStatus 'disconnected')
        const evoList = await listAllEvolutionGoInstances();
        if (!evoList.ok) {
          console.warn(
            `[Chatbot HealthCheck] No se pudo listar instancias de Evolution GO (status=${evoList.status ?? 'N/A'}): ${evoList.error || 'Error desconocido'}`
          );
        } else {
          const allConfigs = await prisma.chatbotConfig.findMany({
            select: { storeId: true, evolutionInstanceName: true, connectionStatus: true },
          });
          const configByInstanceName = new Map(
            allConfigs
              .filter((c) => Boolean(c.evolutionInstanceName))
              .map((c) => [c.evolutionInstanceName as string, c])
          );
          const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();

          for (const evoInst of evoList.instances) {
            if (!evoInst.name || (systemInstance && evoInst.name === systemInstance)) {
              continue;
            }
            const dbRow = configByInstanceName.get(evoInst.name);
            const isOrphan = !dbRow || dbRow.connectionStatus === 'disconnected';
            if (!isOrphan) {
              continue;
            }

            console.warn(
              `[Chatbot HealthCheck] Instancia huérfana detectada en Evolution GO ("${evoInst.name}", estadoDB=${dbRow?.connectionStatus || 'sin_config'}). Eliminando...`
            );
            const deleted = await deleteEvolutionInstance(evoInst.name);
            if (!deleted) {
              console.error(
                `[Chatbot HealthCheck] No se pudo eliminar la instancia huérfana "${evoInst.name}" de Evolution GO.`
              );
            } else if (dbRow?.evolutionInstanceName) {
              await clearDisconnectedInstanceConfig(dbRow.storeId);
            }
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

  function cleanupStoreState(storeId: string): void {
    if (!storeId) return;
    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId === storeId) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
      }
    }
    fullStoreCache.delete(storeId);
    lastLiveStatusCheckByStore.delete(storeId);
    for (const [k, v] of liteStoreCache.entries()) {
      if (v.data?.id === storeId) {
        liteStoreCache.delete(k);
      }
    }
    disconnectStoreSubscribers(storeId);
    purgeInMemoryChatbotStore(storeId);
  }

  return {
    router,
    adminRouter,
    handleWebhook,
    notifyOrderStatusChangeToWhatsapp,
    startChatbotHealthMonitor,
    cleanupStoreState,
    invalidateStoreCache,
  };
}
