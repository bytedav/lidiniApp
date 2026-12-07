import { resolvePrimaryStoreLinkFromDomainRows } from '../../lib/reserved';
import {
  resolveProductEffectiveImages,
  resolveVariantOptionImages,
} from '../../lib/variantImages';
import {
  isCombinableVariantAxis,
  isSkuAvailable,
} from '../../lib/variantCombinations';
import { sanitizeProductBadges } from '../modules/catalog/catalogRepo';
import { derivePickupDaysMode } from '../modules/shipping_payments/shippingPaymentsService';
import type { AgentPublishedSnapshot, SellerMessagesConfig } from './agentConfigTypes';

export interface ChatbotStoreProductOption {
  id: string;
  name: string;
  price: number;
  hasStock: boolean;
  stockQuantity: number | null;
  visible: boolean;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  images?: string[];
}

export interface ChatbotStoreVariant {
  id: string;
  title: string;
  isRequired: boolean;
  isCombinable?: boolean;
  selectionType: 'una' | 'ilimitadas' | 'definir';
  minSelections: number;
  maxSelections: number | null;
  options: ChatbotStoreProductOption[];
}

export interface ChatbotStoreProductSku {
  id: string;
  combinationKey: string;
  optionIds: string[];
  label: string;
  price: number;
  hasStock: boolean;
  manageStock: boolean;
  stockQuantity: number | null;
  visible: boolean;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  images?: string[];
  wholesaleTiers?: Array<{
    id: string;
    minQuantity: number;
    discountType?: 'fixed' | 'percent';
    unitPrice: number;
    discountPercent?: number | null;
    sortOrder?: number;
  }>;
}

export interface ChatbotStoreProduct {
  id: string;
  name: string;
  price: number;
  previousPrice?: number | null;
  categoryId?: string | null;
  category: string;
  description: string;
  images?: string[];
  productType: string;
  isAvailable: boolean;
  isFeatured?: boolean;
  badges?: string[];
  sku?: string | null;
  barcode?: string | null;
  weight?: number | null;
  depth?: number | null;
  height?: number | null;
  width?: number | null;
  hasStock: boolean;
  manageStock: boolean;
  stockQuantity: number | null;
  wholesaleMinQuantity?: number;
  wholesaleStepQuantity?: number;
  wholesaleMinMessage?: string | null;
  wholesaleSumVariants?: boolean;
  wholesaleTiers?: Array<{
    id: string;
    minQuantity: number;
    discountType?: 'fixed' | 'percent';
    unitPrice: number;
    discountPercent?: number | null;
    sortOrder?: number;
  }>;
  variants: ChatbotStoreVariant[];
  skus?: ChatbotStoreProductSku[];
}

export interface ChatbotUnavailableProduct {
  id: string;
  name: string;
  price: number;
  category: string;
  description: string;
  productType: string;
}

export interface ChatbotActivePromotion {
  id: string;
  name: string;
  type: string;
  code: string | null;
  discountMode: string | null;
  discountValue: number | null;
  buyQuantity: number | null;
  payQuantity: number | null;
  giftDescription: string | null;
  scope: string;
  minPurchase: number;
  maxDiscountCap: number | null;
  startDate: string | null;
  endDate: string | null;
  applyLabel: string | null;
  productIds?: string[];
  excludedProductIds?: string[];
  categoryNames?: string[];
  categoryIds?: string[];
  tagFilterMode?: string | null;
  firstPurchaseOnly?: boolean;
  maxTotalUses?: number | null;
  maxUsesPerCustomer?: number | null;
}

export interface ChatbotPromoCode {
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
    deliveryDaysMode?: string;
    otherSchedulesNote?: string;
    pickupPointName: string;
    pickupAddress: string;
    pickupMapsUrl?: string;
    pickupPromiseText?: string;
    pickupReadyValue?: number | null;
    pickupReadyUnit?: string | null;
    pickupCutoffTime?: string | null;
    pickupPromiseAuto?: boolean;
    pickupHours?: Array<{
      day: string;
      isOpen?: boolean;
      enabled?: boolean;
      from?: string;
      to?: string;
      slots?: Array<{ open: string; close: string }>;
    }>;
    paymentAhead?: boolean;
    paymentOnDelivery?: boolean;
    allowPartialPayments?: boolean;
    partialPaymentUnit?: string;
    partialPaymentMin?: number | null;
    additionalRules?: string;
    requiredFields: string[];
    customGuideField?: string | null;
    deliverySchedules: Array<{ from: string; to: string; promise: string }>;
  }>;
}

export interface ChatbotPaymentConfig {
  onlinePaymentEnabled: boolean;
  mercadoPagoConnected: boolean;
  mercadoPagoAccountLabel?: string | null;
  qrAttachmentEnabled?: boolean;
  qrImagesCount?: number;
  qrImages?: string[];
  manualMethods: Array<{
    id: string;
    name: string;
    instructions: string;
    category: string;
    qrAttachmentEnabled?: boolean;
    qrImages?: string[];
  }>;
}

