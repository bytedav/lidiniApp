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

export async function executePayPlanWithBalanceRpc(
  prisma: PrismaClient,
  params: {
    verifiedCallerId: string;
    storeSlugOrUsername: string;
    amount: number;
    txId: string;
    txTitle: string;
    planName: string;
    billingCycle: string;
    resolvedExpiry: string | null;
  }
) {
  const rows = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('request.jwt.claim.sub', $1, true)`,
      params.verifiedCallerId
    );
    return tx.$queryRawUnsafe<Array<{ result: any }>>(
      `SELECT public.pay_plan_with_balance($1::text, $2::numeric, $3::text, $4::text, $5::text, $6::text, $7::timestamptz) AS result`,
      params.storeSlugOrUsername,
      params.amount,
      params.txId,
      params.txTitle,
      params.planName,
      params.billingCycle,
      params.resolvedExpiry
    );
  });
  return rows?.[0]?.result ?? null;
}

export async function executeCancelAndDowngradeRpc(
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
  return rows?.[0]?.result || null;
}

export async function executeSyncStoreProductLimitsRpc(prisma: PrismaClient, storeId: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ result: any }>>(
    `SELECT public.sync_store_product_limits($1::text) AS result`,
    storeId
  );
  return rows?.[0]?.result ?? null;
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
