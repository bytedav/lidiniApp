import { supabase } from '../utils/supabase';
import { 
  Product, 
  StoreSettings, 
  OrderField, 
  Coupon, 
  DaySchedule, 
  DayOfWeek,
  DayScheduleMode,
  BalanceTransaction, 
  Order, 
  OrderStatus,
  PaymentMethodsConfig 
} from '../types';
import { 
  getStoreDataBySlug, 
  initialSettings,
  initialSubscriptionData,
  initialOrderFields,
  initialPaymentMethods,
  initialCoupons,
  initialMinOrder,
  initialSchedule
} from '../mockData';

// Funciones para normalizar colecciones y remover entradas nulas, corruptas o eliminadas
export function getDeletedProductIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem('lidini_deleted_product_ids');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch {}
  return new Set();
}

function cleanLegacyMockProducts(prods: Product[]): Product[] {
  const deletedSet = getDeletedProductIds();
  return (prods || []).filter(
    (p) => p && typeof p === 'object' && p.id && p.name && !deletedSet.has(p.id)
  );
}

function cleanLegacyMockOrders(ords: Order[]): Order[] {
  return (ords || []).filter((o) => o && typeof o === 'object' && o.id);
}

function cleanLegacyMockTransactions(txs: BalanceTransaction[]): BalanceTransaction[] {
  return (txs || []).filter((t) => t && typeof t === 'object' && t.id);
}

function cleanLegacyMockCoupons(coups: Coupon[]): Coupon[] {
  return (coups || []).filter((c) => c && typeof c === 'object' && c.code);
}

// ----------------------------------------------------------------------------
// SEGURIDAD & AUTENTICACIÓN (SUPABASE AUTH & SESSION PERSISTENCE)
// ----------------------------------------------------------------------------

export interface LidiniSession {
  userId: string;
  email: string;
  slug: string;
  isAdmin: boolean;
  role: string;
  timestamp: number;
}

export function getActiveSession(): LidiniSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('lidini_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.slug || parsed.email || parsed.userId)) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function setActiveSession(session: Partial<LidiniSession>): LidiniSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const current = getActiveSession() || {
      userId: '',
      email: '',
      slug: '',
      isAdmin: false,
      role: 'user',
      timestamp: Date.now(),
    };
    const merged: LidiniSession = {
      ...current,
      ...session,
      timestamp: Date.now(),
    };
    localStorage.setItem('lidini_session', JSON.stringify(merged));
    return merged;
  } catch (e) {
    console.warn('Error saving active session:', e);
    return null;
  }
}

export function clearActiveSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('lidini_session');
    localStorage.removeItem('lidini_active_tab');
    localStorage.removeItem('lidini_settings_subtab');
    localStorage.removeItem('lidini_last_view');
  } catch (e) {
    console.warn('Error clearing active session:', e);
  }
}

export function translateAuthError(errMsg: string): string {
  if (!errMsg) return 'Ocurrió un error al procesar la solicitud. Inténtalo de nuevo.';
  const lower = errMsg.toLowerCase();
  if (lower.includes('invalid login credentials') || lower.includes('invalid_grant')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de ingresar.';
  }
  if (lower.includes('user not found')) {
    return 'No existe ninguna cuenta registrada con este correo.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Demasiados intentos fallidos. Por favor espera unos momentos antes de reintentar.';
  }
  if (lower.includes('password is too short')) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (lower.includes('user already registered')) {
    return 'Este correo electrónico ya se encuentra registrado.';
  }
  return 'No se pudo completar la operación. Verifica tus datos e intenta nuevamente.';
}

export async function validateLoginCredentials(
  email: string,
  password: string
): Promise<{
  success: boolean;
  slug?: string;
  isAdmin?: boolean;
  noStore?: boolean;
  error?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  if (!cleanEmail || !cleanPassword) {
    return { success: false, error: 'Por favor ingresa tu e-mail y contraseña.' };
  }

  try {
    // 1. Autenticación con Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPassword,
    });

    if (authError || !authData?.user) {
      return { 
        success: false, 
        error: translateAuthError(authError?.message || '') 
      };
    }

    const userId = authData.user.id;

    // 2. Actualizar lastLoginAt en public.users
    await supabase
      .from('users')
      .update({ lastLoginAt: new Date().toISOString() })
      .eq('id', userId);

    // 3. Verificar si el usuario tiene rol administrativo
    const { data: userRow } = await supabase
      .from('users')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    const isAdmin = userRow?.role === 'admin' || userRow?.role === 'superadmin';

    // 4. Obtener el slug de la tienda del usuario a partir de auth.uid()
    let storeSlug = '';
    const { data: store, error: storeErr } = await supabase
      .from('stores')
      .select('username')
      .eq('userId', userId)
      .maybeSingle();

    if (!storeErr && store?.username) {
      storeSlug = store.username;
    } else {
      // Fallback: si la tienda tenía el email registrado
      const { data: storeByEmail } = await supabase
        .from('stores')
        .select('username')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (storeByEmail?.username) {
        storeSlug = storeByEmail.username;
      }
    }

    // Guardar sesión persistente de forma indestructible en localStorage
    setActiveSession({
      userId,
      email: cleanEmail,
      slug: storeSlug,
      isAdmin,
      role: userRow?.role || (isAdmin ? 'admin' : 'user'),
    });

    if (storeSlug) {
      return { success: true, slug: storeSlug, isAdmin };
    }

    // Usuario autenticado exitosamente pero sin tienda:
    // Si es admin -> redirigir a /admin
    if (isAdmin) {
      return { success: true, slug: '', isAdmin: true, noStore: false };
    }

    // Si es usuario común sin tienda
    return { success: true, slug: '', isAdmin: false, noStore: true };
  } catch (err: any) {
    return { success: false, error: translateAuthError(err?.message || '') };
  }
}


export async function sendPasswordResetEmail(email: string): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'Por favor ingresa tu correo electrónico.' };
  }

  const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: redirectUrl,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

// ----------------------------------------------------------------------------
// CARGA REACTIVA MULTI-TABLA DE LA TIENDA CON PERSISTENCIA
// ----------------------------------------------------------------------------

const sanitizeSlug = (v: string) => v.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

