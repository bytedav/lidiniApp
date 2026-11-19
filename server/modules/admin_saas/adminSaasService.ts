import type { AdminAuditAction, AdminAuditTargetEntity, PrismaClient } from '@prisma/client';
import { invalidateStoreFeatureFlagsCache } from '../../core';
import { deletedProductIds } from '../catalog';
import { invalidatePlansCache } from '../plans_billing';
import {
  deleteEvolutionInstance,
  getEvolutionConfig,
  listAllEvolutionGoInstances,
  normalizeEvolutionInstanceName,
} from '../../chatbot/evolutionClient';
import {
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
} from '../../maintenanceAudit';

export {
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
};

export interface AdminAuditContext {
  adminUserId?: string;
  adminEmail?: string;
  ip?: string;
  userAgent?: string;
}

const PUBLIC_CACHE_TTL_MS = 20_000;
const NEWS_GLOBAL_CACHE_TTL_MS = 15_000;

let saasConfigCache: { data: any; expiresAt: number } | null = null;
let newsGlobalCache: { data: any[]; expiresAt: number } | null = null;

export function invalidateNewsGlobalCache() {
  newsGlobalCache = null;
}

export function invalidateSaasConfigCache() {
  saasConfigCache = null;
}

export const DEFAULT_SAAS_CONFIG = {
  id: 'default',
  welcomeBonusPEN: 15,
  yapeHolderName: 'Lidini Pagos S.A.C.',
  yapePhone: '+51 987 654 321',
  yapeEnabled: true,
  bankName: 'BCP',
  bankAccountTitle: 'Lidini Soles Oficial (BCP)',
  bankAccountNumber: '193-94827102-0-44',
  bankCci: '0021930094827102044',
  bankCurrencyLabel: 'Soles',
  transferEnabled: true,
  rechargeTiers: [
    { amount: 20, bonus: 0, label: 'Básico', isPopular: false },
    { amount: 50, bonus: 3, label: 'Popular', isPopular: true },
    { amount: 100, bonus: 10, label: 'Mejor Bono (+10%)', isPopular: false },
  ],
  customTier50Bonus: 3,
  customTier100Pct: 10,
  supportWhatsapp: '',
};

