import { supabase } from '../utils/supabase';
import { clearPrefetchedStoreCache, getClientAuthHeader } from './storeService';
import { deleteImageFromR2 } from './r2Service';
import {
  DEFAULT_NEWS_BADGES,
  NEWS_BADGE_CONFIG,
  SaasRechargeTier,
  SaasConfig,
  fetchSaasConfig,
} from './saasPublicService';

export {
  DEFAULT_NEWS_BADGES,
  NEWS_BADGE_CONFIG,
  fetchSaasConfig,
};
export type { SaasRechargeTier, SaasConfig };

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const authHeader = await getClientAuthHeader();
  if (authHeader) {
    headers.Authorization = authHeader;
  }
  return headers;
}

export interface AdminStoreItem {
  id: string;
  userId: string;
  username: string;
  businessName: string;
  category: string;
  country: string;
  whatsappNumber: string;
  email: string;
  balance: number;
  isDisabled: boolean;
  disabledReason?: string;
  suspensionReason?: string | null;
  adminNotes?: string;
  showMiWebModule?: boolean;
  moduleMayoristas?: boolean;
  moduleAsesores?: boolean;
  planName: string;
  billingCycle?: string;
  planExpiryDate?: string;
  planIsActive?: boolean;
  paymentProvider?: string;
  mpPreapprovalId?: string | null;
  mpStatus?: string | null;
  autoRenew?: boolean;
  productLimit?: number | null;
  productCount: number;
  orderCount: number;
  createdAt: string;
  onboardingProfile?: {
    salesChannels: string[];
    dailyOrdersRange: string;
    businessModel: string;
    catalogSizeRange: string;
    monthlyAdSpendRange: string;
    acquisitionSource: string;
    acquisitionOtherDetail?: string;
    whatsappOnboardingOptIn: boolean;
    completedAt?: string | null;
  } | null;
}

export const ONBOARDING_ACQUISITION_LABELS: Record<string, string> = {
  google: 'Buscando en Google',
  meta_ads: 'Anuncio en Instagram o Facebook',
  redes_sociales: 'Redes sociales (IG, TikTok, YT)',
  amigo_conocido: 'Recomendación de amigo o conocido',
  visita_tienda: 'Visita presencial en tienda',
  influencer_creador: 'Influencer o creador',
  agencia_empresa: 'Empresa o agencia',
  otro: 'Otro',
};

export const ONBOARDING_MODEL_LABELS: Record<string, string> = {
  mayorista: 'Vende por mayor',
  marca_propia: 'Marca propia',
  importo_revendo: 'Importa o revende',
  servicios: 'Ofrece servicios',
};

export const ONBOARDING_CHANNEL_LABELS: Record<string, string> = {
  gamarra_ropa: 'Tienda en Gamarra',
  mayorista_otra_zona: 'Mayorista otra zona',
  minorista: 'Tienda minorista',
  online: 'Vende online',
  todavia_no: 'Todavía no vende',
};

export const ONBOARDING_ORDERS_LABELS: Record<string, string> = {
  todavia_no: 'Todavía no vende',
  '1_2': '1 o 2 pedidos/día',
  '3_10': '3 a 10 pedidos/día',
  '10_20': '10 a 20 pedidos/día',
  '20_50': '20 a 50 pedidos/día',
  mas_50: 'Más de 50 pedidos/día',
};

export const ONBOARDING_CATALOG_LABELS: Record<string, string> = {
  hasta_10: 'Hasta 10 variantes',
  '10_20': '10 a 20 variantes',
  '20_50': '20 a 50 variantes',
  '50_200': '50 a 200 variantes',
  mas_200: 'Más de 200 variantes',
};

export const ONBOARDING_AD_SPEND_LABELS: Record<string, string> = {
  no_invierto: 'No invierte en anuncios',
  menos_1500: 'Menos de S/ 1,500/mes',
  '1500_3000': 'S/ 1,500 – S/ 3,000/mes',
  '3000_6000': 'S/ 3,000 – S/ 6,000/mes',
  mas_6000: 'Más de S/ 6,000/mes',
};

export const CLIENT_SELF_DISABLE_REASON = 'Tienda pausada temporalmente';

export function isClientDisabledStore(
  store:
    | {
        isDisabled?: boolean | null;
        disabledReason?: string | null;
        suspensionReason?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!store?.isDisabled) return false;
  if (store.suspensionReason) {
    return store.suspensionReason === 'owner_pause';
  }
  return (
    String(store?.disabledReason || '').trim().toLowerCase() ===
    CLIENT_SELF_DISABLE_REASON.toLowerCase()
  );
}

export function isAdminSuspendedStore(
  store:
    | {
        isDisabled?: boolean | null;
        disabledReason?: string | null;
        suspensionReason?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!store?.isDisabled) return false;
  if (store.suspensionReason) {
    return (
      store.suspensionReason === 'admin_suspension' ||
      store.suspensionReason === 'admin_deleted'
    );
  }
  return !isClientDisabledStore(store);
}

