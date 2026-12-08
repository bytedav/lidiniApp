import { PrismaClient } from '@prisma/client';
import { createDistributedCache } from '../core';
import { createEmptyCartState } from './aiEngine';
import {
  AgentConfigBundle,
  AgentPublishedSnapshot,
  buildPublishedSnapshotFromBundle,
  createDefaultAgentConfigBundle,
  sanitizeAgentConfigBundle,
} from './agentConfigTypes';
import { extractAgentConfigMediaUrls } from '../maintenanceAudit';
import { deleteUnreferencedMediaUrls, extractStorageKey } from '../modules/media_r2/mediaR2Service';

export type ChatbotChannelType = 'whatsapp';

export type ChatbotLeadTemperatureType = 'frio' | 'tibio' | 'caliente';

export type ChatbotPauseRuleKeyType = 'manual' | 'handoff' | 'sale' | 'cell_reply' | 'history';

export interface SellerChannelsState {
  whatsapp: boolean;
}

export interface SellerPauseRulesState {
  manualResumeMode: string;
  handoffWhenOccurs: string;
  handoffResumeMode: string;
  saleWhenOccurs: string;
  cellReplyWhenOccurs: string;
  cellReplyResumeMode: string;
  historyWhenOccurs: string;
  historyResumeMode: string;
}

export const DEFAULT_SELLER_CHANNELS: SellerChannelsState = {
  whatsapp: true,
};

export const DEFAULT_SELLER_PAUSE_RULES: SellerPauseRulesState = {
  manualResumeMode: 'Después de 15 minutos',
  handoffWhenOccurs: 'El vendedor se pausa',
  handoffResumeMode: 'Después de 15 minutos',
  saleWhenOccurs: 'No se pausa por este motivo',
  cellReplyWhenOccurs: 'El vendedor se pausa',
  cellReplyResumeMode: 'Después de 15 minutos',
  historyWhenOccurs: 'El vendedor se pausa',
  historyResumeMode: 'Después de 15 minutos',
};

export interface ChatbotTagRecord {
  id: string;
  storeId: string;
  name: string;
  color: string;
}

export interface ChatbotConfigRecord {
  id: string;
  storeId: string;
  isEnabled: boolean;
  sellerActive: boolean;
  channels: SellerChannelsState;
  rules: SellerPauseRulesState;
  evolutionInstanceName: string | null;
  connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
  hasConnectedBefore: boolean;
  connectedPhone: string | null;
  lastQrCode: string | null;
  lastQrAt: string | null;
  lastHealthCheckAt: string | null;
  disconnectNotifiedAt: string | null;
  excludedPhones: string[];
}

export function normalizeExcludedPhone(raw: unknown): string | null {
  const rawStr = String(raw || '').trim();
  if (!rawStr) return null;
  const basePart = rawStr.includes('@')
    ? rawStr.split('@')[0].split(':')[0].split('.')[0]
    : rawStr;
  const digits = basePart.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 20) return null;
  return digits;
}

export function normalizeExcludedPhonesList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = normalizeExcludedPhone(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 500) break;
    }
  }
  return out;
}

export function isPhoneExcludedFromBot(
  excludedPhones: string[] | null | undefined,
  ...candidates: Array<string | null | undefined>
): boolean {
  if (!excludedPhones || excludedPhones.length === 0) return false;
  const normalizedExcl = excludedPhones
    .map((p) => normalizeExcludedPhone(p))
    .filter((p): p is string => Boolean(p));
  if (normalizedExcl.length === 0) return false;

  const candidateTokens = new Set<string>();
  for (const raw of candidates) {
    const clean = normalizeExcludedPhone(raw);
    if (clean) candidateTokens.add(clean);
  }
  if (candidateTokens.size === 0) return false;

  for (const excl of normalizedExcl) {
    for (const cand of candidateTokens) {
      if (cand === excl) return true;
      // Allow matching local mobile number (e.g. 987654321) against E.164 WhatsApp number (e.g. 51987654321) and vice versa
      if (cand.length >= 8 && excl.length >= 8 && cand.length <= 15 && excl.length <= 15) {
        if (cand.endsWith(excl) || excl.endsWith(cand)) {
          return true;
        }
      }
    }
  }
  return false;
}

export type ChatbotMediaType = 'image' | 'audio' | 'video' | 'document' | 'sticker';

export interface ChatbotMessageRecord {
  id: string;
  conversationId: string;
  sender: 'client' | 'bot' | 'store';
  text: string;
  mediaUrl?: string | null;
  mediaType?: ChatbotMediaType | null;
  mediaMimeType?: string | null;
  mediaFileName?: string | null;
  externalMessageId: string | null;
  deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
  createdAt: string;
}

export function formatChatbotMessagePreview(
  text: string,
  mediaType?: string | null,
  mediaFileName?: string | null
): string {
  const cleanText = String(text || '').replace(/\n+/g, ' ').trim();
  const mt = mediaType ? String(mediaType).toLowerCase() : '';
  if (!mt) {
    return cleanText.slice(0, 140);
  }
  const icon =
    mt === 'image'
      ? '📷'
      : mt === 'audio'
        ? '🎤'
        : mt === 'video'
          ? '🎥'
          : mt === 'sticker'
            ? '🩷'
            : '📄';
  if (cleanText) {
    return `${icon} ${cleanText}`.slice(0, 140);
  }
  const label =
    mt === 'image'
      ? 'Foto'
      : mt === 'audio'
        ? 'Nota de voz'
        : mt === 'video'
          ? 'Video'
          : mt === 'sticker'
            ? 'Sticker'
            : mediaFileName || 'Documento';
  return `${icon} ${label}`.slice(0, 140);
}

export type ChatbotPauseReasonType =
  | 'manual'
  | 'handoff'
  | 'sale'
  | 'cell_reply'
  | 'history';

export interface ChatbotConversationCrmMeta {
  isSale?: boolean;
  pauseReason?: ChatbotPauseReasonType | null;
  unsubscribed?: boolean;
  contactEmail?: string | null;
  contactCountry?: string | null;
  contactLanguage?: string | null;
  contactPermission?: boolean;
}

export interface ChatbotConversationRecord {
  id: string;
  storeId: string;
  channel: ChatbotChannelType;
  customerPhone: string;
  realPhone: string | null;
  customerName: string | null;
  mode: 'IA' | 'PERSONAL';
  completed: boolean;
  unreadCount: number;
  leadTemperature: ChatbotLeadTemperatureType | null;
  autoResumeAt: string | null;
  tagIds: string[];
  cartData: any;
  cartUpdatedAt: string | null;
  rateLimitWindowStart: string | null;
  rateLimitCount: number;
  rateLimitBlockedUntil: string | null;
  createdAt: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  isSale: boolean;
  pauseReason: ChatbotPauseReasonType | null;
  unsubscribed: boolean;
  contactEmail: string | null;
  contactCountry: string | null;
  contactLanguage: string | null;
  contactPermission: boolean;
  messages: ChatbotMessageRecord[];
}

export const CHATBOT_RETENTION_DAYS = 7;
export const CHATBOT_RETENTION_MS = CHATBOT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function getChatbotRetentionCutoff(
  now: Date = new Date(),
  retentionMs: number = CHATBOT_RETENTION_MS
): Date {
  return new Date(now.getTime() - Math.max(0, retentionMs));
}

// In-memory fallback store when DATABASE_URL is absent in dev preview
const memConfigs = new Map<string, ChatbotConfigRecord>();
const memTagsByStore = new Map<string, ChatbotTagRecord[]>();
const memConvTags = new Map<string, string[]>();
const memConversations = new Map<string, ChatbotConversationRecord>();
const memMessages = new Map<string, ChatbotMessageRecord[]>();
const memAgentConfigByStore = new Map<string, AgentConfigBundle>();
let agentConfigTableEnsured = false;

const chatbotConfigCache = createDistributedCache<ChatbotConfigRecord>({
  namespace: 'chatbot_config',
  max: 500,
  ttlMs: 15_000,
});
const chatbotConfigInFlight = new Map<string, Promise<ChatbotConfigRecord>>();

export function extractCrmMeta(cartData: any): {
  isSale: boolean;
  pauseReason: ChatbotPauseReasonType | null;
  unsubscribed: boolean;
  contactEmail: string | null;
  contactCountry: string | null;
  contactLanguage: string | null;
  contactPermission: boolean;
} {
  const raw =
    cartData && typeof cartData === 'object' && cartData.crmMeta && typeof cartData.crmMeta === 'object'
      ? (cartData.crmMeta as ChatbotConversationCrmMeta)
      : {};
  const validPause =
    raw.pauseReason === 'manual' ||
    raw.pauseReason === 'handoff' ||
    raw.pauseReason === 'sale' ||
    raw.pauseReason === 'cell_reply' ||
    raw.pauseReason === 'history'
      ? raw.pauseReason
      : null;
  return {
    isSale: Boolean(raw.isSale),
    pauseReason: validPause,
    unsubscribed: Boolean(raw.unsubscribed),
    contactEmail: typeof raw.contactEmail === 'string' && raw.contactEmail.trim() ? raw.contactEmail.trim() : null,
    contactCountry:
      typeof raw.contactCountry === 'string' && raw.contactCountry.trim() ? raw.contactCountry.trim() : null,
    contactLanguage:
      typeof raw.contactLanguage === 'string' && raw.contactLanguage.trim() ? raw.contactLanguage.trim() : null,
    contactPermission: raw.contactPermission !== undefined ? Boolean(raw.contactPermission) : true,
  };
}

export function mergeCartCrmMeta(
  existingCartData: any,
  _crmPatch: Partial<ChatbotConversationCrmMeta>
): any {
  const baseCart =
    existingCartData && typeof existingCartData === 'object'
      ? { ...existingCartData }
      : createEmptyCartState();
  delete baseCart.crmMeta;
  return baseCart;
}

export function preserveCartCrmMeta(_existingCartData: any, nextCartData: any): any {
  const nextBase =
    nextCartData && typeof nextCartData === 'object'
      ? { ...nextCartData }
      : createEmptyCartState();
  if ('crmMeta' in nextBase) {
    delete nextBase.crmMeta;
  }
  return nextBase;
}

export function purgeInMemoryChatbotStore(storeId: string): void {
  memConfigs.delete(storeId);
  chatbotConfigCache.invalidateAcrossInstances([storeId]);
  memTagsByStore.delete(storeId);
  memAgentConfigByStore.delete(storeId);
  for (const [convId, conv] of memConversations.entries()) {
    if (conv.storeId === storeId) {
      memConversations.delete(convId);
      memMessages.delete(convId);
      memConvTags.delete(convId);
    }
  }
}

