import { PrismaClient } from '@prisma/client';
import { createEmptyCartState } from './aiEngine';

export interface ChatbotConfigRecord {
  id: string;
  storeId: string;
  isEnabled: boolean;
  trialUsed: boolean;
  trialStartedAt: string | null;
  serviceExpiresAt: string | null;
  planStatus: 'inactive' | 'trial' | 'active' | 'expired' | 'pending_payment';
  evolutionInstanceName: string | null;
  connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
  hasConnectedBefore: boolean;
  connectedPhone: string | null;
  lastQrCode: string | null;
  lastQrAt: string | null;
  lastHealthCheckAt: string | null;
  disconnectNotifiedAt: string | null;
}

export interface ChatbotMessageRecord {
  id: string;
  conversationId: string;
  sender: 'client' | 'bot' | 'store';
  text: string;
  externalMessageId: string | null;
  deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
  createdAt: string;
}

export interface ChatbotConversationRecord {
  id: string;
  storeId: string;
  customerPhone: string;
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

export interface ChatbotPaymentRequestRecord {
  id: string;
  storeId: string;
  storeName?: string;
  storeUsername?: string;
  amount: number;
  days: number;
  receiptUrl: string | null;
  receiptName: string | null;
  operationCode: string | null;
  notes: string | null;
  status: 'pendiente_verificacion' | 'completado' | 'rechazado';
  adminNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

// In-memory fallback store when DATABASE_URL is absent in dev preview
const memConfigs = new Map<string, ChatbotConfigRecord>();
const memConversations = new Map<string, ChatbotConversationRecord>();
const memMessages = new Map<string, ChatbotMessageRecord[]>();
const memPaymentRequests = new Map<string, ChatbotPaymentRequestRecord>();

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

export function isServiceActiveNow(_cfg?: ChatbotConfigRecord | null): boolean {
  return true;
}

export function computeEffectivePlanStatus(_cfg: ChatbotConfigRecord): ChatbotConfigRecord['planStatus'] {
  return 'active';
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
        trialUsed: false,
        trialStartedAt: null,
        serviceExpiresAt: null,
        planStatus: 'active',
        evolutionInstanceName: null,
        connectionStatus: 'disconnected',
        hasConnectedBefore: false,
        connectedPhone: null,
        lastQrCode: null,
        lastQrAt: null,
        lastHealthCheckAt: null,
        disconnectNotifiedAt: null,
      };
      memConfigs.set(storeId, existing);
    }
    existing.isEnabled = true;
    existing.planStatus = 'active';
    return { ...existing };
  }

  let row = await prisma.chatbotConfig.findUnique({ where: { storeId } });
  if (!row) {
    row = await prisma.chatbotConfig.create({
      data: { storeId, isEnabled: true, planStatus: 'active' },
    });
  } else if (!row.isEnabled || row.planStatus !== 'active') {
    row = await prisma.chatbotConfig.update({
      where: { storeId },
      data: { isEnabled: true, planStatus: 'active' },
    }).catch(() => row!);
  }
  const mapped: ChatbotConfigRecord = {
    id: row.id,
    storeId: row.storeId,
    isEnabled: true,
    trialUsed: row.trialUsed,
    trialStartedAt: toIso(row.trialStartedAt),
    serviceExpiresAt: toIso(row.serviceExpiresAt),
    planStatus: 'active',
    evolutionInstanceName: row.evolutionInstanceName,
    connectionStatus: row.connectionStatus,
    hasConnectedBefore: row.hasConnectedBefore,
    connectedPhone: row.connectedPhone,
    lastQrCode: row.lastQrCode,
    lastQrAt: toIso(row.lastQrAt),
    lastHealthCheckAt: toIso(row.lastHealthCheckAt),
    disconnectNotifiedAt: toIso(row.disconnectNotifiedAt),
  };

  return mapped;
}

