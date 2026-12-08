import type { PrismaClient } from '@prisma/client';
import WhatsApp, {
  WebhookProcessor,
  WhatsAppApiError,
  canSendFreeformMessage,
  extractMessageText,
  getCustomerServiceWindow,
  getInteractiveReply,
  getLocationInfo,
  getMediaInfo,
  getReactionInfo,
  resolveMessageStatus,
  verifyWebhookSignature,
  type WhatsAppConfig,
  type WhatsAppMessage,
} from 'meta-cloud-api';
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  maskSecretValue,
} from '../core';

export {
  WebhookProcessor,
  WhatsApp,
  WhatsAppApiError,
  canSendFreeformMessage,
  extractMessageText,
  getCustomerServiceWindow,
  getInteractiveReply,
  getLocationInfo,
  getMediaInfo,
  getReactionInfo,
  resolveMessageStatus,
  verifyWebhookSignature,
  type WhatsAppConfig,
  type WhatsAppMessage,
};

export const META_CLOUD_PROVIDER_KEY = 'whatsapp_cloud_api';
export const DEFAULT_META_CLOUD_API_VERSION = 'v25.0';

export type MetaCloudConfigSource = 'store' | 'env' | 'none';
export type MetaConnectionMode = 'coexistence' | 'cloud_api';

export interface MetaCloudResolvedConfig {
  source: MetaCloudConfigSource;
  isConfigured: boolean;
  accessToken: string;
  phoneNumberId: string;
  phoneNumberIdNum: number | undefined;
  businessAcctId: string;
  appId: string;
  appSecret: string;
  embeddedSignupConfigId?: string;
  connectionMode?: MetaConnectionMode | null;
  apiVersion: string;
  webhookVerificationToken: string;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
}

export type MetaOutgoingMediaType = 'image' | 'audio' | 'video' | 'document' | 'sticker';

function parseMetaPhoneNumberId(raw: string): number | undefined {
  const clean = String(raw || '').trim();
  if (!/^\d{5,30}$/.test(clean)) return undefined;
  const num = Number(clean);
  return Number.isSafeInteger(num) ? num : undefined;
}

export function normalizeMetaPhoneNumber(raw: string): string {
  return String(raw || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '')
    .slice(0, 15);
}

export function getGlobalMetaCloudConfig(): MetaCloudResolvedConfig {
  const accessToken = String(process.env.CLOUD_API_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WA_PHONE_NUMBER_ID || '').trim();
  const businessAcctId = String(process.env.WA_BUSINESS_ACCOUNT_ID || '').trim();
  const appId = String(process.env.M4D_APP_ID || '').trim();
  const appSecret = String(process.env.M4D_APP_SECRET || '').trim();
  const embeddedSignupConfigId = String(
    process.env.M4D_EMBEDDED_SIGNUP_CONFIG_ID || ''
  ).trim();
  const apiVersion =
    String(process.env.CLOUD_API_VERSION || '').trim() || DEFAULT_META_CLOUD_API_VERSION;
  const webhookVerificationToken = String(
    process.env.WEBHOOK_VERIFICATION_TOKEN || ''
  ).trim();
  const phoneNumberIdNum = parseMetaPhoneNumberId(phoneNumberId);
  const isConfigured = Boolean(accessToken && phoneNumberId && phoneNumberIdNum !== undefined);

  return {
    source: isConfigured ? 'env' : 'none',
    isConfigured,
    accessToken,
    phoneNumberId,
    phoneNumberIdNum,
    businessAcctId,
    appId,
    appSecret,
    embeddedSignupConfigId,
    connectionMode: isConfigured ? 'cloud_api' : null,
    apiVersion,
    webhookVerificationToken,
    displayPhone: null,
    verifiedName: null,
    qualityRating: null,
  };
}

