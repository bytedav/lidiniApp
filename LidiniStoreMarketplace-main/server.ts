import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  Store,
  Product,
  StorePaymentConfig,
  StoreManualPaymentMethod,
  ShippingZone,
  Promotion,
} from './src/types/store.ts';
import {
  buildStoreSeoPayload,
  buildStoreMonogramSvg,
  injectSeoIntoHtml,
  injectNoIndexIntoHtml,
} from './src/utils/seoPayload.ts';
import { slugify } from './src/utils/formatters.ts';
import {
  STORE_PUBLIC_SELECT,
  PRODUCT_WITH_VARIANTS_SELECT,
  CATEGORY_SELECT,
  SHIPPING_ZONE_SELECT,
  normalizeStoreData,
  normalizeStoreShellFields,
  normalizePaymentConfig,
  normalizeManualPaymentMethods,
  normalizeShippingZones,
  normalizePromotions,
  sanitizePublicStorePayload,
} from './src/services/storeNormalizer.ts';
import {
  extractLidiniSubdomainSlug,
  isCustomStoreDomain,
  isStoreHostDomain,
  normalizeHostname,
} from './src/utils/host.ts';

const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://dmcvjvzkooeuwraxqnxr.supabase.co';

const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_MdpowsVhNriIMzHVNnosKA_xEm7Elag';

const R2_PUBLIC_URL = (
  process.env.VITE_R2_PUBLIC_URL ||
  process.env.R2_PUBLIC_URL ||
  'https://cdn.lidini.com'
).replace(/\/+$/, '');

const API_BASE_URL = (
  process.env.VITE_API_BASE_URL ||
  process.env.API_BASE_URL ||
  'https://api.lidini.com'
).replace(/\/+$/, '');

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MARKETPLACE_ROOT_SEGMENTS = new Set([
  'marketplace',
  'explore',
  'categories',
  'deals',
  'cart',
  'saved',
  'orders',
  'account',
  'delete-account',
  'm',
  'products',
  'search',
]);

const RESERVED_SLUGS = new Set([
  'web',
  'app',
  'www',
  'admin',
  'api',
  'login',
  'signup',
  'pedido',
  'assets',
  '_next',
  'static',
  'favicon.ico',
  'favicon.svg',
  'robots.txt',
  'sitemap.xml',
  ...MARKETPLACE_ROOT_SEGMENTS,
]);

const PLATFORM_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="16" fill="#1e5144"/>
  <path d="M21 16v32h23v-7H29V16h-8z" fill="#ffffff"/>
</svg>`;

// High-concurrency LRU + coalesced caches for multi-tenant storefronts
const STOREFRONT_FRESH_TTL_MS = 2_000;
const STOREFRONT_STALE_TTL_MS = 300_000;
const STOREFRONT_MAX_CACHE_ENTRIES = 2000;
const EXTRAS_FRESH_TTL_MS = 2_000;
const EXTRAS_STALE_TTL_MS = 300_000;
const EXTRAS_MAX_CACHE_ENTRIES = 2000;
const SHELL_FRESH_TTL_MS = 2_000;
const SHELL_STALE_TTL_MS = 30_000;
const SHELL_MAX_CACHE_ENTRIES = 2000;

interface LazyCompressedPayload {
  jsonString: string;
  safeHtmlJson: string;
  etag: string;
  rawBuffer?: Buffer;
  brBuffer?: Buffer;
  gzipBuffer?: Buffer;
  inFlightBr?: Promise<Buffer>;
  inFlightGzip?: Promise<Buffer>;
}

interface StoreCheckoutExtrasPayload {
  paymentConfig: StorePaymentConfig | null;
  manualPaymentMethods: StoreManualPaymentMethod[];
  shippingZones: ShippingZone[];
  promotions: Promotion[];
}

type StorefrontLookupResult =
  | { status: 'ok'; store: Store; payload: LazyCompressedPayload; shellEtag: string }
  | { status: 'disabled'; store: null }
  | { status: 'not_found'; store: null };

type ShellLookupResult =
  | { status: 'ok'; slug: string; storeId: string; payload: LazyCompressedPayload }
  | { status: 'disabled'; storeId: string }
  | { status: 'not_found'; storeId: string };

interface CacheRecord<T> {
  freshUntil: number;
  staleUntil: number;
  value: T;
}

const storefrontCache = new Map<string, CacheRecord<StorefrontLookupResult>>();
const inFlightStorefrontLookups = new Map<string, Promise<StorefrontLookupResult>>();

const hostStorefrontCache = new Map<string, CacheRecord<StorefrontLookupResult>>();
const inFlightHostLookups = new Map<string, Promise<StorefrontLookupResult>>();

const extrasCache = new Map<string, CacheRecord<LazyCompressedPayload>>();
const inFlightExtrasLookups = new Map<string, Promise<LazyCompressedPayload | null>>();

const shellCache = new Map<string, CacheRecord<ShellLookupResult>>();
const inFlightShellLookups = new Map<string, Promise<ShellLookupResult>>();

interface CachedFaviconAsset {
  buffer: Buffer;
  contentType: string;
}

const FAVICON_CACHE_FRESH_TTL_MS = 300_000;
const FAVICON_CACHE_STALE_TTL_MS = 3_600_000;
const FAVICON_MAX_CACHE_ENTRIES = 250;
const customFaviconCache = new Map<string, CacheRecord<CachedFaviconAsset>>();

const storeSlugById = new Map<string, string>();
const storeHostsById = new Map<string, Set<string>>();
const productStoreIdById = new Map<string, string>();
const variantStoreIdById = new Map<string, string>();
const scheduleStoreIdById = new Map<string, string>();
const zoneStoreIdById = new Map<string, string>();
const deliveryTypeStoreIdById = new Map<string, string>();
const pickupDayStoreIdById = new Map<string, string>();
const promotionStoreIdById = new Map<string, string>();

const marketplaceCatalogCache = new Map<string, CacheRecord<LazyCompressedPayload>>();
let inFlightMarketplaceCatalog: Promise<LazyCompressedPayload> | null = null;
const MARKETPLACE_CACHE_FRESH_TTL_MS = 30_000;
const MARKETPLACE_CACHE_STALE_TTL_MS = 180_000;

function invalidateStoreCachesById(storeId: string) {
  marketplaceCatalogCache.clear();
  if (!storeId) return;
  extrasCache.delete(storeId);
  shellCache.delete(storeId);
  const slug = storeSlugById.get(storeId);
  if (slug) {
    storefrontCache.delete(slug);
  }
  const hosts = storeHostsById.get(storeId);
  if (hosts) {
    for (const h of hosts) {
      hostStorefrontCache.delete(h);
    }
  }
}

function getLruEntry<T>(cache: Map<string, CacheRecord<T>>, key: string): CacheRecord<T> | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  // O(1) LRU touch: promote active store to newest position
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

function setLruEntry<T>(
  cache: Map<string, CacheRecord<T>>,
  key: string,
  freshMs: number,
  staleMs: number,
  maxEntries: number,
  value: T
) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  const now = Date.now();
  cache.set(key, {
    freshUntil: now + freshMs,
    staleUntil: now + staleMs,
    value,
  });
}

function escapeJsonForHtml(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeJsonStringForHtml(jsonString: string): string {
  return jsonString
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function createLazyPayload(data: unknown, precomputeHtmlJson: boolean): LazyCompressedPayload {
  const jsonString = JSON.stringify(data);
  const etag = `"${createHash('sha1').update(jsonString).digest('hex').slice(0, 20)}"`;
  return {
    jsonString,
    safeHtmlJson: precomputeHtmlJson ? escapeJsonStringForHtml(jsonString) : '',
    etag,
  };
}

async function getCompressedBuffer(
  payload: LazyCompressedPayload,
  encoding: 'br' | 'gzip'
): Promise<Buffer> {
  if (encoding === 'br') {
    if (payload.brBuffer) return payload.brBuffer;
    if (payload.inFlightBr) return payload.inFlightBr;
    payload.rawBuffer ??= Buffer.from(payload.jsonString, 'utf-8');
    payload.inFlightBr = brotliCompressAsync(payload.rawBuffer, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
    })
      .then((buf) => {
        payload.brBuffer = buf;
        return buf;
      })
      .finally(() => {
        payload.inFlightBr = undefined;
      });
    return payload.inFlightBr;
  }

  if (payload.gzipBuffer) return payload.gzipBuffer;
  if (payload.inFlightGzip) return payload.inFlightGzip;
  payload.rawBuffer ??= Buffer.from(payload.jsonString, 'utf-8');
  payload.inFlightGzip = gzipAsync(payload.rawBuffer, { level: 6 })
    .then((buf) => {
      payload.gzipBuffer = buf;
      return buf;
    })
    .finally(() => {
      payload.inFlightGzip = undefined;
    });
  return payload.inFlightGzip;
}

function injectInitialStoreBootstrap(
  html: string,
  slug: string,
  store: Store,
  payload: LazyCompressedPayload,
  host?: string
): string {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(store.primaryColor || '')
    ? (store.primaryColor as string)
    : '#1e5144';
  let hex = safeColor.slice(1);
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  const num = parseInt(hex.slice(0, 6), 16);
  const rgb = isNaN(num) ? '30, 81, 68' : `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;

  const themeScript = `<script id="lidini-ssr-theme">(function(){var r=document.documentElement;${
    store.isDarkMode ? "r.classList.add('dark');" : "r.classList.remove('dark');"
  }r.style.setProperty('--brand-primary',${JSON.stringify(safeColor)});r.style.setProperty('--brand-primary-rgb',${JSON.stringify(rgb)});})();</script>`;

  const safeSlugJson = escapeJsonForHtml(slug);
  const hostField = host ? `,"host":${escapeJsonForHtml(host)}` : '';
  const bootstrapJson = `{"slug":${safeSlugJson}${hostField},"store":${payload.safeHtmlJson},"generatedAt":${Date.now()}}`;
  const payloadScript = `<script id="__LIDINI_INITIAL__" type="application/json">${bootstrapJson}</script>`;

  return html.replace(/<\/head>/i, `    ${themeScript}\n    ${payloadScript}\n  </head>`);
}

