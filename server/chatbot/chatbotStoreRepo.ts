import { PrismaClient } from '@prisma/client';
import { createEmptyCartState } from './aiEngine';

export interface ChatbotConfigRecord {
  id: string;
  storeId: string;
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

export interface ChatbotConversationRecord {
  id: string;
  storeId: string;
  customerPhone: string;
  realPhone: string | null;
  customerName: string | null;
  mode: 'IA' | 'PERSONAL';
  completed: boolean;
  unreadCount: number;
  cartData: any;
  cartUpdatedAt: string | null;
  rateLimitWindowStart: string | null;
  rateLimitCount: number;
  rateLimitBlockedUntil: string | null;
  lastMessageAt: string;
  lastMessagePreview: string;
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
const memConversations = new Map<string, ChatbotConversationRecord>();
const memMessages = new Map<string, ChatbotMessageRecord[]>();

export function purgeInMemoryChatbotStore(storeId: string): void {
  memConfigs.delete(storeId);
  for (const [convId, conv] of memConversations.entries()) {
    if (conv.storeId === storeId) {
      memConversations.delete(convId);
      memMessages.delete(convId);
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
    return { ...existing, excludedPhones: [...existing.excludedPhones] };
  }

  let row = await prisma.chatbotConfig.findUnique({ where: { storeId } });
  if (!row) {
    row = await prisma.chatbotConfig.create({
      data: { storeId, isEnabled: true, planStatus: 'active' },
    });
  }
  return {
    id: row.id,
    storeId: row.storeId,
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
}

export async function updateChatbotConfig(
  prisma: PrismaClient,
  storeId: string,
  patch: Partial<{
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
    return { ...updated, excludedPhones: [...updated.excludedPhones] };
  }

  const row = await prisma.chatbotConfig.upsert({
    where: { storeId },
    create: { storeId, isEnabled: true, planStatus: 'active', ...sanitizedPatch },
    update: sanitizedPatch,
  });
  return {
    id: row.id,
    storeId: row.storeId,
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
}

export async function listConversationsForStore(
  prisma: PrismaClient,
  storeId: string
): Promise<ChatbotConversationRecord[]> {
  const cutoff = getChatbotRetentionCutoff();
  const cutoffMs = cutoff.getTime();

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
        return {
          ...c,
          ...(allExpired
            ? {
                completed: false,
                unreadCount: 0,
                cartData: createEmptyCartState(),
                cartUpdatedAt: null,
                lastMessagePreview: '',
              }
            : {}),
          messages: [...recentMessages],
        };
      });
    return list;
  }

  const rows = await prisma.chatbotConversation.findMany({
    where: { storeId },
    orderBy: { lastMessageAt: 'desc' },
    take: 60,
    include: {
      messages: {
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      },
    },
  });

  return rows.map((r) => {
    const allExpired = r.messages.length === 0 && r.lastMessageAt.getTime() < cutoffMs;
    return {
      id: r.id,
      storeId: r.storeId,
      customerPhone: r.customerPhone,
      realPhone: r.realPhone ?? null,
      customerName: r.customerName,
      mode: r.mode,
      completed: allExpired ? false : r.completed,
      unreadCount: allExpired ? 0 : r.unreadCount,
      cartData: allExpired ? createEmptyCartState() : r.cartData,
      cartUpdatedAt: allExpired ? null : toIso(r.cartUpdatedAt),
      rateLimitWindowStart: allExpired ? null : toIso(r.rateLimitWindowStart),
      rateLimitCount: allExpired ? 0 : r.rateLimitCount,
      rateLimitBlockedUntil: allExpired ? null : toIso(r.rateLimitBlockedUntil),
      lastMessageAt: r.lastMessageAt.toISOString(),
      lastMessagePreview: allExpired ? '' : r.lastMessagePreview,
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
      return {
        conversation: {
          ...existing,
          ...(allExpired
            ? {
                completed: false,
                unreadCount: 0,
                cartData: createEmptyCartState(),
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
    const created: ChatbotConversationRecord = {
      id,
      storeId,
      customerPhone,
      realPhone: storedRealPhone,
      customerName: customerName || null,
      mode: 'IA',
      completed: false,
      unreadCount: 0,
      cartData: createEmptyCartState(),
      cartUpdatedAt: null,
      rateLimitWindowStart: null,
      rateLimitCount: 0,
      rateLimitBlockedUntil: null,
      lastMessageAt: new Date().toISOString(),
      lastMessagePreview: '',
      messages: [],
    };
    memConversations.set(id, created);
    memMessages.set(id, []);
    return { conversation: { ...created }, isNew: true };
  }

  const recentMsgInclude = {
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
  return {
    isNew,
    conversation: {
      id: row.id,
      storeId: row.storeId,
      customerPhone: row.customerPhone,
      realPhone: row.realPhone ?? null,
      customerName: row.customerName,
      mode: row.mode,
      completed: allExpired ? false : row.completed,
      unreadCount: allExpired ? 0 : row.unreadCount,
      cartData: allExpired ? createEmptyCartState() : row.cartData,
      cartUpdatedAt: allExpired ? null : toIso(row.cartUpdatedAt),
      rateLimitWindowStart: allExpired ? null : toIso(row.rateLimitWindowStart),
      rateLimitCount: allExpired ? 0 : row.rateLimitCount,
      rateLimitBlockedUntil: allExpired ? null : toIso(row.rateLimitBlockedUntil),
      lastMessageAt: row.lastMessageAt.toISOString(),
      lastMessagePreview: allExpired ? '' : row.lastMessagePreview,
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
  customerPhone: string;
  realPhone: string | null;
  customerName: string | null;
  mode: 'IA' | 'PERSONAL';
  completed: boolean;
  unreadCount: number;
} | null> {
  if (!useDb()) {
    const c = memConversations.get(conversationId);
    if (!c) return null;
    return {
      id: c.id,
      storeId: c.storeId,
      customerPhone: c.customerPhone,
      realPhone: c.realPhone ?? null,
      customerName: c.customerName,
      mode: c.mode,
      completed: c.completed,
      unreadCount: c.unreadCount,
    };
  }
  const r = await prisma.chatbotConversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      storeId: true,
      customerPhone: true,
      realPhone: true,
      customerName: true,
      mode: true,
      completed: true,
      unreadCount: true,
    },
  });
  return r || null;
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
    return {
      ...c,
      ...(allExpired
        ? {
            completed: false,
            unreadCount: 0,
            cartData: createEmptyCartState(),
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
      messages: {
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: 'desc' },
        take: 120,
      },
    },
  });
  if (!r) return null;
  const allExpired = r.messages.length === 0 && r.lastMessageAt.getTime() < cutoffMs;
  return {
    id: r.id,
    storeId: r.storeId,
    customerPhone: r.customerPhone,
    realPhone: r.realPhone ?? null,
    customerName: r.customerName,
    mode: r.mode,
    completed: allExpired ? false : r.completed,
    unreadCount: allExpired ? 0 : r.unreadCount,
    cartData: allExpired ? createEmptyCartState() : r.cartData,
    cartUpdatedAt: allExpired ? null : toIso(r.cartUpdatedAt),
    rateLimitWindowStart: allExpired ? null : toIso(r.rateLimitWindowStart),
    rateLimitCount: allExpired ? 0 : r.rateLimitCount,
    rateLimitBlockedUntil: allExpired ? null : toIso(r.rateLimitBlockedUntil),
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastMessagePreview: allExpired ? '' : r.lastMessagePreview,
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
    customerPhone: string;
    realPhone: string | null;
    customerName: string | null;
    mode: 'IA' | 'PERSONAL';
    completed: boolean;
    unreadCount: number;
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
      ...(patch.customerPhone !== undefined ? { customerPhone: patch.customerPhone } : {}),
      ...(patch.realPhone !== undefined ? { realPhone: patch.realPhone } : {}),
      ...(patch.customerName !== undefined ? { customerName: patch.customerName } : {}),
      ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
      ...(patch.completed !== undefined ? { completed: patch.completed } : {}),
      ...(patch.unreadCount !== undefined ? { unreadCount: patch.unreadCount } : {}),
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
    realPhone: string | null;
    customerName: string | null;
    mode: 'IA' | 'PERSONAL';
    completed: boolean;
    unreadCount: number;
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
  }
): Promise<ChatbotMessageRecord | null> {
  const now = new Date();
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
      createdAt: now.toISOString(),
    };
    arr.push(msg);
    memMessages.set(params.conversationId, arr);

    const conv = memConversations.get(params.conversationId);
    if (conv) {
      conv.lastMessageAt = now.toISOString();
      conv.lastMessagePreview = preview;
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
      },
    });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return null;
    }
    throw err;
  }

  await prisma.chatbotConversation.update({
    where: { id: params.conversationId },
    data: {
      lastMessageAt: now,
      lastMessagePreview: preview,
      ...(params.incrementUnread ? { unreadCount: { increment: 1 } } : {}),
    },
  });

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
        conv.mode !== 'PERSONAL' &&
        isPhoneExcludedFromBot(normalized, conv.customerPhone, conv.realPhone)
      ) {
        conv.mode = 'PERSONAL';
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
    where: { storeId, completed: false, mode: 'IA' },
    select: { id: true, customerPhone: true, realPhone: true },
  });
  const matchingIds = rows
    .filter((r) => isPhoneExcludedFromBot(normalized, r.customerPhone, r.realPhone))
    .map((r) => r.id);