export async function loadStoreData(slug: string): Promise<{
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  subscription?: any;
} | null> {
  const cleanSlug = sanitizeSlug(slug);

  // 1. Consultar tabla stores en Supabase por username (o public_stores si es anónimo)
  let storeRow: any = null;
  try {
    const { data, error } = await supabase
      .from('stores')
      .select('*')
      .eq('username', cleanSlug)
      .maybeSingle();

    if (!error && data) {
      storeRow = data;
    } else {
      // Búsqueda por coincidencia de nombre comercial (e.g. bytedav cuando el slug es bytedev)
      const { data: storeByName } = await supabase
        .from('stores')
        .select('*')
        .ilike('businessName', cleanSlug)
        .maybeSingle();

      if (storeByName) {
        storeRow = storeByName;
        if (typeof window !== 'undefined' && storeRow.username) {
          localStorage.setItem('lidini_alias_' + cleanSlug, storeRow.username);
        }
      } else {
        // Búsqueda inteligente por ID de tienda o prefijo de email
        const { data: storeAlt } = await supabase
          .from('stores')
          .select('*')
          .or(`id.eq.${cleanSlug},id.eq.store_${cleanSlug}`)
          .maybeSingle();

        if (storeAlt) {
          storeRow = storeAlt;
          if (typeof window !== 'undefined' && storeRow.username) {
            localStorage.setItem('lidini_alias_' + cleanSlug, storeRow.username);
          }
        } else {
        // Fallback a vista pública segura public_stores (security_invoker = false)
        const { data: pubData } = await supabase
          .from('public_stores')
          .select('*')
          .eq('username', cleanSlug)
          .maybeSingle();

        if (pubData) {
          storeRow = pubData;
        } else {
          const { data: pubAlt } = await supabase
            .from('public_stores')
            .select('*')
            .or(`id.eq.${cleanSlug},id.eq.store_${cleanSlug}`)
            .maybeSingle();
          if (pubAlt) {
            storeRow = pubAlt;
            if (typeof window !== 'undefined' && storeRow.username) {
              localStorage.setItem('lidini_alias_' + cleanSlug, storeRow.username);
            }
          }
        }
      }
    }
  }
} catch (err) {
    console.warn('Conexión Supabase no disponible para lectura de stores.');
  }

  // 2. Verificar datos en almacenamiento persistente local
  let localData: any = null;
  let localProds: Product[] | null = null;
  let localCats: string[] | null = null;
  let localTx: BalanceTransaction[] | null = null;
  let localOrders: Order[] | null = null;
  let localSub: any = null;

  if (typeof window !== 'undefined') {
    try {
      const alias = localStorage.getItem('lidini_alias_' + cleanSlug);
      const effectiveKey = alias || cleanSlug;

      const s = localStorage.getItem('lidini_store_' + effectiveKey) || localStorage.getItem('lidini_store_' + cleanSlug);
      if (s) localData = JSON.parse(s);

      const p = localStorage.getItem('lidini_products_' + effectiveKey) || localStorage.getItem('lidini_products_' + cleanSlug);
      if (p) localProds = JSON.parse(p);

      const c = localStorage.getItem('lidini_categories_' + effectiveKey) || localStorage.getItem('lidini_categories_' + cleanSlug);
      if (c) localCats = JSON.parse(c);

      const t = localStorage.getItem('lidini_transactions_' + effectiveKey) || localStorage.getItem('lidini_transactions_' + cleanSlug);
      if (t) localTx = JSON.parse(t);

      const o = localStorage.getItem('lidini_orders_' + effectiveKey) || localStorage.getItem('lidini_orders_' + cleanSlug);
      if (o) localOrders = JSON.parse(o);

      const sub = localStorage.getItem('lidini_sub_' + effectiveKey) || localStorage.getItem('lidini_sub_' + cleanSlug);
      if (sub) localSub = JSON.parse(sub);
    } catch (e) {
      console.warn('Error leyendo almacenamiento local:', e);
    }
  }

  const fallbackSettings = getStoreDataBySlug(cleanSlug);

  // Si no existe en Supabase NI en fallbackSettings NI en localData: redirigir
  if (!storeRow && !fallbackSettings && !localData) {
    return null;
  }

  // Construir configuración base
  const baseSettings: StoreSettings = storeRow ? {
    businessName: storeRow.businessName || cleanSlug,
    username: storeRow.username || cleanSlug,
    description: storeRow.description ?? '',
    category: storeRow.category ?? '',
    keywords: storeRow.keywords ?? '',
    country: storeRow.country ?? 'Perú',
    whatsappNumber: storeRow.whatsappNumber ?? '',
    isWhatsappVerified: storeRow.isWhatsappVerified ?? true,
    personalPhone: storeRow.personalPhone ?? '',
    isPersonalPhoneVerified: storeRow.isPersonalPhoneVerified ?? true,
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    isDisabled: storeRow.isDisabled ?? false,
    hasBusinessHours: storeRow.hasBusinessHours ?? false,
    businessHoursTimezone: storeRow.businessHoursTimezone ?? 'America/Lima',
    businessHoursSchedule: [],
    facebookPage: storeRow.facebookPage ?? '',
    instagramUser: storeRow.instagramUser ?? '',
    twitterUser: storeRow.twitterUser ?? '',
    tiktokUser: storeRow.tiktokUser ?? '',
    primaryColor: storeRow.primaryColor || '#1e5144',
    isDarkMode: storeRow.isDarkMode ?? false,
    hideDecimals: storeRow.hideDecimals ?? false,
    groupingMode: storeRow.groupingMode || 'colapsada',
    layoutBlock: storeRow.layoutBlock || 'horizontal',
    logoUrl: storeRow.logoUrl || '',
    bannerUrl: storeRow.bannerUrl || '',
    mobileBannerUrl: storeRow.mobileBannerUrl || '',
    deliveryCost: storeRow.deliveryCost != null ? Number(storeRow.deliveryCost) : 0,
    balance: storeRow.balance ? Number(storeRow.balance) : 29.60,
    minOrder: {
      general: storeRow.minOrderGeneral != null ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup != null ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery != null ? Number(storeRow.minOrderDelivery) : undefined,
    },
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: JSON.parse(JSON.stringify(initialCoupons)),
    transactions: [],
    links: [],
  } : (fallbackSettings || {
    businessName: cleanSlug,
    username: cleanSlug,
    description: '',
    category: 'Moda y accesorios',
    keywords: '',
    country: 'Perú',
    whatsappNumber: '',
    isWhatsappVerified: false,
    personalPhone: '',
    isPersonalPhoneVerified: false,
    email: '',
    address: '',
    highlightMessage: '',
    isDisabled: false,
    hasBusinessHours: false,
    businessHoursTimezone: 'America/Lima',
    businessHoursSchedule: JSON.parse(JSON.stringify(initialSchedule)),
    facebookPage: '',
    instagramUser: '',
    twitterUser: '',
    tiktokUser: '',
    primaryColor: '#1e5144',
    isDarkMode: false,
    hideDecimals: false,
    groupingMode: 'colapsada',
    layoutBlock: 'horizontal',
    logoUrl: '',
    bannerUrl: '',
    mobileBannerUrl: '',
    deliveryCost: 0,
    balance: 0,
    minOrder: JSON.parse(JSON.stringify(initialMinOrder)),
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: [],
    transactions: [],
    links: [],
  });

  let resolvedSettings: StoreSettings = { ...baseSettings };
  let resolvedProducts: Product[] = [];
  let resolvedCategories: string[] = [];
  let resolvedBalance: number = baseSettings.balance ?? 0;
  let resolvedTransactions: BalanceTransaction[] = [];
  let resolvedOrders: Order[] = [];
  let resolvedSubscription: any = null;

  // 3. Consultar tablas en Supabase si storeRow existe
  try {
    if (storeRow) {
      const storeId = storeRow.id;

      // Productos y variantes
      const { data: prodsData } = await supabase
        .from('products')
        .select('*, product_variants(*, product_variant_options(*))')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: true });

      if (prodsData && prodsData.length > 0) {
        resolvedProducts = prodsData.map((p) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          category: p.categoryName || '',
          description: p.description || '',
          imageUrl: p.imageUrl || '',
          images: p.images || [],
          productType: p.productType || 'Disponible:',
          isAvailable: p.isAvailable ?? true,
          hasStock: p.hasStock ?? true,
          stockQuantity: p.stockQuantity ?? undefined,
          manageStock: p.manageStock ?? false,
          previousPrice: p.previousPrice ? Number(p.previousPrice) : undefined,
          isFeatured: p.isFeatured ?? false,
          badges: p.badges || [],
          isArchived: p.isArchived ?? false,
          variants: (p.product_variants || []).map((v: any) => ({
            id: v.id,
            title: v.title,
            isRequired: v.isRequired ?? false,
            selectionType: (v.selectionType as 'una' | 'ilimitadas' | 'definir') || 'una',
            minSelections: v.minSelections ?? undefined,
            maxSelections: v.maxSelections ?? undefined,
            options: (v.product_variant_options || []).map((opt: any) => ({
              id: opt.id,
              name: opt.name,
              price: Number(opt.price) || 0,
              hasStock: opt.hasStock ?? false,
              stockQuantity: opt.stockQuantity ?? undefined,
              visible: opt.visible ?? true,
            })),
          })),
          weight: p.weight || undefined,
          depth: p.depth || undefined,
          height: p.height || undefined,
          width: p.width || undefined,
        }));
      }

      // Categorías
      const { data: catsData } = await supabase
        .from('categories')
        .select('name')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (catsData && catsData.length > 0) {
        resolvedCategories = catsData.map((c: any) => c.name);
      }

      // Horarios
      const { data: schedData } = await supabase
        .from('day_schedules')
        .select('*, time_ranges(*)')
        .eq('storeId', storeId);

      if (schedData && schedData.length > 0) {
        resolvedSettings.businessHoursSchedule = schedData.map((s: any) => {
          let dayName: DayOfWeek = s.day;
          if (s.day === 'Miercoles') dayName = 'Miércoles';
          if (s.day === 'Sabado') dayName = 'Sábado';

          let mode: DayScheduleMode = 'con-horarios';
          if (s.mode === 'abierto_24h') mode = 'abierto-24h';
          if (s.mode === 'cerrado') mode = 'cerrado';

          return {
            day: dayName,
            mode,
            ranges: (s.time_ranges || []).map((r: any) => ({
              id: r.id,
              open: r.open,
              close: r.close,
            })),
          };
        });
      }

      // Métodos de pago
      const { data: pmData } = await supabase
        .from('store_payment_methods')
        .select('*')
        .eq('storeId', storeId);

      if (pmData && pmData.length > 0) {
        const pmConfig: PaymentMethodsConfig = { ...resolvedSettings.paymentMethods };
        for (const pm of pmData) {
          const adjOption = pm.adjustmentOption === 'descuento' ? 'Descuento' : pm.adjustmentOption === 'recargo' ? 'Recargo' : 'Ninguna opción';
          const adjUnit = pm.adjustmentUnit === 'porcentaje' ? '%' : 'S/';

          if (pm.methodKey === 'cash' && pmConfig.cash) {
            pmConfig.cash = {
              ...pmConfig.cash,
              isActive: pm.isActive,
              instructions: pm.instructions || pmConfig.cash.instructions,
              fieldConfig: {
                option: adjOption,
                unit: adjUnit,
                amount: pm.adjustmentAmount != null ? String(pm.adjustmentAmount) : '',
                clientNote: pm.clientNote || '',
              },
            };
          } else if (pm.methodKey === 'transfer' && pmConfig.transfer) {
            pmConfig.transfer = {
              ...pmConfig.transfer,
              isActive: pm.isActive,
              bankName: pm.bankName || pmConfig.transfer.bankName,
              accountHolder: pm.accountHolder || pmConfig.transfer.accountHolder,
              accountNumber: pm.accountNumber || pmConfig.transfer.accountNumber,
              cciOrAlias: pm.cciOrAlias || pmConfig.transfer.cciOrAlias,
              fieldConfig: {
                option: adjOption,
                unit: adjUnit,
                amount: pm.adjustmentAmount != null ? String(pm.adjustmentAmount) : '',
                clientNote: pm.clientNote || '',
              },
            };
          } else if (pm.methodKey === 'coordinate' && pmConfig.coordinate) {
            pmConfig.coordinate = {
              ...pmConfig.coordinate,
              isActive: pm.isActive,
              instructions: pm.instructions || pmConfig.coordinate.instructions,
              fieldConfig: {
                option: adjOption,
                unit: adjUnit,
                amount: pm.adjustmentAmount != null ? String(pm.adjustmentAmount) : '',
                clientNote: pm.clientNote || '',
              },
            };
          } else if (pm.methodKey === 'yapePlin' && pmConfig.yapePlin) {
            pmConfig.yapePlin = {
              ...pmConfig.yapePlin,
              isActive: pm.isActive,
              phone: pm.phone || pmConfig.yapePlin.phone,
              holderName: pm.holderName || pmConfig.yapePlin.holderName,
            };
          }
        }
        resolvedSettings.paymentMethods = pmConfig;
      }

      // Campos adicionales
      const { data: fieldsData } = await supabase
        .from('order_fields')
        .select('*')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (fieldsData && fieldsData.length > 0) {
        resolvedSettings.orderFields = fieldsData.map((f) => ({
          id: f.id,
          name: f.name,
          isActive: f.isActive,
          isRequired: f.isRequired,
          description: f.description || '',
          clientNote: f.clientNote || '',
          type: f.type || 'text',
          options: f.options || [],
          optionsWithNotes: f.optionsWithNotes || undefined,
          shippingService: f.shippingService || undefined,
          fixedShippingCost: f.fixedShippingCost ? Number(f.fixedShippingCost) : undefined,
        }));
      }

      // Cupones
      const { data: couponsData } = await supabase
        .from('coupons')
        .select('*')
        .eq('storeId', storeId);

      if (couponsData && couponsData.length > 0) {
        resolvedSettings.coupons = couponsData.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title || '',
          description: c.description || '',
          type: c.type || 'percentage',
          value: Number(c.value),
          minPurchase: c.minPurchase ? Number(c.minPurchase) : 0,
          expirationDate: c.expirationDate || '',
          isActive: c.isActive,
        }));
      }

      // Suscripción
      const { data: subData } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('storeId', storeId)
        .maybeSingle();

      if (subData) {
        resolvedSubscription = { ...subData };
        const rawPlanName = (resolvedSubscription.planName || '').toUpperCase();
        if (rawPlanName === 'PRUEBA_GRATUITA' || !resolvedSubscription.planName || resolvedSubscription.isCancelled || !resolvedSubscription.planIsActive) {
          resolvedSubscription.planName = 'PRUEBA_GRATUITA';
          resolvedSubscription.productLimit = 15;
          resolvedSubscription.planMaxProducts = '15';
          resolvedSubscription.planConfigName = 'Plan Gratuito';
        } else {
          // Sincronizar siempre con la tabla plans en la base de datos para obtener el límite en tiempo real
          const planKey = (resolvedSubscription.planName || '')
            .toLowerCase()
            .replace('plan_', '');
          const { data: planRow } = await supabase
            .from('plans')
            .select('productLimit, maxProducts, name')
            .eq('planKey', planKey)
            .maybeSingle();
          if (planRow) {
            if (typeof planRow.productLimit === 'number') {
              resolvedSubscription.productLimit = planRow.productLimit;
            } else if (planRow.productLimit === null && (planKey === 'premium' || planRow.maxProducts?.toLowerCase().includes('sin l'))) {
              resolvedSubscription.productLimit = null;
            }
            resolvedSubscription.planMaxProducts = planRow.maxProducts;
            resolvedSubscription.planConfigName = planRow.name;
          }
        }
      } else {
        resolvedSubscription = {
          planName: 'PRUEBA_GRATUITA',
          productLimit: 15,
          planMaxProducts: '15',
          planConfigName: 'Plan Gratuito',
          planIsActive: true,
          isCancelled: false,
        };
      }

      // Transacciones
      const { data: txData } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: false });

      if (txData && txData.length > 0) {
        resolvedTransactions = txData.map((t) => ({
          id: t.id,
          type: t.type,
          title: t.title,
          amount: Number(t.amount),
          bonusAmount: t.bonusAmount ? Number(t.bonusAmount) : undefined,
          totalCredit: t.totalCredit ? Number(t.totalCredit) : undefined,
          date: t.date,
          status: t.status,
          receiptUrl: t.receiptUrl || undefined,
          receiptName: t.receiptName || undefined,
          operationCode: t.operationCode || undefined,
          planName: t.planName || undefined,
          approvedAt: t.approvedAt || undefined,
        }));
      }

      // Pedidos
      const { data: ordersData } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: false });

      if (ordersData && ordersData.length > 0) {
        resolvedOrders = ordersData.map((o) => ({
          id: o.id,
          dateStr: o.dateStr,
          amount: Number(o.amount),
          currency: o.currency || 'PEN',
          status: o.status,
          customerName: o.customerName || undefined,
          customerPhone: o.customerPhone || undefined,
          paymentMethod: o.paymentMethod || undefined,
          deliveryMethod: o.deliveryMethod || undefined,
          shippingAddress: o.shippingAddress || undefined,
          notes: o.notes || undefined,
          additionalFieldValues: o.additionalFieldValues || undefined,
          items: (o.order_items || []).map((it: any) => ({
            id: it.id,
            name: it.name,
            price: Number(it.price),
            quantity: it.quantity || 1,
          })),
        }));
      }
    }
  } catch (err) {
    console.warn('Error procesando datos desde Supabase, aplicando resiliencia:', err);
  }

  // 4. Integrar con almacenamiento local para garantizar 100% de persistencia en recargas (F5)
  if (localData && !storeRow) {
    resolvedSettings = {
      ...resolvedSettings,
      ...localData,
      orderFields: (localData.orderFields && Array.isArray(localData.orderFields) && localData.orderFields.length > 0) ? localData.orderFields : resolvedSettings.orderFields,
      paymentMethods: localData.paymentMethods ? { ...resolvedSettings.paymentMethods, ...localData.paymentMethods } : resolvedSettings.paymentMethods,
      coupons: (localData.coupons && Array.isArray(localData.coupons)) ? localData.coupons : resolvedSettings.coupons,
      minOrder: localData.minOrder ? { ...resolvedSettings.minOrder, ...localData.minOrder } : resolvedSettings.minOrder,
      businessHoursSchedule: (localData.businessHoursSchedule && Array.isArray(localData.businessHoursSchedule) && localData.businessHoursSchedule.length > 0) ? localData.businessHoursSchedule : resolvedSettings.businessHoursSchedule,
    };
  }

  // Subcolección dedicada de campos adicionales (solo respaldo si Supabase no devolvió la tienda)
  if (typeof window !== 'undefined' && !storeRow) {
    try {
      const localFieldsStr = localStorage.getItem('lidini_order_fields_' + cleanSlug) || localStorage.getItem('lidini_order_fields_' + resolvedSettings.username);
      if (localFieldsStr) {
        const localFields = JSON.parse(localFieldsStr);
        if (Array.isArray(localFields) && localFields.length > 0) {
          resolvedSettings.orderFields = localFields;
        }
      }

      const localPmStr = localStorage.getItem('lidini_payment_methods_' + cleanSlug) || localStorage.getItem('lidini_payment_methods_' + resolvedSettings.username);
      if (localPmStr) {
        const localPm = JSON.parse(localPmStr);
        resolvedSettings.paymentMethods = { ...resolvedSettings.paymentMethods, ...localPm };
      }

      const localCouponsStr = localStorage.getItem('lidini_coupons_' + cleanSlug) || localStorage.getItem('lidini_coupons_' + resolvedSettings.username);
      if (localCouponsStr) {
        const localCoupons = JSON.parse(localCouponsStr);
        if (Array.isArray(localCoupons) && localCoupons.length > 0) {
          resolvedSettings.coupons = localCoupons;
        }
      }

      const localMinStr = localStorage.getItem('lidini_min_order_' + cleanSlug) || localStorage.getItem('lidini_min_order_' + resolvedSettings.username);
      if (localMinStr) {
        const localMin = JSON.parse(localMinStr);
        resolvedSettings.minOrder = { ...resolvedSettings.minOrder, ...localMin };
      }

      const localSchedStr = localStorage.getItem('lidini_schedule_' + cleanSlug) || localStorage.getItem('lidini_schedule_' + resolvedSettings.username);
      if (localSchedStr) {
        const localSched = JSON.parse(localSchedStr);
        if (Array.isArray(localSched) && localSched.length > 0) {
          resolvedSettings.businessHoursSchedule = localSched;
        }
      }
    } catch (e) {
      // Ignorar errores
    }
  }

  // 5. Cargar productos: Priorizar siempre los datos de Supabase como fuente de verdad.
  if (storeRow) {
    // Si la tienda existe en base de datos, los productos de la base de datos son la verdad absoluta.
    resolvedProducts = cleanLegacyMockProducts(resolvedProducts);
  } else if (localProds && localProds.length > 0) {
    // Tienda únicamente local / demo (sin registro en base de datos)
    resolvedProducts = cleanLegacyMockProducts(localProds);
  }

  // Asegurar persistencia local de respaldo reflejando exactamente la base de datos
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('lidini_products_' + cleanSlug, JSON.stringify(resolvedProducts));
      if (resolvedSettings.username && resolvedSettings.username !== cleanSlug) {
        localStorage.setItem(
          'lidini_products_' + resolvedSettings.username.toLowerCase().trim(),
          JSON.stringify(resolvedProducts)
        );
      }
    } catch (e) {
      // Ignorar errores de storage
    }
  }

  // 6. Cargar categorías
  if (resolvedCategories && resolvedCategories.length > 0) {
    // Usar categorías de la base de datos
  } else if (!storeRow && localCats && localCats.length > 0) {
    resolvedCategories = localCats;
  } else if (resolvedProducts.length > 0) {
    resolvedCategories = Array.from(new Set(resolvedProducts.map((p) => p.category).filter(Boolean)));
    if (typeof window !== 'undefined' && resolvedCategories.length > 0) {
      localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(resolvedCategories));
    }
  }

  // 7. Cargar movimientos de saldo: Priorizar siempre Supabase
  if (resolvedTransactions && resolvedTransactions.length > 0) {
    resolvedTransactions = cleanLegacyMockTransactions(resolvedTransactions);
  } else if (!storeRow && localTx && localTx.length > 0) {
    resolvedTransactions = cleanLegacyMockTransactions(localTx);
  }

  // 8. Cargar pedidos: Priorizar siempre Supabase
  if (resolvedOrders && resolvedOrders.length > 0) {
    resolvedOrders = cleanLegacyMockOrders(resolvedOrders);
  } else if (!storeRow && localOrders && localOrders.length > 0) {
    resolvedOrders = cleanLegacyMockOrders(localOrders);
  }

  // 9. Cargar suscripción
  if (resolvedSubscription) {
    // Usar suscripción de la base de datos
  } else if (!storeRow && localSub) {
    resolvedSubscription = localSub;
  }

  // Garantizar que campos esenciales no queden en blanco
  if (!resolvedSettings.orderFields || resolvedSettings.orderFields.length === 0) {
    resolvedSettings.orderFields = JSON.parse(JSON.stringify(initialOrderFields));
  }
  if (!resolvedSettings.businessHoursSchedule || resolvedSettings.businessHoursSchedule.length === 0) {
    resolvedSettings.businessHoursSchedule = JSON.parse(JSON.stringify(initialSchedule));
  }
  if (!resolvedSettings.paymentMethods) {
    resolvedSettings.paymentMethods = JSON.parse(JSON.stringify(initialPaymentMethods));
  }
  if (!resolvedSettings.coupons) {
    resolvedSettings.coupons = JSON.parse(JSON.stringify(initialCoupons));
  }
  if (!resolvedSettings.minOrder) {
    resolvedSettings.minOrder = JSON.parse(JSON.stringify(initialMinOrder));
  }

  // Persistir estado consolidado en cache para asegurar que nunca se pierda en recargas
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(resolvedSettings));
    } catch (e) {
      // Ignorar
    }
  }

  return {
    settings: resolvedSettings,
    products: resolvedProducts,
    categories: resolvedCategories,
    balance: resolvedSettings.balance ?? 29.60,
    transactions: resolvedTransactions,
    orders: resolvedOrders,
    subscription: resolvedSubscription,
  };
}