export interface AdminPlanItem {
  id: string;
  planKey: string;
  name: string;
  maxProducts: string;
  productLimit?: number | null;
  storeLimit?: number | null;
  badgeBg: string;
  badgeText: string;
  monthlyRatePEN: number;
  trimestralMonthlyRatePEN: number;
  trimestralTotalPricePEN: number;
  trimestralOriginalPricePEN: number;
  trimestralDiscountPercent: number;
  anualMonthlyRatePEN: number;
  anualTotalPricePEN: number;
  anualOriginalPricePEN: number;
  anualDiscountPercent: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface AdminContentCategory {
  id: string;
  slug: string;
  name: string;
  sortOrder?: number;
}

export interface AdminAnnouncementRecipient {
  storeId: string;
  storeName?: string;
  storeUsername?: string;
}

export interface AdminNewsItem {
  id: string;
  badge: string;
  version?: string | null;
  dateStr: string;
  title: string;
  description: string;
  isPublished: boolean;
  authorId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminAnnouncementItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  ctaUrl?: string | null;
  isGlobal?: boolean;
  recipients?: AdminAnnouncementRecipient[];
  isPublished: boolean;
  authorId?: string | null;
  storeId?: string | null;
  storeName?: string;
  storeUsername?: string;
  dateStr: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminBlogPost {
  id: string;
  slug: string;
  title: string;
  content: string;
  coverImageUrl?: string | null;
  categoryId: string;
  category: string;
  authorId?: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminTutorialItem {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  category: string;
  videoUrl: string;
  authorId?: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminAuditLogItem {
  id: string;
  adminUserId?: string;
  adminEmail?: string | null;
  adminName?: string | null;
  action: string;
  targetEntity: string;
  targetId?: string;
  targetName?: string;
  details?: any;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

export interface AdminFeedbackItem {
  id: string;
  storeId?: string;
  userId?: string;
  message: string;
  createdAt: string;
  storeName?: string;
  storeUsername?: string;
  storeEmail?: string;
  storeWhatsapp?: string;
}

export interface AdminStoreInsight {
  modules: {
    showMiWebModule: boolean;
    moduleMayoristas: boolean;
    moduleAsesores: boolean;
  };
  chatbot: {
    connectionStatus: string;
    connectedPhone: string | null;
    evolutionInstanceName: string | null;
    isEnabled: boolean;
    sellerActive: boolean;
  } | null;
  orderStats: {
    totalOrders: number;
    totalSales: number;
    lastOrderAt: string | null;
  };
}

export interface ExpiringSubAlert {
  storeId: string;
  username: string;
  businessName: string;
  whatsappNumber: string;
  email: string;
  planName: string;
  billingCycle: string;
  planExpiryDate: string;
  daysRemaining: number;
}

export interface SaaSMetrics {
  totalStores: number;
  activeStores: number;
  disabledStores: number;
  pausedStores?: number;
  totalCirculatingBalance: number;
  activeSubs: number;
  freeSubs: number;
  inicialSubs: number;
  commercialSubs: number;
  premiumSubs: number;
  paidSubs: number;
  conversionRate: number;
  pendingRecharges: number;
  totalNews: number;
  revenueThisMonth: number;
  revenueLastMonth: number;
  revenueLast30Days: number;
  revenueTotal: number;
  planSalesThisMonth: number;
  bonusesGrantedTotal: number;
  newStoresThisWeek: number;
  newStoresThisMonth: number;
  storesWithoutProducts: number;
  expiringSoonSubs: ExpiringSubAlert[];
  expiredSubs: ExpiringSubAlert[];
  monthlySeries?: Array<{
    monthKey: string;
    label: string;
    revenue: number;
    planSales: number;
    newStores: number;
  }>;
  waConnected?: number;
  waWaitingQr?: number;
  onboardingMetrics?: {
    totalProfiles: number;
    completedProfiles: number;
    whatsappOptInCount: number;
    acquisitionBreakdown: Array<{ source: string; count: number }>;
    otherAcquisitionDetails: Array<{ detail: string; storeName?: string; createdAt: string }>;
    businessModels: Array<{ model: string; count: number }>;
    dailyOrdersBreakdown: Array<{ range: string; count: number }>;
  };
}



export interface AdminBusinessCategory {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

export interface AdminUserItem {
  id: string;
  email: string;
  fullName?: string | null;
  role: 'user' | 'admin' | 'superadmin';
  isActive: boolean;
  createdAt: string;
  stores: { id: string; username: string; businessName: string }[];
}

export const EMPTY_SAAS_METRICS: SaaSMetrics = {
  totalStores: 0,
  activeStores: 0,
  disabledStores: 0,
  pausedStores: 0,
  totalCirculatingBalance: 0,
  activeSubs: 0,
  freeSubs: 0,
  inicialSubs: 0,
  commercialSubs: 0,
  premiumSubs: 0,
  paidSubs: 0,
  conversionRate: 0,
  pendingRecharges: 0,
  totalNews: 0,
  revenueThisMonth: 0,
  revenueLastMonth: 0,
  revenueLast30Days: 0,
  revenueTotal: 0,
  planSalesThisMonth: 0,
  bonusesGrantedTotal: 0,
  newStoresThisWeek: 0,
  newStoresThisMonth: 0,
  storesWithoutProducts: 0,
  expiringSoonSubs: [],
  expiredSubs: [],
  monthlySeries: [],
  waConnected: 0,
  waWaitingQr: 0,
  onboardingMetrics: {
    totalProfiles: 0,
    completedProfiles: 0,
    whatsappOptInCount: 0,
    acquisitionBreakdown: [],
    otherAcquisitionDetails: [],
    businessModels: [],
    dailyOrdersBreakdown: [],
  },
};

// ----------------------------------------------------------------------------
// MÉTRICAS GLOBALES DEL SAAS
// ----------------------------------------------------------------------------

export async function fetchSaaSMetrics(): Promise<SaaSMetrics> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/metrics', {
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json.metrics) {
        return { ...EMPTY_SAAS_METRICS, ...json.metrics };
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/admin/metrics, using Supabase fallback:', err);
  }

  try {
    const { data: stores } = await supabase
      .from('stores')
      .select('id, balance, isDisabled, disabledReason, suspensionReason')
      .is('deletedAt', null);

    const totalStores = stores?.length || 0;
    const activeStores = stores?.filter((s) => !s.isDisabled).length || 0;
    const disabledStores = stores?.filter((s) => isAdminSuspendedStore(s)).length || 0;
    const pausedStores = stores?.filter((s) => isClientDisabledStore(s)).length || 0;
    const totalCirculatingBalance = stores?.reduce((acc, s) => acc + (Number(s.balance) || 0), 0) || 0;

    const { data: subs } = await supabase
      .from('subscriptions')
      .select('planConfigId, planIsActive, plans(planKey)');

    const activeSubs = subs?.filter((s: any) => s.planIsActive).length || 0;
    const getKey = (s: any) => {
      const rel = Array.isArray(s.plans) ? s.plans[0] : s.plans;
      return String(rel?.planKey || String(s.planConfigId || '').replace(/^plan_/, '')).toLowerCase();
    };
    const inicialSubs = subs?.filter((s: any) => getKey(s) === 'inicial' && s.planIsActive).length || 0;
    const commercialSubs = subs?.filter((s: any) => getKey(s) === 'comercial' && s.planIsActive).length || 0;
    const premiumSubs = subs?.filter((s: any) => getKey(s) === 'premium' && s.planIsActive).length || 0;

    const { data: pendingTxs } = await supabase
      .from('balance_transactions')
      .select('id')
      .eq('status', 'pendiente_verificacion');

    const pendingRecharges = pendingTxs?.length || 0;
    const { data: news } = await supabase.from('news').select('id');
    const totalNews = news?.length || 0;

    return {
      ...EMPTY_SAAS_METRICS,
      totalStores,
      activeStores,
      disabledStores,
      pausedStores,
      totalCirculatingBalance,
      activeSubs,
      inicialSubs,
      commercialSubs,
      premiumSubs,
      paidSubs: inicialSubs + commercialSubs + premiumSubs,
      pendingRecharges,
      totalNews,
    };
  } catch (err) {
    console.warn('Error fetching SaaS metrics:', err);
    return { ...EMPTY_SAAS_METRICS };
  }
}

// ----------------------------------------------------------------------------
// GESTIÓN DE EMPRESAS / TIENDAS
// ----------------------------------------------------------------------------

export async function fetchAllStoresForAdmin(
  searchQuery: string = '',
  statusFilter: string = 'todas',
  planFilter: string = 'todos'
): Promise<AdminStoreItem[]> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const params = new URLSearchParams({
        filter: statusFilter || 'todas',
        plan: planFilter || 'todos',
      });
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const res = await fetch(`/api/admin/stores?${params.toString()}`, {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.stores)) {
          return json.stores;
        }
      }
    } catch (apiErr) {
      console.warn('Error llamando /api/admin/stores, usando fallback Supabase:', apiErr);
    }

    let query = supabase
      .from('stores')
      .select(`
        id,
        userId,
        username,
        businessName,
        category,
        country,
        whatsappNumber,
        email,
        balance,
        isDisabled,
        disabledReason,
        suspensionReason,
        adminNotes,
        createdAt,
        subscriptions(billingCycle, planExpiryDate, planIsActive, isCancelled, planConfigId, plans(planKey, name, productLimit)),
        products(count),
        orders(count)
      `)
      .order('createdAt', { ascending: false });

    query = query.is('deletedAt', null);

    if (statusFilter === 'activas') {
      query = query.eq('isDisabled', false);
    } else if (statusFilter === 'inactivas' || statusFilter === 'deshabilitadas') {
      query = query.eq('isDisabled', true);
    }

    const { data, error } = await query;
    if (error || !data) {
      console.warn('Error fetching admin stores:', error);
      return [];
    }

    const { data: plansData } = await supabase.from('plans').select('planKey, productLimit');
    const plansLimitMap: Record<string, number | null> = {};
    if (plansData) {
      plansData.forEach((p: any) => {
        if (p?.planKey) {
          plansLimitMap[String(p.planKey).toLowerCase()] = p.productLimit ?? null;
        }
      });
    }