export function serializeSaasConfig(row: any) {
  if (!row) return DEFAULT_SAAS_CONFIG;
  const tiers = Array.isArray(row.rechargeTiers)
    ? row.rechargeTiers.map((t: any) => ({
        amount: Number(t?.amount) || 0,
        bonus: Number(t?.bonus) || 0,
        label: String(t?.label || ''),
        isPopular: Boolean(t?.isPopular),
      }))
    : DEFAULT_SAAS_CONFIG.rechargeTiers;
  return {
    id: row.id || 'default',
    welcomeBonusPEN: Number(row.welcomeBonusPEN ?? 15),
    yapeHolderName: row.yapeHolderName ?? DEFAULT_SAAS_CONFIG.yapeHolderName,
    yapePhone: row.yapePhone ?? DEFAULT_SAAS_CONFIG.yapePhone,
    yapeEnabled: row.yapeEnabled ?? true,
    bankName: row.bankName ?? DEFAULT_SAAS_CONFIG.bankName,
    bankAccountTitle: row.bankAccountTitle ?? DEFAULT_SAAS_CONFIG.bankAccountTitle,
    bankAccountNumber: row.bankAccountNumber ?? DEFAULT_SAAS_CONFIG.bankAccountNumber,
    bankCci: row.bankCci ?? DEFAULT_SAAS_CONFIG.bankCci,
    bankCurrencyLabel: row.bankCurrencyLabel ?? DEFAULT_SAAS_CONFIG.bankCurrencyLabel,
    transferEnabled: row.transferEnabled ?? true,
    rechargeTiers: tiers,
    customTier50Bonus: Number(row.customTier50Bonus ?? 3),
    customTier100Pct: Number(row.customTier100Pct ?? 10),
    supportWhatsapp: row.supportWhatsapp ?? '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

export function recordAdminAuditLog(
  prisma: PrismaClient,
  params: {
    audit?: AdminAuditContext;
    action: AdminAuditAction;
    targetEntity: AdminAuditTargetEntity;
    targetId?: string | null;
    targetName?: string | null;
    details?: any;
  }
) {
  void prisma.adminAuditLog
    .create({
      data: {
        adminUserId: params.audit?.adminUserId,
        action: params.action,
        targetEntity: params.targetEntity,
        targetId: params.targetId ?? undefined,
        targetName: params.targetName ?? undefined,
        details: params.details,
        ip: params.audit?.ip || '127.0.0.1',
        userAgent: params.audit?.userAgent || undefined,
      },
    })
    .catch((e: any) => console.warn('Could not record audit log:', e?.message));
}

export async function getPublicSaasConfig(prisma: PrismaClient, forceFresh = false) {
  try {
    if (!forceFresh && saasConfigCache && saasConfigCache.expiresAt > Date.now()) {
      return saasConfigCache.data;
    }
    const row = await prisma.saasSetting.findUnique({ where: { id: 'default' } });
    const serialized = serializeSaasConfig(row);
    saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return serialized;
  } catch (err: any) {
    console.warn('Error in GET /api/saas/config:', err?.message);
    return DEFAULT_SAAS_CONFIG;
  }
}

export async function updateAdminSaasConfig(
  prisma: PrismaClient,
  body: Record<string, any>,
  audit?: AdminAuditContext
) {
  const cleanTiers = Array.isArray(body?.rechargeTiers)
    ? body.rechargeTiers
        .map((t: any) => ({
          amount: Math.max(1, Number(t?.amount) || 0),
          bonus: Math.max(0, Number(t?.bonus) || 0),
          label: String(t?.label || '').trim() || `S/ ${Number(t?.amount) || 0}`,
          isPopular: Boolean(t?.isPopular),
        }))
        .filter((t: any) => t.amount > 0)
    : DEFAULT_SAAS_CONFIG.rechargeTiers;

  const data = {
    welcomeBonusPEN: Math.max(0, Number(body?.welcomeBonusPEN ?? 15)),
    yapeHolderName: String(body?.yapeHolderName ?? '').trim() || DEFAULT_SAAS_CONFIG.yapeHolderName,
    yapePhone: String(body?.yapePhone ?? '').trim(),
    yapeEnabled: body?.yapeEnabled !== false,
    bankName: String(body?.bankName ?? '').trim() || 'BCP',
    bankAccountTitle: String(body?.bankAccountTitle ?? '').trim(),
    bankAccountNumber: String(body?.bankAccountNumber ?? '').trim(),
    bankCci: String(body?.bankCci ?? '').trim(),
    bankCurrencyLabel: String(body?.bankCurrencyLabel ?? '').trim() || 'Soles',
    transferEnabled: body?.transferEnabled !== false,
    rechargeTiers: cleanTiers,
    customTier50Bonus: Math.max(0, Number(body?.customTier50Bonus ?? 3)),
    customTier100Pct: Math.max(0, Math.min(100, Number(body?.customTier100Pct ?? 10))),
    supportWhatsapp: String(body?.supportWhatsapp ?? '').trim(),
  };

  const saved = await prisma.saasSetting.upsert({
    where: { id: 'default' },
    update: data,
    create: { id: 'default', ...data },
  });

  const serialized = serializeSaasConfig(saved);
  saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
  invalidateStoreFeatureFlagsCache();

  recordAdminAuditLog(prisma, {
    audit,
    action: 'EDITAR_CONFIG_SAAS',
    targetEntity: 'SaasSetting',
    targetId: 'default',
    targetName: 'Configuración SaaS',
    details: data,
  });

  return serialized;
}

export async function createStoreFeedback(
  prisma: PrismaClient,
  params: { storeId: string | null; userId: string; message: string }
) {
  return prisma.feedback.create({
    data: {
      storeId: params.storeId,
      userId: params.userId,
      message: params.message,
    },
  });
}

export async function getPublicNews(
  prisma: PrismaClient,
  params: { targetStoreId: string | null; forceFresh: boolean }
) {
  if (!params.forceFresh && !params.targetStoreId && newsGlobalCache && newsGlobalCache.expiresAt > Date.now()) {
    return newsGlobalCache.data;
  }

  const news = await prisma.newsItem.findMany({
    where: {
      isPublished: true,
      ...(params.targetStoreId
        ? {
            OR: [{ storeId: null }, { storeId: params.targetStoreId }],
          }
        : {
            storeId: null,
          }),
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!params.targetStoreId) {
    newsGlobalCache = { data: news, expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS };
  }

  return news;
}

export async function listAdminNews(prisma: PrismaClient) {
  const newsRows = await prisma.newsItem.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      store: { select: { username: true, businessName: true } },
    },
  });

  const defaultBadges = [
    'NUEVO',
    'MEJORA',
    'ACTUALIZACION',
    'AVISO',
    'IMPORTANTE',
    'MANTENIMIENTO',
    'PROMO',
  ];
  const badges = Array.from(
    new Set([...defaultBadges, ...newsRows.map((n) => String(n.badge)).filter(Boolean)])
  );

  const news = newsRows.map((n) => ({
    id: n.id,
    badge: n.badge || 'NUEVO',
    dateStr: n.createdAt ? new Date(n.createdAt).toLocaleDateString('es-PE') : '',
    title: n.title,
    description: n.description,
    targetAudience: n.targetAudience || 'todos',
    isPublished: n.isPublished ?? true,
    authorId: n.authorId,
    storeId: n.storeId || null,
    storeName: n.store?.businessName || (n.store?.username ? `/${n.store.username}` : undefined),
    storeUsername: n.store?.username,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }));

  return { badges, news };
}

export async function upsertAdminNews(
  prisma: PrismaClient,
  body: {
    id?: string;
    badge?: string;
    title: string;
    description: string;
    targetAudience?: string;
    isPublished?: boolean;
    storeId?: string | null;
  },
  audit?: AdminAuditContext
) {
  const payload: any = {
    badge: String(body.badge || 'NUEVO').toUpperCase() as any,
    title: body.title,
    description: body.description,
    targetAudience: String(body.targetAudience || 'todos'),
    isPublished: body.isPublished !== false,
    storeId: body.storeId || null,
    authorId: audit?.adminUserId || null,
  };

  const saved = body.id
    ? await prisma.newsItem.update({ where: { id: String(body.id) }, data: payload })
    : await prisma.newsItem.create({ data: payload });

  newsGlobalCache = null;

  recordAdminAuditLog(prisma, {
    audit,
    action: body.id ? 'EDITAR_NOVEDAD' : 'CREAR_NOVEDAD',
    targetEntity: 'News',
    targetId: saved.id,
    targetName: saved.title,
    details: { badge: saved.badge, targetAudience: saved.targetAudience },
  });

  return {
    id: saved.id,
    badge: saved.badge,
    dateStr: saved.createdAt
      ? new Date(saved.createdAt).toLocaleDateString('es-PE')
      : new Date().toLocaleDateString('es-PE'),
    title: saved.title,
    description: saved.description,
    targetAudience: saved.targetAudience,
    isPublished: saved.isPublished,
    storeId: saved.storeId || null,
    createdAt: saved.createdAt,
  };
}

export async function deleteAdminNews(
  prisma: PrismaClient,
  newsId: string,
  audit?: AdminAuditContext
) {
  const newsItem = await prisma.newsItem.findUnique({ where: { id: newsId } });
  if (newsItem) {
    await prisma.newsItem.delete({ where: { id: newsId } });
    newsGlobalCache = null;

    recordAdminAuditLog(prisma, {
      audit,
      action: 'ELIMINAR_NOVEDAD',
      targetEntity: 'News',
      targetId: newsId,
      targetName: newsItem.title,
      details: { deletedId: newsId, title: newsItem.title, deletedBy: audit?.adminEmail },
    });
  }
  return { deleted: true, newsId };
}

export async function getAdminSaasMetrics(
  prisma: PrismaClient,
  isStoreAdminSuspended: (store: { isDisabled?: boolean | null; disabledReason?: string | null }) => boolean
) {
  const now = new Date();
  const limaParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-');
  const currentYear = Number(limaParts[0]);
  const currentMonth = Number(limaParts[1]);
  const lastMonthDate = new Date(Date.UTC(currentYear, currentMonth - 2, 1));
  const lastMonthYear = lastMonthDate.getUTCFullYear();
  const lastMonthNum = lastMonthDate.getUTCMonth() + 1;
  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  const getLimaYearMonth = (dt: Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
    })
      .format(dt)
      .split('-');
    return { y: Number(parts[0]), m: Number(parts[1]) };
  };

  const [stores, txs, newsCount] = await Promise.all([
    prisma.store.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        username: true,
        businessName: true,
        whatsappNumber: true,
        email: true,
        balance: true,
        isDisabled: true,
        disabledReason: true,
        createdAt: true,
        subscription: {
          select: {
            planName: true,
            billingCycle: true,
            planExpiryDate: true,
            planIsActive: true,
            isCancelled: true,
          },
        },
        _count: {
          select: { products: true },
        },
      },
    }),
    prisma.balanceTransaction.findMany({
      where: {
        store: { deletedAt: null },
      },
      select: {
        id: true,
        type: true,
        title: true,
        amount: true,
        bonusAmount: true,
        status: true,
        approvedAt: true,
        createdAt: true,
      },
    }),
    prisma.newsItem.count(),
  ]);

  const totalStores = stores.length;
  const activeStores = stores.filter((s) => !s.isDisabled).length;
  const disabledStores = stores.filter((s) => isStoreAdminSuspended(s)).length;
  const pausedStores = stores.filter((s) => s.isDisabled && !isStoreAdminSuspended(s)).length;
  const totalCirculatingBalance = stores.reduce((acc, s) => acc + (Number(s.balance) || 0), 0);
  const newStoresThisWeek = stores.filter(
    (s) => s.createdAt && new Date(s.createdAt).getTime() >= sevenDaysAgoMs
  ).length;
  const newStoresThisMonth = stores.filter((s) => {
    if (!s.createdAt) return false;
    const ym = getLimaYearMonth(new Date(s.createdAt));
    return ym.y === currentYear && ym.m === currentMonth;
  }).length;
  const storesWithoutProducts = stores.filter((s) => (s._count?.products ?? 0) === 0).length;

  let activeSubs = 0;
  let freeSubs = 0;
  let inicialSubs = 0;
  let commercialSubs = 0;
  let premiumSubs = 0;

  const expiringSoonSubs: any[] = [];
  const expiredSubs: any[] = [];

  const nowMs = now.getTime();
  const sevenDaysAheadMs = nowMs + 7 * 24 * 60 * 60 * 1000;

  for (const s of stores) {
    const sub = s.subscription;
    const planName = String(sub?.planName || 'PLAN_GRATUITO').toUpperCase();
    const isFree = planName === 'PLAN_GRATUITO' || !sub || sub.isCancelled || !sub.planIsActive;

    if (sub?.planIsActive) activeSubs++;
    if (isFree) {
      freeSubs++;
    } else if (planName === 'PLAN_INICIAL') {
      inicialSubs++;
    } else if (planName === 'PLAN_COMERCIAL') {
      commercialSubs++;
    } else if (planName === 'PLAN_PREMIUM') {
      premiumSubs++;
    }

    if (!isFree && sub?.planExpiryDate) {
      const expMs = new Date(sub.planExpiryDate).getTime();
      if (!isNaN(expMs)) {
        const daysRemaining = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
        const item = {
          storeId: s.id,
          username: s.username,
          businessName: s.businessName || s.username,
          whatsappNumber: s.whatsappNumber || '',
          email: s.email || '',
          planName,
          billingCycle: sub.billingCycle,
          planExpiryDate: sub.planExpiryDate,
          daysRemaining,
        };
        if (expMs < nowMs) {
          expiredSubs.push(item);
        } else if (expMs <= sevenDaysAheadMs) {
          expiringSoonSubs.push(item);
        }
      }
    }
  }

  expiringSoonSubs.sort((a, b) => a.daysRemaining - b.daysRemaining);
  expiredSubs.sort((a, b) => b.daysRemaining - a.daysRemaining);

  const paidSubs = inicialSubs + commercialSubs + premiumSubs;
  const conversionRate = totalStores > 0 ? Number(((paidSubs / totalStores) * 100).toFixed(1)) : 0;

  let pendingRecharges = 0;
  let revenueThisMonth = 0;
  let revenueLastMonth = 0;
  let revenueTotal = 0;
  let revenueLast30Days = 0;
  let planSalesThisMonth = 0;
  let bonusesGrantedTotal = 0;

  for (const t of txs) {
    if (t.status === 'pendiente_verificacion') {
      pendingRecharges++;
    }
    if (t.status !== 'completado') continue;

    const amt = Number(t.amount) || 0;
    const bonus = Number(t.bonusAmount) || 0;
    const refDateRaw = t.approvedAt || t.createdAt;
    const refDate = refDateRaw ? new Date(refDateRaw) : new Date(t.createdAt);
    const validDate = !isNaN(refDate.getTime()) ? refDate : new Date(t.createdAt);
    const ym = getLimaYearMonth(validDate);

    if (t.type === 'recarga_yape' || t.type === 'recarga_transferencia') {
      revenueTotal += amt;
      bonusesGrantedTotal += bonus;
      if (ym.y === currentYear && ym.m === currentMonth) revenueThisMonth += amt;
      if (ym.y === lastMonthYear && ym.m === lastMonthNum) revenueLastMonth += amt;
      if (validDate.getTime() >= thirtyDaysAgoMs) revenueLast30Days += amt;
    } else if (t.type === 'recarga_manual_admin') {
      const isWelcomeOrPromo =
        /bienvenida/i.test(t.title || '') || /^tx[-_]bono/i.test(t.id || '');
      if (isWelcomeOrPromo) {
        bonusesGrantedTotal += amt + bonus;
      } else {
        bonusesGrantedTotal += bonus;
      }
    } else if (t.type === 'pago_plan') {
      const spent = Math.abs(amt);
      if (ym.y === currentYear && ym.m === currentMonth) planSalesThisMonth += spent;
    }
  }

  return {
    totalStores,
    activeStores,
    disabledStores,
    pausedStores,
    totalCirculatingBalance: Number(totalCirculatingBalance.toFixed(2)),
    activeSubs,
    freeSubs,
    inicialSubs,
    commercialSubs,
    premiumSubs,
    paidSubs,
    conversionRate,
    pendingRecharges,
    totalNews: newsCount,
    revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
    revenueLastMonth: Number(revenueLastMonth.toFixed(2)),
    revenueLast30Days: Number(revenueLast30Days.toFixed(2)),
    revenueTotal: Number(revenueTotal.toFixed(2)),
    planSalesThisMonth: Number(planSalesThisMonth.toFixed(2)),
    bonusesGrantedTotal: Number(bonusesGrantedTotal.toFixed(2)),
    newStoresThisWeek,
    newStoresThisMonth,
    storesWithoutProducts,
    expiringSoonSubs,
    expiredSubs,
  };
}

