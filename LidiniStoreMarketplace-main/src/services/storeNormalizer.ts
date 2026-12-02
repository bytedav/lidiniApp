import type {
  Store,
  StorePaymentConfig,
  StoreManualPaymentMethod,
  ShippingZone,
  ShippingDeliveryType,
  Promotion,
  AdditionalCheckoutField,
  WebBuilderPublished,
  Product,
  ProductVariant,
  VariantOption,
  Category,
} from '../types/store.ts';
import { isProductHidden, getCurrencyInfo, normalizeProductType, stripDescriptionLinks } from '../utils/formatters.ts';

export const STORE_PUBLIC_SELECT = `
  id,
  username,
  businessName,
  description,
  category,
  whatsappNumber,
  isWhatsappVerified,
  country,
  currency,
  address,
  highlightMessage,
  keywords,
  targetAudience,
  websiteUrl,
  hasBusinessHours,
  businessHoursTimezone,
  facebookPage,
  instagramUser,
  twitterUser,
  tiktokUser,
  primaryColor,
  isDarkMode,
  hideDecimals,
  groupingMode,
  layoutBlock,
  logoUrl,
  bannerUrl,
  mobileBannerUrl,
  minOrderGeneral,
  minOrderPickup,
  minOrderDelivery,
  webBuilderPublished,
  cajaAskName,
  cajaAskEmail,
  cajaAskNote,
  isDisabled,
  disabledReason,
  createdAt
`;

export const PRODUCT_WITH_VARIANTS_SELECT = `
  id,
  storeId,
  categoryId,
  name,
  price,
  previousPrice,
  description,
  images,
  productType,
  isAvailable,
  hasStock,
  stockQuantity,
  manageStock,
  isArchived,
  isFeatured,
  badges,
  sortOrder,
  weight,
  depth,
  height,
  width,
  sku,
  barcode,
  wholesaleMinQuantity,
  wholesaleMinMessage,
  wholesaleSumVariants,
  wholesaleTiers:product_wholesale_tiers(
    id,
    productId,
    minQuantity,
    unitPrice,
    sortOrder
  ),
  variants:product_variants(
    id,
    productId,
    title,
    isRequired,
    selectionType,
    minSelections,
    maxSelections,
    sortOrder,
    options:product_variant_options(
      id,
      variantId,
      name,
      price,
      visible,
      hasStock,
      manageStock,
      stockQuantity,
      sortOrder,
      sku,
      barcode,
      imageUrl
    )
  )
`;

export const CATEGORY_SELECT = 'id, storeId, name, sortOrder, isVisible, imageUrl';

export const SHIPPING_ZONE_SELECT = `
  id,
  storeId,
  name,
  isActive,
  regions,
  sortOrder,
  deliveryTypes:shipping_delivery_types(
    id,
    zoneId,
    template,
    customName,
    isReady,
    costMode,
    fixedCost,
    minCost,
    maxCost,
    freeShippingFrom,
    carrierReference,
    deliveryDaysMode,
    otherSchedulesNote,
    pickupPointName,
    pickupAddress,
    pickupMapsUrl,
    pickupReadyValue,
    pickupReadyUnit,
    pickupCutoffTime,
    pickupPromiseText,
    pickupPromiseAuto,
    paymentAhead,
    paymentOnDelivery,
    allowPartialPayments,
    partialPaymentUnit,
    partialPaymentMin,
    requiredFields,
    customGuideField,
    additionalRules,
    sortOrder,
    deliverySchedules:shipping_schedule_promises(
      id,
      deliveryTypeId,
      from,
      to,
      promise,
      sortOrder
    ),
    pickupHours:shipping_pickup_day_schedules(
      id,
      deliveryTypeId,
      day,
      isOpen,
      sortOrder,
      slots:shipping_pickup_time_slots(
        id,
        pickupDayId,
        open,
        close,
        sortOrder
      )
    )
  )
`;

export function resolveImageUrlWithBase(url?: string | null, r2PublicUrl = 'https://cdn.lidini.com'): string {
  if (!url || typeof url !== 'string' || !url.trim()) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return `${r2PublicUrl.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`;
}

export function toNumberOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : parseFloat(String(val));
  return isNaN(n) ? null : n;
}

