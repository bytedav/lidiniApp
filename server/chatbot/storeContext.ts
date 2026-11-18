export interface ChatbotStoreProductOption {
  id: string;
  name: string;
  price: number;
  hasStock: boolean;
  stockQuantity: number | null;
  visible: boolean;
}

export interface ChatbotStoreVariant {
  id: string;
  title: string;
  isRequired: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir';
  minSelections: number;
  maxSelections: number | null;
  options: ChatbotStoreProductOption[];
}

export interface ChatbotStoreProduct {
  id: string;
  name: string;
  price: number;
  category: string;
  description: string;
  productType: string;
  isAvailable: boolean;
  hasStock: boolean;
  manageStock: boolean;
  stockQuantity: number | null;
  variants: ChatbotStoreVariant[];
}

export interface ChatbotStoreOrderField {
  id: string;
  systemKey: string | null;
  name: string;
  clientNote: string;
  isActive: boolean;
  isRequired: boolean;
  type: string;
  options: string[];
  optionNotes: string[];
  shippingService: string | null;
  fixedShippingCost: number;
}

export interface ChatbotStorePaymentMethod {
  methodKey: string;
  label: string;
  isActive: boolean;
  instructions: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  cciOrAlias: string;
  phone: string;
  adjustmentOption: string;
  adjustmentUnit: string;
  adjustmentAmount: number;
  clientNote: string;
}

export interface ChatbotStoreCoupon {
  id: string;
  code: string;
  name?: string;
  type: 'percentage' | 'fixed';
  value: number;
  minPurchase: number;
  maxDiscountCap?: number | null;
  startDate?: string | null;
  expirationDate: string | null;
  isActive: boolean;
}

export interface ChatbotShippingZone {
  id: string;
  name: string;
  regions: string[];
  deliveryTypes: Array<{
    id: string;
    template: string;
    label: string;
    costMode: string;
    fixedCost: number | null;
    minCost: number | null;
    maxCost: number | null;
    freeShippingFrom: number | null;
    carrierReference: string;
    pickupPointName: string;
    pickupAddress: string;
    deliverySchedules: Array<{ from: string; to: string; promise: string }>;
  }>;
}

export interface ChatbotPaymentConfig {
  onlinePaymentEnabled: boolean;
  paymentTiming: string;
  manualMethods: Array<{
    id: string;
    name: string;
    instructions: string;
    category: string;
  }>;
}

export interface ChatbotStoreContext {
  storeId: string;
  username: string;
  businessName: string;
  description: string;
  targetAudience?: string;
  websiteUrl?: string;
  country: string;
  language: 'es' | 'en' | 'pt';
  currencyCode: string;
  currencySymbol: string;
  hideDecimals: boolean;
  whatsappNumber: string;
  personalPhone: string;
  address: string;
  instagramUser: string;
  facebookPage: string;
  tiktokUser: string;
  twitterUser: string;
  hasBusinessHours: boolean;
  businessHoursTimezone: string;
  schedules: Array<{
    day: string;
    mode: string;
    ranges: Array<{ open: string; close: string }>;
  }>;
  minOrderGeneral: number;
  minOrderPickup: number | null;
  minOrderDelivery: number | null;
  products: ChatbotStoreProduct[];
  categories: string[];
  paymentMethods: ChatbotStorePaymentMethod[];
  paymentConfig?: ChatbotPaymentConfig | null;
  shippingZones?: ChatbotShippingZone[];
  orderFields: ChatbotStoreOrderField[];
  coupons: ChatbotStoreCoupon[];
  storeUrl: string;
  openStatus: {
    isOpen: boolean;
    nextOpeningText: string | null;
    summaryLines: string[];
  };
}

const DEFAULT_STORE_META = {
  lang: 'es' as const,
  currency: 'PEN',
  symbol: 'S/',
  tz: 'America/Lima',
};

const DAY_INDEX_TO_NAMES: Array<{ keys: string[]; label: string }> = [
  { keys: ['domingo', 'sunday'], label: 'Domingo' },
  { keys: ['lunes', 'monday'], label: 'Lunes' },
  { keys: ['martes', 'tuesday'], label: 'Martes' },
  { keys: ['miercoles', 'miércoles', 'wednesday'], label: 'Miércoles' },
  { keys: ['jueves', 'thursday'], label: 'Jueves' },
  { keys: ['viernes', 'friday'], label: 'Viernes' },
  { keys: ['sabado', 'sábado', 'saturday'], label: 'Sábado' },
];

