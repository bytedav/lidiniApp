import { PrismaClient } from '@prisma/client';
import {
  fetchOrderItemsForTopProducts,
  fetchStoreConversationMetricsSnapshot,
  fetchStoreSalesAndVisitsSnapshot,
  findStoreForPublicVisitById,
  findStoreForPublicVisitBySlug,
  findStoreForVisitsAuthById,
  findStoreForVisitsAuthByOwner,
  findStoreForVisitsAuthBySlug,
  findStoreVisitsByStoreId,
  insertUniqueStoreVisit,
} from './reportsRepo';

export type ReportPeriod = 'today' | '7d' | '30d' | 'month' | 'all';

export async function resolvePublicVisitStore(
  prisma: PrismaClient,
  params: { storeId?: unknown; storeSlug?: unknown }
) {
  if (params.storeId) {
    return findStoreForPublicVisitById(prisma, String(params.storeId));
  }
  if (params.storeSlug) {
    const cleanSlug = String(params.storeSlug)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '');
    if (cleanSlug) {
      return findStoreForPublicVisitBySlug(prisma, cleanSlug);
    }
  }
  return null;
}

export async function resolveProtectedVisitsStore(
  prisma: PrismaClient,
  params: { storeId?: string; storeSlug?: string; ownerId: string }
) {
  if (params.storeId) {
    return findStoreForVisitsAuthById(prisma, params.storeId);
  }
  if (params.storeSlug) {
    return findStoreForVisitsAuthBySlug(prisma, params.storeSlug);
  }
  return findStoreForVisitsAuthByOwner(prisma, params.ownerId);
}

export async function recordPublicStoreVisit(
  prisma: PrismaClient,
  storeId: string,
  sessionKey: string
): Promise<{ recorded: boolean; id: string | null }> {
  if (!process.env.DATABASE_URL) {
    return { recorded: false, id: null };
  }
  const visitId = await insertUniqueStoreVisit(prisma, storeId, sessionKey);
  return { recorded: Boolean(visitId), id: visitId };
}

export async function listStoreVisits(prisma: PrismaClient, storeId: string) {
  const rows = await findStoreVisitsByStoreId(prisma, storeId);

  return rows.map((r) => ({
    id: `day_${r.day_str}`,
    day: r.day_str,
    visitedAt: `${r.day_str}T12:00:00.000Z`,
    count: Number(r.visit_count || 0),
  }));
}

function mapConversationChannelLabel(channel?: string | null): string {
  const clean = String(channel || '').toLowerCase();
  if (clean.includes('insta')) return 'Instagram';
  return 'WhatsApp';
}

export async function listStoreConversationMetrics(prisma: PrismaClient, storeId: string) {
  if (!process.env.DATABASE_URL) {
    return { conversations: [], clientMessages: [] };
  }
  const [rawConversations, clientMessageBuckets] = await fetchStoreConversationMetricsSnapshot(
    prisma,
    storeId
  );

  return {
    conversations: rawConversations.map((c) => ({
      id: c.id,
      channel: mapConversationChannelLabel(c.channel),
      createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
      lastMessageAt:
        c.lastMessageAt instanceof Date ? c.lastMessageAt.toISOString() : String(c.lastMessageAt),
      hasReply: Boolean(c.hasReply),
      isSale: Boolean(c.isSale),
    })),
    clientMessages: clientMessageBuckets.map((m) => ({
      createdAt: m.hourBucket instanceof Date ? m.hourBucket.toISOString() : String(m.hourBucket),
      channel: mapConversationChannelLabel(m.channel),
      count: Number(m.msgCount || 1),
    })),
  };
}

function getStartOfDayInTimezone(date: Date, timeZone: string): Date {
  const safeTz = (timeZone || 'America/Lima').trim() || 'America/Lima';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const localAsUtcMs = Date.UTC(
      map.year,
      (map.month || 1) - 1,
      map.day || 1,
      (map.hour || 0) % 24,
      map.minute || 0,
      map.second || 0
    );
    const offsetMs = localAsUtcMs - date.getTime();
    const midnightUtcMs = Date.UTC(map.year, (map.month || 1) - 1, map.day || 1, 0, 0, 0) - offsetMs;
    return new Date(midnightUtcMs);
  } catch {
    const d = new Date(date);
    d.setUTCHours(5, 0, 0, 0); // America/Lima fallback (UTC-5)
    return d;
  }
}

function getStartOfMonthInTimezone(date: Date, timeZone: string): Date {
  const safeTz = (timeZone || 'America/Lima').trim() || 'America/Lima';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const approxFirst = new Date(Date.UTC(map.year, (map.month || 1) - 1, 1, 12, 0, 0));
    return getStartOfDayInTimezone(approxFirst, safeTz);
  } catch {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 5, 0, 0));
  }
}