export async function listAdminStores(
  prisma: PrismaClient,
  params: {
    q?: string;
    filter?: string;
    isStoreAdminSuspended: (store: { isDisabled?: boolean | null; disabledReason?: string | null }) => boolean;
  }
) {
  const search = String(params.q || '').trim().toLowerCase();
  const statusFilter = String(params.filter || 'todas').trim();

  const [stores, plans] = await Promise.all([
    prisma.store.findMany({
      where: {
        deletedAt: null,
        ...(statusFilter === 'activas' ? { isDisabled: false } : {}),
        ...(statusFilter === 'inactivas' || statusFilter === 'deshabilitadas' ? { isDisabled: true } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        username: true,
        businessName: true,
        category: true,
        country: true,
        whatsappNumber: true,
        email: true,
        balance: true,
        isDisabled: true,
        disabledReason: true,
        adminNotes: true,
        createdAt: true,
        subscription: {
          select: {
            planName: true,
            billingCycle: true,
            planExpiryDate: true,
            planIsActive: true,
            isCancelled: true,
          },
        },
        _count: {
          select: { products: true, orders: true },
        },
      },
    }),
    prisma.planConfig.findMany({ select: { planKey: true, productLimit: true } }),
  ]);

  const plansLimitMap: Record<string, number | null> = {};
  for (const p of plans) {
    if (p.planKey) plansLimitMap[String(p.planKey).toLowerCase()] = p.productLimit ?? null;
  }

  let items = stores.map((st) => {
    const sub = st.subscription;
    const rawPlanName = String(sub?.planName || 'PLAN_GRATUITO').toUpperCase();
    const isFree =
      rawPlanName === 'PLAN_GRATUITO' ||
      !sub?.planName ||
      sub?.isCancelled ||
      sub?.planIsActive === false;
    const planKey = isFree ? 'gratuito' : rawPlanName.replace('PLAN_', '').toLowerCase();
    const hasPlanConfig = Object.prototype.hasOwnProperty.call(plansLimitMap, planKey);
    const resolvedLimit = hasPlanConfig
      ? plansLimitMap[planKey]
      : planKey === 'premium'
        ? null
        : planKey === 'comercial'
          ? 100
          : planKey === 'inicial'
            ? 50
            : 25;

    return {
      id: st.id,
      userId: st.userId,
      username: st.username,
      businessName: st.businessName || st.username,
      category: st.category || 'General',
      country: st.country || 'Perú',
      whatsappNumber: st.whatsappNumber || '',
      email: st.email || '',
      balance: Number(st.balance) || 0,
      isDisabled: Boolean(st.isDisabled),
      disabledReason: st.disabledReason || '',
      adminNotes: st.adminNotes || '',
      planName: isFree ? 'PLAN_GRATUITO' : rawPlanName,
      billingCycle: sub?.billingCycle || 'mensual',
      planExpiryDate: isFree ? '' : sub?.planExpiryDate || '',
      planIsActive: sub?.planIsActive ?? true,
      productLimit: resolvedLimit,
      productCount: st._count?.products ?? 0,
      orderCount: st._count?.orders ?? 0,
      createdAt: st.createdAt ? new Date(st.createdAt).toLocaleDateString('es-PE') : '',
    };
  });

  if (statusFilter === 'inactivas') {
    items = items.filter((st) => params.isStoreAdminSuspended(st));
  } else if (statusFilter === 'deshabilitadas') {
    items = items.filter((st) => st.isDisabled && !params.isStoreAdminSuspended(st));
  }

  if (search) {
    items = items.filter(
      (st) =>
        st.username.toLowerCase().includes(search) ||
        st.businessName.toLowerCase().includes(search) ||
        st.email.toLowerCase().includes(search) ||
        st.whatsappNumber.includes(search)
    );
  }

  return items;
}

export async function getAdminStoreHistory(prisma: PrismaClient, storeId: string) {
  const [transactions, subscription] = await Promise.all([
    prisma.balanceTransaction.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.subscription.findUnique({
      where: { storeId },
      include: { planConfig: { select: { name: true, productLimit: true, planKey: true } } },
    }),
  ]);

  return {
    transactions: transactions.map((t) => ({
      ...t,
      amount: Number(t.amount) || 0,
      bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
    })),
    subscription,
  };
}

export async function updateAdminStoreNotes(
  prisma: PrismaClient,
  params: { storeId: string; adminNotes: string; audit?: AdminAuditContext }
) {
  const cleanNotes = typeof params.adminNotes === 'string' ? params.adminNotes.trim() : '';
  const updated = await prisma.store.update({
    where: { id: params.storeId },
    data: { adminNotes: cleanNotes || null },
    select: { id: true, username: true, adminNotes: true },
  });

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'EDITAR_NOTAS_EMPRESA',
    targetEntity: 'Store',
    targetId: updated.id,
    targetName: updated.username,
    details: { adminNotes: updated.adminNotes },
  });

  return updated.adminNotes || '';
}

