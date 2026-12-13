import { PrismaClient } from '@prisma/client';

export async function findActivePlanConfigs(prisma: PrismaClient) {
  return prisma.planConfig.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
}

export async function queryStoreBalanceAndTransactionsRow(
  prisma: PrismaClient,
  cleanSlug: string
) {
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
             'planConfigId', bt."planConfigId",
             'planName', CASE WHEN btp."planKey" IS NOT NULL THEN 'PLAN_' || UPPER(btp."planKey") ELSE NULL END,
             'approvedAt', CASE WHEN bt."approvedAt" IS NOT NULL THEN to_char(bt."approvedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
             'createdAt', to_char(bt."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
           ) ORDER BY bt."createdAt" DESC
         )
         FROM (
           SELECT * FROM balance_transactions WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 50
         ) bt
         LEFT JOIN plans btp ON btp.id = bt."planConfigId"
       ), '[]'::json) AS transactions
     FROM stores s
     WHERE s.username = $1 OR s.id = $1 OR LOWER(s."businessName") = LOWER($1)
     ORDER BY CASE WHEN s.username = $1 THEN 0 WHEN s.id = $1 THEN 1 ELSE 2 END ASC
     LIMIT 1`,
    cleanSlug
  );
  return rows?.[0] || null;
}

export async function findDuplicateBalanceTransactionByOpCode(
  prisma: PrismaClient,
  storeId: string,
  operationCode: string
) {
  return prisma.balanceTransaction.findFirst({
    where: {
      storeId,
      operationCode: { equals: operationCode, mode: 'insensitive' },
      status: { in: ['pendiente_verificacion', 'completado'] },
    },
    select: { id: true, status: true },
  });
}

export async function createBalanceTransactionRecord(
  prisma: PrismaClient,
  data: {
    id: string;
    storeId: string;
    type: any;
    title: string;
    amount: number;
    bonusAmount: number | null;
    status: any;
    receiptUrl: string | null;
    receiptName: string | null;
    operationCode: string | null;
    planConfigId?: string | null;
    approvedAt: Date | null;
  }
) {
  return prisma.balanceTransaction.create({ data });
}

export async function findActivePlanConfigByKey(prisma: PrismaClient, planKey: string) {
  return prisma.planConfig.findFirst({
    where: { planKey: { equals: planKey, mode: 'insensitive' }, isActive: true },
  });
}

export async function syncStoreProductLimitsInTx(
  tx: Pick<PrismaClient, 'subscription' | 'planConfig' | 'product'>,
  storeId: string
) {
  const [sub, freePlan, allProducts] = await Promise.all([
    tx.subscription.findUnique({
      where: { storeId },
      include: { planConfig: true },
    }),
    tx.planConfig.findFirst({
      where: { planKey: { equals: 'gratuito', mode: 'insensitive' } },
      select: { id: true, productLimit: true },
    }),
    tx.product.findMany({
      where: { storeId },
      orderBy: [{ isArchived: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, isArchived: true },
    }),
  ]);

  const limit = sub?.planConfig
    ? sub.planConfig.productLimit
    : freePlan?.productLimit ?? 25;

  if (limit === null || limit === undefined) {
    const toUnarchive = allProducts.filter((p) => p.isArchived).map((p) => p.id);
    if (toUnarchive.length > 0) {
      await tx.product.updateMany({
        where: { storeId, id: { in: toUnarchive } },
        data: { isArchived: false },
      });
    }
    return {
      productLimit: null,
      activeCount: allProducts.length,
      archivedCount: 0,
    };
  }

  const safeLimit = Math.max(0, Math.trunc(Number(limit)));
  const shouldBeActive = allProducts.slice(0, safeLimit);
  const shouldBeArchived = allProducts.slice(safeLimit);

  const toUnarchiveIds = shouldBeActive.filter((p) => p.isArchived).map((p) => p.id);
  const toArchiveIds = shouldBeArchived.filter((p) => !p.isArchived).map((p) => p.id);

  await Promise.all([
    toUnarchiveIds.length > 0
      ? tx.product.updateMany({
          where: { storeId, id: { in: toUnarchiveIds } },
          data: { isArchived: false },
        })
      : Promise.resolve(),
    toArchiveIds.length > 0
      ? tx.product.updateMany({
          where: { storeId, id: { in: toArchiveIds } },
          data: { isArchived: true },
        })
      : Promise.resolve(),
  ]);

  return {
    productLimit: safeLimit,
    activeCount: shouldBeActive.length,
    archivedCount: shouldBeArchived.length,
  };
}

export async function executePayPlanWithBalanceRpc(
  prisma: PrismaClient,
  params: {
    storeId: string;
    planConfigId: string;
    amount: number;
    txId: string;
    txTitle: string;
    planName: string;
    billingCycle: string;
    resolvedExpiry: string | null;
  }
): Promise<{
  success: boolean;
  error?: string;
  newBalance?: number;
  txId?: string;
  expiryDate?: string | null;
}> {
  const safeAmount = Math.max(0, Number(params.amount) || 0);
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRawUnsafe<Array<{ id: string; balance: string }>>(
      `SELECT id, balance::text AS balance FROM "stores" WHERE id = $1 FOR UPDATE`,
      params.storeId
    );
    const storeRow = lockedRows?.[0];
    if (!storeRow) {
      return { success: false, error: 'Tienda no encontrada.' };
    }

    const currentBalance = Number(storeRow.balance) || 0;
    if (currentBalance + 1e-6 < safeAmount) {
      return { success: false, error: 'Saldo insuficiente para completar el pago.' };
    }

    let nextBalance = currentBalance;
    if (safeAmount > 0) {
      const updatedRows = await tx.$queryRawUnsafe<Array<{ balance: string }>>(
        `UPDATE "stores"
         SET "balance" = ("balance" - $2::numeric(10,2)),
             "updatedAt" = NOW()
         WHERE id = $1 AND "balance" >= $2::numeric(10,2)
         RETURNING "balance"::text AS balance`,
        params.storeId,
        safeAmount
      );
      if (!updatedRows?.[0]) {
        return { success: false, error: 'Saldo insuficiente para completar el pago.' };
      }
      nextBalance = Number(updatedRows[0].balance) || 0;
    }

    const now = new Date();
    const expiryDateObj =
      params.resolvedExpiry && !Number.isNaN(Date.parse(params.resolvedExpiry))
        ? new Date(params.resolvedExpiry)
        : null;

    await tx.balanceTransaction.create({
      data: {
        id: params.txId,
        storeId: params.storeId,
        type: 'pago_plan',
        title: params.txTitle,
        amount: -Math.abs(safeAmount),
        bonusAmount: null,
        status: 'completado',
        planConfigId: params.planConfigId,
        approvedAt: now,
      },
    });

    const sub = await tx.subscription.upsert({
      where: { storeId: params.storeId },
      update: {
        planConfigId: params.planConfigId,
        billingCycle: params.billingCycle as any,
        planExpiryDate: expiryDateObj,
        planIsActive: true,
        isCancelled: false,
        paymentProvider: safeAmount > 0 ? 'balance' : 'free',
        mpPreapprovalId: null,
        mpStatus: null,
        mpPayerEmail: null,
        mpNextPaymentDate: null,
        autoRenew: false,
        lastPaymentAt: now,
        cancelledAt: null,
      },
      create: {
        storeId: params.storeId,
        planConfigId: params.planConfigId,
        billingCycle: params.billingCycle as any,
        planExpiryDate: expiryDateObj,
        planIsActive: true,
        isCancelled: false,
        paymentProvider: safeAmount > 0 ? 'balance' : 'free',
        autoRenew: false,
        lastPaymentAt: now,
      },
    });

    if (safeAmount > 0) {
      await tx.subscriptionPayment.create({
        data: {
          storeId: params.storeId,
          subscriptionId: sub.id,
          planConfigId: params.planConfigId,
          billingCycle: params.billingCycle as any,
          provider: 'balance',
          externalReference: `LIDINI_BAL_${params.storeId}_${params.txId}`,
          amount: Number(safeAmount.toFixed(2)),
          currency: 'PEN',
          status: 'approved',
          statusDetail: 'balance_debit',
          paidAt: now,
        },
      });
    }

    await syncStoreProductLimitsInTx(tx, params.storeId);

    return {
      success: true,
      newBalance: Number(nextBalance.toFixed(2)),
      txId: params.txId,
      expiryDate: expiryDateObj ? expiryDateObj.toISOString() : null,
    };
  });
}

export async function executeCancelAndDowngradeRpc(
  prisma: PrismaClient,
  storeId: string
) {
  return prisma.$transaction(async (tx) => {
    const freePlan = await tx.planConfig.findFirst({
      where: { planKey: { equals: 'gratuito', mode: 'insensitive' } },
      select: { id: true, name: true, productLimit: true },
    });
    const freePlanId = freePlan?.id || 'plan_gratuito';
    const now = new Date();

    const subscription = await tx.subscription.upsert({
      where: { storeId },
      update: {
        planConfigId: freePlanId,
        billingCycle: 'mensual',
        planExpiryDate: null,
        planIsActive: true,
        isCancelled: true,
        paymentProvider: 'free',
        mpStatus: 'cancelled',
        mpNextPaymentDate: null,
        autoRenew: false,
        cancelledAt: now,
      },
      create: {
        storeId,
        planConfigId: freePlanId,
        billingCycle: 'mensual',
        planExpiryDate: null,
        planIsActive: true,
        isCancelled: true,
        paymentProvider: 'free',
        autoRenew: false,
        cancelledAt: now,
      },
    });

    await tx.subscriptionPayment.updateMany({
      where: { storeId, status: 'pending' },
      data: { status: 'cancelled', statusDetail: 'store_cancelled' },
    });

    await syncStoreProductLimitsInTx(tx, storeId);

    return {
      ...subscription,
      productLimit: freePlan?.productLimit ?? 25,
      planName: 'PLAN_GRATUITO',
      planConfigName: freePlan?.name || 'Plan Gratuito',
    };
  });
}

export async function executeSyncStoreProductLimitsRpc(prisma: PrismaClient, storeId: string) {
  return prisma.$transaction((tx) => syncStoreProductLimitsInTx(tx, storeId));
}

export async function fetchStorePlanAndBalanceSnapshot(prisma: PrismaClient, storeId: string) {
  return Promise.all([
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
      include: { planConfig: { select: { planKey: true, name: true } } },
    }),
  ]);
}
