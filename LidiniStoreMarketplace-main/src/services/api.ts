import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
  CartItem,
  OrderStatus,
  OrderWorkflowStage,
  OrderPaymentCondition,
  OnlinePaymentStatus,
  OrderOnlinePayment,
} from '../types/store';
import {
  STORE_PUBLIC_SELECT,
  PRODUCT_WITH_VARIANTS_SELECT,
  CATEGORY_SELECT,
  SHIPPING_ZONE_SELECT,
  resolveImageUrlWithBase,
  toNumberOrNull,
  normalizePromotionRecord,
  normalizeCategoriesAndMap,
  normalizeSingleProduct,
  normalizePaymentConfig,
  normalizeManualPaymentMethods,
  normalizeShippingZones,
  normalizeStoreShellFields,
  normalizePromotions,
  sanitizePublicStorePayload,
  normalizeStoreData,
} from './storeNormalizer.ts';
import { extractLidiniSubdomainSlug, normalizeHostname } from '../utils/host.ts';

const getEnvVar = (key: string, fallback: string = ''): string => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      return import.meta.env[key];
    }
  } catch {
    // ignore
  }
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return process.env[key] as string;
    }
  } catch {
    // ignore
  }
  return fallback;
};

const SUPABASE_URL = getEnvVar('VITE_SUPABASE_URL', 'https://dmcvjvzkooeuwraxqnxr.supabase.co');
const SUPABASE_KEY = getEnvVar('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_MdpowsVhNriIMzHVNnosKA_xEm7Elag');
const R2_PUBLIC_URL = getEnvVar('VITE_R2_PUBLIC_URL', 'https://cdn.lidini.com');
const API_BASE_URL = getEnvVar('VITE_API_BASE_URL', 'https://api.lidini.com').replace(/\/+$/, '');

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);

export const RESERVED_SLUGS = new Set([
  'web',
  'app',
  'www',
  'admin',
  'api',
  'login',
  'signup',
  '_next',
  'static',
  'favicon.ico',
  'favicon.svg',
  'robots.txt',
  'sitemap.xml',
]);

export function resolveImageUrl(url?: string | null): string {
  return resolveImageUrlWithBase(url, R2_PUBLIC_URL);
}

function parsePromotionBoundaryDate(rawDate: string | null | undefined, bound: 'start' | 'end'): Date | null {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.000)?Z?)?$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    return bound === 'start'
      ? new Date(year, month, day, 0, 0, 0, 0)
      : new Date(year, month, day, 23, 59, 59, 999);
  }
  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  if (bound === 'start') parsed.setHours(0, 0, 0, 0);
  else parsed.setHours(23, 59, 59, 999);
  return parsed;
}

export function isPromotionWithinDateRange(promotion: Promotion, now = new Date()): boolean {
  if (!promotion || !promotion.isActive) return false;
  if (promotion.startDate) {
    const start = parsePromotionBoundaryDate(promotion.startDate, 'start');
    if (start && now < start) return false;
  }
  if (promotion.endDate) {
    const end = parsePromotionBoundaryDate(promotion.endDate, 'end');
    if (end && now > end) return false;
  }
  return true;
}

function getPromotionMatchingItems(promotion: Promotion, items: CartItem[]): CartItem[] {
  if (!items || items.length === 0) return [];
  if (promotion.scope === 'todo_catalogo') return items;

  const excludedIds = new Set(
    (promotion.promotionProducts || [])
      .filter((pp) => pp.isExcluded)
      .map((pp) => pp.productId)
  );
  const includedProdIds = new Set(
    (promotion.promotionProducts || [])
      .filter((pp) => !pp.isExcluded)
      .map((pp) => pp.productId)
  );
  const includedCatIds = new Set(
    (promotion.promotionCategories || []).map((pc) => pc.categoryId)
  );

  return items.filter((it) => {
    if (excludedIds.has(it.productId)) return false;
    if (promotion.scope === 'productos' && includedProdIds.size > 0 && !includedProdIds.has(it.productId)) {
      return false;
    }
    if (
      promotion.scope === 'categorias' &&
      includedCatIds.size > 0 &&
      (!it.product.categoryId || !includedCatIds.has(it.product.categoryId))
    ) {
      return false;
    }
    if (
      promotion.scope !== 'productos' &&
      promotion.scope !== 'categorias'
    ) {
      if (includedProdIds.size > 0 && !includedProdIds.has(it.productId)) return false;
      if (
        includedCatIds.size > 0 &&
        (!it.product.categoryId || !includedCatIds.has(it.product.categoryId))
      ) {
        return false;
      }
    }
    return true;
  });
}

export function calculatePromotionDiscount(
  promotion: Promotion,
  subtotal: number,
  items?: CartItem[]
): number {
  if (!promotion || !isPromotionWithinDateRange(promotion)) return 0;

  const minPurchase = toNumberOrNull(promotion.minPurchase) ?? 0;
  if (minPurchase > 0 && subtotal < minPurchase) {
    return 0;
  }

  const matchingItems =
    items && items.length > 0 ? getPromotionMatchingItems(promotion, items) : [];
  const eligibleSubtotal =
    items && items.length > 0
      ? matchingItems.reduce((sum, it) => sum + it.totalPrice, 0)
      : subtotal;

  if (eligibleSubtotal <= 0) return 0;

  // Handle NxM (e.g., Lleva 2, paga 1)
  if (promotion.type === 'nxm') {
    const buyQty = promotion.buyQuantity ?? 0;
    const payQty = promotion.payQuantity ?? 0;
    if (buyQty <= 1 || payQty < 0 || payQty >= buyQty || matchingItems.length === 0) {
      return 0;
    }

    const unitPrices: number[] = [];
    for (const it of matchingItems) {
      for (let i = 0; i < it.quantity; i++) {
        unitPrices.push(it.unitPrice);
      }
    }
    const freeUnitsCount = Math.floor(unitPrices.length / buyQty) * (buyQty - payQty);
    if (freeUnitsCount <= 0) return 0;

    unitPrices.sort((a, b) => a - b);
    let discount = 0;
    for (let i = 0; i < freeUnitsCount; i++) {
      discount += unitPrices[i];
    }
    const cap = toNumberOrNull(promotion.maxDiscountCap);
    return cap !== null && cap > 0
      ? Math.min(discount, cap, eligibleSubtotal)
      : Math.min(discount, eligibleSubtotal);
  }

  if (promotion.type === 'regalo') {
    return 0;
  }

  const val = toNumberOrNull(promotion.discountValue) ?? 0;
  if (val <= 0) return 0;

  const mode = (promotion.discountMode || '').toLowerCase();
  if (mode.includes('porcent') || mode === 'percentage') {
    const rawDiscount = (eligibleSubtotal * val) / 100;
    const cap = toNumberOrNull(promotion.maxDiscountCap);
    return cap !== null && cap > 0
      ? Math.min(rawDiscount, cap, eligibleSubtotal)
      : Math.min(rawDiscount, eligibleSubtotal);
  }

  return Math.min(val, eligibleSubtotal);
}