export function extractMetaConfigFromIntegrationJson(
  configJson: Record<string, any> | null | undefined,
  options?: { allowEnvAppFallback?: boolean }
): MetaCloudResolvedConfig | null {
  if (!configJson || typeof configJson !== 'object') return null;

  const envGlobal = getGlobalMetaCloudConfig();
  const allowEnvFallback = options?.allowEnvAppFallback !== false;

  const accessToken =
    decryptIntegrationSecret(configJson.__enc_accessToken) ||
    String(configJson.accessToken || '').trim();
  const phoneNumberId = String(configJson.phoneNumberId || '').trim();
  const businessAcctId =
    String(configJson.businessAcctId || '').trim() ||
    (allowEnvFallback ? envGlobal.businessAcctId : '');
  const appId =
    String(configJson.appId || '').trim() || (allowEnvFallback ? envGlobal.appId : '');
  const appSecret =
    decryptIntegrationSecret(configJson.__enc_appSecret) ||
    String(configJson.appSecret || '').trim() ||
    (allowEnvFallback ? envGlobal.appSecret : '');
  const apiVersion =
    String(configJson.apiVersion || '').trim() ||
    envGlobal.apiVersion ||
    DEFAULT_META_CLOUD_API_VERSION;
  const webhookVerificationToken =
    decryptIntegrationSecret(configJson.__enc_webhookVerificationToken) ||
    String(configJson.webhookVerificationToken || '').trim() ||
    (allowEnvFallback ? envGlobal.webhookVerificationToken : '');

  const phoneNumberIdNum = parseMetaPhoneNumberId(phoneNumberId);
  const isConfigured = Boolean(accessToken && phoneNumberId && phoneNumberIdNum !== undefined);

  if (!isConfigured && !phoneNumberId && !webhookVerificationToken && !appSecret) {
    return null;
  }

  const connectionMode: MetaConnectionMode | null =
    configJson.connectionMode === 'coexistence'
      ? 'coexistence'
      : configJson.connectionMode === 'cloud_api'
        ? 'cloud_api'
        : isConfigured
          ? 'cloud_api'
          : null;

  return {
    source: 'store',
    isConfigured,
    accessToken,
    phoneNumberId,
    phoneNumberIdNum,
    businessAcctId,
    appId,
    appSecret,
    embeddedSignupConfigId: envGlobal.embeddedSignupConfigId,
    connectionMode,
    apiVersion,
    webhookVerificationToken,
    displayPhone:
      typeof configJson.displayPhone === 'string' && configJson.displayPhone.trim()
        ? configJson.displayPhone.trim()
        : null,
    verifiedName:
      typeof configJson.verifiedName === 'string' && configJson.verifiedName.trim()
        ? configJson.verifiedName.trim()
        : null,
    qualityRating:
      typeof configJson.qualityRating === 'string' && configJson.qualityRating.trim()
        ? configJson.qualityRating.trim()
        : null,
  };
}

export function buildStoredMetaIntegrationConfigJson(input: {
  accessToken: string;
  phoneNumberId: string;
  businessAcctId?: string;
  appId?: string;
  appSecret?: string;
  connectionMode?: MetaConnectionMode | null;
  apiVersion?: string;
  webhookVerificationToken?: string;
  displayPhone?: string | null;
  verifiedName?: string | null;
  qualityRating?: string | null;
}): Record<string, any> {
  const cleanAccessToken = String(input.accessToken || '').trim();
  const cleanPhoneNumberId = String(input.phoneNumberId || '').trim();
  const cleanBusinessAcctId = String(input.businessAcctId || '').trim();
  const cleanAppId = String(input.appId || '').trim();
  const cleanAppSecret = String(input.appSecret || '').trim();
  const cleanApiVersion =
    String(input.apiVersion || '').trim() || DEFAULT_META_CLOUD_API_VERSION;
  const cleanVerifyToken = String(input.webhookVerificationToken || '').trim();

  return {
    phoneNumberId: cleanPhoneNumberId,
    businessAcctId: cleanBusinessAcctId || null,
    appId: cleanAppId || null,
    connectionMode: input.connectionMode || 'cloud_api',
    apiVersion: cleanApiVersion,
    displayPhone: input.displayPhone || null,
    verifiedName: input.verifiedName || null,
    qualityRating: input.qualityRating || null,
    __enc_accessToken: cleanAccessToken ? encryptIntegrationSecret(cleanAccessToken) : '',
    accessTokenMasked: cleanAccessToken ? maskSecretValue(cleanAccessToken) : '',
    hasAccessToken: Boolean(cleanAccessToken),
    ...(cleanAppSecret
      ? {
          __enc_appSecret: encryptIntegrationSecret(cleanAppSecret),
          appSecretMasked: maskSecretValue(cleanAppSecret),
          hasAppSecret: true,
        }
      : {
          hasAppSecret: false,
        }),
    ...(cleanVerifyToken
      ? {
          __enc_webhookVerificationToken: encryptIntegrationSecret(cleanVerifyToken),
          hasWebhookVerificationToken: true,
        }
      : {
          hasWebhookVerificationToken: false,
        }),
    updatedAt: new Date().toISOString(),
  };
}