export async function updateChatbotConfig(
  prisma: PrismaClient,
  storeId: string,
  patch: Partial<{
    isEnabled: boolean;
    trialUsed: boolean;
    trialStartedAt: Date | null;
    serviceExpiresAt: Date | null;
    planStatus: 'inactive' | 'trial' | 'active' | 'expired' | 'pending_payment';
    evolutionInstanceName: string | null;
    connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
    hasConnectedBefore: boolean;
    connectedPhone: string | null;
    lastQrCode: string | null;
    lastQrAt: Date | null;
    lastHealthCheckAt: Date | null;
    disconnectNotifiedAt: Date | null;
  }>
): Promise<ChatbotConfigRecord> {
  if (!useDb()) {
    const cur = await getOrCreateChatbotConfig(prisma, storeId);
    const updated: ChatbotConfigRecord = {
      ...cur,
      ...(patch.isEnabled !== undefined ? { isEnabled: patch.isEnabled } : {}),
      ...(patch.trialUsed !== undefined ? { trialUsed: patch.trialUsed } : {}),
      ...(patch.trialStartedAt !== undefined ? { trialStartedAt: toIso(patch.trialStartedAt) } : {}),
      ...(patch.serviceExpiresAt !== undefined ? { serviceExpiresAt: toIso(patch.serviceExpiresAt) } : {}),
      ...(patch.planStatus !== undefined ? { planStatus: patch.planStatus } : {}),
      ...(patch.evolutionInstanceName !== undefined ? { evolutionInstanceName: patch.evolutionInstanceName } : {}),
      ...(patch.connectionStatus !== undefined ? { connectionStatus: patch.connectionStatus } : {}),
      ...(patch.hasConnectedBefore !== undefined ? { hasConnectedBefore: patch.hasConnectedBefore } : {}),
      ...(patch.connectedPhone !== undefined ? { connectedPhone: patch.connectedPhone } : {}),
      ...(patch.lastQrCode !== undefined ? { lastQrCode: patch.lastQrCode } : {}),
      ...(patch.lastQrAt !== undefined ? { lastQrAt: toIso(patch.lastQrAt) } : {}),
      ...(patch.lastHealthCheckAt !== undefined ? { lastHealthCheckAt: toIso(patch.lastHealthCheckAt) } : {}),
      ...(patch.disconnectNotifiedAt !== undefined ? { disconnectNotifiedAt: toIso(patch.disconnectNotifiedAt) } : {}),
    };
    memConfigs.set(storeId, updated);
    return { ...updated };
  }

  const row = await prisma.chatbotConfig.upsert({
    where: { storeId },
    create: { storeId, isEnabled: true, planStatus: 'active', ...patch },
    update: patch,
  });
  return {
    id: row.id,
    storeId: row.storeId,
    isEnabled: true,
    trialUsed: row.trialUsed,
    trialStartedAt: toIso(row.trialStartedAt),
    serviceExpiresAt: toIso(row.serviceExpiresAt),
    planStatus: 'active',
    evolutionInstanceName: row.evolutionInstanceName,
    connectionStatus: row.connectionStatus,
    hasConnectedBefore: row.hasConnectedBefore,
    connectedPhone: row.connectedPhone,
    lastQrCode: row.lastQrCode,
    lastQrAt: toIso(row.lastQrAt),
    lastHealthCheckAt: toIso(row.lastHealthCheckAt),
    disconnectNotifiedAt: toIso(row.disconnectNotifiedAt),
  };
}

export async function listConversationsForStore(
  prisma: PrismaClient,
  storeId: string
): Promise<ChatbotConversationRecord[]> {
  if (!useDb()) {
    const list = Array.from(memConversations.values())
      .filter((c) => c.storeId === storeId)
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
      .map((c) => ({
        ...c,
        messages: [...(memMessages.get(c.id) || [])],
      }));
    return list;
  }

  const rows = await prisma.chatbotConversation.findMany({
    where: { storeId },
    orderBy: { lastMessageAt: 'desc' },
    take: 60,
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 100,
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    storeId: r.storeId,
    customerPhone: r.customerPhone,
    customerName: r.customerName,
    mode: r.mode,
    completed: r.completed,
    unreadCount: r.unreadCount,
    cartData: r.cartData,
    cartUpdatedAt: toIso(r.cartUpdatedAt),
    rateLimitWindowStart: toIso(r.rateLimitWindowStart),
    rateLimitCount: r.rateLimitCount,
    rateLimitBlockedUntil: toIso(r.rateLimitBlockedUntil),
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastMessagePreview: r.lastMessagePreview,
    messages: [...r.messages].reverse().map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      sender: m.sender,
      text: m.text,
      externalMessageId: m.externalMessageId,
      deliveryStatus: m.deliveryStatus,
      createdAt: m.createdAt.toISOString(),
    })),
  }));
}