async function performStorefrontFetch(
  cleanSlug: string,
  fallbackStale?: StorefrontLookupResult
): Promise<StorefrontLookupResult> {
  try {
    const escapedSlug = cleanSlug.replace(/[%_\\]/g, '\\$&');
    const { data: storeData, error: storeErr } = await supabase
      .from('public_stores')
      .select(STORE_PUBLIC_SELECT)
      .ilike('username', escapedSlug)
      .maybeSingle();

    if (storeErr) {
      if (fallbackStale?.status === 'ok') {
        return fallbackStale;
      }
      const result: StorefrontLookupResult = { status: 'not_found', store: null };
      setLruEntry(storefrontCache, cleanSlug, 5_000, 5_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
      return result;
    }

    if (!storeData || (storeData as any).deletedAt) {
      const result: StorefrontLookupResult = { status: 'not_found', store: null };
      setLruEntry(storefrontCache, cleanSlug, 10_000, 10_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
      return result;
    }

    if (storeData.isDisabled) {
      const result: StorefrontLookupResult = { status: 'disabled', store: null };
      setLruEntry(storefrontCache, cleanSlug, 15_000, 15_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
      return result;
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
        ? supabase
            .from('day_schedules')
            .select('*, ranges:time_ranges(*)')
            .eq('storeId', storeData.id)
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    if (productsRes.error && fallbackStale?.status === 'ok') {
      return fallbackStale;
    }

    const shell = normalizeStoreShellFields(storeData, R2_PUBLIC_URL);
    const shellEtag = createLazyPayload(shell, false).etag;

    const store = normalizeStoreData(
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

    if (store.id) {
      storeSlugById.set(store.id, cleanSlug);
      for (const p of store.products) {
        productStoreIdById.set(p.id, store.id);
        for (const v of p.variants || []) {
          variantStoreIdById.set(v.id, store.id);
        }
      }
      for (const sch of store.schedules || []) {
        if (sch?.id) scheduleStoreIdById.set(String(sch.id), store.id);
      }
    }

    const payload = createLazyPayload(store, true);
    const result: StorefrontLookupResult = { status: 'ok', store, payload, shellEtag };
    setLruEntry(
      storefrontCache,
      cleanSlug,
      STOREFRONT_FRESH_TTL_MS,
      STOREFRONT_STALE_TTL_MS,
      STOREFRONT_MAX_CACHE_ENTRIES,
      result
    );
    return result;
  } catch (err) {
    console.warn('Storefront server lookup failed:', err);
    if (fallbackStale?.status === 'ok') {
      return fallbackStale;
    }
    return { status: 'not_found', store: null };
  }
}

function getOrStartStorefrontLookup(
  cleanSlug: string,
  fallbackStale?: StorefrontLookupResult
): Promise<StorefrontLookupResult> {
  const existing = inFlightStorefrontLookups.get(cleanSlug);
  if (existing) return existing;

  const promise = performStorefrontFetch(cleanSlug, fallbackStale).finally(() => {
    inFlightStorefrontLookups.delete(cleanSlug);
  });
  inFlightStorefrontLookups.set(cleanSlug, promise);
  return promise;
}

async function fetchStorefrontCached(slug: string, forceFresh = false): Promise<StorefrontLookupResult> {
  const cleanSlug = slug.trim().toLowerCase();
  if (
    !cleanSlug ||
    cleanSlug.length > 80 ||
    RESERVED_SLUGS.has(cleanSlug) ||
    cleanSlug.includes('.') ||
    /[%*,/\\\s]/.test(cleanSlug)
  ) {
    return { status: 'not_found', store: null };
  }

  const now = Date.now();
  const cached = getLruEntry(storefrontCache, cleanSlug);
  if (!forceFresh && cached && cached.freshUntil > now) {
    return cached.value;
  }

  return getOrStartStorefrontLookup(cleanSlug, forceFresh ? undefined : cached?.value);
}

async function performHostStorefrontFetch(
  cleanHost: string,
  fallbackStale?: StorefrontLookupResult
): Promise<StorefrontLookupResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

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
      const result: StorefrontLookupResult = { status: 'not_found', store: null };
      setLruEntry(hostStorefrontCache, cleanHost, 5_000, 5_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
      return result;
    }

    if (res.status === 423) {
      const result: StorefrontLookupResult = { status: 'disabled', store: null };
      setLruEntry(hostStorefrontCache, cleanHost, 15_000, 15_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
      return result;
    }

    if (res.ok) {
      const json = await res.json();
      if (!json || json.success === false || !json.store || json.store.deletedAt) {
        const result: StorefrontLookupResult = { status: 'not_found', store: null };
        setLruEntry(hostStorefrontCache, cleanHost, 5_000, 5_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
        return result;
      }

      if (json.store.isDisabled) {
        const result: StorefrontLookupResult = { status: 'disabled', store: null };
        setLruEntry(hostStorefrontCache, cleanHost, 15_000, 15_000, STOREFRONT_MAX_CACHE_ENTRIES, result);
        return result;
      }

      const publicStorePayload = sanitizePublicStorePayload(json.store);

      const store = normalizeStoreData(
        {
          ...publicStorePayload,
          username: publicStorePayload.username || json.storeSlug || '',
        },
        R2_PUBLIC_URL
      );

      if (store.id) {
        if (store.username) {
          storeSlugById.set(store.id, store.username.trim().toLowerCase());
        }
        let hosts = storeHostsById.get(store.id);
        if (!hosts) {
          hosts = new Set<string>();
          storeHostsById.set(store.id, hosts);
        }
        hosts.add(cleanHost);
        for (const p of store.products) {
          productStoreIdById.set(p.id, store.id);
          for (const v of p.variants || []) {
            variantStoreIdById.set(v.id, store.id);
          }
        }
        for (const sch of store.schedules || []) {
          if (sch?.id) scheduleStoreIdById.set(String(sch.id), store.id);
        }
      }

      const shellEtag = createLazyPayload(normalizeStoreShellFields(store, R2_PUBLIC_URL), false).etag;
      const payload = createLazyPayload(store, true);
      const result: StorefrontLookupResult = { status: 'ok', store, payload, shellEtag };
      setLruEntry(
        hostStorefrontCache,
        cleanHost,
        STOREFRONT_FRESH_TTL_MS,
        STOREFRONT_STALE_TTL_MS,
        STOREFRONT_MAX_CACHE_ENTRIES,
        result
      );
      return result;
    }
  } catch (err) {
    console.warn('Host storefront lookup failed:', cleanHost, err);
  } finally {
    clearTimeout(timeoutId);
  }

  if (fallbackStale?.status === 'ok') {
    return fallbackStale;
  }

  const subdomainSlug = extractLidiniSubdomainSlug(cleanHost);
  if (subdomainSlug) {
    return fetchStorefrontCached(subdomainSlug);
  }

  return { status: 'not_found', store: null };
}

async function fetchStorefrontByHostCached(
  rawHost: string,
  forceFresh = false
): Promise<StorefrontLookupResult> {
  const cleanHost = normalizeHostname(rawHost);
  if (!cleanHost || cleanHost.length > 253) {
    return { status: 'not_found', store: null };
  }

  const now = Date.now();
  const cached = getLruEntry(hostStorefrontCache, cleanHost);
  if (!forceFresh && cached && cached.freshUntil > now) {
    return cached.value;
  }

  const existing = inFlightHostLookups.get(cleanHost);
  if (existing) return existing;

  const promise = performHostStorefrontFetch(
    cleanHost,
    forceFresh ? undefined : cached?.value
  ).finally(() => {
    inFlightHostLookups.delete(cleanHost);
  });
  inFlightHostLookups.set(cleanHost, promise);
  return promise;
}

async function performExtrasFetch(
  storeId: string,
  fallbackStale?: LazyCompressedPayload
): Promise<LazyCompressedPayload | null> {
  try {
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

    if (
      (paymentConfigRes.error || manualPaymentMethodsRes.error || shippingZonesRes.error || promotionsRes.error) &&
      fallbackStale
    ) {
      return fallbackStale;
    }

    const extras: StoreCheckoutExtrasPayload = {
      paymentConfig: normalizePaymentConfig(paymentConfigRes.data || null, R2_PUBLIC_URL),
      manualPaymentMethods: normalizeManualPaymentMethods(manualPaymentMethodsRes.data || [], R2_PUBLIC_URL),
      shippingZones: normalizeShippingZones(shippingZonesRes.data || []),
      promotions: normalizePromotions(promotionsRes.data || []),
    };

    for (const z of extras.shippingZones) {
      zoneStoreIdById.set(z.id, storeId);
      for (const dt of z.deliveryTypes || []) {
        deliveryTypeStoreIdById.set(dt.id, storeId);
        for (const ph of dt.pickupHours || []) {
          pickupDayStoreIdById.set(ph.id, storeId);
        }
      }
    }
    for (const p of extras.promotions) {
      promotionStoreIdById.set(p.id, storeId);
    }

    const payload = createLazyPayload(extras, false);
    setLruEntry(
      extrasCache,
      storeId,
      EXTRAS_FRESH_TTL_MS,
      EXTRAS_STALE_TTL_MS,
      EXTRAS_MAX_CACHE_ENTRIES,
      payload
    );
    return payload;
  } catch (err) {
    console.warn('Storefront extras lookup failed:', err);
    return fallbackStale ?? null;
  }
}

function getOrStartExtrasLookup(
  storeId: string,
  fallbackStale?: LazyCompressedPayload
): Promise<LazyCompressedPayload | null> {
  const existing = inFlightExtrasLookups.get(storeId);
  if (existing) return existing;

  const promise = performExtrasFetch(storeId, fallbackStale).finally(() => {
    inFlightExtrasLookups.delete(storeId);
  });
  inFlightExtrasLookups.set(storeId, promise);
  return promise;
}

async function fetchExtrasCached(storeId: string, forceFresh = false): Promise<LazyCompressedPayload | null> {
  const cleanId = storeId.trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,80}$/.test(cleanId)) {
    return null;
  }

  const now = Date.now();
  const cached = getLruEntry(extrasCache, cleanId);
  if (!forceFresh && cached && cached.freshUntil > now) {
    return cached.value;
  }

  return getOrStartExtrasLookup(cleanId, forceFresh ? undefined : cached?.value);
}

async function performShellFetch(
  storeId: string,
  fallbackStale?: ShellLookupResult
): Promise<ShellLookupResult> {
  try {
    const { data, error } = await supabase
      .from('public_stores')
      .select(STORE_PUBLIC_SELECT)
      .eq('id', storeId)
      .maybeSingle();

    if (error) {
      return fallbackStale ?? { status: 'not_found', storeId };
    }
    if (!data || (data as any).deletedAt) {
      const slug = storeSlugById.get(storeId);
      if (slug) storefrontCache.delete(slug);
      const res: ShellLookupResult = { status: 'not_found', storeId };
      setLruEntry(shellCache, storeId, SHELL_FRESH_TTL_MS, SHELL_STALE_TTL_MS, SHELL_MAX_CACHE_ENTRIES, res);
      return res;
    }
    if (data.isDisabled) {
      const slug = storeSlugById.get(storeId);
      if (slug) storefrontCache.delete(slug);
      const res: ShellLookupResult = { status: 'disabled', storeId };
      setLruEntry(shellCache, storeId, SHELL_FRESH_TTL_MS, SHELL_STALE_TTL_MS, SHELL_MAX_CACHE_ENTRIES, res);
      return res;
    }

    const shell = normalizeStoreShellFields(data, R2_PUBLIC_URL);
    const slug = String(shell.username || '').trim().toLowerCase();
    if (slug) {
      storeSlugById.set(storeId, slug);
    }

    const payload = createLazyPayload(shell, false);
    if (slug) {
      const cachedStorefront = storefrontCache.get(slug);
      if (
        cachedStorefront &&
        cachedStorefront.value.status === 'ok' &&
        cachedStorefront.value.shellEtag !== payload.etag
      ) {
        // Store design/theme/settings changed on DB: evict full storefront cache immediately
        storefrontCache.delete(slug);
      }
    }

    const res: ShellLookupResult = { status: 'ok', slug, storeId, payload };
    setLruEntry(shellCache, storeId, SHELL_FRESH_TTL_MS, SHELL_STALE_TTL_MS, SHELL_MAX_CACHE_ENTRIES, res);
    return res;
  } catch (err) {
    console.warn('Storefront shell lookup failed:', err);
    return fallbackStale ?? { status: 'not_found', storeId };
  }
}

async function fetchShellCached(storeId: string, forceFresh = false): Promise<ShellLookupResult> {
  const cleanId = storeId.trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,80}$/.test(cleanId)) {
    return { status: 'not_found', storeId: cleanId };
  }

  const now = Date.now();
  const cached = getLruEntry(shellCache, cleanId);
  if (!forceFresh && cached && cached.freshUntil > now) {
    return cached.value;
  }

  const existing = inFlightShellLookups.get(cleanId);
  if (existing) return existing;

  const promise = performShellFetch(cleanId, forceFresh ? undefined : cached?.value).finally(() => {
    inFlightShellLookups.delete(cleanId);
  });
  inFlightShellLookups.set(cleanId, promise);
  return promise;
}

async function performMarketplaceCatalogFetch(
  fallbackStale?: LazyCompressedPayload
): Promise<LazyCompressedPayload> {
  try {
    const { data: storeRows, error: storeErr } = await supabase
      .from('public_stores')
      .select(STORE_PUBLIC_SELECT)
      .eq('isDisabled', false)
      .order('createdAt', { ascending: false })
      .limit(24);

    if (storeErr || !Array.isArray(storeRows)) {
      return fallbackStale ?? createLazyPayload({ stores: [] }, false);
    }

    const activeStores = storeRows.filter(
      (s: any) =>
        s &&
        !s.deletedAt &&
        s.username &&
        s.webBuilderPublished?.marketplaceEnabled !== false
    );

    if (activeStores.length === 0) {
      const emptyPayload = createLazyPayload({ stores: [] }, false);
      setLruEntry(
        marketplaceCatalogCache,
        'all',
        MARKETPLACE_CACHE_FRESH_TTL_MS,
        MARKETPLACE_CACHE_STALE_TTL_MS,
        2,
        emptyPayload
      );
      return emptyPayload;
    }

    const storeIds = activeStores.map((s: any) => s.id);

    const [productsRes, categoriesRes] = await Promise.all([
      supabase
        .from('products')
        .select(PRODUCT_WITH_VARIANTS_SELECT)
        .in('storeId', storeIds)
        .eq('isArchived', false)
        .order('sortOrder', { ascending: true }),
      supabase
        .from('categories')
        .select(CATEGORY_SELECT)
        .in('storeId', storeIds)
        .order('sortOrder', { ascending: true }),
    ]);

    const productsByStore = new Map<string, any[]>();
    for (const prod of productsRes.data || []) {
      const sid = String((prod as any).storeId || '');
      if (!sid) continue;
      const list = productsByStore.get(sid) || [];
      list.push(prod);
      productsByStore.set(sid, list);
    }

    const categoriesByStore = new Map<string, any[]>();
    for (const cat of categoriesRes.data || []) {
      const sid = String((cat as any).storeId || '');
      if (!sid) continue;
      const list = categoriesByStore.get(sid) || [];
      list.push(cat);
      categoriesByStore.set(sid, list);
    }

    const normalizedStores = activeStores
      .map((rawStore: any) => {
        const normalized = normalizeStoreData(
          {
            ...rawStore,
            products: productsByStore.get(rawStore.id) || [],
            categories: categoriesByStore.get(rawStore.id) || [],
            schedules: [],
            paymentConfig: null,
            manualPaymentMethods: [],
            shippingZones: [],
            promotions: [],
          },
          R2_PUBLIC_URL
        );
        return sanitizePublicStorePayload(normalized);
      })
      .filter((st: any) => Array.isArray(st?.products) && st.products.length > 0);

    const payload = createLazyPayload({ stores: normalizedStores }, false);
    setLruEntry(
      marketplaceCatalogCache,
      'all',
      MARKETPLACE_CACHE_FRESH_TTL_MS,
      MARKETPLACE_CACHE_STALE_TTL_MS,
      2,
      payload
    );
    return payload;
  } catch (err) {
    console.warn('Marketplace catalog lookup failed:', err);
    return fallbackStale ?? createLazyPayload({ stores: [] }, false);
  }
}

async function fetchMarketplaceCatalogCached(
  forceFresh = false
): Promise<LazyCompressedPayload> {
  const now = Date.now();
  const cached = getLruEntry(marketplaceCatalogCache, 'all');
  if (!forceFresh && cached && cached.freshUntil > now) {
    return cached.value;
  }
  if (inFlightMarketplaceCatalog) return inFlightMarketplaceCatalog;

  inFlightMarketplaceCatalog = performMarketplaceCatalogFetch(
    forceFresh ? undefined : cached?.value
  ).finally(() => {
    inFlightMarketplaceCatalog = null;
  });
  return inFlightMarketplaceCatalog;
}

async function sendCompressedJson(
  req: express.Request,
  res: express.Response,
  payload: LazyCompressedPayload
) {
  res.set({
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Vary': 'Accept-Encoding',
    'ETag': payload.etag,
  });

  const ifNoneMatch = req.headers['if-none-match'];
  if (
    ifNoneMatch &&
    ifNoneMatch.split(',').some((tag) => tag.trim().replace(/^W\//i, '') === payload.etag)
  ) {
    return res.status(304).end();
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
  res.set('Content-Type', 'application/json; charset=utf-8');

  if (acceptEncoding.includes('br')) {
    const br = await getCompressedBuffer(payload, 'br');
    res.set('Content-Encoding', 'br');
    return res.status(200).send(br);
  }
  if (acceptEncoding.includes('gzip')) {
    const gz = await getCompressedBuffer(payload, 'gzip');
    res.set('Content-Encoding', 'gzip');
    return res.status(200).send(gz);
  }
  return res.status(200).send(payload.jsonString);
}

interface ParsedServerRoute {
  slug: string;
  host: string | null;
  isHostMode: boolean;
  singleSegment: string | null;
  subParam: string | null;
  categoryQuery: string | null;
  productQuery: string | null;
  pathname: string;
  search: string;
}

function parseServerRoute(req: express.Request): ParsedServerRoute {
  const url = new URL(req.originalUrl, 'http://localhost');
  const pathname = url.pathname || '/';
  const cleanPath = pathname.replace(/^\/+/g, '').replace(/\/+$/g, '');
  const querySlug = url.searchParams.get('slug');
  const queryHost = normalizeHostname(url.searchParams.get('host'));
  const headerHost = normalizeHostname(
    (req.headers['x-forwarded-host'] as string | undefined) || req.get('host')
  );
  const activeHost = queryHost || (isStoreHostDomain(headerHost) ? headerHost : '');
  const isHostMode = Boolean(activeHost) && !querySlug;

  if (isHostMode) {
    let subParam: string | null = null;
    let singleSegment: string | null = null;
    if (cleanPath) {
      const segments = cleanPath.split('/');
      if (segments[0] && !RESERVED_SLUGS.has(segments[0].toLowerCase()) && !segments[0].includes('.')) {
        if (segments.length >= 2) {
          try {
            subParam = decodeURIComponent(segments[1]);
          } catch {
            subParam = segments[1];
          }
        } else {
          try {
            singleSegment = decodeURIComponent(segments[0]);
          } catch {
            singleSegment = segments[0];
          }
          subParam = singleSegment;
        }
      }
    }

    return {
      slug: extractLidiniSubdomainSlug(activeHost) || '',
      host: activeHost,
      isHostMode: true,
      singleSegment,
      subParam,
      categoryQuery: url.searchParams.get('category'),
      productQuery: url.searchParams.get('product') || url.searchParams.get('id'),
      pathname,
      search: url.search || '',
    };
  }

  let slug = '';
  let subParam: string | null = null;

  if (cleanPath) {
    const segments = cleanPath.split('/');
    if (segments[0] && !RESERVED_SLUGS.has(segments[0].toLowerCase()) && !segments[0].includes('.')) {
      slug = decodeURIComponent(segments[0]);
      if (segments[1]) {
        try {
          subParam = decodeURIComponent(segments[1]);
        } catch {
          subParam = segments[1];
        }
      }
    }
  } else if (querySlug) {
    slug = querySlug;
  }

  return {
    slug,
    host: null,
    isHostMode: false,
    singleSegment: null,
    subParam,
    categoryQuery: url.searchParams.get('category'),
    productQuery: url.searchParams.get('product') || url.searchParams.get('id'),
    pathname,
    search: url.search || '',
  };
}

function resolveProductAndCategory(store: Store, route: ParsedServerRoute): {
  selectedProduct: Product | null;
  selectedCategory: string;
} {
  let matchedProduct: Product | null = null;
  const targetProdKey = route.productQuery || route.subParam;

  if (targetProdKey && store.products.length > 0) {
    matchedProduct = store.products.find((p) => p.id === targetProdKey) || null;

    if (!matchedProduct) {
      matchedProduct =
        store.products.find(
          (p) => targetProdKey.endsWith(`-${p.id}`) || targetProdKey.endsWith(p.id)
        ) || null;
    }

    if (!matchedProduct) {
      const targetSlug = slugify(targetProdKey);
      matchedProduct =
        store.products.find((p) => slugify(p.name) === targetSlug) || null;
    }
  }

  let selectedCategory = 'all';
  const targetCatKey = route.categoryQuery || (!matchedProduct && route.subParam ? route.subParam : null);
  if (targetCatKey && store.categories.length > 0) {
    const targetSlug = slugify(targetCatKey);
    const matchedCategory = store.categories.find(
      (c) =>
        c.id === targetCatKey ||
        slugify(c.name) === targetSlug ||
        c.name.toLowerCase() === targetCatKey.toLowerCase()
    );
    if (matchedCategory) {
      selectedCategory = matchedCategory.id;
    }
  }

  return { selectedProduct: matchedProduct, selectedCategory };
}

function getRequestOrigin(req: express.Request): string {
  const configuredOrigin = (process.env.PUBLIC_SITE_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const host = hostHeader || req.get('host') || `localhost:${PORT}`;
  if (
    configuredOrigin &&
    !host.startsWith('localhost') &&
    !host.startsWith('127.0.0.1') &&
    !isStoreHostDomain(host)
  ) {
    return configuredOrigin;
  }
  const protocol = protoHeader || req.protocol || 'https';
  return `${protocol}://${host}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(
    compression({
      filter: (req, res) => {
        // BFF JSON routes serve lazy-cached Brotli/Gzip buffers directly without double compression overhead
        if (
          req.path.startsWith('/api/storefront/') ||
          req.path.startsWith('/api/storefront-extras/') ||
          req.path.startsWith('/api/storefront-shell/') ||
          req.path === '/api/marketplace/catalog'
        ) {
          return false;
        }
        return compression.filter(req, res);
      },
    })
  );

  let vite: any = null;
  const distDir = path.resolve(__dirname, 'dist');
  let prodHtmlTemplate = '';
  let devHtmlTemplateCache: { mtimeMs: number; content: string } | null = null;
  const devIndexPath = path.resolve(__dirname, 'index.html');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    if (process.env.DISABLE_HMR === 'true') {
      const mtimeCache = new Map<string, number>();
      app.use(async (req, _res, next) => {
        if (req.path.startsWith('/src/')) {
          try {
            const absPath = path.resolve(__dirname, req.path.slice(1));
            const stat = await fs.stat(absPath);
            const prevMtime = mtimeCache.get(absPath);
            if (prevMtime !== stat.mtimeMs) {
              mtimeCache.set(absPath, stat.mtimeMs);
              const mods = vite.moduleGraph.getModulesByFile(absPath);
              if (mods) {
                mods.forEach((mod: any) => vite.moduleGraph.invalidateModule(mod));
              }
            }
          } catch {
            // ignore missing or virtual paths
          }
        }
        next();
      });
    }
    app.use(vite.middlewares);
  } else {
    prodHtmlTemplate = await fs.readFile(path.join(distDir, 'index.html'), 'utf-8');
    app.use(express.static(distDir, { index: false, maxAge: '1y', immutable: true }));
  }

  async function fetchCachedFaviconImage(imageUrl: string): Promise<CachedFaviconAsset | null> {
    const cleanUrl = imageUrl.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return null;

    const now = Date.now();
    const cached = getLruEntry(customFaviconCache, cleanUrl);
    if (cached && cached.freshUntil > now) {
      return cached.value;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const hostLower = parsed.hostname.toLowerCase();
      if (
        hostLower === 'localhost' ||
        hostLower === '127.0.0.1' ||
        hostLower === '::1' ||
        hostLower === '[::1]' ||
        hostLower === '0.0.0.0' ||
        hostLower.endsWith('.local') ||
        hostLower.endsWith('.internal') ||
        /^10\./.test(hostLower) ||
        /^192\.168\./.test(hostLower) ||
        /^169\.254\./.test(hostLower) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostLower)
      ) {
        return null;
      }
      const upstream = await fetch(parsed.toString(), {
        method: 'GET',
        signal: controller.signal,
      });
      if (!upstream.ok) {
        return cached?.value ?? null;
      }
      const rawType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!rawType.startsWith('image/')) {
        return cached?.value ?? null;
      }
      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 2 * 1024 * 1024) {
        return cached?.value ?? null;
      }
      const asset: CachedFaviconAsset = {
        buffer: Buffer.from(arrayBuf),
        contentType: rawType,
      };
      setLruEntry(
        customFaviconCache,
        cleanUrl,
        FAVICON_CACHE_FRESH_TTL_MS,
        FAVICON_CACHE_STALE_TTL_MS,
        FAVICON_MAX_CACHE_ENTRIES,
        asset
      );
      return asset;
    } catch {
      return cached?.value ?? null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function handleFaviconRequest(req: express.Request, res: express.Response) {
    const queryHost = normalizeHostname(
      typeof req.query.host === 'string' ? req.query.host : undefined
    );
    const headerHost = normalizeHostname(
      (req.headers['x-forwarded-host'] as string | undefined) || req.get('host')
    );
    const activeHost = queryHost || headerHost;

    if (activeHost && isCustomStoreDomain(activeHost)) {
      try {
        const lookup = await fetchStorefrontByHostCached(activeHost);
        if (lookup.status === 'ok') {
          const logoUrl = (lookup.store.logoUrl || '').trim();
          if (logoUrl) {
            const asset = await fetchCachedFaviconImage(logoUrl);
            if (asset) {
              return res
                .status(200)
                .set({
                  'Content-Type': asset.contentType,
                  'Cache-Control': 'public, max-age=300',
                })
                .send(asset.buffer);
            }
          }

          const monogramSvg = buildStoreMonogramSvg(
            lookup.store.businessName,
            lookup.store.primaryColor
          );
          return res
            .status(200)
            .set({
              'Content-Type': 'image/svg+xml; charset=utf-8',
              'Cache-Control': 'public, max-age=300',
            })
            .send(monogramSvg);
        }
      } catch (err) {
        console.warn('Custom domain favicon lookup failed:', activeHost, err);
      }
    }

    return res
      .status(200)
      .set({
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      })
      .send(PLATFORM_FAVICON_SVG);
  }

  app.get('/favicon.svg', handleFaviconRequest);
  app.get('/favicon.ico', handleFaviconRequest);
  app.get('/apple-touch-icon.png', handleFaviconRequest);
  app.get('/apple-touch-icon-precomposed.png', handleFaviconRequest);

  app.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain')
      .send('User-agent: *\nAllow: /\nDisallow: /pedido\nDisallow: /orders\nDisallow: /api/\n');
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Phase 1 BFF: single-roundtrip Store core with LRU SWR cache, ETag, and lazy memoized Brotli/Gzip
  app.get('/api/storefront/:slug', async (req, res) => {
    const cleanSlug = (req.params.slug || '').trim().toLowerCase();
    const forceFresh = req.query.fresh === '1';
    const lookup = await fetchStorefrontCached(cleanSlug, forceFresh);

    if (lookup.status === 'not_found') {
      return res.status(404).json({ error: 'Esta tienda no existe' });
    }
    if (lookup.status === 'disabled') {
      return res.status(423).json({ error: 'Esta tienda está deshabilitada temporalmente' });
    }

    return sendCompressedJson(req, res, lookup.payload);
  });

  // Phase 2 BFF: checkout extras (payments, shipping zones, promotions) cached across concurrent visitors
  app.get('/api/storefront-extras/:storeId', async (req, res) => {
    const storeId = (req.params.storeId || '').trim();
    const forceFresh = req.query.fresh === '1';
    const payload = await fetchExtrasCached(storeId, forceFresh);
    if (!payload) {
      return res.status(404).json({ error: 'No se pudieron cargar los extras de la tienda' });
    }
    return sendCompressedJson(req, res, payload);
  });

  // Lightweight versioned shell sync (design, dark mode, primaryColor, layout, webBuilderPublished)
  app.get('/api/storefront-shell/:storeId', async (req, res) => {
    const storeId = (req.params.storeId || '').trim();
    const forceFresh = req.query.fresh === '1';
    const result = await fetchShellCached(storeId, forceFresh);

    if (result.status === 'not_found') {
      return res.status(404).json({ error: 'Esta tienda no existe' });
    }
    if (result.status === 'disabled') {
      return res.status(423).json({ error: 'Esta tienda está deshabilitada temporalmente' });
    }

    return sendCompressedJson(req, res, result.payload);
  });

  // Marketplace public catalog aggregator (strictly sanitized public store & product payloads)
  app.get('/api/marketplace/catalog', async (req, res) => {
    const forceFresh = req.query.fresh === '1';
    const payload = await fetchMarketplaceCatalogCached(forceFresh);
    return sendCompressedJson(req, res, payload);
  });

  // Marketplace visual search powered by Gemini API
  app.post(
    '/api/marketplace/visual-search',
    express.json({ limit: '10mb' }),
    async (req, res) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error:
            'La búsqueda visual no está configurada porque falta GEMINI_API_KEY en el servidor.',
        });
      }

      const imageDataUrl =
        typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      const userQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const rawCandidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];

      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        return res.status(400).json({
          error: 'Formato de imagen inválido. Sube una imagen PNG, JPG o WEBP.',
        });
      }

      const [, mimeType, base64Data] = match;
      const candidates = rawCandidates
        .slice(0, 60)
        .map((c: any) => ({
          id: String(c?.id || ''),
          name: String(c?.name || '').slice(0, 120),
          storeName: String(c?.storeName || '').slice(0, 80),
          categoryId: String(c?.categoryId || '').slice(0, 40),
          description: String(c?.description || '').slice(0, 160),
        }))
        .filter((c: { id: string; name: string }) => c.id && c.name);

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const promptText = [
          'Analiza esta imagen subida por un comprador en Lidini Marketplace.',
          userQuery ? `Texto adicional del usuario: "${userQuery}".` : '',
          '1) Describe brevemente en español el producto o estilo principal visible en la imagen (2 a 5 palabras) en "detectedLabel".',
          '2) Genera de 4 a 10 palabras clave de búsqueda relevantes (español e inglés, tipo de producto, color, material, categoría) en "keywords".',
          candidates.length > 0
            ? `3) Selecciona y ordena de mayor a menor relevancia hasta 12 IDs del catálogo que coincidan visual o semánticamente con la imagen en "matchedProductIds": ${JSON.stringify(
                candidates
              )}`
            : '3) Devuelve un arreglo vacío en "matchedProductIds".',
        ]
          .filter(Boolean)
          .join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: promptText,
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedLabel: {
                  type: Type.STRING,
                  description: 'Descripción corta del producto o categoría detectada en español.',
                },
                keywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Palabras clave para filtrar productos relacionados.',
                },
                matchedProductIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'IDs ordenados por similitud del catálogo provisto.',
                },
              },
              required: ['detectedLabel', 'keywords', 'matchedProductIds'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
        return res.status(200).json({
          detectedLabel:
            typeof parsed.detectedLabel === 'string' && parsed.detectedLabel.trim()
              ? parsed.detectedLabel.trim()
              : 'Búsqueda visual',
          keywords: Array.isArray(parsed.keywords)
            ? parsed.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)
            : [],
          matchedProductIds: Array.isArray(parsed.matchedProductIds)
            ? parsed.matchedProductIds.map((id: unknown) => String(id).trim()).filter(Boolean)
            : [],
        });
      } catch (err: any) {
        const status = Number(err?.status) || 502;
        const message =
          err?.message || 'No se pudo analizar la imagen en este momento. Inténtalo de nuevo.';
        console.error('Marketplace visual search error:', err);
        return res.status(status >= 400 && status < 600 ? status : 502).json({
          error: message,
        });
      }
    }
  );

  // Catch-all HTML route with server-side dynamic SEO/OpenGraph meta + instant bootstrap injection
  app.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }

    const reqPath = req.path || '/';
    if (/\.[a-z0-9]{1,8}$/i.test(reqPath) && reqPath !== '/index.html') {
      return next();
    }

    try {
      let html: string;
      if (isProd) {
        html = prodHtmlTemplate;
      } else {
        const stat = await fs.stat(devIndexPath);
        if (!devHtmlTemplateCache || devHtmlTemplateCache.mtimeMs !== stat.mtimeMs) {
          devHtmlTemplateCache = {
            mtimeMs: stat.mtimeMs,
            content: await fs.readFile(devIndexPath, 'utf-8'),
          };
        }
        html = await vite.transformIndexHtml(req.originalUrl, devHtmlTemplateCache.content);
      }

      const runtimeRootRedirect =
        process.env.VITE_ROOT_REDIRECT_URL ?? process.env.ROOT_REDIRECT_URL;
      if (runtimeRootRedirect !== undefined && html.includes('%VITE_ROOT_REDIRECT_URL%')) {
        const safeRedirectUrl = runtimeRootRedirect.trim().replace(/[\\'\n\r<>]/g, '');
        html = html.replace(/%VITE_ROOT_REDIRECT_URL%/g, safeRedirectUrl);
      }

      let statusCode = 200;
      const route = parseServerRoute(req);
      const origin = getRequestOrigin(req);

      if (route.isHostMode && route.host) {
        const lookup = await fetchStorefrontByHostCached(route.host);
        if (lookup.status === 'not_found') {
          statusCode = 404;
          html = injectNoIndexIntoHtml(html, {
            title: 'Lidini - Esta tienda no existe',
          });
        } else if (lookup.status === 'disabled') {
          html = injectNoIndexIntoHtml(html, {
            title: 'Lidini - Tienda deshabilitada temporalmente',
          });
        } else {
          const store = lookup.store;
          const isCustomDomain = isCustomStoreDomain(route.host);
          const { selectedProduct, selectedCategory } = resolveProductAndCategory(store, route);
          const isExplicitStoreSlugRoot =
            Boolean(route.singleSegment) &&
            route.singleSegment!.toLowerCase() === (store.username || '').toLowerCase();
          const hasUnresolvedSubRoute =
            Boolean(route.subParam || route.productQuery) &&
            !selectedProduct &&
            selectedCategory === 'all' &&
            !isExplicitStoreSlugRoot;

          if (hasUnresolvedSubRoute) {
            statusCode = 404;
            const seo = buildStoreSeoPayload({
              store,
              selectedCategory: 'all',
              selectedProduct: null,
              origin,
              pathname: '/',
              search: '',
              isHostScoped: true,
              isCustomDomain,
            });
            seo.robots = 'noindex, follow';
            html = injectSeoIntoHtml(html, seo);
          } else {
            const seo = buildStoreSeoPayload({
              store,
              selectedCategory,
              selectedProduct,
              origin,
              pathname: route.pathname,
              search: route.search,
              isHostScoped: true,
              isCustomDomain,
            });
            html = injectSeoIntoHtml(html, seo);
          }
          html = injectInitialStoreBootstrap(
            html,
            (store.username || route.slug || '').trim().toLowerCase(),
            store,
            lookup.payload,
            route.host
          );
        }
      } else if (!route.slug) {
        const firstSeg = route.pathname.replace(/^\/+/, '').split('/')[0]?.toLowerCase() || '';
        const isMarketplaceSsrPath =
          route.pathname === '/' || MARKETPLACE_ROOT_SEGMENTS.has(firstSeg);

        if (isMarketplaceSsrPath) {
          html = injectSeoIntoHtml(html, {
            title: 'Lidini Marketplace — Descubre y compra en tiendas independientes',
            description:
              'Explora categorías, ofertas, colecciones y tiendas independientes en Lidini Marketplace.',
            keywords: 'lidini marketplace, tiendas online, compras, ofertas, colecciones',
            robots: 'index, follow',
            canonicalUrl: `${origin}${route.pathname}`,
            faviconUrl: null,
            ogType: 'website',
            ogTitle: 'Lidini Marketplace',
            ogDescription:
              'Descubre marcas locales, ofertas festivas y compra con seguimiento en vivo.',
            ogSiteName: 'Lidini Marketplace',
            ogUrl: `${origin}${route.pathname}`,
            ogLocale: 'es_PE',
            ogImage: null,
            productPriceAmount: null,
            productPriceCurrency: null,
            twitterCard: 'summary',
            twitterTitle: 'Lidini Marketplace',
            twitterDescription:
              'Descubre marcas locales, ofertas festivas y compra con seguimiento en vivo.',
            twitterImage: null,
            twitterSite: null,
            jsonLd: {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'Lidini Marketplace',
              url: origin,
            },
          });
        } else {
          html = injectNoIndexIntoHtml(html, {
            title: 'Lidini - Catálogo',
            description: 'Catálogo digital y tienda online moderna con pedidos directos a WhatsApp.',
          });
        }
      } else {
        const lookup = await fetchStorefrontCached(route.slug);
        if (lookup.status === 'not_found') {
          statusCode = 404;
          html = injectNoIndexIntoHtml(html, {
            title: 'Lidini - Esta tienda no existe',
          });
        } else if (lookup.status === 'disabled') {
          html = injectNoIndexIntoHtml(html, {
            title: 'Lidini - Tienda deshabilitada temporalmente',
          });
        } else {
          const store = lookup.store;
          const { selectedProduct, selectedCategory } = resolveProductAndCategory(store, route);
          const hasUnresolvedSubRoute =
            Boolean(route.subParam || route.productQuery) &&
            !selectedProduct &&
            selectedCategory === 'all';

          if (hasUnresolvedSubRoute) {
            statusCode = 404;
            const seo = buildStoreSeoPayload({
              store,
              selectedCategory: 'all',
              selectedProduct: null,
              origin,
              pathname: `/${store.username}`,
              search: '',
            });
            seo.robots = 'noindex, follow';
            html = injectSeoIntoHtml(html, seo);
          } else {
            const seo = buildStoreSeoPayload({
              store,
              selectedCategory,
              selectedProduct,
              origin,
              pathname: route.pathname,
              search: route.search,
            });
            html = injectSeoIntoHtml(html, seo);
          }
          html = injectInitialStoreBootstrap(
            html,
            route.slug.trim().toLowerCase(),
            store,
            lookup.payload
          );
        }
      }

      res
        .status(statusCode)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
        })
        .send(html);
    } catch (err) {
      if (!isProd && vite) {
        vite.ssrFixStacktrace(err as Error);
      }
      console.error('SSR SEO middleware error:', err);
      next(err);
    }
  });

  // Single server-side Realtime listener to evict affected storefront caches immediately on DB edits
  const serverRealtimeChannel = supabase
    .channel('server_bff_cache_invalidation')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stores' }, (payload: any) => {
      const storeId = String(payload?.new?.id || payload?.old?.id || '');
      invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, (payload: any) => {
      const productId = String(payload?.new?.productId || payload?.old?.productId || '');
      const storeId = productStoreIdById.get(productId);
      if (storeId) invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variant_options' }, (payload: any) => {
      const variantId = String(payload?.new?.variantId || payload?.old?.variantId || '');
      const storeId = variantStoreIdById.get(variantId);
      if (storeId) invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_wholesale_tiers' }, (payload: any) => {
      const productId = String(payload?.new?.productId || payload?.old?.productId || '');
      const storeId = productStoreIdById.get(productId);
      if (storeId) invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'day_schedules' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'time_ranges' }, (payload: any) => {
      const scheduleId = String(payload?.new?.scheduleId || payload?.old?.scheduleId || '');
      const storeId = scheduleStoreIdById.get(scheduleId);
      if (storeId) invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_payment_configs' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_manual_payment_methods' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shipping_zones' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shipping_delivery_types' }, (payload: any) => {
      const zoneId = String(payload?.new?.zoneId || payload?.old?.zoneId || '');
      const storeId = zoneStoreIdById.get(zoneId);
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shipping_schedule_promises' }, (payload: any) => {
      const deliveryTypeId = String(payload?.new?.deliveryTypeId || payload?.old?.deliveryTypeId || '');
      const storeId = deliveryTypeStoreIdById.get(deliveryTypeId);
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shipping_pickup_day_schedules' }, (payload: any) => {
      const deliveryTypeId = String(payload?.new?.deliveryTypeId || payload?.old?.deliveryTypeId || '');
      const storeId = deliveryTypeStoreIdById.get(deliveryTypeId);
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shipping_pickup_time_slots' }, (payload: any) => {
      const pickupDayId = String(payload?.new?.pickupDayId || payload?.old?.pickupDayId || '');
      const storeId = pickupDayStoreIdById.get(pickupDayId);
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_domains' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      invalidateStoreCachesById(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'promotions' }, (payload: any) => {
      const storeId = String(payload?.new?.storeId || payload?.old?.storeId || '');
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'promotion_products' }, (payload: any) => {
      const promoId = String(payload?.new?.promotionId || payload?.old?.promotionId || '');
      const storeId = promotionStoreIdById.get(promoId);
      if (storeId) extrasCache.delete(storeId);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'promotion_categories' }, (payload: any) => {
      const promoId = String(payload?.new?.promotionId || payload?.old?.promotionId || '');
      const storeId = promotionStoreIdById.get(promoId);
      if (storeId) extrasCache.delete(storeId);
    })
    .subscribe();

  void serverRealtimeChannel;

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