export async function getStoreMetaCloudConfig(
  prisma: PrismaClient,
  storeId: string
): Promise<MetaCloudResolvedConfig | null> {
  if (
    !process.env.DATABASE_URL ||
    !storeId ||
    typeof (prisma as any)?.storeIntegration?.findUnique !== 'function'
  ) {
    return null;
  }

  try {
    const row = await prisma.storeIntegration.findUnique({
      where: {
        storeId_providerKey: {
          storeId,
          providerKey: META_CLOUD_PROVIDER_KEY,
        },
      },
      select: {
        isConnected: true,
        configJson: true,
      },
    });
    if (!row || !row.isConnected) return null;
    const cfg = extractMetaConfigFromIntegrationJson(
      row.configJson && typeof row.configJson === 'object'
        ? (row.configJson as Record<string, any>)
        : null
    );
    return cfg && cfg.isConfigured ? cfg : null;
  } catch {
    return null;
  }
}

export async function resolveStoreMetaCloudConfig(
  prisma: PrismaClient,
  storeId: string
): Promise<MetaCloudResolvedConfig> {
  const storeCfg = await getStoreMetaCloudConfig(prisma, storeId);
  if (storeCfg && storeCfg.isConfigured) {
    return storeCfg;
  }
  return getGlobalMetaCloudConfig();
}

export async function resolveWhatsappTransportForStore(
  prisma: PrismaClient,
  storeId: string,
  evolutionInstanceName?: string | null
): Promise<
  | { provider: 'meta_cloud'; metaConfig: MetaCloudResolvedConfig }
  | { provider: 'evolution' }
  | { provider: 'none' }
> {
  const storeMeta = await getStoreMetaCloudConfig(prisma, storeId);
  if (storeMeta && storeMeta.isConfigured) {
    return { provider: 'meta_cloud', metaConfig: storeMeta };
  }

  if (evolutionInstanceName && String(evolutionInstanceName).trim()) {
    return { provider: 'evolution' };
  }

  const globalMeta = getGlobalMetaCloudConfig();
  if (globalMeta.isConfigured) {
    return { provider: 'meta_cloud', metaConfig: globalMeta };
  }

  return { provider: 'none' };
}

