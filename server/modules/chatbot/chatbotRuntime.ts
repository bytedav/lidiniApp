import express from 'express';
import { PrismaClient } from '@prisma/client';
import {
  getEvolutionConfig,
  normalizeEvolutionInstanceName,
  normalizeWhatsappNumber,
  normalizeWhatsappTarget,
  createOrFetchEvolutionInstance,
  connectEvolutionInstance,
  getEvolutionConnectionState,
  deleteEvolutionInstance,
  sendQueuedEvolutionAlert,
} from '../../chatbot/evolutionClient';
import type {
  ChatbotConfigRecord,
  ChatbotMediaType,
} from '../../chatbot/chatbotStoreRepo';
import { getAiProvider } from '../../chatbot/aiProvider';
import {
  disconnectStoreSubscribers,
  publishStoreEvent,
} from '../../chatbot/chatbotRealtime';
import { getCachedStoreContext } from '../../chatbot/storeContext';
import { normalizeWebhookOriginUrl } from '../../config/env';
import {
  checkAndSetDistributedDedupKey,
  distributedPubSub,
} from '../../core';
import {
  findStoreLiteByOwnerInRepo,
  findStoreLiteBySlugOrIdInRepo,
  getAgentConfigForStore,
  getCachedAgentConfigFast,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  purgeExpiredChatbotData,
  purgeInMemoryChatbotStore,
  updateChatbotConfig,
  type LiteStoreRecord,
} from './chatbotRepo';

export interface ChatbotRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getVerifiedAdminUser: (req: express.Request, res: express.Response) => Promise<any>;
  isStoreOwnerOrAdmin: (auth: any, ownerUserId?: string | null, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, ownerUserId?: string | null, storeId?: string) => boolean;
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

export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
export const TEN_MINUTES_MS = 10 * 60 * 1000;
export const ONE_MINUTE_MS = 60 * 1000;
export const FIVE_MINUTES_MS = 5 * 60 * 1000;
export const MAX_MESSAGES_PER_MINUTE = 20;
export const DEFAULT_INCOMING_DEBOUNCE_MS = 1800;
export const MAX_DEBOUNCE_WAIT_MS = 5000;
export const ADAPTIVE_DEBOUNCE_MS = 700;

export const MEDIA_DEDUP_WINDOW_MS = 45_000;
export const STICKER_DEDUP_WINDOW_MS = 10_000;
export const FALLBACK_MEDIA_DEDUP_WINDOW_MS = 20_000;
export const RETENTION_TRIGGER_COOLDOWN_MS = 15 * 60 * 1000;

export const QR_STALE_RENEW_MS = 45_000;
export const QR_RENEW_COOLDOWN_MS = 40_000;
export const QR_WEBHOOK_TIMEOUT_COOLDOWN_MS = 12_000;
export const LIVE_STATUS_CHECK_INTERVAL_MS = 60_000;
export const POST_CONNECT_GRACE_MS = 90_000;
export const DISCONNECT_STRIKE_WINDOW_MS = 45_000;
export const RECONNECT_ATTEMPT_COOLDOWN_MS = 15_000;
export const WEBHOOK_SYNC_COOLDOWN_MS = 10 * 60 * 1000;

export const NOTIFIED_ORDER_STATUSES = new Set([
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
]);