// ----------------------------------------------------------------------------
// MUTACIONES Y SINCRONIZACIÓN EN TIEMPO REAL
// ----------------------------------------------------------------------------

export async function syncStoreSettingsToSupabase(
  username: string,
  updatedSettings: Partial<StoreSettings>
): Promise<{ success: boolean; error?: string; newUsername?: string }> {
  try {
    const currentSlug = username.toLowerCase().trim();
    let targetUsername = currentSlug;

    // 1. Manejo y validación de cambio de nombre de usuario (username / slug)
    if (updatedSettings.username !== undefined && updatedSettings.username.trim() !== '') {
      const cleanNew = updatedSettings.username.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (!cleanNew) {
        return { 
          success: false, 
          error: 'El nombre de usuario no es válido. Debe contener solo letras, números, guiones (-) o guiones bajos (_).' 
        };
      }

      if (cleanNew !== currentSlug) {
        try {
          const { data: existingStore } = await supabase
            .from('stores')
            .select('id, username')
            .eq('username', cleanNew)
            .maybeSingle();

          if (existingStore && existingStore.username === cleanNew) {
            return {
              success: false,
              error: `El nombre de usuario "${cleanNew}" ya está en uso por otra tienda en la base de datos. Por favor elige otro nombre.`,
            };
          }
        } catch (e) {
          // Ignorar
        }

        targetUsername = cleanNew;
      }
    }

    // 2. Construir payload completo con TODOS los campos de la base de datos
    const payload: Record<string, any> = {};
    if (targetUsername !== currentSlug) payload.username = targetUsername;
    if (updatedSettings.businessName !== undefined) payload.businessName = updatedSettings.businessName;
    if (updatedSettings.description !== undefined) payload.description = updatedSettings.description;
    if (updatedSettings.category !== undefined) payload.category = updatedSettings.category;
    if (updatedSettings.whatsappNumber !== undefined) payload.whatsappNumber = updatedSettings.whatsappNumber;
    if (updatedSettings.isWhatsappVerified !== undefined) payload.isWhatsappVerified = updatedSettings.isWhatsappVerified;
    if (updatedSettings.personalPhone !== undefined) payload.personalPhone = updatedSettings.personalPhone;
    if (updatedSettings.isPersonalPhoneVerified !== undefined) payload.isPersonalPhoneVerified = updatedSettings.isPersonalPhoneVerified;
    if (updatedSettings.country !== undefined) payload.country = updatedSettings.country;
    if (updatedSettings.email !== undefined) payload.email = updatedSettings.email;
    if (updatedSettings.address !== undefined) payload.address = updatedSettings.address;
    if (updatedSettings.highlightMessage !== undefined) payload.highlightMessage = updatedSettings.highlightMessage;
    if (updatedSettings.keywords !== undefined) payload.keywords = updatedSettings.keywords;
    if (updatedSettings.isDisabled !== undefined) payload.isDisabled = updatedSettings.isDisabled;
    if (updatedSettings.disabledReason !== undefined) payload.disabledReason = updatedSettings.disabledReason;
    if (updatedSettings.balance !== undefined) payload.balance = updatedSettings.balance;
    if (updatedSettings.hasBusinessHours !== undefined) payload.hasBusinessHours = updatedSettings.hasBusinessHours;
    if (updatedSettings.businessHoursTimezone !== undefined) payload.businessHoursTimezone = updatedSettings.businessHoursTimezone;
    if (updatedSettings.facebookPage !== undefined) payload.facebookPage = updatedSettings.facebookPage;
    if (updatedSettings.instagramUser !== undefined) payload.instagramUser = updatedSettings.instagramUser;
    if (updatedSettings.twitterUser !== undefined) payload.twitterUser = updatedSettings.twitterUser;
    if (updatedSettings.tiktokUser !== undefined) payload.tiktokUser = updatedSettings.tiktokUser;
    if (updatedSettings.primaryColor !== undefined) payload.primaryColor = updatedSettings.primaryColor;
    if (updatedSettings.isDarkMode !== undefined) payload.isDarkMode = updatedSettings.isDarkMode;
    if (updatedSettings.hideDecimals !== undefined) payload.hideDecimals = updatedSettings.hideDecimals;
    if (updatedSettings.groupingMode !== undefined) payload.groupingMode = updatedSettings.groupingMode;
    if (updatedSettings.layoutBlock !== undefined) payload.layoutBlock = updatedSettings.layoutBlock;
    if (updatedSettings.logoUrl !== undefined) payload.logoUrl = updatedSettings.logoUrl;
    if (updatedSettings.bannerUrl !== undefined) payload.bannerUrl = updatedSettings.bannerUrl;
    if (updatedSettings.mobileBannerUrl !== undefined) payload.mobileBannerUrl = updatedSettings.mobileBannerUrl;
    if (updatedSettings.deliveryCost !== undefined) payload.deliveryCost = updatedSettings.deliveryCost != null ? Number(updatedSettings.deliveryCost) : 0;
    if (updatedSettings.minOrder !== undefined) {
      if (updatedSettings.minOrder.general !== undefined) {
        payload.minOrderGeneral = updatedSettings.minOrder.general != null ? Number(updatedSettings.minOrder.general) : 0;
      }
      if ('pickup' in updatedSettings.minOrder) {
        payload.minOrderPickup = (updatedSettings.minOrder.pickup !== undefined && updatedSettings.minOrder.pickup !== null) 
          ? Number(updatedSettings.minOrder.pickup) 
          : null;
      }
      if ('delivery' in updatedSettings.minOrder) {
        payload.minOrderDelivery = (updatedSettings.minOrder.delivery !== undefined && updatedSettings.minOrder.delivery !== null) 
          ? Number(updatedSettings.minOrder.delivery) 
          : null;
      }
    }

    // 3. Consultar y sincronizar tabla stores en Supabase si está disponible
    try {
      const { data: store } = await supabase
        .from('stores')
        .select('id, userId')
        .or(`username.eq.${currentSlug},businessName.ilike.${currentSlug}`)
        .maybeSingle();

      if (store?.id) {
        const storeId = store.id;
        const userId = store.userId;

        if (Object.keys(payload).length > 0) {
          const { error: storeErr } = await supabase.from('stores').update(payload).eq('id', storeId);
          if (storeErr) {
            console.warn('Error actualizando stores:', storeErr);
            return { success: false, error: 'No se pudo guardar en la base de datos: ' + storeErr.message };
          }
        }

        if (updatedSettings.email && userId) {
          await supabase.from('users').update({ email: updatedSettings.email }).eq('id', userId);
        }

        // Sincronizar métodos de pago respetando lógica activa/inactiva estricta
        if (updatedSettings.paymentMethods) {
          const pm = updatedSettings.paymentMethods;
          if (pm.cash) {
            const isCashActive = pm.cash.isActive ?? true;
            const cashOpt = isCashActive ? (pm.cash.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.cash.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
            const cashAmt = isCashActive && cashOpt !== 'ninguna_opcion' && pm.cash.fieldConfig?.amount != null ? String(pm.cash.fieldConfig.amount) : '';
            const cashNote = isCashActive ? (pm.cash.fieldConfig?.clientNote || '') : '';

            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'cash',
              name: 'Efectivo',
              isActive: isCashActive,
              instructions: isCashActive ? (pm.cash.instructions || null) : null,
              adjustmentOption: cashOpt,
              adjustmentUnit: pm.cash.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: cashAmt,
              clientNote: cashNote,
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.transfer) {
            const isTransferActive = pm.transfer.isActive ?? true;
            const transferOpt = isTransferActive ? (pm.transfer.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.transfer.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
            const transferAmt = isTransferActive && transferOpt !== 'ninguna_opcion' && pm.transfer.fieldConfig?.amount != null ? String(pm.transfer.fieldConfig.amount) : '';
            const transferNote = isTransferActive ? (pm.transfer.fieldConfig?.clientNote || '') : '';

            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'transfer',
              name: 'Transferencia',
              isActive: isTransferActive,
              bankName: isTransferActive ? (pm.transfer.bankName || null) : null,
              accountHolder: isTransferActive ? (pm.transfer.accountHolder || null) : null,
              accountNumber: isTransferActive ? (pm.transfer.accountNumber || null) : null,
              cciOrAlias: isTransferActive ? (pm.transfer.cciOrAlias || null) : null,
              adjustmentOption: transferOpt,
              adjustmentUnit: pm.transfer.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: transferAmt,
              clientNote: transferNote,
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.coordinate) {
            const isCoordActive = pm.coordinate.isActive ?? true;
            const coordOpt = isCoordActive ? (pm.coordinate.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.coordinate.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
            const coordAmt = isCoordActive && coordOpt !== 'ninguna_opcion' && pm.coordinate.fieldConfig?.amount != null ? String(pm.coordinate.fieldConfig.amount) : '';
            const coordNote = isCoordActive ? (pm.coordinate.fieldConfig?.clientNote || '') : '';

            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'coordinate',
              name: 'A coordinar',
              isActive: isCoordActive,
              instructions: isCoordActive ? (pm.coordinate.instructions || null) : null,
              adjustmentOption: coordOpt,
              adjustmentUnit: pm.coordinate.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: coordAmt,
              clientNote: coordNote,
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.yapePlin) {
            const isYapeActive = pm.yapePlin.isActive ?? true;
            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'yapePlin',
              name: 'Yape / Plin',
              isActive: isYapeActive,
              phone: isYapeActive ? (pm.yapePlin.phone || null) : null,
              holderName: isYapeActive ? (pm.yapePlin.holderName || null) : null,
            }, { onConflict: 'storeId, methodKey' });
          }
        }

        // Sincronizar horarios de atención
        if (updatedSettings.businessHoursSchedule && updatedSettings.businessHoursSchedule.length > 0) {
          for (const sched of updatedSettings.businessHoursSchedule) {
            let dbDay = sched.day as string;
            if (dbDay === 'Miércoles') dbDay = 'Miercoles';
            if (dbDay === 'Sábado') dbDay = 'Sabado';

            let dbMode = 'con_horarios';
            if (sched.mode === 'abierto-24h') dbMode = 'abierto_24h';
            if (sched.mode === 'cerrado') dbMode = 'cerrado';

            const { data: savedSched } = await supabase
              .from('day_schedules')
              .upsert({
                storeId,
                day: dbDay,
                mode: dbMode,
              }, { onConflict: 'storeId, day' })
              .select('id')
              .single();

            if (savedSched?.id) {
              await supabase.from('time_ranges').delete().eq('scheduleId', savedSched.id);
              // Solo insertar rangos si el modo es estrictamente con horarios
              if (dbMode === 'con_horarios' && sched.ranges && sched.ranges.length > 0) {
                await supabase.from('time_ranges').insert(
                  sched.ranges.map((r) => ({
                    scheduleId: savedSched.id,
                    open: r.open,
                    close: r.close,
                  }))
                );
              }
            }
          }
        }

        // Sincronizar campos adicionales
        if (updatedSettings.orderFields !== undefined) {
          try {
            const { data: existingFields } = await supabase
              .from('order_fields')
              .select('id, name')
              .eq('storeId', storeId);

            const newFieldNames = new Set((updatedSettings.orderFields || []).map((f) => f.name));
            if (existingFields && existingFields.length > 0) {
              for (const ef of existingFields) {
                if (!newFieldNames.has(ef.name)) {
                  await supabase.from('order_fields').delete().eq('storeId', storeId).eq('id', ef.id);
                }
              }
            }
          } catch (delErr) {
            console.warn('Error purgando campos eliminados:', delErr);
          }

          if (updatedSettings.orderFields && updatedSettings.orderFields.length > 0) {
            for (let i = 0; i < updatedSettings.orderFields.length; i++) {
              const f = updatedSettings.orderFields[i];
              const isFieldActive = f.isActive ?? true;

              await supabase.from('order_fields').upsert({
                storeId,
                name: f.name,
                isActive: isFieldActive,
                isRequired: isFieldActive ? (f.isRequired ?? false) : false,
                type: f.type || 'text',
                description: isFieldActive ? (f.description || null) : null,
                clientNote: isFieldActive ? (f.clientNote || null) : null,
                options: isFieldActive ? (f.options || []) : [],
                optionsWithNotes: isFieldActive && f.optionsWithNotes && f.optionsWithNotes.length > 0 ? f.optionsWithNotes : null,
                shippingService: isFieldActive ? (f.shippingService || null) : null,
                fixedShippingCost: isFieldActive && f.shippingService === 'costo-fijo' && f.fixedShippingCost !== undefined ? f.fixedShippingCost : null,
                sortOrder: i,
              }, { onConflict: 'storeId, name' });
            }
          }
        }

        // Sincronizar cupones
        if (updatedSettings.coupons !== undefined) {
          try {
            const { data: existingCoupons } = await supabase
              .from('coupons')
              .select('id, code')
              .eq('storeId', storeId);

            const newCouponCodes = new Set((updatedSettings.coupons || []).map((c) => c.code.toUpperCase()));
            if (existingCoupons && existingCoupons.length > 0) {
              for (const ec of existingCoupons) {
                if (!newCouponCodes.has(ec.code.toUpperCase())) {
                  await supabase.from('coupons').delete().eq('storeId', storeId).eq('id', ec.id);
                }
              }
            }
          } catch (delErr) {
            console.warn('Error purgando cupones eliminados:', delErr);
          }

          if (updatedSettings.coupons && updatedSettings.coupons.length > 0) {
            for (const c of updatedSettings.coupons) {
              await supabase.from('coupons').upsert({
                storeId,
                code: c.code.toUpperCase(),
                title: c.title || null,
                description: c.description || null,
                type: c.type,
                value: c.value,
                minPurchase: c.minPurchase || 0,
                expirationDate: c.expirationDate || null,
                isActive: c.isActive,
              }, { onConflict: 'storeId, code' });
            }
          }
        }
      }
    } catch (e) {
      console.warn('Conexión Supabase offline o en proceso:', e);
    }

    // 4. Persistencia local indestructible
    if (typeof window !== 'undefined') {
      try {
        const storedKey = 'lidini_store_' + targetUsername;
        const prevDataStr = localStorage.getItem('lidini_store_' + currentSlug) || localStorage.getItem(storedKey);
        let prevData = prevDataStr ? JSON.parse(prevDataStr) : {};
        const merged = { ...prevData, ...updatedSettings, username: targetUsername };

        localStorage.setItem(storedKey, JSON.stringify(merged));
        localStorage.setItem('lidini_store_' + currentSlug, JSON.stringify(merged));

        // Registrar en lista global de comercios
        const allStoresStr = localStorage.getItem('lidini_all_stores');
        const allStores: string[] = allStoresStr ? JSON.parse(allStoresStr) : [];
        if (!allStores.includes(targetUsername)) allStores.push(targetUsername);
        if (!allStores.includes(currentSlug)) allStores.push(currentSlug);
        localStorage.setItem('lidini_all_stores', JSON.stringify(allStores));

        // Subcolecciones dedicadas para cero pérdida de datos en recargas
        if (updatedSettings.orderFields) {
          localStorage.setItem('lidini_order_fields_' + targetUsername, JSON.stringify(updatedSettings.orderFields));
          localStorage.setItem('lidini_order_fields_' + currentSlug, JSON.stringify(updatedSettings.orderFields));
        }
        if (updatedSettings.coupons) {
          localStorage.setItem('lidini_coupons_' + targetUsername, JSON.stringify(updatedSettings.coupons));
          localStorage.setItem('lidini_coupons_' + currentSlug, JSON.stringify(updatedSettings.coupons));
        }
        if (updatedSettings.paymentMethods) {
          localStorage.setItem('lidini_payment_methods_' + targetUsername, JSON.stringify(updatedSettings.paymentMethods));
          localStorage.setItem('lidini_payment_methods_' + currentSlug, JSON.stringify(updatedSettings.paymentMethods));
        }
        if (updatedSettings.minOrder) {
          localStorage.setItem('lidini_min_order_' + targetUsername, JSON.stringify(updatedSettings.minOrder));
          localStorage.setItem('lidini_min_order_' + currentSlug, JSON.stringify(updatedSettings.minOrder));
        }
        if (updatedSettings.businessHoursSchedule) {
          localStorage.setItem('lidini_schedule_' + targetUsername, JSON.stringify(updatedSettings.businessHoursSchedule));
          localStorage.setItem('lidini_schedule_' + currentSlug, JSON.stringify(updatedSettings.businessHoursSchedule));
        }

        if (targetUsername !== currentSlug) {
          const prodsStr = localStorage.getItem('lidini_products_' + currentSlug);
          if (prodsStr) localStorage.setItem('lidini_products_' + targetUsername, prodsStr);

          const catsStr = localStorage.getItem('lidini_categories_' + currentSlug);
          if (catsStr) localStorage.setItem('lidini_categories_' + targetUsername, catsStr);

          const txStr = localStorage.getItem('lidini_transactions_' + currentSlug);
          if (txStr) localStorage.setItem('lidini_transactions_' + targetUsername, txStr);

          const ordStr = localStorage.getItem('lidini_orders_' + currentSlug);
          if (ordStr) localStorage.setItem('lidini_orders_' + targetUsername, ordStr);

          localStorage.setItem('lidini_alias_' + currentSlug, targetUsername);
          localStorage.setItem('lidini_alias_' + targetUsername, targetUsername);
        }
      } catch (e) {
        console.warn('Error sincronizando localStorage:', e);
      }
    }

    return { success: true, newUsername: targetUsername };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración.' };
  }
}

// ----------------------------------------------------------------------------
// RESOLUCIÓN ROBUSTA DE TIENDA (USERNAME / ID / SESIÓN)
// ----------------------------------------------------------------------------

export async function resolveStoreRecord(slugOrUsername?: string): Promise<{ id: string; userId?: string; username: string; balance?: number } | null> {
  const clean = (slugOrUsername || '').toLowerCase().trim();

  if (clean) {
    const { data: direct } = await supabase
      .from('stores')
      .select('id, userId, username, balance')
      .eq('username', clean)
      .maybeSingle();
    if (direct?.id) return direct;

    const { data: byName } = await supabase
      .from('stores')
      .select('id, userId, username, balance')
      .ilike('businessName', clean)
      .maybeSingle();
    if (byName?.id) return byName;

    const { data: alt } = await supabase
      .from('stores')
      .select('id, userId, username, balance')
      .or(`id.eq.${sanitizeSlug(clean)},id.eq.store_${sanitizeSlug(clean)}`)
      .maybeSingle();
    if (alt?.id) return alt;

    // Fallback público si no tiene permisos sobre la tabla privada stores
    const { data: pubStore } = await supabase
      .from('public_stores')
      .select('id, username')
      .or(`username.eq.${clean},id.eq.${sanitizeSlug(clean)},id.eq.store_${sanitizeSlug(clean)}`)
      .maybeSingle();
    if (pubStore?.id) return { id: pubStore.id, username: pubStore.username };
  }

  // Fallback con usuario autenticado en la sesión activa
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      const { data: byUser } = await supabase
        .from('stores')
        .select('id, userId, username, balance')
        .eq('userId', session.user.id)
        .maybeSingle();
      if (byUser?.id) return byUser;
    }
  } catch {
    // Ignorar si no hay sesión
  }

  return null;
}