export async function findStoreIdByMetaPhoneNumberId(
  prisma: PrismaClient,
  phoneNumberId: string
): Promise<string | null> {
  const cleanId = String(phoneNumberId || '').trim();
  if (!cleanId || !process.env.DATABASE_URL) return null;

  try {
    if (typeof (prisma as any)?.storeIntegration?.findMany === 'function') {
      const rows = await prisma.storeIntegration.findMany({
        where: {
          providerKey: META_CLOUD_PROVIDER_KEY,
          isConnected: true,
        },
        select: {
          storeId: true,
          configJson: true,
        },
      });
      for (const row of rows) {
        const json =
          row?.configJson && typeof row.configJson === 'object'
            ? (row.configJson as Record<string, any>)
            : null;
        if (json && String(json.phoneNumberId || '').trim() === cleanId) {
          return row.storeId;
        }
      }
    }

    const globalMeta = getGlobalMetaCloudConfig();
    if (globalMeta.isConfigured && globalMeta.phoneNumberId === cleanId) {
      const storeCount = await prisma.store.count().catch(() => 0);
      if (storeCount === 1) {
        const onlyStore = await prisma.store
          .findFirst({ select: { id: true }, orderBy: { createdAt: 'asc' } })
          .catch(() => null);
        if (onlyStore?.id) return onlyStore.id;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export async function findStoreIdByMetaWabaId(
  prisma: PrismaClient,
  wabaId: string
): Promise<string | null> {
  const cleanWaba = String(wabaId || '').trim();
  if (!cleanWaba || !process.env.DATABASE_URL) return null;

  try {
    if (typeof (prisma as any)?.storeIntegration?.findMany === 'function') {
      const rows = await prisma.storeIntegration.findMany({
        where: {
          providerKey: META_CLOUD_PROVIDER_KEY,
          isConnected: true,
        },
        select: {
          storeId: true,
          configJson: true,
        },
      });
      for (const row of rows) {
        const json =
          row?.configJson && typeof row.configJson === 'object'
            ? (row.configJson as Record<string, any>)
            : null;
        if (json && String(json.businessAcctId || '').trim() === cleanWaba) {
          return row.storeId;
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

export async function exchangeMetaEmbeddedSignupCode(params: {
  code: string;
  appId: string;
  appSecret: string;
  apiVersion?: string;
}): Promise<{ ok: boolean; accessToken?: string; error?: string }> {
  const code = String(params.code || '').trim();
  const appId = String(params.appId || '').trim();
  const appSecret = String(params.appSecret || '').trim();
  const apiVersion = String(params.apiVersion || '').trim() || DEFAULT_META_CLOUD_API_VERSION;

  if (!code || !appId || !appSecret) {
    return {
      ok: false,
      error: 'Faltan M4D_APP_ID, M4D_APP_SECRET o el código OAuth de Meta.',
    };
  }

  try {
    const url = new URL(`https://graph.facebook.com/${apiVersion}/oauth/access_token`);
    url.searchParams.set('client_id', appId);
    url.searchParams.set('client_secret', appSecret);
    url.searchParams.set('code', code);

    const res = await fetch(url.toString(), { method: 'GET' });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !data?.access_token) {
      const msg =
        data?.error?.message ||
        `Meta devolvió estado ${res.status} al intercambiar el código de autorización.`;
      return { ok: false, error: msg };
    }
    return { ok: true, accessToken: String(data.access_token).trim() };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error conectando con Meta Graph API para obtener Access Token.',
    };
  }
}

export async function subscribeMetaAppToWaba(params: {
  wabaId: string;
  accessToken: string;
  apiVersion?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const wabaId = String(params.wabaId || '').trim();
  const accessToken = String(params.accessToken || '').trim();
  const apiVersion = String(params.apiVersion || '').trim() || DEFAULT_META_CLOUD_API_VERSION;
  if (!wabaId || !accessToken) {
    return { ok: false, error: 'Falta WABA ID o Access Token para suscribir webhooks.' };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(wabaId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || data?.success === false) {
      return {
        ok: false,
        error:
          data?.error?.message ||
          `No se pudo suscribir la app al WABA ${wabaId} (HTTP ${res.status}).`,
      };
    }
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error suscribiendo la app al WABA en Meta.',
    };
  }
}

export async function listMetaWabaPhoneNumbers(params: {
  wabaId: string;
  accessToken: string;
  apiVersion?: string;
}): Promise<{
  ok: boolean;
  phones: Array<{
    id: string;
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
    platform_type?: string;
  }>;
  error?: string;
}> {
  const wabaId = String(params.wabaId || '').trim();
  const accessToken = String(params.accessToken || '').trim();
  const apiVersion = String(params.apiVersion || '').trim() || DEFAULT_META_CLOUD_API_VERSION;
  if (!wabaId || !accessToken) {
    return { ok: false, phones: [], error: 'Falta WABA ID o Access Token.' };
  }

  try {
    const url = new URL(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(wabaId)}/phone_numbers`
    );
    url.searchParams.set(
      'fields',
      'id,display_phone_number,verified_name,quality_rating,platform_type'
    );
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      return {
        ok: false,
        phones: [],
        error: data?.error?.message || `Error consultando números del WABA (${res.status}).`,
      };
    }
    const phones = Array.isArray(data?.data) ? data.data : [];
    return { ok: true, phones };
  } catch (err: any) {
    return { ok: false, phones: [], error: err?.message || 'Error consultando números de Meta.' };
  }
}

export async function triggerMetaCoexistenceInitialSync(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion?: string;
}): Promise<{ contactsTriggered: boolean; historyTriggered: boolean }> {
  const phoneNumberId = String(params.phoneNumberId || '').trim();
  const accessToken = String(params.accessToken || '').trim();
  const apiVersion = String(params.apiVersion || '').trim() || DEFAULT_META_CLOUD_API_VERSION;
  if (!phoneNumberId || !accessToken) {
    return { contactsTriggered: false, historyTriggered: false };
  }

  const endpoint = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/smb_app_data`;
  const triggerSync = async (syncType: 'smb_app_state_sync' | 'history'): Promise<boolean> => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          sync_type: syncType,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  const [contactsTriggered, historyTriggered] = await Promise.all([
    triggerSync('smb_app_state_sync'),
    triggerSync('history'),
  ]);
  return { contactsTriggered, historyTriggered };
}

export function createMetaWhatsAppClient(config: MetaCloudResolvedConfig): WhatsApp {
  return new WhatsApp({
    accessToken: config.accessToken,
    ...(config.phoneNumberIdNum !== undefined ? { phoneNumberId: config.phoneNumberIdNum } : {}),
    ...(config.businessAcctId ? { businessAcctId: config.businessAcctId } : {}),
    ...(config.appId ? { appId: config.appId } : {}),
    ...(config.appSecret ? { appSecret: config.appSecret } : {}),
    apiVersion: config.apiVersion || DEFAULT_META_CLOUD_API_VERSION,
    ...(config.webhookVerificationToken
      ? { webhookVerificationToken: config.webhookVerificationToken }
      : {}),
    verifyWebhookSignature: Boolean(config.appSecret),
    dedupe: true,
    requestTimeout: 20_000,
    retry: {
      maxAttempts: 3,
      backoff: 'exponential',
      initialDelayMs: 500,
      respectServerDelay: true,
      maxServerDelayMs: 5_000,
    },
  });
}

function resolveInstanceSendIntervalMs(): number {
  const raw = Number(process.env.CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS);
  if (Number.isFinite(raw) && raw >= 0) {
    return Math.min(Math.trunc(raw), 10_000);
  }
  return 250;
}

const metaQueueByPhoneId = new Map<string, Promise<unknown>>();
const lastMetaSendAtByPhoneId = new Map<string, number>();

async function enqueueMetaSend<T>(queueKey: string, task: () => Promise<T>): Promise<T> {
  const prev = metaQueueByPhoneId.get(queueKey) ?? Promise.resolve();
  const minGap = resolveInstanceSendIntervalMs();

  const next = prev
    .catch(() => undefined)
    .then(async () => {
      if (minGap > 0) {
        const lastAt = lastMetaSendAtByPhoneId.get(queueKey) ?? 0;
        const waitMs = minGap - (Date.now() - lastAt);
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
      try {
        return await task();
      } finally {
        lastMetaSendAtByPhoneId.set(queueKey, Date.now());
      }
    });

  const settled = next.then(
    () => undefined,
    () => undefined
  );
  metaQueueByPhoneId.set(queueKey, settled);
  settled.finally(() => {
    if (metaQueueByPhoneId.get(queueKey) === settled) {
      metaQueueByPhoneId.delete(queueKey);
    }
  });

  return next;
}

function formatMetaApiError(err: unknown): string {
  if (err instanceof WhatsAppApiError) {
    const details = err.error?.error_data?.details;
    return details ? `${err.message} (${details})` : err.message;
  }
  return (err as any)?.message || String(err || 'Error en Meta Cloud API');
}

export async function verifyMetaCredentials(config: MetaCloudResolvedConfig): Promise<{
  ok: boolean;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
  qualityRating?: string | null;
  error?: string;
}> {
  if (!config.isConfigured) {
    return {
      ok: false,
      error: 'Falta Access Token o Phone Number ID numérico válido de Meta Cloud API.',
    };
  }
  try {
    const wa = createMetaWhatsAppClient(config);
    const info = await wa.phoneNumbers.getPhoneNumberById(
      'display_phone_number,verified_name,quality_rating'
    );
    return {
      ok: true,
      displayPhoneNumber: info?.display_phone_number || null,
      verifiedName: info?.verified_name || null,
      qualityRating: info?.quality_rating ? String(info.quality_rating) : null,
    };
  } catch (err) {
    return {
      ok: false,
      error: formatMetaApiError(err),
    };
  }
}

export async function markMetaMessageReadAndTyping(
  config: MetaCloudResolvedConfig,
  messageId: string,
  showTyping = false
): Promise<boolean> {
  const cleanId = String(messageId || '').trim();
  if (!config.isConfigured || !cleanId) return false;

  try {
    const wa = createMetaWhatsAppClient(config);
    if (showTyping) {
      await wa.messages.showTypingIndicator({ messageId: cleanId });
    } else {
      await wa.messages.markAsRead({ messageId: cleanId });
    }
    return true;
  } catch {
    return false;
  }
}

export async function sendMetaTextMessage(
  config: MetaCloudResolvedConfig,
  to: string,
  text: string,
  options?: { replyMessageId?: string | null; realPhone?: string | null }
): Promise<{
  ok: boolean;
  externalMessageId?: string;
  resolvedTarget?: string;
  error?: string;
}> {
  if (!config.isConfigured) {
    return { ok: false, error: 'Meta Cloud API no está configurado.' };
  }
  const cleanTo =
    normalizeMetaPhoneNumber(options?.realPhone || '') || normalizeMetaPhoneNumber(to);
  if (!cleanTo) {
    return { ok: false, error: 'Número destino inválido para WhatsApp Meta Cloud API.' };
  }
  const bodyText = String(text || '').trim();
  if (!bodyText) {
    return { ok: false, error: 'Mensaje de texto vacío.' };
  }

  return enqueueMetaSend(config.phoneNumberId, async () => {
    try {
      const wa = createMetaWhatsAppClient(config);
      const res = await wa.messages.text({
        to: cleanTo,
        body: bodyText,
        ...(options?.replyMessageId ? { replyMessageId: options.replyMessageId } : {}),
      });
      const externalMessageId = res?.messages?.[0]?.id;
      return {
        ok: true,
        externalMessageId,
        resolvedTarget: cleanTo,
      };
    } catch (err) {
      return {
        ok: false,
        error: formatMetaApiError(err),
      };
    }
  });
}

function inferMetaMediaExtension(mimeType?: string, mediaType?: MetaOutgoingMediaType): string {
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/png') return '.png';
  if (clean === 'image/webp') return '.webp';
  if (clean === 'image/jpeg' || clean === 'image/jpg') return '.jpg';
  if (clean === 'video/mp4') return '.mp4';
  if (clean === 'audio/ogg') return '.ogg';
  if (clean === 'audio/mpeg' || clean === 'audio/mp3') return '.mp3';
  if (clean === 'audio/mp4' || clean === 'audio/m4a') return '.m4a';
  if (clean === 'application/pdf') return '.pdf';
  if (mediaType === 'audio') return '.ogg';
  if (mediaType === 'video') return '.mp4';
  if (mediaType === 'document') return '.pdf';
  if (mediaType === 'sticker') return '.webp';
  return '.jpg';
}

function defaultMimeForMetaMedia(mediaType: MetaOutgoingMediaType): string {
  switch (mediaType) {
    case 'image':
      return 'image/jpeg';
    case 'video':
      return 'video/mp4';
    case 'audio':
      return 'audio/ogg';
    case 'sticker':
      return 'image/webp';
    case 'document':
    default:
      return 'application/pdf';
  }
}

export async function sendMetaMediaMessage(
  config: MetaCloudResolvedConfig,
  to: string,
  media: {
    buffer?: Buffer;
    url?: string;
    mediaType: MetaOutgoingMediaType;
    mimeType?: string;
    caption?: string;
    filename?: string;
    replyMessageId?: string | null;
    realPhone?: string | null;
  }
): Promise<{
  ok: boolean;
  externalMessageId?: string;
  resolvedTarget?: string;
  error?: string;
}> {
  if (!config.isConfigured) {
    return { ok: false, error: 'Meta Cloud API no está configurado.' };
  }
  const cleanTo =
    normalizeMetaPhoneNumber(media.realPhone || '') || normalizeMetaPhoneNumber(to);
  if (!cleanTo) {
    return { ok: false, error: 'Número destino inválido para WhatsApp Meta Cloud API.' };
  }

  return enqueueMetaSend(config.phoneNumberId, async () => {
    try {
      const wa = createMetaWhatsAppClient(config);
      let mediaId: string | undefined;

      if (media.buffer && media.buffer.length > 0) {
        const cleanMime =
          String(media.mimeType || '')
            .split(';')[0]
            .trim()
            .toLowerCase() || defaultMimeForMetaMedia(media.mediaType);
        const filename =
          String(media.filename || '').trim() ||
          `media${inferMetaMediaExtension(cleanMime, media.mediaType)}`;
        const uploaded = await wa.media.uploadMedia(new Uint8Array(media.buffer), {
          type: cleanMime,
          filename,
        });
        mediaId = uploaded?.id;
      }

      const sourcePayload = mediaId
        ? { id: mediaId }
        : media.url
          ? { link: media.url }
          : null;

      if (!sourcePayload) {
        return { ok: false, error: 'No hay buffer ni URL válida para enviar multimedia a Meta.' };
      }

      const cleanCaption = media.caption ? String(media.caption).slice(0, 1024) : undefined;
      const replyOpts = media.replyMessageId ? { replyMessageId: media.replyMessageId } : {};

      let res;
      if (media.mediaType === 'image') {
        res = await wa.messages.image({
          to: cleanTo,
          body: { ...sourcePayload, ...(cleanCaption ? { caption: cleanCaption } : {}) },
          ...replyOpts,
        });
      } else if (media.mediaType === 'video') {
        res = await wa.messages.video({
          to: cleanTo,
          body: { ...sourcePayload, ...(cleanCaption ? { caption: cleanCaption } : {}) },
          ...replyOpts,
        });
      } else if (media.mediaType === 'audio') {
        res = await wa.messages.audio({
          to: cleanTo,
          body: sourcePayload,
          ...replyOpts,
        });
      } else if (media.mediaType === 'sticker') {
        res = await wa.messages.sticker({
          to: cleanTo,
          body: sourcePayload,
          ...replyOpts,
        });
      } else {
        res = await wa.messages.document({
          to: cleanTo,
          body: {
            ...sourcePayload,
            ...(cleanCaption ? { caption: cleanCaption } : {}),
            ...(media.filename ? { filename: media.filename } : {}),
          },
          ...replyOpts,
        });
      }

      return {
        ok: true,
        externalMessageId: res?.messages?.[0]?.id,
        resolvedTarget: cleanTo,
      };
    } catch (err) {
      return {
        ok: false,
        error: formatMetaApiError(err),
      };
    }
  });
}

export async function downloadMetaMediaById(
  config: MetaCloudResolvedConfig,
  mediaId: string
): Promise<{
  ok: boolean;
  buffer?: Buffer;
  mimeType?: string;
  sha256?: string;
  fileSize?: number;
  error?: string;
}> {
  if (!config.isConfigured || !mediaId) {
    return { ok: false, error: 'Meta Cloud API no configurado o mediaId vacío.' };
  }
  try {
    const wa = createMetaWhatsAppClient(config);
    const meta = await wa.media.getMediaById(mediaId);
    if (!meta?.url) {
      return { ok: false, error: 'Meta no devolvió URL de descarga.' };
    }
    const blob = await wa.media.downloadMedia(meta.url);
    const arrBuf = await blob.arrayBuffer();
    const buffer = Buffer.from(arrBuf);
    if (!buffer || buffer.length === 0) {
      return { ok: false, error: 'Archivo descargado vacío.' };
    }
    return {
      ok: true,
      buffer,
      mimeType: meta.mime_type || blob.type || undefined,
      sha256: meta.sha256,
      fileSize: meta.file_size,
    };
  } catch (err) {
    return {
      ok: false,
      error: formatMetaApiError(err),
    };
  }
}