export async function generatePersonalizedOrderStatusAlert(
  prisma: PrismaClient,
  params: {
    storeId: string;
    businessName: string;
    orderId: string;
    newStatus: string;
    customerName?: string | null;
    rejectionReason?: string | null;
    rejectionComment?: string | null;
  }
): Promise<string> {
  const {
    storeId,
    businessName,
    orderId,
    newStatus,
    customerName,
    rejectionReason,
    rejectionComment,
  } = params;
  const cleanReason = String(rejectionReason || '').trim();
  const cleanComment = String(rejectionComment || '').trim();
  const rejectionDetailText = [cleanReason, cleanComment].filter(Boolean).join(' — ');
  const trackingUrl = buildOrderTrackingUrl(orderId);
  const cachedCtx = getCachedStoreContext(storeId);
  const [bundle, storeRow] = await Promise.all([
    getAgentConfigForStore(prisma, storeId, businessName).catch(() => null),
    cachedCtx
      ? Promise.resolve(null)
      : prisma.store
          .findUnique({ where: { id: storeId }, select: { country: true } })
          .catch(() => null),
  ]);
  const snapshot = getEffectivePublishedAgentSnapshot(bundle, businessName, 'publicado');
  const p = snapshot.personality;
  const countryNorm = String(cachedCtx?.country || storeRow?.country || '').toLowerCase();
  const storeLang: 'es' | 'en' | 'pt' = cachedCtx?.language
    ? cachedCtx.language
    : /brasil|brazil|portugal/.test(countryNorm)
      ? 'pt'
      : /united states|usa|ee\.uu|estados unidos|uk|united kingdom|canada/.test(countryNorm)
        ? 'en'
        : 'es';
  const storeLabel = String(businessName || 'la tienda').trim();
  const sellerLabel = String(p.sellerName || '').trim();
  const firstCustomerName = String(customerName || '').trim().split(/\s+/)[0] || '';

  const buildStoreSpecificFallback = (): string => {
    const sign = sellerLabel ? ` — ${sellerLabel}` : '';
    if (storeLang === 'en') {
      const greet = firstCustomerName ? `Hi ${firstCustomerName}, ` : 'Hi, ';
      const reasonSuffixEn = rejectionDetailText ? ` Reason: ${rejectionDetailText}.` : '';
      const statusVerbEn: Record<string, string> = {
        Confirmado: `your order *#${orderId}* at *${storeLabel}* has been confirmed`,
        Cobrado: `we recorded the payment for your order *#${orderId}* at *${storeLabel}*`,
        Enviado: `your order *#${orderId}* from *${storeLabel}* is on the way`,
        Entregado: `your order *#${orderId}* from *${storeLabel}* has been delivered`,
        Rechazado: `your order *#${orderId}* at *${storeLabel}* was rejected.${reasonSuffixEn} Message us here if you'd like to review it`,
        Cancelado: `your order *#${orderId}* at *${storeLabel}* was cancelled. Reach out here if you have any questions`,
      };
      const core = statusVerbEn[newStatus] || `your order *#${orderId}* at *${storeLabel}* changed to ${newStatus}`;
      return `${greet}${core}${sign}.\n🔎 ${trackingUrl}`;
    }
    if (storeLang === 'pt') {
      const greet = firstCustomerName ? `Olá ${firstCustomerName}, ` : 'Olá, ';
      const reasonSuffixPt = rejectionDetailText ? ` Motivo: ${rejectionDetailText}.` : '';
      const statusVerbPt: Record<string, string> = {
        Confirmado: `seu pedido *#${orderId}* na *${storeLabel}* foi confirmado`,
        Cobrado: `registramos o pagamento do seu pedido *#${orderId}* na *${storeLabel}*`,
        Enviado: `seu pedido *#${orderId}* da *${storeLabel}* já está a caminho`,
        Entregado: `seu pedido *#${orderId}* da *${storeLabel}* foi entregue`,
        Rechazado: `seu pedido *#${orderId}* na *${storeLabel}* foi rejeitado.${reasonSuffixPt} Fale conosco por aqui para revisar`,
        Cancelado: `seu pedido *#${orderId}* na *${storeLabel}* foi cancelado. Qualquer dúvida, fale conosco por aqui`,
      };
      const core = statusVerbPt[newStatus] || `seu pedido *#${orderId}* na *${storeLabel}* mudou para ${newStatus}`;
      return `${greet}${core}${sign}.\n🔎 ${trackingUrl}`;
    }
    const greet = firstCustomerName ? `Hola ${firstCustomerName}, ` : 'Hola, ';
    const reasonSuffixEs = rejectionDetailText ? ` Motivo: ${rejectionDetailText}.` : '';
    const statusVerb: Record<string, string> = {
      Confirmado: `tu pedido *#${orderId}* en *${storeLabel}* fue confirmado`,
      Cobrado: `registramos el cobro de tu pedido *#${orderId}* en *${storeLabel}*`,
      Enviado: `tu pedido *#${orderId}* de *${storeLabel}* ya está en camino`,
      Entregado: `tu pedido *#${orderId}* de *${storeLabel}* fue entregado`,
      Rechazado: `tu pedido *#${orderId}* en *${storeLabel}* fue rechazado.${reasonSuffixEs} Escríbenos por aquí si quieres revisarlo`,
      Cancelado: `tu pedido *#${orderId}* en *${storeLabel}* fue cancelado. Escríbenos por aquí ante cualquier consulta`,
    };
    const core = statusVerb[newStatus] || `tu pedido *#${orderId}* en *${storeLabel}* cambió a ${newStatus}`;
    return `${greet}${core}${sign}.\n🔎 ${trackingUrl}`;
  };

  const provider = getAiProvider();
  if (!provider) {
    return buildStoreSpecificFallback();
  }

  const langRule =
    storeLang === 'en'
      ? 'Idioma obligatorio de respuesta: Inglés (English).'
      : storeLang === 'pt'
        ? 'Idioma obligatorio de respuesta: Portugués (Português).'
        : 'Idioma de respuesta: Español natural.';

  try {
    const rawJson = await provider.completeJson(
      {
        system: [
          sellerLabel
            ? `Eres ${sellerLabel}, asistente de ventas de "${storeLabel}".`
            : `Eres el asistente de atención al cliente de "${storeLabel}".`,
          langRule,
          `Tono configurado: ${p.tone}. Género gramatical: ${p.gender}. Extensión: ${p.responseLength}. Uso de emojis: ${p.emojiUsage}.`,
          p.avoidRobotPhrases
            ? 'Conversa como una persona real en WhatsApp, sin frases robóticas ni soporte genérico.'
            : '',
          p.generalInstructions?.trim()
            ? `Reglas generales del vendedor: ${p.generalInstructions.trim()}`
            : '',
          p.customInstructions ? `Instrucciones adicionales: ${p.customInstructions}` : '',
          'Redacta UN mensaje breve de WhatsApp (máximo 2-3 líneas) notificando el nuevo estado del pedido al cliente, respetando el tono y estilo de la marca.',
          newStatus === 'Rechazado' && rejectionDetailText
            ? 'El pedido o comprobante fue rechazado: DEBES incluir claramente el motivo del rechazo indicado para que el cliente sepa qué ocurrió.'
            : '',
          'Debes incluir el código del pedido y el enlace de seguimiento exacto que se te proporciona.',
          'Devuelve únicamente JSON con { "message": "..." }.',
        ]
          .filter(Boolean)
          .join('\n'),
        user: [
          `Cliente: ${firstCustomerName || 'Cliente'}`,
          `Pedido: #${orderId}`,
          `Nuevo estado: ${newStatus}`,
          ...(rejectionDetailText ? [`Motivo del rechazo: ${rejectionDetailText}`] : []),
          `Enlace de seguimiento: ${trackingUrl}`,
        ].join('\n'),
        jsonSchema: {
          type: 'object',
          properties: { message: { type: 'string' } },
          required: ['message'],
        },
      },
      { timeoutMs: 8000, temperature: 0.35 }
    );
    const cleaned = rawJson.replace(/```json\s*|\s*```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    const msg = String(parsed?.message || '').trim();
    if (!msg) return buildStoreSpecificFallback();
    if (newStatus === 'Rechazado' && cleanReason && !msg.toLowerCase().includes(cleanReason.toLowerCase())) {
      const baseWithLink = msg.includes(trackingUrl) ? msg : `${msg}\n🔎 ${trackingUrl}`;
      return `Motivo: ${rejectionDetailText}\n${baseWithLink}`;
    }
    return msg.includes(trackingUrl) ? msg : `${msg}\n🔎 ${trackingUrl}`;
  } catch {
    return buildStoreSpecificFallback();
  }
}

const activeRuntimeCacheInvalidators = new Set<(storeId?: string) => void>();

export function registerChatbotRuntimeCacheInvalidator(fn: (storeId?: string) => void): () => void {
  activeRuntimeCacheInvalidators.add(fn);
  return () => {
    activeRuntimeCacheInvalidators.delete(fn);
  };
}

export function invalidateAllChatbotRuntimeCaches(storeId?: string): void {
  for (const fn of activeRuntimeCacheInvalidators) {
    try {
      fn(storeId);
    } catch {
      // non-fatal
    }
  }
}

const activeStoreDebounceCancellers = new Set<(storeId: string) => void>();

export function registerStoreDebounceCanceller(fn: (storeId: string) => void): () => void {
  activeStoreDebounceCancellers.add(fn);
  return () => {
    activeStoreDebounceCancellers.delete(fn);
  };
}

export const CHATBOT_CONTROL_CHANNEL = 'lidini:chatbot:control';

export function cancelAllChatbotDebounceForStore(storeId: string): void {
  if (!storeId) return;
  for (const fn of activeStoreDebounceCancellers) {
    try {
      fn(storeId);
    } catch {
      // non-fatal
    }
  }
  if (distributedPubSub.isRedisEnabled()) {
    void distributedPubSub.publish(CHATBOT_CONTROL_CHANNEL, {
      action: 'cancel_debounce',
      storeId,
    });
  }
}

export function inferChatbotMediaExtension(
  mimeType?: string | null,
  mediaType?: ChatbotMediaType | null
): string {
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

export function decodeBase64MediaPayload(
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

export function getFallbackMediaText(
  mediaType: ChatbotMediaType,
  isFromMe: boolean,
  fileName?: string | null
): string {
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

export function getPublicBaseUrl(req?: express.Request): string {
  const configured = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (host) return `${proto}://${host}`;
  }
  return 'https://lidini.com';
}

export function buildOrderTrackingUrl(orderId: string, baseUrl?: string): string {
  const explicitOrdersUrl = (process.env.PUBLIC_ORDERS_URL || '')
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

export function resolveWebhookBaseUrl(req?: express.Request): {
  baseUrl: string;
  isReachable: boolean;
} {
  const explicit = normalizeWebhookOriginUrl(process.env.WEBHOOK_BASE_URL || '');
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

export function buildWebhookUrl(storeId: string, req?: express.Request): {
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

export async function sendDisconnectSingleAlert(
  prisma: PrismaClient,
  store: {
    id: string;
    businessName: string;
    personalPhone?: string | null;
    whatsappNumber?: string | null;
  },
  cfg: ChatbotConfigRecord
): Promise<void> {
  if (cfg.disconnectNotifiedAt) return;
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

export function isSameQrPayload(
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

export function pruneExpiredCache(cache: Map<string, number>, now: number, maxSize = 1500): void {
  if (cache.size <= maxSize) return;
  for (const [k, exp] of cache.entries()) {
    if (exp <= now) cache.delete(k);
  }
}

export function getMediaDedupWindowMs(type: ChatbotMediaType): number {
  return type === 'sticker' ? STICKER_DEDUP_WINDOW_MS : MEDIA_DEDUP_WINDOW_MS;
}

export function checkAndMarkTimedKey(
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

export function getCanonicalQueueKey(
  storeId: string,
  customerPhone: string,
  realPhone?: string | null
): string {
  const cleanReal = realPhone ? normalizeWhatsappNumber(realPhone) : '';
  const normTarget = normalizeWhatsappTarget(customerPhone) || customerPhone;
  return `${storeId}:${cleanReal || normTarget}`;
}

export function computeAdaptiveDebounceMs(
  baseDebounceMs: number,
  messageTexts: string[]
): number {
  if (baseDebounceMs <= 0) return 0;
  const latestText = [...messageTexts].reverse().find((t) => String(t || '').trim())?.trim() || '';
  if (!latestText) return baseDebounceMs;

  if (/(\.\.\.|,|…)\s*$/.test(latestText)) {
    return baseDebounceMs;
  }

  const normalized = latestText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const endsWithQuestion = /\?\s*$/.test(latestText);
  const isShortGreeting =
    normalized.length <= 40 &&
    /^(hola+|buenas?|buenos dias|buenas tardes|buenas noches|holi|holis|hey|hi|hello|que tal|como estas|saludos?|ola)[!.,¡¿\s]*$/i.test(
      normalized
    );
  const isPriceOrStockQuery =
    normalized.length <= 140 &&
    /\b(precio|precios|cuesta|cuestan|vale|valen|costo|costos|cuanto|valor|stock|disponible|disponibles|disponibilidad|tienen|tienes|queda|quedan|agotado|catalogo)\b/i.test(
      normalized
    );

  if (endsWithQuestion || isShortGreeting || isPriceOrStockQuery) {
    return Math.min(baseDebounceMs, ADAPTIVE_DEBOUNCE_MS);
  }

  return baseDebounceMs;
}

export interface DebouncedIncomingItem {
  savedMessageId: string;
  text: string;
  isUnsupportedMedia: boolean;
  unreadableMediaType?: ChatbotMediaType | null;
  externalMessageId: string | null;
}

export interface PendingDebounceBucket {
  storeId: string;
  conversationId?: string;
  customerPhone: string;
  realPhone?: string | null;
  baseUrl?: string;
  hasNewConversation: boolean;
  hasReopenedFromCompleted: boolean;
  firstMessageAt: number;
  items: DebouncedIncomingItem[];
  timer: ReturnType<typeof setTimeout> | null;
}

export interface ReadyBatchEntry {
  storeId: string;
  conversationId?: string;
  customerPhone: string;
  realPhone?: string | null;
  baseUrl?: string;
  hasNewConversation: boolean;
  hasReopenedFromCompleted: boolean;
  items: DebouncedIncomingItem[];
}

export function createChatbotRuntime(deps: ChatbotRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    fetchFullStoreBySlug,
    fetchFullStoreByOwner,
  } = deps;
  const requireChatbotManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

  const liteStoreCache = new Map<string, { data: LiteStoreRecord; expiresAt: number }>();
  const LITE_CACHE_TTL_MS = 30_000;
  const fullStoreCache = new Map<string, { data: any; expiresAt: number }>();
  const FULL_STORE_CHATBOT_TTL_MS = 15_000;
  const lastLiveStatusCheckByStore = new Map<string, number>();

  const INCOMING_DEBOUNCE_MS = (() => {
    const raw = process.env.CHATBOT_INCOMING_DEBOUNCE_MS;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return DEFAULT_INCOMING_DEBOUNCE_MS;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : DEFAULT_INCOMING_DEBOUNCE_MS;
  })();
  const hasExplicitDebounceEnv =
    process.env.CHATBOT_INCOMING_DEBOUNCE_MS !== undefined &&
    String(process.env.CHATBOT_INCOMING_DEBOUNCE_MS).trim() !== '';

  function resolveStoreDebounceMs(storeId: string): number {
    if (hasExplicitDebounceEnv) return INCOMING_DEBOUNCE_MS;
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

  function resolveStoreMaxMessagesBeforeGrouping(storeId: string): number {
    const agentBundle = getCachedAgentConfigFast(storeId);
    if (agentBundle) {
      const snap = getEffectivePublishedAgentSnapshot(agentBundle);
      if (!snap.messages.antiSpamEnabled) return 1;
      const maxMsgs = Number(snap.messages.maxMessagesBeforeGrouping);
      if (Number.isFinite(maxMsgs) && maxMsgs >= 1) {
        return Math.min(20, Math.max(1, Math.round(maxMsgs)));
      }
    }
    return 5;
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

  registerChatbotRuntimeCacheInvalidator(invalidateStoreCache);

  const incomingQueueByKey = new Map<string, Promise<void>>();
  const seenWebhookExtIds = new Map<string, number>();
  const seenWebhookFingerprints = new Map<string, number>();
  const seenIncomingMediaTokens = new Map<string, number>();
  const seenIncomingMediaHashes = new Map<string, number>();
  const seenFallbackMediaKeys = new Map<string, number>();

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

  async function isDuplicateWebhookDeliveryAsync(
    storeId: string,
    extMsgId: string | null,
    fingerprint: string
  ): Promise<boolean> {
    if (isDuplicateWebhookDelivery(storeId, extMsgId, fingerprint)) {
      return true;
    }
    if (extMsgId) {
      return checkAndSetDistributedDedupKey(
        'webhook_ext',
        `${storeId}:${extMsgId}`,
        TEN_MINUTES_MS
      );
    }
    return checkAndSetDistributedDedupKey('webhook_fp', fingerprint, 20_000);
  }

  const pendingDebounceByKey = new Map<string, PendingDebounceBucket>();
  const readyBatchesByKey = new Map<string, ReadyBatchEntry>();
  const activeAiRunnerKeys = new Set<string>();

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

    const matchesTokens = (customerPhone: string, realPhone?: string | null) => {
      const bucketTokens = [
        customerPhone,
        normalizeWhatsappTarget(customerPhone),
        normalizeWhatsappNumber(customerPhone),
        realPhone || '',
        realPhone ? normalizeWhatsappNumber(realPhone) : '',
      ]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
      return bucketTokens.some((bt) => idTokens.has(bt));
    };

    const stoppedConvIds = new Set<string>();
    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId !== storeId) continue;
      if (matchesTokens(bucket.customerPhone, bucket.realPhone)) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
        if (bucket.conversationId) stoppedConvIds.add(bucket.conversationId);
      }
    }

    for (const [readyKey, entry] of readyBatchesByKey.entries()) {
      if (entry.storeId !== storeId) continue;
      if (matchesTokens(entry.customerPhone, entry.realPhone)) {
        readyBatchesByKey.delete(readyKey);
        if (entry.conversationId) stoppedConvIds.add(entry.conversationId);
      }
    }

    for (const convId of stoppedConvIds) {
      publishStoreEvent({
        type: 'conversation:typing',
        storeId,
        conversationId: convId,
        sender: 'bot',
        isTyping: false,
      });
    }
  }

  function cancelPendingDebounceForExcludedPhones(
    storeId: string,
    excludedPhones: string[]
  ): void {
    if (!excludedPhones || excludedPhones.length === 0) return;
    const stoppedConvIds = new Set<string>();
    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId !== storeId) continue;
      if (isPhoneExcludedFromBot(excludedPhones, bucket.customerPhone, bucket.realPhone)) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
        if (bucket.conversationId) stoppedConvIds.add(bucket.conversationId);
      }
    }
    for (const [readyKey, entry] of readyBatchesByKey.entries()) {
      if (entry.storeId !== storeId) continue;
      if (isPhoneExcludedFromBot(excludedPhones, entry.customerPhone, entry.realPhone)) {
        readyBatchesByKey.delete(readyKey);
        if (entry.conversationId) stoppedConvIds.add(entry.conversationId);
      }
    }
    for (const convId of stoppedConvIds) {
      publishStoreEvent({
        type: 'conversation:typing',
        storeId,
        conversationId: convId,
        sender: 'bot',
        isTyping: false,
      });
    }
  }

  function cacheLiteStore(s: LiteStoreRecord) {
    const exp = Date.now() + LITE_CACHE_TTL_MS;
    liteStoreCache.set(`id:${s.id}`, { data: s, expiresAt: exp });
    if (s.username) liteStoreCache.set(`slug:${s.username.toLowerCase()}`, { data: s, expiresAt: exp });
    liteStoreCache.set(`owner:${s.userId}`, { data: s, expiresAt: exp });
  }

  async function getStoreLiteBySlugOrId(slugOrId: string): Promise<LiteStoreRecord | null> {
    const key = slugOrId.trim();
    if (!key) return null;
    const hitById = liteStoreCache.get(`id:${key}`);
    if (hitById && hitById.expiresAt > Date.now()) return hitById.data;
    const hitBySlug = liteStoreCache.get(`slug:${key.toLowerCase()}`);
    if (hitBySlug && hitBySlug.expiresAt > Date.now()) return hitBySlug.data;

    if (process.env.DATABASE_URL) {
      const row = await findStoreLiteBySlugOrIdInRepo(prisma, key);
      if (row) {
        cacheLiteStore(row);
        return row;
      }
      return null;
    }

    const full = await fetchFullStoreBySlug(key);
    if (!full) return null;
    const lite: LiteStoreRecord = {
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
  ): Promise<LiteStoreRecord | null> {
    const hit = liteStoreCache.get(`owner:${userId}`);
    if (hit && hit.expiresAt > Date.now()) return hit.data;

    if (process.env.DATABASE_URL) {
      const row = await findStoreLiteByOwnerInRepo(prisma, userId, cleanEmail, extraUserId);
      if (row) {
        cacheLiteStore(row);
        return row;
      }
      return null;
    }

    const full = await fetchFullStoreByOwner(userId, cleanEmail, extraUserId);
    if (!full) return null;
    const lite: LiteStoreRecord = {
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
      .catch((err) => {
        console.error(
          `[Chatbot Queue] Error procesando mensaje en cola (${key}):`,
          (err as any)?.message || err
        );
      })
      .finally(() => {
        if (incomingQueueByKey.get(key) === next) {
          incomingQueueByKey.delete(key);
        }
      });
    incomingQueueByKey.set(key, next);
  }

  const lastQrResetAttemptAtByStore = new Map<string, number>();
  const connectedAtByStore = new Map<string, number>();
  const lastReconnectAttemptByStore = new Map<string, number>();
  const transientDisconnectStrikesByStore = new Map<string, { count: number; firstAt: number }>();
  const lastWebhookSyncByStore = new Map<string, { url: string; at: number }>();
  const qrRenewInFlightByStore = new Map<
    string,
    Promise<{
      config: ChatbotConfigRecord;
      qrBase64: string | null;
      qrCode: string | null;
      connected?: boolean;
    }>
  >();

  function clearConnectionTracking(storeId: string): void {
    connectedAtByStore.delete(storeId);
    lastReconnectAttemptByStore.delete(storeId);
    transientDisconnectStrikesByStore.delete(storeId);
    lastWebhookSyncByStore.delete(storeId);
    lastQrResetAttemptAtByStore.delete(storeId);
  }

  function markStoreConnected(storeId: string): void {
    const now = Date.now();
    connectedAtByStore.set(storeId, now);
    lastLiveStatusCheckByStore.set(storeId, now);
    transientDisconnectStrikesByStore.delete(storeId);
    lastReconnectAttemptByStore.delete(storeId);
  }

  function shouldSyncEvolutionWebhook(storeId: string, webhookUrl: string): boolean {
    const entry = lastWebhookSyncByStore.get(storeId);
    if (!entry) return true;
    return entry.url !== webhookUrl || Date.now() - entry.at >= WEBHOOK_SYNC_COOLDOWN_MS;
  }

  function markEvolutionWebhookSynced(storeId: string, webhookUrl: string): void {
    lastWebhookSyncByStore.set(storeId, { url: webhookUrl, at: Date.now() });
  }

  async function clearDisconnectedInstanceConfig(storeId: string): Promise<ChatbotConfigRecord> {
    clearConnectionTracking(storeId);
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

  async function verifyOrRecoverWhatsappConnection(params: {
    store: {
      id: string;
      businessName: string;
      personalPhone?: string | null;
      whatsappNumber?: string | null;
    };
    instanceName: string;
    webhookUrl?: string;
    reason: 'webhook' | 'status_poll' | 'health_check';
    permanentSignal?: boolean;
  }): Promise<'connected' | 'reconnecting' | 'disconnected'> {
    const { store, instanceName, webhookUrl, reason, permanentSignal = false } = params;
    const cfg = await getOrCreateChatbotConfig(prisma, store.id);
    if (cfg.connectionStatus !== 'connected' || cfg.evolutionInstanceName !== instanceName) {
      return 'disconnected';
    }
    if (!getEvolutionConfig().isConfigured) {
      return 'connected';
    }

    const liveState = await getEvolutionConnectionState(instanceName).catch(() => null);
    if (!liveState) {
      return 'connected';
    }

    if (liveState.notFound) {
      const nextCfg = await clearDisconnectedInstanceConfig(store.id);
      await sendDisconnectSingleAlert(prisma, store, nextCfg);
      return 'disconnected';
    }

    if (!liveState.ok) {
      return 'connected';
    }

    if (liveState.state === 'open') {
      transientDisconnectStrikesByStore.delete(store.id);
      if (liveState.phone && liveState.phone !== cfg.connectedPhone) {
        const nextCfg = await updateChatbotConfig(prisma, store.id, {
          connectedPhone: liveState.phone,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      }
      return 'connected';
    }

    if (liveState.state === 'connecting') {
      transientDisconnectStrikesByStore.delete(store.id);
      return 'reconnecting';
    }

    // liveState.state === 'close'
    if (liveState.loggedIn === true && !permanentSignal) {
      transientDisconnectStrikesByStore.delete(store.id);
      const lastAttempt = lastReconnectAttemptByStore.get(store.id) || 0;
      if (Date.now() - lastAttempt >= RECONNECT_ATTEMPT_COOLDOWN_MS) {
        lastReconnectAttemptByStore.set(store.id, Date.now());
        const connRes = await connectEvolutionInstance(instanceName, webhookUrl).catch(() => null);
        if (connRes?.ok && connRes.state === 'open') {
          markStoreConnected(store.id);
          if (connRes.phone && connRes.phone !== cfg.connectedPhone) {
            const nextCfg = await updateChatbotConfig(prisma, store.id, {
              connectedPhone: connRes.phone,
            });
            publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
          }
          return 'connected';
        }
      }
      return 'reconnecting';
    }

    if (permanentSignal && liveState.loggedIn === false) {
      const recheckCfg = await getOrCreateChatbotConfig(prisma, store.id);
      if (recheckCfg.connectionStatus !== 'connected' || recheckCfg.evolutionInstanceName !== instanceName) {
        return 'disconnected';
      }
      const nextCfg = await unlinkAndDeleteInstance(store.id, instanceName);
      await sendDisconnectSingleAlert(prisma, store, nextCfg);
      return 'disconnected';
    }

    const lastAttempt = lastReconnectAttemptByStore.get(store.id) || 0;
    let recoveredOrQr: Awaited<ReturnType<typeof connectEvolutionInstance>> | null = null;
    if (reason === 'health_check' || Date.now() - lastAttempt >= RECONNECT_ATTEMPT_COOLDOWN_MS) {
      lastReconnectAttemptByStore.set(store.id, Date.now());
      recoveredOrQr = await connectEvolutionInstance(instanceName, webhookUrl).catch(() => null);
    }

    if (recoveredOrQr?.ok) {
      if (recoveredOrQr.state === 'open') {
        markStoreConnected(store.id);
        if (recoveredOrQr.phone && recoveredOrQr.phone !== cfg.connectedPhone) {
          const nextCfg = await updateChatbotConfig(prisma, store.id, {
            connectedPhone: recoveredOrQr.phone,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
        }
        return 'connected';
      }
      if (recoveredOrQr.qrBase64 || recoveredOrQr.qrCode) {
        // Evolution Go emitted a fresh QR code -> session credentials are genuinely logged out
        const recheckCfg = await getOrCreateChatbotConfig(prisma, store.id);
        if (recheckCfg.connectionStatus !== 'connected' || recheckCfg.evolutionInstanceName !== instanceName) {
          return 'disconnected';
        }
        const nextCfg = await unlinkAndDeleteInstance(store.id, instanceName);
        await sendDisconnectSingleAlert(prisma, store, nextCfg);
        return 'disconnected';
      }
      if (recoveredOrQr.state === 'connecting') {
        transientDisconnectStrikesByStore.delete(store.id);
        return 'reconnecting';
      }
    }

    const now = Date.now();
    const connectedAt = connectedAtByStore.get(store.id) || 0;
    const withinPostConnectGrace = connectedAt > 0 && now - connectedAt < POST_CONNECT_GRACE_MS;

    if (reason === 'health_check' && !withinPostConnectGrace) {
      await new Promise((r) => setTimeout(r, 2500));
      const recheckState = await getEvolutionConnectionState(instanceName).catch(() => null);
      if (!recheckState || !recheckState.ok || recheckState.state === 'open' || recheckState.state === 'connecting' || recheckState.loggedIn === true) {
        transientDisconnectStrikesByStore.delete(store.id);
        return recheckState?.state === 'open' ? 'connected' : 'reconnecting';
      }
      if (recheckState.notFound) {
        const nextCfg = await clearDisconnectedInstanceConfig(store.id);
        await sendDisconnectSingleAlert(prisma, store, nextCfg);
        return 'disconnected';
      }
      const nextCfg = await unlinkAndDeleteInstance(store.id, instanceName);
      await sendDisconnectSingleAlert(prisma, store, nextCfg);
      return 'disconnected';
    }

    const prevStrike = transientDisconnectStrikesByStore.get(store.id);
    const strikes = prevStrike
      ? { count: prevStrike.count + 1, firstAt: prevStrike.firstAt }
      : { count: 1, firstAt: now };
    transientDisconnectStrikesByStore.set(store.id, strikes);

    if (
      !withinPostConnectGrace &&
      strikes.count >= 2 &&
      now - strikes.firstAt >= DISCONNECT_STRIKE_WINDOW_MS
    ) {
      const nextCfg = await unlinkAndDeleteInstance(store.id, instanceName);
      await sendDisconnectSingleAlert(prisma, store, nextCfg);
      return 'disconnected';
    }

    return 'reconnecting';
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
      const initialCfg = await getOrCreateChatbotConfig(prisma, storeId);
      if (initialCfg.connectionStatus === 'connected') {
        return {
          config: initialCfg,
          qrBase64: null,
          qrCode: null,
          connected: true,
        };
      }
      if (!forceRecreate && (!initialCfg.evolutionInstanceName || initialCfg.connectionStatus === 'disconnected')) {
        return {
          config: initialCfg,
          qrBase64: null,
          qrCode: null,
        };
      }

      lastQrResetAttemptAtByStore.set(storeId, Date.now());
      const instanceName =
        initialCfg.evolutionInstanceName ||
        cfg.evolutionInstanceName ||
        normalizeEvolutionInstanceName(storeUsername || storeId);
      const previousQr = initialCfg.lastQrCode ?? cfg.lastQrCode;

      const markConnected = async (phone?: string | null) => {
        markStoreConnected(storeId);
        const connectedCfg = await updateChatbotConfig(prisma, storeId, {
          evolutionInstanceName: instanceName,
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: phone || initialCfg.connectedPhone || cfg.connectedPhone || null,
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
      let preserveActiveHandshake = false;
      let stateCheckFailedNetwork = false;

      if (!forceRecreate && initialCfg.evolutionInstanceName) {
        const liveState = await getEvolutionConnectionState(instanceName);
        if (liveState.ok && liveState.state === 'open') {
          return markConnected(liveState.phone);
        }
        if (!liveState.ok && !liveState.notFound) {
          stateCheckFailedNetwork = true;
        } else if (liveState.ok && (liveState.state === 'connecting' || liveState.loggedIn === true)) {
          preserveActiveHandshake = true;
          if (liveState.state === 'close' && liveState.loggedIn === true) {
            const connRes = await connectEvolutionInstance(instanceName, webhookUrl).catch(() => null);
            if (connRes?.ok && connRes.state === 'open') {
              return markConnected(connRes.phone);
            }
            if (
              connRes?.ok &&
              (connRes.qrBase64 || connRes.qrCode) &&
              !isSameQrPayload(previousQr, connRes.qrBase64, connRes.qrCode)
            ) {
              evoQrBase64 = connRes.qrBase64 || null;
              evoQrCode = connRes.qrCode || null;
              preserveActiveHandshake = false;
            }
          }
        } else if (!liveState.notFound) {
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

      if (stateCheckFailedNetwork || (preserveActiveHandshake && !evoQrBase64 && !evoQrCode)) {
        const currentCfg = await getOrCreateChatbotConfig(prisma, storeId);
        if (currentCfg.connectionStatus === 'connected') {
          return {
            config: currentCfg,
            qrBase64: null,
            qrCode: null,
            connected: true,
          };
        }
        return {
          config: currentCfg,
          qrBase64: null,
          qrCode: null,
        };
      }

      if (!evoQrBase64 && !evoQrCode) {
        const recreated = await createOrFetchEvolutionInstance(instanceName, webhookUrl, {
          preserveIfPaired: !forceRecreate,
        });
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

      const latestCfg = await getOrCreateChatbotConfig(prisma, storeId);
      if (latestCfg.connectionStatus === 'connected') {
        return {
          config: latestCfg,
          qrBase64: null,
          qrCode: null,
          connected: true,
        };
      }
      if (!forceRecreate && (!latestCfg.evolutionInstanceName || latestCfg.connectionStatus === 'disconnected')) {
        return {
          config: latestCfg,
          qrBase64: null,
          qrCode: null,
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

  async function resolveAuthorizedStoreLite(
    req: express.Request,
    res: express.Response,
    options: { requireManager?: boolean } = {}
  ): Promise<{ auth: any; store: LiteStoreRecord } | null> {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      return null;
    }

    const slugOrId = String(
      req.query.storeSlug || req.body?.storeSlug || req.query.storeId || req.body?.storeId || ''
    ).trim();

    let store = slugOrId ? await getStoreLiteBySlugOrId(slugOrId) : null;
    if (!store && !slugOrId) {
      const cleanEmail = String(auth.user.email || '').toLowerCase().trim();
      store = await getStoreLiteByOwner(auth.user.id, cleanEmail, auth.dbUser?.id);
      if (!store && auth.memberStoreRoles) {
        const firstMemberStoreId = Object.keys(auth.memberStoreRoles).find(Boolean);
        if (firstMemberStoreId) {
          store = await getStoreLiteBySlugOrId(firstMemberStoreId);
        }
      }
    }

    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }

    const checkFn = options.requireManager ? requireChatbotManager : isStoreOwnerOrAdmin;
    if (!checkFn(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: options.requireManager
          ? 'Acceso denegado: Solo propietarios o administradores pueden modificar esta configuración'
          : 'Acceso denegado',
      });
      return null;
    }

    return { auth, store };
  }

  function cancelPendingDebounceForStore(storeId: string): void {
    if (!storeId) return;
    const stoppedConvIds = new Set<string>();
    for (const [bucketKey, bucket] of pendingDebounceByKey.entries()) {
      if (bucket.storeId === storeId) {
        if (bucket.timer) {
          clearTimeout(bucket.timer);
          bucket.timer = null;
        }
        pendingDebounceByKey.delete(bucketKey);
        if (bucket.conversationId) stoppedConvIds.add(bucket.conversationId);
      }
    }
    for (const [readyKey, entry] of readyBatchesByKey.entries()) {
      if (entry.storeId === storeId) {
        readyBatchesByKey.delete(readyKey);
        if (entry.conversationId) stoppedConvIds.add(entry.conversationId);
      }
    }
    for (const convId of stoppedConvIds) {
      publishStoreEvent({
        type: 'conversation:typing',
        storeId,
        conversationId: convId,
        sender: 'bot',
        isTyping: false,
      });
    }
  }

  registerStoreDebounceCanceller(cancelPendingDebounceForStore);

  if (distributedPubSub.isRedisEnabled()) {
    distributedPubSub.subscribe(
      CHATBOT_CONTROL_CHANNEL,
      (msg: { action?: string; storeId?: string }) => {
        if (!msg?.storeId) return;
        if (msg.action === 'cancel_debounce') {
          cancelPendingDebounceForStore(msg.storeId);
        }
      }
    );
  }

  function cleanupStoreState(storeId: string): void {
    if (!storeId) return;
    cancelPendingDebounceForStore(storeId);
    fullStoreCache.delete(storeId);
    lastLiveStatusCheckByStore.delete(storeId);
    clearConnectionTracking(storeId);
    for (const [k, v] of liteStoreCache.entries()) {
      if (v.data?.id === storeId) {
        liteStoreCache.delete(k);
      }
    }
    disconnectStoreSubscribers(storeId);
    purgeInMemoryChatbotStore(storeId);
  }

  return {
    deps,
    prisma,
    fullStoreCache,
    lastLiveStatusCheckByStore,
    lastQrResetAttemptAtByStore,
    qrRenewInFlightByStore,
    pendingDebounceByKey,
    readyBatchesByKey,
    activeAiRunnerKeys,
    seenWebhookExtIds,
    seenIncomingMediaTokens,
    seenIncomingMediaHashes,
    seenFallbackMediaKeys,
    resolveStoreDebounceMs,
    resolveStoreMaxMessagesBeforeGrouping,
    invalidateStoreCache,
    runChatbotRetentionCleanup,
    isDuplicateWebhookDelivery,
    isDuplicateWebhookDeliveryAsync,
    cancelPendingDebounce,
    cancelPendingDebounceForStore,
    cancelPendingDebounceForExcludedPhones,
    getStoreLiteBySlugOrId,
    getStoreLiteByOwner,
    getCachedFullStoreForChatbot,
    enqueueCustomerMessage,
    markStoreConnected,
    shouldSyncEvolutionWebhook,
    markEvolutionWebhookSynced,
    clearDisconnectedInstanceConfig,
    unlinkAndDeleteInstance,
    verifyOrRecoverWhatsappConnection,
    renewStoreQrSession,
    resolveAuthorizedStoreLite,
    cleanupStoreState,
  };
}

export type ChatbotRuntime = ReturnType<typeof createChatbotRuntime>;