function resolvePeriodStart(
  period: ReportPeriod,
  days?: number,
  timeZone = 'America/Lima'
): Date | null {
  const now = new Date();
  if (typeof days === 'number' && Number.isFinite(days) && days > 0) {
    const safeDays = Math.min(365, Math.max(1, Math.floor(days)));
    if (safeDays === 1) {
      return getStartOfDayInTimezone(now, timeZone);
    }
    const d = new Date(now);
    d.setDate(d.getDate() - safeDays);
    return d;
  }

  if (period === 'today') {
    return getStartOfDayInTimezone(now, timeZone);
  }
  if (period === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    return d;
  }
  if (period === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    return d;
  }
  if (period === 'month') {
    return getStartOfMonthInTimezone(now, timeZone);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getStoreSalesAndVisitsReport(
  prisma: PrismaClient,
  storeId: string,
  opts: { period?: ReportPeriod; days?: number } = {}
) {
  const period: ReportPeriod = opts.period || 'today';
  const storeMeta = await prisma.store.findUnique({
    where: { id: storeId },
    select: { businessHoursTimezone: true },
  });
  const storeTimezone = storeMeta?.businessHoursTimezone || 'America/Lima';
  const since = resolvePeriodStart(period, opts.days, storeTimezone);

  const [store, allOrders, visitsCount] = await fetchStoreSalesAndVisitsSnapshot(
    prisma,
    storeId,
    since
  );

  if (!store) return null;

  const cancelledStages = new Set(['cancelado', 'rechazado']);
  const cancelledStatuses = new Set(['Cancelado', 'Rechazado']);

  const validOrders = allOrders.filter(
    (o) => !cancelledStages.has(String(o.workflowStage)) && !cancelledStatuses.has(String(o.status))
  );
  const cancelledOrRejectedCount = allOrders.length - validOrders.length;

  let totalSales = 0;
  const bySalesChannel: Record<string, { count: number; total: number }> = {};
  const byOrderOrigin: Record<string, { count: number; total: number }> = {};
  const byPaymentMethod: Record<string, { count: number; total: number }> = {};
  const byWorkflowStage: Record<string, number> = {};

  for (const o of allOrders) {
    const st = String(o.workflowStage || o.status || 'en_validacion');
    byWorkflowStage[st] = (byWorkflowStage[st] || 0) + 1;
  }

  for (const o of validOrders) {
    const amt = Number(o.amount || 0);
    totalSales += amt;

    const ch = o.salesChannel || 'Página web';
    if (!bySalesChannel[ch]) bySalesChannel[ch] = { count: 0, total: 0 };
    bySalesChannel[ch].count += 1;
    bySalesChannel[ch].total = Number((bySalesChannel[ch].total + amt).toFixed(2));

    const orig = o.orderOrigin || 'Catálogo web';
    if (!byOrderOrigin[orig]) byOrderOrigin[orig] = { count: 0, total: 0 };
    byOrderOrigin[orig].count += 1;
    byOrderOrigin[orig].total = Number((byOrderOrigin[orig].total + amt).toFixed(2));

    const pm = o.paymentMethod || 'Sin especificar';
    if (!byPaymentMethod[pm]) byPaymentMethod[pm] = { count: 0, total: 0 };
    byPaymentMethod[pm].count += 1;
    byPaymentMethod[pm].total = Number((byPaymentMethod[pm].total + amt).toFixed(2));
  }

  const ordersCount = validOrders.length;
  const roundedTotal = Number(totalSales.toFixed(2));
  const averageTicket = ordersCount > 0 ? Number((roundedTotal / ordersCount).toFixed(2)) : 0;
  const conversionRatePct =
    visitsCount > 0 ? Number(((ordersCount / visitsCount) * 100).toFixed(2)) : null;

  return {
    period,
    sinceIso: since ? since.toISOString() : null,
    currency: store.currency || 'PEN',
    ordersCount,
    cancelledOrRejectedCount,
    totalSales: roundedTotal,
    averageTicket,
    visitsCount,
    conversionRatePct,
    bySalesChannel,
    byOrderOrigin,
    byPaymentMethod,
    byWorkflowStage,
    latestOrders: validOrders.slice(0, 8).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber || o.id,
      amount: Number(o.amount || 0),
      workflowStage: o.workflowStage,
      salesChannel: o.salesChannel,
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt),
    })),
  };
}

export async function getTopSellingProductsReport(
  prisma: PrismaClient,
  storeId: string,
  opts: { days?: number; limit?: number } = {}
) {
  const safeDays = Math.min(365, Math.max(1, Math.floor(Number(opts.days) || 30)));
  const safeLimit = Math.min(50, Math.max(1, Math.floor(Number(opts.limit) || 10)));
  const since = new Date();
  since.setDate(since.getDate() - safeDays);

  const items = await fetchOrderItemsForTopProducts(prisma, storeId, since);

  const agg = new Map<
    string,
    { productId: string | null; name: string; quantitySold: number; revenue: number }
  >();

  for (const item of items) {
    const key = item.productId || `name:${item.name.toLowerCase().trim()}`;
    const existing = agg.get(key) || {
      productId: item.productId || null,
      name: item.name,
      quantitySold: 0,
      revenue: 0,
    };
    const qty = Number(item.quantity || 1);
    const rev = Number(item.price || 0) * qty;
    existing.quantitySold += qty;
    existing.revenue = Number((existing.revenue + rev).toFixed(2));
    agg.set(key, existing);
  }

  const ranked = Array.from(agg.values())
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
    .slice(0, safeLimit);

  return {
    periodDays: safeDays,
    sinceIso: since.toISOString(),
    topProducts: ranked,
  };
}