export async function adjustAdminStoreBalance(
  prisma: PrismaClient,
  params: {
    storeId: string;
    mode?: string;
    amount: number;
    bonusAmount?: number;
    reason: string;
    audit?: AdminAuditContext;
  }
) {
  const isDebit = params.mode === 'debit';
  const numericBonus = Math.max(0, Number(params.bonusAmount) || 0);
  const delta = isDebit ? -params.amount : params.amount + numericBonus;

  const result = await prisma.$transaction(async (txPrisma) => {
    const store = await txPrisma.store.findUnique({
      where: { id: params.storeId },
      select: { id: true, username: true, balance: true },
    });
    if (!store) {
      throw new Error('Tienda no encontrada');
    }

    const currentBalance = Number(store.balance) || 0;
    const nextBalance = Number((currentBalance + delta).toFixed(2));
    if (nextBalance < 0) {
      throw new Error(`El descuento excede el saldo actual (S/ ${currentBalance.toFixed(2)})`);
    }

    await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
    const updatedStore = await txPrisma.store.update({
      where: { id: params.storeId },
      data: { balance: nextBalance },
      select: { id: true, username: true, balance: true },
    });

    const txRecord = await txPrisma.balanceTransaction.create({
      data: {
        id: `tx_${isDebit ? 'adj' : 'adm'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        storeId: params.storeId,
        type: isDebit ? 'ajuste_admin' : 'recarga_manual_admin',
        title: isDebit
          ? `Ajuste administrativo: ${params.reason}`
          : `Acreditación manual: ${params.reason}`,
        amount: isDebit ? -params.amount : params.amount,
        bonusAmount: !isDebit && numericBonus > 0 ? numericBonus : null,
        status: 'completado',
        approvedAt: new Date().toISOString(),
        adminNotes: params.reason,
        adminUserId: params.audit?.adminUserId,
      },
    });

    return { updatedStore, txRecord, previousBalance: currentBalance, nextBalance };
  });

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: isDebit ? 'AJUSTAR_SALDO' : 'AGREGAR_SALDO_MANUAL',
    targetEntity: 'Store',
    targetId: result.updatedStore.id,
    targetName: result.updatedStore.username,
    details: {
      mode: params.mode || 'credit',
      amount: params.amount,
      bonus: isDebit ? 0 : numericBonus,
      previousBalance: result.previousBalance,
      newBalance: result.nextBalance,
      reason: params.reason,
      transactionId: result.txRecord.id,
    },
  });

  return result.nextBalance;
}

export async function updateAdminStoreSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    normalizedPlan: string;
    normalizedCycle: string;
    planExpiryDate?: string;
    planIsActive: boolean;
    reason?: string;
    audit?: AdminAuditContext;
  }
) {
  const isFree = params.normalizedPlan === 'PLAN_GRATUITO';
  const store = await prisma.store.findUnique({
    where: { id: params.storeId },
    select: { id: true, username: true },
  });
  if (!store) return null;

  const planKey = params.normalizedPlan.replace('PLAN_', '').toLowerCase();
  const planCfg = await prisma.planConfig.findFirst({
    where: { planKey },
    select: { id: true, name: true },
  });

  let normalizedExpiry: string | null = null;
  if (!isFree && params.planExpiryDate) {
    const dt = new Date(params.planExpiryDate);
    if (!isNaN(dt.getTime())) {
      normalizedExpiry = dt.toISOString();
    }
  } else if (!isFree && !params.planExpiryDate) {
    const days =
      params.normalizedCycle === 'anual' ? 365 : params.normalizedCycle === 'trimestral' ? 90 : 30;
    normalizedExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  }

  const sub = await prisma.subscription.upsert({
    where: { storeId: params.storeId },
    update: {
      planName: params.normalizedPlan as any,
      billingCycle: params.normalizedCycle as any,
      planExpiryDate: normalizedExpiry,
      planIsActive: isFree ? true : Boolean(params.planIsActive),
      isCancelled: false,
      ...(planCfg?.id ? { planConfigId: planCfg.id } : {}),
    },
    create: {
      id: `sub_${params.storeId}`,
      storeId: params.storeId,
      planName: params.normalizedPlan as any,
      billingCycle: params.normalizedCycle as any,
      planExpiryDate: normalizedExpiry,
      planIsActive: isFree ? true : Boolean(params.planIsActive),
      isCancelled: false,
      planConfigId: planCfg?.id || `plan_${planKey}`,
    },
  });

  invalidateStoreFeatureFlagsCache(params.storeId);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'MODIFICAR_SUSCRIPCION',
    targetEntity: 'Subscription',
    targetId: sub.id,
    targetName: store.username,
    details: {
      storeId: params.storeId,
      planName: params.normalizedPlan,
      billingCycle: params.normalizedCycle,
      planExpiryDate: normalizedExpiry,
      planIsActive: sub.planIsActive,
      reason: String(params.reason || '').trim() || 'Actualización manual desde SuperAdmin',
    },
  });

  return sub;
}

export async function toggleAdminStoreStatus(
  prisma: PrismaClient,
  params: {
    storeId: string;
    isDisabled: boolean;
    reason?: string;
    invalidateStoreLookupCache: (keyOrId: string) => void;
    audit?: AdminAuditContext;
  }
) {
  const nextDisabled = Boolean(params.isDisabled);
  const cleanReason = typeof params.reason === 'string' ? params.reason.trim() : '';
  const updated = await prisma.store.update({
    where: { id: params.storeId },
    data: {
      isDisabled: nextDisabled,
      disabledReason: nextDisabled ? cleanReason || 'Desactivado por el administrador' : null,
    },
    select: { id: true, username: true, isDisabled: true, disabledReason: true },
  });

  params.invalidateStoreLookupCache(updated.id);
  params.invalidateStoreLookupCache(updated.username);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: nextDisabled ? 'DESACTIVAR_EMPRESA' : 'ACTIVAR_EMPRESA',
    targetEntity: 'Store',
    targetId: updated.id,
    targetName: updated.username,
    details: { isDisabled: nextDisabled, reason: updated.disabledReason },
  });

  return updated;
}

export async function deleteAdminStore(
  prisma: PrismaClient,
  deps: {
    invalidateStoreLookupCache: (keyOrId: string) => void;
    invalidateUserCache: (userId: string) => void;
    cleanupChatbotStoreState: (storeId: string) => void;
    deleteFromStorage: (urlOrKey: string) => Promise<boolean>;
  },
  params: {
    storeId: string;
    hardDelete: boolean;
    audit?: AdminAuditContext;
  }
): Promise<
  | { found: false }
  | { found: true; softDeleted: true; storeId: string }
  | {
      found: true;
      deleted: true;
      storeId: string;
      userDeleted: boolean;
      storageDeletedCount: number;
      evolutionInstancesDeleted: number;
    }
> {
  const store = await prisma.store.findUnique({
    where: { id: params.storeId },
    include: {
      user: true,
      products: { select: { id: true, images: true } },
      transactions: { select: { receiptUrl: true } },
      chatbotConfig: { select: { evolutionInstanceName: true } },
      chatbotPaymentRequests: { select: { receiptUrl: true } },
    },
  });

  if (!store) return { found: false };

  const targetUserId = store.userId;
  const targetUserEmail = (store.user?.email || store.email || '').trim().toLowerCase();
  const evolutionInstanceName = store.chatbotConfig?.evolutionInstanceName || null;
  const isOwnerAdmin =
    store.user?.role === 'admin' ||
    store.user?.role === 'superadmin' ||
    store.userId === params.audit?.adminUserId;

  const rawUrls: string[] = [];
  if (store.logoUrl) rawUrls.push(store.logoUrl);
  if (store.bannerUrl) rawUrls.push(store.bannerUrl);
  if (store.mobileBannerUrl) rawUrls.push(store.mobileBannerUrl);
  for (const p of store.products) {
    if (Array.isArray(p.images)) {
      for (const img of p.images) {
        if (img) rawUrls.push(img);
      }
    }
  }
  for (const t of store.transactions) {
    if (t.receiptUrl) rawUrls.push(t.receiptUrl);
  }
  for (const reqPay of store.chatbotPaymentRequests) {
    if (reqPay.receiptUrl) rawUrls.push(reqPay.receiptUrl);
  }
  const storeChatbotMedia = await prisma.chatbotMessage.findMany({
    where: {
      conversation: { storeId: store.id },
      mediaUrl: { not: null },
    },
    select: { mediaUrl: true },
  });
  for (const cm of storeChatbotMedia) {
    if (cm.mediaUrl) rawUrls.push(cm.mediaUrl);
  }

  const uniqueCandidateUrls = Array.from(
    new Set(
      rawUrls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:'))
    )
  );

  if (!params.hardDelete) {
    await prisma.store.update({
      where: { id: store.id },
      data: {
        deletedAt: new Date(),
        isDisabled: true,
        disabledReason: 'Eliminada por el administrador',
      },
    });
    deps.invalidateStoreLookupCache(store.id);
    deps.invalidateStoreLookupCache(store.username);
    return { found: true, softDeleted: true, storeId: store.id };
  }

  for (const p of store.products) {
    if (p.id) deletedProductIds.add(p.id);
  }

  let urlsToDelete = uniqueCandidateUrls;
  if (uniqueCandidateUrls.length > 0) {
    const [otherStores, otherProducts, otherTxs, otherChatbotReceipts, otherChatbotMedia] =
      await Promise.all([
        prisma.store.findMany({
          where: {
            id: { not: store.id },
            OR: [
              { logoUrl: { in: uniqueCandidateUrls } },
              { bannerUrl: { in: uniqueCandidateUrls } },
              { mobileBannerUrl: { in: uniqueCandidateUrls } },
            ],
          },
          select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
        }),
        prisma.product.findMany({
          where: {
            storeId: { not: store.id },
            images: { hasSome: uniqueCandidateUrls },
          },
          select: { images: true },
        }),
        prisma.balanceTransaction.findMany({
          where: {
            storeId: { not: store.id },
            receiptUrl: { in: uniqueCandidateUrls },
          },
          select: { receiptUrl: true },
        }),
        prisma.chatbotPaymentRequest.findMany({
          where: {
            storeId: { not: store.id },
            receiptUrl: { in: uniqueCandidateUrls },
          },
          select: { receiptUrl: true },
        }),
        prisma.chatbotMessage.findMany({
          where: {
            conversation: { storeId: { not: store.id } },
            mediaUrl: { in: uniqueCandidateUrls },
          },
          select: { mediaUrl: true },
        }),
      ]);

    const sharedUrls = new Set<string>();
    for (const os of otherStores) {
      if (os.logoUrl) sharedUrls.add(os.logoUrl.trim());
      if (os.bannerUrl) sharedUrls.add(os.bannerUrl.trim());
      if (os.mobileBannerUrl) sharedUrls.add(os.mobileBannerUrl.trim());
    }
    for (const op of otherProducts) {
      for (const img of op.images || []) {
        if (img) sharedUrls.add(img.trim());
      }
    }
    for (const ot of otherTxs) {
      if (ot.receiptUrl) sharedUrls.add(ot.receiptUrl.trim());
    }
    for (const ocr of otherChatbotReceipts) {
      if (ocr.receiptUrl) sharedUrls.add(ocr.receiptUrl.trim());
    }
    for (const ocm of otherChatbotMedia) {
      if (ocm.mediaUrl) sharedUrls.add(ocm.mediaUrl.trim());
    }

    if (sharedUrls.size > 0) {
      urlsToDelete = uniqueCandidateUrls.filter((u) => !sharedUrls.has(u));
    }
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let userDeleted = false;

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
          SELECT id FROM public.chatbot_conversations WHERE "storeId" = $1
        )`,
        store.id
      );
      await tx.chatbotConversation.deleteMany({ where: { storeId: store.id } });
      await tx.chatbotPaymentRequest.deleteMany({ where: { storeId: store.id } });
      await tx.chatbotConfig.deleteMany({ where: { storeId: store.id } });

      await tx.storeVisit.deleteMany({ where: { storeId: store.id } });

      await tx.feedback.deleteMany({
        where: {
          OR: [
            { storeId: store.id },
            ...(targetUserId && !isOwnerAdmin ? [{ userId: targetUserId }] : []),
          ],
        },
      });

      await tx.newsItem.deleteMany({
        where: {
          OR: [
            { storeId: store.id },
            ...(targetUserId && !isOwnerAdmin ? [{ authorId: targetUserId }] : []),
          ],
        },
      });

      await tx.$executeRawUnsafe(
        `UPDATE public.order_items
         SET "productId" = NULL
         WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = $1)`,
        store.id
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.order_items WHERE "orderId" IN (SELECT id FROM public.orders WHERE "storeId" = $1)`,
        store.id
      );

      await tx.order.deleteMany({ where: { storeId: store.id } });

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variant_options WHERE "variantId" IN (
          SELECT pv.id FROM public.product_variants pv
          JOIN public.products p ON pv."productId" = p.id
          WHERE p."storeId" = $1
        )`,
        store.id
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variants WHERE "productId" IN (
          SELECT id FROM public.products WHERE "storeId" = $1
        )`,
        store.id
      );

      await tx.product.deleteMany({ where: { storeId: store.id } });
      await tx.category.deleteMany({ where: { storeId: store.id } });

      await tx.$executeRawUnsafe(
        `DELETE FROM public.time_ranges WHERE "scheduleId" IN (
          SELECT id FROM public.day_schedules WHERE "storeId" = $1
        )`,
        store.id
      );

      await tx.daySchedule.deleteMany({ where: { storeId: store.id } });
      await tx.subscription.deleteMany({ where: { storeId: store.id } });
      await tx.balanceTransaction.deleteMany({ where: { storeId: store.id } });
      await tx.promotionHistory.deleteMany({ where: { storeId: store.id } });
      await tx.promotion.deleteMany({ where: { storeId: store.id } });
      await tx.shippingZone.deleteMany({ where: { storeId: store.id } });
      await tx.storeShippingIntegration.deleteMany({ where: { storeId: store.id } });
      await tx.storeManualPaymentMethod.deleteMany({ where: { storeId: store.id } });
      await tx.storePaymentConfig.deleteMany({ where: { storeId: store.id } });

      await tx.store.delete({ where: { id: store.id } });

      if (targetUserId && !isOwnerAdmin) {
        const remainingStores = await tx.store.count({
          where: { userId: targetUserId },
        });

        if (remainingStores === 0) {
          console.log(
            `[API /api/admin/stores/delete] Eliminando usuario ${targetUserEmail || targetUserId} (${targetUserId}) de public.users y auth.users...`
          );

          await tx.balanceTransaction.updateMany({
            where: { adminUserId: targetUserId },
            data: { adminUserId: null },
          });
          await tx.chatbotPaymentRequest.updateMany({
            where: { reviewedByUserId: targetUserId },
            data: { reviewedByUserId: null },
          });
          await tx.adminAuditLog.updateMany({
            where: { adminUserId: targetUserId },
            data: { adminUserId: null },
          });

          if (uuidRegex.test(targetUserId)) {
            await tx.$executeRawUnsafe(
              `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
              targetUserId
            );
          }

          await tx.user.deleteMany({ where: { id: targetUserId } });

          if (targetUserEmail) {
            const residualUsers = await tx.user.findMany({
              where: {
                email: { equals: targetUserEmail, mode: 'insensitive' },
                role: 'user',
              },
              select: { id: true, _count: { select: { stores: true } } },
            });
            for (const ru of residualUsers) {
              if (ru._count.stores === 0) {
                await tx.feedback.deleteMany({ where: { userId: ru.id } });
                await tx.newsItem.deleteMany({ where: { authorId: ru.id } });
                await tx.balanceTransaction.updateMany({
                  where: { adminUserId: ru.id },
                  data: { adminUserId: null },
                });
                await tx.chatbotPaymentRequest.updateMany({
                  where: { reviewedByUserId: ru.id },
                  data: { reviewedByUserId: null },
                });
                await tx.adminAuditLog.updateMany({
                  where: { adminUserId: ru.id },
                  data: { adminUserId: null },
                });
                if (uuidRegex.test(ru.id)) {
                  await tx.$executeRawUnsafe(
                    `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                    ru.id
                  );
                }
                await tx.user.deleteMany({ where: { id: ru.id } });
              }
            }

            const [leftUsers, leftStores] = await Promise.all([
              tx.user.count({ where: { email: { equals: targetUserEmail, mode: 'insensitive' } } }),
              tx.store.count({ where: { email: { equals: targetUserEmail, mode: 'insensitive' } } }),
            ]);
            if (leftUsers === 0 && leftStores === 0) {
              await tx.$executeRawUnsafe(
                `DO $$ BEGIN DELETE FROM auth.users WHERE LOWER(email) = LOWER($1); EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                targetUserEmail
              );
            }
          }

          userDeleted = true;
        }
      }
    },
    { timeout: 30000 }
  );

  deps.invalidateStoreLookupCache(store.id);
  deps.invalidateStoreLookupCache(store.username);
  deps.cleanupChatbotStoreState(store.id);
  newsGlobalCache = null;
  if (targetUserId && userDeleted) {
    deps.invalidateUserCache(targetUserId);
  }

  const deletedEvolutionInstances: string[] = [];
  if (getEvolutionConfig().isConfigured) {
    try {
      const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
      const candidateNames = new Set(
        [
          evolutionInstanceName,
          store.username ? normalizeEvolutionInstanceName(store.username) : null,
          normalizeEvolutionInstanceName(store.id),
        ].filter((v): v is string => Boolean(v && v.trim() && v !== systemInstance))
      );

      const evoList = await listAllEvolutionGoInstances().catch(() => ({ ok: false, instances: [] }));
      const targetsToDelete = new Set<string>();
      if (evoList.ok) {
        const webhookNeedle = `/api/chatbot/webhook/${store.id}`;
        for (const inst of evoList.instances) {
          if (!inst.name || (systemInstance && inst.name === systemInstance)) continue;
          if (candidateNames.has(inst.name) || (inst.webhook && inst.webhook.includes(webhookNeedle))) {
            targetsToDelete.add(inst.name);
          }
        }
      } else if (evolutionInstanceName && evolutionInstanceName !== systemInstance) {
        targetsToDelete.add(evolutionInstanceName);
      }

      if (targetsToDelete.size > 0) {
        const results = await Promise.allSettled(
          Array.from(targetsToDelete).map(async (instName) => {
            const ok = await deleteEvolutionInstance(instName);
            return { instName, ok };
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value.ok) {
            deletedEvolutionInstances.push(r.value.instName);
          }
        }
      }
    } catch (err) {
      console.warn(
        `[API /api/admin/stores/delete] Error limpiando instancias Evolution para tienda ${store.id}:`,
        err
      );
    }
  }

  let storageDeletedCount = 0;
  if (urlsToDelete.length > 0) {
    const storageResults = await Promise.allSettled(urlsToDelete.map((u) => deps.deleteFromStorage(u)));
    for (const r of storageResults) {
      if (r.status === 'fulfilled' && r.value) {
        storageDeletedCount += 1;
      }
    }
  }

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'ELIMINAR_EMPRESA',
    targetEntity: 'Store',
    targetId: store.id,
    targetName: store.username,
    details: {
      storeId: store.id,
      username: store.username,
      businessName: store.businessName,
      userDeleted,
      userEmail: store.user?.email || store.email,
      evolutionInstancesDeleted: deletedEvolutionInstances,
      storageUrlsFound: urlsToDelete.length,
      storageDeletedCount,
      deletedBy: params.audit?.adminEmail,
    },
  });

  console.log(
    `[API /api/admin/stores/delete] Tienda ${store.username} eliminada (userDeleted=${userDeleted}, storageFiles=${storageDeletedCount}/${urlsToDelete.length}, evolutionDeleted=${deletedEvolutionInstances.join(',') || 'none'}).`
  );

  return {
    found: true,
    deleted: true,
    storeId: store.id,
    userDeleted,
    storageDeletedCount,
    evolutionInstancesDeleted: deletedEvolutionInstances.length,
  };
}