// ----------------------------------------------------------------------------
// PERSISTENCIA DIRECTA DE ESTADO DE CUENTA Y MEDIOS DE PAGO EN SUPABASE
// ----------------------------------------------------------------------------

export async function toggleStoreDisabledStatus(
  storeSlug: string,
  isDisabled: boolean,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const store = await resolveStoreRecord(storeSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada en la base de datos' };
    }

    const { error } = await supabase
      .from('stores')
      .update({
        isDisabled,
        disabledReason: reason || null,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', store.id);

    if (error) {
      return { success: false, error: error.message };
    }

    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('lidini_store_' + store.username);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          parsed.isDisabled = isDisabled;
          localStorage.setItem('lidini_store_' + store.username, JSON.stringify(parsed));
        } catch {
          // Ignorar
        }
      }
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar estado' };
  }
}

export async function updateStorePaymentMethodInSupabase(
  storeSlug: string,
  methodKey: 'cash' | 'transfer' | 'coordinate' | 'yapePlin',
  fields: {
    isActive: boolean;
    name?: string;
    instructions?: string | null;
    bankName?: string | null;
    accountHolder?: string | null;
    accountNumber?: string | null;
    cciOrAlias?: string | null;
    phone?: string | null;
    holderName?: string | null;
    adjustmentOption?: string;
    adjustmentUnit?: string;
    adjustmentAmount?: string | null;
    clientNote?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const store = await resolveStoreRecord(storeSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada en la base de datos' };
    }

    const isAct = fields.isActive;
    const adjOpt = isAct ? (fields.adjustmentOption || 'ninguna_opcion') : 'ninguna_opcion';
    const adjAmt = isAct && adjOpt !== 'ninguna_opcion' ? (fields.adjustmentAmount || '') : '';

    const payload: any = {
      storeId: store.id,
      methodKey,
      isActive: isAct,
      name: fields.name || (methodKey === 'cash' ? 'Efectivo' : methodKey === 'transfer' ? 'Transferencia' : methodKey === 'coordinate' ? 'A coordinar' : 'Yape / Plin'),
      instructions: isAct ? (fields.instructions || null) : null,
      bankName: isAct ? (fields.bankName || null) : null,
      accountHolder: isAct ? (fields.accountHolder || null) : null,
      accountNumber: isAct ? (fields.accountNumber || null) : null,
      cciOrAlias: isAct ? (fields.cciOrAlias || null) : null,
      phone: isAct ? (fields.phone || null) : null,
      holderName: isAct ? (fields.holderName || null) : null,
      adjustmentOption: adjOpt,
      adjustmentUnit: fields.adjustmentUnit || 'dolar',
      adjustmentAmount: adjAmt,
      clientNote: isAct ? (fields.clientNote || '') : '',
    };

    const { error } = await supabase
      .from('store_payment_methods')
      .upsert(payload, { onConflict: 'storeId, methodKey' });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar medio de pago' };
  }
}


