import { supabase } from '../utils/supabase';
import { PLANS_CONFIG } from '../types';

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
  adminNotes?: string;
  planName: string;
  billingCycle?: string;
  planExpiryDate?: string;
  planIsActive?: boolean;
  productCount: number;
  orderCount: number;
  createdAt: string;
}

export interface AdminPlanItem {
  id: string;
  planKey: string;
  name: string;
  maxProducts: string;
  productLimit?: number | null;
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

export interface AdminNewsItem {
  id: string;
  badge: string;
  dateStr: string;
  title: string;
  description: string;
  targetAudience: string;
  isPublished: boolean;
  authorId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminAuditLogItem {
  id: string;
  adminUserId?: string;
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
}

// ----------------------------------------------------------------------------
// MÉTRICAS GLOBALES DEL SAAS
// ----------------------------------------------------------------------------

export async function fetchSaaSMetrics() {
  try {
    // 1. Tiendas totales (excluyendo eliminadas)
    const { data: stores, error: storesErr } = await supabase
      .from('stores')
      .select('id, balance, isDisabled')
      .is('deletedAt', null);

    const totalStores = stores?.length || 0;
    const activeStores = stores?.filter((s) => !s.isDisabled).length || 0;
    const disabledStores = stores?.filter((s) => s.isDisabled).length || 0;
    const totalCirculatingBalance = stores?.reduce((acc, s) => acc + (Number(s.balance) || 0), 0) || 0;

    // 2. Suscripciones activas
    const { data: subs } = await supabase
      .from('subscriptions')
      .select('planName, planIsActive');

    const activeSubs = subs?.filter((s) => s.planIsActive).length || 0;
    const commercialSubs = subs?.filter((s) => s.planName === 'PLAN_COMERCIAL' && s.planIsActive).length || 0;
    const premiumSubs = subs?.filter((s) => s.planName === 'PLAN_PREMIUM' && s.planIsActive).length || 0;

    // 3. Recargas pendientes de verificación
    const { data: pendingTxs } = await supabase
      .from('balance_transactions')
      .select('id')
      .eq('status', 'pendiente_verificacion');

    const pendingRecharges = pendingTxs?.length || 0;

    // 4. Novedades activas
    const { data: news } = await supabase.from('news').select('id');
    const totalNews = news?.length || 0;

    return {
      totalStores,
      activeStores,
      disabledStores,
      totalCirculatingBalance,
      activeSubs,
      commercialSubs,
      premiumSubs,
      pendingRecharges,
      totalNews,
    };
  } catch (err) {
    console.warn('Error fetching SaaS metrics:', err);
    return {
      totalStores: 0,
      activeStores: 0,
      disabledStores: 0,
      totalCirculatingBalance: 0,
      activeSubs: 0,
      commercialSubs: 0,
      premiumSubs: 0,
      pendingRecharges: 0,
      totalNews: 0,
    };
  }
}

// ----------------------------------------------------------------------------
// GESTIÓN DE EMPRESAS / TIENDAS
// ----------------------------------------------------------------------------

export async function fetchAllStoresForAdmin(
  searchQuery: string = '',
  statusFilter: string = 'todas'
): Promise<AdminStoreItem[]> {
  try {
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
        adminNotes,
        createdAt,
        subscriptions(planName, billingCycle, planExpiryDate, planIsActive),
        products(id),
        orders(id)
      `)
      .order('createdAt', { ascending: false });

    query = query.is('deletedAt', null);

    if (statusFilter === 'activas') {
      query = query.eq('isDisabled', false);
    } else if (statusFilter === 'inactivas') {
      query = query.eq('isDisabled', true);
    }

    const { data, error } = await query;
    if (error || !data) {
      console.warn('Error fetching admin stores:', error);
      return [];
    }

    let items: AdminStoreItem[] = data.map((st: any) => {
      const sub = Array.isArray(st.subscriptions) ? st.subscriptions[0] : st.subscriptions;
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
        adminNotes: st.adminNotes || '',
        planName: sub?.planName || 'PRUEBA_GRATUITA',
        billingCycle: sub?.billingCycle || 'trimestral',
        planExpiryDate: sub?.planExpiryDate || '',
        planIsActive: sub?.planIsActive ?? true,
        productCount: Array.isArray(st.products) ? st.products.length : 0,
        orderCount: Array.isArray(st.orders) ? st.orders.length : 0,
        createdAt: st.createdAt ? new Date(st.createdAt).toLocaleDateString('es-PE') : '',
      };
    });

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

// Desactivar / Activar Tienda vía RPC en el servidor
export async function toggleStoreStatus(
  storeId: string,
  newDisabledState: boolean,
  reason?: string,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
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

// Eliminar Tienda por SuperAdmin vía RPC en el servidor (Soft Delete)
export async function deleteStoreByAdmin(
  storeId: string,
  storeUsername: string,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_delete_store', {
      p_store_id: storeId,
      p_hard_delete: false,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al eliminar tienda' };
    }

    // Limpiar localStorage si era la tienda activa
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lidini_store_' + storeUsername);
      localStorage.removeItem('lidini_products_' + storeUsername);
      localStorage.removeItem('lidini_categories_' + storeUsername);
      localStorage.removeItem('lidini_transactions_' + storeUsername);
      localStorage.removeItem('lidini_orders_' + storeUsername);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar tienda' };
  }
}

// ----------------------------------------------------------------------------
// AGREGAR O AJUSTAR SALDO MANUALMENTE A UNA EMPRESA VÍA RPC EN EL SERVIDOR
// ----------------------------------------------------------------------------

export async function addManualBalanceToStore(
  storeId: string,
  _storeUsername: string,
  amount: number,
  bonusAmount: number = 0,
  reason: string,
  _adminUserId?: string
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  try {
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

// ----------------------------------------------------------------------------
// RECARGAS Y COMPROBANTES DE PAGO DE USUARIOS
// ----------------------------------------------------------------------------

export async function fetchAllRechargeTransactions(
  statusFilter: string = 'todas'
): Promise<any[]> {
  try {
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
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_review_recharge', {
      p_tx_id: txId,
      p_approve: newStatus === 'completado',
      p_notes: adminNotes || '',
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al procesar recarga' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al procesar recarga' };
  }
}

// ----------------------------------------------------------------------------
// GESTIÓN DE PLANES DEL SAAS (plans)
// ----------------------------------------------------------------------------

export async function fetchSaaSPlans(): Promise<AdminPlanItem[]> {
  try {
    const { data, error } = await supabase
      .from('plans')
      .select('*')
      .order('sortOrder', { ascending: true });

    if (!error && data && data.length > 0) {
      return data.map((p: any) => ({
        id: p.id,
        planKey: p.planKey,
        name: p.name,
        maxProducts: p.maxProducts || 'Sin límite.',
        productLimit: p.productLimit ?? null,
        badgeBg: p.badgeBg || 'bg-[#86efac]',
        badgeText: p.badgeText || 'text-slate-800',
        monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
        trimestralMonthlyRatePEN: Number(p.trimestralMonthlyRatePEN) || 0,
        trimestralTotalPricePEN: Number(p.trimestralTotalPricePEN) || 0,
        trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
        trimestralDiscountPercent: Number(p.trimestralDiscountPercent) || 0,
        anualMonthlyRatePEN: Number(p.anualMonthlyRatePEN) || 0,
        anualTotalPricePEN: Number(p.anualTotalPricePEN) || 0,
        anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
        anualDiscountPercent: Number(p.anualDiscountPercent) || 0,
        features: p.features || [],
        isActive: p.isActive ?? true,
        sortOrder: p.sortOrder ?? 0,
      }));
    }
  } catch (err) {
    console.warn('Error fetching SaaS plans from database:', err);
  }

  // Fallback con los planes de PLANS_CONFIG
  return [
    {
      id: 'plan_inicial',
      planKey: 'inicial',
      name: PLANS_CONFIG.inicial.name,
      maxProducts: PLANS_CONFIG.inicial.maxProducts,
      productLimit: 50,
      badgeBg: PLANS_CONFIG.inicial.badgeBg,
      badgeText: PLANS_CONFIG.inicial.badgeText,
      monthlyRatePEN: PLANS_CONFIG.inicial.pricing.mensual.monthlyRatePEN,
      trimestralMonthlyRatePEN: PLANS_CONFIG.inicial.pricing.trimestral.monthlyRatePEN,
      trimestralTotalPricePEN: PLANS_CONFIG.inicial.pricing.trimestral.totalPricePEN,
      trimestralOriginalPricePEN: PLANS_CONFIG.inicial.pricing.trimestral.originalPricePEN,
      trimestralDiscountPercent: PLANS_CONFIG.inicial.pricing.trimestral.discountPercent,
      anualMonthlyRatePEN: PLANS_CONFIG.inicial.pricing.anual.monthlyRatePEN,
      anualTotalPricePEN: PLANS_CONFIG.inicial.pricing.anual.totalPricePEN,
      anualOriginalPricePEN: PLANS_CONFIG.inicial.pricing.anual.originalPricePEN,
      anualDiscountPercent: PLANS_CONFIG.inicial.pricing.anual.discountPercent,
      features: ['Hasta 50 productos', 'Catálogo online en WhatsApp', 'Panel de pedidos y métricas'],
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'plan_comercial',
      planKey: 'comercial',
      name: PLANS_CONFIG.comercial.name,
      maxProducts: PLANS_CONFIG.comercial.maxProducts,
      productLimit: 100,
      badgeBg: PLANS_CONFIG.comercial.badgeBg,
      badgeText: PLANS_CONFIG.comercial.badgeText,
      monthlyRatePEN: PLANS_CONFIG.comercial.pricing.mensual.monthlyRatePEN,
      trimestralMonthlyRatePEN: PLANS_CONFIG.comercial.pricing.trimestral.monthlyRatePEN,
      trimestralTotalPricePEN: PLANS_CONFIG.comercial.pricing.trimestral.totalPricePEN,
      trimestralOriginalPricePEN: PLANS_CONFIG.comercial.pricing.trimestral.originalPricePEN,
      trimestralDiscountPercent: PLANS_CONFIG.comercial.pricing.trimestral.discountPercent,
      anualMonthlyRatePEN: PLANS_CONFIG.comercial.pricing.anual.monthlyRatePEN,
      anualTotalPricePEN: PLANS_CONFIG.comercial.pricing.anual.totalPricePEN,
      anualOriginalPricePEN: PLANS_CONFIG.comercial.pricing.anual.originalPricePEN,
      anualDiscountPercent: PLANS_CONFIG.comercial.pricing.anual.discountPercent,
      features: ['Hasta 100 productos', 'Catálogo online en WhatsApp', 'Seguimiento de pedidos en vivo', 'Personalización de colores y logo'],
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'plan_premium',
      planKey: 'premium',
      name: PLANS_CONFIG.premium.name,
      maxProducts: PLANS_CONFIG.premium.maxProducts,
      productLimit: null,
      badgeBg: PLANS_CONFIG.premium.badgeBg,
      badgeText: PLANS_CONFIG.premium.badgeText,
      monthlyRatePEN: PLANS_CONFIG.premium.pricing.mensual.monthlyRatePEN,
      trimestralMonthlyRatePEN: PLANS_CONFIG.premium.pricing.trimestral.monthlyRatePEN,
      trimestralTotalPricePEN: PLANS_CONFIG.premium.pricing.trimestral.totalPricePEN,
      trimestralOriginalPricePEN: PLANS_CONFIG.premium.pricing.trimestral.originalPricePEN,
      trimestralDiscountPercent: PLANS_CONFIG.premium.pricing.trimestral.discountPercent,
      anualMonthlyRatePEN: PLANS_CONFIG.premium.pricing.anual.monthlyRatePEN,
      anualTotalPricePEN: PLANS_CONFIG.premium.pricing.anual.totalPricePEN,
      anualOriginalPricePEN: PLANS_CONFIG.premium.pricing.anual.originalPricePEN,
      anualDiscountPercent: PLANS_CONFIG.premium.pricing.anual.discountPercent,
      features: ['Productos ilimitados', 'Catálogo online en WhatsApp', 'Seguimiento en vivo', 'Personalización y dominio', 'Reportes avanzados'],
      isActive: true,
      sortOrder: 3,
    },
  ];
}

export async function updateSaaSPlan(
  planId: string,
  updated: Partial<AdminPlanItem>,
  _adminUserId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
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
// ENVIAR / ADMINISTRAR NOVEDADES (news) VÍA RPC EN EL SERVIDOR
// ----------------------------------------------------------------------------

export async function fetchAdminNews(): Promise<AdminNewsItem[]> {
  try {
    const { data, error } = await supabase
      .from('news')
      .select('*')
      .order('createdAt', { ascending: false });

    if (error || !data) return [];
    return data.map((n: any) => ({
      id: n.id,
      badge: n.badge || 'NUEVO',
      dateStr: n.dateStr || '',
      title: n.title,
      description: n.description,
      targetAudience: n.targetAudience || 'todos',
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
    title: string;
    description: string;
    dateStr?: string;
    targetAudience?: string;
  },
  _adminUserId?: string
): Promise<{ success: boolean; news?: AdminNewsItem; error?: string }> {
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_save_news', {
      p_news_id: null,
      p_badge: newsData.badge || 'NUEVO',
      p_title: newsData.title.trim(),
      p_description: newsData.description.trim(),
      p_target_audience: newsData.targetAudience || 'todos',
      p_is_published: true,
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
        title: newsData.title.trim(),
        description: newsData.description.trim(),
        dateStr: newsData.dateStr || new Date().toLocaleDateString('es-PE'),
        targetAudience: newsData.targetAudience || 'todos',
        isPublished: true,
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
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_save_news', {
      p_news_id: id,
      p_badge: updated.badge || 'NUEVO',
      p_title: updated.title?.trim() || '',
      p_description: updated.description?.trim() || '',
      p_target_audience: updated.targetAudience || 'todos',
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
  try {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const { data, error } = await supabase.rpc('admin_delete_news', {
      p_news_id: id,
      p_user_agent: userAgent,
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Error al eliminar novedad' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar novedad' };
  }
}

// ----------------------------------------------------------------------------
// FEEDBACKS DE USUARIOS Y AUDITORÍA
// ----------------------------------------------------------------------------

export async function fetchAdminFeedbacks(): Promise<AdminFeedbackItem[]> {
  try {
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

export async function logAdminAction(params: {
  adminUserId?: string;
  action: string;
  targetEntity: string;
  targetId?: string;
  targetName?: string;
  details?: any;
  ip?: string;
  userAgent?: string;
}) {
  try {
    const resolvedUserAgent =
      params.userAgent ||
      (typeof navigator !== 'undefined' ? navigator.userAgent : null);

    await supabase.from('admin_audit_logs').insert({
      id: 'log_' + Math.floor(100000 + Math.random() * 900000),
      adminUserId: params.adminUserId || null,
      action: params.action,
      targetEntity: params.targetEntity,
      targetId: params.targetId || null,
      targetName: params.targetName || null,
      details: params.details || null,
      ip: params.ip || null,
      userAgent: resolvedUserAgent,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Could not record audit log:', err);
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
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { isAdmin: false, user: null };
    }

    const userId = session.user.id;
    const email = session.user.email || '';

    // 1. Probar RPC public.is_admin()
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
          user: session.user,
          role: userRow?.role || 'admin',
          email,
        };
      }
    } catch {
      // Ignorar fallo de RPC si no existe o falla y continuar con fallback
    }

    // 2. Consulta directa a public.users
    const { data: userRow } = await supabase
      .from('users')
      .select('id, email, role, isActive')
      .eq('id', userId)
      .maybeSingle();

    const role = userRow?.role?.toLowerCase();
    const isSuperOrAdmin = (role === 'admin' || role === 'superadmin') && userRow?.isActive !== false;

    return {
      isAdmin: !!isSuperOrAdmin,
      user: session.user,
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

export async function fetchAdminAuditLogs(limit: number = 100): Promise<AdminAuditLogItem[]> {
  try {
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