export async function getOrCreateConversation(
  prisma: PrismaClient,
  storeId: string,
  customerPhone: string,
  customerName?: string | null
): Promise<{ conversation: ChatbotConversationRecord; isNew: boolean }> {
  if (!useDb()) {
    const existing = Array.from(memConversations.values()).find(
      (c) => c.storeId === storeId && c.customerPhone === customerPhone
    );
    if (existing) {
      return {
        conversation: { ...existing, messages: [...(memMessages.get(existing.id) || [])] },
        isNew: false,
      };
    }
    const id = genId('conv');
    const created: ChatbotConversationRecord = {
      id,
      storeId,
      customerPhone,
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

  let row = await prisma.chatbotConversation.findUnique({
    where: { storeId_customerPhone: { storeId, customerPhone } },
    include: { messages: { orderBy: { createdAt: 'desc' }, take: 30 } },
  });
  let isNew = false;
  if (!row) {
    isNew = true;
    row = await prisma.chatbotConversation.create({
      data: {
        storeId,
        customerPhone,
        customerName: customerName || null,
        mode: 'IA',
        completed: false,
        cartData: createEmptyCartState() as any,
      },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 30 } },
    });
  }
  return {
    isNew,
    conversation: {
      id: row.id,
      storeId: row.storeId,
      customerPhone: row.customerPhone,
      customerName: row.customerName,
      mode: row.mode,
      completed: row.completed,
      unreadCount: row.unreadCount,
      cartData: row.cartData,
      cartUpdatedAt: toIso(row.cartUpdatedAt),
      rateLimitWindowStart: toIso(row.rateLimitWindowStart),
      rateLimitCount: row.rateLimitCount,
      rateLimitBlockedUntil: toIso(row.rateLimitBlockedUntil),
      lastMessageAt: row.lastMessageAt.toISOString(),
      lastMessagePreview: row.lastMessagePreview,
      messages: [...row.messages].reverse().map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        sender: m.sender,
        text: m.text,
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
  if (!useDb()) {
    const c = memConversations.get(conversationId);
    if (!c) return null;
    return { ...c, messages: [...(memMessages.get(c.id) || [])] };
  }
  const r = await prisma.chatbotConversation.findUnique({
    where: { id: conversationId },
    include: { messages: { orderBy: { createdAt: 'desc' }, take: 120 } },
  });
  if (!r) return null;
  return {
    id: r.id,
    storeId: r.storeId,
    customerPhone: r.customerPhone,
    customerName: r.customerName,
    mode: r.mode,
    completed: r.completed,
    unreadCount: r.unreadCount,
    cartData: r.cartData,
    cartUpdatedAt: toIso(r.cartUpdatedAt),
    rateLimitWindowStart: toIso(r.rateLimitWindowStart),
    rateLimitCount: r.rateLimitCount,
    rateLimitBlockedUntil: toIso(r.rateLimitBlockedUntil),
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastMessagePreview: r.lastMessagePreview,
    messages: [...r.messages].reverse().map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      sender: m.sender,
      text: m.text,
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
    externalMessageId?: string | null;
    deliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed';
    incrementUnread?: boolean;
  }
): Promise<ChatbotMessageRecord | null> {
  const now = new Date();
  const preview = params.text.replace(/\n+/g, ' ').slice(0, 140);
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
    externalMessageId: created.externalMessageId,
    deliveryStatus: created.deliveryStatus,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateMessageById(
  prisma: PrismaClient,
  messageId: string,
  patch: Partial<{
    externalMessageId: string | null;
    deliveryStatus: 'sent' | 'delivered' | 'read' | 'failed';
  }>
): Promise<void> {
  if (!messageId) return;
  if (!useDb()) {
    for (const [convId, msgs] of memMessages.entries()) {
      const m = msgs.find((x) => x.id === messageId);
      if (m) {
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

export async function createChatbotPaymentRequest(
  prisma: PrismaClient,
  params: {
    storeId: string;
    amount: number;
    days?: number;
    receiptUrl?: string | null;
    receiptName?: string | null;
    operationCode?: string | null;
    notes?: string | null;
  }
): Promise<ChatbotPaymentRequestRecord> {
  if (!useDb()) {
    const rec: ChatbotPaymentRequestRecord = {
      id: genId('cbpay'),
      storeId: params.storeId,
      amount: params.amount,
      days: params.days || 30,
      receiptUrl: params.receiptUrl || null,
      receiptName: params.receiptName || null,
      operationCode: params.operationCode || null,
      notes: params.notes || null,
      status: 'pendiente_verificacion',
      adminNotes: null,
      reviewedByUserId: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    };
    memPaymentRequests.set(rec.id, rec);
    await updateChatbotConfig(prisma, params.storeId, { planStatus: 'pending_payment' });
    return rec;
  }

  const created = await prisma.chatbotPaymentRequest.create({
    data: {
      storeId: params.storeId,
      amount: params.amount,
      days: params.days || 30,
      receiptUrl: params.receiptUrl || null,
      receiptName: params.receiptName || null,
      operationCode: params.operationCode || null,
      notes: params.notes || null,
      status: 'pendiente_verificacion',
    },
  });

  await prisma.chatbotConfig.upsert({
    where: { storeId: params.storeId },
    create: { storeId: params.storeId, planStatus: 'pending_payment' },
    update: { planStatus: 'pending_payment' },
  });

  return {
    id: created.id,
    storeId: created.storeId,
    amount: Number(created.amount),
    days: created.days,
    receiptUrl: created.receiptUrl,
    receiptName: created.receiptName,
    operationCode: created.operationCode,
    notes: created.notes,
    status: created.status,
    adminNotes: created.adminNotes,
    reviewedByUserId: created.reviewedByUserId,
    reviewedAt: toIso(created.reviewedAt),
    createdAt: created.createdAt.toISOString(),
  };
}

export async function listPaymentRequestsForStore(
  prisma: PrismaClient,
  storeId: string
): Promise<ChatbotPaymentRequestRecord[]> {
  if (!useDb()) {
    return Array.from(memPaymentRequests.values())
      .filter((r) => r.storeId === storeId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  const rows = await prisma.chatbotPaymentRequest.findMany({
    where: { storeId },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return rows.map((r) => ({
    id: r.id,
    storeId: r.storeId,
    amount: Number(r.amount),
    days: r.days,
    receiptUrl: r.receiptUrl,
    receiptName: r.receiptName,
    operationCode: r.operationCode,
    notes: r.notes,
    status: r.status,
    adminNotes: r.adminNotes,
    reviewedByUserId: r.reviewedByUserId,
    reviewedAt: toIso(r.reviewedAt),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listAllChatbotPaymentRequestsForAdmin(
  prisma: PrismaClient
): Promise<ChatbotPaymentRequestRecord[]> {
  if (!useDb()) {
    return Array.from(memPaymentRequests.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  const rows = await prisma.chatbotPaymentRequest.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: {
      store: { select: { businessName: true, username: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    storeId: r.storeId,
    storeName: r.store?.businessName,
    storeUsername: r.store?.username,
    amount: Number(r.amount),
    days: r.days,
    receiptUrl: r.receiptUrl,
    receiptName: r.receiptName,
    operationCode: r.operationCode,
    notes: r.notes,
    status: r.status,
    adminNotes: r.adminNotes,
    reviewedByUserId: r.reviewedByUserId,
    reviewedAt: toIso(r.reviewedAt),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function reviewChatbotPaymentRequest(
  prisma: PrismaClient,
  params: {
    requestId: string;
    approve: boolean;
    adminUserId: string;
    adminNotes?: string;
    daysOverride?: number;
  }
): Promise<{ ok: boolean; error?: string; request?: ChatbotPaymentRequestRecord }> {
  if (!useDb()) {
    const req = memPaymentRequests.get(params.requestId);
    if (!req) return { ok: false, error: 'Solicitud no encontrada' };
    if (req.status !== 'pendiente_verificacion') {
      return { ok: false, error: 'Esta solicitud ya fue revisada' };
    }
    req.status = params.approve ? 'completado' : 'rechazado';
    req.adminNotes = params.adminNotes || null;
    req.reviewedByUserId = params.adminUserId;
    req.reviewedAt = new Date().toISOString();
    memPaymentRequests.set(req.id, req);

    await updateChatbotConfig(prisma, req.storeId, {
      isEnabled: true,
      planStatus: 'active',
    });
    return { ok: true, request: req };
  }

  const existing = await prisma.chatbotPaymentRequest.findUnique({
    where: { id: params.requestId },
  });
  if (!existing) return { ok: false, error: 'Solicitud no encontrada' };
  if (existing.status !== 'pendiente_verificacion') {
    return { ok: false, error: 'Esta solicitud ya fue revisada' };
  }

  const updated = await prisma.chatbotPaymentRequest.update({
    where: { id: params.requestId },
    data: {
      status: params.approve ? 'completado' : 'rechazado',
      adminNotes: params.adminNotes || null,
      reviewedByUserId: params.adminUserId,
      reviewedAt: new Date(),
    },
  });

  await updateChatbotConfig(prisma, existing.storeId, {
    isEnabled: true,
    planStatus: 'active',
  });

  return {
    ok: true,
    request: {
      id: updated.id,
      storeId: updated.storeId,
      amount: Number(updated.amount),
      days: updated.days,
      receiptUrl: updated.receiptUrl,
      receiptName: updated.receiptName,
      operationCode: updated.operationCode,
      notes: updated.notes,
      status: updated.status,
      adminNotes: updated.adminNotes,
      reviewedByUserId: updated.reviewedByUserId,
      reviewedAt: toIso(updated.reviewedAt),
      createdAt: updated.createdAt.toISOString(),
    },
  };
}