function normalizeDayKey(raw: string): number {
  const clean = (raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return DAY_INDEX_TO_NAMES.findIndex((d) => d.keys.includes(clean));
}

function parseHhMm(hhmm: string): number | null {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  return h * 60 + min;
}

export function computeStoreOpenStatus(
  hasBusinessHours: boolean,
  timezone: string,
  schedules: Array<{ day: string; mode: string; ranges: Array<{ open: string; close: string }> }>
): { isOpen: boolean; nextOpeningText: string | null; summaryLines: string[] } {
  const tz = timezone || 'America/Lima';
  const dayMap = new Map<number, { mode: string; ranges: Array<{ open: string; close: string }> }>();

  for (const s of schedules || []) {
    const idx = normalizeDayKey(s.day);
    if (idx >= 0) {
      dayMap.set(idx, {
        mode: String(s.mode || 'abierto_24h').replace(/-/g, '_'),
        ranges: Array.isArray(s.ranges) ? s.ranges : [],
      });
    }
  }

  const orderedDisplay = [1, 2, 3, 4, 5, 6, 0];
  const summaryLines: string[] = [];
  for (const idx of orderedDisplay) {
    const s = dayMap.get(idx);
    const label = DAY_INDEX_TO_NAMES[idx].label;
    if (!s || s.mode === 'abierto_24h') {
      summaryLines.push(`• ${label}: Abierto 24 horas`);
    } else if (s.mode === 'cerrado') {
      summaryLines.push(`• ${label}: Cerrado`);
    } else if (s.ranges.length > 0) {
      summaryLines.push(`• ${label}: ${s.ranges.map((r) => `${r.open}–${r.close}`).join(' y ')}`);
    } else {
      summaryLines.push(`• ${label}: Cerrado`);
    }
  }

  if (!hasBusinessHours) {
    return { isOpen: true, nextOpeningText: null, summaryLines: ['• Abierto las 24 horas'] };
  }

  let nowDayIdx = new Date().getDay();
  let nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date());
    const wd = parts.find((p) => p.type === 'weekday')?.value?.toLowerCase() || '';
    const hr = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const mn = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    const wdMap: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    if (wdMap[wd] !== undefined) nowDayIdx = wdMap[wd];
    nowMinutes = (hr === 24 ? 0 : hr) * 60 + mn;
  } catch {}

  const today = dayMap.get(nowDayIdx);
  if (!today || today.mode === 'abierto_24h') {
    return { isOpen: true, nextOpeningText: null, summaryLines };
  }

  if (today.mode === 'con_horarios') {
    for (const r of today.ranges) {
      const start = parseHhMm(r.open);
      const end = parseHhMm(r.close);
      if (start !== null && end !== null) {
        if (end >= start) {
          if (nowMinutes >= start && nowMinutes < end) {
            return { isOpen: true, nextOpeningText: null, summaryLines };
          }
        } else {
          // Crosses midnight e.g. 19:00-02:00
          if (nowMinutes >= start || nowMinutes < end) {
            return { isOpen: true, nextOpeningText: null, summaryLines };
          }
        }
      }
    }
    // Check if opens later today
    const laterToday = today.ranges
      .map((r) => ({ r, start: parseHhMm(r.open) }))
      .filter((x) => x.start !== null && (x.start as number) > nowMinutes)
      .sort((a, b) => (a.start as number) - (b.start as number));
    if (laterToday.length > 0) {
      return {
        isOpen: false,
        nextOpeningText: `hoy a las ${laterToday[0].r.open}`,
        summaryLines,
      };
    }
  }

  // Look ahead up to 7 days
  for (let offset = 1; offset <= 7; offset++) {
    const checkIdx = (nowDayIdx + offset) % 7;
    const sched = dayMap.get(checkIdx);
    const dayLabel = DAY_INDEX_TO_NAMES[checkIdx].label;
    if (!sched || sched.mode === 'abierto_24h') {
      return {
        isOpen: false,
        nextOpeningText: offset === 1 ? 'mañana (24 horas)' : `el ${dayLabel}`,
        summaryLines,
      };
    }
    if (sched.mode === 'con_horarios' && sched.ranges.length > 0) {
      const sorted = [...sched.ranges].sort(
        (a, b) => (parseHhMm(a.open) ?? 0) - (parseHhMm(b.open) ?? 0)
      );
      return {
        isOpen: false,
        nextOpeningText:
          offset === 1
            ? `mañana a las ${sorted[0].open}`
            : `el ${dayLabel} a las ${sorted[0].open}`,
        summaryLines,
      };
    }
  }

  return { isOpen: false, nextOpeningText: null, summaryLines };
}