    let items: AdminStoreItem[] = data.map((st: any) => {
      const sub = Array.isArray(st.subscriptions) ? st.subscriptions[0] : st.subscriptions;
      const planRel = Array.isArray(sub?.plans) ? sub.plans[0] : sub?.plans;
      const rawKey = String(
        planRel?.planKey || String(sub?.planConfigId || 'plan_gratuito').replace(/^plan_/, '')
      ).toLowerCase();
      const isFree =
        rawKey === 'gratuito' ||
        !sub ||
        sub?.isCancelled ||
        sub?.planIsActive === false;
      const planKey = isFree ? 'gratuito' : rawKey;
      const rawPlanName = `PLAN_${planKey.toUpperCase()}`;

      const hasPlanConfig = Object.prototype.hasOwnProperty.call(plansLimitMap, planKey);
      const resolvedLimit = hasPlanConfig
        ? plansLimitMap[planKey]
        : (planKey === 'premium' ? null : (planKey === 'comercial' ? 100 : (planKey === 'inicial' ? 50 : 25)));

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
        isDisabled: st.isDisabled ?? false,
        disabledReason: st.disabledReason || '',
        suspensionReason: st.suspensionReason || null,
        adminNotes: st.adminNotes || '',
        planName: rawPlanName,
        billingCycle: sub?.billingCycle || 'mensual',
        planExpiryDate: isFree ? '' : (sub?.planExpiryDate || ''),
        planIsActive: sub?.planIsActive ?? true,
        productLimit: resolvedLimit,
        productCount: Number(st.products?.[0]?.count ?? 0),
        orderCount: Number(st.orders?.[0]?.count ?? 0),
        createdAt: st.createdAt ? new Date(st.createdAt).toLocaleDateString('es-PE') : '',
      };
    });

    if (statusFilter === 'inactivas') {
      items = items.filter((st) => isAdminSuspendedStore(st));
    } else if (statusFilter === 'deshabilitadas') {
      items = items.filter((st) => isClientDisabledStore(st));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      items = items.filter(
        (st) =>
          st.username.toLowerCase().includes(q) ||
          st.businessName.toLowerCase().includes(q) ||
          st.email.toLowerCase().includes(q) ||
          st.whatsappNumber.includes(q)
      );
    }

    return items;
  } catch (err) {
    console.warn('Error in fetchAllStoresForAdmin:', err);
    return [];
  }
}

// Desactivar / Activar Tienda vía API rápida en el servidor (fallback RPC)
export async function toggleStoreStatus(
  storeId: string,
  newDisabledState: boolean,
  reason?: string,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/stores/toggle', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ storeId, isDisabled: newDisabledState, reason: reason || '' }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return { success: true };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_toggle_store', {
      p_store_id: storeId,
      p_disabled: newDisabledState,
      p_reason: reason || '',
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al cambiar estado' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al cambiar estado' };
  }
}

// Eliminar Tienda por SuperAdmin vía API interna del servidor y RPC (Eliminación Total en Cascada)
export async function deleteStoreByAdmin(
  storeId: string,
  storeUsername: string,
  _adminUserId?: string
): Promise<{
  success: boolean;
  userDeleted?: boolean;
  storageDeletedCount?: number;
  evolutionInstancesDeleted?: number;
  error?: string;
}> {
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;

    const clearLocalKeys = () => {
      clearPrefetchedStoreCache();
      if (typeof window !== 'undefined') {
        const cleanSlug = storeUsername.toLowerCase().trim();
        const keysToRemove = [
          'lidini_store_' + cleanSlug,
          'lidini_products_' + cleanSlug,
          'lidini_categories_' + cleanSlug,
          'lidini_transactions_' + cleanSlug,
          'lidini_orders_' + cleanSlug,
          'lidini_sub_' + cleanSlug,
          'lidini_order_fields_' + cleanSlug,
          'lidini_payment_methods_' + cleanSlug,
          'lidini_coupons_' + cleanSlug,
          'lidini_min_order_' + cleanSlug,
          'lidini_schedule_' + cleanSlug,
          'lidini_feedbacks_' + cleanSlug,
          'lidini_alias_' + cleanSlug,
          'lidini_news_seen_' + cleanSlug,
        ];
        keysToRemove.forEach((key) => localStorage.removeItem(key));
      }
    };

    const headers = await getAdminAuthHeaders();

    // 1. Intentar primero con la API dedicada del servidor (elimina tienda, catálogo, pedidos, imágenes R2 y cuenta de usuario en Supabase Auth y PostgreSQL)
    let shouldTryRpcFallback = false;
    try {
      const res = await fetch('/api/admin/stores/delete', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          storeId,
          hardDelete: true,
          userAgent,
        }),
      });

      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        clearLocalKeys();
        return {
          success: true,
          userDeleted: Boolean(json.userDeleted),
          storageDeletedCount: Number(json.storageDeletedCount) || 0,
          evolutionInstancesDeleted: Number(json.evolutionInstancesDeleted) || 0,
        };
      }

      if (res.status === 404 || res.status >= 502) {
        shouldTryRpcFallback = true;
      } else if (json?.error) {
        // Si falló autenticación en cookies/API o error de servidor, probar fallback RPC solo tras recolectar imágenes
        if (res.status === 401) {
          shouldTryRpcFallback = true;
        } else {
          return { success: false, error: json.error };
        }
      } else {
        shouldTryRpcFallback = true;
      }
    } catch (apiErr) {
      console.warn('Error llamando /api/admin/stores/delete, probando fallback RPC:', apiErr);
      shouldTryRpcFallback = true;
    }

    if (!shouldTryRpcFallback) {
      return { success: false, error: 'Error al eliminar tienda' };
    }

    // 2. Fallback a RPC admin_delete_store (recolectando antes las URLs de imágenes para no dejarlas huérfanas en R2)
    const pendingMediaUrls: string[] = [];
    try {
      const [{ data: stRow }, { data: prodRows }, { data: txRows }, { data: chatConvRows }] = await Promise.all([
        supabase.from('stores').select('logoUrl, bannerUrl, mobileBannerUrl').eq('id', storeId).maybeSingle(),
        supabase.from('products').select('images').eq('storeId', storeId),
        supabase.from('balance_transactions').select('receiptUrl').eq('storeId', storeId),
        supabase.from('chatbot_conversations').select('id').eq('storeId', storeId),
      ]);
      if (stRow?.logoUrl) pendingMediaUrls.push(stRow.logoUrl);
      if (stRow?.bannerUrl) pendingMediaUrls.push(stRow.bannerUrl);
      if (stRow?.mobileBannerUrl) pendingMediaUrls.push(stRow.mobileBannerUrl);
      for (const p of prodRows || []) {
        for (const img of p.images || []) {
          if (img) pendingMediaUrls.push(img);
        }
      }
      for (const t of txRows || []) {
        if (t.receiptUrl) pendingMediaUrls.push(t.receiptUrl);
      }
      const convIds = (chatConvRows || []).map((c: any) => c.id).filter(Boolean);
      if (convIds.length > 0) {
        const { data: chatMsgRows } = await supabase
          .from('chatbot_messages')
          .select('mediaUrl')
          .in('conversationId', convIds)
          .not('mediaUrl', 'is', null);
        for (const cm of chatMsgRows || []) {
          if (cm.mediaUrl) pendingMediaUrls.push(cm.mediaUrl);
        }
      }
    } catch {}

    const { data, error } = await supabase.rpc('admin_delete_store', {
      p_store_id: storeId,
      p_hard_delete: true,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al eliminar tienda' };
    }

    let storageDeletedCount = 0;
    if (pendingMediaUrls.length > 0) {
      const uniqueUrls = Array.from(new Set(pendingMediaUrls));
      const delResults = await Promise.allSettled(uniqueUrls.map((u) => deleteImageFromR2(u)));
      for (const r of delResults) {
        if (r.status === 'fulfilled' && r.value) storageDeletedCount += 1;
      }
    }

    clearLocalKeys();
    return {
      success: true,
      userDeleted: Boolean(data?.userDeleted),
      storageDeletedCount,
      evolutionInstancesDeleted: 0,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar tienda' };
  }
}

