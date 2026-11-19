import { PrismaClient } from '@prisma/client';
import { invalidateStoreFeatureFlagsCache } from '../../core';

const PUBLIC_CACHE_TTL_MS = 20_000;
let plansCache: { data: any[]; expiresAt: number } | null = null;

export function invalidatePlansCache(): void {
  plansCache = null;
}

export async function listActivePlans(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && plansCache && plansCache.expiresAt > Date.now()) {
    return plansCache.data;
  }

  const plans = await prisma.planConfig.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  const formatted = plans.map((p) => {
    const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
    const anualTotal = Number(p.anualTotalPricePEN) || 0;
    return {
      ...p,
      monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
      trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
      trimestralTotalPricePEN: trimTotal,
      trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
      anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
      anualTotalPricePEN: anualTotal,
      anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
    };
  });
  plansCache = { data: formatted, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
  return formatted;
}

export async function getStoreBalanceAndTransactions(prisma: PrismaClient, cleanSlug: string) {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  const rows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT
       s.id AS "storeId",
       s."userId" AS "userId",
       s.balance::numeric AS "balance",
       COALESCE((
         SELECT json_agg(
           json_build_object(
             'id', bt.id,
             'storeId', bt."storeId",
             'type', bt.type,
             'title', bt.title,
             'amount', bt.amount,
             'bonusAmount', bt."bonusAmount",
             'status', bt.status,
             'receiptUrl', bt."receiptUrl",
             'receiptName', bt."receiptName",
             'operationCode', bt."operationCode",
             'planName', bt."planName",
             'approvedAt', bt."approvedAt",
             'createdAt', to_char(bt."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
           ) ORDER BY bt."createdAt" DESC
         )
         FROM (
           SELECT * FROM balance_transactions WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 50
         ) bt
       ), '[]'::json) AS transactions
     FROM stores s
     WHERE s.username = $1 OR s.id = $1 OR LOWER(s."businessName") = LOWER($1)
     ORDER BY CASE WHEN s.username = $1 THEN 0 WHEN s.id = $1 THEN 1 ELSE 2 END ASC
     LIMIT 1`,
    cleanSlug
  );

  const row = rows?.[0];
  if (!row) return null;

  return {
    storeId: row.storeId as string,
    userId: row.userId as string,
    balance: Number(row.balance) || 0,
    transactions: (row.transactions || []) as any[],
  };
}

export async function createBalanceTransaction(
  prisma: PrismaClient,
  params: {
    storeId: string;
    isAdmin: boolean;
    transaction: Record<string, any>;
    isValidPrivateMediaUrl: (url: string) => boolean;
  }
): Promise<
  | { ok: true; transaction: any }
  | { ok: false; statusCode: number; error: string }
> {
  const { storeId, isAdmin, transaction, isValidPrivateMediaUrl } = params;

  const allowedMerchantTypes = ['recarga_yape', 'recarga_transferencia', 'pago_plan'];
  if (!isAdmin && !allowedMerchantTypes.includes(String(transaction.type))) {
    return { ok: false, statusCode: 403, error: 'Tipo de transacción no permitido' };
  }

  const rawReceiptUrl =
    typeof transaction.receiptUrl === 'string' && transaction.receiptUrl.trim()
      ? transaction.receiptUrl.trim()
      : null;
  if (rawReceiptUrl && !isValidPrivateMediaUrl(rawReceiptUrl)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'URL de comprobante inválida: debe guardarse como recurso privado cifrado.',
    };
  }

  const cleanOpCode =
    typeof transaction.operationCode === 'string' && transaction.operationCode.trim()
      ? transaction.operationCode.trim()
      : null;

  if (
    cleanOpCode &&
    (transaction.type === 'recarga_yape' || transaction.type === 'recarga_transferencia') &&
    process.env.DATABASE_URL
  ) {
    const duplicateTx = await prisma.balanceTransaction.findFirst({
      where: {
        storeId,
        operationCode: { equals: cleanOpCode, mode: 'insensitive' },
        status: { in: ['pendiente_verificacion', 'completado'] },
      },
      select: { id: true, status: true },
    });
    if (duplicateTx) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Ya existe una recarga registrada con este código de operación.',
      };
    }
  }

  const created = await prisma.balanceTransaction.create({
    data: {
      id: String(transaction.id),
      storeId,
      type: transaction.type,
      title: String(transaction.title || 'Movimiento'),
      amount: Number(transaction.amount) || 0,
      bonusAmount: transaction.bonusAmount != null ? Number(transaction.bonusAmount) : null,
      status: isAdmin && transaction.status ? transaction.status : 'pendiente_verificacion',
      receiptUrl: rawReceiptUrl,
      receiptName: transaction.receiptName || null,
      operationCode: cleanOpCode,
      planName: transaction.planName || null,
      approvedAt: isAdmin && transaction.approvedAt ? transaction.approvedAt : null,
    },
  });

  return { ok: true, transaction: created };
}

export async function payPlanWithBalance(
  prisma: PrismaClient,
  params: {
    storeId: string;
    storeUsername: string;
    cleanSlug: string;
    verifiedCallerId: string;
    amountPEN?: number;
    planName: string;
    billingCycle: string;
    txId?: string;
  }
): Promise<
  | { ok: true; newBalance: number; txId: string; expiryDate: string | null }
  | { ok: false; statusCode: number; error: string }
> {
  const {
    storeId,
    storeUsername,
    cleanSlug,
    verifiedCallerId,
    amountPEN,
    planName,
    billingCycle,
    txId,
  } = params;

  const normalizedPlan = String(planName).toLowerCase();
  const planKey = normalizedPlan.includes('premium')
    ? 'premium'
    : normalizedPlan.includes('comercial')
      ? 'comercial'
      : normalizedPlan.includes('inicial')
        ? 'inicial'
        : 'gratuito';
  const normalizedCycle =
    billingCycle === 'anual' ? 'anual' : billingCycle === 'trimestral' ? 'trimestral' : 'mensual';

  let authoritativeAmount = Number(amountPEN) || 0;
  if (process.env.DATABASE_URL) {
    const dbPlan = await prisma.planConfig.findFirst({
      where: { planKey: { equals: planKey, mode: 'insensitive' }, isActive: true },
    });
    if (!dbPlan) {
      return {
        ok: false,
        statusCode: 400,
        error: 'El plan seleccionado no existe o no está activo.',
      };
    }
    authoritativeAmount =
      planKey === 'gratuito'
        ? 0
        : normalizedCycle === 'anual'
          ? Number(dbPlan.anualTotalPricePEN || 0)
          : normalizedCycle === 'trimestral'
            ? Number(dbPlan.trimestralTotalPricePEN || 0)
            : Number(dbPlan.monthlyRatePEN || 0);
  }

  const targetDate = new Date();
  const monthsToAdd = normalizedCycle === 'anual' ? 12 : normalizedCycle === 'trimestral' ? 3 : 1;
  targetDate.setMonth(targetDate.getMonth() + monthsToAdd);
  const resolvedExpiry = planKey === 'gratuito' ? null : targetDate.toISOString();
  const resolvedTxId =
    typeof txId === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(txId.trim())
      ? txId.trim()
      : `TX-${Date.now()}`;

  const rows = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('request.jwt.claim.sub', $1, true)`,
      verifiedCallerId
    );
    return tx.$queryRawUnsafe<Array<{ result: any }>>(
      `SELECT public.pay_plan_with_balance($1::text, $2::numeric, $3::text, $4::text, $5::text, $6::text, $7::timestamptz) AS result`,
      storeUsername || cleanSlug,
      authoritativeAmount,
      resolvedTxId,
      `Pago ${planName} (Saldo)`,
      planName,
      normalizedCycle,
      resolvedExpiry
    );
  });

  const rpcRes = rows?.[0]?.result;
  if (!rpcRes?.success) {
    return {
      ok: false,
      statusCode: 400,
      error: rpcRes?.error || 'Saldo insuficiente o error al procesar pago.',
    };
  }

  invalidateStoreFeatureFlagsCache(storeId);

  return {
    ok: true,
    newBalance: Number(rpcRes.newBalance),
    txId: rpcRes.txId || resolvedTxId,
    expiryDate: rpcRes.expiryDate || resolvedExpiry,
  };
}