function useDb(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function genId(prefix = 'cb'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function toIso(d: any): string | null {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

function hasNonEmptyCartData(cartData: any): boolean {
  if (!cartData || typeof cartData !== 'object') return false;
  if (Array.isArray(cartData.items) && cartData.items.length > 0) return true;
  if (cartData.pendingProduct) return true;
  if (Array.isArray(cartData.pendingQueue) && cartData.pendingQueue.length > 0) return true;
  if (cartData.step && cartData.step !== 'menu') return true;
  if (cartData.checkout && typeof cartData.checkout === 'object' && Object.keys(cartData.checkout).length > 0) {
    return true;
  }
  return false;
}

function cloneSellerConfigFields(cfg: ChatbotConfigRecord): ChatbotConfigRecord {
  return {
    ...cfg,
    channels: { ...DEFAULT_SELLER_CHANNELS, ...(cfg.channels || {}) },
    rules: { ...DEFAULT_SELLER_PAUSE_RULES, ...(cfg.rules || {}) },
    excludedPhones: [...(cfg.excludedPhones || [])],
  };
}

function buildChannelsFromRows(
  rows: Array<{ channel: string; isEnabled: boolean }>
): SellerChannelsState {
  const out: SellerChannelsState = { ...DEFAULT_SELLER_CHANNELS };
  for (const r of rows) {
    if (r.channel === 'whatsapp') {
      out.whatsapp = Boolean(r.isEnabled);
    }
  }
  return out;
}

export function normalizeSellerWhenOccurs(
  raw?: string | null,
  fallback = DEFAULT_SELLER_PAUSE_RULES.handoffWhenOccurs
): 'El vendedor se pausa' | 'No se pausa por este motivo' {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) {
    return fallback === 'No se pausa por este motivo'
      ? 'No se pausa por este motivo'
      : 'El vendedor se pausa';
  }
  if (clean.includes('no se pausa')) return 'No se pausa por este motivo';
  if (clean.includes('se pausa')) return 'El vendedor se pausa';
  return fallback === 'No se pausa por este motivo'
    ? 'No se pausa por este motivo'
    : 'El vendedor se pausa';
}

export function normalizeSellerResumeMode(
  raw?: string | null,
  fallback = DEFAULT_SELLER_PAUSE_RULES.manualResumeMode
): string {
  const clean = String(raw || '').trim();
  if (!clean) return fallback;
  const lower = clean.toLowerCase();
  if (lower.includes('15 min')) return 'Después de 15 minutos';
  if (lower.includes('30 min')) return 'Después de 30 minutos';
  if (lower.includes('1 hora') || lower.includes('2 horas') || lower.includes('24 horas')) {
    return 'Después de 1 hora';
  }
  if (lower.includes('manual')) return 'Cuando quites la pausa manualmente';
  return fallback;
}

function buildRulesFromRows(
  rows: Array<{ ruleKey: string; whenOccurs: string; resumeMode: string }>
): SellerPauseRulesState {
  const out: SellerPauseRulesState = { ...DEFAULT_SELLER_PAUSE_RULES };
  for (const r of rows) {
    if (r.ruleKey === 'manual') {
      out.manualResumeMode = normalizeSellerResumeMode(r.resumeMode, DEFAULT_SELLER_PAUSE_RULES.manualResumeMode);
    } else if (r.ruleKey === 'handoff') {
      out.handoffWhenOccurs = normalizeSellerWhenOccurs(r.whenOccurs, DEFAULT_SELLER_PAUSE_RULES.handoffWhenOccurs);
      out.handoffResumeMode = normalizeSellerResumeMode(r.resumeMode, DEFAULT_SELLER_PAUSE_RULES.handoffResumeMode);
    } else if (r.ruleKey === 'sale') {
      out.saleWhenOccurs = normalizeSellerWhenOccurs(r.whenOccurs, DEFAULT_SELLER_PAUSE_RULES.saleWhenOccurs);
    } else if (r.ruleKey === 'cell_reply') {
      out.cellReplyWhenOccurs = normalizeSellerWhenOccurs(r.whenOccurs, DEFAULT_SELLER_PAUSE_RULES.cellReplyWhenOccurs);
      out.cellReplyResumeMode = normalizeSellerResumeMode(r.resumeMode, DEFAULT_SELLER_PAUSE_RULES.cellReplyResumeMode);
    } else if (r.ruleKey === 'history') {
      out.historyWhenOccurs = normalizeSellerWhenOccurs(r.whenOccurs, DEFAULT_SELLER_PAUSE_RULES.historyWhenOccurs);
      out.historyResumeMode = normalizeSellerResumeMode(r.resumeMode, DEFAULT_SELLER_PAUSE_RULES.historyResumeMode);
    }
  }
  return out;
}

async function ensureAndLoadSellerSettings(
  prisma: PrismaClient,
  storeId: string
): Promise<{ channels: SellerChannelsState; rules: SellerPauseRulesState }> {
  const canQueryChannels = typeof (prisma as any)?.chatbotChannelConfig?.findMany === 'function';
  const canQueryRules = typeof (prisma as any)?.chatbotPauseRule?.findMany === 'function';
  if (!canQueryChannels || !canQueryRules) {
    return {
      channels: { ...DEFAULT_SELLER_CHANNELS },
      rules: { ...DEFAULT_SELLER_PAUSE_RULES },
    };
  }

  let [channelRows, ruleRows] = await Promise.all([
    prisma.chatbotChannelConfig.findMany({
      where: { storeId },
      select: { channel: true, isEnabled: true },
    }),
    prisma.chatbotPauseRule.findMany({
      where: { storeId },
      select: { ruleKey: true, whenOccurs: true, resumeMode: true },
    }),
  ]);

  const missingChannels = (['whatsapp'] as const).filter(
    (ch) => !channelRows.some((r) => r.channel === ch)
  );
  if (missingChannels.length > 0 && typeof (prisma as any)?.chatbotChannelConfig?.createMany === 'function') {
    await prisma.chatbotChannelConfig
      .createMany({
        data: missingChannels.map((ch) => ({
          storeId,
          channel: ch,
          isEnabled: DEFAULT_SELLER_CHANNELS[ch],
        })),
        skipDuplicates: true,
      })
      .catch(() => {});
    channelRows = await prisma.chatbotChannelConfig.findMany({
      where: { storeId },
      select: { channel: true, isEnabled: true },
    });
  }

  const defaultRuleDefs: Array<{
    ruleKey: ChatbotPauseRuleKeyType;
    whenOccurs: string;
    resumeMode: string;
  }> = [
    {
      ruleKey: 'manual',
      whenOccurs: 'El vendedor se pausa',
      resumeMode: DEFAULT_SELLER_PAUSE_RULES.manualResumeMode,
    },
    {
      ruleKey: 'handoff',
      whenOccurs: DEFAULT_SELLER_PAUSE_RULES.handoffWhenOccurs,
      resumeMode: DEFAULT_SELLER_PAUSE_RULES.handoffResumeMode,
    },
    {
      ruleKey: 'sale',
      whenOccurs: DEFAULT_SELLER_PAUSE_RULES.saleWhenOccurs,
      resumeMode: 'Cuando quites la pausa manualmente',
    },
    {
      ruleKey: 'cell_reply',
      whenOccurs: DEFAULT_SELLER_PAUSE_RULES.cellReplyWhenOccurs,
      resumeMode: DEFAULT_SELLER_PAUSE_RULES.cellReplyResumeMode,
    },
    {
      ruleKey: 'history',
      whenOccurs: DEFAULT_SELLER_PAUSE_RULES.historyWhenOccurs,
      resumeMode: DEFAULT_SELLER_PAUSE_RULES.historyResumeMode,
    },
  ];
  const missingRules = defaultRuleDefs.filter(
    (def) => !ruleRows.some((r) => r.ruleKey === def.ruleKey)
  );
  if (missingRules.length > 0 && typeof (prisma as any)?.chatbotPauseRule?.createMany === 'function') {
    await prisma.chatbotPauseRule
      .createMany({
        data: missingRules.map((def) => ({
          storeId,
          ruleKey: def.ruleKey,
          whenOccurs: def.whenOccurs,
          resumeMode: def.resumeMode,
        })),
        skipDuplicates: true,
      })
      .catch(() => {});
    ruleRows = await prisma.chatbotPauseRule.findMany({
      where: { storeId },
      select: { ruleKey: true, whenOccurs: true, resumeMode: true },
    });
  }

  return {
    channels: buildChannelsFromRows(channelRows as any),
    rules: buildRulesFromRows(ruleRows as any),
  };
}

export async function getOrCreateChatbotConfig(
  prisma: PrismaClient,
  storeId: string
): Promise<ChatbotConfigRecord> {
  if (!useDb()) {
    let existing = memConfigs.get(storeId);
    if (!existing) {
      existing = {
        id: genId('cfg'),
        storeId,
        isEnabled: true,
        sellerActive: true,
        channels: { ...DEFAULT_SELLER_CHANNELS },
        rules: { ...DEFAULT_SELLER_PAUSE_RULES },
        evolutionInstanceName: null,
        connectionStatus: 'disconnected',
        hasConnectedBefore: false,
        connectedPhone: null,
        lastQrCode: null,
        lastQrAt: null,
        lastHealthCheckAt: null,
        disconnectNotifiedAt: null,
        excludedPhones: [],
      };
      memConfigs.set(storeId, existing);
    }
    return cloneSellerConfigFields(existing);
  }

  const cached = await chatbotConfigCache.get(storeId);
  if (cached) {
    return cloneSellerConfigFields(cached);
  }
  const pending = chatbotConfigInFlight.get(storeId);
  if (pending) {
    return cloneSellerConfigFields(await pending);
  }

  const task = (async (): Promise<ChatbotConfigRecord> => {
    let row = await prisma.chatbotConfig.findUnique({ where: { storeId } });
    if (!row) {
      row = await prisma.chatbotConfig.create({
        data: { storeId, isEnabled: true, sellerActive: true, planStatus: 'active' },
      });
    }
    const sellerSettings = await ensureAndLoadSellerSettings(prisma, storeId);
    const record: ChatbotConfigRecord = {
      id: row.id,
      storeId: row.storeId,
      isEnabled: (row as any).isEnabled ?? true,
      sellerActive: (row as any).sellerActive ?? true,
      channels: sellerSettings.channels,
      rules: sellerSettings.rules,
      evolutionInstanceName: row.evolutionInstanceName,
      connectionStatus: row.connectionStatus,
      hasConnectedBefore: row.hasConnectedBefore,
      connectedPhone: row.connectedPhone,
      lastQrCode: row.lastQrCode,
      lastQrAt: toIso(row.lastQrAt),
      lastHealthCheckAt: toIso(row.lastHealthCheckAt),
      disconnectNotifiedAt: toIso(row.disconnectNotifiedAt),
      excludedPhones: normalizeExcludedPhonesList((row as any).excludedPhones),
    };
    chatbotConfigCache.setSync(storeId, cloneSellerConfigFields(record));
    return record;
  })().finally(() => {
    chatbotConfigInFlight.delete(storeId);
  });

  chatbotConfigInFlight.set(storeId, task);
  return cloneSellerConfigFields(await task);
}

export async function updateChatbotConfig(
  prisma: PrismaClient,
  storeId: string,
  patch: Partial<{
    isEnabled: boolean;
    sellerActive: boolean;
    evolutionInstanceName: string | null;
    connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
    hasConnectedBefore: boolean;
    connectedPhone: string | null;
    lastQrCode: string | null;
    lastQrAt: Date | null;
    lastHealthCheckAt: Date | null;
    disconnectNotifiedAt: Date | null;
    excludedPhones: string[];
  }>
): Promise<ChatbotConfigRecord> {
  const sanitizedPatch = {
    ...patch,
    ...(patch.excludedPhones !== undefined
      ? { excludedPhones: normalizeExcludedPhonesList(patch.excludedPhones) }
      : {}),
  };

  if (!useDb()) {
    const cur = await getOrCreateChatbotConfig(prisma, storeId);
    const updated: ChatbotConfigRecord = {
      ...cur,
      ...(sanitizedPatch.isEnabled !== undefined
        ? { isEnabled: Boolean(sanitizedPatch.isEnabled) }
        : {}),
      ...(sanitizedPatch.sellerActive !== undefined
        ? { sellerActive: Boolean(sanitizedPatch.sellerActive) }
        : {}),
      ...(sanitizedPatch.evolutionInstanceName !== undefined
        ? { evolutionInstanceName: sanitizedPatch.evolutionInstanceName }
        : {}),
      ...(sanitizedPatch.connectionStatus !== undefined
        ? { connectionStatus: sanitizedPatch.connectionStatus }
        : {}),
      ...(sanitizedPatch.hasConnectedBefore !== undefined
        ? { hasConnectedBefore: sanitizedPatch.hasConnectedBefore }
        : {}),
      ...(sanitizedPatch.connectedPhone !== undefined
        ? { connectedPhone: sanitizedPatch.connectedPhone }
        : {}),
      ...(sanitizedPatch.lastQrCode !== undefined
        ? { lastQrCode: sanitizedPatch.lastQrCode }
        : {}),
      ...(sanitizedPatch.lastQrAt !== undefined ? { lastQrAt: toIso(sanitizedPatch.lastQrAt) } : {}),
      ...(sanitizedPatch.lastHealthCheckAt !== undefined
        ? { lastHealthCheckAt: toIso(sanitizedPatch.lastHealthCheckAt) }
        : {}),
      ...(sanitizedPatch.disconnectNotifiedAt !== undefined
        ? { disconnectNotifiedAt: toIso(sanitizedPatch.disconnectNotifiedAt) }
        : {}),
      ...(sanitizedPatch.excludedPhones !== undefined
        ? { excludedPhones: [...sanitizedPatch.excludedPhones] }
        : {}),
    };
    memConfigs.set(storeId, updated);
    return cloneSellerConfigFields(updated);
  }

  const row = await prisma.chatbotConfig.upsert({
    where: { storeId },
    create: { storeId, isEnabled: true, sellerActive: true, planStatus: 'active', ...sanitizedPatch },
    update: sanitizedPatch,
  });
  const sellerSettings = await ensureAndLoadSellerSettings(prisma, storeId);
  const updatedRecord: ChatbotConfigRecord = {
    id: row.id,
    storeId: row.storeId,
    isEnabled: (row as any).isEnabled ?? true,
    sellerActive: (row as any).sellerActive ?? true,
    channels: sellerSettings.channels,
    rules: sellerSettings.rules,
    evolutionInstanceName: row.evolutionInstanceName,
    connectionStatus: row.connectionStatus,
    hasConnectedBefore: row.hasConnectedBefore,
    connectedPhone: row.connectedPhone,
    lastQrCode: row.lastQrCode,
    lastQrAt: toIso(row.lastQrAt),
    lastHealthCheckAt: toIso(row.lastHealthCheckAt),
    disconnectNotifiedAt: toIso(row.disconnectNotifiedAt),
    excludedPhones: normalizeExcludedPhonesList((row as any).excludedPhones),
  };
  chatbotConfigCache.invalidateAcrossInstances([storeId]);
  chatbotConfigCache.setSync(storeId, cloneSellerConfigFields(updatedRecord));
  return updatedRecord;
}

function normalizeSellerRulesPatch(
  base: SellerPauseRulesState,
  patch?: Partial<SellerPauseRulesState>
): SellerPauseRulesState {
  const raw = { ...base, ...(patch || {}) };
  return {
    manualResumeMode: normalizeSellerResumeMode(raw.manualResumeMode, base.manualResumeMode),
    handoffWhenOccurs: normalizeSellerWhenOccurs(raw.handoffWhenOccurs, base.handoffWhenOccurs),
    handoffResumeMode: normalizeSellerResumeMode(raw.handoffResumeMode, base.handoffResumeMode),
    saleWhenOccurs: normalizeSellerWhenOccurs(raw.saleWhenOccurs, base.saleWhenOccurs),
    cellReplyWhenOccurs: normalizeSellerWhenOccurs(raw.cellReplyWhenOccurs, base.cellReplyWhenOccurs),
    cellReplyResumeMode: normalizeSellerResumeMode(raw.cellReplyResumeMode, base.cellReplyResumeMode),
    historyWhenOccurs: normalizeSellerWhenOccurs(raw.historyWhenOccurs, base.historyWhenOccurs),
    historyResumeMode: normalizeSellerResumeMode(raw.historyResumeMode, base.historyResumeMode),
  };
}

export async function updateSellerConfig(
  prisma: PrismaClient,
  storeId: string,
  input: {
    sellerActive?: boolean;
    channels?: Partial<SellerChannelsState>;
    rules?: Partial<SellerPauseRulesState>;
  }
): Promise<ChatbotConfigRecord> {
  if (!useDb()) {
    const cur = await getOrCreateChatbotConfig(prisma, storeId);
    const updated: ChatbotConfigRecord = {
      ...cur,
      sellerActive: input.sellerActive !== undefined ? Boolean(input.sellerActive) : cur.sellerActive,
      channels: {
        ...cur.channels,
        ...(input.channels || {}),
      },
      rules: normalizeSellerRulesPatch(cur.rules, input.rules),
    };
    memConfigs.set(storeId, updated);
    return cloneSellerConfigFields(updated);
  }

  await getOrCreateChatbotConfig(prisma, storeId);

  if (input.sellerActive !== undefined) {
    await prisma.chatbotConfig.update({
      where: { storeId },
      data: { sellerActive: Boolean(input.sellerActive) },
    });
  }

  if (input.channels) {
    const channelKeys: Array<keyof SellerChannelsState> = ['whatsapp'];
    for (const ch of channelKeys) {
      if (typeof input.channels[ch] === 'boolean') {
        await prisma.chatbotChannelConfig.upsert({
          where: { storeId_channel: { storeId, channel: ch } },
          create: { storeId, channel: ch, isEnabled: Boolean(input.channels[ch]) },
          update: { isEnabled: Boolean(input.channels[ch]) },
        });
      }
    }
  }

  if (input.rules) {
    const current = await ensureAndLoadSellerSettings(prisma, storeId);
    const merged = normalizeSellerRulesPatch(current.rules, input.rules);
    const ruleUpserts: Array<{
      ruleKey: ChatbotPauseRuleKeyType;
      whenOccurs: string;
      resumeMode: string;
    }> = [
      {
        ruleKey: 'manual',
        whenOccurs: 'El vendedor se pausa',
        resumeMode: merged.manualResumeMode,
      },
      {
        ruleKey: 'handoff',
        whenOccurs: merged.handoffWhenOccurs,
        resumeMode: merged.handoffResumeMode,
      },
      {
        ruleKey: 'sale',
        whenOccurs: merged.saleWhenOccurs,
        resumeMode: 'Cuando quites la pausa manualmente',
      },
      {
        ruleKey: 'cell_reply',
        whenOccurs: merged.cellReplyWhenOccurs,
        resumeMode: merged.cellReplyResumeMode,
      },
      {
        ruleKey: 'history',
        whenOccurs: merged.historyWhenOccurs,
        resumeMode: merged.historyResumeMode,
      },
    ];

    for (const item of ruleUpserts) {
      await prisma.chatbotPauseRule.upsert({
        where: { storeId_ruleKey: { storeId, ruleKey: item.ruleKey } },
        create: {
          storeId,
          ruleKey: item.ruleKey,
          whenOccurs: item.whenOccurs,
          resumeMode: item.resumeMode,
        },
        update: {
          whenOccurs: item.whenOccurs,
          resumeMode: item.resumeMode,
        },
      });
    }
  }

  chatbotConfigCache.invalidateAcrossInstances([storeId]);
  return getOrCreateChatbotConfig(prisma, storeId);
}

export function resolveResumeModeForPauseReason(
  rules: Pick<
    SellerPauseRulesState,
    'manualResumeMode' | 'handoffResumeMode' | 'cellReplyResumeMode' | 'historyResumeMode'
  >,
  pauseReason?: ChatbotPauseReasonType | null
): string | null {
  switch (pauseReason) {
    case 'sale':
      return null;
    case 'handoff':
      return rules.handoffResumeMode;
    case 'cell_reply':
      return rules.cellReplyResumeMode;
    case 'history':
      return rules.historyResumeMode;
    case 'manual':
    default:
      return rules.manualResumeMode;
  }
}

export async function syncAutoResumeForChangedPauseRulesInRepo(
  prisma: PrismaClient,
  storeId: string,
  params: {
    prevRules: SellerPauseRulesState;
    nextRules: SellerPauseRulesState;
    excludedPhones?: string[] | null;
    now?: Date;
  }
): Promise<Array<{ conversationId: string; autoResumeAt: string | null }>> {
  const { prevRules, nextRules, excludedPhones } = params;
  const now = params.now || new Date();
  const changedByReason = new Map<ChatbotPauseReasonType, string>();

  if (
    normalizeSellerResumeMode(prevRules.manualResumeMode) !==
    normalizeSellerResumeMode(nextRules.manualResumeMode)
  ) {
    changedByReason.set('manual', nextRules.manualResumeMode);
  }
  if (
    normalizeSellerResumeMode(prevRules.handoffResumeMode) !==
    normalizeSellerResumeMode(nextRules.handoffResumeMode)
  ) {
    changedByReason.set('handoff', nextRules.handoffResumeMode);
  }
  if (
    normalizeSellerResumeMode(prevRules.cellReplyResumeMode) !==
    normalizeSellerResumeMode(nextRules.cellReplyResumeMode)
  ) {
    changedByReason.set('cell_reply', nextRules.cellReplyResumeMode);
  }
  if (
    normalizeSellerResumeMode(prevRules.historyResumeMode) !==
    normalizeSellerResumeMode(nextRules.historyResumeMode)
  ) {
    changedByReason.set('history', nextRules.historyResumeMode);
  }

  if (changedByReason.size === 0) return [];

  const computeAnchorDate = (rawLastMessageAt?: string | Date | null): Date => {
    if (!rawLastMessageAt) return now;
    const parsed = rawLastMessageAt instanceof Date ? rawLastMessageAt : new Date(rawLastMessageAt);
    return Number.isFinite(parsed.getTime()) ? parsed : now;
  };

  const updates: Array<{ conversationId: string; autoResumeAt: string | null }> = [];
  if (!useDb()) {
    for (const conv of memConversations.values()) {
      if (conv.storeId !== storeId || conv.completed || conv.mode !== 'PERSONAL') continue;
      if (isPhoneExcludedFromBot(excludedPhones, conv.customerPhone, conv.realPhone)) continue;
      const reason = conv.pauseReason || 'manual';
      const nextResumeMode = changedByReason.get(reason);
      if (!nextResumeMode) continue;
      const anchor = computeAnchorDate(conv.lastMessageAt);
      const nextAt = computeAutoResumeAt(nextResumeMode, anchor);
      const nextIso = nextAt ? nextAt.toISOString() : null;
      conv.autoResumeAt = nextIso;
      memConversations.set(conv.id, conv);
      updates.push({ conversationId: conv.id, autoResumeAt: nextIso });
    }
    return updates;
  }

  if (typeof (prisma as any)?.chatbotConversation?.findMany !== 'function') {
    return [];
  }

  const openPaused = await prisma.chatbotConversation.findMany({
    where: { storeId, completed: false, mode: 'PERSONAL' },
    select: {
      id: true,
      customerPhone: true,
      realPhone: true,
      pauseReason: true,
      lastMessageAt: true,
    },
  });

  const idsByTargetIso = new Map<string, { date: Date | null; ids: string[] }>();
  for (const row of openPaused) {
    if (isPhoneExcludedFromBot(excludedPhones, row.customerPhone, row.realPhone)) continue;
    const reason = (row.pauseReason as ChatbotPauseReasonType | null) || 'manual';
    const nextResumeMode = changedByReason.get(reason);
    if (!nextResumeMode) continue;
    const anchor = computeAnchorDate(row.lastMessageAt);
    const nextAt = computeAutoResumeAt(nextResumeMode, anchor);
    const nextIso = nextAt ? nextAt.toISOString() : null;
    const bucketKey = nextIso ?? '__NULL__';
    let bucket = idsByTargetIso.get(bucketKey);
    if (!bucket) {
      bucket = { date: nextAt, ids: [] };
      idsByTargetIso.set(bucketKey, bucket);
    }
    bucket.ids.push(row.id);
    updates.push({ conversationId: row.id, autoResumeAt: nextIso });
  }

  for (const bucket of idsByTargetIso.values()) {
    if (bucket.ids.length === 0) continue;
    await prisma.chatbotConversation.updateMany({
      where: { id: { in: bucket.ids } },
      data: { autoResumeAt: bucket.date },
    });
  }

  return updates;
}

export function computeAutoResumeAt(resumeMode: string, now: Date = new Date()): Date | null {
  const clean = String(resumeMode || '').trim().toLowerCase();
  if (clean.includes('15 min')) {
    return new Date(now.getTime() + 15 * 60 * 1000);
  }
  if (clean.includes('30 min')) {
    return new Date(now.getTime() + 30 * 60 * 1000);
  }
  if (clean.includes('1 hora')) {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }
  if (clean.includes('2 horas')) {
    return new Date(now.getTime() + 2 * 60 * 60 * 1000);
  }
  if (clean.includes('24 horas')) {
    return new Date(now.getTime() + 24 * 60 * 60 * 1000);
  }
  return null;
}

export async function listTagsForStore(
  prisma: PrismaClient,
  storeId: string
): Promise<ChatbotTagRecord[]> {
  if (!useDb()) {
    return [...(memTagsByStore.get(storeId) || [])];
  }
  if (typeof (prisma as any)?.chatbotTag?.findMany !== 'function') {
    return [];
  }
  const rows = await prisma.chatbotTag.findMany({
    where: { storeId },
    orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
    select: { id: true, storeId: true, name: true, color: true },
  });
  return rows;
}

export async function createStoreTag(
  prisma: PrismaClient,
  storeId: string,
  name: string,
  color = '#164e43'
): Promise<{ tag: ChatbotTagRecord; created: boolean }> {
  const cleanName = String(name || '').trim().slice(0, 60);
  const cleanColor = /^#[0-9a-fA-F]{3,8}$/.test(String(color || '').trim())
    ? String(color).trim()
    : '#164e43';

  if (!useDb()) {
    const list = memTagsByStore.get(storeId) || [];
    const existing = list.find((t) => t.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) return { tag: existing, created: false };
    const tag: ChatbotTagRecord = {
      id: genId('tag'),
      storeId,
      name: cleanName,
      color: cleanColor,
    };
    memTagsByStore.set(storeId, [...list, tag]);
    return { tag, created: true };
  }

  const existing = await prisma.chatbotTag.findFirst({
    where: { storeId, name: { equals: cleanName, mode: 'insensitive' } },
    select: { id: true, storeId: true, name: true, color: true },
  });
  if (existing) {
    return { tag: existing, created: false };
  }

  const created = await prisma.chatbotTag.create({
    data: { storeId, name: cleanName, color: cleanColor },
    select: { id: true, storeId: true, name: true, color: true },
  });
  return { tag: created, created: true };
}

export async function updateStoreTag(
  prisma: PrismaClient,
  storeId: string,
  tagId: string,
  patch: { name?: string; color?: string }
): Promise<{ tag: ChatbotTagRecord | null; notFound?: boolean; duplicate?: boolean }> {
  const hasName = typeof patch.name === 'string' && patch.name.trim().length > 0;
  const cleanName = hasName ? String(patch.name).trim().slice(0, 60) : undefined;
  const hasColor = typeof patch.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.color.trim());
  const cleanColor = hasColor ? String(patch.color).trim() : undefined;

  if (!useDb()) {
    const list = memTagsByStore.get(storeId) || [];
    const idx = list.findIndex((t) => t.id === tagId);
    if (idx === -1) return { tag: null, notFound: true };
    if (cleanName) {
      const collision = list.some(
        (t) => t.id !== tagId && t.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (collision) return { tag: null, duplicate: true };
    }
    const updated: ChatbotTagRecord = {
      ...list[idx],
      ...(cleanName ? { name: cleanName } : {}),
      ...(cleanColor ? { color: cleanColor } : {}),
    };
    const nextList = [...list];
    nextList[idx] = updated;
    memTagsByStore.set(storeId, nextList);
    return { tag: updated };
  }

  const existing = await prisma.chatbotTag.findFirst({
    where: { id: tagId, storeId },
    select: { id: true, storeId: true, name: true, color: true },
  });
  if (!existing) {
    return { tag: null, notFound: true };
  }

  if (cleanName) {
    const collision = await prisma.chatbotTag.findFirst({
      where: {
        storeId,
        id: { not: tagId },
        name: { equals: cleanName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (collision) {
      return { tag: null, duplicate: true };
    }
  }

  const updated = await prisma.chatbotTag.update({
    where: { id: tagId },
    data: {
      ...(cleanName ? { name: cleanName } : {}),
      ...(cleanColor ? { color: cleanColor } : {}),
    },
    select: { id: true, storeId: true, name: true, color: true },
  });
  return { tag: updated };
}

export async function deleteStoreTag(
  prisma: PrismaClient,
  storeId: string,
  tagId: string
): Promise<boolean> {
  if (!useDb()) {
    const list = memTagsByStore.get(storeId) || [];
    const next = list.filter((t) => t.id !== tagId);
    if (next.length === list.length) return false;
    memTagsByStore.set(storeId, next);
    for (const [convId, tagIds] of memConvTags.entries()) {
      const filtered = tagIds.filter((id) => id !== tagId);
      memConvTags.set(convId, filtered);
      const conv = memConversations.get(convId);
      if (conv && conv.storeId === storeId) {
        conv.tagIds = filtered;
        memConversations.set(convId, conv);
      }
    }
    return true;
  }

  const res = await prisma.chatbotTag.deleteMany({
    where: { id: tagId, storeId },
  });
  return res.count > 0;
}

export async function setConversationTags(
  prisma: PrismaClient,
  conversationId: string,
  storeId: string,
  tagIds: string[]
): Promise<string[]> {
  const uniqueIds = Array.from(
    new Set(tagIds.map((id) => String(id || '').trim()).filter(Boolean))
  );

  if (!useDb()) {
    const storeTags = new Set((memTagsByStore.get(storeId) || []).map((t) => t.id));
    const validIds = uniqueIds.filter((id) => storeTags.has(id));
    memConvTags.set(conversationId, validIds);
    const conv = memConversations.get(conversationId);
    if (conv) {
      conv.tagIds = [...validIds];
      memConversations.set(conversationId, conv);
    }
    return validIds;
  }

  const validTags =
    uniqueIds.length > 0
      ? await prisma.chatbotTag.findMany({
          where: { storeId, id: { in: uniqueIds } },
          select: { id: true },
        })
      : [];
  const validIds = validTags.map((t) => t.id);

  await prisma.$transaction([
    prisma.chatbotConversationTag.deleteMany({ where: { conversationId } }),
    ...(validIds.length > 0
      ? [
          prisma.chatbotConversationTag.createMany({
            data: validIds.map((tagId) => ({ conversationId, tagId })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);

  return validIds;
}

export async function reactivatePausedConversations(
  prisma: PrismaClient,
  storeId: string,
  excludedPhones?: string[] | null
): Promise<string[]> {
  if (!useDb()) {
    const updatedIds: string[] = [];
    for (const conv of memConversations.values()) {
      if (
        conv.storeId === storeId &&
        !conv.completed &&
        conv.mode === 'PERSONAL' &&
        !isPhoneExcludedFromBot(excludedPhones, conv.customerPhone, conv.realPhone)
      ) {
        conv.mode = 'IA';
        conv.autoResumeAt = null;
        conv.pauseReason = null;
        memConversations.set(conv.id, conv);
        updatedIds.push(conv.id);
      }
    }
    return updatedIds;
  }

  const paused = await prisma.chatbotConversation.findMany({
    where: { storeId, completed: false, mode: 'PERSONAL' },
    select: { id: true, customerPhone: true, realPhone: true },
  });
  const eligibleIds = paused
    .filter((c) => !isPhoneExcludedFromBot(excludedPhones, c.customerPhone, c.realPhone))
    .map((c) => c.id);

  if (eligibleIds.length > 0) {
    await prisma.chatbotConversation.updateMany({
      where: { id: { in: eligibleIds } },
      data: { mode: 'IA', autoResumeAt: null, pauseReason: null },
    });
  }
  return eligibleIds;
}

export async function autoResumeExpiredConversations(
  prisma: PrismaClient,
  storeId: string,
  excludedPhones?: string[] | null
): Promise<string[]> {
  const now = new Date();
  if (!useDb()) {
    const resumedIds: string[] = [];
    for (const conv of memConversations.values()) {
      if (
        conv.storeId === storeId &&
        !conv.completed &&
        conv.mode === 'PERSONAL' &&
        conv.autoResumeAt &&
        new Date(conv.autoResumeAt).getTime() <= now.getTime() &&
        !isPhoneExcludedFromBot(excludedPhones, conv.customerPhone, conv.realPhone)
      ) {
        conv.mode = 'IA';
        conv.autoResumeAt = null;
        conv.pauseReason = null;
        memConversations.set(conv.id, conv);
        resumedIds.push(conv.id);
      }
    }
    return resumedIds;
  }

  if (typeof (prisma as any)?.chatbotConversation?.findMany !== 'function') {
    return [];
  }

  const due = await prisma.chatbotConversation.findMany({
    where: {
      storeId,
      completed: false,
      mode: 'PERSONAL',
      autoResumeAt: { lte: now },
    },
    select: { id: true, customerPhone: true, realPhone: true },
  });
  const eligibleIds = due
    .filter((c) => !isPhoneExcludedFromBot(excludedPhones, c.customerPhone, c.realPhone))
    .map((c) => c.id);

  if (eligibleIds.length > 0) {
    await prisma.chatbotConversation.updateMany({
      where: { id: { in: eligibleIds } },
      data: { mode: 'IA', autoResumeAt: null, pauseReason: null },
    });
  }
  return eligibleIds;
}

export async function findStoreIdsWithExpiredAutoResumeInRepo(
  prisma: PrismaClient,
  now: Date = new Date()
): Promise<string[]> {
  if (!useDb()) {
    const storeIds = new Set<string>();
    for (const conv of memConversations.values()) {
      if (
        !conv.completed &&
        conv.mode === 'PERSONAL' &&
        conv.autoResumeAt &&
        new Date(conv.autoResumeAt).getTime() <= now.getTime()
      ) {
        storeIds.add(conv.storeId);
      }
    }
    return Array.from(storeIds);
  }
  if (typeof (prisma as any)?.chatbotConversation?.findMany !== 'function') {
    return [];
  }
  const rows = await prisma.chatbotConversation.findMany({
    where: {
      completed: false,
      mode: 'PERSONAL',
      autoResumeAt: { lte: now },
    },
    distinct: ['storeId'],
    select: { storeId: true },
  });
  return rows.map((r) => r.storeId);
}

export async function listConversationsForStore(
  prisma: PrismaClient,
  storeId: string,
  opts?: { messagesLimit?: number }
): Promise<ChatbotConversationRecord[]> {
  const cutoff = getChatbotRetentionCutoff();
  const cutoffMs = cutoff.getTime();
  const safeMsgLimit = Math.min(Math.max(Math.trunc(Number(opts?.messagesLimit) || 25), 1), 150);

  if (!useDb()) {
    const list = Array.from(memConversations.values())
      .filter((c) => c.storeId === storeId)
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
      .map((c) => {
        const recentMessages = (memMessages.get(c.id) || []).filter(
          (m) => new Date(m.createdAt).getTime() >= cutoffMs
        );
        const allExpired =
          recentMessages.length === 0 && new Date(c.lastMessageAt).getTime() < cutoffMs;
        const crm = extractCrmMeta(c.cartData);
        return {
          ...c,
          isSale: c.isSale ?? crm.isSale,
          pauseReason: c.pauseReason ?? crm.pauseReason,
          unsubscribed: c.unsubscribed ?? crm.unsubscribed,
          contactEmail: c.contactEmail ?? crm.contactEmail,
          contactCountry: c.contactCountry ?? crm.contactCountry,
          contactLanguage: c.contactLanguage ?? crm.contactLanguage,
          contactPermission: c.contactPermission !== undefined ? c.contactPermission : crm.contactPermission,
          createdAt: c.createdAt || c.lastMessageAt,
          channel: c.channel || 'whatsapp',
          leadTemperature: c.leadTemperature ?? null,
          autoResumeAt: c.autoResumeAt ?? null,
          tagIds: [...(memConvTags.get(c.id) || c.tagIds || [])],
          ...(allExpired
            ? {
                completed: false,
                unreadCount: 0,
                autoResumeAt: null,
                cartData: preserveCartCrmMeta(c.cartData, createEmptyCartState()),
                cartUpdatedAt: null,
                lastMessagePreview: '',
              }
            : {}),
          messages: recentMessages.slice(-safeMsgLimit),
        };
      });
    return list;
  }

  const rows = await prisma.chatbotConversation.findMany({
    where: { storeId },
    orderBy: { lastMessageAt: 'desc' },
    take: 60,
    include: {
      tags: { select: { tagId: true } },
      messages: {
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: 'desc' },
        take: safeMsgLimit,
      },
    },
  });

  return rows.map((r) => {
    const allExpired = r.messages.length === 0 && r.lastMessageAt.getTime() < cutoffMs;
    const effectiveCartData = allExpired
      ? preserveCartCrmMeta(r.cartData, createEmptyCartState())
      : r.cartData;
    const crm = extractCrmMeta(effectiveCartData);
    return {
      id: r.id,
      storeId: r.storeId,
      channel: ((r as any).channel as ChatbotChannelType) || 'whatsapp',
      customerPhone: r.customerPhone,
      realPhone: r.realPhone ?? null,
      customerName: r.customerName,
      mode: r.mode,
      completed: allExpired ? false : r.completed,
      unreadCount: allExpired ? 0 : r.unreadCount,
      leadTemperature: ((r as any).leadTemperature as ChatbotLeadTemperatureType | null) ?? null,
      autoResumeAt: allExpired ? null : toIso((r as any).autoResumeAt),
      tagIds: Array.isArray((r as any).tags) ? (r as any).tags.map((t: any) => t.tagId) : [],
      cartData: effectiveCartData,
      cartUpdatedAt: allExpired ? null : toIso(r.cartUpdatedAt),
      rateLimitWindowStart: allExpired ? null : toIso(r.rateLimitWindowStart),
      rateLimitCount: allExpired ? 0 : r.rateLimitCount,
      rateLimitBlockedUntil: allExpired ? null : toIso(r.rateLimitBlockedUntil),
      createdAt: (r.createdAt || r.lastMessageAt).toISOString(),
      lastMessageAt: r.lastMessageAt.toISOString(),
      lastMessagePreview: allExpired ? '' : r.lastMessagePreview,
      isSale: (r as any).isSale ?? crm.isSale,
      pauseReason: ((r as any).pauseReason as ChatbotPauseReasonType | null) ?? crm.pauseReason,
      unsubscribed: (r as any).unsubscribed ?? crm.unsubscribed,
      contactEmail: (r as any).contactEmail ?? crm.contactEmail,
      contactCountry: (r as any).contactCountry ?? crm.contactCountry,
      contactLanguage: (r as any).contactLanguage ?? crm.contactLanguage,
      contactPermission:
        typeof (r as any).contactPermission === 'boolean'
          ? (r as any).contactPermission
          : crm.contactPermission,
      messages: [...r.messages].reverse().map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        sender: m.sender,
        text: m.text,
        mediaUrl: (m as any).mediaUrl ?? null,
        mediaType: ((m as any).mediaType as ChatbotMediaType | null) ?? null,
        mediaMimeType: (m as any).mediaMimeType ?? null,
        mediaFileName: (m as any).mediaFileName ?? null,
        externalMessageId: m.externalMessageId,
        deliveryStatus: m.deliveryStatus,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  });
}

export async function listMessagesForConversation(
  prisma: PrismaClient,
  storeId: string,
  conversationId: string,
  limit = 120
): Promise<{ found: boolean; messages: ChatbotMessageRecord[] }> {
  const cutoff = getChatbotRetentionCutoff();
  const cutoffMs = cutoff.getTime();
  const safeLimit = Math.min(Math.max(Math.trunc(Number(limit) || 120), 1), 300);

  if (!useDb()) {
    const conv = memConversations.get(conversationId);
    if (!conv || conv.storeId !== storeId) {
      return { found: false, messages: [] };
    }
    const recent = (memMessages.get(conversationId) || [])
      .filter((m) => new Date(m.createdAt).getTime() >= cutoffMs)
      .slice(-safeLimit);
    return { found: true, messages: recent };
  }

  const conv = await prisma.chatbotConversation.findFirst({
    where: { id: conversationId, storeId },
    select: { id: true },
  });
  if (!conv) {
    return { found: false, messages: [] };
  }

  const rows = await prisma.chatbotMessage.findMany({
    where: {
      conversationId,
      createdAt: { gte: cutoff },
    },
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
  });

  const messages: ChatbotMessageRecord[] = [...rows].reverse().map((m) => ({
    id: m.id,
    conversationId: m.conversationId,
    sender: m.sender,
    text: m.text,
    mediaUrl: (m as any).mediaUrl ?? null,
    mediaType: ((m as any).mediaType as ChatbotMediaType | null) ?? null,
    mediaMimeType: (m as any).mediaMimeType ?? null,
    mediaFileName: (m as any).mediaFileName ?? null,
    externalMessageId: m.externalMessageId,
    deliveryStatus: m.deliveryStatus,
    createdAt: m.createdAt.toISOString(),
  }));

  return { found: true, messages };
}

function inferEffectiveRealPhone(customerPhone: string, cleanRealPhone: string | null): string | null {
  if (cleanRealPhone) return cleanRealPhone;
  const trimmed = String(customerPhone || '').trim().toLowerCase();
  const digits = trimmed.includes('@')
    ? trimmed.split('@')[0].split(':')[0].split('.')[0].replace(/\D/g, '')
    : trimmed.replace(/\D/g, '');
  if (!digits || digits.length < 7 || digits.length > 15) return null;
  if (
    trimmed.endsWith('@s.whatsapp.net') ||
    trimmed.endsWith('@c.us') ||
    trimmed.endsWith('@hosted') ||
    (!trimmed.includes('@') && digits.length < 13)
  ) {
    return digits;
  }
  return null;
}

export async function getOrCreateConversation(
  prisma: PrismaClient,
  storeId: string,
  customerPhone: string,
  customerName?: string | null,
  realPhone?: string | null
): Promise<{ conversation: ChatbotConversationRecord; isNew: boolean }> {
  const bareDigits = customerPhone.includes('@')
    ? customerPhone.split('@')[0].split(':')[0].split('.')[0].replace(/\D/g, '')
    : null;
  const cleanRealPhone = realPhone ? String(realPhone).replace(/\D/g, '') || null : null;
  const effectiveRealPhone = inferEffectiveRealPhone(customerPhone, cleanRealPhone);
  const storedRealPhone = cleanRealPhone || effectiveRealPhone;

  const cutoff = getChatbotRetentionCutoff();
  const cutoffMs = cutoff.getTime();

  if (!useDb()) {
    let existing = Array.from(memConversations.values()).find(
      (c) => c.storeId === storeId && c.customerPhone === customerPhone
    );
    if (!existing && bareDigits) {
      existing = Array.from(memConversations.values()).find(
        (c) => c.storeId === storeId && c.customerPhone === bareDigits
      );
      if (existing) {
        existing.customerPhone = customerPhone;
      }
    }
    if (!existing && effectiveRealPhone) {
      const pnJids = new Set([
        effectiveRealPhone,
        `${effectiveRealPhone}@s.whatsapp.net`,
        `${effectiveRealPhone}@c.us`,
      ]);
      const candidates = Array.from(memConversations.values())
        .filter(
          (c) =>
            c.storeId === storeId &&
            (c.realPhone === effectiveRealPhone || pnJids.has(c.customerPhone))
        )
        .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
      existing = candidates[0];
    }
    if (existing) {
      if (storedRealPhone && !existing.realPhone) {
        existing.realPhone = storedRealPhone;
      } else if (cleanRealPhone && existing.realPhone !== cleanRealPhone) {
        existing.realPhone = cleanRealPhone;
      }
      memConversations.set(existing.id, existing);
      const recentMessages = (memMessages.get(existing.id) || []).filter(
        (m) => new Date(m.createdAt).getTime() >= cutoffMs
      );
      const allExpired =
        recentMessages.length === 0 && new Date(existing.lastMessageAt).getTime() < cutoffMs;
      const legacyCrm = extractCrmMeta(existing.cartData);
      return {
        conversation: {
          ...existing,
          isSale: existing.isSale ?? legacyCrm.isSale,
          pauseReason: existing.pauseReason ?? legacyCrm.pauseReason,
          unsubscribed: existing.unsubscribed ?? legacyCrm.unsubscribed,
          contactEmail: existing.contactEmail ?? legacyCrm.contactEmail,
          contactCountry: existing.contactCountry ?? legacyCrm.contactCountry,
          contactLanguage: existing.contactLanguage ?? legacyCrm.contactLanguage,
          contactPermission:
            existing.contactPermission !== undefined
              ? existing.contactPermission
              : legacyCrm.contactPermission,
          createdAt: existing.createdAt || existing.lastMessageAt,
          ...(allExpired
            ? {
                completed: false,
                unreadCount: 0,
                cartData: preserveCartCrmMeta(existing.cartData, createEmptyCartState()),
                cartUpdatedAt: null,
                lastMessagePreview: '',
              }
            : {}),
          messages: recentMessages,
        },
        isNew: false,
      };
    }
    const id = genId('conv');
    const nowIso = new Date().toISOString();
    const created: ChatbotConversationRecord = {
      id,
      storeId,
      channel: 'whatsapp',
      customerPhone,
      realPhone: storedRealPhone,
      customerName: customerName || null,
      mode: 'IA',
      completed: false,
      unreadCount: 0,
      leadTemperature: null,
      autoResumeAt: null,
      tagIds: [],
      cartData: createEmptyCartState(),
      cartUpdatedAt: null,
      rateLimitWindowStart: null,
      rateLimitCount: 0,
      rateLimitBlockedUntil: null,
      createdAt: nowIso,
      lastMessageAt: nowIso,
      lastMessagePreview: '',
      isSale: false,
      pauseReason: null,
      unsubscribed: false,
      contactEmail: null,
      contactCountry: null,
      contactLanguage: null,
      contactPermission: true,
      messages: [],
    };
    memConversations.set(id, created);
    memMessages.set(id, []);
    memConvTags.set(id, []);
    return { conversation: { ...created }, isNew: true };
  }

  const recentMsgInclude = {
    tags: { select: { tagId: true } },
    messages: {
      where: { createdAt: { gte: cutoff } },
      orderBy: { createdAt: 'desc' as const },
      take: 30,
    },
  };

  let row = await prisma.chatbotConversation.findUnique({
    where: { storeId_customerPhone: { storeId, customerPhone } },
    include: recentMsgInclude,
  });
  if (!row && bareDigits) {
    const legacyRow = await prisma.chatbotConversation.findUnique({
      where: { storeId_customerPhone: { storeId, customerPhone: bareDigits } },
      include: recentMsgInclude,
    });
    if (legacyRow) {
      row = await prisma.chatbotConversation
        .update({
          where: { id: legacyRow.id },
          data: {
            customerPhone,
            ...(storedRealPhone && !legacyRow.realPhone ? { realPhone: storedRealPhone } : {}),
          },
          include: recentMsgInclude,
        })
        .catch(() => legacyRow);
    }
  }
  if (!row && effectiveRealPhone && typeof (prisma.chatbotConversation as any)?.findFirst === 'function') {
    row = await prisma.chatbotConversation.findFirst({
      where: {
        storeId,
        OR: [
          { realPhone: effectiveRealPhone },
          { customerPhone: effectiveRealPhone },
          { customerPhone: `${effectiveRealPhone}@s.whatsapp.net` },
          { customerPhone: `${effectiveRealPhone}@c.us` },
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      include: recentMsgInclude,
    });
  }
  if (row && storedRealPhone && (!row.realPhone || (cleanRealPhone && row.realPhone !== cleanRealPhone))) {
    row = await prisma.chatbotConversation
      .update({
        where: { id: row.id },
        data: { realPhone: cleanRealPhone || storedRealPhone },
        include: recentMsgInclude,
      })
      .catch(() => row);
  }
  let isNew = false;
  if (!row) {
    isNew = true;
    row = await prisma.chatbotConversation.create({
      data: {
        storeId,
        channel: 'whatsapp',
        customerPhone,
        realPhone: storedRealPhone,
        customerName: customerName || null,
        mode: 'IA',
        completed: false,
        cartData: createEmptyCartState() as any,
      },
      include: recentMsgInclude,
    });
  }
  const allExpired = row.messages.length === 0 && row.lastMessageAt.getTime() < cutoffMs;
  const effectiveCartData = allExpired
    ? preserveCartCrmMeta(row.cartData, createEmptyCartState())
    : row.cartData;
  const crm = extractCrmMeta(effectiveCartData);
  return {
    isNew,
    conversation: {
      id: row.id,
      storeId: row.storeId,
      channel: ((row as any).channel as ChatbotChannelType) || 'whatsapp',
      customerPhone: row.customerPhone,
      realPhone: row.realPhone ?? null,
      customerName: row.customerName,
      mode: row.mode,
      completed: allExpired ? false : row.completed,
      unreadCount: allExpired ? 0 : row.unreadCount,
      leadTemperature: ((row as any).leadTemperature as ChatbotLeadTemperatureType | null) ?? null,
      autoResumeAt: allExpired ? null : toIso((row as any).autoResumeAt),
      tagIds: Array.isArray((row as any).tags) ? (row as any).tags.map((t: any) => t.tagId) : [],
      cartData: effectiveCartData,
      cartUpdatedAt: allExpired ? null : toIso(row.cartUpdatedAt),
      rateLimitWindowStart: allExpired ? null : toIso(row.rateLimitWindowStart),
      rateLimitCount: allExpired ? 0 : row.rateLimitCount,
      rateLimitBlockedUntil: allExpired ? null : toIso(row.rateLimitBlockedUntil),
      createdAt: (row.createdAt || row.lastMessageAt).toISOString(),
      lastMessageAt: row.lastMessageAt.toISOString(),
      lastMessagePreview: allExpired ? '' : row.lastMessagePreview,
      isSale: (row as any).isSale ?? crm.isSale,
      pauseReason: ((row as any).pauseReason as ChatbotPauseReasonType | null) ?? crm.pauseReason,
      unsubscribed: (row as any).unsubscribed ?? crm.unsubscribed,
      contactEmail: (row as any).contactEmail ?? crm.contactEmail,
      contactCountry: (row as any).contactCountry ?? crm.contactCountry,
      contactLanguage: (row as any).contactLanguage ?? crm.contactLanguage,
      contactPermission:
        typeof (row as any).contactPermission === 'boolean'
          ? (row as any).contactPermission
          : crm.contactPermission,
      messages: [...row.messages].reverse().map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        sender: m.sender,
        text: m.text,
        mediaUrl: (m as any).mediaUrl ?? null,
        mediaType: ((m as any).mediaType as ChatbotMediaType | null) ?? null,
        mediaMimeType: (m as any).mediaMimeType ?? null,
        mediaFileName: (m as any).mediaFileName ?? null,
        externalMessageId: m.externalMessageId,
        deliveryStatus: m.deliveryStatus,
        createdAt: m.createdAt.toISOString(),
      })),
    },
  };
}

export async function getConversationMetaById(
  prisma: PrismaClient,
  conversationId: string
): Promise<{
  id: string;
  storeId: string;
  channel: ChatbotChannelType;
  customerPhone: string;
  realPhone: string | null;
  customerName: string | null;
  mode: 'IA' | 'PERSONAL';
  completed: boolean;
  unreadCount: number;
  leadTemperature: ChatbotLeadTemperatureType | null;
  autoResumeAt: string | null;
  isSale: boolean;
  pauseReason: ChatbotPauseReasonType | null;
  unsubscribed: boolean;
  contactEmail: string | null;
  contactCountry: string | null;
  contactLanguage: string | null;
  contactPermission: boolean;
  cartData: any;
} | null> {
  if (!useDb()) {
    const c = memConversations.get(conversationId);
    if (!c) return null;
    const crm = extractCrmMeta(c.cartData);
    return {
      id: c.id,
      storeId: c.storeId,
      channel: c.channel || 'whatsapp',
      customerPhone: c.customerPhone,
      realPhone: c.realPhone ?? null,
      customerName: c.customerName,
      mode: c.mode,
      completed: c.completed,
      unreadCount: c.unreadCount,
      leadTemperature: c.leadTemperature ?? null,
      autoResumeAt: c.autoResumeAt ?? null,
      isSale: c.isSale ?? crm.isSale,
      pauseReason: c.pauseReason ?? crm.pauseReason,
      unsubscribed: c.unsubscribed ?? crm.unsubscribed,
      contactEmail: c.contactEmail ?? crm.contactEmail,
      contactCountry: c.contactCountry ?? crm.contactCountry,
      contactLanguage: c.contactLanguage ?? crm.contactLanguage,
      contactPermission: c.contactPermission !== undefined ? c.contactPermission : crm.contactPermission,
      cartData: c.cartData ?? createEmptyCartState(),
    };
  }
  const r = await prisma.chatbotConversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      storeId: true,
      channel: true,
      customerPhone: true,
      realPhone: true,
      customerName: true,
      mode: true,
      completed: true,
      unreadCount: true,
      leadTemperature: true,
      autoResumeAt: true,
      isSale: true,
      pauseReason: true,
      unsubscribed: true,
      contactEmail: true,
      contactCountry: true,
      contactLanguage: true,
      contactPermission: true,
      cartData: true,
    },
  });
  if (!r) return null;
  const crm = extractCrmMeta(r.cartData);
  return {
    id: r.id,
    storeId: r.storeId,
    channel: (r.channel as ChatbotChannelType) || 'whatsapp',
    customerPhone: r.customerPhone,
    realPhone: r.realPhone ?? null,
    customerName: r.customerName,
    mode: r.mode,
    completed: r.completed,
    unreadCount: r.unreadCount,
    leadTemperature: (r.leadTemperature as ChatbotLeadTemperatureType | null) ?? null,
    autoResumeAt: toIso(r.autoResumeAt),
    isSale: (r as any).isSale ?? crm.isSale,
    pauseReason: ((r as any).pauseReason as ChatbotPauseReasonType | null) ?? crm.pauseReason,
    unsubscribed: (r as any).unsubscribed ?? crm.unsubscribed,
    contactEmail: (r as any).contactEmail ?? crm.contactEmail,
    contactCountry: (r as any).contactCountry ?? crm.contactCountry,
    contactLanguage: (r as any).contactLanguage ?? crm.contactLanguage,
    contactPermission:
      typeof (r as any).contactPermission === 'boolean'
        ? (r as any).contactPermission
        : crm.contactPermission,
    cartData: r.cartData ?? createEmptyCartState(),
  };
}

export async function getConversationById(
  prisma: PrismaClient,
  conversationId: string
): Promise<ChatbotConversationRecord | null> {
  const cutoff = getChatbotRetentionCutoff();
  const cutoffMs = cutoff.getTime();

  if (!useDb()) {
    const c = memConversations.get(conversationId);
    if (!c) return null;
    const recentMessages = (memMessages.get(c.id) || []).filter(
      (m) => new Date(m.createdAt).getTime() >= cutoffMs
    );
    const allExpired =
      recentMessages.length === 0 && new Date(c.lastMessageAt).getTime() < cutoffMs;
    const effectiveCartData = allExpired
      ? preserveCartCrmMeta(c.cartData, createEmptyCartState())
      : c.cartData;
    const legacyCrm = extractCrmMeta(effectiveCartData);
    return {
      ...c,
      isSale: c.isSale ?? legacyCrm.isSale,
      pauseReason: c.pauseReason ?? legacyCrm.pauseReason,
      unsubscribed: c.unsubscribed ?? legacyCrm.unsubscribed,
      contactEmail: c.contactEmail ?? legacyCrm.contactEmail,
      contactCountry: c.contactCountry ?? legacyCrm.contactCountry,
      contactLanguage: c.contactLanguage ?? legacyCrm.contactLanguage,
      contactPermission:
        c.contactPermission !== undefined ? c.contactPermission : legacyCrm.contactPermission,
      createdAt: c.createdAt || c.lastMessageAt,
      channel: c.channel || 'whatsapp',
      leadTemperature: c.leadTemperature ?? null,
      autoResumeAt: c.autoResumeAt ?? null,
      tagIds: [...(memConvTags.get(c.id) || c.tagIds || [])],
      ...(allExpired
        ? {
            completed: false,
            unreadCount: 0,
            autoResumeAt: null,
            cartData: effectiveCartData,
            cartUpdatedAt: null,
            lastMessagePreview: '',
          }
        : {}),
      messages: recentMessages,
    };
  }
  const r = await prisma.chatbotConversation.findUnique({
    where: { id: conversationId },
    include: {
      tags: { select: { tagId: true } },
      messages: {
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: 'desc' },
        take: 120,
      },
    },
  });
  if (!r) return null;
  const allExpired = r.messages.length === 0 && r.lastMessageAt.getTime() < cutoffMs;
  const effectiveCartData = allExpired
    ? preserveCartCrmMeta(r.cartData, createEmptyCartState())
    : r.cartData;
  const crm = extractCrmMeta(effectiveCartData);
  return {
    id: r.id,
    storeId: r.storeId,
    channel: ((r as any).channel as ChatbotChannelType) || 'whatsapp',
    customerPhone: r.customerPhone,
    realPhone: r.realPhone ?? null,
    customerName: r.customerName,
    mode: r.mode,
    completed: allExpired ? false : r.completed,
    unreadCount: allExpired ? 0 : r.unreadCount,
    leadTemperature: ((r as any).leadTemperature as ChatbotLeadTemperatureType | null) ?? null,
    autoResumeAt: allExpired ? null : toIso((r as any).autoResumeAt),
    tagIds: Array.isArray((r as any).tags) ? (r as any).tags.map((t: any) => t.tagId) : [],
    cartData: effectiveCartData,
    cartUpdatedAt: allExpired ? null : toIso(r.cartUpdatedAt),
    rateLimitWindowStart: allExpired ? null : toIso(r.rateLimitWindowStart),
    rateLimitCount: allExpired ? 0 : r.rateLimitCount,
    rateLimitBlockedUntil: allExpired ? null : toIso(r.rateLimitBlockedUntil),
    createdAt: (r.createdAt || r.lastMessageAt).toISOString(),
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastMessagePreview: allExpired ? '' : r.lastMessagePreview,
    isSale: (r as any).isSale ?? crm.isSale,
    pauseReason: ((r as any).pauseReason as ChatbotPauseReasonType | null) ?? crm.pauseReason,
    unsubscribed: (r as any).unsubscribed ?? crm.unsubscribed,
    contactEmail: (r as any).contactEmail ?? crm.contactEmail,
    contactCountry: (r as any).contactCountry ?? crm.contactCountry,
    contactLanguage: (r as any).contactLanguage ?? crm.contactLanguage,
    contactPermission:
      typeof (r as any).contactPermission === 'boolean'
        ? (r as any).contactPermission
        : crm.contactPermission,
    messages: [...r.messages].reverse().map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      sender: m.sender,
      text: m.text,
      mediaUrl: (m as any).mediaUrl ?? null,
      mediaType: ((m as any).mediaType as ChatbotMediaType | null) ?? null,
      mediaMimeType: (m as any).mediaMimeType ?? null,
      mediaFileName: (m as any).mediaFileName ?? null,
      externalMessageId: m.externalMessageId,
      deliveryStatus: m.deliveryStatus,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function updateConversationFields(
  prisma: PrismaClient,
  conversationId: string,
  patch: Partial<{
    channel: ChatbotChannelType;
    customerPhone: string;
    realPhone: string | null;
    customerName: string | null;
    mode: 'IA' | 'PERSONAL';
    completed: boolean;
    unreadCount: number;
    leadTemperature: ChatbotLeadTemperatureType | null;
    autoResumeAt: Date | null;
    isSale: boolean;
    pauseReason: ChatbotPauseReasonType | null;
    unsubscribed: boolean;
    contactEmail: string | null;
    contactCountry: string | null;
    contactLanguage: string | null;
    contactPermission: boolean;
    cartData: any;
    cartUpdatedAt: Date | null;
    rateLimitWindowStart: Date | null;
    rateLimitCount: number;
    rateLimitBlockedUntil: Date | null;
    lastMessageAt: Date;
    lastMessagePreview: string;
  }>
): Promise<void> {
  if (!useDb()) {
    const cur = memConversations.get(conversationId);
    if (!cur) return;
    const updated: ChatbotConversationRecord = {
      ...cur,
      ...(patch.channel !== undefined ? { channel: patch.channel } : {}),
      ...(patch.customerPhone !== undefined ? { customerPhone: patch.customerPhone } : {}),
      ...(patch.realPhone !== undefined ? { realPhone: patch.realPhone } : {}),
      ...(patch.customerName !== undefined ? { customerName: patch.customerName } : {}),
      ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
      ...(patch.completed !== undefined ? { completed: patch.completed } : {}),
      ...(patch.unreadCount !== undefined ? { unreadCount: patch.unreadCount } : {}),
      ...(patch.leadTemperature !== undefined ? { leadTemperature: patch.leadTemperature } : {}),
      ...(patch.autoResumeAt !== undefined ? { autoResumeAt: toIso(patch.autoResumeAt) } : {}),
      ...(patch.isSale !== undefined ? { isSale: patch.isSale } : {}),
      ...(patch.pauseReason !== undefined ? { pauseReason: patch.pauseReason } : {}),
      ...(patch.unsubscribed !== undefined ? { unsubscribed: patch.unsubscribed } : {}),
      ...(patch.contactEmail !== undefined ? { contactEmail: patch.contactEmail } : {}),
      ...(patch.contactCountry !== undefined ? { contactCountry: patch.contactCountry } : {}),
      ...(patch.contactLanguage !== undefined ? { contactLanguage: patch.contactLanguage } : {}),
      ...(patch.contactPermission !== undefined ? { contactPermission: patch.contactPermission } : {}),
      ...(patch.cartData !== undefined ? { cartData: patch.cartData } : {}),
      ...(patch.cartUpdatedAt !== undefined ? { cartUpdatedAt: toIso(patch.cartUpdatedAt) } : {}),
      ...(patch.rateLimitWindowStart !== undefined
        ? { rateLimitWindowStart: toIso(patch.rateLimitWindowStart) }
        : {}),
      ...(patch.rateLimitCount !== undefined ? { rateLimitCount: patch.rateLimitCount } : {}),
      ...(patch.rateLimitBlockedUntil !== undefined
        ? { rateLimitBlockedUntil: toIso(patch.rateLimitBlockedUntil) }
        : {}),
      ...(patch.lastMessageAt !== undefined ? { lastMessageAt: patch.lastMessageAt.toISOString() } : {}),
      ...(patch.lastMessagePreview !== undefined ? { lastMessagePreview: patch.lastMessagePreview } : {}),
    };
    memConversations.set(conversationId, updated);
    return;
  }

  await prisma.chatbotConversation.update({
    where: { id: conversationId },
    data: patch,
  });
}

export async function updateConversation(
  prisma: PrismaClient,
  conversationId: string,
  patch: Partial<{
    channel: ChatbotChannelType;
    realPhone: string | null;
    customerName: string | null;
    mode: 'IA' | 'PERSONAL';
    completed: boolean;
    unreadCount: number;
    leadTemperature: ChatbotLeadTemperatureType | null;
    autoResumeAt: Date | null;
    isSale: boolean;
    pauseReason: ChatbotPauseReasonType | null;
    unsubscribed: boolean;
    contactEmail: string | null;
    contactCountry: string | null;
    contactLanguage: string | null;
    contactPermission: boolean;
    cartData: any;
    cartUpdatedAt: Date | null;
    rateLimitWindowStart: Date | null;
    rateLimitCount: number;
    rateLimitBlockedUntil: Date | null;
    lastMessageAt: Date;
    lastMessagePreview: string;
  }>
): Promise<ChatbotConversationRecord | null> {
  await updateConversationFields(prisma, conversationId, patch);
  return getConversationById(prisma, conversationId);
}

export async function appendChatMessage(
  prisma: PrismaClient,
  params: {
    conversationId: string;
    sender: 'client' | 'bot' | 'store';
    text: string;
    mediaUrl?: string | null;
    mediaType?: ChatbotMediaType | null;
    mediaMimeType?: string | null;
    mediaFileName?: string | null;
    externalMessageId?: string | null;
    deliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed';
    incrementUnread?: boolean;
    createdAt?: Date | string | null;
  }
): Promise<ChatbotMessageRecord | null> {
  const parsedCustomDate = params.createdAt ? new Date(params.createdAt) : null;
  const msgDate =
    parsedCustomDate && Number.isFinite(parsedCustomDate.getTime()) ? parsedCustomDate : new Date();
  const isCustomHistorical = Boolean(
    parsedCustomDate && Number.isFinite(parsedCustomDate.getTime())
  );
  const preview = formatChatbotMessagePreview(params.text, params.mediaType, params.mediaFileName);
  const cleanExternalId = params.externalMessageId
    ? String(params.externalMessageId).trim() || null
    : null;

  if (!useDb()) {
    const arr = memMessages.get(params.conversationId) || [];
    if (cleanExternalId && arr.some((m) => m.externalMessageId === cleanExternalId)) {
      return null;
    }
    const msg: ChatbotMessageRecord = {
      id: genId('msg'),
      conversationId: params.conversationId,
      sender: params.sender,
      text: params.text,
      mediaUrl: params.mediaUrl ?? null,
      mediaType: params.mediaType ?? null,
      mediaMimeType: params.mediaMimeType ?? null,
      mediaFileName: params.mediaFileName ?? null,
      externalMessageId: cleanExternalId,
      deliveryStatus: params.deliveryStatus || 'sent',
      createdAt: msgDate.toISOString(),
    };
    arr.push(msg);
    if (isCustomHistorical && arr.length > 1) {
      arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    memMessages.set(params.conversationId, arr);

    const conv = memConversations.get(params.conversationId);
    if (conv) {
      const existingLastMs = conv.lastMessageAt ? new Date(conv.lastMessageAt).getTime() : 0;
      if (!isCustomHistorical || !Number.isFinite(existingLastMs) || msgDate.getTime() >= existingLastMs) {
        conv.lastMessageAt = msgDate.toISOString();
        conv.lastMessagePreview = preview;
      }
      if (params.incrementUnread) conv.unreadCount = (conv.unreadCount || 0) + 1;
      memConversations.set(params.conversationId, conv);
    }
    return msg;
  }

  let created;
  try {
    created = await prisma.chatbotMessage.create({
      data: {
        conversationId: params.conversationId,
        sender: params.sender,
        text: params.text,
        mediaUrl: params.mediaUrl ?? null,
        mediaType: params.mediaType ?? null,
        mediaMimeType: params.mediaMimeType ?? null,
        mediaFileName: params.mediaFileName ?? null,
        externalMessageId: cleanExternalId,
        deliveryStatus: params.deliveryStatus || 'sent',
        ...(isCustomHistorical ? { createdAt: msgDate } : {}),
      },
    });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return null;
    }
    throw err;
  }

  if (isCustomHistorical) {
    const existingConv = await prisma.chatbotConversation
      .findUnique({
        where: { id: params.conversationId },
        select: { lastMessageAt: true },
      })
      .catch(() => null);
    const existingLastMs = existingConv?.lastMessageAt
      ? new Date(existingConv.lastMessageAt).getTime()
      : 0;
    const isLatest = !Number.isFinite(existingLastMs) || msgDate.getTime() >= existingLastMs;
    if (isLatest || params.incrementUnread) {
      await prisma.chatbotConversation.update({
        where: { id: params.conversationId },
        data: {
          ...(isLatest ? { lastMessageAt: msgDate, lastMessagePreview: preview } : {}),
          ...(params.incrementUnread ? { unreadCount: { increment: 1 } } : {}),
        },
      });
    }
  } else {
    await prisma.chatbotConversation.update({
      where: { id: params.conversationId },
      data: {
        lastMessageAt: msgDate,
        lastMessagePreview: preview,
        ...(params.incrementUnread ? { unreadCount: { increment: 1 } } : {}),
      },
    });
  }

  return {
    id: created.id,
    conversationId: created.conversationId,
    sender: created.sender,
    text: created.text,
    mediaUrl: created.mediaUrl ?? null,
    mediaType: (created.mediaType as ChatbotMediaType | null) ?? null,
    mediaMimeType: created.mediaMimeType ?? null,
    mediaFileName: created.mediaFileName ?? null,
    externalMessageId: created.externalMessageId,
    deliveryStatus: created.deliveryStatus,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateMessageById(
  prisma: PrismaClient,
  messageId: string,
  patch: Partial<{
    text: string;
    mediaUrl: string | null;
    mediaType: ChatbotMediaType | null;
    mediaMimeType: string | null;
    mediaFileName: string | null;
    externalMessageId: string | null;
    deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
  }>
): Promise<void> {
  if (!messageId) return;
  if (!useDb()) {
    for (const [convId, msgs] of memMessages.entries()) {
      const m = msgs.find((x) => x.id === messageId);
      if (m) {
        if (patch.text !== undefined) m.text = patch.text;
        if (patch.mediaUrl !== undefined) m.mediaUrl = patch.mediaUrl;
        if (patch.mediaType !== undefined) m.mediaType = patch.mediaType;
        if (patch.mediaMimeType !== undefined) m.mediaMimeType = patch.mediaMimeType;
        if (patch.mediaFileName !== undefined) m.mediaFileName = patch.mediaFileName;
        if (patch.externalMessageId !== undefined) m.externalMessageId = patch.externalMessageId;
        if (patch.deliveryStatus !== undefined) m.deliveryStatus = patch.deliveryStatus;
        memMessages.set(convId, msgs);
        return;
      }
    }
    return;
  }

  await prisma.chatbotMessage.update({
    where: { id: messageId },
    data: patch,
  }).catch(() => {});
}

export async function updateMessageDeliveryStatusByExternalId(
  prisma: PrismaClient,
  externalMessageId: string,
  deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed'
): Promise<Array<{ id: string; conversationId: string }>> {
  if (!externalMessageId) return [];
  if (!useDb()) {
    const affected: Array<{ id: string; conversationId: string }> = [];
    for (const [convId, msgs] of memMessages.entries()) {
      let changed = false;
      for (const m of msgs) {
        if (m.externalMessageId === externalMessageId) {
          m.deliveryStatus = deliveryStatus;
          affected.push({ id: m.id, conversationId: convId });
          changed = true;
        }
      }
      if (changed) memMessages.set(convId, msgs);
    }
    return affected;
  }

  const matches = await prisma.chatbotMessage.findMany({
    where: { externalMessageId },
    select: { id: true, conversationId: true },
  });
  if (matches.length > 0) {
    await prisma.chatbotMessage.updateMany({
      where: { externalMessageId },
      data: { deliveryStatus },
    });
  }
  return matches;
}

export async function findMessageByExternalId(
  prisma: PrismaClient,
  externalMessageId: string,
  storeId?: string
): Promise<{ id: string; conversationId: string; sender: 'client' | 'bot' | 'store' } | null> {
  const cleanId = String(externalMessageId || '').trim();
  if (!cleanId) return null;

  if (!useDb()) {
    for (const [convId, msgs] of memMessages.entries()) {
      if (storeId) {
        const conv = memConversations.get(convId);
        if (!conv || conv.storeId !== storeId) continue;
      }
      const match = msgs.find((m) => m.externalMessageId === cleanId);
      if (match) {
        return { id: match.id, conversationId: convId, sender: match.sender };
      }
    }
    return null;
  }

  if (typeof (prisma.chatbotMessage as any)?.findFirst !== 'function') {
    return null;
  }

  const found = await prisma.chatbotMessage.findFirst({
    where: {
      externalMessageId: cleanId,
      ...(storeId ? { conversation: { storeId } } : {}),
    },
    select: { id: true, conversationId: true, sender: true },
  });
  return found || null;
}

export function removeMatchingExcludedPhones(
  excludedPhones: string[] | null | undefined,
  ...candidates: Array<string | null | undefined>
): string[] {
  const normalizedList = normalizeExcludedPhonesList(excludedPhones);
  if (normalizedList.length === 0) return [];
  return normalizedList.filter((entry) => !isPhoneExcludedFromBot([entry], ...candidates));
}

export async function syncExcludedConversationsToPersonal(
  prisma: PrismaClient,
  storeId: string,
  excludedPhones: string[] | null | undefined
): Promise<string[]> {
  const normalized = normalizeExcludedPhonesList(excludedPhones);
  if (normalized.length === 0) return [];

  if (!useDb()) {
    const updatedIds: string[] = [];
    for (const conv of memConversations.values()) {
      if (
        conv.storeId === storeId &&
        !conv.completed &&
        (conv.mode !== 'PERSONAL' || conv.autoResumeAt !== null) &&
        isPhoneExcludedFromBot(normalized, conv.customerPhone, conv.realPhone)
      ) {
        conv.mode = 'PERSONAL';
        conv.autoResumeAt = null;
        memConversations.set(conv.id, conv);
        updatedIds.push(conv.id);
      }
    }
    return updatedIds;
  }

  if (typeof (prisma.chatbotConversation as any)?.findMany !== 'function') {
    return [];
  }

  const rows = await prisma.chatbotConversation.findMany({
    where: {
      storeId,
      completed: false,
      OR: [{ mode: 'IA' }, { autoResumeAt: { not: null } }],
    },
    select: { id: true, customerPhone: true, realPhone: true },
  });
  const matchingIds = rows
    .filter((r) => isPhoneExcludedFromBot(normalized, r.customerPhone, r.realPhone))
    .map((r) => r.id);

  if (matchingIds.length > 0) {
    await prisma.chatbotConversation.updateMany({
      where: { id: { in: matchingIds } },
      data: { mode: 'PERSONAL', autoResumeAt: null },
    });
  }
  return matchingIds;
}

function normalizePrivateKeyFromUrl(urlOrKey: string): string | null {
  const clean = String(urlOrKey || '').trim();
  if (!clean) return null;
  if (clean.includes('/api/media/private')) {
    try {
      const parsed = new URL(clean, 'http://local');
      const k = parsed.searchParams.get('key');
      return k ? k.trim().replace(/^\/+/, '') : null;
    } catch {
      return null;
    }
  }
  return clean.replace(/^\/+/, '');
}

function buildUrlMatchVariants(urls: string[]): string[] {
  const variants = new Set<string>();
  for (const raw of urls) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    variants.add(clean);
    const key = normalizePrivateKeyFromUrl(clean);
    if (key) {
      variants.add(key);
      variants.add(`/api/media/private?key=${encodeURIComponent(key)}`);
      variants.add(`/api/media/private?key=${key}`);
    }
  }
  return Array.from(variants);
}

export async function purgeExpiredChatbotData(
  prisma: PrismaClient,
  options?: {
    now?: Date;
    retentionMs?: number;
    deleteMediaUrl?: (urlOrKey: string) => Promise<boolean>;
    promoteMediaToReceipt?: (urlOrKey: string, ownerUserId?: string | null) => Promise<string | null>;
    cleanupExpiredMediaStorage?: (cutoffDate: Date) => Promise<number>;
  }
): Promise<{
  deletedMessages: number;
  deletedMediaFiles: number;
  sanitizedConversations: number;
  promotedReceipts: number;
}> {
  const cutoff = getChatbotRetentionCutoff(options?.now, options?.retentionMs);
  const cutoffMs = cutoff.getTime();
  let deletedMessages = 0;
  let deletedMediaFiles = 0;
  let sanitizedConversations = 0;
  let promotedReceipts = 0;

  if (!useDb()) {
    const expiredUrls: string[] = [];
    const remainingUrls = new Set<string>();

    for (const [convId, msgs] of memMessages.entries()) {
      const kept: ChatbotMessageRecord[] = [];
      for (const m of msgs) {
        if (new Date(m.createdAt).getTime() < cutoffMs) {
          deletedMessages += 1;
          if (m.mediaUrl && !m.mediaUrl.startsWith('data:') && !m.mediaUrl.startsWith('blob:')) {
            expiredUrls.push(m.mediaUrl.trim());
          }
        } else {
          kept.push(m);
          if (m.mediaUrl && !m.mediaUrl.startsWith('data:') && !m.mediaUrl.startsWith('blob:')) {
            remainingUrls.add(m.mediaUrl.trim());
          }
        }
      }
      memMessages.set(convId, kept);
    }

    for (const conv of memConversations.values()) {
      const msgs = memMessages.get(conv.id) || [];
      if (msgs.length === 0 && new Date(conv.lastMessageAt).getTime() < cutoffMs) {
        const cfg = memConfigs.get(conv.storeId);
        const isExcluded = isPhoneExcludedFromBot(
          cfg?.excludedPhones,
          conv.customerPhone,
          conv.realPhone
        );
        const targetMode: 'IA' | 'PERSONAL' = isExcluded ? 'PERSONAL' : 'IA';
        const needsSanitize =
          conv.lastMessagePreview !== '' ||
          conv.unreadCount !== 0 ||
          conv.completed ||
          conv.cartUpdatedAt !== null ||
          conv.rateLimitWindowStart !== null ||
          conv.rateLimitCount !== 0 ||
          conv.rateLimitBlockedUntil !== null ||
          conv.mode !== targetMode ||
          hasNonEmptyCartData(conv.cartData);

        if (needsSanitize) {
          conv.mode = targetMode;
          conv.completed = false;
          conv.unreadCount = 0;
          conv.cartData = preserveCartCrmMeta(conv.cartData, createEmptyCartState());
          conv.cartUpdatedAt = null;
          conv.rateLimitWindowStart = null;
          conv.rateLimitCount = 0;
          conv.rateLimitBlockedUntil = null;
          conv.lastMessagePreview = '';
          memConversations.set(conv.id, conv);
          sanitizedConversations += 1;
        }
      }
    }

    const uniqueExpiredUrls = Array.from(new Set(expiredUrls)).filter((u) => !remainingUrls.has(u));
    if (options?.deleteMediaUrl && uniqueExpiredUrls.length > 0) {
      const results = await Promise.allSettled(
        uniqueExpiredUrls.map((u) => options.deleteMediaUrl!(u))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) deletedMediaFiles += 1;
      }
    }
    if (options?.cleanupExpiredMediaStorage) {
      deletedMediaFiles += await options.cleanupExpiredMediaStorage(cutoff).catch(() => 0);
    }

    return { deletedMessages, deletedMediaFiles, sanitizedConversations, promotedReceipts };
  }

  if (
    typeof (prisma.chatbotMessage as any)?.findMany !== 'function' ||
    typeof (prisma.chatbotMessage as any)?.deleteMany !== 'function'
  ) {
    return { deletedMessages, deletedMediaFiles, sanitizedConversations, promotedReceipts };
  }

  const expiredMediaRows = await prisma.chatbotMessage.findMany({
    where: {
      createdAt: { lt: cutoff },
      mediaUrl: { not: null },
    },
    select: { mediaUrl: true },
  });

  const candidateUrls = Array.from(
    new Set(
      expiredMediaRows
        .map((r) => (typeof r.mediaUrl === 'string' ? r.mediaUrl.trim() : ''))
        .filter((u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:'))
    )
  );

  // Protect & promote any expired chatbot media referenced by balance_transactions
  const protectedUnpromotedKeys = new Set<string>();
  if (candidateUrls.length > 0) {
    const matchVariants = buildUrlMatchVariants(candidateUrls);
    const linkedTxs =
      typeof (prisma.balanceTransaction as any)?.findMany === 'function'
        ? await prisma.balanceTransaction.findMany({
            where: { receiptUrl: { in: matchVariants } },
            select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
          })
        : [];

    const promotionCache = new Map<string, string | null>();
    const promoteOrProtect = async (receiptUrl: string, ownerUserId?: string | null): Promise<string | null> => {
      const clean = receiptUrl.trim();
      const normalizedKey = normalizePrivateKeyFromUrl(clean) || clean;
      if (normalizedKey.startsWith('private/receipts/')) {
        return clean;
      }
      if (promotionCache.has(normalizedKey)) {
        return promotionCache.get(normalizedKey) ?? null;
      }
      let newUrl: string | null = null;
      if (options?.promoteMediaToReceipt) {
        try {
          newUrl = await options.promoteMediaToReceipt(clean, ownerUserId);
        } catch {
          newUrl = null;
        }
      }
      promotionCache.set(normalizedKey, newUrl);
      if (!newUrl) {
        protectedUnpromotedKeys.add(normalizedKey);
      } else {
        promotedReceipts += 1;
      }
      return newUrl;
    };

    for (const tx of linkedTxs as Array<{ id: string; receiptUrl: string | null; store?: { userId?: string | null } }>) {
      if (!tx.receiptUrl) continue;
      const promotedUrl = await promoteOrProtect(tx.receiptUrl, tx.store?.userId || null);
      if (promotedUrl && promotedUrl !== tx.receiptUrl && typeof (prisma.balanceTransaction as any)?.update === 'function') {
        await prisma.balanceTransaction.update({
          where: { id: tx.id },
          data: { receiptUrl: promotedUrl },
        });
      }
    }
  }

  const deleteRes = await prisma.chatbotMessage.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  deletedMessages = deleteRes.count || 0;

  if (candidateUrls.length > 0 && options?.deleteMediaUrl) {
    const stillReferencedRows = await prisma.chatbotMessage.findMany({
      where: { mediaUrl: { in: candidateUrls } },
      select: { mediaUrl: true },
    });
    const stillReferenced = new Set(
      stillReferencedRows
        .map((r) => (typeof r.mediaUrl === 'string' ? r.mediaUrl.trim() : ''))
        .filter(Boolean)
    );
    const urlsToDelete = candidateUrls.filter((u) => {
      if (stillReferenced.has(u)) return false;
      const k = normalizePrivateKeyFromUrl(u) || u;
      return !protectedUnpromotedKeys.has(k);
    });

    if (urlsToDelete.length > 0) {
      const results = await Promise.allSettled(
        urlsToDelete.map((u) => options.deleteMediaUrl!(u))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) deletedMediaFiles += 1;
      }
    }
  }

  if (options?.cleanupExpiredMediaStorage) {
    deletedMediaFiles += await options.cleanupExpiredMediaStorage(cutoff).catch(() => 0);
  }

  // Keep only contact identity (phone + name) on conversations whose messages have all expired
  if (
    typeof (prisma.chatbotConversation as any)?.findMany === 'function' &&
    typeof (prisma.chatbotConversation as any)?.update === 'function'
  ) {
    const staleConvs = await prisma.chatbotConversation.findMany({
      where: {
        lastMessageAt: { lt: cutoff },
        messages: { none: {} },
      },
      select: {
        id: true,
        storeId: true,
        customerPhone: true,
        realPhone: true,
        mode: true,
        completed: true,
        unreadCount: true,
        cartData: true,
        cartUpdatedAt: true,
        rateLimitWindowStart: true,
        rateLimitCount: true,
        rateLimitBlockedUntil: true,
        lastMessagePreview: true,
      },
    });

    if (staleConvs.length > 0) {
      const storeIds = Array.from(new Set(staleConvs.map((c) => c.storeId)));
      const configs = await prisma.chatbotConfig.findMany({
        where: { storeId: { in: storeIds } },
        select: { storeId: true, excludedPhones: true },
      });
      const excludedByStore = new Map<string, string[]>(
        configs.map((cfg) => [cfg.storeId, normalizeExcludedPhonesList((cfg as any).excludedPhones)])
      );

      for (const conv of staleConvs) {
        const excluded = excludedByStore.get(conv.storeId);
        const isExcluded = isPhoneExcludedFromBot(excluded, conv.customerPhone, conv.realPhone);
        const targetMode: 'IA' | 'PERSONAL' = isExcluded ? 'PERSONAL' : 'IA';
        const needsSanitize =
          conv.lastMessagePreview !== '' ||
          conv.unreadCount !== 0 ||
          conv.completed ||
          conv.cartUpdatedAt !== null ||
          conv.rateLimitWindowStart !== null ||
          conv.rateLimitCount !== 0 ||
          conv.rateLimitBlockedUntil !== null ||
          conv.mode !== targetMode ||
          hasNonEmptyCartData(conv.cartData);

        if (!needsSanitize) continue;

        await prisma.chatbotConversation.update({
          where: { id: conv.id },
          data: {
            mode: targetMode,
            completed: false,
            unreadCount: 0,
            cartData: preserveCartCrmMeta(conv.cartData, createEmptyCartState()) as any,
            cartUpdatedAt: null,
            rateLimitWindowStart: null,
            rateLimitCount: 0,
            rateLimitBlockedUntil: null,
            lastMessagePreview: '',
          },
        });
        sanitizedConversations += 1;
      }
    }
  }

  return { deletedMessages, deletedMediaFiles, sanitizedConversations, promotedReceipts };
}

async function syncNormalizedAgentFlowsToDb(
  prisma: PrismaClient,
  storeId: string,
  flows: AgentConfigBundle['flows'],
  isPublished: boolean
): Promise<void> {
  if (!useDb() || typeof (prisma as any)?.agentFlowNode?.findMany !== 'function') return;
  try {
    const rawNodes = Array.isArray(flows?.nodes) ? flows.nodes : [];
    const rawEdges = Array.isArray(flows?.edges) ? flows.edges : [];

    await (prisma as any).$transaction(async (tx: any) => {
      const [storeProducts, storeCategories, storeDeliveryTypes] = await Promise.all([
        tx.product.findMany({ where: { storeId }, select: { id: true } }).catch(() => []),
        tx.category.findMany({ where: { storeId }, select: { id: true, name: true } }).catch(() => []),
        tx.shippingDeliveryType
          .findMany({ where: { zone: { storeId } }, select: { id: true } })
          .catch(() => []),
      ]);

      const validProductIds = new Set<string>((storeProducts || []).map((p: any) => String(p.id)));
      const categoryByName = new Map<string, string>(
        (storeCategories || []).map((c: any) => [String(c.name || '').trim().toLowerCase(), String(c.id)])
      );
      const validDeliveryIds = new Set<string>(
        (storeDeliveryTypes || []).map((d: any) => String(d.id))
      );

      await tx.agentFlowEdge.deleteMany({ where: { storeId, isPublished } });
      await tx.agentFlowNode.deleteMany({ where: { storeId, isPublished } });

      const nodeKeyToDbId = new Map<string, string>();

      for (let idx = 0; idx < rawNodes.length; idx++) {
        const n: any = rawNodes[idx];
        if (!n || !n.id) continue;
        const nodeKey = String(n.id);
        const posX = Math.round(Number(n.x ?? n.position?.x ?? 250) || 0);
        const posY = Math.round(Number(n.y ?? n.position?.y ?? 112) || 0);
        const orderPosX =
          n.orderCreationPosition && typeof n.orderCreationPosition.x === 'number'
            ? Math.round(n.orderCreationPosition.x)
            : null;
        const orderPosY =
          n.orderCreationPosition && typeof n.orderCreationPosition.y === 'number'
            ? Math.round(n.orderCreationPosition.y)
            : null;

        const createdNode = await tx.agentFlowNode.create({
          data: {
            storeId,
            isPublished,
            nodeKey,
            kind: String(n.uiKind || n.kind || 'flow'),
            presetKey: n.presetKey ? String(n.presetKey) : null,
            title: String(n.title || 'Paso'),
            subtitle: String(n.subtitle || ''),
            categoryBadge: String(n.categoryBadge || 'Flujo'),
            iconKind: String(n.iconKind || 'sparkle'),
            isActive: n.active !== undefined ? Boolean(n.active) : n.isActive !== undefined ? Boolean(n.isActive) : true,
            accessibleFromAnywhere: Boolean(n.accessibleFromAnywhere),
            accessibleCondition: n.accessibleCondition ? String(n.accessibleCondition) : null,
            prompt: String(n.prompt || ''),
            stepsInstructions: String(n.stepsInstructions || ''),
            additionalInstructions: String(n.additionalInstructions || ''),
            sendMode: String(n.sendMode || 'texto'),
            greetingSendMode: String(n.greetingSendMode || 'adapted'),
            greetingFallbackMessage:
              n.greetingFallbackMessage !== undefined && n.greetingFallbackMessage !== null
                ? String(n.greetingFallbackMessage)
                : null,
            askSlotsMode: String(n.askSlotsMode || 'uno_por_uno'),
            presentationMode: String(n.productPresentation?.presentationMode || 'detalle'),
            photoCaptionMode: String(n.productPresentation?.photoCaptionMode || 'nombre_precio'),
            minPhotos: Math.max(1, Math.min(6, Number(n.productPresentation?.minPhotos ?? 1) || 1)),
            maxPhotos: Math.max(1, Math.min(6, Number(n.productPresentation?.maxPhotos ?? 5) || 5)),
            activeCheckoutVariationId: n.activeCheckoutVariationId
              ? String(n.activeCheckoutVariationId)
              : null,
            posX,
            posY,
            orderCreationPosX: orderPosX,
            orderCreationPosY: orderPosY,
            messages: Array.isArray(n.messages) ? n.messages.map(String) : [],
            sortOrder: idx,
          },
          select: { id: true },
        });

        nodeKeyToDbId.set(nodeKey, createdNode.id);

        const rawSlots = Array.isArray(n.structuredSlots) && n.structuredSlots.length > 0
          ? n.structuredSlots
          : Array.isArray(n.dataSlots)
            ? n.dataSlots
            : [];
        if (rawSlots.length > 0) {
          const seenSlotKeys = new Set<string>();
          const slotsData = rawSlots
            .map((s: any, sIdx: number) => {
              const sName = typeof s === 'string' ? s : String(s?.name || '').trim();
              if (!sName) return null;
              let slotKey = String(typeof s === 'object' && s?.id ? s.id : `slot-${sIdx}`);
              if (seenSlotKeys.has(slotKey)) slotKey = `${slotKey}-${sIdx}`;
              seenSlotKeys.add(slotKey);
              return {
                nodeId: createdNode.id,
                slotKey,
                name: sName,
                slotType: typeof s === 'object' && s?.type ? String(s.type) : 'Texto',
                required: typeof s === 'object' ? Boolean(s?.required) : false,
                description: typeof s === 'object' && s?.description ? String(s.description) : '',
                options: typeof s === 'object' && Array.isArray(s?.options) ? s.options.map(String) : [],
                sortOrder: sIdx,
              };
            })
            .filter(Boolean);
          if (slotsData.length > 0) {
            await tx.agentFlowDataSlot.createMany({ data: slotsData });
          }
        }

        const rawRules = Array.isArray(n.autoRules) ? n.autoRules : [];
        if (rawRules.length > 0) {
          const seenRuleKeys = new Set<string>();
          const rulesData = rawRules
            .map((r: any, rIdx: number) => {
              let ruleKey = String(r?.id || `rule-${rIdx}`);
              if (seenRuleKeys.has(ruleKey)) ruleKey = `${ruleKey}-${rIdx}`;
              seenRuleKeys.add(ruleKey);
              const pid = r?.productId && validProductIds.has(String(r.productId)) ? String(r.productId) : null;
              const catName = r?.categoryName ? String(r.categoryName).trim() : null;
              const cid = catName ? categoryByName.get(catName.toLowerCase()) || null : null;
              return {
                nodeId: createdNode.id,
                ruleKey,
                whenCondition: String(r?.when || ''),
                actionType: String(r?.action || 'send_product'),
                productId: pid,
                categoryId: cid,
                categoryName: catName,
                customInstruction: r?.customInstruction ? String(r.customInstruction) : null,
                sortOrder: rIdx,
              };
            });
          if (rulesData.length > 0) {
            await tx.agentFlowAutoRule.createMany({ data: rulesData });
          }
        }

        const mediaRows: any[] = [];
        const seenMediaKeys = new Set<string>();
        const pushMediaRow = (role: string, m: any, mIdx: number) => {
          const baseKey = String(m?.id || `${role}-${mIdx}`);
          const itemKey = seenMediaKeys.has(baseKey) ? `${baseKey}-${mIdx}` : baseKey;
          seenMediaKeys.add(itemKey);
          const rawUrl = m?.url || m?.dataUrl || null;
          const cleanUrl = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : null;
          mediaRows.push({
            nodeId: createdNode.id,
            role,
            itemKey,
            kind: String(m?.kind || m?.type || 'text'),
            text: m?.text ? String(m.text) : null,
            url: cleanUrl,
            name: m?.name ? String(m.name) : null,
            mimeType: m?.mimeType ? String(m.mimeType) : null,
            sizeLabel: m?.sizeLabel ? String(m.sizeLabel) : null,
            durationSec: typeof m?.durationSec === 'number' ? Math.round(m.durationSec) : null,
            sortOrder: mIdx,
          });
        };
        if (Array.isArray(n.greetingItems)) {
          n.greetingItems.forEach((gi: any, gIdx: number) => {
            if (gi) pushMediaRow('greeting', gi, gIdx);
          });
        }
        const attachList = Array.isArray(n.mediaAttachments) && n.mediaAttachments.length > 0
          ? n.mediaAttachments
          : Array.isArray(n.mediaItems)
            ? n.mediaItems
            : [];
        attachList.forEach((mi: any, mIdx: number) => {
          if (mi && typeof mi === 'object') {
            pushMediaRow('attachment', mi, mIdx);
          } else if (typeof mi === 'string' && mi.trim()) {
            pushMediaRow('attachment', { name: mi.trim(), kind: 'image' }, mIdx);
          }
        });
        if (mediaRows.length > 0) {
          await tx.agentFlowMediaItem.createMany({ data: mediaRows });
        }

        const rawVariations = Array.isArray(n.checkoutVariations) ? n.checkoutVariations : [];
        for (let vIdx = 0; vIdx < rawVariations.length; vIdx++) {
          const v: any = rawVariations[vIdx];
          if (!v) continue;
          const createdVar = await tx.agentCheckoutVariation.create({
            data: {
              nodeId: createdNode.id,
              variationKey: String(v.id || `var-${vIdx}`),
              name: String(v.name || 'Principal'),
              isSystem: Boolean(v.isSystem),
              onlinePaymentEnabled: Boolean(v.onlinePaymentEnabled),
              paymentTimeoutValue: Math.max(1, Number(v.paymentTimeoutValue ?? 1) || 1),
              paymentTimeoutUnit: String(v.paymentTimeoutUnit || 'Días'),
              orderSummaryTemplate: v.orderSummaryTemplate ? String(v.orderSummaryTemplate) : null,
              responseExample: v.responseExample ? String(v.responseExample) : null,
              sortOrder: vIdx,
            },
            select: { id: true },
          });
          const deliveryIds = Array.isArray(v.assignedDeliveryIds)
            ? v.assignedDeliveryIds
                .map(String)
                .map((rawId: string) => (rawId.includes('::') ? rawId.split('::').pop()! : rawId))
                .filter((id: string) => validDeliveryIds.has(id))
            : [];
          if (deliveryIds.length > 0) {
            await tx.agentCheckoutVariationDelivery.createMany({
              data: deliveryIds.map((deliveryTypeId: string) => ({
                variationId: createdVar.id,
                deliveryTypeId,
              })),
              skipDuplicates: true,
            });
          }
        }
      }

      if (rawEdges.length > 0) {
        const seenEdgeKeys = new Set<string>();
        const edgesData = rawEdges
          .map((e: any, idx: number) => {
            if (!e) return null;
            let edgeKey = String(e.id || `edge-${idx}`);
            if (seenEdgeKeys.has(edgeKey)) edgeKey = `${edgeKey}-${idx}`;
            seenEdgeKeys.add(edgeKey);
            const fromNodeKey = String(e.from || e.source || '');
            const toNodeKey = String(e.to || e.target || '');
            return {
              storeId,
              isPublished,
              edgeKey,
              fromNodeKey,
              toNodeKey,
              fromNodeId: nodeKeyToDbId.get(fromNodeKey) || null,
              toNodeId: nodeKeyToDbId.get(toNodeKey) || null,
              condition: String(e.condition ?? e.label ?? ''),
              description: String(e.description ?? ''),
              conditionType: String(e.uiConditionType || e.conditionType || 'ai_conversation'),
              autoSkipMatch: String(e.autoSkipMatch || 'all'),
              isActive: e.isActive !== false,
              structuredRulesJson: Array.isArray(e.structuredRules) ? e.structuredRules : null,
              autoSkipRulesJson: Array.isArray(e.autoSkipRules) ? e.autoSkipRules : null,
              sortOrder: idx,
            };
          })
          .filter(Boolean);
        if (edgesData.length > 0) {
          await tx.agentFlowEdge.createMany({ data: edgesData });
        }
      }
    });
  } catch (err: any) {
    console.warn('[Chatbot Repo] Error sincronizando tablas normalizadas de flujos:', err?.message || err);
  }
}

async function hydrateFlowsFromNormalizedTables(
  prisma: PrismaClient,
  storeId: string,
  isPublished: boolean
): Promise<{ nodes: any[]; edges: any[] } | null> {
  if (!useDb() || typeof (prisma as any)?.agentFlowNode?.findMany !== 'function') return null;
  try {
    const [dbNodes, dbEdges] = await Promise.all([
      (prisma as any).agentFlowNode.findMany({
        where: { storeId, isPublished },
        orderBy: { sortOrder: 'asc' },
        include: {
          dataSlots: { orderBy: { sortOrder: 'asc' } },
          autoRules: { orderBy: { sortOrder: 'asc' } },
          mediaItems: { orderBy: { sortOrder: 'asc' } },
          checkoutVariations: {
            orderBy: { sortOrder: 'asc' },
            include: {
              deliveries: {
                include: {
                  deliveryType: { select: { id: true, zoneId: true } },
                },
              },
            },
          },
        },
      }),
      (prisma as any).agentFlowEdge.findMany({
        where: { storeId, isPublished },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    if (!Array.isArray(dbNodes) || dbNodes.length === 0) return null;

    const nodes = dbNodes.map((n: any) => {
      const greetingItems = (n.mediaItems || [])
        .filter((m: any) => m.role === 'greeting')
        .map((m: any) => ({
          id: m.itemKey,
          kind: m.kind,
          ...(m.text !== null ? { text: m.text } : {}),
          ...(m.url !== null ? { url: m.url, ...(String(m.url).startsWith('data:') ? { dataUrl: m.url } : {}) } : {}),
          ...(m.name !== null ? { name: m.name } : {}),
          ...(m.mimeType !== null ? { mimeType: m.mimeType } : {}),
          ...(m.durationSec !== null ? { durationSec: m.durationSec } : {}),
        }));
      const mediaAttachments = (n.mediaItems || [])
        .filter((m: any) => m.role !== 'greeting')
        .map((m: any) => ({
          id: m.itemKey,
          kind: m.kind,
          name: m.name || 'Archivo',
          ...(m.url !== null ? { url: m.url, ...(String(m.url).startsWith('data:') ? { dataUrl: m.url } : {}) } : {}),
          ...(m.mimeType !== null ? { mimeType: m.mimeType } : {}),
          ...(m.sizeLabel !== null ? { sizeLabel: m.sizeLabel } : {}),
          ...(m.durationSec !== null ? { durationSec: m.durationSec } : {}),
        }));
      return {
        id: n.nodeKey,
        kind: n.kind === 'saludo' ? 'greeting' : n.kind === 'derivacion' ? 'handoff' : n.kind,
        uiKind: n.kind,
        ...(n.presetKey ? { presetKey: n.presetKey } : {}),
        title: n.title,
        subtitle: n.subtitle,
        categoryBadge: n.categoryBadge,
        iconKind: n.iconKind,
        isActive: n.isActive,
        active: n.isActive,
        accessibleFromAnywhere: n.accessibleFromAnywhere,
        ...(n.accessibleCondition ? { accessibleCondition: n.accessibleCondition } : {}),
        prompt: n.prompt,
        stepsInstructions: n.stepsInstructions,
        additionalInstructions: n.additionalInstructions,
        ...(n.responseExample ? { responseExample: n.responseExample } : {}),
        sendMode: n.sendMode,
        greetingSendMode: n.greetingSendMode,
        ...(n.greetingFallbackMessage !== null ? { greetingFallbackMessage: n.greetingFallbackMessage } : {}),
        ...(greetingItems.length > 0 ? { greetingItems } : {}),
        askSlotsMode: n.askSlotsMode,
        productPresentation: {
          presentationMode: n.presentationMode,
          photoCaptionMode: n.photoCaptionMode,
          minPhotos: n.minPhotos,
          maxPhotos: n.maxPhotos,
        },
        ...(n.activeCheckoutVariationId ? { activeCheckoutVariationId: n.activeCheckoutVariationId } : {}),
        x: n.posX,
        y: n.posY,
        position: { x: n.posX, y: n.posY },
        ...(n.orderCreationPosX !== null && n.orderCreationPosY !== null
          ? { orderCreationPosition: { x: n.orderCreationPosX, y: n.orderCreationPosY } }
          : {}),
        messages: Array.isArray(n.messages) ? n.messages : [],
        dataSlots: (n.dataSlots || []).map((s: any) => ({
          id: s.slotKey,
          name: s.name,
          type:
            s.slotType === 'Número'
              ? 'number'
              : s.slotType === 'Lista de opciones'
                ? 'select'
                : s.slotType === 'Email' || s.slotType === 'Correo'
                  ? 'email'
                  : s.slotType === 'Teléfono'
                    ? 'phone'
                    : s.slotType === 'Dirección'
                      ? 'address'
                      : s.slotType === 'Producto'
                        ? 'product'
                        : s.slotType === 'Fecha'
                          ? 'date'
                          : s.slotType === 'Pago'
                            ? 'payment'
                            : 'text',
          required: s.required,
          description: s.description,
          ...(Array.isArray(s.options) && s.options.length > 0 ? { options: s.options } : {}),
        })),
        structuredSlots: (n.dataSlots || []).map((s: any) => ({
          id: s.slotKey,
          name: s.name,
          type: s.slotType,
          required: s.required,
          description: s.description,
          ...(Array.isArray(s.options) && s.options.length > 0 ? { options: s.options } : {}),
        })),
        uiDataSlots: (n.dataSlots || []).map((s: any) => s.name),
        autoRules: (n.autoRules || []).map((r: any) => ({
          id: r.ruleKey,
          when: r.whenCondition,
          action: r.actionType,
          ...(r.productId ? { productId: r.productId } : {}),
          ...(r.categoryName ? { categoryName: r.categoryName } : {}),
          ...(r.customInstruction ? { customInstruction: r.customInstruction } : {}),
        })),
        ...(mediaAttachments.length > 0
          ? {
              mediaAttachments,
              uiMediaItems: mediaAttachments.map((m: any) => m.name),
            }
          : {}),
        ...(Array.isArray(n.checkoutVariations) && n.checkoutVariations.length > 0
          ? {
              checkoutVariations: n.checkoutVariations.map((v: any) => ({
                id: v.variationKey,
                name: v.name,
                isSystem: v.isSystem,
                assignedDeliveryIds: (v.deliveries || []).map((d: any) =>
                  d.deliveryType?.zoneId
                    ? `${d.deliveryType.zoneId}::${d.deliveryTypeId}`
                    : d.deliveryTypeId
                ),
                onlinePaymentEnabled: v.onlinePaymentEnabled,
                paymentTimeoutValue: v.paymentTimeoutValue,
                paymentTimeoutUnit: v.paymentTimeoutUnit,
                ...(v.orderSummaryTemplate ? { orderSummaryTemplate: v.orderSummaryTemplate } : {}),
                ...(v.responseExample ? { responseExample: v.responseExample } : {}),
              })),
            }
          : {}),
      };
    });

    const edges = (dbEdges || []).map((e: any) => ({
      id: e.edgeKey,
      from: e.fromNodeKey,
      to: e.toNodeKey,
      source: e.fromNodeKey,
      target: e.toNodeKey,
      condition: e.condition,
      label: e.condition || 'Cuando corresponda',
      ...(e.description ? { description: e.description } : {}),
      uiConditionType: e.conditionType,
      conditionType: e.conditionType,
      autoSkipMatch: e.autoSkipMatch,
      isActive: e.isActive !== false,
      ...(e.structuredRulesJson ? { structuredRules: e.structuredRulesJson } : {}),
      ...(e.autoSkipRulesJson ? { autoSkipRules: e.autoSkipRulesJson } : {}),
    }));

    return { nodes, edges };
  } catch {
    return null;
  }
}

export function getCachedAgentConfigFast(storeId: string): AgentConfigBundle | null {
  return memAgentConfigByStore.get(storeId) || null;
}

export function getEffectivePublishedAgentSnapshot(
  bundle: AgentConfigBundle | null | undefined,
  storeName = 'Tu Tienda',
  mode: 'publicado' | 'borrador' = 'publicado',
  storeSlug?: string
): AgentPublishedSnapshot {
  const safe = sanitizeAgentConfigBundle(bundle || {}, storeName, storeSlug);
  if (mode === 'borrador') {
    return {
      personality: safe.personality,
      messages: safe.messages,
      flows: safe.flows,
      faqs: safe.faqs,
      reminders: safe.reminders,
      visualCatalog: safe.visualCatalog,
      publishedAt: safe.sellerOverview.lastPublishedAt || '',
    };
  }
  if (!safe.publishedSnapshot) {
    return buildPublishedSnapshotFromBundle(
      createDefaultAgentConfigBundle(storeName, storeSlug),
      ''
    );
  }
  return safe.publishedSnapshot;
}

export async function getAgentConfigForStore(
  prisma: PrismaClient,
  storeId: string,
  storeName = 'Tu Tienda',
  storeSlug?: string
): Promise<AgentConfigBundle> {
  let resolvedSlug = String(storeSlug || '').trim() || undefined;
  if (useDb() && typeof (prisma as any)?.chatbotAgentConfig?.findUnique === 'function') {
    try {
      const row = await (prisma as any).chatbotAgentConfig.findUnique({
        where: { storeId },
        select: {
          draftJson: true,
          publishedJson: true,
          publishedAt: true,
          canvasMode: true,
          copilotAutoApply: true,
          copilotAutoApplyExpiresAt: true,
          textRulesOverride: true,
          store: { select: { username: true } },
        },
      });
      if (row) {
        if (!resolvedSlug && typeof row.store?.username === 'string' && row.store.username.trim()) {
          resolvedSlug = row.store.username.trim();
        }
        const draftObj: Record<string, any> =
          row.draftJson && typeof row.draftJson === 'object' ? { ...row.draftJson } : {};
        const expiresIso =
          row.copilotAutoApplyExpiresAt instanceof Date
            ? row.copilotAutoApplyExpiresAt.toISOString()
            : typeof row.copilotAutoApplyExpiresAt === 'string'
              ? row.copilotAutoApplyExpiresAt
              : null;
        const isNotExpired = !expiresIso || Date.parse(expiresIso) > Date.now();
        const effectiveAutoApply = Boolean(row.copilotAutoApply) && isNotExpired;

        let flowData =
          draftObj.flows && typeof draftObj.flows === 'object' ? { ...draftObj.flows } : {};
        if (!Array.isArray(flowData.nodes) || flowData.nodes.length === 0) {
          const relationalDraft = await hydrateFlowsFromNormalizedTables(prisma, storeId, false);
          if (relationalDraft) {
            flowData = { ...flowData, ...relationalDraft };
          }
        }
        flowData = {
          ...flowData,
          ...(row.canvasMode ? { canvasMode: row.canvasMode, mode: row.canvasMode } : {}),
          ...(typeof row.textRulesOverride === 'string'
            ? { textRulesOverride: row.textRulesOverride }
            : {}),
          copilotAutoApply: effectiveAutoApply,
          copilotAutoApplyExpiresAt: effectiveAutoApply ? expiresIso : null,
        };

        const combined = {
          ...draftObj,
          flows: flowData,
          ...(row.publishedJson ? { publishedSnapshot: row.publishedJson } : {}),
        };
        const normalized = sanitizeAgentConfigBundle(combined, storeName, resolvedSlug);
        if (row.publishedAt && !normalized.sellerOverview.lastPublishedAt) {
          normalized.sellerOverview.lastPublishedAt =
            row.publishedAt instanceof Date
              ? row.publishedAt.toISOString()
              : String(row.publishedAt);
        }
        memAgentConfigByStore.set(storeId, normalized);
        return normalized;
      }
    } catch (err: any) {
      console.warn('[Chatbot Repo] Error leyendo chatbot_agent_configs:', err?.message || err);
    }
  } else if (useDb() && typeof (prisma as any)?.$queryRawUnsafe === 'function') {
    try {
      const rows = (await (prisma as any).$queryRawUnsafe(
        `SELECT c."draftJson", c."publishedJson", c."publishedAt", s."username" AS "storeUsername" FROM "chatbot_agent_configs" c LEFT JOIN "stores" s ON s."id" = c."storeId" WHERE c."storeId" = $1 LIMIT 1`,
        storeId
      )) as Array<{
        draftJson: any;
        publishedJson: any;
        publishedAt: Date | string | null;
        storeUsername?: string | null;
      }>;
      if (Array.isArray(rows) && rows.length > 0) {
        const row = rows[0];
        if (!resolvedSlug && typeof row.storeUsername === 'string' && row.storeUsername.trim()) {
          resolvedSlug = row.storeUsername.trim();
        }
        const combined = {
          ...(row.draftJson && typeof row.draftJson === 'object' ? row.draftJson : {}),
          ...(row.publishedJson ? { publishedSnapshot: row.publishedJson } : {}),
        };
        const normalized = sanitizeAgentConfigBundle(combined, storeName, resolvedSlug);
        if (row.publishedAt && !normalized.sellerOverview.lastPublishedAt) {
          normalized.sellerOverview.lastPublishedAt =
            row.publishedAt instanceof Date
              ? row.publishedAt.toISOString()
              : String(row.publishedAt);
        }
        memAgentConfigByStore.set(storeId, normalized);
        return normalized;
      }
    } catch (err: any) {
      console.warn('[Chatbot Repo] Error leyendo chatbot_agent_configs:', err?.message || err);
    }
  }

  if (!resolvedSlug && useDb() && typeof (prisma as any)?.store?.findUnique === 'function') {
    try {
      const storeRow = await (prisma as any).store.findUnique({
        where: { id: storeId },
        select: { username: true },
      });
      if (typeof storeRow?.username === 'string' && storeRow.username.trim()) {
        resolvedSlug = storeRow.username.trim();
      }
    } catch {
      // non-fatal
    }
  }

  let existing = memAgentConfigByStore.get(storeId);
  if (!existing) {
    existing = createDefaultAgentConfigBundle(storeName, resolvedSlug);
    memAgentConfigByStore.set(storeId, existing);
  }
  const normalized = sanitizeAgentConfigBundle(existing, storeName, resolvedSlug);
  memAgentConfigByStore.set(storeId, normalized);
  return normalized;
}

export async function saveAgentConfigForStore(
  prisma: PrismaClient,
  storeId: string,
  params: {
    storeName?: string;
    storeSlug?: string;
    patch?: Partial<Omit<AgentConfigBundle, 'publishedSnapshot'>>;
    publish?: boolean;
    publishedAt?: string;
    actorLabel?: string;
    changeSummary?: string;
  }
): Promise<AgentConfigBundle> {
  const storeName = params.storeName || 'Tu Tienda';
  const cur = await getAgentConfigForStore(prisma, storeId, storeName, params.storeSlug);
  const previousMediaUrls = extractAgentConfigMediaUrls(cur);
  const patch = params.patch || {};

  // Compute 24h auto-apply expiration when toggled from patch.flows
  let nextFlowsPatch = patch.flows ? { ...cur.flows, ...patch.flows } : cur.flows;
  if (patch.flows && typeof patch.flows.copilotAutoApply === 'boolean') {
    if (patch.flows.copilotAutoApply) {
      const existingExp = patch.flows.copilotAutoApplyExpiresAt || cur.flows.copilotAutoApplyExpiresAt;
      const validExisting = existingExp && Date.parse(existingExp) > Date.now();
      nextFlowsPatch = {
        ...nextFlowsPatch,
        copilotAutoApply: true,
        copilotAutoApplyExpiresAt: validExisting
          ? existingExp
          : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
    } else {
      nextFlowsPatch = {
        ...nextFlowsPatch,
        copilotAutoApply: false,
        copilotAutoApplyExpiresAt: null,
      };
    }
  }

  const mergedRaw: Record<string, any> = {
    personality: patch.personality ? { ...cur.personality, ...patch.personality } : cur.personality,
    messages: patch.messages ? { ...cur.messages, ...patch.messages } : cur.messages,
    flows: nextFlowsPatch,
    reminders: patch.reminders ? { ...cur.reminders, ...patch.reminders } : cur.reminders,
    faqs: Array.isArray(patch.faqs) ? patch.faqs : cur.faqs,
    faqCategories: Array.isArray((patch as any).faqCategories)
      ? (patch as any).faqCategories
      : cur.faqCategories,
    visualCatalog: patch.visualCatalog
      ? {
          ...cur.visualCatalog,
          ...patch.visualCatalog,
          customized:
            typeof patch.visualCatalog.customized === 'boolean'
              ? patch.visualCatalog.customized
              : true,
        }
      : cur.visualCatalog,
    sellerOverview: patch.sellerOverview
      ? { ...cur.sellerOverview, ...patch.sellerOverview }
      : cur.sellerOverview,
    publishedSnapshot: cur.publishedSnapshot,
  };

  let bundle = sanitizeAgentConfigBundle(mergedRaw, storeName, params.storeSlug);

  if (params.publish) {
    const stamp =
      (params.publishedAt && params.publishedAt.trim()) ||
      new Date().toISOString();
    const snapshot = buildPublishedSnapshotFromBundle(bundle, stamp);
    bundle = {
      ...bundle,
      personality: { ...bundle.personality, lastPublishedAt: stamp },
      messages: { ...bundle.messages, lastPublishedAt: stamp },
      flows: { ...bundle.flows, lastPublishedAt: stamp },
      reminders: { ...bundle.reminders, lastPublishedAt: stamp },
      visualCatalog: {
        ...snapshot.visualCatalog,
        lastPublishedAt: stamp,
      },
      sellerOverview: {
        ...bundle.sellerOverview,
        hasPublishedOnce: true,
        hasUnsavedDraftChanges: false,
        lastPublishedAt: stamp,
      },
      publishedSnapshot: snapshot,
    };

    // Keep ChatbotPauseRule 'handoff' synchronized with published pauseOnTransfer
    await updateSellerConfig(prisma, storeId, {
      rules: {
        handoffWhenOccurs: snapshot.messages.pauseOnTransfer
          ? 'El vendedor se pausa'
          : 'No se pausa por este motivo',
      },
    }).catch(() => {});
  } else if (patch.personality || patch.messages || patch.flows || patch.reminders || patch.faqs || patch.visualCatalog) {
    bundle = {
      ...bundle,
      sellerOverview: {
        ...bundle.sellerOverview,
        hasUnsavedDraftChanges: true,
      },
    };
  }

  memAgentConfigByStore.set(storeId, bundle);

  if (useDb()) {
    const draftOnly = {
      personality: bundle.personality,
      messages: bundle.messages,
      flows: bundle.flows,
      reminders: bundle.reminders,
      faqs: bundle.faqs,
      ...(bundle.faqCategories ? { faqCategories: bundle.faqCategories } : {}),
      visualCatalog: bundle.visualCatalog,
      sellerOverview: bundle.sellerOverview,
    };
    const pubJsonObj = bundle.publishedSnapshot ?? null;
    const pubAtRaw = bundle.publishedSnapshot?.publishedAt || bundle.sellerOverview.lastPublishedAt || null;
    const pubAtDate =
      pubAtRaw && !Number.isNaN(Date.parse(String(pubAtRaw)))
        ? new Date(pubAtRaw)
        : params.publish
          ? new Date()
          : null;
    const persistedCanvasMode = String(bundle.flows.mode || bundle.flows.canvasMode || 'flujo');
    const persistedAutoApply = Boolean(bundle.flows.copilotAutoApply);
    const persistedAutoApplyExpiresAt =
      persistedAutoApply && bundle.flows.copilotAutoApplyExpiresAt
        ? new Date(bundle.flows.copilotAutoApplyExpiresAt)
        : null;

    const persistedTextRulesOverride =
      typeof bundle.flows.textRulesOverride === 'string'
        ? bundle.flows.textRulesOverride
        : null;

    if (typeof (prisma as any)?.chatbotAgentConfig?.upsert === 'function') {
      try {
        await (prisma as any).chatbotAgentConfig.upsert({
          where: { storeId },
          create: {
            storeId,
            draftJson: draftOnly as any,
            canvasMode: persistedCanvasMode,
            copilotAutoApply: persistedAutoApply,
            copilotAutoApplyExpiresAt: persistedAutoApplyExpiresAt,
            textRulesOverride: persistedTextRulesOverride,
            ...(pubJsonObj ? { publishedJson: pubJsonObj as any } : {}),
            ...(pubAtDate ? { publishedAt: pubAtDate } : {}),
          },
          update: {
            draftJson: draftOnly as any,
            canvasMode: persistedCanvasMode,
            copilotAutoApply: persistedAutoApply,
            copilotAutoApplyExpiresAt: persistedAutoApplyExpiresAt,
            textRulesOverride: persistedTextRulesOverride,
            ...(pubJsonObj ? { publishedJson: pubJsonObj as any } : {}),
            ...(pubAtDate ? { publishedAt: pubAtDate } : {}),
          },
        });
      } catch (err: any) {
        console.warn('[Chatbot Repo] Error persistiendo chatbot_agent_configs:', err?.message || err);
        throw err;
      }
    }

    if (patch.flows || params.publish) {
      await syncNormalizedAgentFlowsToDb(prisma, storeId, bundle.flows, false);
      if (params.publish && pubJsonObj) {
        await syncNormalizedAgentFlowsToDb(prisma, storeId, pubJsonObj.flows, true);
      }
    }

    if (
      params.publish &&
      pubJsonObj &&
      typeof (prisma as any)?.chatbotAgentConfigVersion?.create === 'function'
    ) {
      try {
        const latest = await (prisma as any).chatbotAgentConfigVersion.findFirst({
          where: { storeId },
          orderBy: { versionNumber: 'desc' },
          select: { versionNumber: true },
        });
        const nextVersion = (Number(latest?.versionNumber) || 0) + 1;
        await (prisma as any).chatbotAgentConfigVersion.create({
          data: {
            storeId,
            versionNumber: nextVersion,
            snapshotJson: pubJsonObj as any,
            changeSummary: params.changeSummary || 'Publicación desde panel',
            actorLabel: params.actorLabel || 'Tienda',
            publishedAt: pubAtDate ?? new Date(),
          },
        });
      } catch {
        // Non-fatal version logging
      }
    }

    if (previousMediaUrls.length > 0) {
      const nextMediaUrls = extractAgentConfigMediaUrls(bundle);
      const nextKeysAndUrls = new Set<string>();
      for (const u of nextMediaUrls) {
        nextKeysAndUrls.add(u);
        const k = extractStorageKey(u);
        if (k) nextKeysAndUrls.add(k);
      }
      const removedMediaUrls = previousMediaUrls.filter((u) => {
        if (nextKeysAndUrls.has(u)) return false;
        const k = extractStorageKey(u);
        return !k || !nextKeysAndUrls.has(k);
      });
      if (removedMediaUrls.length > 0) {
        void deleteUnreferencedMediaUrls(prisma, removedMediaUrls).catch(() => {});
      }
    }
  }

  return bundle;
}

export async function listCopilotSessionsForStore(
  prisma: PrismaClient,
  storeId: string
) {
  if (!useDb() || typeof (prisma as any)?.agentCopilotSession?.findMany !== 'function') {
    return [];
  }
  const rows = await (prisma as any).agentCopilotSession.findMany({
    where: { storeId },
    orderBy: { updatedAt: 'desc' },
    take: 25,
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  return (rows || []).map((s: any) => ({
    id: String(s.id),
    title: String(s.title || 'Conversación actual'),
    updatedAt: s.updatedAt instanceof Date ? s.updatedAt.toISOString() : String(s.updatedAt),
    messages: (s.messages || []).map((m: any) => ({
      id: String(m.id),
      role: m.role === 'maya' ? 'maya' : 'user',
      text: String(m.text || ''),
      time: String(m.timeLabel || ''),
      ...(m.isError ? { isError: true } : {}),
      ...(m.appliedSummary ? { appliedSummary: String(m.appliedSummary) } : {}),
      ...(Array.isArray(m.pendingOperationsJson) ? { pendingOperations: m.pendingOperationsJson } : {}),
      ...(Array.isArray(m.suggestedProductIds) && m.suggestedProductIds.length > 0
        ? { suggestedProductIds: m.suggestedProductIds.map(String) }
        : {}),
    })),
  }));
}

export async function createCopilotSessionForStore(
  prisma: PrismaClient,
  storeId: string,
  title = 'Nueva conversación'
) {
  if (!useDb() || typeof (prisma as any)?.agentCopilotSession?.create !== 'function') {
    return {
      id: `session-${Date.now()}`,
      title,
      updatedAt: new Date().toISOString(),
      messages: [],
    };
  }
  const created = await (prisma as any).agentCopilotSession.create({
    data: {
      storeId,
      title: String(title || 'Nueva conversación').slice(0, 80),
    },
  });
  return {
    id: String(created.id),
    title: String(created.title),
    updatedAt: created.updatedAt instanceof Date ? created.updatedAt.toISOString() : String(created.updatedAt),
    messages: [],
  };
}

export async function appendCopilotMessageForStore(
  prisma: PrismaClient,
  storeId: string,
  sessionId: string,
  msg: {
    role: 'user' | 'maya';
    text: string;
    timeLabel?: string;
    isError?: boolean;
    appliedSummary?: string | null;
    pendingOperations?: any[] | null;
    suggestedProductIds?: string[];
  }
) {
  if (!useDb() || typeof (prisma as any)?.agentCopilotSession?.findFirst !== 'function') {
    return null;
  }
  let session = await (prisma as any).agentCopilotSession.findFirst({
    where: { id: sessionId, storeId },
    select: { id: true, title: true },
  });
  if (!session) {
    session = await (prisma as any).agentCopilotSession.create({
      data: {
        storeId,
        title: msg.role === 'user' ? msg.text.slice(0, 48) : 'Conversación actual',
      },
      select: { id: true, title: true },
    });
  }
  const createdMsg = await (prisma as any).agentCopilotMessage.create({
    data: {
      sessionId: session.id,
      role: msg.role,
      text: msg.text,
      timeLabel: msg.timeLabel || '',
      isError: Boolean(msg.isError),
      appliedSummary: msg.appliedSummary || null,
      pendingOperationsJson: Array.isArray(msg.pendingOperations) ? msg.pendingOperations : null,
      suggestedProductIds: Array.isArray(msg.suggestedProductIds) ? msg.suggestedProductIds.map(String) : [],
    },
  });
  const shouldUpdateTitle =
    msg.role === 'user' &&
    (session.title === 'Conversación actual' || session.title === 'Nueva conversación');
  await (prisma as any).agentCopilotSession.update({
    where: { id: session.id },
    data: {
      updatedAt: new Date(),
      ...(shouldUpdateTitle ? { title: msg.text.trim().slice(0, 48) || session.title } : {}),
    },
  });
  return {
    sessionId: session.id,
    messageId: String(createdMsg.id),
  };
}

export async function markCopilotMessageAppliedForStore(
  prisma: PrismaClient,
  storeId: string,
  sessionId: string,
  messageId: string,
  appliedSummary: string
): Promise<boolean> {
  if (!useDb() || typeof (prisma as any)?.agentCopilotMessage?.findFirst !== 'function') {
    return false;
  }
  const found = await (prisma as any).agentCopilotMessage.findFirst({
    where: {
      id: messageId,
      sessionId,
      session: { storeId },
    },
    select: { id: true },
  });
  if (!found) return false;
  await (prisma as any).agentCopilotMessage.update({
    where: { id: found.id },
    data: {
      appliedSummary: String(appliedSummary || 'Aplicado al flujo'),
      pendingOperationsJson: null,
    },
  });
  return true;
}

export async function updateCopilotAuthorizationForStore(
  prisma: PrismaClient,
  storeId: string,
  enabled: boolean,
  storeName = 'Tu Tienda'
): Promise<{ copilotAutoApply: boolean; copilotAutoApplyExpiresAt: string | null }> {
  const expiresAt = enabled
    ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    : null;
  const cur = await getAgentConfigForStore(prisma, storeId, storeName);
  await saveAgentConfigForStore(prisma, storeId, {
    storeName,
    patch: {
      flows: {
        ...cur.flows,
        copilotAutoApply: Boolean(enabled),
        copilotAutoApplyExpiresAt: expiresAt,
      },
    },
    publish: false,
  });
  return {
    copilotAutoApply: Boolean(enabled),
    copilotAutoApplyExpiresAt: expiresAt,
  };
}

export async function listAgentConfigVersionsForStore(
  prisma: PrismaClient,
  storeId: string,
  limit = 10
) {
  if (!useDb() || typeof (prisma as any)?.chatbotAgentConfigVersion?.findMany !== 'function') {
    return [];
  }
  return (prisma as any).chatbotAgentConfigVersion.findMany({
    where: { storeId },
    orderBy: { versionNumber: 'desc' },
    take: Math.min(Math.max(limit, 1), 30),
    select: {
      id: true,
      versionNumber: true,
      changeSummary: true,
      actorLabel: true,
      publishedAt: true,
    },
  });
}

export async function rollbackAgentConfigVersionForStore(
  prisma: PrismaClient,
  storeId: string,
  versionNumber: number,
  actorLabel = 'Agente IA (rollback)'
): Promise<AgentConfigBundle | null> {
  if (!useDb() || typeof (prisma as any)?.chatbotAgentConfigVersion?.findFirst !== 'function') {
    return null;
  }
  const target = await (prisma as any).chatbotAgentConfigVersion.findFirst({
    where: { storeId, versionNumber },
  });
  if (!target?.snapshotJson || typeof target.snapshotJson !== 'object') {
    return null;
  }
  const snap = target.snapshotJson as Partial<AgentPublishedSnapshot>;
  return saveAgentConfigForStore(prisma, storeId, {
    patch: {
      personality: snap.personality,
      messages: snap.messages,
      flows: snap.flows,
      faqs: snap.faqs,
      reminders: snap.reminders,
      visualCatalog: snap.visualCatalog,
    },
    publish: true,
    actorLabel,
    changeSummary: `Rollback a versión #${versionNumber}`,
  });
}


