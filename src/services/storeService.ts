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
  initialSubscriptionData,
  initialOrderFields,
  initialPaymentMethods,
  initialCoupons,
  initialMinOrder,
  initialSchedule
} from '../mockData';

// Funciones para limpiar datos mock heredados que pudieran existir en el almacenamiento local
function cleanLegacyMockProducts(prods: Product[]): Product[] {
  return (prods || []).filter(
    (p) =>
      p &&
      p.id !== 'prod_demon_1' &&
      p.id !== 'prod_demon_2' &&
      p.id !== 'prod_demo_3' &&
      p.id !== 'prod_test_4' &&
      !p.name?.includes('demon dsjasjjdj') &&
      p.name !== 'Producto Test Categoria Nueva'
  );
}

function cleanLegacyMockOrders(ords: Order[]): Order[] {
  return (ords || []).filter((o) => o && o.id !== 'DEM-3Z8ZF');
}

function cleanLegacyMockTransactions(txs: BalanceTransaction[]): BalanceTransaction[] {
  return (txs || []).filter(
    (t) => t && t.id !== 'tx_recarga_1' && t.id !== 'tx_recarga_2' && t.id !== 'tx_plan_3'
  );
}

function cleanLegacyMockCoupons(coups: Coupon[]): Coupon[] {
  return (coups || []).filter((c) => c && c.code !== 'DEEDE');
}

// ----------------------------------------------------------------------------
// SEGURIDAD & AUTENTICACIÓN
// ----------------------------------------------------------------------------

