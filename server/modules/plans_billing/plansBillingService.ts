import { PrismaClient } from '@prisma/client';
import { invalidateStoreFeatureFlagsCache } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { enforceCustomDomainPlanEntitlementForStore } from '../domains';
import { invalidateStoreLookupCache } from '../store_settings';
import {
  createBalanceTransactionRecord,
  executeCancelAndDowngradeRpc,
  executePayPlanWithBalanceRpc,
  executeSyncStoreProductLimitsRpc,
  fetchStorePlanAndBalanceSnapshot,
  findActivePlanConfigByKey,
  findActivePlanConfigs,
  findDuplicateBalanceTransactionByOpCode,
  queryStoreBalanceAndTransactionsRow,
} from './plansBillingRepo';
import { cancelActivePlatformMpPreapproval } from './platformMercadoPagoService';

const PUBLIC_CACHE_TTL_MS = 20_000;
let plansCache: { data: any[]; expiresAt: number } | null = null;
let plansInFlight: Promise<any[]> | null = null;

export function invalidatePlansCache(): void {
  plansCache = null;
}

export async function listActivePlans(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && plansCache && plansCache.expiresAt > Date.now()) {
    return plansCache.data;
  }
  if (!forceFresh && plansInFlight) {
    return plansInFlight;
  }

  const task = findActivePlanConfigs(prisma)
    .then((plans) => {
      const formatted = plans.map((p) => {
        const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
        const anualTotal = Number(p.anualTotalPricePEN) || 0;
        return {
          ...p,
          storeLimit: p.storeLimit ?? null,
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
    })
    .finally(() => {
      plansInFlight = null;
    });

  plansInFlight = task;
  return task;
}

export async function getStoreBalanceAndTransactions(prisma: PrismaClient, cleanSlug: string) {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  const row = await queryStoreBalanceAndTransactionsRow(prisma, cleanSlug);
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
    const duplicateTx = await findDuplicateBalanceTransactionByOpCode(prisma, storeId, cleanOpCode);
    if (duplicateTx) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Ya existe una recarga registrada con este código de operación.',
      };
    }
  }

  let resolvedPlanConfigId: string | null =
    typeof transaction.planConfigId === 'string' && transaction.planConfigId.trim()
      ? transaction.planConfigId.trim()
      : null;
  if (!resolvedPlanConfigId && typeof transaction.planName === 'string' && transaction.planName.trim()) {
    const key = transaction.planName.trim().toLowerCase().replace(/^plan_/, '');
    const cfg = await findActivePlanConfigByKey(prisma, key);
    if (cfg) resolvedPlanConfigId = cfg.id;
  }

  const created = await createBalanceTransactionRecord(prisma, {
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
    planConfigId: resolvedPlanConfigId,
    approvedAt:
      isAdmin && transaction.approvedAt && !Number.isNaN(Date.parse(String(transaction.approvedAt)))
        ? new Date(transaction.approvedAt)
        : null,
  });

  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['balance']);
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
  let resolvedPlanConfigId = `plan_${planKey}`;
  if (process.env.DATABASE_URL) {
    const dbPlan = await findActivePlanConfigByKey(prisma, planKey);
    if (!dbPlan) {
      return {
        ok: false,
        statusCode: 400,
        error: 'El plan seleccionado no existe o no está activo.',
      };
    }
    resolvedPlanConfigId = dbPlan.id;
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

  await cancelActivePlatformMpPreapproval(prisma, storeId).catch(() => {});

  const rpcRes = await executePayPlanWithBalanceRpc(prisma, {
    storeId,
    planConfigId: resolvedPlanConfigId,
    amount: authoritativeAmount,
    txId: resolvedTxId,
    txTitle: `Pago ${planName} (Saldo)`,
    planName,
    billingCycle: normalizedCycle,
    resolvedExpiry,
  });

  if (!rpcRes?.success) {
    return {
      ok: false,
      statusCode: 400,
      error: rpcRes?.error || 'Saldo insuficiente o error al procesar pago.',
    };
  }

  await enforceCustomDomainPlanEntitlementForStore(prisma, storeId).catch((err) => {
    console.warn('[PlansBilling] Error enforcing custom domain entitlement after payment:', err?.message || err);
  });

  invalidateStoreFeatureFlagsCache(storeId);
  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['balance', 'core', 'settings']);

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
  _verifiedCallerId: string
) {
  await cancelActivePlatformMpPreapproval(prisma, storeId).catch(() => {});
  const result = await executeCancelAndDowngradeRpc(prisma, storeId);
  await enforceCustomDomainPlanEntitlementForStore(prisma, storeId).catch((err) => {
    console.warn('[PlansBilling] Error enforcing custom domain entitlement after cancel:', err?.message || err);
  });
  invalidateStoreFeatureFlagsCache(storeId);
  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['balance', 'core', 'settings']);
  return result;
}

export async function syncStoreProductLimits(prisma: PrismaClient, storeId: string) {
  if (!process.env.DATABASE_URL) return null;
  const res = await executeSyncStoreProductLimitsRpc(prisma, storeId);
  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['catalog', 'core']);
  return res;
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getStorePlanAndBalanceForAgent(prisma: PrismaClient, storeId: string) {
  const [[store, subscription, activeProductsCount, archivedProductsCount, recentTxs], availablePlans] =
    await Promise.all([
      fetchStorePlanAndBalanceSnapshot(prisma, storeId),
      listActivePlans(prisma),
    ]);

  if (!store) return null;

  return {
    storeId: store.id,
    balancePEN: Number(store.balance || 0),
    subscription: subscription
      ? {
          planKey: subscription.planConfig?.planKey || 'gratuito',
          planName:
            subscription.planConfig?.name ||
            `PLAN ${String(subscription.planConfig?.planKey || 'gratuito').toUpperCase()}`,
          billingCycle: subscription.billingCycle,
          planIsActive: subscription.planIsActive,
          isCancelled: subscription.isCancelled,
          planExpiryDate: subscription.planExpiryDate
            ? new Date(subscription.planExpiryDate).toISOString()
            : null,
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
    recentTransactions: recentTxs.map((tx: any) => ({
      id: tx.id,
      type: tx.type,
      title: tx.title,
      amount: Number(tx.amount || 0),
      bonusAmount: tx.bonusAmount != null ? Number(tx.bonusAmount) : null,
      status: tx.status,
      planConfigId: tx.planConfigId || null,
      planName: tx.planConfig?.planKey ? `PLAN_${tx.planConfig.planKey.toUpperCase()}` : null,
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