export async function listAdminRecharges(prisma: PrismaClient, filter = 'todas') {
  const cleanFilter = String(filter || 'todas').trim();
  const where: any = {};
  if (cleanFilter === 'pendientes') where.status = 'pendiente_verificacion';
  else if (cleanFilter === 'completados') where.status = 'completado';
  else if (cleanFilter === 'rechazados') where.status = 'rechazado';

  const txs = await prisma.balanceTransaction.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 250,
    include: {
      store: { select: { username: true, businessName: true, email: true } },
    },
  });

  return txs.map((t) => ({
    ...t,
    amount: Number(t.amount) || 0,
    bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
    storeName: t.store?.businessName || t.store?.username || 'Empresa',
    storeUsername: t.store?.username || '',
    storeEmail: t.store?.email || '',
  }));
}

export async function reviewAdminRecharge(
  prisma: PrismaClient,
  params: {
    txId: string;
    newStatus: string;
    adminNotes?: string;
    badge?: string;
    audit?: AdminAuditContext;
  }
): Promise<
  | { ok: false; status: number; error: string }
  | { ok: true; status: 'completado' | 'rechazado'; newBalance: number; newsId: string | null }
> {
  const tx = await prisma.balanceTransaction.findUnique({
    where: { id: params.txId },
    include: {
      store: { select: { id: true, username: true, businessName: true, balance: true } },
    },
  });

  if (!tx) {
    return { ok: false, status: 404, error: 'Transacción no encontrada' };
  }

  if (tx.status !== 'pendiente_verificacion') {
    return { ok: false, status: 400, error: 'La transacción ya fue procesada anteriormente' };
  }

  const isApprove = params.newStatus === 'completado';
  const cleanNotes = (params.adminNotes || '').trim();
  const effectiveBadge = (params.badge || 'AVISO').toUpperCase();

  let newBalance = Number(tx.store.balance);
  let createdNewsId: string | null = null;

  if (isApprove) {
    const creditToAdd = Number(tx.amount) + Number(tx.bonusAmount || 0);
    const updatedStore = await prisma.$transaction(async (txPrisma) => {
      await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
      return txPrisma.store.update({
        where: { id: tx.storeId },
        data: {
          balance: { increment: creditToAdd },
        },
      });
    });
    newBalance = Number(updatedStore.balance);

    await prisma.balanceTransaction.update({
      where: { id: params.txId },
      data: {
        status: 'completado',
        approvedAt: new Date().toISOString(),
        adminNotes: cleanNotes || undefined,
        adminUserId: params.audit?.adminUserId,
      },
    });

    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: 'APROBAR_RECARGA',
      targetEntity: 'BalanceTransaction',
      targetId: params.txId,
      targetName: tx.store.username,
      details: {
        amount: Number(tx.amount),
        bonus: tx.bonusAmount ? Number(tx.bonusAmount) : 0,
        totalCredit: creditToAdd,
        newBalance,
        notes: cleanNotes,
      },
    });
  } else {
    const newsDesc = cleanNotes
      ? `Tu comprobante de recarga por S/ ${Number(tx.amount).toFixed(2)}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado.\n\nMotivo / Observación: ${cleanNotes}\n\nPor favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.`
      : `Tu comprobante de recarga por S/ ${Number(tx.amount).toFixed(2)}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado por el administrador.\n\nPor favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.`;

    const [, newsItem] = await Promise.all([
      prisma.balanceTransaction.update({
        where: { id: params.txId },
        data: {
          status: 'rechazado',
          adminNotes: cleanNotes || undefined,
          adminUserId: params.audit?.adminUserId,
        },
      }),
      prisma.newsItem.create({
        data: {
          badge: effectiveBadge as any,
          title: `Recarga Rechazada (S/ ${Number(tx.amount).toFixed(2)})`,
          description: newsDesc,
          targetAudience: 'todos',
          isPublished: true,
          authorId: params.audit?.adminUserId,
          storeId: tx.storeId,
        },
      }),
    ]);
    createdNewsId = newsItem.id;

    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: 'RECHAZAR_RECARGA',
      targetEntity: 'BalanceTransaction',
      targetId: params.txId,
      targetName: tx.store.username,
      details: {
        amount: Number(tx.amount),
        notes: cleanNotes,
        storeId: tx.storeId,
        storeUsername: tx.store.username,
        createdNewsId,
      },
    });
  }

  return {
    ok: true,
    status: isApprove ? 'completado' : 'rechazado',
    newBalance,
    newsId: createdNewsId,
  };
}