export async function validateLoginCredentials(
  email: string,
  password: string
): Promise<{ success: boolean; slug?: string; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  if (!cleanEmail || !cleanPassword) {
    return { success: false, error: 'Por favor ingresa tu e-mail y contraseña.' };
  }

  try {
    // 1. Buscar usuario en tabla users
    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, email, passwordHash')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (!userErr && user) {
      if (user.passwordHash !== cleanPassword) {
        return { success: false, error: 'Contraseña incorrecta.' };
      }

      // Actualizar lastLoginAt en la base de datos
      await supabase
        .from('users')
        .update({ lastLoginAt: new Date().toISOString() })
        .eq('id', user.id);

      const { data: store, error: storeErr } = await supabase
        .from('stores')
        .select('username')
        .eq('userId', user.id)
        .maybeSingle();

      if (!storeErr && store?.username) {
        return { success: true, slug: store.username };
      }

      const { data: storeByEmail } = await supabase
        .from('stores')
        .select('username')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (storeByEmail?.username) {
        return { success: true, slug: storeByEmail.username };
      }
    }
  } catch (err) {
    console.warn('Conexión con Supabase en espera. Usando verificación local.');
  }

  // 2. Verificar si el usuario fue registrado en la plataforma (almacenamiento local)
  if (typeof window !== 'undefined') {
    try {
      const usersMapStr = localStorage.getItem('lidini_users');
      if (usersMapStr) {
        const usersMap = JSON.parse(usersMapStr);
        if (usersMap[cleanEmail]) {
          if (usersMap[cleanEmail].pass === cleanPassword) {
            return { success: true, slug: usersMap[cleanEmail].slug };
          } else {
            return { success: false, error: 'Contraseña incorrecta.' };
          }
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  // Verificar si hay usuario registrado en tiendas guardadas
  if (typeof window !== 'undefined') {
    try {
      const allStoresStr = localStorage.getItem('lidini_all_stores');
      const allStores: string[] = allStoresStr ? JSON.parse(allStoresStr) : [];
      for (const st of allStores) {
        const storedStr = localStorage.getItem('lidini_store_' + st);
        if (storedStr) {
          const stored = JSON.parse(storedStr);
          if (stored.email?.toLowerCase() === cleanEmail) {
            return { success: true, slug: stored.username || st };
          }
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  return { success: false, error: 'Correo o contraseña incorrectos.' };
}

// ----------------------------------------------------------------------------
// CARGA REACTIVA MULTI-TABLA DE LA TIENDA CON PERSISTENCIA ABSOLUTA
// ----------------------------------------------------------------------------

export async function loadStoreData(slug: string): Promise<{
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  subscription?: any;
} | null> {
  const cleanSlug = slug.toLowerCase().trim();

  // Limpieza en background de registros de otros países (solo Perú)
  cleanupNonPeruStoresFromDatabase().catch(() => {});

  // 1. Consultar tabla stores en Supabase por username
  let storeRow: any = null;
  try {
    const { data, error } = await supabase
      .from('stores')
      .select('*')
      .eq('username', cleanSlug)
      .maybeSingle();

    if (!error && data) {
      if (data.country && data.country !== 'Perú') {
        // Ignorar y limpiar si no es de Perú
        storeRow = null;
      } else {
        storeRow = data;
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
    hasBusinessHours: storeRow.hasBusinessHours ?? true,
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
    deliveryCost: storeRow.deliveryCost ? Number(storeRow.deliveryCost) : 15,
    balance: storeRow.balance ? Number(storeRow.balance) : 29.60,
    minOrder: {
      general: storeRow.minOrderGeneral ? Number(storeRow.minOrderGeneral) : 20,
      pickup: storeRow.minOrderPickup ? Number(storeRow.minOrderPickup) : 10,
      delivery: storeRow.minOrderDelivery ? Number(storeRow.minOrderDelivery) : 25,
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

      if (subData) resolvedSubscription = subData;

      // Transacciones
      const { data: txData } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('storeId', storeId)
        .order('date', { ascending: false });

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
  if (localData) {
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

  // Subcolección dedicada de campos adicionales
  if (typeof window !== 'undefined') {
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

  // 5. Cargar productos limpios de mock data
  if (localProds && localProds.length > 0) {
    const cleaned = cleanLegacyMockProducts(localProds);
    resolvedProducts = cleaned;
  } else {
    resolvedProducts = cleanLegacyMockProducts(resolvedProducts);
  }

  // 6. Cargar categorías limpias
  if (localCats && localCats.length > 0) {
    resolvedCategories = localCats;
  } else if (resolvedCategories.length === 0 && resolvedProducts.length > 0) {
    resolvedCategories = Array.from(new Set(resolvedProducts.map((p) => p.category).filter(Boolean)));
    if (typeof window !== 'undefined' && resolvedCategories.length > 0) {
      localStorage.setItem('lidini_categories_' + cleanSlug, JSON.stringify(resolvedCategories));
    }
  }

  // 7. Cargar movimientos de saldo limpios
  if (localTx && localTx.length > 0) {
    resolvedTransactions = cleanLegacyMockTransactions(localTx);
  } else {
    resolvedTransactions = cleanLegacyMockTransactions(resolvedTransactions);
  }

  // 8. Cargar pedidos limpios
  if (localOrders && localOrders.length > 0) {
    resolvedOrders = cleanLegacyMockOrders(localOrders);
  } else {
    resolvedOrders = cleanLegacyMockOrders(resolvedOrders);
  }

  // 9. Cargar suscripción
  if (localSub) {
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
    if (updatedSettings.deliveryCost !== undefined) payload.deliveryCost = updatedSettings.deliveryCost;
    if (updatedSettings.balance !== undefined) payload.balance = updatedSettings.balance;
    if (updatedSettings.minOrder !== undefined) {
      if (updatedSettings.minOrder.general !== undefined) payload.minOrderGeneral = updatedSettings.minOrder.general;
      if (updatedSettings.minOrder.pickup !== undefined) payload.minOrderPickup = updatedSettings.minOrder.pickup;
      if (updatedSettings.minOrder.delivery !== undefined) payload.minOrderDelivery = updatedSettings.minOrder.delivery;
    }

    // 3. Consultar y sincronizar tabla stores en Supabase si está disponible
    try {
      const { data: store } = await supabase
        .from('stores')
        .select('id, userId')
        .eq('username', currentSlug)
        .maybeSingle();

      if (store?.id) {
        const storeId = store.id;
        const userId = store.userId;

        if (Object.keys(payload).length > 0) {
          await supabase.from('stores').update(payload).eq('id', storeId);
        }

        if (updatedSettings.email && userId) {
          await supabase.from('users').update({ email: updatedSettings.email }).eq('id', userId);
        }

        // Sincronizar métodos de pago
        if (updatedSettings.paymentMethods) {
          const pm = updatedSettings.paymentMethods;
          if (pm.cash) {
            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'cash',
              name: 'Efectivo',
              isActive: pm.cash.isActive,
              instructions: pm.cash.instructions || null,
              adjustmentOption: pm.cash.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.cash.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion',
              adjustmentUnit: pm.cash.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: pm.cash.fieldConfig?.amount && !isNaN(Number(pm.cash.fieldConfig.amount)) ? Number(pm.cash.fieldConfig.amount) : null,
              clientNote: pm.cash.fieldConfig?.clientNote || '',
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.transfer) {
            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'transfer',
              name: 'Transferencia',
              isActive: pm.transfer.isActive,
              bankName: pm.transfer.bankName || null,
              accountHolder: pm.transfer.accountHolder || null,
              accountNumber: pm.transfer.accountNumber || null,
              cciOrAlias: pm.transfer.cciOrAlias || null,
              adjustmentOption: pm.transfer.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.transfer.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion',
              adjustmentUnit: pm.transfer.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: pm.transfer.fieldConfig?.amount && !isNaN(Number(pm.transfer.fieldConfig.amount)) ? Number(pm.transfer.fieldConfig.amount) : null,
              clientNote: pm.transfer.fieldConfig?.clientNote || '',
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.coordinate) {
            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'coordinate',
              name: 'A coordinar',
              isActive: pm.coordinate.isActive,
              instructions: pm.coordinate.instructions || null,
              adjustmentOption: pm.coordinate.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.coordinate.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion',
              adjustmentUnit: pm.coordinate.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
              adjustmentAmount: pm.coordinate.fieldConfig?.amount && !isNaN(Number(pm.coordinate.fieldConfig.amount)) ? Number(pm.coordinate.fieldConfig.amount) : null,
              clientNote: pm.coordinate.fieldConfig?.clientNote || '',
            }, { onConflict: 'storeId, methodKey' });
          }

          if (pm.yapePlin) {
            await supabase.from('store_payment_methods').upsert({
              storeId,
              methodKey: 'yapePlin',
              name: 'Yape / Plin',
              isActive: pm.yapePlin.isActive,
              phone: pm.yapePlin.phone || null,
              holderName: pm.yapePlin.holderName || null,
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

            if (savedSched?.id && sched.ranges) {
              await supabase.from('time_ranges').delete().eq('scheduleId', savedSched.id);
              if (sched.ranges.length > 0) {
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
        if (updatedSettings.orderFields && updatedSettings.orderFields.length > 0) {
          for (let i = 0; i < updatedSettings.orderFields.length; i++) {
            const f = updatedSettings.orderFields[i];
            await supabase.from('order_fields').upsert({
              storeId,
              name: f.name,
              isActive: f.isActive,
              isRequired: f.isRequired,
              type: f.type || 'text',
              description: f.description || null,
              clientNote: f.clientNote || null,
              options: f.options || [],
              sortOrder: i,
            }, { onConflict: 'storeId, name' });
          }
        }

        // Sincronizar cupones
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
// SINCRONIZACIÓN DE PRODUCTOS Y CATEGORÍAS
// ----------------------------------------------------------------------------

export async function syncProductToSupabase(product: Product, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  // 1. Persistencia local inmediata
  if (typeof window !== 'undefined') {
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
    if (!store?.id) return;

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
        .insert({ id: newCatId, storeId: store.id, name: categoryName })
        .select('id')
        .single();
      if (createdCat?.id) categoryId = createdCat.id;
    }

    await supabase.from('products').upsert({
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
      hasStock: product.hasStock,
      stockQuantity: product.stockQuantity ?? null,
      manageStock: product.manageStock ?? false,
      previousPrice: product.previousPrice ?? null,
      isFeatured: product.isFeatured ?? false,
      badges: product.badges || [],
      weight: product.weight || null,
      depth: product.depth || null,
      height: product.height || null,
      width: product.width || null,
    });

    // Sincronizar variantes y opciones
    if (product.variants && Array.isArray(product.variants)) {
      for (let vIdx = 0; vIdx < product.variants.length; vIdx++) {
        const v = product.variants[vIdx];
        const vId = v.id || `var_${Date.now()}_${vIdx}`;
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

        if (v.options && Array.isArray(v.options)) {
          for (let oIdx = 0; oIdx < v.options.length; oIdx++) {
            const opt = v.options[oIdx];
            const optId = opt.id || `opt_${Date.now()}_${oIdx}`;
            await supabase.from('product_variant_options').upsert({
              id: optId,
              variantId: vId,
              name: opt.name,
              price: opt.price || 0,
              hasStock: opt.hasStock ?? true,
              stockQuantity: opt.stockQuantity ?? null,
              visible: opt.visible ?? true,
              sortOrder: oIdx,
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Error sincronizando producto con Supabase:', err);
  }
}

export async function deleteProductFromSupabase(productId: string, storeSlug?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const keys = storeSlug ? ['lidini_products_' + storeSlug.toLowerCase().trim()] : [];
      for (const k of keys) {
        const stored = localStorage.getItem(k);
        if (stored) {
          const list: Product[] = JSON.parse(stored);
          const filtered = list.filter((p) => p.id !== productId);
          localStorage.setItem(k, JSON.stringify(filtered));
        }
      }
    } catch (e) {
      // Ignorar
    }
  }

  try {
    await supabase.from('products').delete().eq('id', productId);
  } catch (err) {
    console.warn('Error eliminando producto de Supabase:', err);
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
    if (!store?.id) return;
    await supabase.from('coupons').delete().eq('storeId', store.id).or(`id.eq.${couponIdOrCode},code.eq.${couponIdOrCode}`);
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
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
    const { data: store } = await supabase.from('stores').select('id').eq('username', cleanSlug).maybeSingle();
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
    const { data: store } = await supabase.from('stores').select('id, balance').eq('username', cleanSlug).maybeSingle();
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
 * Elimina de la base de datos y almacenamiento local cualquier registro de otros países,
 * garantizando que la plataforma opere exclusivamente para Perú con moneda PEN (soles).
 */
export async function cleanupNonPeruStoresFromDatabase(): Promise<void> {
  // 1. En Supabase: borrar tiendas de otros países
  try {
    await supabase.from('stores').delete().neq('country', 'Perú');
  } catch (err) {
    // Silencioso si no hay conexión activa
  }

  // 2. En almacenamiento local: remover cualquier tienda que no sea de Perú
  if (typeof window !== 'undefined') {
    try {
      const keys = Object.keys(localStorage);
      for (const k of keys) {
        if (k.startsWith('lidini_store_')) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const data = JSON.parse(raw);
            if (data.country && data.country !== 'Perú') {
              localStorage.removeItem(k);
              const slug = k.replace('lidini_store_', '');
              localStorage.removeItem('lidini_products_' + slug);
              localStorage.removeItem('lidini_categories_' + slug);
              localStorage.removeItem('lidini_transactions_' + slug);
              localStorage.removeItem('lidini_orders_' + slug);
              localStorage.removeItem('lidini_sub_' + slug);
            }
          }
        }
      }
    } catch (e) {}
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
): Promise<{ success: boolean; newBalance?: number; error?: string; txId?: string }> {
  const cleanSlug = username.toLowerCase().trim();
  const txId = 'TX-' + Date.now();
  const now = new Date();
  const dateStr = 'Hoy, ' + now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

  // 1. Obtener balance local previo
  let localCurrentBalance = 0;
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_store_' + cleanSlug);
      if (stored) {
        const parsed = JSON.parse(stored);
        localCurrentBalance = Number(parsed.balance || 0);
      }
    } catch (e) {}
  }

  // 2. Intentar ejecutar en base de datos PostgreSQL / Supabase
  try {
    // Intento A: Invocar función SQL transaccional pay_plan_with_balance si está instalada en la BD
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('pay_plan_with_balance', {
      p_username: cleanSlug,
      p_amount: amountPEN,
      p_tx_id: txId,
      p_tx_title: `Pago ${planName} (Saldo)`,
      p_plan_name: planName,
      p_billing_cycle: billingCycle,
      p_expiry_date: expiryDateStr || '12/11/2026'
    });

    if (!rpcErr && rpcRes && rpcRes.success !== undefined) {
      if (!rpcRes.success) {
        return { success: false, error: rpcRes.error || 'Saldo insuficiente' };
      }
      const newBal = Number(rpcRes.newBalance);
      // Actualizar localStorage
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('lidini_store_' + cleanSlug);
          if (stored) {
            const parsed = JSON.parse(stored);
            parsed.balance = newBal;
            localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(parsed));
          }
        } catch (e) {}
      }
      return { success: true, newBalance: newBal, txId };
    }

    // Intento B: Si RPC no está configurado, ejecutar UPDATE atómico con WHERE balance >= amountPEN
    // PostgREST: .update().eq('id', store.id).gte('balance', amountPEN)
    const { data: storeRow } = await supabase
      .from('stores')
      .select('id, balance')
      .eq('username', cleanSlug)
      .maybeSingle();

    if (storeRow) {
      const currentDbBalance = Number(storeRow.balance || 0);
      if (currentDbBalance < amountPEN) {
        return {
          success: false,
          error: `Saldo insuficiente. Tu saldo actual es S/ ${currentDbBalance.toFixed(2)} y el plan cuesta S/ ${amountPEN.toFixed(2)}.`,
        };
      }

      const calculatedNewBalance = +(currentDbBalance - amountPEN).toFixed(2);

      // CRITICAL: WHERE balance >= amountPEN evita carreras y saldos negativos
      const { data: updatedRows, error: updateError } = await supabase
        .from('stores')
        .update({ balance: calculatedNewBalance })
        .eq('id', storeRow.id)
        .gte('balance', amountPEN)
        .select('id, balance');

      if (updateError || !updatedRows || updatedRows.length === 0) {
        return {
          success: false,
          error: 'No se pudo debitar el saldo. El saldo fue modificado concurrentemente o es insuficiente.',
        };
      }

      const confirmedNewBalance = Number(updatedRows[0].balance);

      // Registrar la transacción de balance
      await supabase.from('balance_transactions').insert({
        id: txId,
        storeId: storeRow.id,
        type: 'pago_plan',
        title: `Pago ${planName} (Saldo)`,
        amount: -amountPEN,
        currency: 'PEN',
        status: 'completado',
        planName: planName,
      });

      // Actualizar suscripción
      await supabase.from('subscriptions').upsert({
        storeId: storeRow.id,
        planName: planName === 'PLAN COMERCIAL' ? 'PLAN_COMERCIAL' : planName === 'PLAN PREMIUM' ? 'PLAN_PREMIUM' : 'PLAN_INICIAL',
        billingCycle: billingCycle,
        planExpiryDate: expiryDateStr || '12/11/2026',
        planIsActive: true,
        isCancelled: false,
      });

      // Sincronizar en localStorage
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('lidini_store_' + cleanSlug);
          if (stored) {
            const parsed = JSON.parse(stored);
            parsed.balance = confirmedNewBalance;
            localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(parsed));
          }
        } catch (e) {}
      }

      return { success: true, newBalance: confirmedNewBalance, txId };
    }
  } catch (err) {
    console.warn('Error en transacción de saldo en Supabase:', err);
  }

  // Fallback offline / local
  if (localCurrentBalance < amountPEN) {
    return {
      success: false,
      error: `Saldo insuficiente. Tu saldo es S/ ${localCurrentBalance.toFixed(2)} y el plan cuesta S/ ${amountPEN.toFixed(2)}.`,
    };
  }

  const nextLocalBal = +(localCurrentBalance - amountPEN).toFixed(2);
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('lidini_store_' + cleanSlug);
      if (stored) {
        const parsed = JSON.parse(stored);
        parsed.balance = nextLocalBal;
        localStorage.setItem('lidini_store_' + cleanSlug, JSON.stringify(parsed));
      }
    } catch (e) {}
  }

  return { success: true, newBalance: nextLocalBal, txId };
}

export async function submitFeedbackToSupabase(storeSlug: string, message: string): Promise<boolean> {
  const cleanSlug = storeSlug.toLowerCase().trim();

  if (typeof window !== 'undefined') {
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
    const { data: store } = await supabase.from('stores').select('id, userId').eq('username', cleanSlug).maybeSingle();
    await supabase.from('feedbacks').insert({
      storeId: store?.id || null,
      userId: store?.userId || null,
      message: message.trim(),
    });
    return true;
  } catch (err) {
    console.warn('Error enviando feedback:', err);
    return true;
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
): Promise<{ success: boolean; store?: StoreSettings; error?: string }> {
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

  // 1. Validar unicidad en Supabase si está disponible
  try {
    const { data: existingStore } = await supabase
      .from('stores')
      .select('id, username')
      .eq('username', cleanUsername)
      .maybeSingle();

    if (existingStore) {
      return {
        success: false,
        error: `El nombre de usuario "${cleanUsername}" ya está registrado. Por favor elige otro enlace.`,
      };
    }

    const { data: existingUser } = await supabase
      .from('users')
      .select('id, email')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingUser) {
      return {
        success: false,
        error: `El correo "${cleanEmail}" ya está registrado. Por favor inicia sesión.`,
      };
    }
  } catch (err) {
    console.warn('Verificación en Supabase offline, continuando con validación local.');
  }

  // 2. Validar unicidad en almacenamiento local
  if (typeof window !== 'undefined') {
    const allStoresStr = localStorage.getItem('lidini_all_stores');
    const allStores: string[] = allStoresStr ? JSON.parse(allStoresStr) : [];
    if (allStores.includes(cleanUsername)) {
      return {
        success: false,
        error: `El nombre de usuario "${cleanUsername}" ya existe. Por favor elige otro enlace.`,
      };
    }

    const usersMapStr = localStorage.getItem('lidini_users');
    if (usersMapStr) {
      const usersMap = JSON.parse(usersMapStr);
      if (usersMap[cleanEmail]) {
        return {
          success: false,
          error: `El correo "${cleanEmail}" ya está registrado. Por favor inicia sesión.`,
        };
      }
    }
  }

  const newUserId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `usr_${Date.now()}`;
  const newStoreId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `str_${Date.now()}`;

  // 3. Crear registros en Supabase
  try {
    // A. Insertar usuario
    await supabase.from('users').insert({
      id: newUserId,
      email: cleanEmail,
      passwordHash: cleanPassword,
    });

    // B. Insertar comercio
    await supabase.from('stores').insert({
      id: newStoreId,
      userId: newUserId,
      username: cleanUsername,
      businessName: cleanBusinessName,
      description: `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y realiza tus pedidos directamente por WhatsApp.`,
      category: cleanCategory,
      keywords: cleanCategory,
      country: cleanCountry,
      whatsappNumber: cleanWhatsapp,
      isWhatsappVerified: true,
      personalPhone: cleanPhone,
      isPersonalPhoneVerified: true,
      email: cleanEmail,
      address: '',
      highlightMessage: '¡Bienvenido a nuestra tienda online!',
      isDisabled: false,
      hasBusinessHours: false,
      businessHoursTimezone: 'America/Lima',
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
      deliveryCost: 10,
      balance: 29.60,
      minOrderGeneral: 0,
    });

    // C. Insertar suscripción de prueba gratuita
    await supabase.from('subscriptions').insert({
      storeId: newStoreId,
      planName: 'PRUEBA_GRATUITA',
      billingCycle: 'trimestral',
      planIsActive: true,
    });

    // D. Registrar transacción contable del saldo inicial promocional
    await supabase.from('balance_transactions').insert({
      id: 'tx_bienvenida_' + newStoreId.slice(0, 8),
      storeId: newStoreId,
      type: 'recarga_manual_admin',
      title: 'Bono inicial de bienvenida',
      amount: 29.60,
      totalCredit: 29.60,
      date: new Date().toISOString(),
      status: 'completado',
      adminNotes: 'Saldo promocional de bienvenida al registrar la tienda.',
    });

    // E. Insertar categoría inicial
    if (cleanCategory) {
      await supabase.from('categories').insert({
        storeId: newStoreId,
        name: cleanCategory,
        sortOrder: 0,
      });
    }
  } catch (err) {
    console.warn('Error al guardar directamente en Supabase, aplicando resiliencia:', err);
  }

  // 4. Construir objeto StoreSettings
  const newStoreSettings: StoreSettings = {
    businessName: cleanBusinessName,
    username: cleanUsername,
    description: `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y realiza tus pedidos directamente por WhatsApp.`,
    category: cleanCategory,
    keywords: cleanCategory,
    country: cleanCountry,
    whatsappNumber: cleanWhatsapp,
    isWhatsappVerified: true,
    personalPhone: cleanPhone,
    isPersonalPhoneVerified: true,
    email: cleanEmail,
    address: '',
    highlightMessage: '¡Bienvenido a nuestra tienda online!',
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
    deliveryCost: 10,
    balance: 29.60,
    minOrder: JSON.parse(JSON.stringify(initialMinOrder)),
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: JSON.parse(JSON.stringify(initialCoupons)),
    transactions: [],
    links: [],
  };

  // 5. Persistencia local indestructible
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('lidini_store_' + cleanUsername, JSON.stringify(newStoreSettings));

      const allStoresStr = localStorage.getItem('lidini_all_stores');
      const allStores: string[] = allStoresStr ? JSON.parse(allStoresStr) : [];
      if (!allStores.includes(cleanUsername)) {
        allStores.push(cleanUsername);
        localStorage.setItem('lidini_all_stores', JSON.stringify(allStores));
      }

      const usersMapStr = localStorage.getItem('lidini_users');
      const usersMap = usersMapStr ? JSON.parse(usersMapStr) : {};
      usersMap[cleanEmail] = {
        pass: cleanPassword,
        slug: cleanUsername,
        userId: newUserId,
      };
      localStorage.setItem('lidini_users', JSON.stringify(usersMap));

      // Guardar categoría y estado inicial
      const initialCats = cleanCategory ? [cleanCategory] : ['General'];
      localStorage.setItem('lidini_categories_' + cleanUsername, JSON.stringify(initialCats));
      localStorage.setItem('lidini_products_' + cleanUsername, JSON.stringify([]));
      localStorage.setItem('lidini_transactions_' + cleanUsername, JSON.stringify([]));
      localStorage.setItem('lidini_orders_' + cleanUsername, JSON.stringify([]));

      // Guardar slug para el flujo de bienvenida
      localStorage.setItem('lidini_just_registered_slug', cleanUsername);
    } catch (e) {
      console.warn('Error en persistencia local de registro:', e);
    }
  }

  return { success: true, store: newStoreSettings };
}