export function evaluateAutomaticPromotions(
  promotions: Promotion[] | undefined,
  subtotal: number,
  items: CartItem[]
): {
  autoDiscountAmount: number;
  appliedAutoPromotions: Promotion[];
  earnedGifts: Promotion[];
} {
  if (!promotions || promotions.length === 0 || items.length === 0) {
    return { autoDiscountAmount: 0, appliedAutoPromotions: [], earnedGifts: [] };
  }

  let autoDiscountAmount = 0;
  const appliedAutoPromotions: Promotion[] = [];
  const earnedGifts: Promotion[] = [];

  for (const promo of promotions) {
    // Skip code-gated promotions; those require manual coupon entry
    if (promo.code && promo.code.trim()) continue;
    if (!isPromotionWithinDateRange(promo)) continue;

    const minPurchase = toNumberOrNull(promo.minPurchase) ?? 0;
    if (minPurchase > 0 && subtotal < minPurchase) continue;

    if (promo.type === 'regalo') {
      const matches = getPromotionMatchingItems(promo, items);
      if (matches.length > 0 && promo.giftDescription?.trim()) {
        earnedGifts.push(promo);
      }
      continue;
    }

    const disc = calculatePromotionDiscount(promo, subtotal, items);
    if (disc > 0) {
      autoDiscountAmount += disc;
      appliedAutoPromotions.push(promo);
    }
  }

  return {
    autoDiscountAmount: Math.min(subtotal, autoDiscountAmount),
    appliedAutoPromotions,
    earnedGifts,
  };
}

/**
 * Validates a promotion code directly against the Prisma `promotions` table.
 */
export async function validateStorePromotion(
  storeId: string,
  code: string,
  subtotal: number,
  currencySymbol: string = 'S/',
  items?: CartItem[]
): Promise<{ success: boolean; promotion?: Promotion; message: string }> {
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) {
    return { success: false, message: 'Ingresa un código promocional' };
  }
  if (!storeId) {
    return { success: false, message: 'No se pudo validar el código' };
  }

  try {
    const { data: matched, error } = await supabase
      .from('promotions')
      .select('*, promotionProducts:promotion_products(*), promotionCategories:promotion_categories(*)')
      .eq('storeId', storeId)
      .eq('isActive', true)
      .ilike('code', trimmed)
      .maybeSingle();

    if (error || !matched) {
      return { success: false, message: 'Código promocional no válido o inactivo' };
    }

    const promotion = normalizePromotionRecord(matched);
    const now = new Date();

    if (promotion.startDate) {
      const start = parsePromotionBoundaryDate(promotion.startDate, 'start');
      if (start && now < start) {
        return { success: false, message: 'Esta promoción aún no está vigente' };
      }
    }

    if (promotion.endDate) {
      const end = parsePromotionBoundaryDate(promotion.endDate, 'end');
      if (end && now > end) {
        return { success: false, message: 'Esta promoción ya ha expirado' };
      }
    }

    const minSpend = toNumberOrNull(promotion.minPurchase) ?? 0;
    if (minSpend > 0 && subtotal < minSpend) {
      return {
        success: false,
        message: `Esta promoción requiere una compra mínima de ${currencySymbol} ${minSpend.toFixed(2)}`,
      };
    }

    if (items && items.length > 0 && promotion.scope !== 'todo_catalogo') {
      const disc = calculatePromotionDiscount(promotion, subtotal, items);
      if (disc <= 0 && !promotion.giftDescription) {
        return {
          success: false,
          message: 'Esta promoción no aplica a los productos en tu pedido',
        };
      }
    }

    return {
      success: true,
      promotion,
      message: `¡Promoción "${promotion.code || promotion.name}" aplicada!`,
    };
  } catch (err) {
    console.warn('Error validating promotion:', err);
    return { success: false, message: 'No se pudo validar el código promocional' };
  }
}

export class StoreNotFoundError extends Error {
  constructor(message = 'Esta tienda no existe') {
    super(message);
    this.name = 'StoreNotFoundError';
  }
}

export class StoreDisabledError extends Error {
  constructor(message = 'Esta tienda está deshabilitada temporalmente') {
    super(message);
    this.name = 'StoreDisabledError';
  }
}

export interface StoreCheckoutExtras {
  paymentConfig: StorePaymentConfig | null;
  manualPaymentMethods: StoreManualPaymentMethod[];
  shippingZones: ShippingZone[];
  promotions: Promotion[];
}

const inFlightCoreRequests = new Map<string, Promise<Store>>();
const inFlightCheckoutRequests = new Map<string, Promise<StoreCheckoutExtras>>();
const latestCatalogEtagsBySlug = new Map<string, string>();
const latestExtrasEtagsByStoreId = new Map<string, string>();

/**
 * Phase 1 (Critical Path): Fetches ONLY store info, products, categories, and business hours (when enabled).
 * Allows immediate first paint without blocking on shipping zones, payment configs, or promotions.
 */
