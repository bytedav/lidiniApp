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
  initialProducts, 
  availableStores,
  initialOrderFields,
  initialPaymentMethods,
  initialCoupons,
  initialMinOrder,
  initialSchedule
} from '../mockData';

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

    if (userErr) {
      console.warn('Error consultando usuario en Supabase:', userErr.message);
    }

    if (user) {
      // Validar contraseña
      if (user.passwordHash !== cleanPassword) {
        return { success: false, error: 'Contraseña incorrecta.' };
      }

      // Obtener la tienda asociada al usuario
      const { data: store, error: storeErr } = await supabase
        .from('stores')
        .select('username')
        .eq('userId', user.id)
        .maybeSingle();

      if (!storeErr && store?.username) {
        return { success: true, slug: store.username };
      }

      // Buscar si hay tienda con el mismo email
      const { data: storeByEmail } = await supabase
        .from('stores')
        .select('username')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (storeByEmail?.username) {
        return { success: true, slug: storeByEmail.username };
      }

      return { success: false, error: 'No se encontró una tienda asignada a tu cuenta.' };
    }

    // 2. Fallback de seguridad estricto para cuentas semilla si la red falla
    const fallbackAccounts: Record<string, { pass: string; slug: string }> = {
      'pepe@tiendapepe.com': { pass: 'password123', slug: 'tiendapepe' },
      'belisario@tienda.com': { pass: 'password123', slug: 'belisario' },
      'demon1@lidini.com': { pass: 'password123', slug: 'demon1' },
    };

    const localAccount = fallbackAccounts[cleanEmail];
    if (localAccount && localAccount.pass === cleanPassword) {
      return { success: true, slug: localAccount.slug };
    }

    return { success: false, error: 'Correo o contraseña incorrectos.' };
  } catch (err: any) {
    return { success: false, error: 'Error al verificar credenciales. Intenta nuevamente.' };
  }
}