// ----------------------------------------------------------------------------
// AGREGAR O AJUSTAR SALDO MANUALMENTE A UNA EMPRESA
// ----------------------------------------------------------------------------

export async function adjustStoreBalance(
  storeId: string,
  mode: 'credit' | 'debit',
  amount: number,
  bonusAmount: number = 0,
  reason: string
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/balance', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ storeId, mode, amount, bonusAmount, reason }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, newBalance: Number(json.newBalance) };
    }
    if (res.status < 500 && json?.error) {
      return { success: false, error: json.error };
    }
  } catch (err) {
    console.warn('Error llamando /api/admin/stores/balance:', err);
  }

  if (mode === 'credit') {
    return addManualBalanceToStore(storeId, '', amount, bonusAmount, reason);
  }
  return { success: false, error: 'No se pudo procesar el ajuste de saldo' };
}

export async function addManualBalanceToStore(
  storeId: string,
  _storeUsername: string,
  amount: number,
  bonusAmount: number = 0,
  reason: string,
  _adminUserId?: string
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/stores/balance', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ storeId, mode: 'credit', amount, bonusAmount, reason }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return { success: true, newBalance: Number(json.newBalance) };
      }
      if (res.status < 500 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_add_balance', {
      p_store_id: storeId,
      p_amount: amount,
      p_bonus: bonusAmount,
      p_reason: reason,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al agregar saldo' };
    }

    return { success: true, newBalance: Number(data.newBalance) };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al agregar saldo' };
  }
}