// ----------------------------------------------------------------------------
// SINCRONIZACIÓN DE PRODUCTOS Y CATEGORÍAS
// ----------------------------------------------------------------------------

export async function syncProductToSupabase(product: Product, storeSlug?: string): Promise<void> {
  if (!product || !product.id || getDeletedProductIds().has(product.id)) {
    return;
  }

  let cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug && typeof window !== 'undefined') {
    const session = getActiveSession();
    if (session?.slug) {
      cleanSlug = session.slug.toLowerCase().trim();
    }
  }

  // 1. Persistencia local inmediata
  if (typeof window !== 'undefined' && cleanSlug) {
    try {
      const storedProds = localStorage.getItem('lidini_products_' + cleanSlug);
      let list: Product[] = storedProds ? JSON.parse(storedProds) : [];
      list = cleanLegacyMockProducts(list);
      const idx = list.findIndex((p) => p.id === product.id);
      if (idx >= 0) {
        list[idx] = product;
      } else {
        list = [product, ...list];
      }
      localStorage.setItem('lidini_products_' + cleanSlug, JSON.stringify(list));

      if (product.category) {
        const storedCats = localStorage.getItem('lidini_categories_' + cleanSlug);
        let cats: string[] = storedCats ? JSON.parse(storedCats) : [];
        if (!cats.includes(product.category)) {
          cats.push(product.category);
          localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(cats));
        }
      }
    } catch (e) {
      console.warn('Error guardando producto en storage local:', e);
    }
  }

  // 2. Persistencia en Supabase si está disponible
  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) {
      console.warn('No se pudo encontrar tienda activa para sincronizar producto:', cleanSlug);
      return;
    }

    // Si cleanSlug estaba vacío pero se resolvió la tienda, actualizar storage con su username
    if (typeof window !== 'undefined' && store.username && store.username !== cleanSlug) {
      try {
        const storedProds = localStorage.getItem('lidini_products_' + store.username);
        let list: Product[] = storedProds ? JSON.parse(storedProds) : [];
        list = cleanLegacyMockProducts(list);
        const idx = list.findIndex((p) => p.id === product.id);
        if (idx >= 0) {
          list[idx] = product;
        } else {
          list = [product, ...list];
        }
        localStorage.setItem('lidini_products_' + store.username, JSON.stringify(list));
      } catch (e) {
        // Ignorar
      }
    }

    const categoryName = (product.category || 'General').trim();
    let categoryId: string | null = null;

    const { data: existingCat } = await supabase
      .from('categories')
      .select('id')
      .eq('storeId', store.id)
      .eq('name', categoryName)
      .maybeSingle();

    if (existingCat?.id) {
      categoryId = existingCat.id;
    } else {
      const newCatId = 'cat_' + Date.now();
      const { data: createdCat } = await supabase
        .from('categories')
        .insert({ 
          id: newCatId, 
          storeId: store.id, 
          name: categoryName,
          updatedAt: new Date().toISOString()
        })
        .select('id')
        .single();
      if (createdCat?.id) categoryId = createdCat.id;
    }

    const hasStk = product.hasStock ?? false;
    const isPromo = product.productType === 'Promocional:';

    const { error: prodErr } = await supabase.from('products').upsert({
      id: product.id,
      storeId: store.id,
      categoryId: categoryId,
      name: product.name,
      price: product.price,
      categoryName: categoryName,
      description: product.description || '',
      imageUrl: product.imageUrl || null,
      images: product.images || [],
      productType: product.productType || 'Disponible:',
      isAvailable: product.isAvailable,
      hasStock: hasStk,
      stockQuantity: hasStk ? (product.stockQuantity ?? null) : null,
      manageStock: hasStk ? (product.manageStock ?? false) : false,
      previousPrice: isPromo && product.previousPrice ? product.previousPrice : null,
      isFeatured: product.isFeatured ?? false,
      badges: product.badges || [],
      isArchived: product.isArchived ?? false,
      weight: product.weight || null,
      depth: product.depth || null,
      height: product.height || null,
      width: product.width || null,
      updatedAt: new Date().toISOString(),
    });

    if (prodErr) {
      console.error('Error guardando producto en Supabase:', prodErr);
      try {
        const fbRes = await fetch('/api/products/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product, storeSlug: cleanSlug }),
        });
        if (!fbRes.ok) throw new Error('Backend sync failed');
      } catch (fbErr) {
        if (prodErr.message.toLowerCase().includes('límite') || prodErr.message.toLowerCase().includes('limite')) {
          if (typeof window !== 'undefined') {
            alert(prodErr.message);
          }
          throw new Error(prodErr.message);
        }
      }
    } else {
      fetch('/api/products/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product, storeSlug: cleanSlug }),
      }).catch(() => {});
    }

    // Sincronizar límites de producto y archivado automático
    try {
      await supabase.rpc('sync_store_product_limits', { p_store_id: store.id });
    } catch (limErr) {
      // Ignorar
    }

    // Sincronizar variantes y opciones
    try {
      const { data: existingVariants } = await supabase
        .from('product_variants')
        .select('id, options:product_variant_options(id)')
        .eq('productId', product.id);

      const activeVariantIds = new Set<string>();

      if (product.variants && Array.isArray(product.variants) && product.variants.length > 0) {
        for (let vIdx = 0; vIdx < product.variants.length; vIdx++) {
          const v = product.variants[vIdx];
          const vId = v.id || `var_${Date.now()}_${vIdx}`;
          activeVariantIds.add(vId);

          await supabase.from('product_variants').upsert({
            id: vId,
            productId: product.id,
            title: v.title,
            isRequired: v.isRequired ?? false,
            selectionType: v.selectionType || 'una',
            minSelections: v.minSelections ?? null,
            maxSelections: v.maxSelections ?? null,
            sortOrder: vIdx,
          });

          // Sincronizar opciones de variante
          const existingVariantRecord = existingVariants?.find((ev: any) => ev.id === vId);
          const activeOptionIds = new Set<string>();

          if (v.options && Array.isArray(v.options)) {
            for (let oIdx = 0; oIdx < v.options.length; oIdx++) {
              const opt = v.options[oIdx];
              const optId = opt.id || `opt_${Date.now()}_${vIdx}_${oIdx}`;
              activeOptionIds.add(optId);

              const optHasStk = opt.hasStock ?? false;

              await supabase.from('product_variant_options').upsert({
                id: optId,
                variantId: vId,
                name: opt.name,
                price: opt.price || 0,
                hasStock: optHasStk,
                stockQuantity: optHasStk ? (opt.stockQuantity ?? null) : null,
                visible: opt.visible ?? true,
                sortOrder: oIdx,
              });
            }
          }

          // Eliminar opciones removidas en la variante
          if (existingVariantRecord?.options && Array.isArray(existingVariantRecord.options)) {
            for (const oldOpt of existingVariantRecord.options) {
              if (!activeOptionIds.has(oldOpt.id)) {
                await supabase.from('product_variant_options').delete().eq('id', oldOpt.id);
              }
            }
          }
        }
      }

      // Eliminar variantes removidas del producto
      if (existingVariants && existingVariants.length > 0) {
        for (const oldVar of existingVariants) {
          if (!activeVariantIds.has(oldVar.id)) {
            await supabase.from('product_variants').delete().eq('id', oldVar.id);
          }
        }
      }
    } catch (varErr) {
      console.warn('Error sincronizando variantes de producto:', varErr);
    }
  } catch (err) {
    console.warn('Error sincronizando producto con Supabase:', err);
  }
}