export function normalizePromotionRecord(p: any): Promotion {
  return {
    id: p.id,
    storeId: p.storeId,
    name: p.name || '',
    type: p.type || 'descuento',
    discountMode: p.discountMode || null,
    discountValue: toNumberOrNull(p.discountValue),
    minPurchase: toNumberOrNull(p.minPurchase),
    maxDiscountCap: toNumberOrNull(p.maxDiscountCap),
    buyQuantity: p.buyQuantity ?? null,
    payQuantity: p.payQuantity ?? null,
    giftDescription: p.giftDescription || null,
    scope: p.scope || 'todo_catalogo',
    tagFilterMode: p.tagFilterMode || 'todos',
    firstPurchaseOnly: Boolean(p.firstPurchaseOnly),
    code: p.code || null,
    startDate: p.startDate || null,
    endDate: p.endDate || null,
    maxTotalUses: p.maxTotalUses ?? null,
    maxUsesPerCustomer: p.maxUsesPerCustomer ?? null,
    isActive: p.isActive !== false,
    promotionProducts: Array.isArray(p.promotionProducts) ? p.promotionProducts : [],
    promotionCategories: Array.isArray(p.promotionCategories) ? p.promotionCategories : [],
  };
}

export function normalizeCategoriesAndMap(
  rawCategories: any[],
  r2PublicUrl = 'https://cdn.lidini.com'
): {
  visibleCategories: Category[];
  hiddenCategoryIds: Set<string>;
  categoryMap: Map<string, string>;
} {
  const allRawCategories: any[] = Array.isArray(rawCategories) ? rawCategories : [];
  const hiddenCategoryIds = new Set<string>();
  const categoryMap = new Map<string, string>();
  const visibleCategories: Category[] = [];

  for (const c of allRawCategories) {
    if (c.isVisible === false) {
      hiddenCategoryIds.add(c.id);
      continue;
    }
    categoryMap.set(c.id, c.name);
    visibleCategories.push({
      id: c.id,
      storeId: c.storeId,
      name: c.name,
      sortOrder: c.sortOrder ?? 0,
      isVisible: c.isVisible !== false,
      imageUrl: c.imageUrl ? resolveImageUrlWithBase(c.imageUrl, r2PublicUrl) : null,
    });
  }

  return { visibleCategories, hiddenCategoryIds, categoryMap };
}