export async function fetchStoreCatalogCore(slug: string): Promise<Store> {
  const cleanSlug = slug.trim().toLowerCase();

  if (RESERVED_SLUGS.has(cleanSlug)) {
    throw new StoreNotFoundError('Esta tienda no existe');
  }

  const existing = inFlightCoreRequests.get(cleanSlug);
  if (existing) return existing;

  const task = (async (): Promise<Store> => {
    const { data: storeData, error: storeErr } = await supabase
      .from('public_stores')
      .select(STORE_PUBLIC_SELECT)
      .ilike('username', cleanSlug)
      .maybeSingle();

    if (storeErr) {
      console.error('Supabase query error for store:', storeErr);
      throw new Error('Error al conectar con la base de datos.');
    }

    if (!storeData || (storeData as any).deletedAt) {
      throw new StoreNotFoundError('Esta tienda no existe');
    }

    if (storeData.isDisabled) {
      throw new StoreDisabledError('Esta tienda está deshabilitada temporalmente');
    }

    const [productsRes, categoriesRes, schedulesRes] = await Promise.all([
      supabase
        .from('products')
        .select(PRODUCT_WITH_VARIANTS_SELECT)
        .eq('storeId', storeData.id)
        .eq('isArchived', false)
        .order('sortOrder', { ascending: true }),
      supabase
        .from('categories')
        .select(CATEGORY_SELECT)
        .eq('storeId', storeData.id)
        .order('sortOrder', { ascending: true }),
      storeData.hasBusinessHours
        ? supabase.from('day_schedules').select('*, ranges:time_ranges(*)').eq('storeId', storeData.id)
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    return normalizeStoreData(
      {
        ...storeData,
        products: productsRes.data || [],
        categories: categoriesRes.data || [],
        schedules: schedulesRes.data || [],
        paymentConfig: null,
        manualPaymentMethods: [],
        shippingZones: [],
        promotions: [],
      },
      R2_PUBLIC_URL
    );
  })().finally(() => {
    inFlightCoreRequests.delete(cleanSlug);
  });

  inFlightCoreRequests.set(cleanSlug, task);
  return task;
}

/**
 * Direct Supabase query for Phase 2 checkout extras (used by server BFF & client fallback).
 */
export async function fetchStoreCheckoutExtrasDirect(storeId: string): Promise<StoreCheckoutExtras> {
  if (!storeId) {
    return {
      paymentConfig: null,
      manualPaymentMethods: [],
      shippingZones: [],
      promotions: [],
    };
  }

  const [paymentConfigRes, manualPaymentMethodsRes, shippingZonesRes, promotionsRes] =
    await Promise.all([
      supabase
        .from('store_payment_configs')
        .select(
          'id, storeId, onlinePaymentEnabled, mercadoPagoConnected, mercadoPagoAccountLabel, mercadoPagoConnectedAt, paymentTiming, qrAttachmentEnabled, qrImages, notifyNewReceipts, notifyBuyerRejection'
        )
        .eq('storeId', storeId)
        .maybeSingle(),
      supabase
        .from('store_manual_payment_methods')
        .select(
          'id, storeId, paymentConfigId, name, instructions, category, isActive, qrAttachmentEnabled, qrImages, sortOrder'
        )
        .eq('storeId', storeId)
        .eq('isActive', true)
        .order('sortOrder', { ascending: true }),
      supabase
        .from('shipping_zones')
        .select(SHIPPING_ZONE_SELECT)
        .eq('storeId', storeId)
        .eq('isActive', true)
        .order('sortOrder', { ascending: true }),
      supabase
        .from('promotions')
        .select('*, promotionProducts:promotion_products(*), promotionCategories:promotion_categories(*)')
        .eq('storeId', storeId)
        .eq('isActive', true),
    ]);

  return {
    paymentConfig: normalizePaymentConfig(paymentConfigRes.data || null, R2_PUBLIC_URL),
    manualPaymentMethods: normalizeManualPaymentMethods(manualPaymentMethodsRes.data || [], R2_PUBLIC_URL),
    shippingZones: normalizeShippingZones(shippingZonesRes.data || []),
    promotions: normalizePromotions(promotionsRes.data || []),
  };
}

/**
 * Phase 2 (Deferred / Background): Fetches payment config, manual payment methods,
 * 4-level shipping zones, and promotions via cached BFF first, with Supabase fallback.
 */
export async function fetchStoreCheckoutExtras(
  storeId: string,
  options?: { fresh?: boolean }
): Promise<StoreCheckoutExtras> {
  if (!storeId) {
    return {
      paymentConfig: null,
      manualPaymentMethods: [],
      shippingZones: [],
      promotions: [],
    };
  }

  const isFresh = Boolean(options?.fresh);
  const requestKey = isFresh ? `fresh:${storeId}` : storeId;
  const existing = inFlightCheckoutRequests.get(requestKey);
  if (existing) return existing;

  const task = (async (): Promise<StoreCheckoutExtras> => {
    if (typeof window !== 'undefined') {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const suffix = isFresh ? '?fresh=1' : '';
        const res = await fetch(`/api/storefront-extras/${encodeURIComponent(storeId)}${suffix}`, {
          method: 'GET',
          cache: isFresh ? 'no-store' : 'default',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (res.ok) {
          const etag = res.headers.get('etag');
          if (etag) latestExtrasEtagsByStoreId.set(storeId, etag);
          const data = (await res.json()) as StoreCheckoutExtras;
          if (data && typeof data === 'object' && Array.isArray(data.shippingZones)) {
            return data;
          }
        }
      } catch {
        // Fallback to direct Supabase query
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return fetchStoreCheckoutExtrasDirect(storeId);
  })().finally(() => {
    inFlightCheckoutRequests.delete(requestKey);
  });

  inFlightCheckoutRequests.set(requestKey, task);
  return task;
}

/**
 * Versioned ETag check for checkout extras: returns 'unchanged' on HTTP 304 (0 bytes)
 * or 'ok' with updated payment configs, shipping zones, and promotions.
 */
export async function fetchStoreCheckoutExtrasVersioned(
  storeId: string,
  prevEtag?: string | null,
  options?: { fresh?: boolean }
): Promise<
  | { status: 'unchanged'; etag: string | null }
  | { status: 'ok'; extras: StoreCheckoutExtras; etag: string | null }
> {
  if (!storeId) {
    return {
      status: 'ok',
      extras: { paymentConfig: null, manualPaymentMethods: [], shippingZones: [], promotions: [] },
      etag: null,
    };
  }

  const effectivePrevEtag = prevEtag ?? latestExtrasEtagsByStoreId.get(storeId) ?? null;

  if (typeof window !== 'undefined') {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);
    try {
      const suffix = options?.fresh ? '?fresh=1' : '';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (effectivePrevEtag && !options?.fresh) {
        headers['If-None-Match'] = effectivePrevEtag;
      }
      const res = await fetch(`/api/storefront-extras/${encodeURIComponent(storeId)}${suffix}`, {
        method: 'GET',
        cache: 'no-cache',
        headers,
        signal: controller.signal,
      });

      if (res.status === 304) {
        return { status: 'unchanged', etag: effectivePrevEtag };
      }

      if (res.ok) {
        const nextEtag = res.headers.get('etag') || null;
        if (nextEtag) latestExtrasEtagsByStoreId.set(storeId, nextEtag);
        if (effectivePrevEtag && nextEtag && effectivePrevEtag === nextEtag && !options?.fresh) {
          return { status: 'unchanged', etag: nextEtag };
        }
        const data = (await res.json()) as StoreCheckoutExtras;
        if (data && typeof data === 'object' && Array.isArray(data.shippingZones)) {
          return { status: 'ok', extras: data, etag: nextEtag };
        }
      }
    } catch {
      // Fallback to direct Supabase query below
    } finally {
      clearTimeout(timeoutId);
    }
  }

  const extras = await fetchStoreCheckoutExtrasDirect(storeId);
  return { status: 'ok', extras, etag: null };
}

/**
 * Fast BFF endpoint: fetches normalized Store core in a single HTTP request
 * (backed by server LRU cache, ETag, and Brotli compression), with automatic Supabase fallback.
 */
export async function fetchStoreCatalogFast(
  slug: string,
  options?: { fresh?: boolean }
): Promise<Store> {
  const cleanSlug = slug.trim().toLowerCase();

  if (RESERVED_SLUGS.has(cleanSlug)) {
    throw new StoreNotFoundError('Esta tienda no existe');
  }

  const isFresh = Boolean(options?.fresh);
  const requestKey = isFresh ? `fast:fresh:${cleanSlug}` : `fast:${cleanSlug}`;
  const existing = inFlightCoreRequests.get(requestKey);
  if (existing) return existing;

  const task = (async (): Promise<Store> => {
    if (typeof window !== 'undefined') {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const suffix = isFresh ? '?fresh=1' : '';
        const res = await fetch(`/api/storefront/${encodeURIComponent(cleanSlug)}${suffix}`, {
          method: 'GET',
          cache: isFresh ? 'no-store' : 'default',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (res.status === 404) {
          throw new StoreNotFoundError('Esta tienda no existe');
        }
        if (res.status === 423) {
          throw new StoreDisabledError('Esta tienda está deshabilitada temporalmente');
        }
        if (res.ok) {
          const etag = res.headers.get('etag');
          if (etag) latestCatalogEtagsBySlug.set(cleanSlug, etag);
          const data = (await res.json()) as Store;
          if (data && data.id) {
            return data;
          }
        }
      } catch (err) {
        if (err instanceof StoreNotFoundError || err instanceof StoreDisabledError) {
          throw err;
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return fetchStoreCatalogCore(cleanSlug);
  })().finally(() => {
    inFlightCoreRequests.delete(requestKey);
  });

  inFlightCoreRequests.set(requestKey, task);
  return task;
}

/**
 * Versioned ETag check for full catalog core (store design/theme/settings, products, variants, categories, schedules):
 * returns 'unchanged' on HTTP 304 (0 bytes) or 'ok' with full updated Store core when any DB table changed.
 */
export async function fetchStoreCatalogVersioned(
  slug: string,
  prevEtag?: string | null,
  options?: { fresh?: boolean }
): Promise<
  | { status: 'unchanged'; etag: string | null }
  | { status: 'ok'; store: Store; etag: string | null }
  | { status: 'disabled' }
  | { status: 'not_found' }
> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug)) {
    return { status: 'not_found' };
  }

  const effectivePrevEtag = prevEtag ?? latestCatalogEtagsBySlug.get(cleanSlug) ?? null;

  if (typeof window !== 'undefined') {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);
    try {
      const suffix = options?.fresh ? '?fresh=1' : '';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (effectivePrevEtag && !options?.fresh) {
        headers['If-None-Match'] = effectivePrevEtag;
      }
      const res = await fetch(`/api/storefront/${encodeURIComponent(cleanSlug)}${suffix}`, {
        method: 'GET',
        cache: 'no-cache',
        headers,
        signal: controller.signal,
      });

      if (res.status === 304) {
        return { status: 'unchanged', etag: effectivePrevEtag };
      }
      if (res.status === 404) {
        return { status: 'not_found' };
      }
      if (res.status === 423) {
        return { status: 'disabled' };
      }
      if (res.ok) {
        const nextEtag = res.headers.get('etag') || null;
        if (nextEtag) latestCatalogEtagsBySlug.set(cleanSlug, nextEtag);
        if (effectivePrevEtag && nextEtag && effectivePrevEtag === nextEtag && !options?.fresh) {
          return { status: 'unchanged', etag: nextEtag };
        }
        const data = (await res.json()) as Store;
        if (data && data.id) {
          return { status: 'ok', store: data, etag: nextEtag };
        }
      }
    } catch {
      // Fallback to direct Supabase query below
    } finally {
      clearTimeout(timeoutId);
    }
  }

  try {
    const store = await fetchStoreCatalogCore(cleanSlug);
    return { status: 'ok', store, etag: null };
  } catch (err) {
    if (err instanceof StoreDisabledError) return { status: 'disabled' };
    if (err instanceof StoreNotFoundError) return { status: 'not_found' };
    throw err;
  }
}

/**
 * Resolves a store by hostname (subdomain *.lidini.com or custom domain) via
 * `${API_BASE_URL}/api/public/store-by-host?host=...`, falling back to subdomain
 * catalog lookup only on transient network/5xx failures.
 */
export async function fetchStoreByHost(host: string): Promise<Store> {
  const cleanHost = normalizeHostname(host);
  if (!cleanHost) {
    throw new StoreNotFoundError('Esta tienda no existe');
  }

  const requestKey = `host:${cleanHost}`;
  const existing = inFlightCoreRequests.get(requestKey);
  if (existing) return existing;

  const task = (async (): Promise<Store> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let receivedNotFound = false;
    let receivedDisabled = false;

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/public/store-by-host?host=${encodeURIComponent(cleanHost)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        }
      );

      if (res.status === 404) {
        receivedNotFound = true;
        throw new StoreNotFoundError('Esta tienda no existe');
      }
      if (res.status === 423) {
        receivedDisabled = true;
        throw new StoreDisabledError('Esta tienda está deshabilitada temporalmente');
      }

      if (res.ok) {
        const data = await res.json();
        if (!data || data.success === false || !data.store) {
          receivedNotFound = true;
          throw new StoreNotFoundError('Esta tienda no existe');
        }
        if (data.store.deletedAt) {
          receivedNotFound = true;
          throw new StoreNotFoundError('Esta tienda no existe');
        }
        if (data.store.isDisabled) {
          receivedDisabled = true;
          throw new StoreDisabledError('Esta tienda está deshabilitada temporalmente');
        }

        const publicStorePayload = sanitizePublicStorePayload(data.store);

        return normalizeStoreData(
          {
            ...publicStorePayload,
            username: publicStorePayload.username || data.storeSlug || '',
          },
          R2_PUBLIC_URL
        );
      }
    } catch (err) {
      if (
        receivedNotFound ||
        receivedDisabled ||
        err instanceof StoreNotFoundError ||
        err instanceof StoreDisabledError
      ) {
        throw err;
      }
    } finally {
      clearTimeout(timeoutId);
    }

    const subdomainSlug = extractLidiniSubdomainSlug(cleanHost);
    if (subdomainSlug) {
      return fetchStoreCatalogFast(subdomainSlug);
    }

    throw new Error('No se pudo resolver la tienda para este dominio.');
  })().finally(() => {
    inFlightCoreRequests.delete(requestKey);
  });

  inFlightCoreRequests.set(requestKey, task);
  return task;
}

/**
 * Full store fetch (kept for compatibility). Reuses deduplicated Phase 1 + Phase 2 queries.
 */
export async function fetchStoreBySlug(slug: string): Promise<Store> {
  const core = await fetchStoreCatalogFast(slug);
  const extras = await fetchStoreCheckoutExtras(core.id);
  return {
    ...core,
    ...extras,
  };
}

// =========================================================================
// Granular AJAX slice fetchers (for surgical Realtime updates without full reload)
// =========================================================================

export async function fetchStoreShellById(storeId: string): Promise<{
  status: 'ok';
  shell: ReturnType<typeof normalizeStoreShellFields>;
} | { status: 'disabled' } | { status: 'not_found' }> {
  const { data, error } = await supabase
    .from('public_stores')
    .select(STORE_PUBLIC_SELECT)
    .eq('id', storeId)
    .maybeSingle();

  if (error || !data || (data as any).deletedAt) return { status: 'not_found' };
  if (data.isDisabled) return { status: 'disabled' };
  return { status: 'ok', shell: normalizeStoreShellFields(data, R2_PUBLIC_URL) };
}

export async function fetchStoreShellVersioned(
  storeId: string,
  prevEtag?: string | null,
  options?: { fresh?: boolean }
): Promise<
  | { status: 'unchanged'; etag: string | null }
  | { status: 'ok'; shell: ReturnType<typeof normalizeStoreShellFields>; etag: string | null }
  | { status: 'disabled' }
  | { status: 'not_found' }
> {
  if (!storeId) return { status: 'not_found' };

  if (typeof window !== 'undefined') {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const suffix = options?.fresh ? '?fresh=1' : '';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (prevEtag && !options?.fresh) {
        headers['If-None-Match'] = prevEtag;
      }
      const res = await fetch(`/api/storefront-shell/${encodeURIComponent(storeId)}${suffix}`, {
        method: 'GET',
        cache: 'no-cache',
        headers,
        signal: controller.signal,
      });

      if (res.status === 304) {
        return { status: 'unchanged', etag: prevEtag || null };
      }
      if (res.status === 404) {
        return { status: 'not_found' };
      }
      if (res.status === 423) {
        return { status: 'disabled' };
      }
      if (res.ok) {
        const nextEtag = res.headers.get('etag') || null;
        if (prevEtag && nextEtag && prevEtag === nextEtag && !options?.fresh) {
          return { status: 'unchanged', etag: nextEtag };
        }
        const shell = (await res.json()) as ReturnType<typeof normalizeStoreShellFields>;
        if (shell && shell.id) {
          return { status: 'ok', shell, etag: nextEtag };
        }
      }
    } catch {
      // Fallback to direct Supabase query below
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return fetchStoreShellById(storeId).then((res) =>
    res.status === 'ok' ? { ...res, etag: null } : res
  );
}

export async function fetchSingleProductById(
  productId: string,
  categories: Category[]
): Promise<Product | null> {
  if (!productId) return null;
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_WITH_VARIANTS_SELECT)
    .eq('id', productId)
    .maybeSingle();

  if (error || !data || (data as any).isArchived) return null;
  const categoryMap = new Map<string, string>();
  categories.forEach((c) => categoryMap.set(c.id, c.name));
  return normalizeSingleProduct(data, categoryMap, undefined, R2_PUBLIC_URL);
}

export async function fetchStoreCategories(storeId: string): Promise<Category[]> {
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_SELECT)
    .eq('storeId', storeId)
    .order('sortOrder', { ascending: true });
  return normalizeCategoriesAndMap(data || [], R2_PUBLIC_URL).visibleCategories;
}