  if (matchingIds.length > 0) {
    await prisma.chatbotConversation.updateMany({
      where: { id: { in: matchingIds } },
      data: { mode: 'PERSONAL' },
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
          conv.cartData = createEmptyCartState();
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

  // Protect & promote any expired chatbot media referenced by balance_transactions or chatbot_payment_requests
  const protectedUnpromotedKeys = new Set<string>();
  if (candidateUrls.length > 0) {
    const matchVariants = buildUrlMatchVariants(candidateUrls);
    const [linkedTxs, linkedPayReqs] = await Promise.all([
      typeof (prisma.balanceTransaction as any)?.findMany === 'function'
        ? prisma.balanceTransaction.findMany({
            where: { receiptUrl: { in: matchVariants } },
            select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
          })
        : Promise.resolve([]),
      typeof (prisma.chatbotPaymentRequest as any)?.findMany === 'function'
        ? prisma.chatbotPaymentRequest.findMany({
            where: { receiptUrl: { in: matchVariants } },
            select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
          })
        : Promise.resolve([]),
    ]);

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

    for (const pr of linkedPayReqs as Array<{ id: string; receiptUrl: string | null; store?: { userId?: string | null } }>) {
      if (!pr.receiptUrl) continue;
      const promotedUrl = await promoteOrProtect(pr.receiptUrl, pr.store?.userId || null);
      if (promotedUrl && promotedUrl !== pr.receiptUrl && typeof (prisma.chatbotPaymentRequest as any)?.update === 'function') {
        await prisma.chatbotPaymentRequest.update({
          where: { id: pr.id },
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
            cartData: createEmptyCartState() as any,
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