export async function cancelSubscriptionToFreePlan(
  prisma: PrismaClient,
  storeId: string,
  verifiedCallerId: string
) {
  const rows = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('request.jwt.claim.sub', $1, true)`,
      verifiedCallerId
    );
    return tx.$queryRawUnsafe<Array<{ result: any }>>(
      `SELECT public.cancel_and_downgrade_to_free_plan($1::text) AS result`,
      storeId
    );
  });
  invalidateStoreFeatureFlagsCache(storeId);
  return rows?.[0]?.result || null;
}

export async function syncStoreProductLimits(prisma: PrismaClient, storeId: string) {
  if (!process.env.DATABASE_URL) return null;
  const rows = await prisma.$queryRawUnsafe<Array<{ result: any }>>(
    `SELECT public.sync_store_product_limits($1::text) AS result`,
    storeId
  );
  return rows?.[0]?.result ?? null;
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getStorePlanAndBalanceForAgent(prisma: PrismaClient, storeId: string) {
  const [store, subscription, activeProductsCount, archivedProductsCount, recentTxs, availablePlans] =
    await Promise.all([
      prisma.store.findUnique({
        where: { id: storeId },
        select: { id: true, username: true, balance: true, currency: true },
      }),
      prisma.subscription.findUnique({
        where: { storeId },
        include: { planConfig: true },
      }),
      prisma.product.count({
        where: { storeId, isArchived: false },
      }),
      prisma.product.count({
        where: { storeId, isArchived: true },
      }),
      prisma.balanceTransaction.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      listActivePlans(prisma),
    ]);

  if (!store) return null;

  return {
    storeId: store.id,
    balancePEN: Number(store.balance || 0),
    subscription: subscription
      ? {
          planKey: subscription.planConfig?.planKey || 'gratuito',
          planName: subscription.planName,
          billingCycle: subscription.billingCycle,
          planIsActive: subscription.planIsActive,
          isCancelled: subscription.isCancelled,
          planExpiryDate: subscription.planExpiryDate || null,
          productLimit: subscription.planConfig?.productLimit ?? null,
          features: subscription.planConfig?.features || [],
        }
      : {
          planKey: 'gratuito',
          planName: 'PLAN GRATUITO',
          billingCycle: 'mensual',
          planIsActive: true,
          isCancelled: false,
          planExpiryDate: null,
          productLimit: 25,
          features: [],
        },
    catalogUsage: {
      activeProducts: activeProductsCount,
      archivedProducts: archivedProductsCount,
    },
    recentTransactions: recentTxs.map((tx) => ({
      id: tx.id,
      type: tx.type,
      title: tx.title,
      amount: Number(tx.amount || 0),
      bonusAmount: tx.bonusAmount != null ? Number(tx.bonusAmount) : null,
      status: tx.status,
      planName: tx.planName || null,
      createdAt: tx.createdAt instanceof Date ? tx.createdAt.toISOString() : String(tx.createdAt),
    })),
    availablePlans: availablePlans.map((p: any) => ({
      planKey: p.planKey,
      name: p.name,
      productLimit: p.productLimit,
      monthlyRatePEN: p.monthlyRatePEN,
      trimestralTotalPricePEN: p.trimestralTotalPricePEN,
      anualTotalPricePEN: p.anualTotalPricePEN,
    })),
  };
}