export async function deleteProductFromSupabase(
  productId: string,
  storeSlug?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();

  // 1. Registrar inmediatamente en lista de tombstones y purgar de TODO el almacenamiento local
  if (typeof window !== 'undefined') {
    try {
      const deletedSet = getDeletedProductIds();
      deletedSet.add(productId);
      const arr = Array.from(deletedSet).slice(-200);
      localStorage.setItem('lidini_deleted_product_ids', JSON.stringify(arr));

      // Limpiar de todas las llaves posibles de localStorage relacionadas con productos y tiendas
      const keysToRemoveFrom: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('lidini_products_') || k.startsWith('lidini_store_') || k.includes('products'))) {
          keysToRemoveFrom.push(k);
        }
      }

      for (const k of keysToRemoveFrom) {
        try {
          const raw = localStorage.getItem(k);
          if (raw && raw.includes(productId)) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((p: any) => p && p.id !== productId);
              localStorage.setItem(k, JSON.stringify(filtered));
            } else if (parsed && Array.isArray(parsed.products)) {
              parsed.products = parsed.products.filter((p: any) => p && p.id !== productId);
              localStorage.setItem(k, JSON.stringify(parsed));
            }
          }
        } catch {
          // Ignorar errores de parseo
        }
      }
    } catch (storageErr) {
      console.warn('Error purgando producto de almacenamiento local:', storageErr);
    }
  }

  let dbDeleted = false;

  // 2. Eliminación garantizada mediante API backend (Prisma / PostgreSQL)
  try {
    const res = await fetch('/api/products/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, storeSlug: cleanSlug }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success) {
        dbDeleted = true;
      }
    }
  } catch (apiErr) {
    console.warn('API /api/products/delete fallback a Supabase client:', apiErr);
  }

  // 3. Sincronización complementaria vía Supabase client
  try {
    const { error: sbErr } = await supabase.from('products').delete().eq('id', productId);
    if (!sbErr) {
      dbDeleted = true;
    } else {
      console.warn('Supabase delete status:', sbErr);
    }

    if (cleanSlug) {
      const store = await resolveStoreRecord(cleanSlug);
      if (store?.id) {
        await supabase.rpc('sync_store_product_limits', { p_store_id: store.id });
      }
    }
  } catch (err) {
    console.warn('Error eliminando producto de Supabase:', err);
  }

  return { success: dbDeleted };
}