// ----------------------------------------------------------------------------
// CARGA REACTIVA MULTI-TABLA DE LA TIENDA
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

  // 1. Consultar tabla stores en Supabase por username
  let storeRow: any = null;
  try {
    const { data, error } = await supabase
      .from('stores')
      .select('*')
      .eq('username', cleanSlug)
      .maybeSingle();

    if (!error && data) {
      storeRow = data;
    }
  } catch (err) {
    console.warn('Error consultando tienda en Supabase:', err);
  }

  // 2. Verificar si coincide con una tienda conocida en seed o persistida localmente
  let localData: any = null;
  if (typeof window !== 'undefined') {
    try {
      const alias = localStorage.getItem('lidini_alias_' + cleanSlug);
      const s = localStorage.getItem('lidini_store_' + cleanSlug) || (alias ? localStorage.getItem('lidini_store_' + alias) : null);
      if (s) {
        localData = JSON.parse(s);
      }
    } catch (e) {
      // Ignorar errores de lectura
    }
  }

  const fallbackSettings = getStoreDataBySlug(cleanSlug);

  // Si no existe en Supabase NI en fallbackSettings NI en localData: redirigir
  if (!storeRow && !fallbackSettings && !localData) {
    return null;
  }

  // Configuración limpia base aislada por tenant (sin heredar datos privados de demon1)
  const baseSettings: StoreSettings = storeRow ? {
    businessName: storeRow.businessName || cleanSlug,
    username: storeRow.username || cleanSlug,
    description: storeRow.description ?? '',
    category: storeRow.category ?? '',
    whatsappNumber: storeRow.whatsappNumber ?? '',
    personalPhone: storeRow.personalPhone ?? '',
    country: storeRow.country ?? 'Perú',
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    keywords: storeRow.keywords ?? '',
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
    deliveryCost: storeRow.deliveryCost ? Number(storeRow.deliveryCost) : undefined,
    balance: storeRow.balance ? Number(storeRow.balance) : 0,
    isDisabled: storeRow.isDisabled ?? false,
    isWhatsappVerified: storeRow.isWhatsappVerified ?? false,
    isPersonalPhoneVerified: storeRow.isPersonalPhoneVerified ?? false,
    minOrder: {
      general: storeRow.minOrderGeneral ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery ? Number(storeRow.minOrderDelivery) : undefined,
    },
    paymentMethods: {
      cash: {
        isActive: true,
        instructions: 'Pago en efectivo al recibir el pedido.',
        adjustment: { type: 'none', value: 0, clientNote: '' },
        fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
      },
      transfer: {
        isActive: false,
        bankName: '',
        accountHolder: '',
        accountNumber: '',
        cciOrAlias: '',
        adjustment: { type: 'none', value: 0, clientNote: '' },
        fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
      },
      coordinate: {
        isActive: true,
        instructions: 'A coordinar.',
        adjustment: { type: 'none', value: 0, clientNote: '' },
        fieldConfig: { option: 'Ninguna opción', unit: '$', amount: '', clientNote: '' },
      },
      yapePlin: {
        isActive: false,
        phone: storeRow.whatsappNumber || '',
        holderName: storeRow.businessName || '',
        adjustment: { type: 'none', value: 0, clientNote: '' },
      },
    },
    orderFields: fallbackSettings?.orderFields ? JSON.parse(JSON.stringify(fallbackSettings.orderFields)) : JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: fallbackSettings?.coupons ? JSON.parse(JSON.stringify(fallbackSettings.coupons)) : JSON.parse(JSON.stringify(initialCoupons)),
    transactions: [],
    links: [],
  } : (fallbackSettings || {
    businessName: cleanSlug,
    username: cleanSlug,
    description: '',
    category: '',
    whatsappNumber: '',
    personalPhone: '',
    country: 'Perú',
    email: '',
    address: '',
    highlightMessage: '',
    keywords: '',
    isDisabled: false,
    isWhatsappVerified: false,
    isPersonalPhoneVerified: false,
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
    balance: 0,
    minOrder: JSON.parse(JSON.stringify(initialMinOrder)),
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: JSON.parse(JSON.stringify(initialCoupons)),
    transactions: [],
    links: [],
  });

  let resolvedSettings: StoreSettings = { ...baseSettings };
  let resolvedProducts: Product[] = [];
  let resolvedCategories: string[] = [];
  let resolvedBalance: number = baseSettings.balance || 0;
  let resolvedTransactions: BalanceTransaction[] = [];
  let resolvedOrders: Order[] = [];
  let resolvedSubscription: any = null;

  try {
    if (storeRow) {
      const storeId = storeRow.id;

      // 2. Consultar tabla products con variantes y opciones única y exclusivamente de esta tienda
      const { data: prodsData, error: prodsErr } = await supabase
        .from('products')
        .select('*, product_variants(*, product_variant_options(*))')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: true });

      if (!prodsErr && prodsData) {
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

      // 2b. Consultar tabla categories única y exclusivamente de esta tienda
      const { data: catsData, error: catsErr } = await supabase
        .from('categories')
        .select('name')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (!catsErr && catsData && catsData.length > 0) {
        resolvedCategories = catsData.map((c: any) => c.name);
      } else if (resolvedProducts.length > 0) {
        // Si no hay categorías explícitas, derivar solo de los productos propios de este tenant
        resolvedCategories = Array.from(new Set(resolvedProducts.map((p) => p.category).filter(Boolean)));
      } else {
        resolvedCategories = [];
      }

      // 3. Consultar horarios de atención y rangos
      const { data: schedData, error: schedErr } = await supabase
        .from('day_schedules')
        .select('*, time_ranges(*)')
        .eq('storeId', storeId);

      if (!schedErr && schedData && schedData.length > 0) {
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

      // 4. Consultar métodos de pago
      const { data: pmData, error: pmErr } = await supabase
        .from('store_payment_methods')
        .select('*')
        .eq('storeId', storeId);

      if (!pmErr && pmData && pmData.length > 0) {
        const pmConfig: PaymentMethodsConfig = { ...resolvedSettings.paymentMethods };
        for (const pm of pmData) {
          const adjOption = pm.adjustmentOption === 'descuento' ? 'Descuento' : pm.adjustmentOption === 'recargo' ? 'Recargo' : 'Ninguna opción';
          const adjUnit = pm.adjustmentUnit === 'porcentaje' ? '%' : '$';

          if (pm.methodKey === 'cash' && pmConfig.cash) {
            pmConfig.cash = {
              ...pmConfig.cash,
              isActive: pm.isActive,
              instructions: pm.instructions || pmConfig.cash.instructions,
              fieldConfig: {
                option: adjOption,
                unit: adjUnit,
                amount: pm.adjustmentAmount || '',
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
                amount: pm.adjustmentAmount || '',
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
                amount: pm.adjustmentAmount || '',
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

      // 5. Consultar tabla order_fields
      const { data: fieldsData, error: fieldsErr } = await supabase
        .from('order_fields')
        .select('*')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (!fieldsErr && fieldsData && fieldsData.length > 0) {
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

      // 6. Consultar tabla coupons
      const { data: couponsData, error: coupErr } = await supabase
        .from('coupons')
        .select('*')
        .eq('storeId', storeId);

      if (!coupErr && couponsData && couponsData.length > 0) {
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

      // 7. Consultar suscripción del comercio
      const { data: subData } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('storeId', storeId)
        .maybeSingle();

      if (subData) {
        resolvedSubscription = subData;
      }

      // 8. Consultar tabla balance_transactions
      const { data: txData, error: txErr } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('storeId', storeId)
        .order('date', { ascending: false });

      if (!txErr && txData && txData.length > 0) {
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

      // 9. Consultar tabla orders con items
      const { data: ordersData, error: ordersErr } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: false });

      if (!ordersErr && ordersData && ordersData.length > 0) {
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
    console.warn('Conexión con Supabase en espera o tabla no creada aún. Usando datos iniciales:', err);
  }

  // Cargar sobreescrituras locales si existen para mayor resiliencia
  if (typeof window !== 'undefined') {
    try {
      const localStoreStr = localStorage.getItem('lidini_store_' + cleanSlug) || localStorage.getItem('lidini_store_' + resolvedSettings.username);
      if (localStoreStr) {
        const localStore = JSON.parse(localStoreStr);
        resolvedSettings = {
          ...resolvedSettings,
          ...localStore,
          orderFields: (localStore.orderFields && Array.isArray(localStore.orderFields) && localStore.orderFields.length > 0) ? localStore.orderFields : resolvedSettings.orderFields,
          paymentMethods: localStore.paymentMethods ? { ...resolvedSettings.paymentMethods, ...localStore.paymentMethods } : resolvedSettings.paymentMethods,
          coupons: (localStore.coupons && Array.isArray(localStore.coupons)) ? localStore.coupons : resolvedSettings.coupons,
          minOrder: localStore.minOrder ? { ...resolvedSettings.minOrder, ...localStore.minOrder } : resolvedSettings.minOrder,
          businessHoursSchedule: (localStore.businessHoursSchedule && Array.isArray(localStore.businessHoursSchedule) && localStore.businessHoursSchedule.length > 0) ? localStore.businessHoursSchedule : resolvedSettings.businessHoursSchedule,
        };
      }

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

      const localProdsStr = localStorage.getItem('lidini_products_' + cleanSlug) || localStorage.getItem('lidini_products_' + resolvedSettings.username);
      if (localProdsStr) {
        const localProds = JSON.parse(localProdsStr);
        if (Array.isArray(localProds) && localProds.length > 0) {
          resolvedProducts = localProds;
        }
      }
      const localCatsStr = localStorage.getItem('lidini_categories_' + cleanSlug) || localStorage.getItem('lidini_categories_' + resolvedSettings.username);
      if (localCatsStr) {
        const localCats = JSON.parse(localCatsStr);
        if (Array.isArray(localCats) && localCats.length > 0) {
          resolvedCategories = localCats;
        }
      }
    } catch (e) {
      console.warn('Error leyendo cache local:', e);
    }
  }

  // Garantizar que orderFields nunca quede vacío
  if (!resolvedSettings.orderFields || resolvedSettings.orderFields.length === 0) {
    resolvedSettings.orderFields = JSON.parse(JSON.stringify(initialOrderFields));
  }

  return {
    settings: resolvedSettings,
    products: resolvedProducts,
    categories: resolvedCategories,
    balance: resolvedBalance,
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
        // Consultar si otra tienda ya tiene este username en Supabase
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
          console.warn('Error verificando unicidad de username en Supabase:', e);
        }

        // Consultar si pertenece a una tienda semilla distinta
        const otherSeed = availableStores.find((s) => s.slug === cleanNew && s.slug !== currentSlug);
        if (otherSeed) {
          return {
            success: false,
            error: `El nombre de usuario "${cleanNew}" ya está reservado por otra tienda. Por favor elige otro nombre.`,
          };
        }

        targetUsername = cleanNew;
      }
    }

    // 2. Construir payload completo con TODOS los campos de la base de datos
    const payload: Record<string, any> = {};
    if (targetUsername !== currentSlug) {
      payload.username = targetUsername;
    }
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

    // 3. Consultar la tienda actual en Supabase
    let storeId: string | null = null;
    let userId: string | null = null;
    try {
      const { data: store } = await supabase
        .from('stores')
        .select('id, userId')
        .eq('username', currentSlug)
        .maybeSingle();

      if (store?.id) {
        storeId = store.id;
        userId = store.userId;
      }
    } catch (err) {
      console.warn('Error buscando id de tienda en Supabase:', err);
    }

    // 4. Actualizar tabla stores en Supabase si está disponible
    if (storeId) {
      if (Object.keys(payload).length > 0) {
        const { error: updateErr } = await supabase
          .from('stores')
          .update(payload)
          .eq('id', storeId);

        if (updateErr) {
          console.error('Error actualizando stores en Supabase:', updateErr);
          if (updateErr.message?.includes('unique') || updateErr.code === '23505') {
            return {
              success: false,
              error: `El nombre de usuario "${targetUsername}" ya está registrado por otra tienda en la base de datos.`,
            };
          }
        }
      }

      // Actualizar e-mail del usuario autenticado si se modificó
      if (updatedSettings.email && userId) {
        await supabase
          .from('users')
          .update({ email: updatedSettings.email })
          .eq('id', userId);
      }

      // Sincronizar métodos de pago si se pasaron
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
            adjustmentAmount: pm.cash.fieldConfig?.amount || '',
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
            adjustmentAmount: pm.transfer.fieldConfig?.amount || '',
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
            adjustmentAmount: pm.coordinate.fieldConfig?.amount || '',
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

      // Sincronizar horarios de atención si se pasaron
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

      // Sincronizar campos adicionales en tabla order_fields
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

      // Sincronizar cupones en tabla coupons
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

    // 5. Persistencia local para resiliencia offline y garantía de cero pérdida de datos
    if (typeof window !== 'undefined') {
      try {
        const storedKey = 'lidini_store_' + targetUsername;
        const prevDataStr = localStorage.getItem('lidini_store_' + currentSlug) || localStorage.getItem(storedKey);
        let prevData = prevDataStr ? JSON.parse(prevDataStr) : {};
        const merged = { ...prevData, ...updatedSettings, username: targetUsername };
        localStorage.setItem(storedKey, JSON.stringify(merged));
        localStorage.setItem('lidini_store_' + currentSlug, JSON.stringify(merged));

        // Registrar en lidini_all_stores
        const allStoresStr = localStorage.getItem('lidini_all_stores');
        const allStores: string[] = allStoresStr ? JSON.parse(allStoresStr) : ['demon1', 'tiendapepe', 'belisario'];
        if (!allStores.includes(targetUsername)) {
          allStores.push(targetUsername);
        }
        if (!allStores.includes(currentSlug)) {
          allStores.push(currentSlug);
        }
        localStorage.setItem('lidini_all_stores', JSON.stringify(allStores));

        // Sub-colecciones dedicadas para máxima persistencia y cero pérdida en recarga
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

          // Registrar alias bidireccional
          localStorage.setItem('lidini_alias_' + currentSlug, targetUsername);
          localStorage.setItem('lidini_alias_' + targetUsername, targetUsername);
        }
      } catch (e) {
        console.warn('Error sincronizando localStorage:', e);
      }
    }

    return { success: true, newUsername: targetUsername };
  } catch (err: any) {
    console.warn('Error sincronizando configuración con Supabase:', err);
    return { success: false, error: err?.message || 'Error al guardar configuración.' };
  }
}

export async function deleteCouponFromSupabase(
  couponIdOrCode: string,
  storeSlug: string
): Promise<void> {
  try {
    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;
    await supabase.from('coupons').delete().eq('storeId', store.id).or(`id.eq.${couponIdOrCode},code.eq.${couponIdOrCode}`);
  } catch (err) {
    console.warn('Error eliminando cupón en Supabase:', err);
  }
}

export async function deleteOrderFieldFromSupabase(
  fieldName: string,
  storeSlug: string
): Promise<void> {
  try {
    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;
    await supabase.from('order_fields').delete().eq('storeId', store.id).eq('name', fieldName);
  } catch (err) {
    console.warn('Error eliminando campo adicional en Supabase:', err);
  }
}

export async function syncProductToSupabase(product: Product, storeSlug: string): Promise<void> {
  try {
    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;

    const categoryName = (product.category || 'General').trim();
    let categoryId: string | null = null;

    // 1. Asegurar que la categoría exista en la tabla categories de Supabase
    const { data: existingCat } = await supabase
      .from('categories')
      .select('id')
      .eq('storeId', store.id)
      .eq('name', categoryName)
      .maybeSingle();

    if (existingCat?.id) {
      categoryId = existingCat.id;
    } else {
      const newCatId = 'cat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const { data: createdCat, error: catErr } = await supabase
        .from('categories')
        .insert({
          id: newCatId,
          storeId: store.id,
          name: categoryName,
        })
        .select('id')
        .single();
      if (!catErr && createdCat?.id) {
        categoryId = createdCat.id;
      }
    }

    // 2. Insertar o actualizar producto vinculado a la categoría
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

    // 3. Sincronizar variantes y opciones
    const isUuid = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

    // Obtener variantes existentes en base de datos para este producto
    const { data: existingVariants } = await supabase
      .from('product_variants')
      .select('id, title')
      .eq('productId', product.id);

    const savedVariantIds: string[] = [];

    if (product.variants && product.variants.length > 0) {
      for (const v of product.variants) {
        const variantPayload: any = {
          productId: product.id,
          title: v.title || 'Variante',
          isRequired: v.isRequired ?? false,
          selectionType: v.selectionType || 'una',
          minSelections: v.minSelections ?? null,
          maxSelections: v.maxSelections ?? null,
        };

        if (isUuid(v.id)) {
          variantPayload.id = v.id;
        }

        const { data: savedVariant, error: vErr } = await supabase
          .from('product_variants')
          .upsert(variantPayload, { onConflict: 'productId, title' })
          .select('id')
          .single();

        if (vErr || !savedVariant?.id) {
          console.warn('Error guardando variante en Supabase:', vErr);
          continue;
        }

        const variantId = savedVariant.id;
        savedVariantIds.push(variantId);

        // Obtener opciones existentes en DB para esta variante
        const { data: existingOptions } = await supabase
          .from('product_variant_options')
          .select('id, name')
          .eq('variantId', variantId);

        const savedOptionIds: string[] = [];

        if (v.options && v.options.length > 0) {
          for (const opt of v.options) {
            const optionPayload: any = {
              variantId: variantId,
              name: opt.name || 'Opción',
              price: Number(opt.price) || 0,
              hasStock: opt.hasStock ?? false,
              stockQuantity: opt.hasStock ? (opt.stockQuantity ?? null) : null,
              visible: opt.visible ?? true,
            };

            if (isUuid(opt.id)) {
              optionPayload.id = opt.id;
            }

            const { data: savedOpt, error: optErr } = await supabase
              .from('product_variant_options')
              .upsert(optionPayload, { onConflict: 'variantId, name' })
              .select('id')
              .single();

            if (optErr) {
              console.warn('Error guardando opción de variante en Supabase:', optErr);
            } else if (savedOpt?.id) {
              savedOptionIds.push(savedOpt.id);
            }
          }
        }

        // Eliminar opciones que fueron eliminadas en la UI
        if (existingOptions && existingOptions.length > 0) {
          const optionsToDelete = existingOptions
            .filter((eo) => !savedOptionIds.includes(eo.id))
            .map((eo) => eo.id);

          if (optionsToDelete.length > 0) {
            await supabase.from('product_variant_options').delete().in('id', optionsToDelete);
          }
        }
      }
    }

    // Eliminar variantes que fueron eliminadas en la UI
    if (existingVariants && existingVariants.length > 0) {
      const variantsToDelete = existingVariants
        .filter((ev) => !savedVariantIds.includes(ev.id))
        .map((ev) => ev.id);

      if (variantsToDelete.length > 0) {
        await supabase.from('product_variants').delete().in('id', variantsToDelete);
      }
    }
  } catch (err) {
    console.warn('Error sincronizando producto y variantes con Supabase:', err);
  }
}

export async function syncCategoryRenameToSupabase(
  oldName: string,
  newName: string,
  storeSlug: string
): Promise<void> {
  try {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;

    await supabase
      .from('categories')
      .update({ name: cleanNew })
      .eq('storeId', store.id)
      .eq('name', cleanOld);

    await supabase
      .from('products')
      .update({ categoryName: cleanNew })
      .eq('storeId', store.id)
      .eq('categoryName', cleanOld);
  } catch (err) {
    console.warn('Error renombrando categoría en Supabase:', err);
  }
}

export async function addCategoryToSupabase(
  categoryName: string,
  storeSlug: string
): Promise<void> {
  try {
    const cleanCat = categoryName.trim();
    if (!cleanCat) return;

    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;

    const newCatId = 'cat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    await supabase
      .from('categories')
      .upsert({
        id: newCatId,
        storeId: store.id,
        name: cleanCat,
      }, { onConflict: 'storeId, name' });
  } catch (err) {
    console.warn('Error agregando categoría a Supabase:', err);
  }
}

export async function deleteCategoryFromSupabase(
  categoryName: string,
  storeSlug: string
): Promise<void> {
  try {
    const cleanCat = categoryName.trim();
    if (!cleanCat) return;

    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;

    // Eliminar categoría exclusiva de esta tienda
    await supabase
      .from('categories')
      .delete()
      .eq('storeId', store.id)
      .eq('name', cleanCat);

    // Actualizar productos de este tenant a categoría 'General'
    await supabase
      .from('products')
      .update({ categoryName: 'General', categoryId: null })
      .eq('storeId', store.id)
      .eq('categoryName', cleanCat);
  } catch (err) {
    console.warn('Error eliminando categoría en Supabase:', err);
  }
}

export async function deleteProductFromSupabase(productId: string): Promise<void> {
  try {
    await supabase.from('products').delete().eq('id', productId);
  } catch (err) {
    console.warn('Error eliminando producto de Supabase:', err);
  }
}

export async function updateOrderStatusInSupabase(orderId: string, status: OrderStatus): Promise<void> {
  try {
    await supabase.from('orders').update({ status }).eq('id', orderId);
  } catch (err) {
    console.warn('Error actualizando estado del pedido en Supabase:', err);
  }
}

export async function deleteOrderFromSupabase(orderId: string): Promise<void> {
  try {
    await supabase.from('order_items').delete().eq('orderId', orderId);
    await supabase.from('orders').delete().eq('id', orderId);
  } catch (err) {
    console.warn('Error eliminando pedido de Supabase:', err);
  }
}

export async function addBalanceTransactionToSupabase(
  tx: BalanceTransaction,
  storeSlug: string
): Promise<void> {
  try {
    const { data: store } = await supabase.from('stores').select('id, balance').eq('username', storeSlug).maybeSingle();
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

export async function submitFeedbackToSupabase(storeSlug: string, message: string): Promise<boolean> {
  try {
    const { data: store } = await supabase.from('stores').select('id, userId').eq('username', storeSlug).maybeSingle();
    await supabase.from('feedbacks').insert({
      storeId: store?.id || null,
      userId: store?.userId || null,
      message: message.trim(),
    });
    return true;
  } catch (err) {
    console.warn('Error enviando feedback:', err);
    return false;
  }
}

export async function fetchNewsFromSupabase(): Promise<any[]> {
  try {
    const { data, error } = await supabase.from('news').select('*').order('createdAt', { ascending: false });
    if (!error && data) {
      return data;
    }
  } catch (err) {
    console.warn('Error consultando novedades:', err);
  }
  return [];
}
