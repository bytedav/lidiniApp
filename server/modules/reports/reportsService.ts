import { PrismaClient } from '@prisma/client';

export type ReportPeriod = 'today' | '7d' | '30d' | 'month' | 'all';

export async function recordPublicStoreVisit(
  prisma: PrismaClient,
  storeId: string,
  sessionKey: string
): Promise<{ recorded: boolean; id: string | null }> {
  if (!process.env.DATABASE_URL) {
    return { recorded: false, id: null };
  }
  const inserted = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
     VALUES ($1, $2, NOW())
     ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
     RETURNING id`,
    storeId,
    sessionKey
  );
  const visitId = inserted?.[0]?.id || null;
  return { recorded: Boolean(visitId), id: visitId };
}

export async function listStoreVisits(prisma: PrismaClient, storeId: string) {
  const visits = await prisma.storeVisit.findMany({
    where: { storeId },
    orderBy: { visitedAt: 'desc' },
    take: 10000,
    select: { id: true, visitedAt: true },
  });

  return visits.map((v) => ({
    id: v.id,
    visitedAt: v.visitedAt instanceof Date ? v.visitedAt.toISOString() : String(v.visitedAt),
  }));
}

function resolvePeriodStart(period: ReportPeriod, days?: number): Date | null {
  if (typeof days === 'number' && Number.isFinite(days) && days > 0) {
    const safeDays = Math.min(365, Math.max(1, Math.floor(days)));
    const d = new Date();
    if (safeDays === 1) {
      d.setHours(0, 0, 0, 0);
    } else {
      d.setDate(d.getDate() - safeDays);
    }
    return d;
  }

  const now = new Date();
  if (period === 'today') {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d;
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
    return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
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
  const since = resolvePeriodStart(period, opts.days);

  const [store, allOrders, visitsCount] = await Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, username: true, businessName: true, currency: true },
    }),
    prisma.order.findMany({
      where: {
        storeId,
        isTestOrder: false,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      select: {
        id: true,
        orderNumber: true,
        amount: true,
        currency: true,
        status: true,
        workflowStage: true,
        salesChannel: true,
        orderOrigin: true,
        paymentMethod: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.storeVisit.count({
      where: {
        storeId,
        ...(since ? { visitedAt: { gte: since } } : {}),
      },
    }),
  ]);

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

  const items = await prisma.orderItem.findMany({
    where: {
      order: {
        storeId,
        isTestOrder: false,
        createdAt: { gte: since },
        status: { notIn: ['Cancelado', 'Rechazado'] },
        workflowStage: { notIn: ['cancelado', 'rechazado'] },
      },
    },
    select: {
      productId: true,
      name: true,
      quantity: true,
      price: true,
    },
  });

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