/**
 * Dar de baja el plan activo y regresar al Plan Gratuito (máx 15 productos)
 * Sincroniza y archiva automáticamente los productos que excedan los 15 permitidos.
 */
export async function cancelAndDowngradeToFreePlan(storeSlug: string): Promise<{ success: boolean; error?: string; subscription?: any }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return { success: false, error: 'Tienda no encontrada.' };

    const { data, error } = await supabase.rpc('cancel_and_downgrade_to_free_plan', {
      p_store_id: store.id,
    });

    if (error) {
      console.error('Error al dar de baja el plan:', error);
      return { success: false, error: error.message };
    }

    if (typeof window !== 'undefined') {
      const sub = {
        planName: 'PRUEBA_GRATUITA',
        productLimit: 15,
        planMaxProducts: '15',
        planConfigName: 'Plan Gratuito',
        planIsActive: true,
        isCancelled: true,
      };
      localStorage.setItem('lidini_subscription_' + cleanSlug, JSON.stringify(sub));
      localStorage.setItem('lidini_sub_' + cleanSlug, JSON.stringify(sub));
    }

    return { success: true, subscription: data };
  } catch (err: any) {
    console.error('Excepción al dar de baja el plan:', err);
    return { success: false, error: err.message || 'Error inesperado al dar de baja el plan.' };
  }
}

/**
 * Forzar sincronización de límites de productos y archivado automático para una tienda
 */
export async function syncStoreProductLimits(storeSlug: string): Promise<any> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return null;
    const { data } = await supabase.rpc('sync_store_product_limits', { p_store_id: store.id });
    return data;
  } catch (e) {
    console.warn('Error en syncStoreProductLimits:', e);
    return null;
  }
}

export async function addCategoryToSupabase(categoryName: string, storeSlug: string): Promise<void> {
  const cleanCat = categoryName.trim();
  const cleanSlug = storeSlug.toLowerCase().trim();
  if (!cleanCat) return;

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_categories_' + cleanSlug);
      let list: string[] = stored ? JSON.parse(stored) : [];
      if (!list.includes(cleanCat)) {
        list.push(cleanCat);
        localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(list));
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('categories').upsert({
      id: 'cat_' + Date.now(),
      storeId: store.id,
      name: cleanCat,
    }, { onConflict: 'storeId, name' });
  } catch (err) {
    console.warn('Error agregando categoría a Supabase:', err);
  }
}

export async function deleteCategoryFromSupabase(categoryName: string, storeSlug: string): Promise<void> {
  const cleanCat = categoryName.trim();
  const cleanSlug = storeSlug.toLowerCase().trim();
  if (!cleanCat) return;

  if (typeof window !== 'undefined') {
    try {
      const storedCats = localStorage.getItem('lidini_categories_' + cleanSlug);
      if (storedCats) {
        const list: string[] = JSON.parse(storedCats);
        localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(list.filter((c) => c !== cleanCat)));
      }

      const storedProds = localStorage.getItem('lidini_products_' + cleanSlug);
      if (storedProds) {
        const prods: Product[] = JSON.parse(storedProds);
        const updated = prods.map((p) => p.category === cleanCat ? { ...p, category: 'General' } : p);
        localStorage.setItem('lidini_products_' + cleanSlug, JSON.stringify(updated));
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('categories').delete().eq('storeId', store.id).eq('name', cleanCat);
    await supabase.from('products').update({ categoryName: 'General', categoryId: null }).eq('storeId', store.id).eq('categoryName', cleanCat);
  } catch (err) {
    console.warn('Error eliminando categoría en Supabase:', err);
  }
}

export async function syncCategoryRenameToSupabase(oldName: string, newName: string, storeSlug: string): Promise<void> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  const cleanSlug = storeSlug.toLowerCase().trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

  if (typeof window !== 'undefined') {
    try {
      const storedCats = localStorage.getItem('lidini_categories_' + cleanSlug);
      if (storedCats) {
        const list: string[] = JSON.parse(storedCats);
        localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(list.map((c) => c === cleanOld ? cleanNew : c)));
      }

      const storedProds = localStorage.getItem('lidini_products_' + cleanSlug);
      if (storedProds) {
        const prods: Product[] = JSON.parse(storedProds);
        const updated = prods.map((p) => p.category === cleanOld ? { ...p, category: cleanNew } : p);
        localStorage.setItem('lidini_products_' + cleanSlug, JSON.stringify(updated));
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('categories').update({ name: cleanNew }).eq('storeId', store.id).eq('name', cleanOld);
    await supabase.from('products').update({ categoryName: cleanNew }).eq('storeId', store.id).eq('categoryName', cleanOld);
  } catch (err) {
    console.warn('Error renombrando categoría en Supabase:', err);
  }
}

// ----------------------------------------------------------------------------
// CUPONES Y CAMPOS ADICIONALES
// ----------------------------------------------------------------------------

export async function deleteCouponFromSupabase(couponIdOrCode: string, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_coupons_' + cleanSlug);
      if (stored) {
        const list: Coupon[] = JSON.parse(stored);
        localStorage.setItem('lidini_coupons_' + cleanSlug, JSON.stringify(list.filter((c) => c.id !== couponIdOrCode && c.code !== couponIdOrCode)));
      }
      const st = localStorage.getItem('lidini_store_' + cleanSlug);
      if (st) {
        const store = JSON.parse(st);
        if (store.coupons) {
          store.coupons = store.coupons.filter((c: any) => c.id !== couponIdOrCode && c.code !== couponIdOrCode);
          localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(store));
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('coupons').delete().eq('storeId', store.id).or(`id.eq.${couponIdOrCode.replace(/[^A-Za-z0-9_-]/g, '')},code.eq.${couponIdOrCode.replace(/[^A-Za-z0-9_-]/g, '')}`);
  } catch (err) {
    console.warn('Error eliminando cupón en Supabase:', err);
  }
}

export async function deleteOrderFieldFromSupabase(fieldName: string, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_order_fields_' + cleanSlug);
      if (stored) {
        const list: OrderField[] = JSON.parse(stored);
        localStorage.setItem('lidini_order_fields_' + cleanSlug, JSON.stringify(list.filter((f) => f.name !== fieldName)));
      }
      const st = localStorage.getItem('lidini_store_' + cleanSlug);
      if (st) {
        const store = JSON.parse(st);
        if (store.orderFields) {
          store.orderFields = store.orderFields.filter((f: any) => f.name !== fieldName);
          localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(store));
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('order_fields').delete().eq('storeId', store.id).eq('name', fieldName);
  } catch (err) {
    console.warn('Error eliminando campo adicional en Supabase:', err);
  }
}

// ----------------------------------------------------------------------------
// PEDIDOS Y SALDO
// ----------------------------------------------------------------------------

export async function updateOrderStatusInSupabase(orderId: string, status: OrderStatus, storeSlug?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const keys = storeSlug ? ['lidini_orders_' + storeSlug.toLowerCase().trim()] : [];
      for (const k of keys) {
        const stored = localStorage.getItem(k);
        if (stored) {
          const list: Order[] = JSON.parse(stored);
          const updated = list.map((o) => o.id === orderId ? { ...o, status } : o);
          localStorage.setItem(k, JSON.stringify(updated));
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    await supabase.from('orders').update({ status }).eq('id', orderId);
  } catch (err) {
    console.warn('Error actualizando estado del pedido en Supabase:', err);
  }
}

export async function deleteOrderFromSupabase(orderId: string, storeSlug?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const keys = storeSlug ? ['lidini_orders_' + storeSlug.toLowerCase().trim()] : [];
      for (const k of keys) {
        const stored = localStorage.getItem(k);
        if (stored) {
          const list: Order[] = JSON.parse(stored);
          const filtered = list.filter((o) => o.id !== orderId);
          localStorage.setItem(k, JSON.stringify(filtered));
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    await supabase.from('order_items').delete().eq('orderId', orderId);
    await supabase.from('orders').delete().eq('id', orderId);
  } catch (err) {
    console.warn('Error eliminando pedido de Supabase:', err);
  }
}

export async function createOrderInSupabase(order: Order, storeSlug: string): Promise<boolean> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  // 1. Guardar en almacenamiento local
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_orders_' + cleanSlug);
      let list: Order[] = stored ? JSON.parse(stored) : [];
      list = cleanLegacyMockOrders(list);
      localStorage.setItem('lidini_orders_' + cleanSlug, JSON.stringify([order, ...list]));
    } catch (e) {
      // Ignorar
    }
  }

  // 2. Insertar en Supabase
  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return false;

    await supabase.from('orders').insert({
      id: order.id,
      storeId: store.id,
      dateStr: order.dateStr,
      amount: order.amount,
      currency: order.currency || 'PEN',
      status: order.status || 'Pendiente',
      customerName: order.customerName || null,
      customerPhone: order.customerPhone || null,
      paymentMethod: order.paymentMethod || null,
      deliveryMethod: order.deliveryMethod || null,
      shippingAddress: order.shippingAddress || null,
      notes: order.notes || null,
      additionalFieldValues: order.additionalFieldValues || null,
    });

    if (order.items && order.items.length > 0) {
      await supabase.from('order_items').insert(
        order.items.map((it) => ({
          id: it.id,
          orderId: order.id,
          productId: it.productId || null,
          name: it.name,
          price: it.price,
          quantity: it.quantity || 1,
        }))
      );
    }
    return true;
  } catch (err) {
    console.warn('Error creando pedido en Supabase:', err);
    return false;
  }
}

export async function addBalanceTransactionToSupabase(tx: BalanceTransaction, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_transactions_' + cleanSlug);
      let list: BalanceTransaction[] = stored ? JSON.parse(stored) : [];
      list = cleanLegacyMockTransactions(list);
      list = [tx, ...list.filter((t) => t.id !== tx.id)];
      localStorage.setItem('lidini_transactions_' + cleanSlug, JSON.stringify(list));
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;

    await supabase.from('balance_transactions').insert({
      id: tx.id,
      storeId: store.id,
      type: tx.type,
      title: tx.title,
      amount: tx.amount,
      bonusAmount: tx.bonusAmount || null,
      totalCredit: tx.totalCredit || null,
      date: tx.date,
      status: tx.status,
      receiptUrl: tx.receiptUrl || null,
      receiptName: tx.receiptName || null,
      operationCode: tx.operationCode || null,
      planName: tx.planName || null,
      approvedAt: tx.approvedAt || null,
    });
  } catch (err) {
    console.warn('Error registrando transacción en Supabase:', err);
  }
}