export interface ChatbotUnifiedPromotion {
  id: string;
  name: string;
  type: string;
  code: string | null;
  discountMode: string | null;
  discountValue: number | null;
  buyQuantity: number | null;
  payQuantity: number | null;
  giftDescription: string | null;
  scope: string;
  minPurchase: number;
  maxDiscountCap: number | null;
  startDate: string | null;
  endDate: string | null;
  applyLabel: string | null;
  productIds?: string[];
  excludedProductIds?: string[];
  categoryNames?: string[];
  categoryIds?: string[];
  tagFilterMode?: string | null;
  firstPurchaseOnly?: boolean;
  maxTotalUses?: number | null;
  maxUsesPerCustomer?: number | null;
  isActive: boolean;
}

export interface ChatbotCustomerContext {
  name?: string | null;
  email?: string | null;
  docType?: string | null;
  docNumber?: string | null;
  optInStatus?: string | null;
  tags?: string[];
  ordersCount?: number;
  totalSpent?: number;
  lastOrderId?: string | null;
  lastOrderStatus?: string | null;
  notes?: string | null;
  memorySummary?: string | null;
  memoryUpdatedAt?: string | null;
}

export interface ChatbotStoreContext {
  storeId: string;
  username: string;
  businessName: string;
  businessCategory?: string;
  description: string;
  highlightMessage?: string;
  keywords?: string;
  targetAudience?: string;
  websiteUrl?: string;
  email?: string;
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
  moduleMayoristas?: boolean;
  cajaAskName?: boolean;
  cajaAskEmail?: boolean;
  cajaAskNote?: boolean;
  products: ChatbotStoreProduct[];
  unavailableProducts?: ChatbotUnavailableProduct[];
  categories: string[];
  allCategories?: Array<{ id: string; name: string; isVisible: boolean }>;
  paymentConfig: ChatbotPaymentConfig | null;
  shippingZones: ChatbotShippingZone[];
  promoCodes: ChatbotPromoCode[];
  activePromotions?: ChatbotActivePromotion[];
  promotions?: ChatbotUnifiedPromotion[];
  storeUrl: string;
  openStatus: {
    isOpen: boolean;
    nextOpeningText: string | null;
    summaryLines: string[];
  };
  agentConfig?: AgentPublishedSnapshot | null;
  customerContext?: ChatbotCustomerContext | null;
}

const DEFAULT_STORE_META = {
  lang: 'es' as const,
  currency: 'PEN',
  symbol: 'S/',
  tz: 'America/Lima',
};

const CURRENCY_SYMBOL_MAP: Record<string, string> = {
  PEN: 'S/',
  USD: '$',
  MXN: '$',
  COP: '$',
  CLP: '$',
  ARS: '$',
  UYU: '$U',
  BOB: 'Bs',
  PYG: '₲',
  BRL: 'R$',
  EUR: '€',
  CRC: '₡',
  GTQ: 'Q',
  HNL: 'L',
  NIO: 'C$',
  DOP: 'RD$',
  VES: 'Bs.',
};

export function resolveCurrencyMeta(rawCurrency?: string | null): { code: string; symbol: string } {
  const code = String(rawCurrency || DEFAULT_STORE_META.currency)
    .trim()
    .toUpperCase();
  if (!code) {
    return { code: DEFAULT_STORE_META.currency, symbol: DEFAULT_STORE_META.symbol };
  }
  return {
    code,
    symbol: CURRENCY_SYMBOL_MAP[code] || code,
  };
}

const STORE_CONTEXT_CACHE_TTL_MS = 60_000;
const STORE_CONTEXT_INVALIDATE_CHANNEL = 'lidini:store_context:invalidate';
const storeContextCache = new Map<string, { value: ChatbotStoreContext; expiresAt: number }>();

function applyLocalStoreContextInvalidation(storeId?: string): void {
  if (!storeId) {
    storeContextCache.clear();
    return;
  }
  storeContextCache.delete(String(storeId).trim());
}

export function getCachedStoreContext(storeId: string): ChatbotStoreContext | null {
  const key = String(storeId || '').trim();
  if (!key) return null;
  const hit = storeContextCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    storeContextCache.delete(key);
    return null;
  }
  return hit.value;
}

export function setCachedStoreContext(
  storeId: string,
  ctx: ChatbotStoreContext,
  ttlMs = STORE_CONTEXT_CACHE_TTL_MS
): ChatbotStoreContext {
  const key = String(storeId || '').trim();
  if (key) {
    storeContextCache.set(key, {
      value: ctx,
      expiresAt: Date.now() + Math.max(1_000, ttlMs),
    });
  }
  return ctx;
}