export async function fetchStoreFinancialHistory(storeId: string): Promise<{
  transactions: any[];
  subscription: any | null;
  insight?: AdminStoreInsight | null;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/stores/${encodeURIComponent(storeId)}/history`, {
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) {
        return {
          transactions: json.transactions || [],
          subscription: json.subscription || null,
          insight: json.insight || null,
        };
      }
    }
  } catch (err) {
    console.warn('Error fetching store history:', err);
  }
  return { transactions: [], subscription: null, insight: null };
}

export async function updateStoreAdminNotes(
  storeId: string,
  adminNotes: string
): Promise<{ success: boolean; adminNotes?: string; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/notes', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ storeId, adminNotes }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, adminNotes: json.adminNotes || '' };
    }
    return { success: false, error: json?.error || 'Error al guardar notas' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar notas' };
  }
}

export async function updateStoreSubscription(
  storeId: string,
  payload: {
    planName: string;
    billingCycle: string;
    planExpiryDate?: string | null;
    planIsActive: boolean;
    reason?: string;
  }
): Promise<{ success: boolean; subscription?: any; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/subscription', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ storeId, ...payload }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, subscription: json.subscription };
    }
    return { success: false, error: json?.error || 'Error al modificar suscripción' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al modificar suscripción' };
  }
}

// ----------------------------------------------------------------------------
// RECARGAS Y COMPROBANTES DE PAGO DE USUARIOS
// ----------------------------------------------------------------------------

export async function fetchAllRechargeTransactions(
  statusFilter: string = 'todas'
): Promise<any[]> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const params = new URLSearchParams({ filter: statusFilter || 'todas' });
      const res = await fetch(`/api/admin/recharges?${params.toString()}`, {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.recharges)) {
          return json.recharges;
        }
      }
    } catch (apiErr) {
      console.warn('Error llamando /api/admin/recharges, usando fallback Supabase:', apiErr);
    }

    let query = supabase
      .from('balance_transactions')
      .select(`
        *,
        stores(username, businessName, email)
      `)
      .order('createdAt', { ascending: false });

    if (statusFilter === 'pendientes') {
      query = query.eq('status', 'pendiente_verificacion');
    } else if (statusFilter === 'completados') {
      query = query.eq('status', 'completado');
    } else if (statusFilter === 'rechazados') {
      query = query.eq('status', 'rechazado');
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return data.map((t: any) => ({
      ...t,
      storeName: t.stores?.businessName || t.stores?.username || 'Empresa',
      storeUsername: t.stores?.username || '',
      storeEmail: t.stores?.email || '',
    }));
  } catch (err) {
    console.warn('Error fetching recharge transactions:', err);
    return [];
  }
}

export async function reviewRechargeTransaction(
  txId: string,
  newStatus: 'completado' | 'rechazado',
  adminNotes?: string,
  _adminUserId?: string,
  badge?: string
): Promise<{ success: boolean; error?: string; newsId?: string }> {
  // 1. Intentar endpoint directo del backend en el servidor
  try {
    const headers = await getAdminAuthHeaders();
    const srvRes = await fetch('/api/admin/recharges/review', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        txId,
        newStatus,
        adminNotes: adminNotes || '',
        badge: badge || 'AVISO',
      }),
    });
    if (srvRes.ok) {
      const srvJson = await srvRes.json();
      if (srvJson.success) {
        return { success: true, newsId: srvJson.newsId };
      }
    }
  } catch (apiErr) {
    console.warn('Error llamando /api/admin/recharges/review, intentando RPC:', apiErr);
  }

  // 2. Invocar RPC admin_review_recharge en Supabase
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_review_recharge', {
      p_tx_id: txId,
      p_approve: newStatus === 'completado',
      p_notes: adminNotes || '',
      p_user_agent: userAgent,
      p_badge: badge || 'AVISO',
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al procesar recarga' };
    }

    return { success: true, newsId: data?.newsId };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al procesar recarga' };
  }
}

// ----------------------------------------------------------------------------
// GESTIÓN DE PLANES DEL SAAS (plans)
// ----------------------------------------------------------------------------

export async function fetchSaaSPlans(): Promise<AdminPlanItem[]> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/plans', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.plans)) {
          return json.plans;
        }
      }
    } catch {}

    const { data, error } = await supabase
      .from('plans')
      .select('*')
      .order('sortOrder', { ascending: true });

    if (!error && data && data.length > 0) {
      return data.map((p: any) => {
        const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
        const anualTotal = Number(p.anualTotalPricePEN) || 0;
        const key = String(p.planKey || '').toLowerCase();
        const canonicalName =
          key === 'premium'
            ? 'PLAN PREMIUM'
            : key === 'comercial'
            ? 'PLAN COMERCIAL'
            : key === 'inicial'
            ? 'PLAN INICIAL'
            : 'PLAN GRATUITO';
        const canonicalBadgeBg =
          key === 'premium'
            ? 'bg-[#a855f7]'
            : key === 'comercial'
            ? 'bg-[#ff7b72]'
            : key === 'gratuito'
            ? 'bg-emerald-100'
            : 'bg-[#86efac]';
        const canonicalBadgeText =
          key === 'premium' || key === 'comercial'
            ? 'text-white'
            : key === 'gratuito'
            ? 'text-emerald-800'
            : 'text-slate-800';
        return {
          id: p.id,
          planKey: p.planKey,
          name: canonicalName,
          maxProducts: p.productLimit ? `Hasta ${p.productLimit} productos.` : 'Sin límite.',
          productLimit: p.productLimit ?? null,
          storeLimit: p.storeLimit ?? null,
          badgeBg: canonicalBadgeBg,
          badgeText: canonicalBadgeText,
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
  } catch (err) {
    console.warn('Error fetching SaaS plans from database:', err);
  }

  return [];
}

export async function updateSaaSPlan(
  planId: string,
  updated: Partial<AdminPlanItem>,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/plans/update', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ planId, planData: updated }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return { success: true };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_update_plan', {
      p_plan_id: planId,
      p_plan_data: updated,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al actualizar plan' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar plan' };
  }
}

// ----------------------------------------------------------------------------
// ENVIAR / ADMINISTRAR NOVEDADES (news) VÍA API RÁPIDA EN EL SERVIDOR
// ----------------------------------------------------------------------------

let adminNewsBundleInFlight: Promise<{ news: AdminNewsItem[]; badges: string[] } | null> | null = null;
let cachedAdminNewsBadges: { badges: string[]; expiresAt: number } | null = null;

async function fetchAdminNewsBundle(): Promise<{ news: AdminNewsItem[]; badges: string[] } | null> {
  if (adminNewsBundleInFlight) return adminNewsBundleInFlight;

  const run = (async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/news', {
        credentials: 'include',
        cache: 'no-cache',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.news)) {
          const badges = Array.isArray(json.badges) && json.badges.length > 0 ? json.badges : DEFAULT_NEWS_BADGES;
          cachedAdminNewsBadges = { badges, expiresAt: Date.now() + 10_000 };
          return { news: json.news as AdminNewsItem[], badges };
        }
      }
    } catch {}
    return null;
  })();

  adminNewsBundleInFlight = run;
  try {
    return await run;
  } finally {
    if (adminNewsBundleInFlight === run) adminNewsBundleInFlight = null;
  }
}

export async function fetchNewsBadgesFromDB(): Promise<string[]> {
  if (cachedAdminNewsBadges && cachedAdminNewsBadges.expiresAt > Date.now()) {
    return cachedAdminNewsBadges.badges;
  }

  const bundle = await fetchAdminNewsBundle();
  if (bundle?.badges?.length) {
    return bundle.badges;
  }

  try {
    const { data, error } = await supabase.rpc('get_news_badges');
    if (!error && Array.isArray(data) && data.length > 0) {
      return data;
    }
    const { data: newsData } = await supabase.from('news').select('badge');
    if (newsData && newsData.length > 0) {
      const distinctBadges = Array.from(new Set(newsData.map((n: any) => n.badge).filter(Boolean)));
      return Array.from(new Set([...DEFAULT_NEWS_BADGES, ...distinctBadges]));
    }
    return DEFAULT_NEWS_BADGES;
  } catch (err) {
    console.warn('Error fetching news badges from DB:', err);
    return DEFAULT_NEWS_BADGES;
  }
}

export async function fetchAdminNews(): Promise<AdminNewsItem[]> {
  const bundle = await fetchAdminNewsBundle();
  if (bundle) {
    return bundle.news;
  }

  try {
    const { data, error } = await supabase
      .from('news')
      .select('*')
      .order('createdAt', { ascending: false });

    if (error || !data) return [];
    return data.map((n: any) => ({
      id: n.id,
      badge: n.badge || 'NUEVO',
      version: n.version ?? null,
      dateStr: n.dateStr || (n.createdAt ? new Date(n.createdAt).toLocaleDateString('es-PE') : ''),
      title: n.title,
      description: n.description,
      isPublished: n.isPublished ?? true,
      authorId: n.authorId,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    }));
  } catch (err) {
    console.warn('Error fetching admin news:', err);
    return [];
  }
}

export async function createAdminNews(
  newsData: {
    badge: string;
    version?: string | null;
    title: string;
    description: string;
    dateStr?: string;
    isPublished?: boolean;
  },
  _adminUserId?: string
): Promise<{ success: boolean; news?: AdminNewsItem; error?: string }> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/news', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          badge: newsData.badge || 'NUEVO',
          version: newsData.version || null,
          title: newsData.title.trim(),
          description: newsData.description.trim(),
          isPublished: newsData.isPublished ?? true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.news) {
        cachedAdminNewsBadges = null;
        return { success: true, news: json.news };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_save_news', {
      p_news_id: null,
      p_badge: newsData.badge || 'NUEVO',
      p_title: newsData.title.trim(),
      p_description: newsData.description.trim(),
      p_is_published: newsData.isPublished ?? true,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al crear novedad' };
    }

    return {
      success: true,
      news: {
        id: data.id,
        badge: newsData.badge || 'NUEVO',
        version: newsData.version || null,
        title: newsData.title.trim(),
        description: newsData.description.trim(),
        dateStr: newsData.dateStr || new Date().toLocaleDateString('es-PE'),
        isPublished: newsData.isPublished ?? true,
        createdAt: new Date().toISOString(),
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear novedad' };
  }
}

export async function updateAdminNews(
  id: string,
  updated: Partial<AdminNewsItem>,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/news', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          id,
          badge: updated.badge || 'NUEVO',
          version: updated.version ?? null,
          title: updated.title?.trim() || '',
          description: updated.description?.trim() || '',
          isPublished: updated.isPublished ?? true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        cachedAdminNewsBadges = null;
        return { success: true };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_save_news', {
      p_news_id: id,
      p_badge: updated.badge || 'NUEVO',
      p_title: updated.title?.trim() || '',
      p_description: updated.description?.trim() || '',
      p_is_published: updated.isPublished ?? true,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al actualizar novedad' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar novedad' };
  }
}

export async function deleteAdminNews(
  id: string,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  // 1. Intentar eliminación mediante API directa del backend (si tiene éxito, evitar RPC duplicado)
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/news/delete', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ newsId: id }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      cachedAdminNewsBadges = null;
      return { success: true };
    }
    if (res.status >= 400 && res.status < 500 && res.status !== 404) {
      return {
        success: false,
        error:
          json?.error ||
          (res.status === 401 || res.status === 403
            ? 'No tienes permisos para eliminar este comunicado.'
            : 'No se pudo eliminar el comunicado.'),
      };
    }
  } catch (apiErr) {
    console.warn('Error llamando /api/admin/news/delete:', apiErr);
  }

  // 2. Fallback vía RPC de Supabase solo si la API no respondió o devolvió 404/5xx
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_delete_news', {
      p_news_id: id,
      p_user_agent: userAgent,
    });

    if (!error && data?.success) {
      cachedAdminNewsBadges = null;
      return { success: true };
    }
    if (error || data?.error) {
      return { success: false, error: error?.message || data?.error || 'No se pudo eliminar el comunicado.' };
    }
  } catch (rpcErr: any) {
    console.warn('Error en supabase.rpc admin_delete_news:', rpcErr);
    return { success: false, error: rpcErr?.message || 'No se pudo eliminar el comunicado.' };
  }

  return { success: false, error: 'No se pudo eliminar el comunicado.' };
}

// ----------------------------------------------------------------------------
// FEEDBACKS DE USUARIOS Y AUDITORÍA
// ----------------------------------------------------------------------------

export async function fetchAdminFeedbacks(): Promise<AdminFeedbackItem[]> {
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/feedbacks', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.feedbacks)) {
          return json.feedbacks;
        }
      }
    } catch {}

    const { data, error } = await supabase
      .from('feedbacks')
      .select('*, stores(businessName, username)')
      .order('createdAt', { ascending: false });

    if (error || !data) return [];
    return data.map((f: any) => ({
      id: f.id,
      storeId: f.storeId,
      userId: f.userId,
      message: f.message,
      createdAt: f.createdAt ? new Date(f.createdAt).toLocaleDateString('es-PE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }) : '',
      storeName: f.stores?.businessName || f.stores?.username || 'Tienda',
    }));
  } catch (err) {
    console.warn('Error fetching feedbacks:', err);
    return [];
  }
}

export async function deleteAdminFeedback(
  feedbackId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/feedbacks/${encodeURIComponent(feedbackId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return { success: false, error: json?.error || 'Error al eliminar feedback' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar feedback' };
  }
}

export async function bulkToggleStoresStatus(
  storeIds: string[],
  isDisabled: boolean,
  reason?: string
): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/bulk-toggle', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ storeIds, isDisabled, reason: reason || '' }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, count: Number(json.count) || storeIds.length };
    }
    return { success: false, error: json?.error || 'Error en acción masiva' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error en acción masiva' };
  }
}

export async function sendAdminStoreNotice(payload: {
  storeIds: string[];
  badge?: string;
  title: string;
  description: string;
}): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/notify', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, count: Number(json.count) || payload.storeIds.length };
    }
    return { success: false, error: json?.error || 'Error al enviar aviso' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al enviar aviso' };
  }
}

export async function updateStoreModulesByAdmin(
  storeId: string,
  modules: {
    showMiWebModule?: boolean;
    moduleMayoristas?: boolean;
    moduleAsesores?: boolean;
  }
): Promise<{ success: boolean; store?: any; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/stores/modules', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ storeId, ...modules }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, store: json.store };
    }
    return { success: false, error: json?.error || 'Error al actualizar módulos' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar módulos' };
  }
}

// ----------------------------------------------------------------------------
// VERIFICACIÓN DE ROL ADMINISTRATIVO EN TIEMPO REAL
// ----------------------------------------------------------------------------

export async function checkIsAdmin(): Promise<{
  isAdmin: boolean;
  user: any;
  role?: string;
  email?: string;
}> {
  try {
    // 1. Verificación primaria en el servidor con cookies SSR (@supabase/ssr)
    // El servidor valida el token con supabase.auth.getUser() y consulta el rol directamente en PostgreSQL
    try {
      const authHeader = await getClientAuthHeader();
      const srvRes = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'Accept': 'application/json',
          ...(authHeader ? { 'Authorization': authHeader } : {}),
        },
      });
      if (srvRes.ok) {
        const srvData = await srvRes.json();
        if (srvData?.authenticated && srvData?.user) {
          return {
            isAdmin: Boolean(srvData.isAdmin),
            user: srvData.user,
            role: srvData.user.role,
            email: srvData.user.email,
          };
        }
      }
    } catch {
      // Continuar con verificación cliente si el endpoint no responde
    }

    // 2. Verificación cliente usando getUser() (valida token con Supabase, NO getSession())
    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) {
      return { isAdmin: false, user: null };
    }

    const userId = user.id;
    const email = user.email || '';

    // Probar RPC is_admin
    try {
      const { data: rpcResult, error: rpcErr } = await supabase.rpc('is_admin');
      if (!rpcErr && typeof rpcResult === 'boolean' && rpcResult === true) {
        const { data: userRow } = await supabase
          .from('users')
          .select('id, email, role, isActive')
          .eq('id', userId)
          .maybeSingle();

        return {
          isAdmin: true,
          user,
          role: userRow?.role || 'admin',
          email,
        };
      }
    } catch {
      // Continuar con consulta a tabla users
    }

    const { data: userRow } = await supabase
      .from('users')
      .select('id, email, role, isActive')
      .eq('id', userId)
      .maybeSingle();

    const role = userRow?.role?.toLowerCase();
    const isSuperOrAdmin = (role === 'admin' || role === 'superadmin') && userRow?.isActive !== false;

    return {
      isAdmin: Boolean(isSuperOrAdmin),
      user,
      role: role || 'user',
      email: userRow?.email || email,
    };
  } catch (err) {
    console.warn('Error in checkIsAdmin:', err);
    return { isAdmin: false, user: null };
  }
}

// ----------------------------------------------------------------------------
// VISOR DE AUDITORÍA (admin_audit_logs)
// ----------------------------------------------------------------------------

export async function fetchAdminAuditLogs(
  options: number | { limit?: number; q?: string; action?: string } = 120
): Promise<AdminAuditLogItem[]> {
  const limit = typeof options === 'number' ? options : options?.limit || 120;
  const q = typeof options === 'object' ? options?.q || '' : '';
  const action = typeof options === 'object' ? options?.action || '' : '';
  try {
    try {
      const headers = await getAdminAuthHeaders();
      const params = new URLSearchParams({ limit: String(limit) });
      if (q.trim()) params.set('q', q.trim());
      if (action && action !== 'todos') params.set('action', action);
      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.logs)) {
          return json.logs;
        }
      }
    } catch {}

    const { data, error } = await supabase
      .from('admin_audit_logs')
      .select('*')
      .order('createdAt', { ascending: false })
      .limit(limit);

    if (error || !data) {
      console.warn('Error fetching audit logs:', error);
      return [];
    }

    return data.map((log: any) => ({
      id: log.id,
      adminUserId: log.adminUserId,
      action: log.action,
      targetEntity: log.targetEntity,
      targetId: log.targetId,
      targetName: log.targetName,
      details: log.details,
      ip: log.ip,
      userAgent: log.userAgent,
      createdAt: log.createdAt,
    }));
  } catch (err) {
    console.warn('Error in fetchAdminAuditLogs:', err);
    return [];
  }
}

// ----------------------------------------------------------------------------
// CONFIGURACIÓN GLOBAL DEL SAAS, RUBROS Y EQUIPO ADMIN
// ----------------------------------------------------------------------------



export async function updateSaasConfig(
  config: Partial<SaasConfig>
): Promise<{ success: boolean; config?: SaasConfig; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/saas-config', {
      method: 'PUT',
      credentials: 'include',
      headers,
      body: JSON.stringify(config),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, config: json.config };
    }
    return { success: false, error: json?.error || 'Error al guardar configuración' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración' };
  }
}

export interface PlatformMercadoPagoConfigDTO {
  enabled: boolean;
  environment: 'production' | 'sandbox';
  publicKey: string;
  hasAccessToken: boolean;
  accessTokenPreview: string;
  hasWebhookSecret: boolean;
  webhookSecretPreview: string;
  collectorId: string | null;
  accountLabel: string;
  lastVerifiedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

export async function fetchPlatformMpConfig(): Promise<PlatformMercadoPagoConfigDTO | null> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/platform-mercadopago', {
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success && json.config) return json.config;
    }
  } catch (err) {
    console.warn('Error fetching platform Mercado Pago config:', err);
  }
  return null;
}

export async function savePlatformMpConfig(payload: {
  enabled?: boolean;
  environment?: 'production' | 'sandbox';
  publicKey?: string;
  accessToken?: string;
  webhookSecret?: string;
  clearAccessToken?: boolean;
  clearWebhookSecret?: boolean;
}): Promise<{ success: boolean; config?: PlatformMercadoPagoConfigDTO; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/platform-mercadopago', {
      method: 'PUT',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, config: json.config };
    }
    return {
      success: false,
      error: json?.error || 'No se pudieron guardar las credenciales de Mercado Pago',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error al guardar credenciales de Mercado Pago',
    };
  }
}

export async function testPlatformMpConfig(
  accessToken?: string
): Promise<{
  success: boolean;
  collectorId?: string;
  accountLabel?: string;
  siteId?: string;
  config?: PlatformMercadoPagoConfigDTO;
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/platform-mercadopago/test', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(accessToken ? { accessToken } : {}),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        collectorId: json.collectorId,
        accountLabel: json.accountLabel,
        siteId: json.siteId,
        config: json.config,
      };
    }
    return {
      success: false,
      config: json?.config,
      error: json?.error || 'No se pudo validar la conexión con Mercado Pago',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al validar Mercado Pago',
    };
  }
}

export async function fetchAdminRubros(): Promise<AdminBusinessCategory[]> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/rubros', {
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) return json.rubros || [];
    }
  } catch (err) {
    console.warn('Error fetching admin rubros:', err);
  }
  return [];
}

export async function saveAdminRubro(payload: {
  id?: string;
  name: string;
  sortOrder?: number;
  isActive?: boolean;
}): Promise<{ success: boolean; rubro?: AdminBusinessCategory; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/rubros', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, rubro: json.rubro };
    }
    return { success: false, error: json?.error || 'Error al guardar rubro' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar rubro' };
  }
}

export async function deleteAdminRubro(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/rubros/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return { success: false, error: json?.error || 'Error al eliminar rubro' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar rubro' };
  }
}

export async function fetchAdminUsers(
  roleFilter: 'admins' | 'users' | 'all' = 'admins',
  query: string = ''
): Promise<AdminUserItem[]> {
  try {
    const headers = await getAdminAuthHeaders();
    const params = new URLSearchParams({ role: roleFilter });
    if (query.trim()) params.set('q', query.trim());
    const res = await fetch(`/api/admin/users?${params.toString()}`, {
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) return json.users || [];
    }
  } catch (err) {
    console.warn('Error fetching admin users:', err);
  }
  return [];
}

export async function updateAdminUserRole(
  userId: string,
  payload: { role?: 'user' | 'admin' | 'superadmin'; isActive?: boolean }
): Promise<{ success: boolean; user?: AdminUserItem; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/users/role', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ userId, ...payload }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, user: json.user };
    }
    return { success: false, error: json?.error || 'Error al actualizar usuario' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar usuario' };
  }
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    let str = val === null || val === undefined ? '' : String(val);
    if (/^[=+@\t\r]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str))) {
      str = `'${str}`;
    }
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ----------------------------------------------------------------------------
// MANTENIMIENTO: AUDITORÍA R2 / FOTOS Y DATOS HUÉRFANOS EN BASE DE DATOS
// ----------------------------------------------------------------------------