export async function listAdminPlans(prisma: PrismaClient) {
  const plans = await prisma.planConfig.findMany({
    orderBy: { sortOrder: 'asc' },
  });

  return plans.map((p) => {
    const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
    const anualTotal = Number(p.anualTotalPricePEN) || 0;
    return {
      id: p.id,
      planKey: p.planKey,
      name: p.name,
      maxProducts: p.productLimit ? `Hasta ${p.productLimit} productos.` : 'Sin límite.',
      productLimit: p.productLimit ?? null,
      badgeBg: p.badgeBg || 'bg-[#86efac]',
      badgeText: p.badgeText || 'text-slate-800',
      monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
      trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
      trimestralTotalPricePEN: trimTotal,
      trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
      trimestralDiscountPercent: Number(p.trimestralDiscountPercent) || 0,
      anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
      anualTotalPricePEN: anualTotal,
      anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
      anualDiscountPercent: Number(p.anualDiscountPercent) || 0,
      features: p.features || [],
      isActive: p.isActive ?? true,
      sortOrder: p.sortOrder ?? 0,
    };
  });
}

export async function updateAdminPlan(
  prisma: PrismaClient,
  params: { planId: string; planData: Record<string, any>; audit?: AdminAuditContext }
) {
  const { planId, planData } = params;
  const updatePayload: any = {};
  if (planData.name !== undefined) updatePayload.name = String(planData.name).trim();
  if ('productLimit' in planData) {
    updatePayload.productLimit =
      planData.productLimit === null || planData.productLimit === ''
        ? null
        : Math.max(1, Number(planData.productLimit));
  }
  if (planData.monthlyRatePEN !== undefined)
    updatePayload.monthlyRatePEN = Number(planData.monthlyRatePEN) || 0;
  if (planData.trimestralTotalPricePEN !== undefined)
    updatePayload.trimestralTotalPricePEN = Number(planData.trimestralTotalPricePEN) || 0;
  if (planData.trimestralOriginalPricePEN !== undefined)
    updatePayload.trimestralOriginalPricePEN = Number(planData.trimestralOriginalPricePEN) || 0;
  if (planData.trimestralDiscountPercent !== undefined)
    updatePayload.trimestralDiscountPercent = Number(planData.trimestralDiscountPercent) || 0;
  if (planData.anualTotalPricePEN !== undefined)
    updatePayload.anualTotalPricePEN = Number(planData.anualTotalPricePEN) || 0;
  if (planData.anualOriginalPricePEN !== undefined)
    updatePayload.anualOriginalPricePEN = Number(planData.anualOriginalPricePEN) || 0;
  if (planData.anualDiscountPercent !== undefined)
    updatePayload.anualDiscountPercent = Number(planData.anualDiscountPercent) || 0;
  if (Array.isArray(planData.features)) updatePayload.features = planData.features;
  if (planData.isActive !== undefined) updatePayload.isActive = Boolean(planData.isActive);

  const updated = await prisma.planConfig.update({
    where: { id: String(planId) },
    data: updatePayload,
  });

  invalidatePlansCache();
  invalidateStoreFeatureFlagsCache();

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'EDITAR_PLAN',
    targetEntity: 'Plan',
    targetId: updated.id,
    targetName: updated.name,
    details: updatePayload,
  });

  return updated;
}