export function invalidateStoreContextCache(storeId?: string): void {
  applyLocalStoreContextInvalidation(storeId);
  void import('../core/distributedStore')
    .then(({ distributedPubSub }) => {
      if (distributedPubSub.isRedisEnabled()) {
        void distributedPubSub.publish(STORE_CONTEXT_INVALIDATE_CHANNEL, {
          storeId: storeId ? String(storeId).trim() : null,
        });
      }
    })
    .catch(() => {});
}

void import('../core/distributedStore')
  .then(({ distributedPubSub }) => {
    distributedPubSub.subscribe(
      STORE_CONTEXT_INVALIDATE_CHANNEL,
      (msg: { storeId?: string | null }) => {
        applyLocalStoreContextInvalidation(msg?.storeId ?? undefined);
      }
    );
  })
  .catch(() => {});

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

function getZonedDayAndMinutes(tz: string): { dayIdx: number; minutes: number } {
  let dayIdx = new Date().getDay();
  let minutes = new Date().getHours() * 60 + new Date().getMinutes();
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'America/Lima',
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
    if (wdMap[wd] !== undefined) dayIdx = wdMap[wd];
    minutes = (hr === 24 ? 0 : hr) * 60 + mn;
  } catch {}
  return { dayIdx, minutes };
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

  const zoned = getZonedDayAndMinutes(tz);
  const nowDayIdx = zoned.dayIdx;
  const nowMinutes = zoned.minutes;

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