export async function fetchStoreProducts(storeId: string, categories: Category[]): Promise<Product[]> {
  const { data } = await supabase
    .from('products')
    .select(PRODUCT_WITH_VARIANTS_SELECT)
    .eq('storeId', storeId)
    .eq('isArchived', false)
    .order('sortOrder', { ascending: true });

  const categoryMap = new Map<string, string>();
  categories.forEach((c) => categoryMap.set(c.id, c.name));
  return (data || [])
    .map((p: any) => normalizeSingleProduct(p, categoryMap, undefined, R2_PUBLIC_URL))
    .filter(Boolean) as Product[];
}

export async function fetchStoreSchedules(storeId: string): Promise<any[]> {
  const { data } = await supabase
    .from('day_schedules')
    .select('*, ranges:time_ranges(*)')
    .eq('storeId', storeId);
  return data || [];
}

export async function fetchStorePayments(storeId: string): Promise<{
  paymentConfig: StorePaymentConfig | null;
  manualPaymentMethods: StoreManualPaymentMethod[];
}> {
  const [paymentConfigRes, manualPaymentMethodsRes] = await Promise.all([
    supabase
      .from('store_payment_configs')
      .select(
        'id, storeId, onlinePaymentEnabled, mercadoPagoConnected, mercadoPagoAccountLabel, mercadoPagoConnectedAt, paymentTiming, qrAttachmentEnabled, qrImages, notifyNewReceipts, notifyBuyerRejection'
      )
      .eq('storeId', storeId)
      .maybeSingle(),
    supabase
      .from('store_manual_payment_methods')
      .select(
        'id, storeId, paymentConfigId, name, instructions, category, isActive, qrAttachmentEnabled, qrImages, sortOrder'
      )
      .eq('storeId', storeId)
      .eq('isActive', true)
      .order('sortOrder', { ascending: true }),
  ]);

  return {
    paymentConfig: normalizePaymentConfig(paymentConfigRes.data || null, R2_PUBLIC_URL),
    manualPaymentMethods: normalizeManualPaymentMethods(manualPaymentMethodsRes.data || [], R2_PUBLIC_URL),
  };
}