export interface R2AndMediaAuditReport {
  mode: 'DRY_RUN' | 'EXECUTED';
  databaseConnected: boolean;
  r2Configured: boolean;
  bucketsScanned: string[];
  graceMinutes: number;
  checkExternalUrls: boolean;
  warnings: string[];
  summary: {
    totalDbMediaUrlsScanned: number;
    uniqueStorageKeysReferenced: number;
    r2ObjectsScanned: number;
    r2OrphanObjectsFound: number;
    r2BrokenObjectsFound: number;
    r2SkippedRecentGrace: number;
    r2ObjectsDeleted: number;
    localFilesScanned: number;
    localOrphanFilesFound: number;
    localBrokenFilesFound: number;
    localFilesDeleted: number;
    dbBrokenRefsFound: number;
    dbDuplicateImagesFound: number;
    dbRecordsCleaned: number;
    dbMediaEntriesRemoved: number;
  };
  samples: {
    r2OrphanKeys: Array<{ bucket: string; key: string; size: number; lastModified: string | null }>;
    r2BrokenKeys: Array<{ bucket: string; key: string; reason: string; size: number }>;
    localOrphanPaths: Array<{ path: string; size: number }>;
    localBrokenPaths: Array<{ path: string; reason: string }>;
    dbBrokenRefs: Array<{
      table: string;
      recordId: string;
      field: string;
      reason: string;
      sample: string;
    }>;
    dbDuplicateImageProducts: Array<{ productId: string; removedDuplicates: number }>;
  };
}