export function interpolateStoreTemplateVars(
  rawText: string,
  vars?: {
    businessName?: string | null;
    sellerName?: string | null;
    customerName?: string | null;
    useCustomerName?: boolean;
  }
): string {
  const cleanText = String(rawText || '');
  if (!cleanText.trim() || !vars) return cleanText.trim();
  let firstName = '';
  if (vars.useCustomerName !== false) {
    const rawName = String(vars.customerName || '').trim();
    if (rawName && !/^\+?\d[\d\s-]{5,}$/.test(rawName)) {
      const candidate = rawName.split(/\s+/)[0]?.replace(/[^\p{L}\p{N}-]/gu, '') || '';
      if (candidate.length >= 2) firstName = candidate;
    }
  }
  const businessName = String(vars.businessName || '').trim() || 'la tienda';
  const sellerName = String(vars.sellerName || '').trim() || 'Asistente';
  return cleanText
    .replace(/\{\{?\s*nombre_cliente\s*\}?\}/gi, firstName)
    .replace(/\{\{?\s*nombre\s*\}?\}/gi, firstName)
    .replace(/\{\{?\s*tienda\s*\}?\}/gi, businessName)
    .replace(/\{\{?\s*negocio\s*\}?\}/gi, businessName)
    .replace(/\{\{?\s*vendedor\s*\}?\}/gi, sellerName)
    .replace(/\s+([,!?.])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function evaluateOfflineSchedule(
  messagesCfg: SellerMessagesConfig | null | undefined,
  ctxOpenStatus: { isOpen: boolean; nextOpeningText: string | null },
  timezone = 'America/Lima',
  templateVars?: {
    businessName?: string | null;
    sellerName?: string | null;
    customerName?: string | null;
    useCustomerName?: boolean;
  }
): { isOffline: boolean; replyText: string | null } {
  if (!messagesCfg || !messagesCfg.offlineEnabled) {
    return { isOffline: false, replyText: null };
  }

  const rawMsg = String(messagesCfg.offlineMessage || '').trim();
  if (!rawMsg) return { isOffline: false, replyText: null };
  const replyMsg = templateVars ? interpolateStoreTemplateVars(rawMsg, templateVars) : rawMsg;

  if (messagesCfg.offlineMode !== 'custom') {
    if (!ctxOpenStatus.isOpen) {
      return { isOffline: true, replyText: replyMsg };
    }
    return { isOffline: false, replyText: null };
  }

  const schedule = Array.isArray(messagesCfg.offlineSchedule) ? messagesCfg.offlineSchedule : [];
  if (schedule.length === 0) return { isOffline: false, replyText: null };

  const { dayIdx, minutes } = getZonedDayAndMinutes(timezone);
  const todayEntry = schedule.find((d) => normalizeDayKey(d.day) === dayIdx);
  if (!todayEntry || !todayEntry.active) {
    return { isOffline: true, replyText: replyMsg };
  }

  const startMin = parseHhMm(todayEntry.start);
  const endMin = parseHhMm(todayEntry.end);
  if (startMin === null || endMin === null) {
    return { isOffline: false, replyText: null };
  }

  const inRange =
    endMin >= startMin
      ? minutes >= startMin && minutes < endMin
      : minutes >= startMin || minutes < endMin;

  return inRange ? { isOffline: false, replyText: null } : { isOffline: true, replyText: replyMsg };
}

function resolveMoneyLocale(symbol: string, currencyCode?: string): string {
  const code = String(currencyCode || '').trim().toUpperCase();
  if (code === 'BRL') return 'pt-BR';
  if (code === 'USD') return 'en-US';
  if (code === 'EUR') return 'es-ES';
  if (code === 'MXN') return 'es-MX';
  if (code === 'COP') return 'es-CO';
  if (code === 'ARS') return 'es-AR';
  if (code === 'CLP') return 'es-CL';
  if (code === 'PEN') return 'es-PE';
  const sym = String(symbol || '').trim();
  if (sym === 'R$') return 'pt-BR';
  if (sym === '€') return 'es-ES';
  if (sym === 'US$') return 'en-US';
  return 'es-PE';
}

export function formatMoney(
  amount: number,
  symbol: string,
  hideDecimals: boolean,
  currencyCode?: string
): string {
  const num = Number(amount) || 0;
  const locale = resolveMoneyLocale(symbol, currencyCode);
  const formatted = hideDecimals
    ? Math.round(num).toLocaleString(locale)
    : num.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${symbol}${formatted}`;
}

export function buildStoreContextFromFullStore(
  fullStore: any,
  publicAppUrl?: string,
  options?: {
    agentConfig?: AgentPublishedSnapshot | null;
    customerContext?: ChatbotCustomerContext | null;
  }
): ChatbotStoreContext {
  const meta = DEFAULT_STORE_META;

  const baseAppUrl = (
    publicAppUrl ||
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  const username = String(fullStore?.username || '').trim();
  const priorityLink = resolvePrimaryStoreLinkFromDomainRows(username, fullStore?.domains);
  const storeUrl =
    priorityLink.kind !== 'slug'
      ? priorityLink.url
      : username
        ? baseAppUrl
          ? `${baseAppUrl}/${username}`
          : `/${username}`
        : baseAppUrl;

  const effectiveAgentConfig = (() => {
    if (!options?.agentConfig) return undefined;
    const vc = options.agentConfig.visualCatalog;
    if (!vc || vc.customized) return options.agentConfig;
    const rewriteDefault = (items: any[]) =>
      items.map((it) =>
        it && it.id === 'vc-default-store-link' && storeUrl
          ? { ...it, title: storeUrl, url: storeUrl }
          : it
      );
    return {
      ...options.agentConfig,
      visualCatalog: {
        ...vc,
        ...(Array.isArray(vc.draftItems) ? { draftItems: rewriteDefault(vc.draftItems) } : {}),
        ...(Array.isArray(vc.publishedItems)
          ? { publishedItems: rewriteDefault(vc.publishedItems) }
          : {}),
      },
    };
  })();

  const rawProducts: any[] = Array.isArray(fullStore?.products) ? fullStore.products : [];
  const unavailableProducts: ChatbotUnavailableProduct[] = [];

  const sellableProducts: ChatbotStoreProduct[] = [];
  for (const p of rawProducts) {
    if (!p || p.isArchived) continue;
    const pType = String(p.productType || 'Disponible:');
    const rawVariants: any[] = Array.isArray(p.variants) ? p.variants : [];
    const rawSkus: any[] = Array.isArray(p.skus) ? p.skus : [];
    const hasCombinableAxis = rawVariants.some((v) =>
      isCombinableVariantAxis({
        id: String(v?.id || ''),
        title: String(v?.title || ''),
        isCombinable: Boolean(v?.isCombinable),
        selectionType: v?.selectionType || 'una',
        options: Array.isArray(v?.options) ? v.options : [],
      })
    );
    const availableSkus: ChatbotStoreProductSku[] = rawSkus
      .filter((s) => s && s.visible !== false)
      .map((s) => {
        const imgs = resolveVariantOptionImages(s);
        const manageStock =
          s.manageStock !== undefined
            ? Boolean(s.manageStock)
            : Boolean(s.hasStock) && typeof s.stockQuantity === 'number';
        const stockQty =
          manageStock && typeof s.stockQuantity === 'number' ? s.stockQuantity : null;
        const hasStock = manageStock
          ? stockQty !== null
            ? stockQty > 0
            : s.hasStock !== false
          : s.hasStock !== false;
        return {
          id: String(s.id),
          combinationKey: String(s.combinationKey || ''),
          optionIds: Array.isArray(s.optionIds) ? s.optionIds.map(String) : [],
          label: String(s.label || '').trim(),
          price: Number(s.price) || 0,
          hasStock,
          manageStock,
          stockQuantity: stockQty,
          visible: s.visible !== false,
          sku: s.sku ? String(s.sku) : null,
          barcode: s.barcode ? String(s.barcode) : null,
          imageUrl: imgs[0] ?? null,
          images: imgs,
          ...(Array.isArray(s.wholesaleTiers) && s.wholesaleTiers.length > 0
            ? {
                wholesaleTiers: s.wholesaleTiers.map((wt: any) => ({
                  id: String(wt.id || ''),
                  minQuantity: Number(wt.minQuantity) || 1,
                  discountType: (wt.discountType === 'percent' ? 'percent' : 'fixed') as
                    | 'fixed'
                    | 'percent',
                  unitPrice: Number(wt.unitPrice) || 0,
                  discountPercent:
                    wt.discountPercent != null ? Number(wt.discountPercent) : null,
                  sortOrder: Number(wt.sortOrder) || 0,
                })),
              }
            : {}),
        };
      })
      .filter((s) => isSkuAvailable(s));

    const skuMatrixExhausted = hasCombinableAxis && rawSkus.length > 0 && availableSkus.length === 0;
    const outOfStock =
      skuMatrixExhausted ||
      (p.manageStock &&
        (p.hasStock === false || (typeof p.stockQuantity === 'number' && p.stockQuantity <= 0)));
    if (p.isAvailable === false || pType === 'Oculto:' || pType === 'Sin stock:' || pType === 'A consultar:' || outOfStock) {
      if (pType !== 'Oculto:') {
        unavailableProducts.push({
          id: String(p.id),
          name: String(p.name || '').trim(),
          price: Number(p.price) || 0,
          category: String(p.categoryName || p.category || 'General').trim() || 'General',
          description: String(p.description || '').trim(),
          productType: outOfStock && pType === 'Disponible:' ? 'Sin stock:' : pType,
        });
      }
      continue;
    }

    const reachableCombinableOptionIds = new Set<string>();
    for (const s of availableSkus) {
      for (const optId of s.optionIds) {
        if (optId) reachableCombinableOptionIds.add(optId);
      }
      if (s.optionIds.length === 0 && s.combinationKey) {
        for (const optId of s.combinationKey.split('|')) {
          if (optId) reachableCombinableOptionIds.add(optId.trim());
        }
      }
    }

    const normalizedVariants: ChatbotStoreVariant[] = rawVariants.map((v: any) => {
      const selType =
        v.selectionType === 'ilimitadas' || v.selectionType === 'definir'
          ? v.selectionType
          : 'una';
      const isCombinable = Boolean(v.isCombinable) && selType === 'una';
      const minSel =
        typeof v.minSelections === 'number'
          ? v.minSelections
          : v.isRequired || isCombinable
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
        isRequired: Boolean(v.isRequired) || isCombinable || minSel > 0,
        isCombinable,
        selectionType: selType,
        minSelections: minSel,
        maxSelections: maxSel,
        options: (Array.isArray(v.options) ? v.options : [])
          .filter((o: any) => {
            if (!o || o.visible === false) return false;
            if (isCombinable && availableSkus.length > 0) {
              return reachableCombinableOptionIds.has(String(o.id));
            }
            return !(o.hasStock === true && typeof o.stockQuantity === 'number' && o.stockQuantity <= 0);
          })
          .map((o: any) => {
            const optImages = resolveVariantOptionImages(o);
            return {
              id: String(o.id),
              name: String(o.name || '').trim(),
              price: Number(o.price) || 0,
              hasStock: o.hasStock !== false,
              stockQuantity: typeof o.stockQuantity === 'number' ? o.stockQuantity : null,
              visible: o.visible !== false,
              sku: o.sku ? String(o.sku) : null,
              barcode: o.barcode ? String(o.barcode) : null,
              imageUrl: optImages[0] ?? null,
              images: optImages,
            };
          }),
      };
    });

    sellableProducts.push({
      id: String(p.id),
      name: String(p.name || '').trim(),
      price: Number(p.price) || 0,
      previousPrice:
        p.previousPrice !== null && p.previousPrice !== undefined ? Number(p.previousPrice) : null,
      categoryId: p.categoryId ? String(p.categoryId) : null,
      category: String(p.categoryName || p.category || 'General').trim() || 'General',
      description: String(p.description || '').trim(),
      images: resolveProductEffectiveImages({
        images: p.images,
        variants: normalizedVariants,
        skus: availableSkus,
      }),
      productType: String(p.productType || 'Disponible:'),
      isAvailable: p.isAvailable !== false,
      isFeatured: Boolean(p.isFeatured),
      badges: sanitizeProductBadges(p.badges),
      sku: p.sku ? String(p.sku) : null,
      barcode: p.barcode ? String(p.barcode) : null,
      weight: p.weight !== null && p.weight !== undefined ? Number(p.weight) : null,
      depth: p.depth !== null && p.depth !== undefined ? Number(p.depth) : null,
      height: p.height !== null && p.height !== undefined ? Number(p.height) : null,
      width: p.width !== null && p.width !== undefined ? Number(p.width) : null,
      hasStock: p.hasStock !== false,
      manageStock: Boolean(p.manageStock),
      stockQuantity: typeof p.stockQuantity === 'number' ? p.stockQuantity : null,
      wholesaleMinQuantity: Number(p.wholesaleMinQuantity) || 1,
      wholesaleStepQuantity: Math.max(1, Number(p.wholesaleStepQuantity) || 1),
      wholesaleMinMessage: p.wholesaleMinMessage ? String(p.wholesaleMinMessage) : null,
      wholesaleSumVariants: p.wholesaleSumVariants !== false,
      wholesaleTiers: Array.isArray(p.wholesaleTiers)
        ? p.wholesaleTiers.map((wt: any) => ({
            id: String(wt.id || ''),
            minQuantity: Number(wt.minQuantity) || 1,
            discountType: (wt.discountType === 'percent' ? 'percent' : 'fixed') as
              | 'fixed'
              | 'percent',
            unitPrice: Number(wt.unitPrice) || 0,
            discountPercent: wt.discountPercent != null ? Number(wt.discountPercent) : null,
            sortOrder: Number(wt.sortOrder) || 0,
          }))
        : [],
      variants: normalizedVariants,
      ...(availableSkus.length > 0 ? { skus: availableSkus } : {}),
    });
  }

  const categories: string[] = [];
  const seenCat = new Set<string>();
  for (const p of sellableProducts) {
    const key = p.category.toLowerCase();
    if (!seenCat.has(key)) {
      seenCat.add(key);
      categories.push(p.category);
    }
  }

  const allCategories = (Array.isArray(fullStore?.categories) ? fullStore.categories : []).map(
    (c: any) => ({
      id: String(c.id || ''),
      name: String(c.name || '').trim(),
      isVisible: c.isVisible !== false,
    })
  );

  const rawPromotions: any[] = Array.isArray(fullStore?.promotions) ? fullStore.promotions : [];
  const promoCodesByCode = new Map<string, ChatbotPromoCode>();
  const activePromotions: ChatbotActivePromotion[] = [];

  const toPromoDateStr = (val: unknown): string | null => {
    if (!val) return null;
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
    const str = String(val).trim();
    return str || null;
  };

  for (const p of rawPromotions) {
    if (!p || p.isActive === false) continue;
    const startStr = toPromoDateStr(p.startDate);
    const endStr = toPromoDateStr(p.endDate);
    const productIds = Array.isArray(p.normalizedProductIds)
      ? p.normalizedProductIds.map(String)
      : Array.isArray(p.productIds)
        ? p.productIds.map(String)
        : [];
    const excludedProductIds = Array.isArray(p.normalizedExcludedProductIds)
      ? p.normalizedExcludedProductIds.map(String)
      : Array.isArray(p.excludedProductIds)
        ? p.excludedProductIds.map(String)
        : [];
    const categoryNames = Array.isArray(p.normalizedCategoryNames)
      ? p.normalizedCategoryNames.map(String)
      : Array.isArray(p.categoryNames)
        ? p.categoryNames.map(String)
        : [];
    const categoryIds = Array.isArray(p.categoryIds) ? p.categoryIds.map(String) : [];

    activePromotions.push({
      id: String(p.id),
      name: String(p.name || '').trim(),
      type: String(p.type || 'descuento'),
      code: p.code ? String(p.code).trim().toUpperCase() : null,
      discountMode: p.discountMode ? String(p.discountMode) : null,
      discountValue: p.discountValue != null ? Number(p.discountValue) : null,
      buyQuantity: p.buyQuantity != null ? Number(p.buyQuantity) : null,
      payQuantity: p.payQuantity != null ? Number(p.payQuantity) : null,
      giftDescription: p.giftDescription ? String(p.giftDescription) : null,
      scope: String(p.scope || 'tienda'),
      minPurchase: Number(p.minPurchase) || 0,
      maxDiscountCap: p.maxDiscountCap != null ? Number(p.maxDiscountCap) : null,
      startDate: startStr,
      endDate: endStr,
      applyLabel: p.applyLabel ? String(p.applyLabel) : null,
      productIds,
      excludedProductIds,
      categoryNames,
      categoryIds,
      tagFilterMode: p.tagFilterMode ? String(p.tagFilterMode) : null,
      firstPurchaseOnly: Boolean(p.firstPurchaseOnly),
      maxTotalUses: p.maxTotalUses != null ? Number(p.maxTotalUses) : null,
      maxUsesPerCustomer: p.maxUsesPerCustomer != null ? Number(p.maxUsesPerCustomer) : null,
    });

    const upperCode = p.code ? String(p.code).trim().toUpperCase() : '';
    if (!upperCode) continue;
    if (p.type === 'descuento') {
      promoCodesByCode.set(upperCode, {
        id: String(p.id),
        code: upperCode,
        name: String(p.name || upperCode),
        type: p.discountMode === 'monto_fijo' ? 'fixed' : 'percentage',
        value: Number(p.discountValue) || 0,
        minPurchase: Number(p.minPurchase) || 0,
        maxDiscountCap: p.maxDiscountCap != null ? Number(p.maxDiscountCap) : null,
        startDate: startStr,
        expirationDate: endStr,
        isActive: true,
      });
    }
  }

  const unifiedPromotions: ChatbotUnifiedPromotion[] = activePromotions.map((p) => ({
    ...p,
    isActive: true,
  }));

  const promoCodes: ChatbotPromoCode[] = Array.from(promoCodesByCode.values());

  const rawZones: any[] = Array.isArray(fullStore?.shippingZones) ? fullStore.shippingZones : [];
  const templateLabelMap: Record<string, string> = {
    motorizado: 'Motorizado',
    olva: 'Olva Courier',
    shalom: 'Shalom',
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
          const isPickup = tpl === 'recojo_tienda';
          const pickupHours = Array.isArray(dt.pickupHours) ? dt.pickupHours : [];
          const cleanCustomName = dt.customName ? String(dt.customName).trim() : '';
          const label = cleanCustomName || templateLabelMap[tpl] || tpl;
          const paymentAhead = Boolean(dt.paymentAhead);
          const paymentOnDelivery = paymentAhead ? false : Boolean(dt.paymentOnDelivery);
          const allowPartialPayments = paymentAhead ? Boolean(dt.allowPartialPayments) : false;
          const deliveryDaysMode = isPickup
            ? derivePickupDaysMode(pickupHours)
            : dt.deliveryDaysMode
              ? String(dt.deliveryDaysMode)
              : undefined;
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
            deliveryDaysMode: deliveryDaysMode || undefined,
            otherSchedulesNote: isPickup ? '' : String(dt.otherSchedulesNote || '').trim(),
            pickupPointName: String(dt.pickupPointName || '').trim(),
            pickupAddress: String(dt.pickupAddress || '').trim(),
            pickupMapsUrl: String(dt.pickupMapsUrl || '').trim(),
            pickupPromiseText: String(dt.pickupPromiseText || '').trim(),
            pickupReadyValue: dt.pickupReadyValue != null ? Number(dt.pickupReadyValue) : null,
            pickupReadyUnit: dt.pickupReadyUnit ? String(dt.pickupReadyUnit) : null,
            pickupCutoffTime: dt.pickupCutoffTime ? String(dt.pickupCutoffTime) : null,
            pickupPromiseAuto: Boolean(dt.pickupPromiseAuto),
            pickupHours,
            paymentAhead,
            paymentOnDelivery,
            allowPartialPayments,
            partialPaymentUnit: dt.partialPaymentUnit ? String(dt.partialPaymentUnit) : undefined,
            partialPaymentMin:
              allowPartialPayments && dt.partialPaymentMin != null
                ? Number(dt.partialPaymentMin)
                : null,
            additionalRules: String(dt.additionalRules || '').trim(),
            requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields.map(String) : [],
            customGuideField: dt.customGuideField ? String(dt.customGuideField).trim() : null,
            deliverySchedules: isPickup
              ? []
              : (Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : []).map((sp: any) => ({
                  from: String(sp.from || ''),
                  to: String(sp.to || ''),
                  promise: String(sp.promise || '').trim(),
                })),
          };
        }),
    }))
    .filter((z) => z.deliveryTypes.length > 0);

  const rawPayCfg = fullStore?.paymentConfig;
  const legacyManualMethods = (Array.isArray(fullStore?.paymentMethods) ? fullStore.paymentMethods : [])
    .filter((m: any) => m && m.isActive !== false && m.name)
    .map((m: any) => ({
      id: String(m.id || m.methodKey || ''),
      name: String(m.name || '').trim(),
      instructions: String(m.instructions || '').trim(),
      category: String(m.methodKey || m.category || '').trim(),
    }));

  const cfgManualMethods = rawPayCfg
    ? (Array.isArray(rawPayCfg.manualMethods) ? rawPayCfg.manualMethods : [])
        .filter((m: any) => m && m.isActive !== false)
        .map((m: any) => ({
          id: String(m.id || ''),
          name: String(m.name || '').trim(),
          instructions: String(m.instructions || '').trim(),
          category: String(m.category || '').trim(),
          qrAttachmentEnabled: Boolean(m.qrAttachmentEnabled),
          qrImages: Array.isArray(m.qrImages) ? m.qrImages.map(String).filter(Boolean) : [],
        }))
        .filter((m: any) => Boolean(m.name))
    : [];

  const qrImages = Array.isArray(rawPayCfg?.qrImages)
    ? rawPayCfg.qrImages.map(String).filter(Boolean)
    : [];

  const totalMethodQrCount = cfgManualMethods.reduce(
    (sum: number, m: { qrAttachmentEnabled?: boolean; qrImages?: string[] }) =>
      sum + (m.qrAttachmentEnabled ? m.qrImages?.length || 0 : 0),
    0
  );

  const paymentConfig: ChatbotPaymentConfig | null =
    rawPayCfg || legacyManualMethods.length > 0
      ? {
          onlinePaymentEnabled: Boolean(rawPayCfg?.onlinePaymentEnabled),
          mercadoPagoConnected: Boolean(rawPayCfg?.mercadoPagoConnected),
          mercadoPagoAccountLabel: rawPayCfg?.mercadoPagoAccountLabel
            ? String(rawPayCfg.mercadoPagoAccountLabel).trim()
            : null,
          qrAttachmentEnabled: Boolean(rawPayCfg?.qrAttachmentEnabled) || totalMethodQrCount > 0,
          qrImagesCount: totalMethodQrCount > 0 ? totalMethodQrCount : qrImages.length,
          qrImages,
          manualMethods:
            rawPayCfg && Array.isArray(rawPayCfg.manualMethods)
              ? cfgManualMethods
              : legacyManualMethods,
        }
      : null;

  const schedules = Array.isArray(fullStore?.schedules) ? fullStore.schedules : [];
  const tz = String(fullStore?.businessHoursTimezone || meta.tz);
  const hasHours = Boolean(fullStore?.hasBusinessHours);
  const openStatus = computeStoreOpenStatus(hasHours, tz, schedules);
  const currencyMeta = resolveCurrencyMeta(fullStore?.currency);

  return {
    storeId: String(fullStore.id),
    username,
    businessName: String(fullStore.businessName || username || 'Tienda').trim(),
    businessCategory: String(
      fullStore.businessCategoryName || fullStore.category || ''
    ).trim(),
    description: String(fullStore.description || '').trim(),
    highlightMessage: String(fullStore.highlightMessage || '').trim(),
    keywords: String(fullStore.keywords || '').trim(),
    targetAudience: String(fullStore.targetAudience || '').trim(),
    websiteUrl: String(fullStore.websiteUrl || '').trim(),
    email: String(fullStore.email || '').trim(),
    country: String(fullStore.country || '').trim(),
    language:
      fullStore?.language === 'en' || fullStore?.language === 'pt' || fullStore?.language === 'es'
        ? fullStore.language
        : meta.lang,
    currencyCode: currencyMeta.code,
    currencySymbol: currencyMeta.symbol,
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
    moduleMayoristas: Boolean(fullStore?.moduleMayoristas),
    cajaAskName: fullStore.cajaAskName !== false,
    cajaAskEmail: Boolean(fullStore.cajaAskEmail),
    cajaAskNote: Boolean(fullStore.cajaAskNote),
    products: sellableProducts,
    unavailableProducts,
    categories,
    allCategories,
    paymentConfig,
    shippingZones,
    promoCodes,
    activePromotions,
    promotions: unifiedPromotions,
    storeUrl,
    openStatus,
    ...(effectiveAgentConfig !== undefined ? { agentConfig: effectiveAgentConfig } : {}),
    ...(options?.customerContext !== undefined ? { customerContext: options.customerContext } : {}),
  };
}

export function buildCompactStoreSummaryForPrompt(ctx: ChatbotStoreContext): {
  currency: { code: string; symbol: string };
  openStatus: ChatbotStoreContext['openStatus'];
  pickupPoints: Array<{ name: string; address: string; promise: string; hoursCount: number }>;
  paymentSummary: string[];
  promotionsCount: number;
  productsCount: number;
  unavailableCount: number;
  categoriesCount: number;
  minOrders: {
    general: number;
    pickup: number | null;
    delivery: number | null;
  };
} {
  const pickupPoints: Array<{ name: string; address: string; promise: string; hoursCount: number }> = [];
  for (const z of ctx.shippingZones || []) {
    for (const dt of z.deliveryTypes || []) {
      if (dt.template === 'recojo_tienda' || dt.pickupAddress || dt.pickupPointName) {
        pickupPoints.push({
          name: dt.pickupPointName || dt.label || z.name,
          address: dt.pickupAddress || ctx.address || '',
          promise: dt.pickupPromiseText || '',
          hoursCount: Array.isArray(dt.pickupHours)
            ? dt.pickupHours.filter((h) => (h.isOpen !== undefined ? h.isOpen : h.enabled)).length
            : 0,
        });
      }
    }
  }

  const paymentSummary: string[] = (ctx.paymentConfig?.manualMethods || []).map((m) =>
    m.category ? `${m.name} (${m.category})` : m.name
  );
  if (ctx.paymentConfig?.onlinePaymentEnabled && ctx.paymentConfig?.mercadoPagoConnected) {
    paymentSummary.push('Pago en línea / Mercado Pago');
  }

  return {
    currency: { code: ctx.currencyCode, symbol: ctx.currencySymbol },
    openStatus: ctx.openStatus,
    pickupPoints,
    paymentSummary,
    promotionsCount: (ctx.promotions || ctx.activePromotions || []).length,
    productsCount: ctx.products.length,
    unavailableCount: (ctx.unavailableProducts || []).length,
    categoriesCount: ctx.categories.length,
    minOrders: {
      general: ctx.minOrderGeneral,
      pickup: ctx.minOrderPickup,
      delivery: ctx.minOrderDelivery,
    },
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