export async function fetchStoreShippingZones(storeId: string): Promise<ShippingZone[]> {
  const { data } = await supabase
    .from('shipping_zones')
    .select(SHIPPING_ZONE_SELECT)
    .eq('storeId', storeId)
    .eq('isActive', true)
    .order('sortOrder', { ascending: true });
  return normalizeShippingZones(data || []);
}

export async function fetchStorePromotions(storeId: string): Promise<Promotion[]> {
  const { data } = await supabase
    .from('promotions')
    .select('*, promotionProducts:promotion_products(*), promotionCategories:promotion_categories(*)')
    .eq('storeId', storeId)
    .eq('isActive', true);
  return normalizePromotions(data || []);
}

export interface GranularRealtimeHandlers {
  onProductEvent: (eventType: 'INSERT' | 'UPDATE' | 'DELETE', productId: string) => void;
  onCategoriesChange: () => void;
  onPaymentsChange: () => void;
  onShippingChange: () => void;
  onSchedulesChange: () => void;
  onPromotionsChange: () => void;
  onStoreShellChange: () => void;
  getKnownZoneIds?: () => Set<string>;
  getKnownProductIds?: () => Set<string>;
  getProductIdByVariantId?: (variantId: string) => string | undefined;
  getKnownScheduleIds?: () => Set<string>;
  getKnownPromotionIds?: () => Set<string>;
  getKnownDeliveryTypeIds?: () => Set<string>;
  getKnownPickupDayIds?: () => Set<string>;
  getKnownPickupHourIds?: () => Set<string>;
}

/**
 * Surgical Supabase Realtime subscription: routes each table event to its own lightweight AJAX handler
 * instead of reloading the entire store, and does NOT trigger redundant reloads on SUBSCRIBED.
 */