/**
 * Realiza el cobro de un plan con Saldo en Cuenta de manera ATÓMICA.
 * Clave técnica: ejecuta un UPDATE con WHERE balance >= amountPEN en la misma sentencia,
 * garantizando que dos cobros concurrentes nunca dejen el saldo en negativo.
 * Si la base de datos soporta RPC transaccional, ejecuta la función pay_plan_with_balance
 * que envuelve el UPDATE de balance, INSERT de transacción y UPDATE de suscripción en una sola transacción.
 */
export async function atomicPayPlanWithBalance(
  username: string,
  amountPEN: number,
  planName: string,
  billingCycle: 'mensual' | 'trimestral' | 'anual',
  expiryDateStr?: string
): Promise<{ success: boolean; newBalance?: number; error?: string; txId?: string; expiryDate?: string }> {
  const cleanSlug = username.toLowerCase().trim();
  const txId = 'TX-' + Date.now();

  // Calcular fecha de vencimiento dinámica según el ciclo de facturación
  let calculatedExpiryIso: string | undefined = undefined;
  if (expiryDateStr) {
    const parsed = new Date(expiryDateStr);
    if (!isNaN(parsed.getTime())) {
      calculatedExpiryIso = parsed.toISOString();
    }
  }

  if (!calculatedExpiryIso) {
    const targetDate = new Date();
    const monthsToAdd = billingCycle === 'anual' ? 12 : billingCycle === 'trimestral' ? 3 : 1;
    targetDate.setMonth(targetDate.getMonth() + monthsToAdd);
    calculatedExpiryIso = targetDate.toISOString();
  }

  try {
    // Invocación única y atómica a la función SQL transaccional en PostgreSQL
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('pay_plan_with_balance', {
      p_username: cleanSlug,
      p_amount: amountPEN,
      p_tx_id: txId,
      p_tx_title: `Pago ${planName} (Saldo)`,
      p_plan_name: planName,
      p_billing_cycle: billingCycle,
      p_expiry_date: calculatedExpiryIso
    });

    if (rpcErr) {
      console.error('Error invocando pay_plan_with_balance en Supabase:', rpcErr);
      return { 
        success: false, 
        error: rpcErr.message || 'Error al procesar el pago del plan en el servidor.' 
      };
    }

    if (!rpcRes || typeof rpcRes !== 'object') {
      return { 
        success: false, 
        error: 'Respuesta inválida del servidor al debitar saldo.' 
      };
    }

    if (!rpcRes.success) {
      return { 
        success: false, 
        error: rpcRes.error || 'Saldo insuficiente o tienda no encontrada.' 
      };
    }

    const confirmedNewBalance = Number(rpcRes.newBalance);
    const confirmedLimit = typeof rpcRes.productLimit === 'number' ? rpcRes.productLimit : null;
    const confirmedExpiry = rpcRes.expiryDate || calculatedExpiryIso;

    // Sincronizar almacenamiento local ÚNICAMENTE tras confirmación real del servidor
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('lidini_store_' + cleanSlug);
        if (stored) {
          const parsed = JSON.parse(stored);
          parsed.balance = confirmedNewBalance;
          localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(parsed));
        }
        const newSubData = {
          planName: rpcRes.planName || planName.toUpperCase().replace(/\s+/g, '_'),
          billingCycle,
          planExpiryDate: confirmedExpiry,
          planIsActive: true,
          isCancelled: false,
          productLimit: confirmedLimit,
          planMaxProducts: confirmedLimit ? String(confirmedLimit) : 'Sin límite',
        };
        localStorage.setItem('lidini_sub_' + cleanSlug, JSON.stringify(newSubData));
        localStorage.setItem('lidini_subscription_' + cleanSlug, JSON.stringify(newSubData));
      } catch (e) {
        // Ignorar errores de almacenamiento secundario
      }
    }

    return { 
      success: true, 
      newBalance: confirmedNewBalance, 
      txId: rpcRes.txId || txId,
      expiryDate: confirmedExpiry
    };
  } catch (err: any) {
    console.error('Error fatal procesando cobro atómico:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al procesar el cobro. No se realizó ningún cargo.'
    };
  }
}

export async function submitFeedbackToSupabase(storeSlug: string, message: string): Promise<boolean> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();

  if (typeof window !== 'undefined' && cleanSlug) {
    try {
      const stored = localStorage.getItem('lidini_feedbacks_' + cleanSlug);
      const list = stored ? JSON.parse(stored) : [];
      list.push({ message, date: new Date().toISOString() });
      localStorage.setItem('lidini_feedbacks_' + cleanSlug, JSON.stringify(list));
    } catch (e) {
      // Ignorar
    }
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    let resolvedUserId: string | null = store?.userId || null;

    if (!resolvedUserId) {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) resolvedUserId = session.user.id;
    }

    const { error } = await supabase.from('feedbacks').insert({
      storeId: store?.id || null,
      userId: resolvedUserId,
      message: message.trim(),
    });

    if (error) {
      console.warn('Error insertando feedback en Supabase:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error enviando feedback:', err);
    return false;
  }
}

export async function fetchNewsFromSupabase(): Promise<any[]> {
  try {
    const { data, error } = await supabase.from('news').select('*').order('createdAt', { ascending: false });
    if (!error && Array.isArray(data)) {
      return data;
    }
  } catch (err) {
    console.warn('Error al consultar tabla news en Supabase:', err);
  }

  return [];
}

// ----------------------------------------------------------------------------
// REGISTRO DE NUEVO COMERCIO Y CUENTA DE USUARIO (/signup)
// ----------------------------------------------------------------------------

export interface RegisterData {
  businessName: string;
  username: string;
  category: string;
  whatsappNumber: string;
  personalPhone: string;
  country: string;
  email: string;
  password: string;
}

export async function registerUserAndStore(
  data: RegisterData
): Promise<{
  success: boolean;
  store?: StoreSettings;
  requiresEmailConfirmation?: boolean;
  error?: string;
}> {
  const cleanEmail = data.email.trim().toLowerCase();
  const cleanPassword = data.password.trim();
  const cleanUsername = data.username.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
  const cleanBusinessName = data.businessName.trim();
  const cleanCategory = data.category.trim();
  const cleanWhatsapp = data.whatsappNumber.trim();
  const cleanPhone = data.personalPhone.trim() || cleanWhatsapp;
  const cleanCountry = data.country.trim() || 'Perú';

  if (!cleanBusinessName) {
    return { success: false, error: 'Por favor ingresa el nombre de tu comercio.' };
  }
  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, error: 'El nombre de usuario debe tener al menos 3 caracteres (letras, números o guiones).' };
  }
  if (!cleanCategory) {
    return { success: false, error: 'Por favor selecciona el rubro de tu comercio.' };
  }
  if (!cleanWhatsapp) {
    return { success: false, error: 'Por favor ingresa tu número de WhatsApp para recibir pedidos.' };
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Por favor ingresa un correo electrónico válido.' };
  }
  if (cleanPassword.length < 8) {
    return { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }

  try {
    // 1. Registro con Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: cleanEmail,
      password: cleanPassword,
    });

    if (authError || !authData.user) {
      return {
        success: false,
        error: translateAuthError(authError?.message || 'No se pudo registrar la cuenta.'),
      };
    }

    // 2. Si la sesión está activa (confirmación automática)
    if (authData.session) {
      // Invocación única al procedimiento almacenado register_store en el servidor
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('register_store', {
        p_username: cleanUsername,
        p_business_name: cleanBusinessName,
        p_category: cleanCategory,
        p_country: cleanCountry,
        p_whatsapp: cleanWhatsapp,
        p_phone: cleanPhone,
      });

      if (rpcErr || !rpcRes?.success) {
        return {
          success: false,
          error: rpcErr?.message || rpcRes?.error || 'Error al crear la tienda en el servidor.',
        };
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('lidini_just_registered_slug', cleanUsername);
      }

      const initialStore: StoreSettings = {
        ...initialSettings,
        username: cleanUsername,
        businessName: cleanBusinessName,
        category: cleanCategory,
        country: cleanCountry,
        whatsappNumber: cleanWhatsapp,
        personalPhone: cleanPhone,
        email: cleanEmail,
        balance: Number(rpcRes.initialBalance) || 29.60,
      };

      return { success: true, store: initialStore };
    }

    // 3. Si requiere confirmación de email (authData.session es null)
    if (typeof window !== 'undefined') {
      localStorage.setItem('lidini_pending_registration', JSON.stringify({
        username: cleanUsername,
        businessName: cleanBusinessName,
        category: cleanCategory,
        country: cleanCountry,
        whatsappNumber: cleanWhatsapp,
        personalPhone: cleanPhone,
      }));
    }

    return {
      success: true,
      requiresEmailConfirmation: true,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al registrar comercio.' };
  }
}

export async function completePendingStoreRegistration(): Promise<{
  success: boolean;
  slug?: string;
  error?: string;
}> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { success: false, error: 'No hay sesión de usuario activa.' };
    }

    const pendingStr = typeof window !== 'undefined' ? localStorage.getItem('lidini_pending_registration') : null;
    if (!pendingStr) {
      return { success: false, error: 'No se encontraron datos de registro pendientes.' };
    }

    const data = JSON.parse(pendingStr);
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('register_store', {
      p_username: data.username,
      p_business_name: data.businessName,
      p_category: data.category || 'General',
      p_country: data.country || 'Perú',
      p_whatsapp: data.whatsappNumber || '',
      p_phone: data.personalPhone || '',
    });

    if (rpcErr || !rpcRes?.success) {
      return {
        success: false,
        error: rpcErr?.message || rpcRes?.error || 'Error completando el registro de la tienda.',
      };
    }

    localStorage.removeItem('lidini_pending_registration');
    localStorage.setItem('lidini_just_registered_slug', rpcRes.username);
    return { success: true, slug: rpcRes.username };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al completar el registro.' };
  }
}

export async function getCurrentUserStoreSlug(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const { data: store } = await supabase
    .from('stores')
    .select('username')
    .eq('userId', session.user.id)
    .maybeSingle();

  return store?.username || null;
}