export function formatMoney(amount: number, symbol: string, hideDecimals: boolean): string {
  const num = Number(amount) || 0;
  const formatted = hideDecimals
    ? Math.round(num).toLocaleString('es-PE')
    : num.toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${symbol}${formatted}`;
}

export function buildStoreContextFromFullStore(
  fullStore: any,
  publicAppUrl?: string
): ChatbotStoreContext {
  const meta = DEFAULT_STORE_META;

  const baseAppUrl = (
    publicAppUrl ||
    process.env.PUBLIC_APP_URL ||
    'https://lidini.com'
  )
    .trim()
    .replace(/\/+$/, '');

  const username = String(fullStore?.username || '').trim();
  const storeUrl = username ? `${baseAppUrl}/${username}` : baseAppUrl;

  const rawProducts: any[] = Array.isArray(fullStore?.products) ? fullStore.products : [];
  const sellableProducts: ChatbotStoreProduct[] = rawProducts
    .filter((p) => {
      if (!p || p.isArchived) return false;
      if (p.isAvailable === false) return false;
      const pType = String(p.productType || 'Disponible:');
      if (pType === 'Oculto:' || pType === 'Sin stock:' || pType === 'A consultar:') return false;
      if (
        p.manageStock &&
        (p.hasStock === false || (typeof p.stockQuantity === 'number' && p.stockQuantity <= 0))
      ) {
        return false;
      }
      return true;
    })
    .map((p) => ({
      id: String(p.id),
      name: String(p.name || '').trim(),
      price: Number(p.price) || 0,
      category: String(p.categoryName || p.category || 'General').trim() || 'General',
      description: String(p.description || '').trim(),
      productType: String(p.productType || 'Disponible:'),
      isAvailable: p.isAvailable !== false,
      hasStock: p.hasStock !== false,
      manageStock: Boolean(p.manageStock),
      stockQuantity: typeof p.stockQuantity === 'number' ? p.stockQuantity : null,
      variants: (Array.isArray(p.variants) ? p.variants : []).map((v: any) => {
        const selType =
          v.selectionType === 'ilimitadas' || v.selectionType === 'definir'
            ? v.selectionType
            : 'una';
        const minSel =
          typeof v.minSelections === 'number'
            ? v.minSelections
            : v.isRequired
              ? 1
              : 0;
        const maxSel =
          selType === 'una'
            ? 1
            : selType === 'definir'
              ? typeof v.maxSelections === 'number'
                ? v.maxSelections
                : 1
              : null;
        return {
          id: String(v.id),
          title: String(v.title || '').trim(),
          isRequired: Boolean(v.isRequired) || minSel > 0,
          selectionType: selType,
          minSelections: minSel,
          maxSelections: maxSel,
          options: (Array.isArray(v.options) ? v.options : [])
            .filter(
              (o: any) =>
                o &&
                o.visible !== false &&
                !(o.hasStock === true && typeof o.stockQuantity === 'number' && o.stockQuantity <= 0)
            )
            .map((o: any) => ({
              id: String(o.id),
              name: String(o.name || '').trim(),
              price: Number(o.price) || 0,
              hasStock: o.hasStock !== false,
              stockQuantity: typeof o.stockQuantity === 'number' ? o.stockQuantity : null,
              visible: o.visible !== false,
            })),
        };
      }),
    }));

  const categories: string[] = [];
  const seenCat = new Set<string>();
  for (const p of sellableProducts) {
    const key = p.category.toLowerCase();
    if (!seenCat.has(key)) {
      seenCat.add(key);
      categories.push(p.category);
    }
  }

  const rawPm: any[] = Array.isArray(fullStore?.paymentMethods) ? fullStore.paymentMethods : [];
  const pmLabelMap: Record<string, string> = {
    cash: 'Efectivo',
    transfer: 'Transferencia bancaria',
    coordinate: 'Pago coordinado por WhatsApp',
    yapePlin: 'Yape / Plin',
  };

  const paymentMethods: ChatbotStorePaymentMethod[] = rawPm
    .filter((pm) => pm && pm.isActive !== false)
    .map((pm) => ({
      methodKey: String(pm.methodKey || ''),
      label: String(pm.name || pmLabelMap[pm.methodKey] || pm.methodKey || 'Pago'),
      isActive: true,
      instructions: String(pm.instructions || ''),
      bankName: String(pm.bankName || ''),
      accountHolder: String(pm.accountHolder || ''),
      accountNumber: String(pm.accountNumber || ''),
      cciOrAlias: String(pm.cciOrAlias || ''),
      phone: String(pm.phone || ''),
      adjustmentOption: String(pm.adjustmentOption || 'ninguna_opcion'),
      adjustmentUnit: String(pm.adjustmentUnit || 'dolar'),
      adjustmentAmount: Number(pm.adjustmentAmount) || 0,
      clientNote: String(pm.clientNote || ''),
    }));

  if (paymentMethods.length === 0) {
    paymentMethods.push({
      methodKey: 'coordinate',
      label: 'Pago coordinado por WhatsApp',
      isActive: true,
      instructions: '',
      bankName: '',
      accountHolder: '',
      accountNumber: '',
      cciOrAlias: '',
      phone: '',
      adjustmentOption: 'ninguna_opcion',
      adjustmentUnit: 'dolar',
      adjustmentAmount: 0,
      clientNote: '',
    });
  }

  const rawFields: any[] = Array.isArray(fullStore?.orderFields) ? fullStore.orderFields : [];
  const orderFields: ChatbotStoreOrderField[] = rawFields
    .filter((f) => f && f.isActive !== false && f.type !== 'note')
    .map((f) => ({
      id: String(f.id),
      systemKey: f.systemKey ? String(f.systemKey) : null,
      name: String(f.name || ''),
      clientNote: String(f.clientNote || '').trim(),
      isActive: f.isActive !== false,
      isRequired: Boolean(f.isRequired),
      type: String(f.type || 'text'),
      options: Array.isArray(f.options) ? f.options.map(String) : [],
      optionNotes: Array.isArray(f.optionNotes) ? f.optionNotes.map(String) : [],
      shippingService: f.shippingService ? String(f.shippingService) : null,
      fixedShippingCost: Number(f.fixedShippingCost) || 0,
    }));

  const rawPromotions: any[] = Array.isArray(fullStore?.promotions) ? fullStore.promotions : [];
  const rawCoupons: any[] = Array.isArray(fullStore?.coupons) ? fullStore.coupons : [];
  const couponsByCode = new Map<string, ChatbotStoreCoupon>();

  for (const p of rawPromotions) {
    if (!p || p.isActive === false) continue;
    const upperCode = p.code ? String(p.code).trim().toUpperCase() : '';
    if (!upperCode || p.type !== 'descuento') continue;
    couponsByCode.set(upperCode, {
      id: String(p.id),
      code: upperCode,
      name: String(p.name || upperCode),
      type: p.discountMode === 'monto_fijo' ? 'fixed' : 'percentage',
      value: Number(p.discountValue) || 0,
      minPurchase: Number(p.minPurchase) || 0,
      maxDiscountCap: p.maxDiscountCap != null ? Number(p.maxDiscountCap) : null,
      startDate: p.startDate ? String(p.startDate) : null,
      expirationDate: p.endDate ? String(p.endDate) : null,
      isActive: true,
    });
  }

  for (const c of rawCoupons) {
    if (!c || c.isActive === false) continue;
    const upperCode = String(c.code || '').trim().toUpperCase();
    if (!upperCode || couponsByCode.has(upperCode)) continue;
    couponsByCode.set(upperCode, {
      id: String(c.id),
      code: upperCode,
      name: String(c.title || upperCode),
      type: c.type === 'fixed' ? 'fixed' : 'percentage',
      value: Number(c.value) || 0,
      minPurchase: Number(c.minPurchase) || 0,
      maxDiscountCap: null,
      startDate: null,
      expirationDate: c.expirationDate ? String(c.expirationDate) : null,
      isActive: true,
    });
  }

  const coupons: ChatbotStoreCoupon[] = Array.from(couponsByCode.values());

  const rawZones: any[] = Array.isArray(fullStore?.shippingZones) ? fullStore.shippingZones : [];
  const templateLabelMap: Record<string, string> = {
    motorizado: 'Motorizado',
    shalom: 'Shalom',
    olva: 'Olva Courier',
    recojo_tienda: 'Recojo en tienda',
    personalizado: 'Envío personalizado',
  };
  const shippingZones: ChatbotShippingZone[] = rawZones
    .filter((z) => z && z.isActive !== false)
    .map((z) => ({
      id: String(z.id || ''),
      name: String(z.name || 'Zona').trim(),
      regions: Array.isArray(z.regions) ? z.regions.map(String) : [],
      deliveryTypes: (Array.isArray(z.deliveryTypes) ? z.deliveryTypes : [])
        .filter((dt: any) => dt && dt.isReady !== false)
        .map((dt: any) => {
          const tpl = String(dt.template || 'personalizado');
          const label =
            tpl === 'personalizado' && dt.customName
              ? String(dt.customName).trim()
              : dt.customName
                ? String(dt.customName).trim()
                : templateLabelMap[tpl] || tpl;
          return {
            id: String(dt.id || ''),
            template: tpl,
            label,
            costMode: String(dt.costMode || 'fijo'),
            fixedCost: dt.fixedCost != null && String(dt.fixedCost) !== '' ? Number(dt.fixedCost) : null,
            minCost: dt.minCost != null && String(dt.minCost) !== '' ? Number(dt.minCost) : null,
            maxCost: dt.maxCost != null && String(dt.maxCost) !== '' ? Number(dt.maxCost) : null,
            freeShippingFrom: dt.freeShippingFrom != null && String(dt.freeShippingFrom) !== '' ? Number(dt.freeShippingFrom) : null,
            carrierReference: String(dt.carrierReference || '').trim(),
            pickupPointName: String(dt.pickupPointName || '').trim(),
            pickupAddress: String(dt.pickupAddress || '').trim(),
            deliverySchedules: (Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : []).map((sp: any) => ({
              from: String(sp.from || ''),
              to: String(sp.to || ''),
              promise: String(sp.promise || '').trim(),
            })),
          };
        }),
    }))
    .filter((z) => z.deliveryTypes.length > 0);

  const rawPayCfg = fullStore?.paymentConfig;
  const paymentConfig: ChatbotPaymentConfig | null = rawPayCfg
    ? {
        onlinePaymentEnabled: Boolean(rawPayCfg.onlinePaymentEnabled),
        paymentTiming: String(rawPayCfg.paymentTiming || 'al_confirmar'),
        manualMethods: (Array.isArray(rawPayCfg.manualMethods) ? rawPayCfg.manualMethods : [])
          .filter((m: any) => m && m.isActive !== false)
          .map((m: any) => ({
            id: String(m.id || ''),
            name: String(m.name || '').trim(),
            instructions: String(m.instructions || '').trim(),
            category: String(m.category || '').trim(),
          }))
          .filter((m: any) => Boolean(m.name)),
      }
    : null;

  const schedules = Array.isArray(fullStore?.schedules) ? fullStore.schedules : [];
  const tz = String(fullStore?.businessHoursTimezone || meta.tz);
  const hasHours = Boolean(fullStore?.hasBusinessHours);
  const openStatus = computeStoreOpenStatus(hasHours, tz, schedules);

  return {
    storeId: String(fullStore.id),
    username,
    businessName: String(fullStore.businessName || username || 'Tienda').trim(),
    description: String(fullStore.description || '').trim(),
    targetAudience: String(fullStore.targetAudience || '').trim(),
    websiteUrl: String(fullStore.websiteUrl || '').trim(),
    country: String(fullStore.country || 'Perú'),
    language: meta.lang,
    currencyCode: meta.currency,
    currencySymbol: meta.symbol,
    hideDecimals: Boolean(fullStore.hideDecimals),
    whatsappNumber: String(fullStore.whatsappNumber || '').trim(),
    personalPhone: String(fullStore.personalPhone || '').trim(),
    address: String(fullStore.address || '').trim(),
    instagramUser: String(fullStore.instagramUser || '').trim(),
    facebookPage: String(fullStore.facebookPage || '').trim(),
    tiktokUser: String(fullStore.tiktokUser || '').trim(),
    twitterUser: String(fullStore.twitterUser || '').trim(),
    hasBusinessHours: hasHours,
    businessHoursTimezone: tz,
    schedules,
    minOrderGeneral: Number(fullStore.minOrderGeneral) || 0,
    minOrderPickup:
      fullStore.minOrderPickup !== null && fullStore.minOrderPickup !== undefined
        ? Number(fullStore.minOrderPickup)
        : null,
    minOrderDelivery:
      fullStore.minOrderDelivery !== null && fullStore.minOrderDelivery !== undefined
        ? Number(fullStore.minOrderDelivery)
        : null,
    products: sellableProducts,
    categories,
    paymentMethods,
    paymentConfig,
    shippingZones,
    orderFields,
    coupons,
    storeUrl,
    openStatus,
  };
}

export function generateOrderCode(businessName: string): string {
  const letters = (businessName || 'LID')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'X');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${letters}-${suffix}`;
}