export async function listAdminRubros(prisma: PrismaClient) {
  return prisma.businessCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function upsertAdminRubro(
  prisma: PrismaClient,
  params: {
    id?: string;
    name: string;
    sortOrder?: number;
    isActive?: boolean;
    invalidateRubrosCache?: () => void;
    audit?: AdminAuditContext;
  }
): Promise<{ ok: true; rubro: any } | { ok: false; status: number; error: string }> {
  const cleanName = params.name;
  const slugId =
    params.id && String(params.id).trim()
      ? String(params.id).trim()
      : `rubro_${cleanName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')}`;

  const duplicate = await prisma.businessCategory.findFirst({
    where: {
      name: { equals: cleanName, mode: 'insensitive' },
      ...(params.id ? { id: { not: String(params.id) } } : {}),
    },
  });
  if (duplicate) {
    return { ok: false, status: 400, error: `Ya existe un rubro llamado "${duplicate.name}"` };
  }

  const saved = await prisma.businessCategory.upsert({
    where: { id: slugId },
    update: {
      name: cleanName,
      ...(params.sortOrder !== undefined ? { sortOrder: Number(params.sortOrder) || 0 } : {}),
      ...(params.isActive !== undefined ? { isActive: Boolean(params.isActive) } : {}),
    },
    create: {
      id: slugId,
      name: cleanName,
      sortOrder: Number(params.sortOrder) || 0,
      isActive: params.isActive !== false,
    },
  });

  params.invalidateRubrosCache?.();

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_RUBRO',
    targetEntity: 'BusinessCategory',
    targetId: saved.id,
    targetName: saved.name,
    details: { operation: params.id ? 'update' : 'create', rubro: saved },
  });

  return { ok: true, rubro: saved };
}