export function subscribeToStoreGranular(storeId: string, handlers: GranularRealtimeHandlers) {
  if (!storeId) return () => {};

  const channel = supabase
    .channel(`public:store_${storeId}_realtime_v3`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'products', filter: `storeId=eq.${storeId}` },
      (payload: any) => {
        const eventType = payload?.eventType as 'INSERT' | 'UPDATE' | 'DELETE' | undefined;
        const productId = String(payload?.new?.id || payload?.old?.id || '');
        if (eventType && productId) {
          handlers.onProductEvent(eventType, productId);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'product_wholesale_tiers' },
      (payload: any) => {
        const productId = String(payload?.new?.productId || payload?.old?.productId || '');
        const knownProducts = handlers.getKnownProductIds?.();
        if (!productId || !knownProducts || !knownProducts.has(productId)) {
          return;
        }
        handlers.onProductEvent('UPDATE', productId);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'product_variants' },
      (payload: any) => {
        const productId = String(payload?.new?.productId || payload?.old?.productId || '');
        const knownProducts = handlers.getKnownProductIds?.();
        if (!productId || !knownProducts || !knownProducts.has(productId)) {
          return;
        }
        handlers.onProductEvent('UPDATE', productId);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'product_variant_options' },
      (payload: any) => {
        const variantId = String(payload?.new?.variantId || payload?.old?.variantId || '');
        const productId = variantId ? handlers.getProductIdByVariantId?.(variantId) : undefined;
        if (productId) {
          handlers.onProductEvent('UPDATE', productId);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'categories', filter: `storeId=eq.${storeId}` },
      () => handlers.onCategoriesChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'store_payment_configs', filter: `storeId=eq.${storeId}` },
      () => handlers.onPaymentsChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'store_manual_payment_methods', filter: `storeId=eq.${storeId}` },
      () => handlers.onPaymentsChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shipping_zones', filter: `storeId=eq.${storeId}` },
      () => handlers.onShippingChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shipping_delivery_types' },
      (payload: any) => {
        const zoneId = String(payload?.new?.zoneId || payload?.old?.zoneId || '');
        const knownZones = handlers.getKnownZoneIds?.();
        if (knownZones && knownZones.size > 0 && zoneId && !knownZones.has(zoneId)) {
          return;
        }
        handlers.onShippingChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shipping_schedule_promises' },
      (payload: any) => {
        const deliveryTypeId = String(payload?.new?.deliveryTypeId || payload?.old?.deliveryTypeId || '');
        const knownDT = handlers.getKnownDeliveryTypeIds?.();
        if (knownDT && knownDT.size > 0 && deliveryTypeId && !knownDT.has(deliveryTypeId)) {
          return;
        }
        handlers.onShippingChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shipping_pickup_day_schedules' },
      (payload: any) => {
        const deliveryTypeId = String(payload?.new?.deliveryTypeId || payload?.old?.deliveryTypeId || '');
        const knownDT = handlers.getKnownDeliveryTypeIds?.();
        if (knownDT && knownDT.size > 0 && deliveryTypeId && !knownDT.has(deliveryTypeId)) {
          return;
        }
        handlers.onShippingChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'shipping_pickup_time_slots' },
      (payload: any) => {
        const pickupDayId = String(
          payload?.new?.pickupDayId ||
            payload?.old?.pickupDayId ||
            payload?.new?.pickupHourId ||
            payload?.old?.pickupHourId ||
            ''
        );
        const knownPD = handlers.getKnownPickupDayIds?.() ?? handlers.getKnownPickupHourIds?.();
        if (knownPD && knownPD.size > 0 && pickupDayId && !knownPD.has(pickupDayId)) {
          return;
        }
        handlers.onShippingChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'day_schedules', filter: `storeId=eq.${storeId}` },
      () => handlers.onSchedulesChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'time_ranges' },
      (payload: any) => {
        const scheduleId = String(payload?.new?.scheduleId || payload?.old?.scheduleId || '');
        const knownSchedules = handlers.getKnownScheduleIds?.();
        if (!scheduleId || !knownSchedules || !knownSchedules.has(scheduleId)) {
          return;
        }
        handlers.onSchedulesChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'promotions', filter: `storeId=eq.${storeId}` },
      () => handlers.onPromotionsChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'promotion_products' },
      (payload: any) => {
        const promotionId = String(payload?.new?.promotionId || payload?.old?.promotionId || '');
        const knownPromos = handlers.getKnownPromotionIds?.();
        if (!promotionId || !knownPromos || !knownPromos.has(promotionId)) {
          return;
        }
        handlers.onPromotionsChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'promotion_categories' },
      (payload: any) => {
        const promotionId = String(payload?.new?.promotionId || payload?.old?.promotionId || '');
        const knownPromos = handlers.getKnownPromotionIds?.();
        if (!promotionId || !knownPromos || !knownPromos.has(promotionId)) {
          return;
        }
        handlers.onPromotionsChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'stores', filter: `id=eq.${storeId}` },
      () => handlers.onStoreShellChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Legacy wrapper kept for backward compatibility (fixed to NOT loop on SUBSCRIBED).
 */
export function subscribeToStore(
  storeId: string,
  onProductChange: () => void,
  onStoreChange: () => void
) {
  return subscribeToStoreGranular(storeId, {
    onProductEvent: () => onProductChange(),
    onCategoriesChange: onStoreChange,
    onPaymentsChange: onStoreChange,
    onShippingChange: onStoreChange,
    onSchedulesChange: onStoreChange,
    onPromotionsChange: onStoreChange,
    onStoreShellChange: onStoreChange,
  });
}

export interface CreateOrderParams {
  order: {
    id: string;
    storeId: string;
    storeSlug?: string;
    amount: number;
    currency: string;
    status?: OrderStatus;
    workflowStage?: OrderWorkflowStage;
    paymentCondition?: OrderPaymentCondition;
    pendingPaymentAmount?: number | null;
    paidAmount?: number | null;
    salesChannel?: string;
    orderOrigin?: string;
    isTestOrder?: boolean;
    customerName?: string | null;
    customerPhone?: string | null;
    customerEmail?: string | null;
    customerDocType?: string | null;
    customerDocNumber?: string | null;
    deliveryMethod?: string | null;
    shippingCarrier?: string | null;
    shippingCost?: number;
    shippingAddress?: string | null;
    shippingDistrict?: string | null;
    shippingCity?: string | null;
    shippingRegion?: string | null;
    deliveryInstructions?: string | null;
    billingType?: string | null;
    billingCountry?: string | null;
    billingName?: string | null;
    billingDocType?: string | null;
    billingDocNumber?: string | null;
    paymentMethod?: string | null;
    promotionId?: string | null;
    promotionName?: string | null;
    discountAmount?: number;
    trackingCode?: string | null;
    trackingStatus?: string | null;
    trackingUrl?: string | null;
    notes?: string | null;
    additionalFieldValues?: Record<string, any> | null;
    createdAt?: string;
  };
  items: Array<{
    id?: string;
    orderId: string;
    productId: string;
    name: string;
    price: number;
    quantity: number;
    imageUrl?: string | null;
    variantOptionIds: string[];
  }>;
  requiresOnlinePayment?: boolean;
}

export interface OrderTrackingResult {
  orderId: string;
  orderNumber?: string | null;
  status?: OrderStatus;
  paymentCondition?: OrderPaymentCondition;
  trackingCode?: string | null;
  trackingStatus?: string | null;
  trackingUrl?: string | null;
  checkoutUrl: string | null;
  onlinePayment: OrderOnlinePayment | null;
  onlinePayments: OrderOnlinePayment[];
  onlinePaymentStatus: OnlinePaymentStatus | null;
}

function extractOnlinePaymentInfo(orderData: any): {
  checkoutUrl: string | null;
  onlinePayment: OrderOnlinePayment | null;
  onlinePayments: OrderOnlinePayment[];
  onlinePaymentStatus: OnlinePaymentStatus | null;
  paymentCondition?: OrderPaymentCondition;
} {
  const rawPayments: OrderOnlinePayment[] = Array.isArray(orderData?.onlinePayments)
    ? orderData.onlinePayments.filter(Boolean)
    : [];
  const singlePayment: OrderOnlinePayment | null =
    orderData?.onlinePayment && typeof orderData.onlinePayment === 'object'
      ? orderData.onlinePayment
      : null;

  const onlinePayments: OrderOnlinePayment[] =
    rawPayments.length > 0 ? rawPayments : singlePayment ? [singlePayment] : [];

  const paymentCondition = orderData?.paymentCondition as OrderPaymentCondition | undefined;
  const approvedPayment = onlinePayments.find((p) => p?.status === 'approved') || null;
  const pendingWithUrl =
    onlinePayments.find(
      (p) =>
        p?.status === 'pending' &&
        typeof p?.checkoutUrl === 'string' &&
        p.checkoutUrl.trim().length > 0
    ) || null;

  const directCheckoutUrl =
    typeof orderData?.checkoutUrl === 'string' && orderData.checkoutUrl.trim()
      ? orderData.checkoutUrl.trim()
      : null;
  const singlePendingUrl =
    singlePayment?.status === 'pending' &&
    typeof singlePayment?.checkoutUrl === 'string' &&
    singlePayment.checkoutUrl.trim()
      ? singlePayment.checkoutUrl.trim()
      : null;

  const isCompleted = paymentCondition === 'completo' || Boolean(approvedPayment);
  const checkoutUrl = isCompleted
    ? null
    : pendingWithUrl?.checkoutUrl?.trim() || singlePendingUrl || directCheckoutUrl || null;

  const primaryPayment = pendingWithUrl || approvedPayment || singlePayment || onlinePayments[0] || null;
  const onlinePaymentStatus: OnlinePaymentStatus | null = primaryPayment?.status || null;

  return {
    checkoutUrl,
    onlinePayment: primaryPayment,
    onlinePayments,
    onlinePaymentStatus,
    paymentCondition,
  };
}

export async function createStoreOrder(
  params: CreateOrderParams
): Promise<{
  success: boolean;
  itemsSaved?: boolean;
  error?: string;
  errorCode?: string;
  orderData?: any;
  itemsData?: any;
  onlinePayments?: OrderOnlinePayment[];
  checkoutUrl?: string | null;
  paymentCondition?: OrderPaymentCondition;
  onlinePaymentStatus?: OnlinePaymentStatus | null;
}> {
  const { order, items, requiresOnlinePayment } = params;

  const makeItemId = () => {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `item_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      }
    } catch {
      // fallback
    }
    return `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  };

  const toNum = (v: any) => (typeof v === 'string' ? parseFloat(v) : Number(v));
  const cleanItems = (items || []).map((it) => ({
    id: it.id || makeItemId(),
    orderId: order.id,
    productId: it.productId || null,
    name: it.name,
    price: toNum(it.price) || 0,
    quantity: Math.max(1, Math.trunc(toNum(it.quantity)) || 1),
    imageUrl: it.imageUrl || null,
    variantOptionIds: Array.isArray(it.variantOptionIds)
      ? Array.from(
          new Set(
            it.variantOptionIds.filter(
              (id): id is string => typeof id === 'string' && id.trim().length > 0
            )
          )
        )
      : [],
  }));

  const isMercadoPagoMethod = (order.paymentMethod || '')
    .toLowerCase()
    .includes('mercado pago');
  const needsBackendForOnlinePayment =
    requiresOnlinePayment !== undefined ? Boolean(requiresOnlinePayment) : isMercadoPagoMethod;

  const orderRow = {
    id: order.id,
    storeId: order.storeId,
    amount: order.amount,
    currency: order.currency || 'PEN',
    status: order.status || 'Pendiente',
    workflowStage: order.workflowStage || 'en_validacion',
    paymentCondition: isMercadoPagoMethod ? 'pendiente' : order.paymentCondition || 'pendiente',
    pendingPaymentAmount: order.pendingPaymentAmount ?? order.amount,
    paidAmount: order.paidAmount ?? 0,
    salesChannel: order.salesChannel || 'Página web',
    orderOrigin: order.orderOrigin || 'Catálogo web',
    isTestOrder: Boolean(order.isTestOrder),
    customerName: order.customerName || null,
    customerPhone: order.customerPhone || null,
    customerEmail: order.customerEmail || null,
    customerDocType: order.customerDocType || null,
    customerDocNumber: order.customerDocNumber || null,
    paymentMethod: order.paymentMethod || null,
    deliveryMethod: order.deliveryMethod || null,
    shippingCarrier: order.shippingCarrier || null,
    shippingCost: order.shippingCost ?? 0,
    shippingAddress: order.shippingAddress || null,
    shippingDistrict: order.shippingDistrict || null,
    shippingCity: order.shippingCity || null,
    shippingRegion: order.shippingRegion || null,
    deliveryInstructions: order.deliveryInstructions || null,
    ...(order.billingType ? { billingType: order.billingType } : {}),
    ...(order.billingCountry ? { billingCountry: order.billingCountry } : {}),
    ...(order.billingName ? { billingName: order.billingName } : {}),
    ...(order.billingDocType ? { billingDocType: order.billingDocType } : {}),
    ...(order.billingDocNumber ? { billingDocNumber: order.billingDocNumber } : {}),
    promotionId: order.promotionId || null,
    promotionName: order.promotionName || null,
    discountAmount: order.discountAmount ?? 0,
    trackingUrl: order.trackingUrl || null,
    notes: order.notes || null,
    additionalFieldValues: order.additionalFieldValues || null,
    createdAt: order.createdAt || new Date().toISOString(),
  };

  const saveDirectToSupabase = async () => {
    try {
      const { error: orderError } = await supabase.from('orders').insert(orderRow);
      if (orderError) {
        console.warn(
          '[Lidini Supabase] Error al insertar en orders:',
          orderError.code,
          orderError.message
        );
        return {
          success: false,
          itemsSaved: false,
          error: orderError.message,
          errorCode: orderError.code,
        };
      }

      if (cleanItems.length === 0) {
        return { success: true, itemsSaved: true, orderData: orderRow, itemsData: [] };
      }

      const { error: itemsError } = await supabase.from('order_items').insert(cleanItems);
      if (itemsError) {
        console.warn(
          '[Lidini Supabase] Error al insertar en order_items:',
          itemsError.code,
          itemsError.message
        );
        return {
          success: true,
          itemsSaved: false,
          error: itemsError.message,
          errorCode: itemsError.code,
          orderData: orderRow,
        };
      }

      return { success: true, itemsSaved: true, orderData: orderRow, itemsData: cleanItems };
    } catch (err: any) {
      console.warn('[Lidini Supabase] Exception saving order & items:', err);
      return {
        success: false,
        itemsSaved: false,
        error: err?.message || 'Error guardando pedido y productos',
        errorCode: err?.code,
      };
    }
  };

  const saveViaBackendApi = async () => {
    const apiPayload = {
      id: order.id,
      storeId: order.storeId,
      ...(order.storeSlug ? { storeSlug: order.storeSlug } : {}),
      amount: order.amount,
      currency: order.currency || 'PEN',
      status: order.status || 'Pendiente',
      workflowStage: order.workflowStage || 'en_validacion',
      paymentCondition: needsBackendForOnlinePayment
        ? 'pendiente'
        : order.paymentCondition || 'pendiente',
      pendingPaymentAmount: order.pendingPaymentAmount ?? order.amount,
      paidAmount: order.paidAmount ?? 0,
      salesChannel: order.salesChannel || 'Página web',
      orderOrigin: order.orderOrigin || 'Catálogo web',
      isTestOrder: Boolean(order.isTestOrder),
      customerName: order.customerName || null,
      customerPhone: order.customerPhone || null,
      customerEmail: order.customerEmail || null,
      customerDocType: order.customerDocType || null,
      customerDocNumber: order.customerDocNumber || null,
      paymentMethod: order.paymentMethod || null,
      deliveryMethod: order.deliveryMethod || null,
      shippingCarrier: order.shippingCarrier || null,
      shippingCost: order.shippingCost ?? 0,
      shippingAddress: order.shippingAddress || null,
      shippingDistrict: order.shippingDistrict || null,
      shippingCity: order.shippingCity || null,
      shippingRegion: order.shippingRegion || null,
      deliveryInstructions: order.deliveryInstructions || null,
      ...(order.billingType ? { billingType: order.billingType } : {}),
      ...(order.billingCountry ? { billingCountry: order.billingCountry } : {}),
      ...(order.billingName ? { billingName: order.billingName } : {}),
      ...(order.billingDocType ? { billingDocType: order.billingDocType } : {}),
      ...(order.billingDocNumber ? { billingDocNumber: order.billingDocNumber } : {}),
      promotionId: order.promotionId || null,
      promotionName: order.promotionName || null,
      discountAmount: order.discountAmount ?? 0,
      trackingUrl: order.trackingUrl || null,
      notes: order.notes || null,
      additionalFieldValues: order.additionalFieldValues || null,
      items: cleanItems,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch(`${API_BASE_URL}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(apiPayload),
        signal: controller.signal,
      });

      let responseJson: any = null;
      try {
        responseJson = await res.json();
      } catch {
        responseJson = null;
      }

      if (!res.ok || responseJson?.success === false) {
        const errMsg =
          responseJson?.error ||
          responseJson?.message ||
          `No se pudo registrar el pedido (HTTP ${res.status}).`;
        const errCode = responseJson?.code || responseJson?.errorCode || String(res.status);
        return {
          success: false,
          itemsSaved: false,
          error: errMsg,
          errorCode: errCode,
        };
      }

      const createdOrder = responseJson?.order || responseJson?.data?.order || responseJson;
      const mpInfo = extractOnlinePaymentInfo(createdOrder);

      return {
        success: true,
        itemsSaved: true,
        orderData: createdOrder,
        itemsData: Array.isArray(createdOrder?.items) ? createdOrder.items : cleanItems,
        onlinePayments: mpInfo.onlinePayments,
        checkoutUrl: mpInfo.checkoutUrl,
        paymentCondition: mpInfo.paymentCondition,
        onlinePaymentStatus: mpInfo.onlinePaymentStatus,
      };
    } catch (apiNetworkErr: any) {
      console.warn('[Lidini API] POST /api/orders failed at network level:', apiNetworkErr);

      if (apiNetworkErr?.name === 'AbortError') {
        return {
          success: false,
          itemsSaved: false,
          error:
            'El servidor está tardando demasiado en responder. Verifica tu seguimiento o intenta nuevamente en unos segundos.',
        };
      }

      return {
        success: false,
        itemsSaved: false,
        error: needsBackendForOnlinePayment
          ? 'No se pudo conectar con el servidor principal para generar el pago con Mercado Pago. Intenta nuevamente.'
          : 'No se pudo conectar con el servidor para registrar el pedido. Intenta nuevamente.',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // Hybrid Fast Mode:
  // 1) Manual / WhatsApp orders go DIRECTLY to Supabase (~150-300ms).
  //    Only falls back to backend API if Supabase rejects due to RLS/permissions (not duplicate PK).
  if (!needsBackendForOnlinePayment) {
    const directResult = await saveDirectToSupabase();
    if (directResult.success || directResult.errorCode === '23505') {
      return directResult;
    }

    // Fallback to backend API if direct Supabase insert is blocked (e.g. 42501 RLS)
    const fallbackApiResult = await saveViaBackendApi();
    if (fallbackApiResult.success) {
      return fallbackApiResult;
    }
    return directResult.errorCode === '42501' ? fallbackApiResult : directResult;
  }

  // 2) Online Mercado Pago orders MUST go through the backend API so private MP tokens
  //    stay on the server and order_online_payments + checkoutUrl are generated securely.
  return saveViaBackendApi();
}

export async function trackStoreOrder(orderId: string): Promise<OrderTrackingResult | null> {
  const cleanOrderId = (orderId || '').trim();
  if (!cleanOrderId) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `${API_BASE_URL}/api/orders/track/${encodeURIComponent(cleanOrderId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;

    const data = await res.json();
    const orderData = data?.order || data?.data?.order || data;
    if (!orderData || typeof orderData !== 'object') return null;

    const mpInfo = extractOnlinePaymentInfo(orderData);
    return {
      orderId: orderData.id || cleanOrderId,
      orderNumber: orderData.orderNumber || null,
      status: orderData.status,
      paymentCondition: mpInfo.paymentCondition,
      trackingCode: orderData.trackingCode || null,
      trackingStatus: orderData.trackingStatus || null,
      trackingUrl: orderData.trackingUrl || null,
      checkoutUrl: mpInfo.checkoutUrl,
      onlinePayment: mpInfo.onlinePayment,
      onlinePayments: mpInfo.onlinePayments,
      onlinePaymentStatus: mpInfo.onlinePaymentStatus,
    };
  } catch (err) {
    console.warn('[Lidini API] Could not track order / fetch Mercado Pago checkout link:', err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

const VISIT_SESSION_STORAGE_KEY = 'lidini_visit_session_key';
let inMemoryVisitSessionKey: string | null = null;

export function getVisitSessionKey(): string {
  if (typeof window === 'undefined') return '';

  try {
    const existing = window.sessionStorage.getItem(VISIT_SESSION_STORAGE_KEY);
    if (existing && existing.trim()) {
      return existing;
    }
  } catch {
    // ignore
  }

  if (inMemoryVisitSessionKey) {
    return inMemoryVisitSessionKey;
  }

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

  inMemoryVisitSessionKey = generated;
  try {
    window.sessionStorage.setItem(VISIT_SESSION_STORAGE_KEY, generated);
  } catch {
    // ignore
  }

  return generated;
}

export async function recordStoreVisit(storeSlug: string, storeId?: string): Promise<void> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug)) return;

  const sessionKey = getVisitSessionKey();
  if (!sessionKey) return;

  try {
    const { error } = await supabase.rpc('record_store_visit', {
      storeSlug: cleanSlug,
      sessionKey,
    });

    if (!error) return;

    if (error.code === 'PGRST202') {
      const { error: pErr } = await supabase.rpc('record_store_visit', {
        p_store_slug: cleanSlug,
        p_session_key: sessionKey,
      });
      if (!pErr) return;

      if (pErr.code === 'PGRST202') {
        const { error: snakeErr } = await supabase.rpc('record_store_visit', {
          store_slug: cleanSlug,
          session_key: sessionKey,
        });
        if (!snakeErr) return;
      }
    }

    if (storeId && error.code === 'PGRST202') {
      await supabase.from('store_visits').insert({
        storeId,
        sessionKey,
      });
    }
  } catch (err) {
    console.warn('Could not record store visit:', err);
  }
}