export function normalizeSingleProduct(
  p: any,
  categoryMap: Map<string, string>,
  hiddenCategoryIds?: Set<string>,
  r2PublicUrl = 'https://cdn.lidini.com'
): Product | null {
  if (!p || p.isArchived || isProductHidden(p.productType)) return null;
  if (p.categoryId && hiddenCategoryIds?.has(p.categoryId)) return null;

  const rawVariants = Array.isArray(p.variants) ? p.variants : [];
  const cleanVariants: ProductVariant[] = rawVariants
    .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((v: any) => {
      const rawOptions = Array.isArray(v.options) ? v.options : [];
      const cleanOptions: VariantOption[] = rawOptions
        .filter((opt: any) => opt.visible !== false)
        .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((opt: any) => ({
          ...opt,
          price: typeof opt.price === 'string' ? parseFloat(opt.price) : opt.price || 0,
          manageStock: Boolean(opt.manageStock),
          imageUrl: opt.imageUrl ? resolveImageUrlWithBase(opt.imageUrl, r2PublicUrl) : null,
        }));

      return {
        ...v,
        options: cleanOptions,
      };
    });

  const cleanWholesaleTiers = Array.isArray(p.wholesaleTiers)
    ? p.wholesaleTiers
        .map((t: any) => ({
          id: String(t.id),
          productId: String(t.productId || p.id),
          minQuantity: Math.max(1, Math.trunc(Number(t.minQuantity) || 1)),
          unitPrice: typeof t.unitPrice === 'string' ? parseFloat(t.unitPrice) : Number(t.unitPrice || 0),
          sortOrder: t.sortOrder ?? 0,
        }))
        .filter((t: any) => Number.isFinite(t.unitPrice) && t.unitPrice >= 0)
        .sort((a: any, b: any) => a.minQuantity - b.minQuantity || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    : [];

  const parsedWholesaleMinQty = Math.trunc(Number(p.wholesaleMinQuantity));
  const wholesaleMinQuantity =
    Number.isFinite(parsedWholesaleMinQty) && parsedWholesaleMinQty > 1 ? parsedWholesaleMinQty : 1;

  const normalizedType = normalizeProductType(p.productType);
  const normalizedIsAvailable =
    normalizedType === 'variante' || normalizedType === 'a_consultar' ? true : p.isAvailable;

  return {
    ...p,
    description: p.description ? stripDescriptionLinks(p.description) || null : null,
    isAvailable: normalizedIsAvailable,
    categoryName: p.categoryId ? categoryMap.get(p.categoryId) || '' : '',
    price: typeof p.price === 'string' ? parseFloat(p.price) : p.price || 0,
    previousPrice: p.previousPrice
      ? typeof p.previousPrice === 'string'
        ? parseFloat(p.previousPrice)
        : p.previousPrice
      : null,
    images: (() => {
      if (Array.isArray(p.images)) {
        return p.images.map((img: string) => resolveImageUrlWithBase(img, r2PublicUrl)).filter(Boolean);
      }
      if (typeof p.images === 'string' && p.images.trim()) {
        try {
          const parsed = JSON.parse(p.images);
          if (Array.isArray(parsed)) {
            return parsed.map((img: string) => resolveImageUrlWithBase(img, r2PublicUrl)).filter(Boolean);
          }
        } catch {
          // Single URL
        }
        return [resolveImageUrlWithBase(p.images, r2PublicUrl)];
      }
      return [];
    })(),
    variants: cleanVariants,
    wholesaleMinQuantity,
    wholesaleMinMessage: p.wholesaleMinMessage ? String(p.wholesaleMinMessage) : null,
    wholesaleSumVariants: p.wholesaleSumVariants !== false,
    wholesaleTiers: cleanWholesaleTiers,
    badges: (() => {
      if (!p.badges) return [];
      const rawBadges = Array.isArray(p.badges)
        ? p.badges
        : typeof p.badges === 'string'
        ? (() => {
            try {
              const parsed = JSON.parse(p.badges);
              return Array.isArray(parsed) ? parsed : [p.badges];
            } catch {
              return [p.badges];
            }
          })()
        : [];
      const ALLOWED_INSIGNIAS: Record<string, string> = {
        nuevo: 'Nuevo',
        'mas vendido': 'Más vendido',
        recomendado: 'Recomendado',
        'edicion limitada': 'Edición limitada',
      };
      const seen = new Set<string>();
      const clean: string[] = [];
      for (const item of rawBadges) {
        if (typeof item === 'string' && item.trim()) {
          const normalized = item
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          const canonical =
            ALLOWED_INSIGNIAS[normalized] ||
            Object.entries(ALLOWED_INSIGNIAS).find(([k]) => normalized.includes(k))?.[1];
          if (canonical && !seen.has(canonical)) {
            seen.add(canonical);
            clean.push(canonical);
          }
        }
      }
      return clean;
    })(),
  };
}

export function normalizePaymentConfig(
  rawConfig: any,
  r2PublicUrl = 'https://cdn.lidini.com'
): StorePaymentConfig | null {
  if (!rawConfig) return null;
  return {
    id: rawConfig.id,
    storeId: rawConfig.storeId,
    onlinePaymentEnabled: Boolean(rawConfig.onlinePaymentEnabled),
    mercadoPagoConnected: Boolean(rawConfig.mercadoPagoConnected),
    mercadoPagoAccountLabel: rawConfig.mercadoPagoAccountLabel || '',
    mercadoPagoConnectedAt: rawConfig.mercadoPagoConnectedAt || null,
    paymentTiming: rawConfig.paymentTiming || 'al_confirmar',
    qrAttachmentEnabled: Boolean(rawConfig.qrAttachmentEnabled),
    qrImages: Array.isArray(rawConfig.qrImages)
      ? rawConfig.qrImages.map((img: string) => resolveImageUrlWithBase(img, r2PublicUrl)).filter(Boolean)
      : [],
    notifyNewReceipts: Boolean(rawConfig.notifyNewReceipts),
    notifyBuyerRejection: rawConfig.notifyBuyerRejection !== false,
  };
}

export function normalizeManualPaymentMethods(
  rawList: any,
  r2PublicUrl = 'https://cdn.lidini.com'
): StoreManualPaymentMethod[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((pm: any) => pm.isActive === true)
    .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((pm: any) => ({
      id: pm.id,
      storeId: pm.storeId,
      paymentConfigId: pm.paymentConfigId || null,
      name: pm.name,
      instructions: pm.instructions || '',
      category: pm.category || 'Otro',
      isActive: Boolean(pm.isActive),
      qrAttachmentEnabled: Boolean(pm.qrAttachmentEnabled),
      qrImages: Array.isArray(pm.qrImages)
        ? pm.qrImages.map((img: string) => resolveImageUrlWithBase(img, r2PublicUrl)).filter(Boolean)
        : [],
      sortOrder: pm.sortOrder ?? 0,
    }));
}

export function normalizeShippingZones(rawZones: any): ShippingZone[] {
  if (!Array.isArray(rawZones)) return [];
  return rawZones
    .filter((z: any) => z.isActive === true)
    .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((z: any) => {
      const deliveryTypes: ShippingDeliveryType[] = Array.isArray(z.deliveryTypes)
        ? z.deliveryTypes
            .filter((dt: any) => dt.isReady === true)
            .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map((dt: any) => ({
              ...dt,
              requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields.filter(Boolean) : [],
              deliverySchedules: Array.isArray(dt.deliverySchedules)
                ? [...dt.deliverySchedules].sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                : [],
              pickupHours: Array.isArray(dt.pickupHours)
                ? [...dt.pickupHours]
                    .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                    .map((ph: any) => ({
                      ...ph,
                      slots: Array.isArray(ph.slots)
                        ? [...ph.slots].sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                        : [],
                    }))
                : [],
            }))
        : [];

      return {
        id: z.id,
        storeId: z.storeId,
        name: z.name,
        isActive: Boolean(z.isActive),
        regions: Array.isArray(z.regions) ? z.regions.filter(Boolean) : [],
        sortOrder: z.sortOrder ?? 0,
        deliveryTypes,
      };
    })
    .filter((z: ShippingZone) => z.deliveryTypes.length > 0);
}

export function normalizePromotions(rawPromos: any): Promotion[] {
  if (!Array.isArray(rawPromos)) return [];
  return rawPromos
    .filter((p: any) => p.isActive !== false)
    .map(normalizePromotionRecord);
}

export function normalizeStoreShellFields(
  raw: any,
  r2PublicUrl = 'https://cdn.lidini.com'
): Omit<
  Store,
  'products' | 'categories' | 'schedules' | 'paymentConfig' | 'manualPaymentMethods' | 'shippingZones' | 'promotions'
> {
  let parsedWebBuilder: WebBuilderPublished | null = null;
  if (raw.webBuilderPublished) {
    if (typeof raw.webBuilderPublished === 'string') {
      try {
        parsedWebBuilder = JSON.parse(raw.webBuilderPublished);
      } catch {
        parsedWebBuilder = null;
      }
    } else if (typeof raw.webBuilderPublished === 'object') {
      parsedWebBuilder = raw.webBuilderPublished as WebBuilderPublished;
    }
  }

  const rawCheckoutFields = (() => {
    const parseArr = (val: unknown): any[] => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'string' && val.trim()) {
        try {
          const parsed = JSON.parse(val);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    };
    return parseArr(parsedWebBuilder?.checkout?.additionalFields);
  })();

  const additionalCheckoutFields: AdditionalCheckoutField[] = rawCheckoutFields
    .filter((f: any) => f && typeof f.label === 'string' && f.label.trim() && f.isActive !== false)
    .map((f: any, idx: number) => ({
      id: String(f.id || `cf_${idx}`),
      type: String(f.type || 'text'),
      label: f.label.trim(),
      isActive: f.isActive !== false,
      required: Boolean(f.required),
      systemKey: f.systemKey ? String(f.systemKey) : null,
      placeholder: f.placeholder ? String(f.placeholder) : null,
      options: Array.isArray(f.options) ? f.options.map(String) : undefined,
    }));

  const minShippingEnabled = parsedWebBuilder?.checkout?.minShippingOrderEnabled;
  const rawMinDelivery = toNumberOrNull(raw.minOrderDelivery);
  const builderMinDelivery = toNumberOrNull(parsedWebBuilder?.checkout?.minShippingAmount);
  const effectiveMinDelivery =
    minShippingEnabled === false
      ? null
      : rawMinDelivery ?? (minShippingEnabled ? builderMinDelivery : null);

  return {
    ...raw,
    currency: getCurrencyInfo(raw.currency, raw.country).code,
    logoUrl: resolveImageUrlWithBase(raw.logoUrl || parsedWebBuilder?.design?.logoUrl, r2PublicUrl),
    bannerUrl: resolveImageUrlWithBase(raw.bannerUrl || parsedWebBuilder?.design?.bannerUrl, r2PublicUrl),
    mobileBannerUrl: resolveImageUrlWithBase(raw.mobileBannerUrl || parsedWebBuilder?.design?.mobileBannerUrl, r2PublicUrl),
    primaryColor: raw.primaryColor || parsedWebBuilder?.design?.primaryColor || '#1e5144',
    hideDecimals:
      typeof raw.hideDecimals === 'boolean'
        ? raw.hideDecimals
        : Boolean(parsedWebBuilder?.design?.hideDecimals),
    groupingMode: raw.groupingMode || parsedWebBuilder?.display?.groupingMode || 'fluida',
    layoutBlock: raw.layoutBlock || parsedWebBuilder?.display?.layoutBlock || 'horizontal',
    minOrderGeneral: toNumberOrNull(raw.minOrderGeneral),
    minOrderDelivery: effectiveMinDelivery,
    minOrderPickup: toNumberOrNull(raw.minOrderPickup),
    additionalCheckoutFields,
    webBuilderPublished: parsedWebBuilder,
    cajaAskName: raw.cajaAskName !== undefined ? Boolean(raw.cajaAskName) : true,
    cajaAskEmail: Boolean(raw.cajaAskEmail),
    cajaAskNote: Boolean(raw.cajaAskNote),
    ...(raw.moduleMayoristas !== undefined ? { moduleMayoristas: Boolean(raw.moduleMayoristas) } : {}),
    ...(raw.moduleAsesores !== undefined ? { moduleAsesores: Boolean(raw.moduleAsesores) } : {}),
    ...(raw.showMiWebModule !== undefined ? { showMiWebModule: Boolean(raw.showMiWebModule) } : {}),
  };
}

export function sanitizePublicStorePayload<T extends Record<string, any>>(
  rawStore: T
): Record<string, any> {
  if (!rawStore || typeof rawStore !== 'object') return {};

  const {
    // Private scalar / operational / config fields on Store
    balance: _bal,
    personalPhone: _pp,
    isPersonalPhoneVerified: _ppv,
    adminNotes: _an,
    emailNormalized: _en,
    notifySoundEnabled: _nse,
    notifyEmailNewOrder: _neno,
    notifyEmailLowStock: _nels,
    notifyEmailDailySummary: _neds,
    notifyRecipientEmails: _nre,
    metricsConfigJson: _mcj,
    lastSeenNewsAt: _lsna,
    webBuilderDraft: _wbd,
    // Non-public or tenant-admin relations on Store
    user: _usr,
    transactions: _tx,
    orders: _ord,
    visits: _vis,
    customers: _cust,
    members: _mem,
    mayaNumbers: _maya,
    billingCards: _bc,
    apiKeys: _ak,
    integrations: _int,
    subscription: _sub,
    feedbacks: _fb,
    mercadoPagoCredential: _mpc,
    mercadoPagoOAuthStates: _mpoa,
    orderOnlinePayments: _oop,
    news: _news,
    businessCategory: _bcat,
    chatbotConfig: _cbc,
    chatbotAgentConfig: _cbac,
    chatbotAgentConfigVersions: _cbacv,
    chatbotConversations: _cbconv,
    chatbotChannelConfigs: _cbcc,
    chatbotPauseRules: _cbpr,
    chatbotTags: _cbt,
    promotionHistory: _ph,
    productPriceHistory: _pph,
    stockMovements: _sm,
    aiActionLogs: _aal,
    contactCustomFields: _ccf,
    contactSegments: _cs,
    customerEvents: _ce,
    pushSubscriptions: _ps,
    agentFlowNodes: _afn,
    agentFlowEdges: _afe,
    agentCopilotSessions: _acs,
    onboardingProfiles: _op,
    domains: _dom,
    ...publicPayload
  } = rawStore;

  return publicPayload;
}

export function normalizeStoreData(
  raw: any,
  r2PublicUrl = 'https://cdn.lidini.com'
): Store {
  const { visibleCategories, hiddenCategoryIds, categoryMap } = normalizeCategoriesAndMap(
    raw.categories || [],
    r2PublicUrl
  );

  const products: Product[] = (raw.products || [])
    .map((p: any) => normalizeSingleProduct(p, categoryMap, hiddenCategoryIds, r2PublicUrl))
    .filter(Boolean) as Product[];

  return {
    ...normalizeStoreShellFields(raw, r2PublicUrl),
    products,
    categories: visibleCategories,
    schedules: raw.schedules || [],
    paymentConfig: normalizePaymentConfig(raw.paymentConfig, r2PublicUrl),
    manualPaymentMethods: normalizeManualPaymentMethods(raw.manualPaymentMethods, r2PublicUrl),
    shippingZones: normalizeShippingZones(raw.shippingZones),
    promotions: normalizePromotions(raw.promotions),
  };
}