export async function deleteAdminRubro(
  prisma: PrismaClient,
  params: {
    id: string;
    invalidateRubrosCache?: () => void;
    audit?: AdminAuditContext;
  }
) {
  const existing = await prisma.businessCategory.findUnique({ where: { id: params.id } });
  if (!existing) return null;

  await prisma.businessCategory.delete({ where: { id: params.id } });
  params.invalidateRubrosCache?.();

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_RUBRO',
    targetEntity: 'BusinessCategory',
    targetId: params.id,
    targetName: existing.name,
    details: { operation: 'delete', name: existing.name },
  });

  return existing;
}

export async function listAdminFeedbacks(prisma: PrismaClient) {
  const rows = await prisma.feedback.findMany({
    orderBy: { createdAt: 'desc' },
    take: 150,
    include: {
      store: { select: { businessName: true, username: true } },
    },
  });

  return rows.map((f) => ({
    id: f.id,
    storeId: f.storeId,
    userId: f.userId,
    message: f.message,
    createdAt: f.createdAt
      ? new Date(f.createdAt).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
    storeName: f.store?.businessName || f.store?.username || 'Tienda',
  }));
}

export async function listAdminAuditLogs(prisma: PrismaClient, limit = 100) {
  const safeLimit = Math.min(200, Math.max(10, Number(limit) || 100));
  return prisma.adminAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
  });
}

export async function listAdminUsers(
  prisma: PrismaClient,
  params: { q?: string; role?: string }
) {
  const q = String(params.q || '').trim();
  const roleFilter = String(params.role || 'admins').trim();

  const where: any = {};
  if (roleFilter === 'admins') {
    where.role = { in: ['admin', 'superadmin'] };
  } else if (roleFilter === 'users') {
    where.role = 'user';
  }
  if (q) {
    where.OR = [
      { email: { contains: q, mode: 'insensitive' } },
      {
        stores: {
          some: {
            OR: [
              { username: { contains: q, mode: 'insensitive' } },
              { businessName: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      },
    ];
  }

  return prisma.user.findMany({
    where,
    orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
    take: 80,
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      stores: {
        where: { deletedAt: null },
        select: { id: true, username: true, businessName: true },
      },
    },
  });
}

export async function updateAdminUserRole(
  prisma: PrismaClient,
  params: {
    targetUserId: string;
    role?: string;
    isActive?: boolean;
    invalidateUserCache: (userId: string) => void;
    audit?: AdminAuditContext;
  }
): Promise<{ ok: true; user: any } | { ok: false; status: number; error: string }> {
  const target = await prisma.user.findUnique({
    where: { id: params.targetUserId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!target) {
    return { ok: false, status: 404, error: 'Usuario no encontrado' };
  }

  const updateData: any = {};
  if (params.role !== undefined) {
    if (!['user', 'admin', 'superadmin'].includes(params.role)) {
      return { ok: false, status: 400, error: 'Rol no válido' };
    }
    updateData.role = params.role;
  }
  if (params.isActive !== undefined) {
    updateData.isActive = Boolean(params.isActive);
  }

  const updated = await prisma.user.update({
    where: { id: params.targetUserId },
    data: updateData,
    select: { id: true, email: true, role: true, isActive: true },
  });

  params.invalidateUserCache(updated.id);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_ROL_ADMIN',
    targetEntity: 'User',
    targetId: updated.id,
    targetName: updated.email,
    details: {
      previousRole: target.role,
      newRole: updated.role,
      previousActive: target.isActive,
      newActive: updated.isActive,
    },
  });

  return { ok: true, user: updated };
}