export interface DbOrphansAuditReport {
  mode: 'DRY_RUN' | 'EXECUTED';
  databaseConnected: boolean;
  protectedConfigurationTables: string[];
  options: {
    cleanSoftDeletedStores: boolean;
    cleanOrphanUsers: boolean;
    cleanAuthOrphanUsers: boolean;
  };
  warnings: string[];
  counts: {
    softDeletedStores: number;
    orphanStoresWithoutUser: number;
    orphanChatbotMessages: number;
    orphanChatbotConversations: number;
    orphanChatbotConfigs: number;
    orphanStoreVisits: number;
    orphanOrderItems: number;
    orphanOrders: number;
    orphanProductVariantOptions: number;
    orphanProductSkus: number;
    orphanProductVariants: number;
    orphanProducts: number;
    orphanCategories: number;
    orphanBrands: number;
    orphanTimeRanges: number;
    orphanDaySchedules: number;
    orphanSubscriptions: number;
    orphanBalanceTransactions: number;
    orphanShippingZones: number;
    orphanStorePaymentConfigs: number;
    orphanPromotions: number;
    orphanChatbotExtras: number;
    orphanStoreCustomers: number;
    orphanStoreNews: number;
    orphanFeedbacks: number;
    orphanPublicUsers: number;
    orphanAuthUsers: number;
    brokenFkProductsCategory: number;
    brokenFkOrderItemsProduct: number;
    brokenFkOrdersConversation: number;
    brokenFkOrdersPromotion: number;
    brokenFkTransactionsAdmin: number;
    brokenFkNewsAuthor: number;
    brokenFkFeedbacksUser: number;
    brokenFkAuditLogsAdmin: number;
    totalOrphanRows: number;
    totalBrokenFkFixes: number;
  };
  executed: {
    rowsDeleted: number;
    fkPointersRepaired: number;
    storageMediaDeleted: number;
    evolutionInstancesDeleted: number;
  };
  samples: {
    softDeletedStores: Array<{ id: string; username: string; businessName: string; deletedAt: string }>;
    orphanUsers: Array<{ id: string; email: string }>;
  };
}

export async function runAdminR2Audit(options: {
  dryRun: boolean;
  graceMinutes?: number;
  checkExternalUrls?: boolean;
}): Promise<{ success: boolean; report?: R2AndMediaAuditReport; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/maintenance/r2-audit', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(options),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.report) {
      return { success: true, report: json.report };
    }
    return { success: false, error: json?.error || 'Error al auditar R2 y fotos' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al auditar R2 y fotos' };
  }
}

export async function runAdminDbOrphansAudit(options: {
  dryRun: boolean;
  cleanSoftDeletedStores?: boolean;
  cleanOrphanUsers?: boolean;
  cleanAuthOrphanUsers?: boolean;
}): Promise<{ success: boolean; report?: DbOrphansAuditReport; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/maintenance/db-orphans-audit', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(options),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.report) {
      return { success: true, report: json.report };
    }
    return { success: false, error: json?.error || 'Error al auditar datos huérfanos en BD' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al auditar datos huérfanos en BD' };
  }
}

export interface AdminStoreMemberOwner {
  userId: string;
  email: string;
  fullName: string;
}

export interface AdminStoreMemberItem {
  id: string;
  storeId: string;
  userId?: string | null;
  grantedByUserId?: string | null;
  email: string;
  name: string;
  phone: string;
  role: 'Admin' | 'Usuario' | string;
  status: 'active' | 'pending' | string;
  isOwner: boolean;
  invitedAt?: string | null;
  acceptedAt?: string | null;
  createdAt?: string | null;
}

export async function fetchAdminStoreMembers(storeId: string): Promise<{
  success: boolean;
  owner?: AdminStoreMemberOwner;
  members: AdminStoreMemberItem[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/stores/${encodeURIComponent(storeId)}/members`, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        owner: json.owner,
        members: Array.isArray(json.members) ? json.members : [],
      };
    }
    return {
      success: false,
      members: [],
      error: json?.error || 'Error al cargar accesos de la tienda',
    };
  } catch (err: any) {
    return {
      success: false,
      members: [],
      error: err?.message || 'Error al cargar accesos de la tienda',
    };
  }
}

export async function grantAdminStoreMemberAccess(
  storeId: string,
  payload: {
    email: string;
    name?: string;
    phone?: string;
    role: 'Admin' | 'Usuario';
    status?: 'active' | 'pending';
  }
): Promise<{
  success: boolean;
  member?: AdminStoreMemberItem;
  members?: AdminStoreMemberItem[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/stores/${encodeURIComponent(storeId)}/members`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        email: payload.email.trim().toLowerCase(),
        ...(payload.name ? { name: payload.name.trim() } : {}),
        ...(payload.phone ? { phone: payload.phone.trim() } : {}),
        role: payload.role,
        status: payload.status || 'active',
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        member: json.member,
        members: Array.isArray(json.members) ? json.members : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo asignar el acceso a la tienda',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'No se pudo asignar el acceso a la tienda',
    };
  }
}

export async function revokeAdminStoreMemberAccess(
  storeId: string,
  memberId: string
): Promise<{
  success: boolean;
  members?: AdminStoreMemberItem[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(
      `/api/admin/stores/${encodeURIComponent(storeId)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers,
      }
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        members: Array.isArray(json.members) ? json.members : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo revocar el acceso del miembro',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'No se pudo revocar el acceso del miembro',
    };
  }
}

// ----------------------------------------------------------------------------
// ANUNCIOS Y NOTIFICACIONES (tabla separada admin_announcements)
// ----------------------------------------------------------------------------

export async function fetchAdminAnnouncements(): Promise<AdminAnnouncementItem[]> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/announcements', {
      credentials: 'include',
      cache: 'no-cache',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.announcements)) {
        return json.announcements;
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/admin/announcements:', err);
  }
  return [];
}

export async function saveAdminAnnouncement(payload: {
  id?: string;
  badge: string;
  title: string;
  description: string;
  ctaUrl?: string | null;
  isGlobal?: boolean;
  isPublished?: boolean;
  storeId?: string | null;
  storeIds?: string[];
}): Promise<{ success: boolean; announcement?: AdminAnnouncementItem; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.announcement) {
      return { success: true, announcement: json.announcement };
    }
    return { success: false, error: json?.error || 'Error al guardar anuncio' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar anuncio' };
  }
}

export async function deleteAdminAnnouncement(
  announcementId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/announcements/delete', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ announcementId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return { success: false, error: json?.error || 'Error al eliminar anuncio' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar anuncio' };
  }
}

// ----------------------------------------------------------------------------
// BLOG DEL SUPERADMINISTRADOR (tablas blog_posts y blog_categories)
// ----------------------------------------------------------------------------

export async function fetchAdminBlogData(): Promise<{
  posts: AdminBlogPost[];
  categories: AdminContentCategory[];
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/blog', {
      credentials: 'include',
      cache: 'no-cache',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) {
        return {
          posts: Array.isArray(json.posts) ? json.posts : [],
          categories: Array.isArray(json.categories) ? json.categories : [],
        };
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/admin/blog:', err);
  }
  return { posts: [], categories: [] };
}

export async function fetchAdminBlogPosts(): Promise<AdminBlogPost[]> {
  const data = await fetchAdminBlogData();
  return data.posts;
}

export async function saveAdminBlogPost(payload: {
  id?: string;
  title: string;
  content: string;
  coverImageUrl?: string | null;
  categoryId?: string | null;
  category?: string | null;
  isPublished?: boolean;
}): Promise<{ success: boolean; post?: AdminBlogPost; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/blog', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.post) {
      return { success: true, post: json.post };
    }
    return { success: false, error: json?.error || 'Error al guardar artículo' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar artículo' };
  }
}

export async function deleteAdminBlogPost(
  postId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/blog/delete', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ postId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return { success: false, error: json?.error || 'Error al eliminar artículo' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar artículo' };
  }
}

export async function saveAdminBlogCategory(payload: {
  id?: string;
  name: string;
  sortOrder?: number;
}): Promise<{
  success: boolean;
  category?: AdminContentCategory;
  categories?: AdminContentCategory[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/blog/categories', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.category) {
      return {
        success: true,
        category: json.category,
        categories: Array.isArray(json.categories) ? json.categories : undefined,
      };
    }
    return { success: false, error: json?.error || 'Error al guardar categoría' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar categoría' };
  }
}

export async function deleteAdminBlogCategory(categoryId: string): Promise<{
  success: boolean;
  categories?: AdminContentCategory[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/blog/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        categories: Array.isArray(json.categories) ? json.categories : undefined,
      };
    }
    return { success: false, error: json?.error || 'Error al eliminar categoría' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar categoría' };
  }
}

// ----------------------------------------------------------------------------
// TUTORIALES EN VIDEO DEL SUPERADMINISTRADOR (tablas tutorials y tutorial_categories)
// ----------------------------------------------------------------------------

export async function fetchAdminTutorialsData(): Promise<{
  tutorials: AdminTutorialItem[];
  categories: AdminContentCategory[];
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/tutorials', {
      credentials: 'include',
      cache: 'no-cache',
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) {
        return {
          tutorials: Array.isArray(json.tutorials) ? json.tutorials : [],
          categories: Array.isArray(json.categories) ? json.categories : [],
        };
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/admin/tutorials:', err);
  }
  return { tutorials: [], categories: [] };
}

export async function fetchAdminTutorials(): Promise<AdminTutorialItem[]> {
  const data = await fetchAdminTutorialsData();
  return data.tutorials;
}

export async function saveAdminTutorial(payload: {
  id?: string;
  title: string;
  description?: string | null;
  categoryId?: string | null;
  category?: string | null;
  videoUrl: string;
  isPublished?: boolean;
}): Promise<{ success: boolean; tutorial?: AdminTutorialItem; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/tutorials', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.tutorial) {
      return { success: true, tutorial: json.tutorial };
    }
    return { success: false, error: json?.error || 'Error al guardar tutorial' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar tutorial' };
  }
}

export async function deleteAdminTutorial(
  tutorialId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/tutorials/delete', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ tutorialId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return { success: false, error: json?.error || 'Error al eliminar tutorial' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar tutorial' };
  }
}

export async function saveAdminTutorialCategory(payload: {
  id?: string;
  name: string;
  sortOrder?: number;
}): Promise<{
  success: boolean;
  category?: AdminContentCategory;
  categories?: AdminContentCategory[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/admin/tutorials/categories', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.category) {
      return {
        success: true,
        category: json.category,
        categories: Array.isArray(json.categories) ? json.categories : undefined,
      };
    }
    return { success: false, error: json?.error || 'Error al guardar categoría' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar categoría' };
  }
}

export async function deleteAdminTutorialCategory(categoryId: string): Promise<{
  success: boolean;
  categories?: AdminContentCategory[];
  error?: string;
}> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/admin/tutorials/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        categories: Array.isArray(json.categories) ? json.categories : undefined,
      };
    }
    return { success: false, error: json?.error || 'Error al eliminar categoría' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar categoría' };
  }
}




