import { clearSupabaseCookieMirror, supabase } from '../utils/supabase';
import { authRedirectUrl } from './authRedirect';
import { CLIENT_TAB_ID } from '../utils/clientTabId';
import { clearBootSnapshot, readBootSnapshot } from '../lib/bootSnapshot';
import { clearAllSessionSwrStores } from '../lib/swrStorage';
import { validarNombre } from '@/lib/reserved';
import { resolveVariantOptionImages } from '../../lib/variantImages';
import { buildSkuCombinationKey } from '../../lib/variantCombinations';
import { normalizeWholesaleDiscountType, normalizeWholesaleTierList } from '../../lib/wholesalePricing';
import { 
  Product, 
  ProductWholesaleTier,
  StoreSettings, 
  DaySchedule, 
  DayOfWeek, 
  DayScheduleMode, 
  BalanceTransaction, 
  Order, 
  OrderStatus,
  OrderWorkflowStage,
  OrderPaymentCondition,
  OrderHistoryEntry,
  OnlinePaymentStatus,
  OrderOnlinePaymentSummary,
  StoreVisit,
  StoreCustomer,
  StoreCategoryItem,
  StoreBrandItem,
  CajaOrderFieldsConfig,
  TeamModulesConfig,
  AccessibleBusinessSummary,
  UserOnboardingProfileDTO
} from '../types';
import { 
  getStoreDataBySlug, 
  initialSettings, 
  initialMinOrder, 
  initialSchedule,
  normalizeBusinessHoursSchedule,
  DEFAULT_BUSINESS_CATEGORIES,
  createDefaultPaymentPageConfig,
  derivePickupDaysMode,
  normalizeDeliveryTypeForClient,
  sanitizeProductBadges,
} from '../mockData';

// Limpieza absoluta de todo rastro histórico de localStorage
export function purgeLegacyLocalStorageCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (
        k.startsWith('lidini_store_') ||
        k.startsWith('lidini_products_') ||
        k.startsWith('lidini_categories_') ||
        k.startsWith('lidini_transactions_') ||
        k.startsWith('lidini_orders_') ||
        k.startsWith('lidini_sub_') ||
        k.startsWith('lidini_subscription_') ||
        k.startsWith('lidini_order_fields_') ||
        k.startsWith('lidini_payment_methods_') ||
        k.startsWith('lidini_coupons_') ||
        k.startsWith('lidini_min_order_') ||
        k.startsWith('lidini_schedule_') ||
        k.startsWith('lidini_all_stores') ||
        k.startsWith('lidini_deleted_product_ids') ||
        k.startsWith('lidini_feedbacks_') ||
        k.startsWith('lidini_caja_customers_') ||
        k.startsWith('lidini_caja_fields_') ||
        k.startsWith('lidini_session')
      )) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

export function getDeletedProductIds(): Set<string> {
  return new Set();
}

function cleanLegacyMockProducts(prods: Product[]): Product[] {
  return (prods || []).filter(
    (p) => p && typeof p === 'object' && p.id && p.name
  );
}

function cleanLegacyMockOrders(ords: Order[]): Order[] {
  return (ords || []).filter((o) => o && typeof o === 'object' && o.id);
}

function cleanLegacyMockTransactions(txs: BalanceTransaction[]): BalanceTransaction[] {
  return (txs || []).filter((t) => t && typeof t === 'object' && t.id);
}

// ----------------------------------------------------------------------------
// SEGURIDAD & SESIÓN SSR (@supabase/ssr con Cookies)
// ----------------------------------------------------------------------------

export interface LidiniSession {
  userId: string;
  email: string;
  fullName?: string;
  slug: string;
  isAdmin: boolean;
  role: string;
  hasPhone?: boolean;
  phone?: string;
  phoneCountryCode?: string;
  hasCompletedOnboarding?: boolean;
  stores?: AccessibleBusinessSummary[];
  storeCreationQuota?: import('../types').StoreCreationQuota;
  currentUserAccessRole?: 'Propietario' | 'Admin' | 'Usuario';
  isDegradedFallback?: boolean;
  loadError?: string;
  timestamp: number;
}

const SELECTED_STORE_STORAGE_KEY = 'lidini_selected_store_slug';

export function getPreferredStoreSlug(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.sessionStorage?.getItem(SELECTED_STORE_STORAGE_KEY) || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export function setPreferredStoreSlug(slug?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = (slug || '').trim().toLowerCase();
    if (clean) {
      window.sessionStorage?.setItem(SELECTED_STORE_STORAGE_KEY, clean);
    } else {
      window.sessionStorage?.removeItem(SELECTED_STORE_STORAGE_KEY);
    }
  } catch {}
}

const EXPLICIT_ONBOARDING_INTENT_KEY = 'lidini_explicit_onboarding_intent';

export function markExplicitOnboardingIntent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(EXPLICIT_ONBOARDING_INTENT_KEY, '1');
  } catch {}
}

export function clearExplicitOnboardingIntent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(EXPLICIT_ONBOARDING_INTENT_KEY);
  } catch {}
}

export function hasExplicitOnboardingIntent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage?.getItem(EXPLICIT_ONBOARDING_INTENT_KEY) === '1';
  } catch {
    return false;
  }
}

let inMemorySession: LidiniSession | null = null;

export function getActiveSession(): LidiniSession | null {
  return inMemorySession;
}

export function setActiveSession(session: Partial<LidiniSession>): LidiniSession | null {
  const current = inMemorySession || {
    userId: '',
    email: '',
    slug: '',
    isAdmin: false,
    role: 'user',
    timestamp: Date.now(),
  };
  inMemorySession = {
    ...current,
    ...session,
    timestamp: Date.now(),
  };
  return inMemorySession;
}

// Evita que una promesa colgada bloquee la UI para siempre
function withTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T | null): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(fallback); }
    );
  });
}

function parseSupabaseTokenRaw(raw: string): { access_token?: string; expires_at?: number } | null {
  try {
    let text = raw.trim();
    if (text.startsWith('base64-')) {
      const b64 = text.slice(7).replace(/-/g, '+').replace(/_/g, '/');
      text = atob(b64);
    }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readAccessTokenFromCookies(): { token: string; isFresh: boolean } | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  try {
    const cookieMap = new Map<string, string>();
    for (const part of document.cookie.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const name = part.slice(0, eq).trim();
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      if (name.startsWith('sb-') && name.includes('-auth-token')) {
        cookieMap.set(name, val);
      }
    }
    if (cookieMap.size === 0) return null;

    // Agrupar cookies simples (sb-xxx-auth-token) o en chunks (sb-xxx-auth-token.0, .1, ...)
    const baseNames = new Set<string>();
    for (const k of cookieMap.keys()) {
      baseNames.add(k.replace(/\.\d+$/, ''));
    }

    for (const base of baseNames) {
      let combined = cookieMap.get(base) || '';
      if (!combined) {
        const chunks: string[] = [];
        for (let i = 0; cookieMap.has(`${base}.${i}`); i++) {
          chunks.push(cookieMap.get(`${base}.${i}`) || '');
        }
        combined = chunks.join('');
      }
      if (!combined) continue;
      const parsed = parseSupabaseTokenRaw(combined);
      if (parsed?.access_token) {
        const expiresAtMs = parsed.expires_at ? Number(parsed.expires_at) * 1000 : 0;
        return {
          token: parsed.access_token,
          isFresh: expiresAtMs > Date.now() + 60_000,
        };
      }
    }
  } catch {}
  return null;
}

const SESSION_TOKEN_STORAGE_KEY = 'lidini_session_token';

let inMemoryAccessToken: { token: string; refreshToken?: string; expiresAtMs: number } | null = null;
let inFlightRefreshPromise: Promise<string> | null = null;

function readStoredSessionToken(): { token: string; refreshToken?: string; expiresAtMs: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage?.getItem(SESSION_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.access_token && typeof parsed.access_token === 'string') {
      return {
        token: parsed.access_token,
        refreshToken: typeof parsed.refresh_token === 'string' ? parsed.refresh_token : undefined,
        expiresAtMs: parsed.expires_at ? Number(parsed.expires_at) * 1000 : 0,
      };
    }
  } catch {}
  return null;
}

export function clearClientAccessToken(): void {
  inMemoryAccessToken = null;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage?.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {}
  }
}

export function primeClientAccessToken(
  token?: string | null,
  expiresAtSec?: number | null,
  refreshToken?: string | null
): void {
  const clean = (token || '').trim();
  if (!clean) return;
  let resolvedExpSec = expiresAtSec ? Number(expiresAtSec) : 0;
  if (!resolvedExpSec) {
    try {
      const parts = clean.split('.');
      if (parts.length === 3) {
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(b64));
        if (payload?.exp) resolvedExpSec = Number(payload.exp);
      }
    } catch {}
  }
  const expiresAtMs = resolvedExpSec ? resolvedExpSec * 1000 : Date.now() + 50 * 60_000;
  const effectiveRefresh = (refreshToken || inMemoryAccessToken?.refreshToken || '').trim() || undefined;
  inMemoryAccessToken = {
    token: clean,
    refreshToken: effectiveRefresh,
    expiresAtMs,
  };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage?.setItem(
        SESSION_TOKEN_STORAGE_KEY,
        JSON.stringify({
          access_token: clean,
          refresh_token: effectiveRefresh,
          expires_at: Math.floor(expiresAtMs / 1000),
        })
      );
    } catch {}
  }
}

export async function refreshClientSessionToken(): Promise<string> {
  if (inFlightRefreshPromise) return inFlightRefreshPromise;
  inFlightRefreshPromise = (async () => {
    try {
      const stored = inMemoryAccessToken || readStoredSessionToken();
      const refreshToken = stored?.refreshToken;
      const res = await withTimeout(
        refreshToken
          ? supabase.auth.refreshSession({ refresh_token: refreshToken })
          : supabase.auth.refreshSession(),
        4000,
        null
      );
      const s = res?.data?.session;
      if (s?.access_token) {
        primeClientAccessToken(s.access_token, s.expires_at, s.refresh_token);
        return `Bearer ${s.access_token}`;
      }
    } catch {}
    return '';
  })().finally(() => {
    inFlightRefreshPromise = null;
  });
  return inFlightRefreshPromise;
}

export async function fetchWithAuthRetry(
  url: string,
  init: RequestInit = {}
): Promise<Response> {
  const authHeader = await getClientAuthHeader();
  const baseHeaders = new Headers(init.headers || {});
  if (authHeader && !baseHeaders.has('Authorization')) {
    baseHeaders.set('Authorization', authHeader);
  }
  const method = String(init.method || 'GET').toUpperCase();
  if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    method !== 'OPTIONS' &&
    !baseHeaders.has('X-Lidini-Client-Id')
  ) {
    baseHeaders.set('X-Lidini-Client-Id', CLIENT_TAB_ID);
  }
  let res = await fetch(url, {
    ...init,
    credentials: init.credentials ?? 'include',
    headers: baseHeaders,
  });
  if (res.status === 401) {
    const refreshed = await refreshClientSessionToken();
    if (refreshed && refreshed !== authHeader) {
      const retryHeaders = new Headers(baseHeaders);
      retryHeaders.set('Authorization', refreshed);
      res = await fetch(url, {
        ...init,
        credentials: init.credentials ?? 'include',
        headers: retryHeaders,
      });
    }
  }
  return res;
}

export async function getClientAuthHeader(): Promise<string> {
  try {
    if (inMemoryAccessToken?.token && inMemoryAccessToken.expiresAtMs > Date.now() + 30_000) {
      return `Bearer ${inMemoryAccessToken.token}`;
    }

    let fallbackToken = inMemoryAccessToken?.token || '';
    const storedToken = readStoredSessionToken();
    if (storedToken?.token) {
      if (storedToken.expiresAtMs > Date.now() + 30_000) {
        inMemoryAccessToken = storedToken;
        return `Bearer ${storedToken.token}`;
      }
      if (!inMemoryAccessToken && storedToken.refreshToken) {
        inMemoryAccessToken = storedToken;
      }
      fallbackToken = fallbackToken || storedToken.token;
    }

    const cookieToken = readAccessTokenFromCookies();
    if (cookieToken?.isFresh) {
      primeClientAccessToken(cookieToken.token);
      return `Bearer ${cookieToken.token}`;
    }
    if (cookieToken?.token) {
      fallbackToken = fallbackToken || cookieToken.token;
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i) || '';
        if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const raw = window.localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.access_token) {
              const expiresAtMs = parsed.expires_at ? Number(parsed.expires_at) * 1000 : 0;
              if (expiresAtMs > Date.now() + 30_000) {
                primeClientAccessToken(parsed.access_token, parsed.expires_at, parsed.refresh_token);
                return `Bearer ${parsed.access_token}`;
              }
              fallbackToken = fallbackToken || parsed.access_token;
            }
          }
        }
      }
    }

    const sessionResult = await withTimeout(supabase.auth.getSession(), 2000, null);
    if (sessionResult?.data?.session?.access_token) {
      const s = sessionResult.data.session;
      primeClientAccessToken(s.access_token, s.expires_at, s.refresh_token);
      return `Bearer ${s.access_token}`;
    }

    const refreshed = await refreshClientSessionToken();
    if (refreshed) {
      return refreshed;
    }

    if (fallbackToken) {
      return `Bearer ${fallbackToken}`;
    }
  } catch {}
  return '';
}

function isAuthStorageKey(k: string): boolean {
  return k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase') || k.startsWith('lidini_session');
}

// Borra cookies y storage de autenticación del navegador (incluye cookies en chunks sb-xxx-auth-token.0/.1)
function wipeBrowserAuthStorage(): void {
  clearSupabaseCookieMirror();
  if (typeof window === 'undefined') return;

  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && isAuthStorageKey(k)) keys.push(k);
      }
      keys.forEach((k) => store.removeItem(k));
    }
  } catch {}

  try {
    const host = window.location.hostname;
    const domains = ['', `; domain=${host}`, `; domain=.${host}`];
    const attrs = ['', '; Secure; SameSite=None', '; SameSite=Lax'];
    document.cookie.split(';').forEach((raw) => {
      const name = raw.split('=')[0].trim();
      if (!name || !isAuthStorageKey(name)) return;
      for (const d of domains) {
        for (const a of attrs) {
          document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}${a}`;
        }
      }
    });
  } catch {}
}

let clearingPromise: Promise<void> | null = null;

// Cache de un solo uso (TTL corto) para reutilizar la tienda completa devuelta por /api/auth/login o /api/auth/me
const prefetchedStoreCache = new Map<string, { rawStore: any; expiresAt: number }>();
const resolvedStoreCache = new Map<string, { record: { id: string; userId?: string; username: string; balance?: number }; expiresAt: number }>();
const resolveStoreInFlight = new Map<string, Promise<{ id: string; userId?: string; username: string; balance?: number } | null>>();

export function primeStoreDataCache(slug: string, rawStore: any): void {
  const clean = (slug || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
  if (!clean || !rawStore) return;
  prefetchedStoreCache.set(clean, { rawStore, expiresAt: Date.now() + 15000 });
  if (rawStore.id) {
    resolvedStoreCache.set(clean, {
      record: {
        id: rawStore.id,
        userId: rawStore.userId,
        username: rawStore.username || clean,
        balance: rawStore.balance != null ? Number(rawStore.balance) : undefined,
      },
      expiresAt: Date.now() + 5 * 60_000,
    });
  }
}

export function invalidateResolvedStoreCache(slugOrId?: string): void {
  const raw = (slugOrId || '').toLowerCase().trim();
  if (!raw) return;
  const clean = raw.replace(/[^a-z0-9_-]/g, '');
  for (const key of new Set([raw, clean].filter(Boolean))) {
    prefetchedStoreCache.delete(key);
    resolvedStoreCache.delete(key);
    resolveStoreInFlight.delete(key);
  }
}

export function clearPrefetchedStoreCache(): void {
  prefetchedStoreCache.clear();
  resolvedStoreCache.clear();
  resolveStoreInFlight.clear();
}

// Comprueba de forma síncrona si el navegador tiene alguna cookie o token de sesión Supabase
export function hasBrowserAuthHints(): boolean {
  if (typeof window === 'undefined') return false;
  if (inMemoryAccessToken?.token) return true;
  try {
    if (window.sessionStorage?.getItem(SESSION_TOKEN_STORAGE_KEY)) {
      return true;
    }
  } catch {}
  try {
    if (document.cookie) {
      const cookies = document.cookie.split(';');
      for (const raw of cookies) {
        const name = raw.split('=')[0].trim();
        if (name && (name.startsWith('sb-') || name.includes('auth-token'))) {
          return true;
        }
      }
    }
  } catch {}
  try {
    if (window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i) || '';
        if (k.startsWith('sb-') && k.includes('auth-token') && window.localStorage.getItem(k)) {
          return true;
        }
      }
    }
  } catch {}
  return false;
}

// Cierre de sesión completo y rápido: limpia estado/cookies de inmediato y notifica al servidor en paralelo
export function clearActiveSession(): Promise<void> {
  if (clearingPromise) return clearingPromise;

  clearingPromise = (async () => {
    inMemorySession = null;
    clearBootSnapshot();
    clearAllSessionSwrStores();
    setPreferredStoreSlug(null);
    clearExplicitOnboardingIntent();
    clearClientAccessToken();
    clearPrefetchedStoreCache();
    wipeBrowserAuthStorage();

    const serverLogout = (() => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        return fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          keepalive: true,
          signal: ctrl.signal,
        })
          .catch(() => {})
          .finally(() => clearTimeout(timer));
      } catch {
        return Promise.resolve();
      }
    })();

    const clientSignOut = withTimeout(supabase.auth.signOut({ scope: 'local' }), 500, null);

    await Promise.race([
      Promise.allSettled([serverLogout, clientSignOut]),
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);

    wipeBrowserAuthStorage();
  })().finally(() => {
    clearingPromise = null;
  });

  return clearingPromise;
}

async function buildFallbackSessionFromSupabase(
  authUserOverride?: { id: string; email?: string | null; user_metadata?: any } | null,
  preferredSlugOverride?: string
): Promise<LidiniSession | null> {
  try {
    let user = authUserOverride || null;
    if (!user) {
      const userRes = await withTimeout(supabase.auth.getUser(), 4000, null);
      user = userRes?.data?.user || null;
    }
    if (!user) {
      const sessRes = await withTimeout(supabase.auth.getSession(), 2000, null);
      user = sessRes?.data?.session?.user || null;
    }
    if (!user) return null;

    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const prevMem = inMemorySession && inMemorySession.userId === user.id ? inMemorySession : null;
    const rawBootSnap = readBootSnapshot();
    const bootSnap = rawBootSnap && rawBootSnap.userId === user.id ? rawBootSnap : null;

    let dbUser: {
      id?: string;
      role?: string;
      fullName?: string;
      phone?: string;
      phoneCountryCode?: string;
      onboardingCompletedAt?: string | null;
    } | null = null;
    let dbQueryFailed = false;

    const userSelect = 'id, role, fullName, phone, phoneCountryCode, onboardingCompletedAt';
    const { data: userById, error: userByIdErr } = await supabase
      .from('users')
      .select(userSelect)
      .eq('id', user.id)
      .maybeSingle();
    if (userByIdErr) dbQueryFailed = true;
    dbUser = userById || null;

    if (!dbUser && cleanEmail) {
      const { data: userByEmail, error: userByEmailErr } = await supabase
        .from('users')
        .select(userSelect)
        .ilike('email', cleanEmail)
        .maybeSingle();
      if (userByEmailErr) dbQueryFailed = true;
      dbUser = userByEmail || null;
    }

    const effectiveUserId = dbUser?.id || user.id;
    const storeSelect = 'id, username, businessName, category, logoUrl, isDisabled, suspensionReason';
    const memberSelect =
      'id, role, status, store:stores!inner(id, username, businessName, category, logoUrl, isDisabled, suspensionReason, deletedAt)';

    const [
      ownedByUserRes,
      ownedByIdRes,
      ownedByEmailRes,
      memberByUserRes,
      memberByIdRes,
      memberByEmailRes,
    ] = await Promise.allSettled([
      supabase
        .from('stores')
        .select(storeSelect)
        .is('deletedAt', null)
        .eq('userId', user.id)
        .order('createdAt', { ascending: true }),
      effectiveUserId !== user.id
        ? supabase
            .from('stores')
            .select(storeSelect)
            .is('deletedAt', null)
            .eq('userId', effectiveUserId)
            .order('createdAt', { ascending: true })
        : Promise.resolve({ data: [] as any[], error: null }),
      cleanEmail
        ? supabase
            .from('stores')
            .select(storeSelect)
            .is('deletedAt', null)
            .eq('emailNormalized', cleanEmail)
            .order('createdAt', { ascending: true })
        : Promise.resolve({ data: [] as any[], error: null }),
      supabase
        .from('store_members')
        .select(memberSelect)
        .is('store.deletedAt', null)
        .eq('userId', user.id)
        .order('createdAt', { ascending: true }),
      effectiveUserId !== user.id
        ? supabase
            .from('store_members')
            .select(memberSelect)
            .is('store.deletedAt', null)
            .eq('userId', effectiveUserId)
            .order('createdAt', { ascending: true })
        : Promise.resolve({ data: [] as any[], error: null }),
      cleanEmail
        ? supabase
            .from('store_members')
            .select(memberSelect)
            .is('store.deletedAt', null)
            .ilike('email', cleanEmail)
            .order('createdAt', { ascending: true })
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    for (const r of [
      ownedByUserRes,
      ownedByIdRes,
      ownedByEmailRes,
      memberByUserRes,
      memberByIdRes,
      memberByEmailRes,
    ]) {
      if (r.status === 'rejected' || (r.status === 'fulfilled' && (r.value as any)?.error)) {
        dbQueryFailed = true;
      }
    }

    const byStoreId = new Map<string, AccessibleBusinessSummary>();
    const addOwnedRows = (rows: any[] | null | undefined) => {
      if (!Array.isArray(rows)) return;
      for (const r of rows) {
        if (!r?.id || !r?.username) continue;
        byStoreId.set(String(r.id), {
          id: String(r.id),
          username: String(r.username),
          businessName: String(r.businessName || r.username),
          category: String(r.category || ''),
          logoUrl: r.logoUrl || null,
          isDisabled: Boolean(r.isDisabled),
          suspensionReason: r.suspensionReason || null,
          accessType: 'owner',
          accessRole: 'Propietario',
          membershipStatus: 'active',
        });
      }
    };
    const addMemberRows = (rows: any[] | null | undefined) => {
      if (!Array.isArray(rows)) return;
      for (const m of rows) {
        const s = Array.isArray(m?.store) ? m.store[0] : m?.store;
        if (!s?.id || !s?.username || s.deletedAt) continue;
        const normalizedStatus = String(m.status || '').trim().toLowerCase();
        if (normalizedStatus !== 'active' && normalizedStatus !== 'pending') continue;
        const storeId = String(s.id);
        if (byStoreId.has(storeId)) continue;
        const role: 'Admin' | 'Usuario' =
          String(m.role || '').trim().toLowerCase() === 'admin' ? 'Admin' : 'Usuario';
        byStoreId.set(storeId, {
          id: storeId,
          username: String(s.username),
          businessName: String(s.businessName || s.username),
          category: String(s.category || ''),
          logoUrl: s.logoUrl || null,
          isDisabled: Boolean(s.isDisabled),
          suspensionReason: s.suspensionReason || null,
          accessType: 'member',
          accessRole: role,
          membershipStatus: normalizedStatus === 'pending' ? 'pending' : 'active',
          memberId: String(m.id || ''),
        });
      }
    };

    if (ownedByUserRes.status === 'fulfilled') addOwnedRows(ownedByUserRes.value?.data);
    if (ownedByIdRes.status === 'fulfilled') addOwnedRows((ownedByIdRes.value as any)?.data);
    if (ownedByEmailRes.status === 'fulfilled') addOwnedRows((ownedByEmailRes.value as any)?.data);
    if (memberByUserRes.status === 'fulfilled') addMemberRows(memberByUserRes.value?.data);
    if (memberByIdRes.status === 'fulfilled') addMemberRows((memberByIdRes.value as any)?.data);
    if (memberByEmailRes.status === 'fulfilled') addMemberRows((memberByEmailRes.value as any)?.data);

    let stores = Array.from(byStoreId.values());
    let restoredFromCache = false;
    if (stores.length === 0) {
      if (prevMem && !prevMem.isDegradedFallback && prevMem.stores && prevMem.stores.length > 0) {
        stores = prevMem.stores;
        restoredFromCache = true;
      } else if (bootSnap?.userBusinesses && bootSnap.userBusinesses.length > 0) {
        stores = bootSnap.userBusinesses;
        restoredFromCache = true;
      }
    }

    const activeStores = stores.filter((s) => s.membershipStatus !== 'pending');
    const cleanPreferred = (preferredSlugOverride || getPreferredStoreSlug() || '').trim().toLowerCase();
    const matchedPreferred = cleanPreferred
      ? activeStores.find((s) => s.username.toLowerCase() === cleanPreferred)
      : undefined;
    const selectedStore =
      matchedPreferred || activeStores.find((s) => s.accessType === 'owner') || activeStores[0];

    const resolvedSlug =
      selectedStore?.username ||
      (cleanPreferred && (prevMem?.slug === cleanPreferred || bootSnap?.slug === cleanPreferred)
        ? cleanPreferred
        : '') ||
      prevMem?.slug ||
      bootSnap?.slug ||
      '';

    const resolvedRole = dbUser?.role || (!prevMem?.isDegradedFallback ? prevMem?.role : '') || 'user';
    const isAdmin =
      resolvedRole === 'admin' ||
      resolvedRole === 'superadmin' ||
      Boolean(!prevMem?.isDegradedFallback && prevMem?.isAdmin) ||
      Boolean(bootSnap?.isUserAdmin);

    const metaPhone = String((user.user_metadata as any)?.phone || '').trim();
    const resolvedPhone = String(dbUser?.phone || metaPhone || prevMem?.phone || '').trim();
    const resolvedCountryCode =
      String(dbUser?.phoneCountryCode || prevMem?.phoneCountryCode || '+51').trim() || '+51';
    const hasPhone =
      resolvedPhone.replace(/\D/g, '').length >= 6 || Boolean(prevMem?.hasPhone);
    const hasCompletedOnboarding =
      Boolean(dbUser?.onboardingCompletedAt) || Boolean(prevMem?.hasCompletedOnboarding);

    const currentUserAccessRole: 'Propietario' | 'Admin' | 'Usuario' =
      selectedStore?.accessRole ||
      prevMem?.currentUserAccessRole ||
      bootSnap?.settings?.currentUserAccessRole ||
      (isAdmin ? 'Admin' : 'Propietario');

    const isUnverifiedEmptyFallback =
      dbQueryFailed && !dbUser && stores.length === 0 && !isAdmin && !restoredFromCache;

    const sess: LidiniSession = {
      userId: user.id,
      email: cleanEmail || prevMem?.email || bootSnap?.userAccountEmail || '',
      fullName: String(
        dbUser?.fullName ||
          (user.user_metadata as any)?.full_name ||
          (user.user_metadata as any)?.name ||
          prevMem?.fullName ||
          ''
      ).trim(),
      slug: resolvedSlug,
      isAdmin,
      role: resolvedRole,
      hasPhone,
      phone: resolvedPhone,
      phoneCountryCode: resolvedCountryCode,
      hasCompletedOnboarding,
      stores,
      ...(prevMem?.storeCreationQuota
        ? { storeCreationQuota: prevMem.storeCreationQuota }
        : bootSnap?.storeCreationQuota
          ? { storeCreationQuota: bootSnap.storeCreationQuota }
          : {}),
      currentUserAccessRole,
      ...(isUnverifiedEmptyFallback
        ? {
            isDegradedFallback: true,
            loadError:
              'No pudimos verificar tus negocios con el servidor en este momento. Intenta recargar.',
          }
        : {}),
      timestamp: Date.now(),
    };
    if (!isUnverifiedEmptyFallback || !prevMem || prevMem.isDegradedFallback) {
      inMemorySession = sess;
    }
    return sess;
  } catch {
    return null;
  }
}

const verifiedSessionInFlight = new Map<string, Promise<LidiniSession | null>>();

// Consulta de sesión verificada en el servidor mediante getUser() y roles en PostgreSQL
export async function getVerifiedSession(options?: { includeStore?: boolean }): Promise<LidiniSession | null> {
  // Cortocircuito inmediato (0ms) si no existe ninguna cookie ni token de Supabase en el navegador
  if (!hasBrowserAuthHints()) {
    inMemorySession = null;
    return null;
  }

  const preferredSlug = getPreferredStoreSlug();
  const flightKey = `${options?.includeStore ? 'full' : 'lite'}:${preferredSlug || ''}`;
  const pending = verifiedSessionInFlight.get(flightKey);
  if (pending) {
    return pending;
  }

  const task = (async (): Promise<LidiniSession | null> => {
    const fetchAuthMe = async (withStore: boolean, timeoutMs: number, authHeader: string) => {
      const params = new URLSearchParams();
      if (withStore) params.set('includeStore', '1');
      if (preferredSlug) params.set('storeSlug', preferredSlug);
      const qs = params.toString();
      const url = qs ? `/api/auth/me?${qs}` : '/api/auth/me';
      let res = await fetch(url, {
        credentials: 'include',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Accept': 'application/json',
          ...(authHeader ? { 'Authorization': authHeader } : {}),
        },
      });
      if (res.status === 401) {
        const refreshed = await refreshClientSessionToken();
        if (refreshed && refreshed !== authHeader) {
          res = await fetch(url, {
            credentials: 'include',
            cache: 'no-store',
            signal: AbortSignal.timeout(timeoutMs),
            headers: {
              'Accept': 'application/json',
              'Authorization': refreshed,
            },
          });
        }
      }
      return res;
    };

    try {
      const authHeader = await getClientAuthHeader();
      const wantStore = Boolean(options?.includeStore);
      let res: Response | null = null;
      let lastErr: unknown = null;

      const attempts: Array<{ withStore: boolean; timeoutMs: number; delayMs: number }> = [
        { withStore: wantStore, timeoutMs: 12000, delayMs: 0 },
        { withStore: false, timeoutMs: 10000, delayMs: 350 },
      ];

      for (const attempt of attempts) {
        if (attempt.delayMs > 0) {
          await new Promise((r) => setTimeout(r, attempt.delayMs));
        }
        try {
          const candidate = await fetchAuthMe(attempt.withStore, attempt.timeoutMs, authHeader);
          if (candidate.ok || candidate.status === 401 || candidate.status === 403) {
            res = candidate;
            break;
          }
          lastErr = new Error(`HTTP_${candidate.status}`);
        } catch (err) {
          lastErr = err;
        }
      }

      if (!res) {
        throw lastErr || new Error('AUTH_ME_UNAVAILABLE');
      }

      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.user) {
          const slug = data.store?.username || '';
          const stores: AccessibleBusinessSummary[] = Array.isArray(data.stores)
            ? data.stores
            : data.store?.username
              ? [
                  {
                    id: String(data.store.id || ''),
                    username: String(data.store.username),
                    businessName: String(data.store.businessName || data.store.username),
                    category: '',
                    logoUrl: null,
                    isDisabled: false,
                    suspensionReason: null,
                  },
                ]
              : [];
          if (wantStore && data.fullStore && slug) {
            primeStoreDataCache(slug, data.fullStore);
          }
          const sess: LidiniSession = {
            userId: data.user.id,
            email: data.user.email,
            fullName: typeof data.user.fullName === 'string' ? data.user.fullName.trim() : '',
            slug,
            isAdmin: Boolean(data.isAdmin),
            role: data.user.role || 'user',
            hasPhone: Boolean(data.hasPhone),
            phone: typeof data.phone === 'string' ? data.phone : '',
            phoneCountryCode: typeof data.phoneCountryCode === 'string' ? data.phoneCountryCode : '+51',
            hasCompletedOnboarding: Boolean(data.hasCompletedOnboarding),
            stores,
            ...(data.storeCreationQuota ? { storeCreationQuota: data.storeCreationQuota } : {}),
            ...(data.currentUserAccessRole ? { currentUserAccessRole: data.currentUserAccessRole } : {}),
            isDegradedFallback: false,
            timestamp: Date.now(),
          };
          inMemorySession = sess;
          return sess;
        }
        inMemorySession = null;
        return null;
      }
      if (res.status === 401 || res.status === 403) {
        inMemorySession = null;
        return null;
      }
      // Errores temporales 5xx/429: pasar al respaldo de cliente en lugar de cerrar sesión
      throw new Error(`HTTP_${res.status}`);
    } catch {
      // Si la API falla por red o error temporal, reconstruir sesión vía Supabase + snapshot sin fabricar vacíos
      return buildFallbackSessionFromSupabase(null, preferredSlug);
    }
  })().finally(() => {
    verifiedSessionInFlight.delete(flightKey);
  });

  verifiedSessionInFlight.set(flightKey, task);
  return task;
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
  if (lower.includes('password is too short') || lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (lower.includes('user already registered') || lower.includes('already registered')) {
    return 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión con tu contraseña.';
  }
  if (lower.includes('error sending confirmation email')) {
    return 'No se pudo enviar el correo de confirmación. Por favor verifica que tu correo sea válido.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'El inicio de sesión con Google aún no está habilitado en la configuración de autenticación.';
  }
  // Si el mensaje ya está redactado en español descriptivo, preservarlo
  if (/[áéíóúñ¿¡]|(correo|tienda|usuario|contraseña|registrado|enlace|comercio|google)/i.test(errMsg)) {
    return errMsg;
  }
  return errMsg || 'No se pudo completar la operación. Verifica tus datos e intenta nuevamente.';
}

export async function validateLoginCredentials(
  email: string,
  password: string
): Promise<{
  success: boolean;
  slug?: string;
  stores?: AccessibleBusinessSummary[];
  isAdmin?: boolean;
  noStore?: boolean;
  error?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  if (!cleanEmail || !cleanPassword) {
    return { success: false, error: 'Por favor ingresa tu e-mail y contraseña.' };
  }

  // 1. Verificación primaria en el servidor (/api/auth/login) con consulta directa a PostgreSQL
  try {
    const srvRes = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password: cleanPassword }),
      signal: AbortSignal.timeout(20000),
    });

    const srvData = await srvRes.json().catch(() => null);

    if (srvRes.ok && srvData?.success) {
      const { user, store, stores: rawStores, fullStore, isAdmin, slug, session } = srvData;
      const effectiveSlug = slug || store?.username || '';
      const effectiveAdmin = Boolean(isAdmin);
      const stores: AccessibleBusinessSummary[] = Array.isArray(rawStores)
        ? rawStores
        : effectiveSlug
          ? [
              {
                id: String(store?.id || ''),
                username: String(effectiveSlug),
                businessName: String(store?.businessName || effectiveSlug),
                category: '',
                logoUrl: null,
                isDisabled: false,
                suspensionReason: null,
              },
            ]
          : [];

      if (fullStore && effectiveSlug) {
        primeStoreDataCache(effectiveSlug, fullStore);
      }

      if (session?.access_token) {
        primeClientAccessToken(session.access_token, session.expires_at, session.refresh_token);
      }

      // Sincronizar sesión en el cliente Supabase en segundo plano (el servidor ya emitió las cookies SSR)
      if (session?.access_token && session?.refresh_token) {
        void supabase.auth
          .setSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          })
          .catch(() => {});
      }

      setActiveSession({
        userId: user?.id || '',
        email: cleanEmail,
        fullName: typeof user?.fullName === 'string' ? user.fullName.trim() : '',
        slug: effectiveSlug,
        isAdmin: effectiveAdmin,
        role: user?.role || (effectiveAdmin ? 'admin' : 'user'),
        hasPhone: Boolean(srvData.hasPhone),
        phone: typeof srvData.phone === 'string' ? srvData.phone : '',
        phoneCountryCode: typeof srvData.phoneCountryCode === 'string' ? srvData.phoneCountryCode : '+51',
        hasCompletedOnboarding: Boolean(srvData.hasCompletedOnboarding),
        stores,
        ...(srvData.storeCreationQuota ? { storeCreationQuota: srvData.storeCreationQuota } : {}),
        ...(srvData.currentUserAccessRole ? { currentUserAccessRole: srvData.currentUserAccessRole } : {}),
      });

      return {
        success: true,
        slug: effectiveSlug,
        stores,
        isAdmin: effectiveAdmin,
        noStore: !effectiveSlug && !effectiveAdmin,
      };
    } else if (srvRes.status === 401) {
      return {
        success: false,
        error: translateAuthError(srvData?.error || 'Correo o contraseña incorrectos.'),
      };
    }
  } catch (srvErr) {
    console.warn('API /api/auth/login no respondió, usando fallback directo:', srvErr);
  }

  // 2. Fallback de cliente si la API no está disponible
  try {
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

    if (authData.session?.access_token) {
      primeClientAccessToken(
        authData.session.access_token,
        authData.session.expires_at,
        authData.session.refresh_token
      );
    }

    const userId = authData.user.id;

    // Consultar /api/auth/me para obtener datos frescos de PostgreSQL
    let storeSlug = '';
    let isAdmin = false;
    let role = 'user';
    let fallbackStores: AccessibleBusinessSummary[] = [];
    let hasPhone = false;
    let phone = '';
    let phoneCountryCode = '+51';
    let hasCompletedOnboarding = false;
    let storeCreationQuota: import('../types').StoreCreationQuota | undefined;
    let currentUserAccessRole: 'Propietario' | 'Admin' | 'Usuario' | undefined;
    let fullName = '';
    let resolvedFromMe = false;
    let isDegradedFallback = false;
    let loadError: string | undefined;

    try {
      const token = authData.session?.access_token;
      const meRes = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'Accept': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(12000),
      });
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData?.authenticated) {
          resolvedFromMe = true;
          if (meData?.store?.username) {
            storeSlug = meData.store.username;
          }
          if (Array.isArray(meData?.stores)) {
            fallbackStores = meData.stores;
          }
          if (meData?.isAdmin) {
            isAdmin = true;
          }
          if (meData?.user?.role) {
            role = meData.user.role;
          }
          if (typeof meData?.user?.fullName === 'string') {
            fullName = meData.user.fullName.trim();
          }
          hasPhone = Boolean(meData?.hasPhone);
          phone = typeof meData?.phone === 'string' ? meData.phone : '';
          phoneCountryCode = typeof meData?.phoneCountryCode === 'string' ? meData.phoneCountryCode : '+51';
          hasCompletedOnboarding = Boolean(meData?.hasCompletedOnboarding);
          if (meData?.storeCreationQuota) {
            storeCreationQuota = meData.storeCreationQuota;
          }
          if (meData?.currentUserAccessRole) {
            currentUserAccessRole = meData.currentUserAccessRole;
          }
        }
      }
    } catch {}

    if (!resolvedFromMe) {
      const fallbackSess = await buildFallbackSessionFromSupabase(authData.user);
      if (fallbackSess) {
        storeSlug = fallbackSess.slug;
        isAdmin = fallbackSess.isAdmin;
        role = fallbackSess.role;
        fallbackStores = fallbackSess.stores || [];
        hasPhone = Boolean(fallbackSess.hasPhone);
        phone = fallbackSess.phone || '';
        phoneCountryCode = fallbackSess.phoneCountryCode || '+51';
        hasCompletedOnboarding = Boolean(fallbackSess.hasCompletedOnboarding);
        storeCreationQuota = fallbackSess.storeCreationQuota;
        currentUserAccessRole = fallbackSess.currentUserAccessRole;
        fullName = fallbackSess.fullName || '';
        isDegradedFallback = Boolean(fallbackSess.isDegradedFallback);
        loadError = fallbackSess.loadError;
      }
    }

    setActiveSession({
      userId,
      email: cleanEmail,
      fullName,
      slug: storeSlug,
      isAdmin,
      role: role || (isAdmin ? 'admin' : 'user'),
      hasPhone,
      phone,
      phoneCountryCode,
      hasCompletedOnboarding,
      stores: fallbackStores,
      ...(storeCreationQuota ? { storeCreationQuota } : {}),
      ...(currentUserAccessRole ? { currentUserAccessRole } : {}),
      ...(isDegradedFallback ? { isDegradedFallback, loadError } : { isDegradedFallback: false }),
    });

    if (storeSlug) {
      return { success: true, slug: storeSlug, stores: fallbackStores, isAdmin };
    }

    if (isAdmin) {
      return { success: true, slug: '', stores: fallbackStores, isAdmin: true, noStore: false };
    }

    return {
      success: true,
      slug: '',
      stores: fallbackStores,
      isAdmin: false,
      noStore: fallbackStores.length === 0,
    };
  } catch (err: any) {
    return { success: false, error: translateAuthError(err?.message || '') };
  }
}

export async function sendPasswordResetEmail(email: string): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'Por favor ingresa tu correo electrónico.' };
  }

  const redirectUrl = typeof window !== 'undefined' ? authRedirectUrl('recovery') : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: redirectUrl,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

export interface GoogleOAuthResult {
  success: boolean;
  verified?: boolean;
  cancelled?: boolean;
  slug?: string;
  isAdmin?: boolean;
  stores?: AccessibleBusinessSummary[];
  storeCreationQuota?: import('../types').StoreCreationQuota;
  error?: string;
}

interface GoogleOAuthPopupPayload {
  type?: string;
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  error?: string;
  errorCode?: string;
  errorDescription?: string;
}

function isRunningInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogleOAuth(): Promise<GoogleOAuthResult> {
  let popup: Window | null = null;
  const inIframe = isRunningInsideIframe();

  try {
    // Abrir el popup síncronamente dentro del clic del usuario cuando corre en iframe
    // para evitar que el navegador bloquee la ventana emergente tras el await.
    if (inIframe && typeof window !== 'undefined') {
      const width = 500;
      const height = 650;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      popup = window.open(
        'about:blank',
        'lidini_google_oauth',
        `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        return {
          success: false,
          error:
            'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para continuar.',
        };
      }
      try {
        popup.document.title = 'Conectando con Google · Lidini';
        popup.document.body.innerHTML =
          '<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;color:#0f172a;text-align:center;padding:20px"><div><p style="font-size:15px;font-weight:600;margin:0 0 6px">Conectando con Google...</p><p style="font-size:13px;color:#64748b;margin:0">Un momento por favor.</p></div></div>';
      } catch {}
    }

    let targetAuthUrl = '';

    // Opción B (directa): si GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET están configurados en el servidor,
    // Google muestra el dominio propio en la pantalla de consentimiento y autentica en Supabase vía signInWithIdToken.
    try {
      const startRes = await fetch('/api/auth/google/start', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (startRes.ok) {
        const startJson = await startRes.json().catch(() => null);
        if (startJson?.mode === 'direct_google' && typeof startJson?.authUrl === 'string') {
          targetAuthUrl = startJson.authUrl;
        }
      }
    } catch {
      // Si el endpoint no responde a tiempo, usar el flujo estándar de Supabase.
    }

    if (!targetAuthUrl) {
      const redirectTo =
        typeof window !== 'undefined' ? authRedirectUrl('oauth') : undefined;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        if (popup && !popup.closed) popup.close();
        return { success: false, error: translateAuthError(error.message) };
      }
      targetAuthUrl = data?.url || '';
    }

    if (!targetAuthUrl) {
      if (popup && !popup.closed) popup.close();
      return {
        success: false,
        error: 'No se pudo iniciar la conexión con Google. Inténtalo nuevamente.',
      };
    }

    if (typeof window === 'undefined') {
      return { success: true };
    }

    // Navegación directa cuando la app corre en ventana principal (fuera de iframe)
    if (!inIframe) {
      window.location.assign(targetAuthUrl);
      return { success: true };
    }

    if (!popup || popup.closed) {
      return { success: false, cancelled: true };
    }

    const callbackPayload = await new Promise<GoogleOAuthPopupPayload & { _closedWithoutMsg?: boolean }>(
      (resolve) => {
        let settled = false;
        let closeGraceTimer: number | null = null;

        const finish = (payload: GoogleOAuthPopupPayload & { _closedWithoutMsg?: boolean }) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
          window.clearTimeout(timeoutTimer);
          if (closeGraceTimer !== null) window.clearTimeout(closeGraceTimer);
          resolve(payload);
        };

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          const msg = event.data as GoogleOAuthPopupPayload | null;
          if (!msg || typeof msg !== 'object' || msg.type !== 'LIDINI_GOOGLE_OAUTH_CALLBACK') {
            return;
          }
          finish(msg);
        };

        window.addEventListener('message', onMessage);

        // Dirigir el popup directamente a la URL de autenticación de Google / Supabase
        try {
          popup!.location.replace(targetAuthUrl);
        } catch {
          finish({ error: 'No se pudo abrir la página de inicio de sesión de Google.' });
          return;
        }

        const pollTimer = window.setInterval(() => {
          if (popup && popup.closed && closeGraceTimer === null) {
            closeGraceTimer = window.setTimeout(() => {
              finish({ _closedWithoutMsg: true });
            }, 500);
          }
        }, 350);

        const timeoutTimer = window.setTimeout(() => {
          try {
            if (popup && !popup.closed) popup.close();
          } catch {}
          finish({ error: 'Tiempo de espera agotado al conectar con Google. Inténtalo nuevamente.' });
        }, 5 * 60_000);
      }
    );

    if (callbackPayload._closedWithoutMsg) {
      return { success: false, cancelled: true };
    }

    if (callbackPayload.error || callbackPayload.errorCode) {
      const desc = (callbackPayload.errorDescription || callbackPayload.error || '')
        .replace(/\+/g, ' ')
        .trim();
      const lower = `${callbackPayload.errorCode || ''} ${desc}`.toLowerCase();
      if (callbackPayload.error === 'access_denied' || lower.includes('access_denied')) {
        return {
          success: false,
          cancelled: true,
          error: 'Se canceló el inicio de sesión con Google.',
        };
      }
      return {
        success: false,
        error: desc || 'No se pudo completar el inicio de sesión con Google.',
      };
    }

    let session: { access_token: string; expires_at?: number; refresh_token?: string } | null = null;

    if (callbackPayload.code) {
      const { data: exData, error: exErr } = await supabase.auth.exchangeCodeForSession(
        callbackPayload.code
      );
      if (exErr || !exData?.session) {
        return {
          success: false,
          error: translateAuthError(
            exErr?.message || 'No se pudo validar tu sesión con Google. Inténtalo nuevamente.'
          ),
        };
      }
      session = exData.session;
    } else if (callbackPayload.accessToken && callbackPayload.refreshToken) {
      const { data: setData, error: setErr } = await supabase.auth.setSession({
        access_token: callbackPayload.accessToken,
        refresh_token: callbackPayload.refreshToken,
      });
      if (setErr || !setData?.session) {
        return {
          success: false,
          error: translateAuthError(
            setErr?.message || 'No se pudo iniciar sesión con Google. Inténtalo nuevamente.'
          ),
        };
      }
      session = setData.session;
    } else {
      const { data: sessData } = await supabase.auth.getSession();
      session = sessData?.session || null;
    }

    if (!session?.access_token) {
      return {
        success: false,
        error: 'No se recibió una sesión válida de Google. Inténtalo nuevamente.',
      };
    }

    primeClientAccessToken(session.access_token, session.expires_at, session.refresh_token);

    const verified = await getVerifiedSession({ includeStore: true });
    if (!verified) {
      return {
        success: false,
        error: 'Tu cuenta de Google fue validada, pero no pudimos cargar tu perfil. Inténtalo de nuevo.',
      };
    }

    return {
      success: true,
      verified: true,
      slug: verified.slug,
      isAdmin: verified.isAdmin,
      stores: verified.stores || [],
      ...(verified.storeCreationQuota ? { storeCreationQuota: verified.storeCreationQuota } : {}),
    };
  } catch (err: any) {
    if (popup && !popup.closed) {
      try {
        popup.close();
      } catch {}
    }
    return {
      success: false,
      error: translateAuthError(err?.message || 'No se pudo conectar con Google.'),
    };
  }
}

// ----------------------------------------------------------------------------
// CARGA 100% DIRECTA DE DATOS DESDE LA BASE DE DATOS (SIN LOCALSTORAGE)
// ----------------------------------------------------------------------------

const sanitizeSlug = (v: string) => v.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

// La UI usa "Histórico" (con tilde) pero el enum de PostgreSQL es "Historico".
const orderStatusToDb = (s: OrderStatus): string => (s === 'Histórico' ? 'Historico' : s);
const orderStatusFromDb = (s: string): OrderStatus => (s === 'Historico' ? 'Histórico' : (s as OrderStatus));

function mapRawOrder(o: any): Order {
  const numOrUndef = (v: any) => (v !== null && v !== undefined && v !== '' ? Number(v) : undefined);
  const numOrNull = (v: any) => (v !== null && v !== undefined && v !== '' ? Number(v) : null);
  const rawItems = Array.isArray(o.items) ? o.items : Array.isArray(o.order_items) ? o.order_items : [];
  const rawHistory = Array.isArray(o.history) ? o.history : Array.isArray(o.order_history) ? o.order_history : [];
  const rawOnlinePayments = Array.isArray(o.onlinePayments)
    ? o.onlinePayments
    : Array.isArray(o.order_online_payments)
      ? o.order_online_payments
      : [];

  return {
    id: o.id,
    orderNumber: o.orderNumber || o.order_number || undefined,
    dateStr: o.dateStr || (o.createdAt ? new Date(o.createdAt).toLocaleString('es-PE') : new Date().toLocaleString('es-PE')),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt || undefined,
    amount: Number(o.amount || 0),
    currency: o.currency || 'PEN',
    status: orderStatusFromDb(o.status || 'Pendiente'),
    workflowStage: (o.workflowStage || undefined) as OrderWorkflowStage | undefined,
    paymentCondition: (o.paymentCondition || undefined) as OrderPaymentCondition | undefined,
    pendingPaymentAmount: numOrNull(o.pendingPaymentAmount),
    paidAmount: numOrNull(o.paidAmount),
    salesChannel: o.salesChannel || undefined,
    orderOrigin: o.orderOrigin || undefined,
    isTestOrder: Boolean(o.isTestOrder),
    customerId: o.customerId || undefined,
    customerName: o.customerName || undefined,
    customerPhone: o.customerPhone || undefined,
    customerEmail: o.customerEmail || undefined,
    customerDocType: o.customerDocType || undefined,
    customerDocNumber: o.customerDocNumber || undefined,
    paymentMethod: o.paymentMethod || undefined,
    deliveryMethod: o.deliveryMethod || undefined,
    shippingCarrier: o.shippingCarrier || undefined,
    shippingCost: numOrUndef(o.shippingCost),
    trackingCode: o.trackingCode || undefined,
    trackingStatus: o.trackingStatus || undefined,
    trackingUrl: o.trackingUrl || undefined,
    shippingAddress: o.shippingAddress || undefined,
    shippingDistrict: o.shippingDistrict || undefined,
    shippingCity: o.shippingCity || undefined,
    shippingRegion: o.shippingRegion || undefined,
    deliveryInstructions: o.deliveryInstructions || undefined,
    billingType: o.billingType || undefined,
    billingCountry: o.billingCountry || undefined,
    billingName: o.billingName || undefined,
    billingDocType: o.billingDocType || undefined,
    billingDocNumber: o.billingDocNumber || undefined,
    promotionId: o.promotionId || undefined,
    promotionName: o.promotionName || undefined,
    discountAmount: numOrUndef(o.discountAmount),
    rejectionReason: o.rejectionReason || undefined,
    rejectionComment: o.rejectionComment || undefined,
    notes: o.notes || undefined,
    additionalFieldValues: o.additionalFieldValues || undefined,
    items: rawItems.map((it: any) => ({
      id: it.id,
      orderId: it.orderId || o.id,
      name: it.name,
      price: Number(it.price || 0),
      quantity: it.quantity || 1,
      imageUrl: it.imageUrl || it.image_url || null,
      productId: it.productId || null,
      skuId: it.skuId || null,
      variantOptionIds: it.variantOptionIds || [],
    })),
    history: rawHistory.map((h: any): OrderHistoryEntry => ({
      id: h.id,
      orderId: h.orderId || o.id,
      action: h.action,
      fromStage: h.fromStage || undefined,
      toStage: h.toStage || undefined,
      title: h.title,
      details: h.details || undefined,
      actor: h.actor || 'Sistema',
      createdAt: h.createdAt,
    })),
    onlinePayments: rawOnlinePayments.map(
      (op: any): OrderOnlinePaymentSummary => ({
        id: op.id,
        provider: op.provider || 'mercadopago',
        mpOrderId: op.mpOrderId,
        checkoutUrl: op.checkoutUrl,
        providerPaymentId: op.providerPaymentId || null,
        status: (op.status || 'pending') as OnlinePaymentStatus,
        amount: Number(op.amount || 0),
        statusDetail: op.statusDetail || null,
        paidAt: op.paidAt || null,
        createdAt: op.createdAt,
        updatedAt: op.updatedAt || undefined,
      })
    ),
  };
}

export type StoreSectionKey =
  | 'core'
  | 'catalog'
  | 'orders'
  | 'visits'
  | 'balance'
  | 'promotions'
  | 'shipping'
  | 'payment'
  | 'workspace'
  | 'settings';

export interface PartialStoreSectionsPayload {
  sections: StoreSectionKey[];
  storeId?: string;
  username?: string;
  balance?: number;
  suspensionPatch?: {
    isDisabled: boolean;
    disabledReason: string;
    suspensionReason: string | null;
  };
  settings?: StoreSettings;
  shippingZones?: StoreSettings['shippingZones'];
  paymentConfig?: StoreSettings['paymentConfig'];
  workspacePatch?: Pick<
    StoreSettings,
    'members' | 'mayaNumbers' | 'billingCards' | 'apiKeys' | 'integrations'
  >;
  products?: Product[];
  categories?: string[];
  categoriesFull?: StoreSettings['categoriesFull'];
  brandsFull?: StoreSettings['brandsFull'];
  orders?: Order[];
  visits?: StoreVisit[];
  transactions?: BalanceTransaction[];
  promotions?: any[];
  subscription?: any;
}

function mapRawPaymentConfig(rawPaymentConfig: any): StoreSettings['paymentConfig'] {
  if (rawPaymentConfig && typeof rawPaymentConfig === 'object') {
    const defaults = createDefaultPaymentPageConfig();
    return {
      ...defaults,
      ...rawPaymentConfig,
      qrImages: Array.isArray(rawPaymentConfig.qrImages) ? rawPaymentConfig.qrImages : defaults.qrImages,
      manualMethods: Array.isArray(rawPaymentConfig.manualMethods)
        ? rawPaymentConfig.manualMethods.map((m: any) => ({
            ...m,
            qrAttachmentEnabled: Boolean(m?.qrAttachmentEnabled),
            qrImages: Array.isArray(m?.qrImages) ? m.qrImages : [],
          }))
        : defaults.manualMethods,
    };
  }
  return createDefaultPaymentPageConfig();
}

function mapRawShippingZones(rawZones: any): StoreSettings['shippingZones'] {
  if (Array.isArray(rawZones) && rawZones.length > 0) {
    return rawZones.map((z: any) => ({
      id: String(z.id || ''),
      name: String(z.name || 'Zona'),
      isActive: z.isActive !== false,
      regions: Array.isArray(z.regions) ? z.regions : [],
      deliveryTypes: Array.isArray(z.deliveryTypes)
        ? z.deliveryTypes.map((dt: any) =>
            normalizeDeliveryTypeForClient({
              ...dt,
              deliverySchedules: Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : [],
              pickupHours: Array.isArray(dt.pickupHours) ? dt.pickupHours : [],
              requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields : [],
            })
          )
        : [],
    }));
  }
  return [];
}

function mapRawCategoryItem(c: any, idx: number): StoreCategoryItem {
  return {
    id: String(c?.id || ''),
    name: String(c?.name || ''),
    sortOrder: typeof c?.sortOrder === 'number' ? c.sortOrder : idx,
    isVisible: c?.isVisible !== false,
    imageUrl: typeof c?.imageUrl === 'string' && c.imageUrl.trim() ? c.imageUrl.trim() : null,
    parentId: typeof c?.parentId === 'string' && c.parentId.trim() ? c.parentId.trim() : null,
  };
}

function mapRawBrandItem(b: any, idx: number): StoreBrandItem {
  return {
    id: String(b?.id || ''),
    name: String(b?.name || ''),
    sortOrder: typeof b?.sortOrder === 'number' ? b.sortOrder : idx,
    isVisible: b?.isVisible !== false,
    imageUrl: typeof b?.imageUrl === 'string' && b.imageUrl.trim() ? b.imageUrl.trim() : null,
  };
}

function toProductWholesaleTiers(rawTiers: any[]): ProductWholesaleTier[] {
  return normalizeWholesaleTierList(rawTiers).map((t, idx) => ({
    ...t,
    id: t.id || `wt-${t.minQuantity}-${idx}`,
  }));
}

function mapRawProducts(rawProducts: any[]): Product[] {
  return (rawProducts || []).map((p: any) => {
    const primaryName = String(p.category?.name || p.categoryName || '').trim();
    const rawCatNames: string[] = [];
    if (primaryName) rawCatNames.push(primaryName);
    if (Array.isArray(p.categoryNames)) {
      for (const n of p.categoryNames) {
        const clean = String(n || '').trim();
        if (clean) rawCatNames.push(clean);
      }
    }
    if (Array.isArray(p.categories)) {
      for (const c of p.categories) {
        const clean = typeof c === 'string' ? c.trim() : String(c?.name || '').trim();
        if (clean) rawCatNames.push(clean);
      }
    }
    const dedupedCategories: string[] = [];
    const seenCatLower = new Set<string>();
    for (const cName of rawCatNames) {
      const low = cName.toLowerCase();
      if (!seenCatLower.has(low)) {
        seenCatLower.add(low);
        dedupedCategories.push(cName);
      }
    }
    const rawCategoryIds: string[] = [];
    const seenCatIds = new Set<string>();
    if (p.categoryId) {
      const cid = String(p.categoryId).trim();
      if (cid) {
        seenCatIds.add(cid);
        rawCategoryIds.push(cid);
      }
    }
    if (Array.isArray(p.categoryIds)) {
      for (const id of p.categoryIds) {
        const cid = String(id || '').trim();
        if (cid && !seenCatIds.has(cid)) {
          seenCatIds.add(cid);
          rawCategoryIds.push(cid);
        }
      }
    }

    const brandName = String(p.brand?.name || p.brandName || (typeof p.brand === 'string' ? p.brand : '') || '').trim();
    const brandId = p.brandId ? String(p.brandId) : p.brand?.id ? String(p.brand.id) : null;

    return {
      id: p.id,
      name: p.name,
      price: Number(p.price),
      category: primaryName,
      categoryId: p.categoryId ? String(p.categoryId) : null,
      categoryIds: rawCategoryIds,
      categories: dedupedCategories,
      brand: brandName || undefined,
      brandId,
      description: p.description || '',
      imageUrl: (p.images && p.images[0]) || '',
      images: p.images || [],
    productType: p.productType || 'Disponible:',
    isAvailable: p.isAvailable ?? true,
    hasStock: p.hasStock ?? true,
    stockQuantity: p.stockQuantity ?? undefined,
    manageStock: p.manageStock ?? false,
    previousPrice:
      p.previousPrice !== null && p.previousPrice !== undefined ? Number(p.previousPrice) : undefined,
    isFeatured: p.isFeatured ?? false,
    badges: sanitizeProductBadges(p.badges),
    isArchived: p.isArchived ?? false,
    variants: (p.variants || []).map((v: any) => {
      const selType = (v.selectionType as any) || 'una';
      return {
        id: v.id,
        title: v.title,
        isRequired: v.isRequired ?? false,
        isCombinable: Boolean(v.isCombinable) && selType === 'una',
        selectionType: selType,
        minSelections: v.minSelections ?? undefined,
        maxSelections: v.maxSelections ?? undefined,
        options: (v.options || []).map((opt: any) => {
          const manageStock =
            opt.manageStock !== undefined
              ? Boolean(opt.manageStock)
              : Boolean(opt.hasStock) && typeof opt.stockQuantity === 'number';
          const hasStock = manageStock
            ? typeof opt.stockQuantity === 'number'
              ? opt.stockQuantity > 0
              : opt.hasStock ?? true
            : opt.hasStock ?? true;
          const optImages = resolveVariantOptionImages(opt);
          return {
            id: opt.id,
            name: opt.name,
            price: Number(opt.price) || 0,
            hasStock,
            manageStock,
            stockQuantity: opt.stockQuantity ?? undefined,
            visible: opt.visible ?? true,
            sku: opt.sku || undefined,
            barcode: opt.barcode || undefined,
            imageUrl: optImages[0] || undefined,
            images: optImages,
          };
        }),
      };
    }),
    skus: Array.isArray(p.skus)
      ? p.skus.map((s: any, sIdx: number) => {
          const skuImgs = resolveVariantOptionImages(s);
          const manageStock =
            s.manageStock !== undefined
              ? Boolean(s.manageStock)
              : Boolean(s.hasStock) && typeof s.stockQuantity === 'number';
          const stockQty =
            manageStock && typeof s.stockQuantity === 'number' ? s.stockQuantity : undefined;
          const hasStock = manageStock
            ? stockQty !== undefined
              ? stockQty > 0
              : s.hasStock ?? true
            : s.hasStock ?? true;
          return {
            id: String(s.id),
            combinationKey: String(s.combinationKey || ''),
            optionIds: Array.isArray(s.optionIds) ? s.optionIds.map(String) : [],
            label: String(s.label || ''),
            price: Number(s.price) || 0,
            hasStock,
            manageStock,
            stockQuantity: stockQty,
            visible: s.visible ?? true,
            sku: s.sku || undefined,
            barcode: s.barcode || undefined,
            imageUrl: skuImgs[0] || undefined,
            images: skuImgs,
            sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : sIdx,
            ...(Array.isArray(s.wholesaleTiers)
              ? { wholesaleTiers: toProductWholesaleTiers(s.wholesaleTiers) }
              : {}),
          };
        })
      : [],
    wholesaleMinQuantity:
      typeof p.wholesaleMinQuantity === 'number' && p.wholesaleMinQuantity >= 1
        ? p.wholesaleMinQuantity
        : 1,
    wholesaleStepQuantity:
      typeof p.wholesaleStepQuantity === 'number' && p.wholesaleStepQuantity >= 1
        ? Math.trunc(p.wholesaleStepQuantity)
        : 1,
    wholesaleMinMessage: p.wholesaleMinMessage || undefined,
    wholesaleSumVariants: p.wholesaleSumVariants !== false,
    wholesaleTiers: Array.isArray(p.wholesaleTiers)
      ? toProductWholesaleTiers(p.wholesaleTiers)
      : [],
    weight: p.weight || undefined,
    depth: p.depth || undefined,
    height: p.height || undefined,
    width: p.width || undefined,
      sku: p.sku || undefined,
      barcode: p.barcode || undefined,
      sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : undefined,
    };
  });
}

function mapRawTransactions(rawTransactions: any[]): BalanceTransaction[] {
  return (rawTransactions || []).map((t: any) => {
    const isPureBonus =
      (t.title && /bienvenida/i.test(t.title)) ||
      (t.id && /^tx[-_]bono/i.test(t.id)) ||
      (t.bonusAmount && Number(t.bonusAmount) === Number(t.amount));
    const amountNum = Number(t.amount || 0);
    const bonusNum = !isPureBonus && t.bonusAmount ? Number(t.bonusAmount) : undefined;
    const totalCredit = t.totalCredit
      ? Number(t.totalCredit)
      : isPureBonus
        ? amountNum || Number(t.bonusAmount) || 0
        : amountNum + (bonusNum || 0);

    return {
      id: t.id,
      type: t.type,
      title: t.title,
      amount: amountNum,
      bonusAmount: bonusNum,
      totalCredit,
      date:
        t.date ||
        (t.createdAt
          ? new Date(t.createdAt).toLocaleString('es-PE')
          : new Date().toLocaleString('es-PE')),
      status: t.status,
      receiptUrl: t.receiptUrl || undefined,
      receiptName: t.receiptName || undefined,
      operationCode: t.operationCode || undefined,
      planName: t.planName || undefined,
      approvedAt: t.approvedAt || undefined,
    };
  });
}

function mapRawVisits(rawVisits: any[]): StoreVisit[] {
  return (rawVisits || []).map((v: any, idx: number) => ({
    id: String(v.id || `day_${v.day || idx}`),
    ...(typeof v.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? { day: v.day } : {}),
    visitedAt: v.visitedAt
      ? v.visitedAt instanceof Date
        ? v.visitedAt.toISOString()
        : String(v.visitedAt)
      : v.day
        ? `${v.day}T12:00:00.000Z`
        : new Date().toISOString(),
    ...(v.count != null ? { count: Number(v.count) || 0 } : {}),
  }));
}

function mapRawSubscription(rawSubscription: any) {
  let subscription: any = rawSubscription ? { ...rawSubscription } : null;
  if (subscription) {
    const derivedKey = String(
      subscription.planKey ||
        subscription.planConfig?.planKey ||
        subscription.planName ||
        'gratuito'
    )
      .replace(/^PLAN_/i, '')
      .toLowerCase();
    const derivedName = `PLAN_${derivedKey.toUpperCase()}`;
    subscription.planName = derivedName;
    if (derivedKey === 'gratuito') {
      subscription.planExpiryDate = null;
      subscription.isCancelled = false;
      subscription.planIsActive = true;
      subscription.paymentProvider = 'free';
      subscription.autoRenew = false;
    } else {
      subscription.paymentProvider = subscription.paymentProvider || 'balance';
      subscription.autoRenew = Boolean(subscription.autoRenew);
    }
    if (subscription.productLimit === undefined && subscription.planConfig) {
      subscription.productLimit = subscription.planConfig.productLimit ?? null;
    }
    if (!subscription.planConfigName && subscription.planConfig?.name) {
      subscription.planConfigName = subscription.planConfig.name;
    }
  } else {
    subscription = {
      planName: 'PLAN_GRATUITO',
      productLimit: 25,
      planConfigName: 'PLAN GRATUITO',
      planExpiryDate: null,
      planIsActive: true,
      isCancelled: false,
      paymentProvider: 'free',
      autoRenew: false,
    };
  }
  return subscription;
}

function transformPrismaStoreToStoreData(storeRow: any, cleanSlug: string) {
  const baseSettings: StoreSettings = {
    id: storeRow.id,
    businessName: storeRow.businessName || cleanSlug,
    username: storeRow.username || cleanSlug,
    description: storeRow.description ?? '',
    category: storeRow.category ?? '',
    keywords: storeRow.keywords ?? '',
    country: storeRow.country ?? 'Perú',
    whatsappNumber: storeRow.whatsappNumber ?? '',
    isWhatsappVerified:
      storeRow.isWhatsappVerified !== undefined && storeRow.isWhatsappVerified !== null
        ? Boolean(storeRow.isWhatsappVerified)
        : Boolean(String(storeRow.whatsappNumber || '').trim()),
    personalPhone: storeRow.personalPhone ?? '',
    isPersonalPhoneVerified:
      storeRow.isPersonalPhoneVerified !== undefined && storeRow.isPersonalPhoneVerified !== null
        ? Boolean(storeRow.isPersonalPhoneVerified)
        : Boolean(String(storeRow.personalPhone || '').trim()),
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    isDisabled: storeRow.isDisabled ?? false,
    disabledReason: storeRow.disabledReason ?? '',
    suspensionReason: storeRow.suspensionReason ?? null,
    showMiWebModule: storeRow.showMiWebModule ?? true,
    moduleMayoristas: Boolean(storeRow.moduleMayoristas),
    moduleAsesores: Boolean(storeRow.moduleAsesores),
    notifySoundEnabled: storeRow.notifySoundEnabled !== undefined ? Boolean(storeRow.notifySoundEnabled) : true,
    notifyEmailNewOrder: storeRow.notifyEmailNewOrder !== undefined ? Boolean(storeRow.notifyEmailNewOrder) : true,
    notifyEmailLowStock: storeRow.notifyEmailLowStock !== undefined ? Boolean(storeRow.notifyEmailLowStock) : true,
    notifyEmailDailySummary: Boolean(storeRow.notifyEmailDailySummary),
    notifyRecipientEmails: Array.isArray(storeRow.notifyRecipientEmails) ? storeRow.notifyRecipientEmails : [],
    metricsConfigJson: storeRow.metricsConfigJson ?? null,
    lastSeenNewsAt: storeRow.lastSeenNewsAt ?? null,
    cajaAskName: storeRow.cajaAskName !== undefined ? Boolean(storeRow.cajaAskName) : true,
    cajaAskEmail: Boolean(storeRow.cajaAskEmail),
    cajaAskNote: Boolean(storeRow.cajaAskNote),
    hasBusinessHours: storeRow.hasBusinessHours ?? false,
    businessHoursTimezone: storeRow.businessHoursTimezone ?? 'America/Lima',
    businessHoursSchedule: normalizeBusinessHoursSchedule(storeRow.schedules),
    facebookPage: storeRow.facebookPage ?? '',
    instagramUser: storeRow.instagramUser ?? '',
    twitterUser: storeRow.twitterUser ?? '',
    tiktokUser: storeRow.tiktokUser ?? '',
    primaryColor: storeRow.primaryColor || '#1e5144',
    isDarkMode: storeRow.isDarkMode ?? false,
    hideDecimals: storeRow.hideDecimals ?? false,
    groupingMode: storeRow.groupingMode || 'fluida',
    layoutBlock: storeRow.layoutBlock || 'horizontal',
    logoUrl: storeRow.logoUrl || '',
    bannerUrl: storeRow.bannerUrl || '',
    mobileBannerUrl: storeRow.mobileBannerUrl || '',
    balance: storeRow.balance != null ? Number(storeRow.balance) : 0,
    minOrder: {
      general: storeRow.minOrderGeneral != null ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup != null ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery != null ? Number(storeRow.minOrderDelivery) : undefined,
    },
    targetAudience: storeRow.targetAudience ?? '',
    websiteUrl: storeRow.websiteUrl ?? '',
    lastPublishedAt: storeRow.lastPublishedAt ?? '',
    currency: storeRow.currency || 'PEN',
    shippingZones: mapRawShippingZones(storeRow.shippingZones),
    paymentConfig: mapRawPaymentConfig(storeRow.paymentConfig),
    webBuilderDraft: storeRow.webBuilderDraft || null,
    webBuilderPublished: storeRow.webBuilderPublished || null,
    categoriesFull: Array.isArray(storeRow.categories)
      ? storeRow.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx))
      : [],
    brandsFull: Array.isArray(storeRow.brands)
      ? storeRow.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx))
      : [],
    promotions: Array.isArray(storeRow.promotions) ? storeRow.promotions : [],
    currentUserAccessRole: storeRow.currentUserAccessRole || undefined,
    members: Array.isArray(storeRow.members) ? storeRow.members : undefined,
    mayaNumbers: Array.isArray(storeRow.mayaNumbers) ? storeRow.mayaNumbers : undefined,
    billingCards: Array.isArray(storeRow.billingCards) ? storeRow.billingCards : undefined,
    apiKeys: Array.isArray(storeRow.apiKeys) ? storeRow.apiKeys : undefined,
    integrations: Array.isArray(storeRow.integrations) ? storeRow.integrations : undefined,
    domains: Array.isArray(storeRow.domains) ? storeRow.domains : undefined,
    transactions: [],
    links: [],
  };

  const products: Product[] = mapRawProducts(storeRow.products || []);
  const categories: string[] = (storeRow.categories || []).map((c: any) => c.name);
  const transactions: BalanceTransaction[] = mapRawTransactions(storeRow.transactions || []);
  const orders: Order[] = (storeRow.orders || []).map(mapRawOrder);
  const visits: StoreVisit[] = mapRawVisits(storeRow.visits || []);

  const customers: StoreCustomer[] = Array.isArray(storeRow.customers)
    ? storeRow.customers.map((c: any) => ({
        id: String(c.id),
        storeId: c.storeId || storeRow.id,
        name: c.name || '',
        phone: c.phone || '',
        countryCode: c.countryCode || '+51',
        email: c.email || undefined,
        docType: c.docType || undefined,
        docNumber: c.docNumber || undefined,
        notes: c.notes || undefined,
        ordersCount: Number(c.ordersCount || 0),
        totalSpent: c.totalSpent != null ? Number(c.totalSpent) : 0,
        lastOrderAt: c.lastOrderAt || null,
        createdAt: c.createdAt || undefined,
      }))
    : [];

  const subscription = mapRawSubscription(storeRow.subscription);

  return {
    settings: baseSettings,
    products,
    categories,
    balance: baseSettings.balance ?? 0,
    transactions,
    orders,
    customers,
    visits,
    subscription,
    isLite: Boolean(storeRow.isLiteBootstrap),
  };
}

type LoadedStoreData = {
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  customers?: StoreCustomer[];
  visits?: StoreVisit[];
  subscription?: any;
  isLite?: boolean;
};

const inFlightStoreLoad = new Map<string, Promise<LoadedStoreData | null>>();
const inFlightStoreSectionsLoad = new Map<string, Promise<PartialStoreSectionsPayload | null>>();

export async function fetchStoreSections(
  slug: string,
  sections: StoreSectionKey[]
): Promise<PartialStoreSectionsPayload | null> {
  const cleanSlug = sanitizeSlug(slug);
  const uniqueSections = Array.from(new Set(sections)).sort();
  if (!cleanSlug || uniqueSections.length === 0) return null;

  const cacheKey = `${cleanSlug}:${uniqueSections.join(',')}`;
  const existing = inFlightStoreSectionsLoad.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<PartialStoreSectionsPayload | null> => {
    try {
      const authHeader = hasBrowserAuthHints() ? await getClientAuthHeader() : '';
      const res = await fetch(
        `/api/store/${encodeURIComponent(cleanSlug)}?sections=${encodeURIComponent(uniqueSections.join(','))}`,
        {
          credentials: 'include',
          cache: 'no-cache',
          headers: authHeader ? { Authorization: authHeader } : undefined,
        }
      );
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      if (!json?.success || !json.store) return null;

      const s = json.store as Record<string, any>;
      const hasCoreOrSettings = 'businessName' in s || 'schedules' in s;
      const out: PartialStoreSectionsPayload = {
        sections: Array.isArray(json.sections) ? (json.sections as StoreSectionKey[]) : uniqueSections,
        storeId: s.id ? String(s.id) : undefined,
        username: s.username ? String(s.username) : cleanSlug,
        ...(s.balance !== undefined && s.balance !== null ? { balance: Number(s.balance) } : {}),
        suspensionPatch: {
          isDisabled: Boolean(s.isDisabled),
          disabledReason: s.disabledReason ?? '',
          suspensionReason: s.suspensionReason ?? null,
        },
      };

      if (hasCoreOrSettings) {
        const mapped = transformPrismaStoreToStoreData(s, cleanSlug);
        out.settings = mapped.settings;
        if ('subscription' in s) out.subscription = mapped.subscription;
      } else if ('subscription' in s) {
        out.subscription = mapRawSubscription(s.subscription);
      }

      if ('shippingZones' in s) {
        out.shippingZones = mapRawShippingZones(s.shippingZones);
      }
      if ('paymentConfig' in s) {
        out.paymentConfig = mapRawPaymentConfig(s.paymentConfig);
      }
      if ('members' in s || 'mayaNumbers' in s || 'billingCards' in s || 'apiKeys' in s || 'integrations' in s) {
        out.workspacePatch = {
          ...(Array.isArray(s.members) ? { members: s.members } : {}),
          ...(Array.isArray(s.mayaNumbers) ? { mayaNumbers: s.mayaNumbers } : {}),
          ...(Array.isArray(s.billingCards) ? { billingCards: s.billingCards } : {}),
          ...(Array.isArray(s.apiKeys) ? { apiKeys: s.apiKeys } : {}),
          ...(Array.isArray(s.integrations) ? { integrations: s.integrations } : {}),
        };
      }
      if ('products' in s) {
        out.products = mapRawProducts(Array.isArray(s.products) ? s.products : []);
      }
      if ('categories' in s && Array.isArray(s.categories)) {
        out.categories = s.categories.map((c: any) => c.name);
        out.categoriesFull = s.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx));
      }
      if ('brands' in s && Array.isArray(s.brands)) {
        out.brandsFull = s.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx));
      }
      if ('orders' in s) {
        out.orders = (Array.isArray(s.orders) ? s.orders : []).map(mapRawOrder);
      }
      if ('visits' in s) {
        out.visits = mapRawVisits(Array.isArray(s.visits) ? s.visits : []);
      }
      if ('transactions' in s) {
        out.transactions = mapRawTransactions(Array.isArray(s.transactions) ? s.transactions : []);
      }
      if ('promotions' in s) {
        out.promotions = Array.isArray(s.promotions) ? s.promotions : [];
      }

      return out;
    } catch (err) {
      console.warn('Error en fetchStoreSections:', err);
      return null;
    }
  })().finally(() => {
    if (inFlightStoreSectionsLoad.get(cacheKey) === task) {
      inFlightStoreSectionsLoad.delete(cacheKey);
    }
  });

  inFlightStoreSectionsLoad.set(cacheKey, task);
  return task;
}

export interface PaginatedProductsResponse {
  products: Product[];
  categories?: string[];
  categoriesFull?: StoreSettings['categoriesFull'];
  brandsFull?: StoreSettings['brandsFull'];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
}

export async function fetchPaginatedProducts(
  slug: string,
  opts?: {
    limit?: number;
    cursor?: string | null;
    productId?: string | null;
    search?: string;
    category?: string;
    includeArchived?: boolean;
  }
): Promise<PaginatedProductsResponse | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;
  const params = new URLSearchParams();
  params.set('storeSlug', cleanSlug);
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.cursor) params.set('cursor', opts.cursor);
  if (opts?.productId) params.set('productId', opts.productId);
  if (opts?.search) params.set('search', opts.search);
  if (opts?.category) params.set('category', opts.category);
  if (opts?.includeArchived !== undefined) {
    params.set('includeArchived', opts.includeArchived ? 'true' : 'false');
  }

  try {
    const res = await fetchWithAuthRetry(`/api/products?${params.toString()}`, {
      method: 'GET',
      cache: 'no-cache',
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.success) return null;

    return {
      products: mapRawProducts(Array.isArray(json.products) ? json.products : []),
      ...(Array.isArray(json.categories)
        ? {
            categories: json.categories.map((c: any) => c.name),
            categoriesFull: json.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx)),
          }
        : {}),
      ...(Array.isArray(json.brands)
        ? {
            brandsFull: json.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx)),
          }
        : {}),
      nextCursor: json.nextCursor || null,
      hasMore: Boolean(json.hasMore),
      totalCount: typeof json.totalCount === 'number' ? json.totalCount : undefined,
    };
  } catch (err) {
    console.warn('Error en fetchPaginatedProducts:', err);
    return null;
  }
}

export interface PaginatedOrdersResponse {
  orders: Order[];
  nextCursor: string | null;
  hasMore: boolean;
}

export async function fetchPaginatedOrders(
  slug: string,
  opts?: {
    limit?: number;
    cursor?: string | null;
    workflowStage?: string;
    status?: string;
    search?: string;
  }
): Promise<PaginatedOrdersResponse | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;
  const params = new URLSearchParams();
  params.set('storeSlug', cleanSlug);
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.cursor) params.set('cursor', opts.cursor);
  if (opts?.workflowStage) params.set('workflowStage', opts.workflowStage);
  if (opts?.status) params.set('status', opts.status);
  if (opts?.search) params.set('search', opts.search);

  try {
    const res = await fetchWithAuthRetry(`/api/orders?${params.toString()}`, {
      method: 'GET',
      cache: 'no-cache',
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.success) return null;

    return {
      orders: (Array.isArray(json.orders) ? json.orders : []).map(mapRawOrder),
      nextCursor: json.nextCursor || null,
      hasMore: Boolean(json.hasMore),
    };
  } catch (err) {
    console.warn('Error en fetchPaginatedOrders:', err);
    return null;
  }
}

export async function loadStoreData(
  slug: string,
  options?: { forceFull?: boolean }
): Promise<LoadedStoreData | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;

  const cacheKey = `${cleanSlug}:${options?.forceFull ? 'full' : 'any'}`;
  const inFlight = inFlightStoreLoad.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      return await internalLoadStoreData(cleanSlug, options);
    } finally {
      inFlightStoreLoad.delete(cacheKey);
    }
  })();

  inFlightStoreLoad.set(cacheKey, promise);
  return promise;
}

async function internalLoadStoreData(
  cleanSlug: string,
  options?: { forceFull?: boolean }
): Promise<LoadedStoreData | null> {
  // 0. Reutilizar datos precargados del login o /api/auth/me (consumo único)
  const prefetched = prefetchedStoreCache.get(cleanSlug);
  if (prefetched && !(options?.forceFull && prefetched.rawStore?.isLiteBootstrap)) {
    prefetchedStoreCache.delete(cleanSlug);
    if (prefetched.expiresAt > Date.now() && prefetched.rawStore) {
      return transformPrismaStoreToStoreData(prefetched.rawStore, cleanSlug);
    }
  }

  // 1. Carga directa y fresca desde el backend que consulta PostgreSQL
  try {
    const authHeader = hasBrowserAuthHints() ? await getClientAuthHeader() : '';
    const apiRes = await fetch(`/api/store/${encodeURIComponent(cleanSlug)}`, {
      credentials: 'include',
      headers: authHeader ? { Authorization: authHeader } : undefined,
    });
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (data.success && data.store) {
        return transformPrismaStoreToStoreData(data.store, cleanSlug);
      }
    }
  } catch (apiErr) {
    console.warn('API /api/store/:slug no disponible; recurriendo a Supabase:', apiErr);
  }

  // 2. Consulta a Supabase si el endpoint del backend no responde
  let storeRow: any = null;
  try {
    const { data } = await supabase
      .from('stores')
      .select('*')
      .eq('username', cleanSlug)
      .maybeSingle();

    if (data) {
      storeRow = data;
    } else {
      const { data: pubData } = await supabase
        .from('public_stores')
        .select('*')
        .eq('username', cleanSlug)
        .maybeSingle();

      if (pubData) {
        storeRow = pubData;
      }
    }
  } catch (err) {
    console.warn('Conexión Supabase no disponible para lectura de stores.');
  }

  // Si la tienda no existe en la base de datos, retornar null (sin datos fantasma de localStorage)
  if (!storeRow) {
    return null;
  }

  const baseSettings: StoreSettings = {
    businessName: storeRow.businessName || cleanSlug,
    username: storeRow.username || cleanSlug,
    description: storeRow.description ?? '',
    category: storeRow.category ?? '',
    keywords: storeRow.keywords ?? '',
    country: storeRow.country ?? 'Perú',
    whatsappNumber: storeRow.whatsappNumber ?? '',
    isWhatsappVerified:
      storeRow.isWhatsappVerified !== undefined && storeRow.isWhatsappVerified !== null
        ? Boolean(storeRow.isWhatsappVerified)
        : Boolean(String(storeRow.whatsappNumber || '').trim()),
    personalPhone: storeRow.personalPhone ?? '',
    isPersonalPhoneVerified:
      storeRow.isPersonalPhoneVerified !== undefined && storeRow.isPersonalPhoneVerified !== null
        ? Boolean(storeRow.isPersonalPhoneVerified)
        : Boolean(String(storeRow.personalPhone || '').trim()),
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    isDisabled: storeRow.isDisabled ?? false,
    disabledReason: storeRow.disabledReason ?? '',
    suspensionReason: storeRow.suspensionReason ?? null,
    cajaAskName: storeRow.cajaAskName !== undefined ? Boolean(storeRow.cajaAskName) : true,
    cajaAskEmail: Boolean(storeRow.cajaAskEmail),
    cajaAskNote: Boolean(storeRow.cajaAskNote),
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
    groupingMode: storeRow.groupingMode || 'fluida',
    layoutBlock: storeRow.layoutBlock || 'horizontal',
    logoUrl: storeRow.logoUrl || '',
    bannerUrl: storeRow.bannerUrl || '',
    mobileBannerUrl: storeRow.mobileBannerUrl || '',
    balance: storeRow.balance != null ? Number(storeRow.balance) : 0,
    minOrder: {
      general: storeRow.minOrderGeneral != null ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup != null ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery != null ? Number(storeRow.minOrderDelivery) : undefined,
    },
    targetAudience: storeRow.targetAudience ?? '',
    websiteUrl: storeRow.websiteUrl ?? '',
    lastPublishedAt: storeRow.lastPublishedAt ?? '',
    shippingZones: [],
    transactions: [],
    links: [],
  };

  let resolvedSettings: StoreSettings = { ...baseSettings };
  let resolvedProducts: Product[] = [];
  let resolvedCategories: string[] = [];
  let resolvedTransactions: BalanceTransaction[] = [];
  let resolvedOrders: Order[] = [];
  let resolvedVisits: StoreVisit[] = [];
  let resolvedSubscription: any = null;

  try {
    if (storeRow) {
      const storeId = storeRow.id;

      const { data: prodsData } = await supabase
        .from('products')
        .select('*, category:categories(name), product_variants(*, product_variant_options(*)), product_skus(*, product_sku_wholesale_tiers(*)), product_wholesale_tiers(*)')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true })
        .order('createdAt', { ascending: true });

      if (prodsData && prodsData.length > 0) {
        resolvedProducts = prodsData.map((p: any) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          category: p.category?.name || '',
          description: p.description || '',
          imageUrl: (p.images && p.images[0]) || '',
          images: p.images || [],
          productType: p.productType || 'Disponible:',
          isAvailable: p.isAvailable ?? true,
          hasStock: p.hasStock ?? true,
          stockQuantity: p.stockQuantity ?? undefined,
          manageStock: p.manageStock ?? false,
          previousPrice: p.previousPrice !== null && p.previousPrice !== undefined ? Number(p.previousPrice) : undefined,
          isFeatured: p.isFeatured ?? false,
          badges: sanitizeProductBadges(p.badges),
          isArchived: p.isArchived ?? false,
          variants: (p.product_variants || []).map((v: any) => {
            const selType = (v.selectionType as 'una' | 'ilimitadas' | 'definir') || 'una';
            return {
              id: v.id,
              title: v.title,
              isRequired: v.isRequired ?? false,
              isCombinable: Boolean(v.isCombinable) && selType === 'una',
              selectionType: selType,
              minSelections: v.minSelections ?? undefined,
              maxSelections: v.maxSelections ?? undefined,
              options: (v.product_variant_options || []).map((opt: any) => {
                const manageStock =
                  opt.manageStock !== undefined
                    ? Boolean(opt.manageStock)
                    : Boolean(opt.hasStock) && typeof opt.stockQuantity === 'number';
                const hasStock = manageStock
                  ? typeof opt.stockQuantity === 'number'
                    ? opt.stockQuantity > 0
                    : opt.hasStock ?? true
                  : opt.hasStock ?? true;
                const optImages = resolveVariantOptionImages(opt);
                return {
                  id: opt.id,
                  name: opt.name,
                  price: Number(opt.price) || 0,
                  hasStock,
                  manageStock,
                  stockQuantity: opt.stockQuantity ?? undefined,
                  visible: opt.visible ?? true,
                  sku: opt.sku || undefined,
                  barcode: opt.barcode || undefined,
                  imageUrl: optImages[0] || undefined,
                  images: optImages,
                };
              }),
            };
          }),
          skus: Array.isArray(p.product_skus)
            ? p.product_skus.map((s: any, sIdx: number) => {
                const skuImgs = resolveVariantOptionImages(s);
                const manageStock =
                  s.manageStock !== undefined
                    ? Boolean(s.manageStock)
                    : Boolean(s.hasStock) && typeof s.stockQuantity === 'number';
                const stockQty =
                  manageStock && typeof s.stockQuantity === 'number' ? s.stockQuantity : undefined;
                const hasStock = manageStock
                  ? stockQty !== undefined
                    ? stockQty > 0
                    : s.hasStock ?? true
                  : s.hasStock ?? true;
                return {
                  id: String(s.id),
                  combinationKey: String(s.combinationKey || ''),
                  optionIds: Array.isArray(s.optionIds) ? s.optionIds.map(String) : [],
                  label: String(s.label || ''),
                  price: Number(s.price) || 0,
                  hasStock,
                  manageStock,
                  stockQuantity: stockQty,
                  visible: s.visible ?? true,
                  sku: s.sku || undefined,
                  barcode: s.barcode || undefined,
                  imageUrl: skuImgs[0] || undefined,
                  images: skuImgs,
                  sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : sIdx,
                  ...(Array.isArray(s.product_sku_wholesale_tiers)
                    ? { wholesaleTiers: toProductWholesaleTiers(s.product_sku_wholesale_tiers) }
                    : {}),
                };
              })
            : [],
          wholesaleMinQuantity:
            typeof p.wholesaleMinQuantity === 'number' && p.wholesaleMinQuantity >= 1
              ? p.wholesaleMinQuantity
              : 1,
          wholesaleStepQuantity:
            typeof p.wholesaleStepQuantity === 'number' && p.wholesaleStepQuantity >= 1
              ? Math.trunc(p.wholesaleStepQuantity)
              : 1,
          wholesaleMinMessage: p.wholesaleMinMessage || undefined,
          wholesaleSumVariants: p.wholesaleSumVariants !== false,
          wholesaleTiers: Array.isArray(p.product_wholesale_tiers)
            ? toProductWholesaleTiers(p.product_wholesale_tiers)
            : [],
          weight: p.weight || undefined,
          depth: p.depth || undefined,
          height: p.height || undefined,
          width: p.width || undefined,
          sku: p.sku || undefined,
          barcode: p.barcode || undefined,
          sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : undefined,
        }));
      }

      const { data: catsData } = await supabase
        .from('categories')
        .select('name')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (catsData && catsData.length > 0) {
        resolvedCategories = catsData.map((c: any) => c.name);
      }

      const { data: schedData } = await supabase
        .from('day_schedules')
        .select('*, time_ranges(*)')
        .eq('storeId', storeId);

      resolvedSettings.businessHoursSchedule = normalizeBusinessHoursSchedule(schedData);

      const [{ data: subData }, { data: plansRows }] = await Promise.all([
        supabase
          .from('subscriptions')
          .select('*')
          .eq('storeId', storeId)
          .maybeSingle(),
        supabase
          .from('plans')
          .select('id, planKey, name, productLimit')
          .order('sortOrder', { ascending: true }),
      ]);

      const planById = new Map<string, any>();
      const planByKey = new Map<string, any>();
      (plansRows || []).forEach((p: any) => {
        if (p?.id) planById.set(p.id, p);
        if (p?.planKey) planByKey.set(String(p.planKey).toLowerCase(), p);
      });
      const freePlanCfg = planByKey.get('gratuito');

      if (subData) {
        resolvedSubscription = { ...subData };
        const matchedFromId = resolvedSubscription.planConfigId
          ? planById.get(resolvedSubscription.planConfigId)
          : null;
        const derivedKey = String(
          matchedFromId?.planKey ||
            String(resolvedSubscription.planConfigId || 'plan_gratuito').replace(/^plan_/, '')
        ).toLowerCase();
        const isFree =
          derivedKey === 'gratuito' ||
          resolvedSubscription.isCancelled ||
          !resolvedSubscription.planIsActive;

        if (isFree) {
          resolvedSubscription.planName = 'PLAN_GRATUITO';
          resolvedSubscription.planKey = 'gratuito';
          resolvedSubscription.planExpiryDate = null;
          resolvedSubscription.planIsActive = true;
          resolvedSubscription.isCancelled = false;
          const freeLimit = freePlanCfg ? freePlanCfg.productLimit : 25;
          resolvedSubscription.productLimit = freeLimit;
          resolvedSubscription.planMaxProducts = freeLimit !== null && freeLimit !== undefined ? String(freeLimit) : 'Sin límite.';
          resolvedSubscription.planConfigName = freePlanCfg?.name || 'PLAN GRATUITO';
          resolvedSubscription.planConfigId = freePlanCfg?.id || resolvedSubscription.planConfigId || 'plan_gratuito';
        } else {
          const matchedCfg = matchedFromId || planByKey.get(derivedKey);
          resolvedSubscription.planKey = derivedKey;
          resolvedSubscription.planName = `PLAN_${derivedKey.toUpperCase()}`;
          if (matchedCfg) {
            resolvedSubscription.productLimit = matchedCfg.productLimit ?? null;
            resolvedSubscription.planConfigName = matchedCfg.name;
            resolvedSubscription.planMaxProducts = matchedCfg.productLimit !== null && matchedCfg.productLimit !== undefined
              ? String(matchedCfg.productLimit)
              : 'Sin límite.';
          }
        }
      } else {
        const freeLimit = freePlanCfg ? freePlanCfg.productLimit : 25;
        resolvedSubscription = {
          planName: 'PLAN_GRATUITO',
          planKey: 'gratuito',
          productLimit: freeLimit,
          planMaxProducts: freeLimit !== null && freeLimit !== undefined ? String(freeLimit) : 'Sin límite.',
          planConfigName: freePlanCfg?.name || 'PLAN GRATUITO',
          planConfigId: freePlanCfg?.id || 'plan_gratuito',
          planExpiryDate: null,
          planIsActive: true,
          isCancelled: false,
        };
      }

      const { data: txData } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: false });

      if (txData && txData.length > 0) {
        resolvedTransactions = txData.map((t: any) => {
          const isPureBonus = (t.title && /bienvenida/i.test(t.title)) || (t.id && /^tx[-_]bono/i.test(t.id)) || (t.bonusAmount && Number(t.bonusAmount) === Number(t.amount));
          const amountNum = Number(t.amount || 0);
          const bonusNum = (!isPureBonus && t.bonusAmount) ? Number(t.bonusAmount) : undefined;
          const totalCredit = isPureBonus ? (amountNum || Number(t.bonusAmount) || 0) : (amountNum + (bonusNum || 0));
          const txPlanCfg = t.planConfigId ? planById.get(t.planConfigId) : null;

          return {
            id: t.id,
            type: t.type,
            title: t.title,
            amount: amountNum,
            bonusAmount: bonusNum,
            totalCredit,
            date: t.createdAt ? new Date(t.createdAt).toLocaleString('es-PE') : new Date().toLocaleString('es-PE'),
            status: t.status,
            receiptUrl: t.receiptUrl || undefined,
            receiptName: t.receiptName || undefined,
            operationCode: t.operationCode || undefined,
            planName: txPlanCfg?.planKey ? `PLAN_${String(txPlanCfg.planKey).toUpperCase()}` : undefined,
            approvedAt: t.approvedAt || undefined,
          };
        });
      }

      const { data: ordersData } = await supabase
        .from('orders')
        .select('*, order_items(*), order_history(*)')
        .eq('storeId', storeId)
        .order('createdAt', { ascending: false });

      if (ordersData && ordersData.length > 0) {
        resolvedOrders = ordersData.map(mapRawOrder);
      }

      const { data: visitsData } = await supabase
        .from('store_visits')
        .select('id, visitedAt')
        .eq('storeId', storeId)
        .order('visitedAt', { ascending: false })
        .limit(10000);

      if (visitsData && visitsData.length > 0) {
        resolvedVisits = visitsData.map((v: any) => ({
          id: v.id,
          visitedAt: v.visitedAt,
        }));
      }

      resolvedProducts = cleanLegacyMockProducts(resolvedProducts);
      resolvedTransactions = cleanLegacyMockTransactions(resolvedTransactions);
      resolvedOrders = cleanLegacyMockOrders(resolvedOrders);

      resolvedSettings.businessHoursSchedule = normalizeBusinessHoursSchedule(resolvedSettings.businessHoursSchedule);
      if (!resolvedSettings.minOrder) {
        resolvedSettings.minOrder = JSON.parse(JSON.stringify(initialMinOrder));
      }

      try {
        const [
          { data: szData },
          { data: spcData },
          { data: smData },
        ] = await Promise.all([
          supabase
            .from('shipping_zones')
            .select(`
              id, name, isActive, regions, sortOrder,
              deliveryTypes:shipping_delivery_types (
                id, template, customName, isReady, costMode, fixedCost, minCost, maxCost,
                freeShippingFrom, carrierReference, deliveryDaysMode, otherSchedulesNote,
                pickupPointName, pickupAddress, pickupMapsUrl, pickupReadyValue, pickupReadyUnit,
                pickupCutoffTime, pickupPromiseText, pickupPromiseAuto, paymentAhead,
                paymentOnDelivery, allowPartialPayments, partialPaymentUnit, partialPaymentMin,
                requiredFields, customGuideField, additionalRules, sortOrder,
                deliverySchedules:shipping_schedule_promises ( id, from, to, promise, sortOrder ),
                pickupHours:shipping_pickup_day_schedules (
                  id, day, isOpen, sortOrder,
                  slots:shipping_pickup_time_slots ( id, open, close, sortOrder )
                )
              )
            `)
            .eq('storeId', storeId)
            .order('sortOrder', { ascending: true }),
          supabase
            .from('store_payment_configs')
            .select('*')
            .eq('storeId', storeId)
            .maybeSingle(),
          supabase
            .from('store_manual_payment_methods')
            .select('id, name, instructions, category, isActive, sortOrder')
            .eq('storeId', storeId)
            .order('sortOrder', { ascending: true }),
        ]);

        if (Array.isArray(szData) && szData.length > 0) {
          resolvedSettings.shippingZones = szData.map((z: any) => ({
            id: String(z.id),
            name: String(z.name || 'Zona'),
            isActive: z.isActive !== false,
            regions: Array.isArray(z.regions) ? z.regions : [],
            deliveryTypes: Array.isArray(z.deliveryTypes)
              ? [...z.deliveryTypes]
                  .sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                  .map((dt: any) =>
                    normalizeDeliveryTypeForClient({
                      ...dt,
                      deliverySchedules: Array.isArray(dt.deliverySchedules)
                        ? [...dt.deliverySchedules].sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                        : [],
                      pickupHours: Array.isArray(dt.pickupHours)
                        ? [...dt.pickupHours]
                            .sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                            .map((ph: any) => ({
                              day: ph.day,
                              isOpen: ph.isOpen !== false,
                              slots: Array.isArray(ph.slots)
                                ? [...ph.slots]
                                    .sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                                    .map((sl: any) => ({ id: sl.id, open: sl.open, close: sl.close }))
                                : [],
                            }))
                        : [],
                      requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields : [],
                    })
                  )
              : [],
          }));
        }

        if (spcData || (Array.isArray(smData) && smData.length > 0)) {
          const defaults = createDefaultPaymentPageConfig();
          resolvedSettings.paymentConfig = {
            ...defaults,
            ...(spcData || {}),
            qrImages: Array.isArray(spcData?.qrImages) ? spcData.qrImages : defaults.qrImages,
            manualMethods: Array.isArray(smData)
              ? smData.map((m: any) => ({
                  id: String(m.id),
                  name: String(m.name || ''),
                  instructions: String(m.instructions || ''),
                  category: (m.category || 'Otro') as any,
                  isActive: m.isActive !== false,
                  qrAttachmentEnabled: Boolean(m.qrAttachmentEnabled),
                  qrImages: Array.isArray(m.qrImages) ? m.qrImages : [],
                }))
              : defaults.manualMethods,
          };
        }
      } catch {}

      if (!resolvedSettings.paymentConfig) {
        resolvedSettings.paymentConfig = createDefaultPaymentPageConfig();
      }

      let resolvedCustomers: StoreCustomer[] = [];
      try {
        const { data: custData } = await supabase
          .from('store_customers')
          .select('*')
          .eq('storeId', storeId)
          .order('ordersCount', { ascending: false })
          .order('updatedAt', { ascending: false })
          .limit(500);
        if (custData && custData.length > 0) {
          resolvedCustomers = custData.map((c: any) => ({
            id: String(c.id),
            storeId: c.storeId || storeId,
            name: c.name || '',
            phone: c.phone || '',
            countryCode: c.countryCode || '+51',
            email: c.email || undefined,
            docType: c.docType || undefined,
            docNumber: c.docNumber || undefined,
            notes: c.notes || undefined,
            ordersCount: Number(c.ordersCount || 0),
            totalSpent: c.totalSpent != null ? Number(c.totalSpent) : 0,
            lastOrderAt: c.lastOrderAt || null,
            createdAt: c.createdAt || undefined,
          }));
        }
      } catch {}

      return {
        settings: resolvedSettings,
        products: resolvedProducts,
        categories: resolvedCategories,
        balance: resolvedSettings.balance ?? 0,
        transactions: resolvedTransactions,
        orders: resolvedOrders,
        customers: resolvedCustomers,
        visits: resolvedVisits,
        subscription: resolvedSubscription,
      };
    }
  } catch (err) {
    console.warn('Error procesando datos desde Supabase:', err);
  }

  return {
    settings: resolvedSettings,
    products: resolvedProducts,
    categories: resolvedCategories,
    balance: resolvedSettings.balance ?? 0,
    transactions: resolvedTransactions,
    orders: resolvedOrders,
    customers: [],
    visits: resolvedVisits,
    subscription: resolvedSubscription,
  };
}

// ----------------------------------------------------------------------------
// MUTACIONES Y SINCRONIZACIÓN EN TIEMPO REAL (SIN LOCALSTORAGE)
// ----------------------------------------------------------------------------

export interface SyncStoreSettingsResult {
  success: boolean;
  error?: string;
  newUsername?: string;
  isDisabled?: boolean;
  disabledReason?: string;
  suspensionReason?: string | null;
  updatedFields?: {
    store?: Partial<StoreSettings>;
    businessHoursSchedule?: DaySchedule[];
    shippingZones?: StoreSettings['shippingZones'];
    paymentConfig?: StoreSettings['paymentConfig'];
  };
}

const SETTINGS_SAVE_TIMEOUT_MS = 12_000;

export async function syncStoreSettingsToSupabase(
  username: string,
  updatedSettings: Partial<StoreSettings>,
  storeId?: string
): Promise<SyncStoreSettingsResult> {
  try {
    const currentSlug = username.toLowerCase().trim();
    const lookupSlug = (storeId || currentSlug).trim();
    let targetUsername = currentSlug;
    let payloadSettings = updatedSettings;

    if (updatedSettings.username !== undefined && updatedSettings.username.trim() !== '') {
      const nameCheck = validarNombre(updatedSettings.username);
      if (!nameCheck.valid) {
        return {
          success: false,
          error:
            nameCheck.error ||
            'El nombre de usuario no es válido. Debe contener solo letras, números o guiones (-).',
        };
      }

      if (nameCheck.normalized !== currentSlug) {
        targetUsername = nameCheck.normalized;
      }
      if (nameCheck.normalized !== updatedSettings.username) {
        payloadSettings = { ...updatedSettings, username: nameCheck.normalized };
      }
    }

    const doSaveRequest = async (authHeader: string): Promise<Response> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), SETTINGS_SAVE_TIMEOUT_MS);
      try {
        return await fetch('/api/store/settings', {
          method: 'POST',
          credentials: 'include',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Lidini-Client-Id': CLIENT_TAB_ID,
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          body: JSON.stringify({
            storeSlug: lookupSlug,
            settings: payloadSettings,
            originClientId: CLIENT_TAB_ID,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    let authHeader = await getClientAuthHeader();
    let srvRes = await doSaveRequest(authHeader);

    if (srvRes.status === 401) {
      const refreshed = await refreshClientSessionToken();
      if (refreshed && refreshed !== authHeader) {
        authHeader = refreshed;
        srvRes = await doSaveRequest(refreshed);
      }
    }

    const srvData = await srvRes.json().catch(() => null);
    if (srvRes.ok && srvData?.success) {
      const resolvedNext = (srvData.newUsername || targetUsername || '').toLowerCase().trim();
      if (resolvedNext !== currentSlug) {
        invalidateResolvedStoreCache(currentSlug);
        invalidateResolvedStoreCache(resolvedNext);
        if (storeId) invalidateResolvedStoreCache(storeId);
      }

      const rawUpdated = srvData.updatedFields as Record<string, any> | undefined;
      const mappedUpdatedFields: SyncStoreSettingsResult['updatedFields'] = rawUpdated
        ? {
            ...(rawUpdated.store && typeof rawUpdated.store === 'object'
              ? { store: rawUpdated.store }
              : {}),
            ...(Array.isArray(rawUpdated.businessHoursSchedule)
              ? {
                  businessHoursSchedule: normalizeBusinessHoursSchedule(
                    rawUpdated.businessHoursSchedule
                  ),
                }
              : {}),
            ...(Array.isArray(rawUpdated.shippingZones)
              ? { shippingZones: mapRawShippingZones(rawUpdated.shippingZones) }
              : {}),
            ...(rawUpdated.paymentConfig && typeof rawUpdated.paymentConfig === 'object'
              ? { paymentConfig: mapRawPaymentConfig(rawUpdated.paymentConfig) }
              : {}),
          }
        : undefined;

      return {
        success: true,
        newUsername: srvData.newUsername || targetUsername,
        ...(srvData.isDisabled !== undefined ? { isDisabled: Boolean(srvData.isDisabled) } : {}),
        ...(srvData.disabledReason !== undefined
          ? { disabledReason: String(srvData.disabledReason || '') }
          : {}),
        ...(srvData.suspensionReason !== undefined
          ? { suspensionReason: srvData.suspensionReason || null }
          : {}),
        ...(mappedUpdatedFields ? { updatedFields: mappedUpdatedFields } : {}),
      };
    }

    const serverErrorMsg =
      srvData?.error ||
      (srvRes.status >= 500
        ? `El servidor no pudo guardar los cambios (${srvRes.status}). Intenta nuevamente.`
        : `No se pudieron guardar los cambios (${srvRes.status}).`);
    return { success: false, error: serverErrorMsg };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(String(err?.message || ''));
    return {
      success: false,
      error: isAbort
        ? 'Tiempo de espera agotado al guardar los cambios. Verifica tu conexión e intenta nuevamente.'
        : err?.message || 'No se pudo conectar con el servidor para guardar. Intenta nuevamente.',
    };
  }
}

export async function resolveStoreRecord(slugOrUsername?: string): Promise<{ id: string; userId?: string; username: string; balance?: number } | null> {
  const clean = (slugOrUsername || '').toLowerCase().trim();
  const cacheStoreRecord = (rec: { id: string; userId?: string; username: string; balance?: number }) => {
    const entry = { record: rec, expiresAt: Date.now() + 5 * 60_000 };
    if (clean) resolvedStoreCache.set(clean, entry);
    if (rec.username) resolvedStoreCache.set(rec.username.toLowerCase(), entry);
    return rec;
  };

  if (clean) {
    const cached = resolvedStoreCache.get(clean);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.record;
    }
    const existingPromise = resolveStoreInFlight.get(clean);
    if (existingPromise) {
      return existingPromise;
    }
  }

  const run = (async () => {
    if (clean) {
      const sanitized = sanitizeSlug(clean);
      const { data: direct } = await supabase
        .from('stores')
        .select('id, userId, username, balance')
        .or(`username.eq.${clean},id.eq.${sanitized},id.eq.store_${sanitized}`)
        .limit(1)
        .maybeSingle();
      if (direct?.id) return cacheStoreRecord(direct);

      const { data: pubStore } = await supabase
        .from('public_stores')
        .select('id, username')
        .or(`username.eq.${clean},id.eq.${sanitized},id.eq.store_${sanitized}`)
        .limit(1)
        .maybeSingle();
      if (pubStore?.id) return cacheStoreRecord({ id: pubStore.id, username: pubStore.username });
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: byUser } = await supabase
          .from('stores')
          .select('id, userId, username, balance')
          .eq('userId', user.id)
          .maybeSingle();
        if (byUser?.id) return cacheStoreRecord(byUser);
      }
    } catch {}

    return null;
  })();

  if (clean) resolveStoreInFlight.set(clean, run);
  try {
    return await run;
  } finally {
    if (clean && resolveStoreInFlight.get(clean) === run) {
      resolveStoreInFlight.delete(clean);
    }
  }
}

// ----------------------------------------------------------------------------
// REFRESCO LIGERO DE SALDO + MOVIMIENTOS (1 sola llamada API en PostgreSQL)
// ----------------------------------------------------------------------------
const inFlightBalanceRefresh = new Map<
  string,
  Promise<{ storeId: string; balance: number; transactions: BalanceTransaction[] } | null>
>();

export async function refreshBalanceData(
  slug: string
): Promise<{ storeId: string; balance: number; transactions: BalanceTransaction[] } | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;

  const existing = inFlightBalanceRefresh.get(cleanSlug);
  if (existing) return existing;

  const task = (async () => {
    const mapTxList = (txData: any[]): BalanceTransaction[] => mapRawTransactions(txData);

    // 1. Ruta rápida vía servidor (1 RTT en PostgreSQL con caché de JWKS)
    try {
      let authHeader = await getClientAuthHeader();
      let res = await fetch(`/api/store/${encodeURIComponent(cleanSlug)}/balance`, {
        credentials: 'include',
        cache: 'no-cache',
        headers: {
          Accept: 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
      });
      if (res.status === 401) {
        const refreshed = await refreshClientSessionToken();
        if (refreshed && refreshed !== authHeader) {
          res = await fetch(`/api/store/${encodeURIComponent(cleanSlug)}/balance`, {
            credentials: 'include',
            cache: 'no-cache',
            headers: {
              Accept: 'application/json',
              Authorization: refreshed,
            },
          });
        }
      }
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success && json.storeId) {
          return {
            storeId: json.storeId,
            balance: Number(json.balance) || 0,
            transactions: mapTxList(json.transactions || []),
          };
        }
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        return null;
      }
    } catch {}

    // 2. Fallback directo a Supabase
    try {
      const store = await resolveStoreRecord(cleanSlug);
      if (!store?.id) return null;

      const [{ data: storeRow, error: storeErr }, { data: txData, error: txErr }] = await Promise.all([
        supabase.from('stores').select('balance').eq('id', store.id).maybeSingle(),
        supabase
          .from('balance_transactions')
          .select('*')
          .eq('storeId', store.id)
          .order('createdAt', { ascending: false }),
      ]);

      if (storeErr || txErr || !storeRow) return null;

      return { storeId: store.id, balance: Number(storeRow.balance) || 0, transactions: mapTxList(txData || []) };
    } catch (e) {
      console.warn('No se pudo refrescar el saldo:', e);
      return null;
    }
  })().finally(() => {
    if (inFlightBalanceRefresh.get(cleanSlug) === task) {
      inFlightBalanceRefresh.delete(cleanSlug);
    }
  });

  inFlightBalanceRefresh.set(cleanSlug, task);
  return task;
}

// ----------------------------------------------------------------------------
// PRODUCTOS: SINCRONIZACIÓN Y ELIMINACIÓN DIRECTA EN POSTGRESQL
// ----------------------------------------------------------------------------

export async function syncProductToSupabase(product: Product, storeSlug?: string): Promise<void> {
  if (!product || !product.id) {
    return;
  }

  let cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) {
    const session = getActiveSession();
    if (session?.slug) {
      cleanSlug = session.slug.toLowerCase().trim();
    }
  }

  // 1. Persistencia backend garantizada en PostgreSQL (Prisma)
  try {
    let authHeader = await getClientAuthHeader();
    let res = await fetch('/api/products/sync', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { 'Authorization': authHeader } : {}),
      },
      body: JSON.stringify({ product, storeSlug: cleanSlug }),
    });
    if (res.status === 401) {
      const refreshed = await refreshClientSessionToken();
      if (refreshed && refreshed !== authHeader) {
        authHeader = refreshed;
        res = await fetch('/api/products/sync', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': refreshed,
          },
          body: JSON.stringify({ product, storeSlug: cleanSlug }),
        });
      }
    }
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return; // Sincronización atómica exitosa y rápida en PostgreSQL
    }
    if (res.status >= 400 && res.status < 500 && json?.error) {
      throw new Error(json.error);
    }
    if (res.status === 500 && json?.error) {
      throw new Error(json.error);
    }
  } catch (apiErr: any) {
    if (apiErr instanceof Error && apiErr.message && !/fetch|network|timeout|abort/i.test(apiErr.message)) {
      throw apiErr;
    }
    console.warn('API /api/products/sync fallback a Supabase:', apiErr);
  }

  // 2. Persistencia complementaria vía Supabase client
  const store = await resolveStoreRecord(cleanSlug);
  if (!store?.id) {
    throw new Error('No se encontró la tienda para guardar el producto.');
  }

  const categoryName = (product.category || 'General').trim() || 'General';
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
    const newCatId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const { data: createdCat } = await supabase
      .from('categories')
      .upsert(
        {
          id: newCatId,
          storeId: store.id,
          name: categoryName,
        },
        { onConflict: 'storeId,name' }
      )
      .select('id')
      .maybeSingle();
    if (createdCat?.id) categoryId = createdCat.id;
  }

  const hasStk = product.hasStock ?? false;
  // Un producto con control de stock agotado (hasStock=false, manageStock=true) conserva su cantidad
  const tracksStock =
    product.manageStock !== undefined ? Boolean(product.manageStock) : hasStk;
  const isPromo = product.productType === 'Promocional:';

  const payload = {
    id: product.id,
    storeId: store.id,
    categoryId: categoryId,
    name: product.name,
    price: product.price,
    description: product.description || '',
    images: product.images || [],
    productType: product.productType || 'Disponible:',
    isAvailable: product.isAvailable,
    hasStock: hasStk,
    stockQuantity: tracksStock ? (product.stockQuantity ?? null) : null,
    manageStock: tracksStock ? (product.manageStock ?? false) : false,
    previousPrice:
      isPromo &&
      product.previousPrice !== undefined &&
      product.previousPrice !== null &&
      Number.isFinite(Number(product.previousPrice))
        ? Number(product.previousPrice)
        : null,
    isFeatured: Boolean(product.isFeatured),
    badges: sanitizeProductBadges(product.badges),
    isArchived: product.isArchived ?? false,
    weight: product.weight || null,
    depth: product.depth || null,
    height: product.height || null,
    width: product.width || null,
    sku: typeof product.sku === 'string' && product.sku.trim() ? product.sku.trim() : null,
    barcode: typeof product.barcode === 'string' && product.barcode.trim() ? product.barcode.trim() : null,
    wholesaleMinQuantity:
      typeof product.wholesaleMinQuantity === 'number' && product.wholesaleMinQuantity >= 1
        ? Math.trunc(product.wholesaleMinQuantity)
        : 1,
    wholesaleStepQuantity:
      typeof product.wholesaleStepQuantity === 'number' && product.wholesaleStepQuantity >= 1
        ? Math.trunc(product.wholesaleStepQuantity)
        : 1,
    wholesaleMinMessage:
      typeof product.wholesaleMinMessage === 'string' && product.wholesaleMinMessage.trim()
        ? product.wholesaleMinMessage.trim()
        : null,
    wholesaleSumVariants: product.wholesaleSumVariants !== false,
    updatedAt: new Date().toISOString(),
  };

  // Si el producto ya existe en Supabase, hacemos update directo para no disparar triggers de INSERT
  const { data: existingProd } = await supabase
    .from('products')
    .select('id')
    .eq('id', product.id)
    .maybeSingle();

  if (existingProd?.id) {
    const { error: updErr } = await supabase
      .from('products')
      .update(payload)
      .eq('id', product.id);
    if (updErr) {
      throw new Error(updErr.message || 'No se pudo actualizar el producto en la base de datos.');
    }
  } else {
    const { error: insErr } = await supabase
      .from('products')
      .insert(payload);
    if (insErr) {
      throw new Error(insErr.message || 'No se pudo registrar el producto en la base de datos.');
    }
  }

  await cleanupEmptyCategoriesInSupabase(store.id);

  if (product.variants && Array.isArray(product.variants) && product.variants.length > 0) {
    const nowTs = Date.now();
    await Promise.all(
      product.variants.map(async (v, vIdx) => {
        const vId = v.id || `var_${nowTs}_${vIdx}`;
        const selType = v.selectionType || 'una';
        const { error: vErr } = await supabase.from('product_variants').upsert({
          id: vId,
          productId: product.id,
          title: v.title,
          isRequired: v.isRequired ?? false,
          isCombinable: Boolean(v.isCombinable) && selType === 'una',
          selectionType: selType,
          minSelections: v.minSelections ?? null,
          maxSelections: v.maxSelections ?? null,
          sortOrder: vIdx,
        });
        if (vErr) console.warn('Error guardando variante:', vErr.message);

        if (v.options && Array.isArray(v.options) && v.options.length > 0) {
          await Promise.all(
            v.options.map((opt, oIdx) => {
              const optId = opt.id || `opt_${nowTs}_${vIdx}_${oIdx}`;
              const tracksOptStock = Boolean(opt.manageStock ?? (opt.hasStock && typeof opt.stockQuantity === 'number'));
              const optQty = tracksOptStock && typeof opt.stockQuantity === 'number' ? opt.stockQuantity : null;
              const optImages = resolveVariantOptionImages(opt);
              return supabase.from('product_variant_options').upsert({
                id: optId,
                variantId: vId,
                name: opt.name,
                price: opt.price || 0,
                manageStock: tracksOptStock,
                hasStock: tracksOptStock ? (optQty !== null ? optQty > 0 : true) : true,
                stockQuantity: optQty,
                visible: opt.visible ?? true,
                sku: typeof opt.sku === 'string' && opt.sku.trim() ? opt.sku.trim() : null,
                barcode: typeof opt.barcode === 'string' && opt.barcode.trim() ? opt.barcode.trim() : null,
                imageUrl: optImages[0] || null,
                images: optImages,
                sortOrder: oIdx,
              });
            })
          );
        }
      })
    );
  }
  await supabase.from('product_skus').delete().eq('productId', product.id);
  if (Array.isArray(product.skus) && product.skus.length > 0) {
    const skuRowsToInsert = product.skus.map((s, sIdx) => {
      const tracksSku = Boolean(s.manageStock);
      const skuQty = tracksSku && typeof s.stockQuantity === 'number' ? s.stockQuantity : null;
      const skuImgs = resolveVariantOptionImages(s);
      const optIds = Array.isArray(s.optionIds) ? s.optionIds.map(String) : [];
      return {
        id: s.id || `sku_${Date.now()}_${sIdx}`,
        productId: product.id,
        combinationKey: s.combinationKey || buildSkuCombinationKey(optIds),
        optionIds: optIds,
        label: s.label || '',
        price: Math.max(0, Number(s.price) || 0),
        manageStock: tracksSku,
        hasStock: tracksSku ? (skuQty !== null ? skuQty > 0 : s.hasStock ?? true) : true,
        stockQuantity: skuQty,
        visible: s.visible ?? true,
        sku: typeof s.sku === 'string' && s.sku.trim() ? s.sku.trim() : null,
        barcode: typeof s.barcode === 'string' && s.barcode.trim() ? s.barcode.trim() : null,
        imageUrl: skuImgs[0] || null,
        images: skuImgs,
        sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : sIdx,
      };
    });
    await supabase.from('product_skus').insert(skuRowsToInsert);

    const skuTierRows = product.skus.flatMap((s, sIdx) => {
      const resolvedSkuId = skuRowsToInsert[sIdx]?.id;
      if (!resolvedSkuId || !Array.isArray(s.wholesaleTiers) || s.wholesaleTiers.length === 0) {
        return [];
      }
      return normalizeWholesaleTierList(s.wholesaleTiers).map((t, tIdx) => ({
        id: t.id || `swt_${Date.now()}_${sIdx}_${tIdx}`,
        productSkuId: resolvedSkuId,
        minQuantity: Math.max(2, Math.trunc(Number(t.minQuantity) || 2)),
        discountType: normalizeWholesaleDiscountType(t.discountType),
        unitPrice:
          t.discountType === 'percent' ? 0 : Math.max(0, Number(t.unitPrice) || 0),
        discountPercent:
          t.discountType === 'percent' && t.discountPercent != null
            ? Number(t.discountPercent)
            : null,
        sortOrder: tIdx,
        updatedAt: new Date().toISOString(),
      }));
    });
    if (skuTierRows.length > 0) {
      await supabase.from('product_sku_wholesale_tiers').insert(skuTierRows);
    }
  }
  if (Array.isArray(product.wholesaleTiers)) {
    await supabase.from('product_wholesale_tiers').delete().eq('productId', product.id);
    if (product.wholesaleTiers.length > 0) {
      await supabase.from('product_wholesale_tiers').insert(
        normalizeWholesaleTierList(product.wholesaleTiers).map((t, idx) => ({
          id: t.id || `wt_${Date.now()}_${idx}`,
          productId: product.id,
          minQuantity: Math.max(2, Math.trunc(Number(t.minQuantity) || 2)),
          discountType: normalizeWholesaleDiscountType(t.discountType),
          unitPrice:
            t.discountType === 'percent' ? 0 : Math.max(0, Number(t.unitPrice) || 0),
          discountPercent:
            t.discountType === 'percent' && t.discountPercent != null
              ? Number(t.discountPercent)
              : null,
          sortOrder: idx,
          updatedAt: new Date().toISOString(),
        }))
      );
    }
  }
}

export async function syncProductsBulkToSupabase(products: Product[], storeSlug?: string): Promise<void> {
  const valid = (products || []).filter((p) => p && p.id);
  if (valid.length === 0) return;

  if (valid.length === 1) {
    return syncProductToSupabase(valid[0], storeSlug);
  }

  let cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) {
    const session = getActiveSession();
    if (session?.slug) {
      cleanSlug = session.slug.toLowerCase().trim();
    }
  }

  const hasVariants = valid.some(
    (p) =>
      (Array.isArray(p.variants) && p.variants.length > 0) ||
      (Array.isArray(p.skus) && p.skus.length > 0)
  );
  if (!hasVariants && cleanSlug) {
    try {
      let authHeader = await getClientAuthHeader();
      let res = await fetch('/api/products/bulk-sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        body: JSON.stringify({ products: valid, storeSlug: cleanSlug }),
      });
      if (res.status === 401) {
        const refreshed = await refreshClientSessionToken();
        if (refreshed && refreshed !== authHeader) {
          authHeader = refreshed;
          res = await fetch('/api/products/bulk-sync', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: refreshed,
            },
            body: JSON.stringify({ products: valid, storeSlug: cleanSlug }),
          });
        }
      }
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return;
      }
      if (res.status >= 400 && res.status < 500 && json?.error) {
        throw new Error(json.error);
      }
      if (res.status === 500 && json?.error) {
        throw new Error(json.error);
      }
    } catch (apiErr: any) {
      if (apiErr instanceof Error && apiErr.message && !/fetch|network|timeout|abort/i.test(apiErr.message)) {
        throw apiErr;
      }
      console.warn('API /api/products/bulk-sync fallback:', apiErr);
    }
  }

  await Promise.all(valid.map((p) => syncProductToSupabase(p, cleanSlug)));
}

export async function deleteProductFromSupabase(
  productId: string,
  storeSlug?: string
): Promise<{ success: boolean; mediaCleanedOnServer?: boolean; error?: string }> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();

  try {
    const res = await fetchWithAuthRetry('/api/products/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, storeSlug: cleanSlug }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true, mediaCleanedOnServer: true };
    }
    if (res.status >= 400 && json?.error) {
      return { success: false, error: json.error };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al eliminar el producto.`,
    };
  } catch (apiErr: any) {
    return {
      success: false,
      error: apiErr?.message || 'Error de conexión al eliminar el producto.',
    };
  }
}

export async function deleteProductsBulkFromSupabase(
  productIds: string[],
  storeSlug?: string
): Promise<{ success: boolean; deletedCount?: number; mediaCleanedOnServer?: boolean; error?: string }> {
  const uniqueIds = Array.from(new Set(productIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { success: true, deletedCount: 0, mediaCleanedOnServer: true };
  }
  const cleanSlug = (storeSlug || '').toLowerCase().trim();

  try {
    const res = await fetchWithAuthRetry('/api/products/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productIds: uniqueIds, storeSlug: cleanSlug }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        deletedCount: Number(json.deletedCount ?? uniqueIds.length),
        mediaCleanedOnServer: Boolean(json.mediaCleanedOnServer ?? true),
      };
    }
    if (res.status >= 400 && json?.error) {
      return { success: false, error: json.error };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al eliminar los productos.`,
    };
  } catch (apiErr: any) {
    return {
      success: false,
      error: apiErr?.message || 'Error de conexión al eliminar los productos.',
    };
  }
}

export async function cancelAndDowngradeToFreePlan(
  storeSlug: string
): Promise<{ success: boolean; error?: string; subscription?: any }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    const res = await fetchWithAuthRetry('/api/plans/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return { success: true, subscription: json.subscription };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo dar de baja el plan en el servidor.',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al dar de baja el plan.' };
  }
}

export async function syncStoreProductLimits(storeSlug: string): Promise<any> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    const res = await fetchWithAuthRetry('/api/store/sync-limits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success) return json.result ?? null;
    }
    return null;
  } catch (e) {
    console.warn('Error en syncStoreProductLimits:', e);
    return null;
  }
}

export async function addCategoryToSupabase(
  categoryName: string,
  storeSlug: string
): Promise<CategoryUpdateResult> {
  return createCategoryWithMetaToSupabase({ storeSlug, name: categoryName });
}

export async function createCategoryWithMetaToSupabase(params: {
  storeSlug: string;
  name: string;
  parentId?: string | null;
  imageUrl?: string | null;
}): Promise<CategoryUpdateResult> {
  const cleanCat = (params.name || '').trim();
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  if (!cleanSlug || !cleanCat) {
    return { success: false, error: 'Nombre de categoría inválido.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        name: cleanCat,
        ...(params.parentId !== undefined ? { parentId: params.parentId } : {}),
        ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        category: json.category ? mapRawCategoryItem(json.category, 0) : null,
        categories: Array.isArray(json.categories)
          ? json.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al crear la categoría.`,
    };
  } catch (err: any) {
    console.warn('Error creando categoría en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al crear la categoría.',
    };
  }
}

async function cleanupEmptyCategoriesInSupabase(_storeId: string): Promise<void> {
  // No-op: las categorías padre y subcategorías explícitas se conservan aunque queden vacías.
}

export async function syncCategoryRenameToSupabase(
  oldName: string,
  newName: string,
  storeSlug: string
): Promise<{ success: boolean; error?: string }> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  const cleanSlug = storeSlug.toLowerCase().trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) {
    return { success: true };
  }

  try {
    const res = await fetchWithAuthRetry('/api/categories/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug, oldName: cleanOld, newName: cleanNew }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return { success: true };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al renombrar la categoría.`,
    };
  } catch (err: any) {
    console.warn('Error renombrando categoría en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al renombrar la categoría.',
    };
  }
}

export interface CategoryUpdateResult {
  success: boolean;
  category?: StoreCategoryItem | null;
  categories?: StoreCategoryItem[];
  error?: string;
}

export async function syncCategoryUpdateToSupabase(params: {
  storeSlug: string;
  categoryId?: string | null;
  oldName: string;
  newName?: string;
  imageUrl?: string | null;
  parentId?: string | null;
}): Promise<CategoryUpdateResult> {
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  const cleanOld = (params.oldName || '').trim();
  const cleanNew = typeof params.newName === 'string' ? params.newName.trim() : undefined;
  if (!cleanSlug || !cleanOld) {
    return { success: false, error: 'Datos de categoría inválidos.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/categories/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        ...(params.categoryId ? { categoryId: params.categoryId } : {}),
        oldName: cleanOld,
        ...(cleanNew !== undefined ? { newName: cleanNew } : {}),
        ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
        ...(params.parentId !== undefined ? { parentId: params.parentId } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        category: json.category ? mapRawCategoryItem(json.category, 0) : null,
        categories: Array.isArray(json.categories)
          ? json.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al actualizar la categoría.`,
    };
  } catch (err: any) {
    console.warn('Error actualizando categoría en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al actualizar la categoría.',
    };
  }
}

export interface CategoryDeleteResult {
  success: boolean;
  deletedId?: string;
  deletedName?: string;
  categories?: StoreCategoryItem[];
  error?: string;
}

export async function deleteCategoryFromSupabase(params: {
  storeSlug: string;
  categoryId?: string | null;
  name?: string | null;
}): Promise<CategoryDeleteResult> {
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  const cleanId = params.categoryId ? String(params.categoryId).trim() : undefined;
  const cleanName = params.name ? String(params.name).trim() : undefined;
  if (!cleanSlug || (!cleanId && !cleanName)) {
    return { success: false, error: 'Datos de categoría inválidos.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/categories/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        ...(cleanId ? { categoryId: cleanId } : {}),
        ...(cleanName ? { name: cleanName } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        deletedId: json.deletedId ? String(json.deletedId) : cleanId,
        deletedName: json.deletedName ? String(json.deletedName) : cleanName,
        categories: Array.isArray(json.categories)
          ? json.categories.map((c: any, idx: number) => mapRawCategoryItem(c, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al eliminar la categoría.`,
    };
  } catch (err: any) {
    console.warn('Error eliminando categoría en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al eliminar la categoría.',
    };
  }
}

export interface BrandUpdateResult {
  success: boolean;
  brand?: StoreBrandItem | null;
  brands?: StoreBrandItem[];
  error?: string;
}

export async function createBrandWithMetaToSupabase(params: {
  storeSlug: string;
  name: string;
  imageUrl?: string | null;
}): Promise<BrandUpdateResult> {
  const cleanBrand = (params.name || '').trim();
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  if (!cleanSlug || !cleanBrand) {
    return { success: false, error: 'Nombre de marca inválido.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/brands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        name: cleanBrand,
        ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        brand: json.brand ? mapRawBrandItem(json.brand, 0) : null,
        brands: Array.isArray(json.brands)
          ? json.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al crear la marca.`,
    };
  } catch (err: any) {
    console.warn('Error creando marca en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al crear la marca.',
    };
  }
}

export async function syncBrandUpdateToSupabase(params: {
  storeSlug: string;
  brandId?: string | null;
  oldName: string;
  newName?: string;
  imageUrl?: string | null;
}): Promise<BrandUpdateResult> {
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  const cleanOld = (params.oldName || '').trim();
  const cleanNew = typeof params.newName === 'string' ? params.newName.trim() : undefined;
  if (!cleanSlug || !cleanOld) {
    return { success: false, error: 'Datos de marca inválidos.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/brands/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        ...(params.brandId ? { brandId: params.brandId } : {}),
        oldName: cleanOld,
        ...(cleanNew !== undefined ? { newName: cleanNew } : {}),
        ...(params.imageUrl !== undefined ? { imageUrl: params.imageUrl } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        brand: json.brand ? mapRawBrandItem(json.brand, 0) : null,
        brands: Array.isArray(json.brands)
          ? json.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al actualizar la marca.`,
    };
  } catch (err: any) {
    console.warn('Error actualizando marca en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al actualizar la marca.',
    };
  }
}

export interface BrandDeleteResult {
  success: boolean;
  deletedId?: string;
  deletedName?: string;
  brands?: StoreBrandItem[];
  error?: string;
}

export async function deleteBrandFromSupabase(params: {
  storeSlug: string;
  brandId?: string | null;
  name?: string | null;
}): Promise<BrandDeleteResult> {
  const cleanSlug = (params.storeSlug || getActiveSession()?.slug || '').toLowerCase().trim();
  const cleanId = params.brandId ? String(params.brandId).trim() : undefined;
  const cleanName = params.name ? String(params.name).trim() : undefined;
  if (!cleanSlug || (!cleanId && !cleanName)) {
    return { success: false, error: 'Datos de marca inválidos.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/brands/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        ...(cleanId ? { brandId: cleanId } : {}),
        ...(cleanName ? { name: cleanName } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        deletedId: json.deletedId ? String(json.deletedId) : cleanId,
        deletedName: json.deletedName ? String(json.deletedName) : cleanName,
        brands: Array.isArray(json.brands)
          ? json.brands.map((b: any, idx: number) => mapRawBrandItem(b, idx))
          : undefined,
      };
    }
    return {
      success: false,
      error: json?.error || `Error ${res.status} al eliminar la marca.`,
    };
  } catch (err: any) {
    console.warn('Error eliminando marca en el servidor:', err);
    return {
      success: false,
      error: err?.message || 'Error de conexión al eliminar la marca.',
    };
  }
}

export async function syncCatalogOrderToSupabase(
  orderedCategories: string[],
  orderedProducts: Product[],
  storeSlug?: string
): Promise<boolean> {
  let cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) {
    const session = getActiveSession();
    if (session?.slug) {
      cleanSlug = session.slug.toLowerCase().trim();
    }
  }
  if (!cleanSlug) return false;

  const prodPayload = orderedProducts.map((p, idx) => ({
    id: p.id,
    category: (p.category || 'General').trim() || 'General',
    sortOrder: idx,
  }));

  try {
    const res = await fetchWithAuthRetry('/api/catalog/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        categories: orderedCategories,
        products: prodPayload,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return true;
    }
    return false;
  } catch (apiErr) {
    console.warn('Error en API /api/catalog/reorder:', apiErr);
    return false;
  }
}

const mapStatusToFallbackWorkflowStage = (s: OrderStatus): OrderWorkflowStage => {
  switch (s) {
    case 'Pendiente':
      return 'en_validacion';
    case 'Confirmado':
    case 'Cobrado':
      return 'en_preparacion';
    case 'Enviado':
      return 'enviado';
    case 'Entregado':
      return 'entregado';
    case 'Cancelado':
      return 'cancelado';
    case 'Rechazado':
      return 'rechazado';
    case 'Histórico':
      return 'finalizado';
    default:
      return 'en_validacion';
  }
};

/**
 * Cambia el estado. El stock lo descuenta/devuelve el trigger orders_after_status_stock
 * en la base de datos según workflowStage/status.
 */
export async function updateOrderStatusInSupabase(orderId: string, status: OrderStatus, _storeSlug?: string): Promise<boolean> {
  // 1. Intento rápido vía API AJAX del backend (atómico en PostgreSQL)
  try {
    const res = await fetchWithAuthRetry('/api/orders/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status, workflowStage: mapStatusToFallbackWorkflowStage(status) }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success) return true;
    }
  } catch {}

  // 2. Fallback complementario directo a Supabase
  try {
    const { error } = await supabase
      .from('orders')
      .update({
        status: orderStatusToDb(status),
        workflowStage: mapStatusToFallbackWorkflowStage(status),
      })
      .eq('id', orderId);
    if (error) {
      console.warn('No se pudo actualizar el estado del pedido:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error actualizando estado del pedido en Supabase:', err);
    return false;
  }
}

export async function updateOrderStatusInBackend(
  orderId: string,
  payload: {
    status?: OrderStatus;
    workflowStage?: OrderWorkflowStage;
    rejectionReason?: string;
    rejectionComment?: string;
    actor?: string;
  }
): Promise<{ success: boolean; order?: Order; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/orders/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, ...payload }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        order: json.order ? mapRawOrder(json.order) : undefined,
      };
    }
    return { success: false, error: json?.error || 'No se pudo actualizar el estado del pedido' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

export async function bulkUpdateOrderStatusInBackend(
  orderIds: string[],
  payload: {
    status?: OrderStatus;
    workflowStage?: OrderWorkflowStage;
    rejectionReason?: string;
    rejectionComment?: string;
    actor?: string;
  }
): Promise<{ success: boolean; orders?: Order[]; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/orders/bulk-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds, ...payload }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        orders: Array.isArray(json.orders) ? json.orders.map(mapRawOrder) : undefined,
      };
    }
    return { success: false, error: json?.error || 'No se pudieron actualizar los pedidos seleccionados' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

export async function patchOrderInBackend(
  orderId: string,
  payload: Record<string, any>
): Promise<{ success: boolean; order?: Order; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.order) {
      return { success: true, order: mapRawOrder(json.order) };
    }
    return { success: false, error: json?.error || 'No se pudo actualizar el pedido' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

export async function deleteOrderFromSupabase(
  orderId: string,
  _storeSlug?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/orders/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return { success: true };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo eliminar el pedido',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión al eliminar el pedido' };
  }
}

export async function createOrderInSupabase(
  order: Order,
  storeSlug: string
): Promise<{ success: boolean; order?: Order; error?: string }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    const authHeader = hasBrowserAuthHints() ? await getClientAuthHeader() : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;

    const res = await fetch('/api/orders', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        id: order.id,
        orderNumber: order.orderNumber || undefined,
        storeSlug: cleanSlug,
        amount: order.amount,
        currency: order.currency || 'PEN',
        status: order.status || 'Pendiente',
        workflowStage: order.workflowStage || undefined,
        paymentCondition: order.paymentCondition || undefined,
        pendingPaymentAmount: order.pendingPaymentAmount ?? undefined,
        paidAmount: order.paidAmount ?? undefined,
        salesChannel: order.salesChannel || undefined,
        orderOrigin: order.orderOrigin || undefined,
        isTestOrder: Boolean(order.isTestOrder),
        customerId: order.customerId || undefined,
        customerName: order.customerName || null,
        customerPhone: order.customerPhone || null,
        customerEmail: order.customerEmail || null,
        customerDocType: order.customerDocType || null,
        customerDocNumber: order.customerDocNumber || null,
        paymentMethod: order.paymentMethod || null,
        deliveryMethod: order.deliveryMethod || null,
        shippingCarrier: order.shippingCarrier || null,
        shippingCost: order.shippingCost ?? undefined,
        shippingAddress: order.shippingAddress || null,
        shippingDistrict: order.shippingDistrict || null,
        shippingCity: order.shippingCity || null,
        shippingRegion: order.shippingRegion || null,
        deliveryInstructions: order.deliveryInstructions || null,
        billingType: order.billingType || null,
        billingCountry: order.billingCountry || null,
        billingName: order.billingName || null,
        billingDocType: order.billingDocType || null,
        billingDocNumber: order.billingDocNumber || null,
        promotionId: order.promotionId || null,
        promotionName: order.promotionName || null,
        discountAmount: order.discountAmount ?? undefined,
        notes: order.notes || null,
        additionalFieldValues: order.additionalFieldValues || null,
        items: order.items || [],
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        order: json.order ? mapRawOrder(json.order) : order,
      };
    }
    return { success: false, error: json?.error || 'Error validando o guardando el pedido' };
  } catch (err: any) {
    console.warn('Error creando pedido en el servidor:', err);
    return { success: false, error: err?.message || 'Error de conexión creando pedido' };
  }
}

export async function addBalanceTransactionToSupabase(
  tx: BalanceTransaction,
  storeSlug: string
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    try {
      const res = await fetchWithAuthRetry('/api/balance/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, transaction: tx }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return { success: true };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        return {
          success: false,
          error: json?.error || 'No se pudo registrar el movimiento de saldo.',
        };
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) {
      return { success: false, error: 'No se encontró la tienda para registrar el movimiento.' };
    }

    const { error } = await supabase.from('balance_transactions').insert({
      id: tx.id,
      storeId: store.id,
      type: tx.type,
      title: tx.title,
      amount: tx.amount,
      bonusAmount: tx.bonusAmount || null,
      status: tx.status,
      receiptUrl: tx.receiptUrl || null,
      receiptName: tx.receiptName || null,
      operationCode: tx.operationCode || null,
      planConfigId: tx.planName
        ? `plan_${String(tx.planName).toLowerCase().replace(/^plan_/, '')}`
        : null,
      approvedAt: tx.approvedAt || null,
    });
    if (error) {
      return { success: false, error: error.message || 'No se pudo registrar la transacción.' };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Error registrando transacción en Supabase:', err);
    return { success: false, error: err?.message || 'Error al registrar la transacción.' };
  }
}

export async function atomicPayPlanWithBalance(
  username: string,
  amountPEN: number,
  planName: string,
  billingCycle: 'mensual' | 'trimestral' | 'anual',
  expiryDateStr?: string
): Promise<{ success: boolean; newBalance?: number; error?: string; txId?: string; expiryDate?: string }> {
  const cleanSlug = username.toLowerCase().trim();
  const txId = 'TX-' + Date.now();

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
    const res = await fetchWithAuthRetry('/api/plans/pay-balance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        amountPEN,
        planName,
        billingCycle,
        expiryDateIso: calculatedExpiryIso,
        txId,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        newBalance: Number(json.newBalance),
        txId: json.txId || txId,
        expiryDate: json.expiryDate || calculatedExpiryIso,
      };
    }
    return {
      success: false,
      error: json?.error || 'Error al procesar el pago del plan en el servidor.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al procesar el cobro.',
    };
  }
}

export interface SubscriptionPaymentItem {
  id: string;
  planKey: string;
  planName: string;
  billingCycle: 'mensual' | 'trimestral' | 'anual';
  provider: string;
  externalReference: string;
  mpPreapprovalId?: string | null;
  mpAuthorizedPaymentId?: string | null;
  amount: number;
  currency: string;
  status: string;
  statusDetail?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

export interface StoreSubscriptionDetailsDTO {
  subscription: any;
  payments: SubscriptionPaymentItem[];
  mpSubscriptionsEnabled: boolean;
  mpEnvironment: 'production' | 'sandbox';
}

export async function fetchSubscriptionDetails(
  storeSlug: string
): Promise<StoreSubscriptionDetailsDTO | null> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return null;
  try {
    const res = await fetchWithAuthRetry(
      `/api/plans/subscription-details?storeSlug=${encodeURIComponent(cleanSlug)}`
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success) {
        return {
          subscription: json.subscription,
          payments: Array.isArray(json.payments) ? json.payments : [],
          mpSubscriptionsEnabled: Boolean(json.mpSubscriptionsEnabled),
          mpEnvironment: json.mpEnvironment === 'sandbox' ? 'sandbox' : 'production',
        };
      }
    }
  } catch (err) {
    console.warn('Error fetching subscription details:', err);
  }
  return null;
}

export async function createMercadoPagoSubscriptionCheckout(params: {
  storeSlug: string;
  planName: string;
  billingCycle: 'mensual' | 'trimestral' | 'anual';
}): Promise<{
  success: boolean;
  initPoint?: string;
  preapprovalId?: string;
  externalReference?: string;
  environment?: 'production' | 'sandbox';
  error?: string;
}> {
  const cleanSlug = (params.storeSlug || '').toLowerCase().trim();
  try {
    const returnOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const res = await fetchWithAuthRetry('/api/plans/mercadopago/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        planName: params.planName,
        billingCycle: params.billingCycle,
        returnOrigin,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.initPoint) {
      return {
        success: true,
        initPoint: json.initPoint,
        preapprovalId: json.preapprovalId,
        externalReference: json.externalReference,
        environment: json.environment,
      };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo generar el enlace de suscripción en Mercado Pago.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión con Mercado Pago Suscripciones.',
    };
  }
}

export async function syncMercadoPagoSubscription(params: {
  storeSlug: string;
  preapprovalId?: string;
  externalReference?: string;
}): Promise<{
  success: boolean;
  mpStatus?: string;
  action?: string;
  subscription?: any;
  payments?: SubscriptionPaymentItem[];
  error?: string;
}> {
  const cleanSlug = (params.storeSlug || '').toLowerCase().trim();
  try {
    const res = await fetchWithAuthRetry('/api/plans/mercadopago/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        ...(params.preapprovalId ? { preapprovalId: params.preapprovalId } : {}),
        ...(params.externalReference ? { externalReference: params.externalReference } : {}),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      invalidateResolvedStoreCache(cleanSlug);
      return {
        success: true,
        mpStatus: json.mpStatus,
        action: json.action,
        subscription: json.subscription,
        payments: Array.isArray(json.payments) ? json.payments : [],
      };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo verificar el estado de la suscripción.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error verificando suscripción con Mercado Pago.',
    };
  }
}

export async function submitFeedbackToSupabase(storeSlug: string, message: string): Promise<boolean> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  const cleanMsg = message.trim();
  if (!cleanMsg) return false;
  try {
    try {
      const res = await fetchWithAuthRetry('/api/feedbacks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, message: cleanMsg }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return true;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    let resolvedUserId: string | null = store?.userId || null;

    if (!resolvedUserId) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) resolvedUserId = user.id;
    }

    const { error } = await supabase.from('feedbacks').insert({
      storeId: store?.id || null,
      userId: resolvedUserId,
      message: cleanMsg,
    });

    if (error) {
      return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

const inFlightNewsFetch = new Map<string, Promise<any[]>>();

export async function fetchNewsFromSupabase(
  storeId?: string,
  username?: string,
  forceFresh: boolean = false,
  signal?: AbortSignal
): Promise<any[]> {
  const key = `${storeId || ''}|${username || ''}|${forceFresh ? '1' : '0'}`;
  if (!signal) {
    const pending = inFlightNewsFetch.get(key);
    if (pending) return pending;
  }

  const task = (async () => {
    // 1. Intentar endpoint directo del backend con soporte de resiliencia
    try {
      const params = new URLSearchParams();
      if (storeId) params.set('storeId', storeId);
      if (username) params.set('username', username);
      if (forceFresh) {
        params.set('fresh', '1');
        params.set('_t', String(Date.now()));
      }
      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/news${queryString}`, {
        headers: {
          Accept: 'application/json',
          ...(forceFresh ? { 'Cache-Control': 'no-cache' } : {}),
        },
        ...(forceFresh ? { cache: 'no-store' as const } : {}),
        signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) return json;
        if (json.success && Array.isArray(json.news)) return json.news;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      // Continuar con Supabase
    }

    // 2. Consulta a Supabase
    try {
      const { data, error } = await supabase
        .from('news')
        .select('*')
        .eq('isPublished', true)
        .order('createdAt', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data;
      }
    } catch (err) {
      console.warn('Error al consultar tabla news en Supabase:', err);
    }
    return [];
  })().finally(() => {
    if (!signal && inFlightNewsFetch.get(key) === task) {
      inFlightNewsFetch.delete(key);
    }
  });

  if (!signal) inFlightNewsFetch.set(key, task);
  return task;
}

const inFlightAnnouncementsFetch = new Map<string, Promise<any[]>>();

export async function fetchAnnouncementsFromSupabase(
  storeId?: string,
  username?: string,
  forceFresh: boolean = false,
  signal?: AbortSignal
): Promise<any[]> {
  const key = `${storeId || ''}|${username || ''}|${forceFresh ? '1' : '0'}`;
  if (!signal) {
    const pending = inFlightAnnouncementsFetch.get(key);
    if (pending) return pending;
  }

  const task = (async () => {
    try {
      const params = new URLSearchParams();
      if (storeId) params.set('storeId', storeId);
      if (username) params.set('username', username);
      if (forceFresh) {
        params.set('fresh', '1');
        params.set('_t', String(Date.now()));
      }
      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/announcements${queryString}`, {
        headers: {
          Accept: 'application/json',
          ...(forceFresh ? { 'Cache-Control': 'no-cache' } : {}),
        },
        ...(forceFresh ? { cache: 'no-store' as const } : {}),
        signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.announcements)) return json.announcements;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }

    try {
      const { data, error } = await supabase
        .from('admin_announcements')
        .select('*, recipients:admin_announcement_recipients(storeId)')
        .eq('isPublished', true)
        .order('createdAt', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data.filter((a: any) => {
          const recips = Array.isArray(a.recipients) ? a.recipients : [];
          if (a.isGlobal !== false && recips.length === 0) return true;
          return Boolean(storeId && recips.some((r: any) => r.storeId === storeId));
        });
      }
    } catch {
      /* fallback empty */
    }
    return [];
  })().finally(() => {
    if (!signal && inFlightAnnouncementsFetch.get(key) === task) {
      inFlightAnnouncementsFetch.delete(key);
    }
  });

  if (!signal) inFlightAnnouncementsFetch.set(key, task);
  return task;
}

// ----------------------------------------------------------------------------
// REGISTRO DE NUEVO COMERCIO Y CUENTA DE USUARIO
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
    return { success: false, error: 'El nombre de usuario debe tener al menos 3 caracteres.' };
  }
  if (!cleanCategory) {
    return { success: false, error: 'Por favor selecciona el rubro de tu comercio.' };
  }
  if (!cleanWhatsapp) {
    return { success: false, error: 'Por favor ingresa tu número de WhatsApp.' };
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Por favor ingresa un correo electrónico válido.' };
  }
  if (cleanPassword.length < 8) {
    return { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }

  // 1. Intento primario vía API segura del servidor (/api/auth/register)
  let primaryTransportFailed = false;
  const registerBody = JSON.stringify({
    businessName: cleanBusinessName,
    username: cleanUsername,
    category: cleanCategory,
    whatsappNumber: cleanWhatsapp,
    personalPhone: cleanPhone,
    country: cleanCountry,
    email: cleanEmail,
    password: cleanPassword,
  });

  const buildStoreFromPayload = (rawStore: any, effectiveSlug: string): StoreSettings => ({
    ...initialSettings,
    id: rawStore?.id,
    businessName: rawStore?.businessName || cleanBusinessName,
    username: effectiveSlug || cleanUsername,
    description: rawStore?.description || '',
    category: rawStore?.category || cleanCategory,
    whatsappNumber: rawStore?.whatsappNumber || cleanWhatsapp,
    personalPhone: rawStore?.personalPhone || cleanPhone,
    country: rawStore?.country || cleanCountry,
    email: rawStore?.email || cleanEmail,
    balance: rawStore?.balance != null ? Number(rawStore.balance) : 0,
    primaryColor: rawStore?.primaryColor || '#1e5144',
    highlightMessage: rawStore?.highlightMessage || '',
  });

  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetch(url, {
        ...init,
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(
        '/api/auth/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          credentials: 'include',
          body: registerBody,
        },
        25000
      );

      const result = await res.json().catch(() => null);

      if (res.ok && result?.success && result?.store) {
        if (result.session?.access_token) {
          primeClientAccessToken(result.session.access_token, result.session.expires_at, result.session.refresh_token);
          if (result.session.refresh_token) {
            void supabase.auth.setSession({
              access_token: result.session.access_token,
              refresh_token: result.session.refresh_token,
            }).catch(() => {});
          }
        } else {
          void supabase.auth.signInWithPassword({ email: cleanEmail, password: cleanPassword }).catch(() => {});
        }

        setActiveSession({
          userId: result.store.id || '',
          email: cleanEmail,
          slug: result.slug || cleanUsername,
          isAdmin: false,
          role: 'user',
          timestamp: Date.now(),
        });
        return {
          success: true,
          store: buildStoreFromPayload(result.store, result.slug || result.store.username || cleanUsername),
        };
      }

      if (result?.error) {
        return {
          success: false,
          error: translateAuthError(result.error),
        };
      }

      primaryTransportFailed = true;
    } catch (err: any) {
      primaryTransportFailed = true;
      console.warn(`API /api/auth/register intento ${attempt + 1} interrumpido:`, err);
    }

    if (attempt === 0 && primaryTransportFailed) {
      await new Promise((r) => setTimeout(r, 900));
    }
  }

  // Si /api/auth/register sufrió un corte de red o respuesta no JSON después de haberse ejecutado en el servidor,
  // verificamos con /api/auth/login si el usuario y su tienda ya quedaron creados para pasarlo a /welcome.
  if (primaryTransportFailed) {
    try {
      const loginRes = await fetchWithTimeout(
        '/api/auth/login',
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password: cleanPassword }),
        },
        12000
      );
      const loginData = await loginRes.json().catch(() => null);

      if (loginRes.ok && loginData?.success) {
        if (loginData.session?.access_token) {
          primeClientAccessToken(loginData.session.access_token, loginData.session.expires_at, loginData.session.refresh_token);
          if (loginData.session.refresh_token) {
            void supabase.auth.setSession({
              access_token: loginData.session.access_token,
              refresh_token: loginData.session.refresh_token,
            }).catch(() => {});
          }
        }

        const effectiveSlug = loginData.slug || loginData.store?.username || '';
        const srcStore = loginData.fullStore || loginData.store;
        if (effectiveSlug === cleanUsername && srcStore) {
          if (loginData.fullStore) {
            primeStoreDataCache(effectiveSlug, loginData.fullStore);
          }
          setActiveSession({
            userId: loginData.user?.id || srcStore.id || '',
            email: cleanEmail,
            slug: effectiveSlug,
            isAdmin: Boolean(loginData.isAdmin),
            role: loginData.user?.role || 'user',
            timestamp: Date.now(),
          });
          return { success: true, store: buildStoreFromPayload(srcStore, effectiveSlug) };
        }

        if (loginData.store) {
          return {
            success: false,
            error: 'Este correo electrónico ya tiene una tienda registrada. Por favor inicia sesión con tu contraseña.',
          };
        }

        // La cuenta quedó creada sin tienda: completarla mediante RPC autenticada
        if (loginData.noStore) {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('register_store', {
            p_username: cleanUsername,
            p_business_name: cleanBusinessName,
            p_category: cleanCategory,
            p_country: cleanCountry,
            p_whatsapp: cleanWhatsapp,
            p_phone: cleanPhone,
          });
          if (!rpcErr && rpcRes?.success) {
            setActiveSession({
              userId: loginData.user?.id || '',
              email: cleanEmail,
              slug: cleanUsername,
              isAdmin: false,
              role: 'user',
              timestamp: Date.now(),
            });
            return {
              success: true,
              store: buildStoreFromPayload({ id: loginData.user?.id, balance: rpcRes.initialBalance }, cleanUsername),
            };
          }
        }
      }
    } catch {}
  }

  // 2. Fallback de cliente con Supabase directo (solo si el endpoint /api/auth/register no respondió)
  try {
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: cleanEmail,
      password: cleanPassword,
      options: {
        emailRedirectTo: authRedirectUrl('signup'),
        data: {
          pending_store: {
            username: cleanUsername,
            businessName: cleanBusinessName,
            category: cleanCategory,
            country: cleanCountry,
            whatsapp: cleanWhatsapp,
            phone: cleanPhone,
          },
        },
      },
    });

    if (authError || !authData?.user) {
      return {
        success: false,
        error: translateAuthError(authError?.message || 'No se pudo registrar la cuenta.'),
      };
    }

    // Si ya existía en Auth (ej. creado en intento primario previo sin respuesta), intentar autenticar y recuperar tienda recién creada
    if (!authData.user.identities || authData.user.identities.length === 0) {
      try {
        const { data: fallbackSignIn } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        if (fallbackSignIn?.session?.access_token) {
          primeClientAccessToken(
            fallbackSignIn.session.access_token,
            fallbackSignIn.session.expires_at,
            fallbackSignIn.session.refresh_token
          );
          const meRes = await fetchWithTimeout(
            '/api/auth/me?includeStore=1',
            {
              credentials: 'include',
              headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${fallbackSignIn.session.access_token}`,
              },
            },
            8000
          );
          const meData = await meRes.json().catch(() => null);
          const srcStore = meData?.fullStore || meData?.store;
          const meSlug = srcStore?.username || '';
          if (meSlug === cleanUsername && srcStore) {
            if (meData?.fullStore) primeStoreDataCache(meSlug, meData.fullStore);
            setActiveSession({
              userId: fallbackSignIn.user?.id || srcStore.id || '',
              email: cleanEmail,
              slug: meSlug,
              isAdmin: Boolean(meData?.isAdmin),
              role: meData?.user?.role || 'user',
              timestamp: Date.now(),
            });
            return { success: true, store: buildStoreFromPayload(srcStore, meSlug) };
          }
        }
      } catch {}

      return {
        success: false,
        error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión con tu contraseña.',
      };
    }

    if (authData.session) {
      primeClientAccessToken(
        authData.session.access_token,
        authData.session.expires_at,
        authData.session.refresh_token
      );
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

      setActiveSession({
        userId: authData.user.id || '',
        email: cleanEmail,
        slug: cleanUsername,
        isAdmin: false,
        role: 'user',
        timestamp: Date.now(),
      });

      const initialStore: StoreSettings = {
        ...initialSettings,
        id: authData.user.id,
        username: cleanUsername,
        businessName: cleanBusinessName,
        category: cleanCategory,
        country: cleanCountry,
        whatsappNumber: cleanWhatsapp,
        personalPhone: cleanPhone,
        email: cleanEmail,
        balance: rpcRes?.initialBalance != null ? Number(rpcRes.initialBalance) : 0,
      };

      return { success: true, store: initialStore };
    }

    return {
      success: true,
      requiresEmailConfirmation: true,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al registrar comercio.' };
  }
}

export interface RegisterUserAccountData {
  fullName: string;
  email: string;
  phone?: string;
  countryCode?: string;
  password: string;
}

export async function registerUserAccount(
  data: RegisterUserAccountData
): Promise<{
  success: boolean;
  email?: string;
  fullName?: string;
  hasPhone?: boolean;
  phone?: string;
  phoneCountryCode?: string;
  requiresEmailConfirmation?: boolean;
  error?: string;
}> {
  const cleanName = data.fullName.trim();
  const cleanEmail = data.email.trim().toLowerCase();
  const cleanPassword = data.password.trim();
  const cleanPhone = (data.phone || '').trim();
  const cleanCountryCode = (data.countryCode || '+51').trim();

  if (cleanName.length < 2) {
    return { success: false, error: 'Por favor ingresa tu nombre completo.' };
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Por favor ingresa un correo electrónico válido.' };
  }
  if (cleanPassword.length < 8) {
    return { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }

  try {
    const res = await fetch('/api/auth/register-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        countryCode: cleanCountryCode || undefined,
        password: cleanPassword,
      }),
      signal: AbortSignal.timeout(20000),
    });

    const result = await res.json().catch(() => null);

    if (res.ok && result?.success) {
      if (result.session?.access_token) {
        primeClientAccessToken(
          result.session.access_token,
          result.session.expires_at,
          result.session.refresh_token
        );
        if (result.session.refresh_token) {
          void supabase.auth
            .setSession({
              access_token: result.session.access_token,
              refresh_token: result.session.refresh_token,
            })
            .catch(() => {});
        }
      } else {
        void supabase.auth
          .signInWithPassword({ email: cleanEmail, password: cleanPassword })
          .catch(() => {});
      }

      const resolvedHasPhone =
        typeof result.hasPhone === 'boolean'
          ? result.hasPhone
          : cleanPhone.replace(/\D/g, '').length >= 6;

      setActiveSession({
        userId: result.user?.id || '',
        email: result.email || cleanEmail,
        slug: '',
        isAdmin: false,
        role: result.user?.role || 'user',
        hasPhone: resolvedHasPhone,
        phone: result.phone || cleanPhone,
        phoneCountryCode: result.phoneCountryCode || cleanCountryCode,
        hasCompletedOnboarding: false,
        stores: [],
        timestamp: Date.now(),
      });

      return {
        success: true,
        email: result.email || cleanEmail,
        fullName: result.fullName || cleanName,
        hasPhone: resolvedHasPhone,
        phone: result.phone || cleanPhone,
        phoneCountryCode: result.phoneCountryCode || cleanCountryCode,
      };
    }

    if (result?.error) {
      return { success: false, error: translateAuthError(result.error) };
    }
  } catch (err) {
    console.warn('API /api/auth/register-user no respondió, usando fallback directo:', err);
  }

  // Fallback directo en Supabase Auth (sin crear tienda)
  try {
    const fullPhone = cleanPhone
      ? cleanPhone.startsWith('+')
        ? cleanPhone
        : `${cleanCountryCode} ${cleanPhone}`.trim()
      : '';
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: cleanEmail,
      password: cleanPassword,
      options: {
        emailRedirectTo: authRedirectUrl('signup'),
        data: {
          full_name: cleanName,
          name: cleanName,
          ...(fullPhone ? { phone: fullPhone } : {}),
        },
      },
    });

    if (authError) {
      return { success: false, error: translateAuthError(authError.message) };
    }
    if (!authData.user) {
      return { success: false, error: 'No se pudo crear la cuenta de usuario.' };
    }
    if (authData.user.identities && authData.user.identities.length === 0) {
      return {
        success: false,
        error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión.',
      };
    }

    const fallbackHasPhone = fullPhone.replace(/\D/g, '').length >= 6;
    if (authData.session) {
      primeClientAccessToken(
        authData.session.access_token,
        authData.session.expires_at,
        authData.session.refresh_token
      );
      setActiveSession({
        userId: authData.user.id,
        email: cleanEmail,
        slug: '',
        isAdmin: false,
        role: 'user',
        hasPhone: fallbackHasPhone,
        phone: fullPhone,
        phoneCountryCode: cleanCountryCode,
        hasCompletedOnboarding: false,
        stores: [],
        timestamp: Date.now(),
      });
      return {
        success: true,
        email: cleanEmail,
        fullName: cleanName,
        hasPhone: fallbackHasPhone,
        phone: fullPhone,
        phoneCountryCode: cleanCountryCode,
      };
    }

    return { success: true, email: cleanEmail, fullName: cleanName, requiresEmailConfirmation: true };
  } catch (err: any) {
    return { success: false, error: translateAuthError(err?.message || '') };
  }
}

export async function completePendingStoreRegistration(): Promise<{
  success: boolean;
  slug?: string;
  /** true si la tienda se acaba de crear en esta llamada (primer ingreso tras confirmar el correo). */
  created?: boolean;
  error?: string;
}> {
  try {
    try {
      const res = await fetchWithAuthRetry('/api/auth/complete-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.slug) {
        if (json.created) {
          try { await supabase.auth.updateUser({ data: { pending_store: null } }); } catch { /* no crítico */ }
        }
        return { success: true, slug: json.slug, created: Boolean(json.created) };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 404 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'No hay sesión de usuario activa.' };
    }

    const { data: store } = await supabase
      .from('stores')
      .select('username')
      .eq('userId', user.id)
      .maybeSingle();

    if (store?.username) {
      return { success: true, slug: store.username, created: false };
    }

    // Registro pendiente: se creó la cuenta pero la tienda esperaba la confirmación del correo.
    const pendingStore = (user.user_metadata as any)?.pending_store;
    if (pendingStore?.username && pendingStore?.businessName) {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('register_store', {
        p_username: String(pendingStore.username),
        p_business_name: String(pendingStore.businessName),
        p_category: String(pendingStore.category || 'General'),
        p_country: String(pendingStore.country || 'Perú'),
        p_whatsapp: String(pendingStore.whatsapp || ''),
        p_phone: String(pendingStore.phone || pendingStore.whatsapp || ''),
      });

      if (rpcErr || !rpcRes?.success) {
        return {
          success: false,
          error: rpcErr?.message || rpcRes?.error || 'No se pudo crear la tienda. Inténtalo de nuevo.',
        };
      }

      // Limpia el registro pendiente para no reintentarlo
      try { await supabase.auth.updateUser({ data: { pending_store: null } }); } catch { /* no crítico */ }

      return { success: true, slug: String(pendingStore.username).toLowerCase().trim(), created: true };
    }

    return { success: false, error: 'Tienda no encontrada para este usuario.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al completar el registro.' };
  }
}

export async function fetchOnboardingProfile(): Promise<{
  success: boolean;
  hasPhone?: boolean;
  phone?: string;
  phoneCountryCode?: string;
  hasCompletedOnboarding?: boolean;
  profile?: UserOnboardingProfileDTO | null;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/auth/onboarding', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        hasPhone: Boolean(json.hasPhone),
        phone: json.phone || '',
        phoneCountryCode: json.phoneCountryCode || '+51',
        hasCompletedOnboarding: Boolean(json.hasCompletedOnboarding),
        profile: json.profile || null,
      };
    }
    return { success: false, error: json?.error || 'No se pudo cargar tu progreso.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión.' };
  }
}

export async function saveCapturedPhone(
  phone: string,
  countryCode: string
): Promise<{
  success: boolean;
  phone?: string;
  phoneCountryCode?: string;
  error?: string;
}> {
  const cleanPhone = phone.trim();
  const cleanCode = countryCode.trim() || '+51';
  if (cleanPhone.replace(/\D/g, '').length < 6) {
    return { success: false, error: 'Ingresa un número de teléfono válido.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/auth/capture-phone', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ phone: cleanPhone, countryCode: cleanCode }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      setActiveSession({
        hasPhone: true,
        phone: json.phone || cleanPhone,
        phoneCountryCode: json.phoneCountryCode || cleanCode,
      });
      return {
        success: true,
        phone: json.phone,
        phoneCountryCode: json.phoneCountryCode,
      };
    }
    return {
      success: false,
      error: translateAuthError(json?.error || 'No se pudo guardar tu teléfono.'),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar tu teléfono.' };
  }
}

export async function saveOnboardingSurvey(
  payload: Partial<UserOnboardingProfileDTO> & { markCompleted?: boolean }
): Promise<{
  success: boolean;
  hasCompletedOnboarding?: boolean;
  profile?: UserOnboardingProfileDTO | null;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/auth/onboarding', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      if (json.hasCompletedOnboarding) {
        setActiveSession({ hasCompletedOnboarding: true });
      }
      return {
        success: true,
        hasCompletedOnboarding: Boolean(json.hasCompletedOnboarding),
        profile: json.profile || null,
      };
    }
    return {
      success: false,
      error: json?.error || 'No se pudo guardar tu respuesta.',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar tu progreso.' };
  }
}

export interface CreateOrganizationPayload {
  businessName: string;
  country: string;
  currency: string;
  category: string;
  whatsappOnboardingOptIn: boolean;
  email?: string;
  username?: string;
  whatsappNumber?: string;
  personalPhone?: string;
  createAdditional?: boolean;
}

export async function createOrganizationStore(
  data: CreateOrganizationPayload
): Promise<{
  success: boolean;
  store?: StoreSettings;
  code?: string;
  quota?: import('../types').StoreCreationQuota;
  error?: string;
}> {
  const cleanEmail = (data.email || getActiveSession()?.email || '').trim().toLowerCase();
  const cleanBusinessName = data.businessName.trim();
  const cleanCategory = data.category.trim();
  const cleanCountry = data.country.trim() || 'Perú';
  const cleanCurrency = data.currency.trim().toUpperCase() || 'PEN';
  const cleanUsername = (data.username || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

  if (!cleanBusinessName) {
    return { success: false, error: 'Por favor ingresa el nombre de tu empresa.' };
  }
  if (!cleanCategory) {
    return { success: false, error: 'Por favor selecciona una industria para tu negocio.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/auth/complete-store', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        businessName: cleanBusinessName,
        ...(cleanUsername ? { username: cleanUsername } : {}),
        category: cleanCategory,
        ...(data.whatsappNumber ? { whatsappNumber: data.whatsappNumber.trim() } : {}),
        ...(data.personalPhone ? { personalPhone: data.personalPhone.trim() } : {}),
        country: cleanCountry,
        currency: cleanCurrency,
        whatsappOnboardingOptIn: Boolean(data.whatsappOnboardingOptIn),
        ...(data.createAdditional ? { createAdditional: true } : {}),
      }),
    });

    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && (json.slug || json.store?.username)) {
      const effectiveSlug = json.slug || json.store?.username || '';
      const rawStore = json.store || {};
      const store: StoreSettings = {
        ...initialSettings,
        id: rawStore.id,
        businessName: rawStore.businessName || cleanBusinessName,
        username: effectiveSlug,
        description: rawStore.description || '',
        category: rawStore.category || cleanCategory,
        whatsappNumber: rawStore.whatsappNumber || '',
        isWhatsappVerified:
          rawStore.isWhatsappVerified !== undefined
            ? Boolean(rawStore.isWhatsappVerified)
            : Boolean(String(rawStore.whatsappNumber || '').trim()),
        personalPhone: rawStore.personalPhone || '',
        isPersonalPhoneVerified:
          rawStore.isPersonalPhoneVerified !== undefined
            ? Boolean(rawStore.isPersonalPhoneVerified)
            : Boolean(String(rawStore.personalPhone || '').trim()),
        country: rawStore.country || cleanCountry,
        currency: rawStore.currency || cleanCurrency,
        email: rawStore.email || cleanEmail,
        balance: rawStore.balance != null ? Number(rawStore.balance) : 0,
        primaryColor: rawStore.primaryColor || '#1e5144',
        highlightMessage: rawStore.highlightMessage || '',
        groupingMode: rawStore.groupingMode || 'fluida',
        layoutBlock: rawStore.layoutBlock || 'horizontal',
        moduleMayoristas: Boolean(rawStore.moduleMayoristas),
        targetAudience: rawStore.targetAudience || '',
        currentUserAccessRole: 'Propietario',
      };

      setActiveSession({
        slug: effectiveSlug,
        hasCompletedOnboarding: true,
        ...(Array.isArray(json.stores) ? { stores: json.stores } : {}),
        ...(json.storeCreationQuota ? { storeCreationQuota: json.storeCreationQuota } : {}),
      });

      return { success: true, store, quota: json.storeCreationQuota };
    }

    if (json?.quota) {
      setActiveSession({ storeCreationQuota: json.quota });
    }

    return {
      success: false,
      code: typeof json?.code === 'string' ? json.code : undefined,
      quota: json?.quota,
      error: translateAuthError(json?.error || 'No se pudo crear tu negocio.'),
    };
  } catch (err: any) {
    return {
      success: false,
      error: translateAuthError(err?.message || 'Error al crear el negocio.'),
    };
  }
}

export async function respondToStoreInvitation(
  memberId: string,
  action: 'accept' | 'reject'
): Promise<{
  success: boolean;
  action?: 'accept' | 'reject';
  storeUsername?: string;
  stores?: AccessibleBusinessSummary[];
  storeCreationQuota?: import('../types').StoreCreationQuota;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/auth/store-invitations/${encodeURIComponent(memberId)}/respond`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ action }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || 'No se pudo responder a la invitación.',
      };
    }

    setActiveSession({
      ...(Array.isArray(json.stores) ? { stores: json.stores } : {}),
      ...(json.storeCreationQuota ? { storeCreationQuota: json.storeCreationQuota } : {}),
    });

    return {
      success: true,
      action: json.action || action,
      storeUsername: json.storeUsername,
      stores: Array.isArray(json.stores) ? json.stores : undefined,
      storeCreationQuota: json.storeCreationQuota,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al responder la invitación.',
    };
  }
}

export interface StoreInvitePreview {
  memberId: string;
  storeName: string;
  storeUsername: string;
  logoUrl: string | null;
  role: 'Admin' | 'Usuario';
  invitedEmail: string;
}

const PENDING_INVITE_TOKEN_KEY = 'lidini_pending_invite_token';

export function getPendingInviteToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setPendingInviteToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = String(token || '').trim();
    if (clean) {
      window.sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, clean);
    } else {
      window.sessionStorage.removeItem(PENDING_INVITE_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearPendingInviteToken(): void {
  setPendingInviteToken(null);
}

export function buildStoreInviteUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://app.lidini.com';
  return `${origin}/invitacion?token=${encodeURIComponent(token)}`;
}

export async function createStoreInvitationApi(
  storeSlug: string,
  email: string,
  role: 'Admin' | 'Usuario'
): Promise<{
  success: boolean;
  invite?: {
    id: string;
    email: string;
    role: 'Admin' | 'Usuario';
    sentAt: string;
    invitedAt?: string;
    inviteToken: string;
  };
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/store/${encodeURIComponent(storeSlug)}/invitations`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email, role }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !json?.invite) {
      return {
        success: false,
        error: json?.error || 'No se pudo crear la invitación.',
      };
    }
    return { success: true, invite: json.invite };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al crear la invitación.',
    };
  }
}

export async function revokeStoreInvitationApi(
  storeSlug: string,
  memberId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/store/${encodeURIComponent(storeSlug)}/invitations/${encodeURIComponent(memberId)}`,
      {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || 'No se pudo eliminar la invitación.',
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al eliminar la invitación.',
    };
  }
}

export async function fetchStoreInvitationPreview(token: string): Promise<{
  success: boolean;
  invitation?: StoreInvitePreview;
  code?: string;
  error?: string;
}> {
  try {
    const res = await fetch(
      `/api/auth/store-invitations/preview?token=${encodeURIComponent(token)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(12000),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !json?.invitation) {
      return {
        success: false,
        code: json?.code,
        error: json?.error || 'Esta invitación no es válida o ya venció.',
      };
    }
    return { success: true, invitation: json.invitation };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'No se pudo verificar el enlace de invitación.',
    };
  }
}

export async function acceptStoreInvitationByToken(token: string): Promise<{
  success: boolean;
  storeUsername?: string;
  storeName?: string;
  role?: 'Admin' | 'Usuario';
  stores?: AccessibleBusinessSummary[];
  storeCreationQuota?: import('../types').StoreCreationQuota;
  code?: string;
  invitedEmail?: string;
  currentEmail?: string;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/auth/store-invitations/accept-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ token }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        success: false,
        code: json?.code,
        invitedEmail: json?.invitedEmail,
        currentEmail: json?.currentEmail,
        error: json?.error || 'No se pudo aceptar la invitación.',
      };
    }

    setActiveSession({
      ...(Array.isArray(json.stores) ? { stores: json.stores } : {}),
      ...(json.storeCreationQuota ? { storeCreationQuota: json.storeCreationQuota } : {}),
    });

    return {
      success: true,
      storeUsername: json.storeUsername,
      storeName: json.storeName,
      role: json.role,
      stores: Array.isArray(json.stores) ? json.stores : undefined,
      storeCreationQuota: json.storeCreationQuota,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al aceptar la invitación.',
    };
  }
}

export async function completeOAuthStoreRegistration(
  data: Omit<RegisterData, 'password'> & { createAdditional?: boolean; currency?: string; whatsappOnboardingOptIn?: boolean }
): Promise<{
  success: boolean;
  store?: StoreSettings;
  code?: string;
  quota?: import('../types').StoreCreationQuota;
  error?: string;
}> {
  const cleanEmail = data.email.trim().toLowerCase();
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
    return { success: false, error: 'El nombre de usuario debe tener al menos 3 caracteres.' };
  }
  if (!cleanCategory) {
    return { success: false, error: 'Por favor selecciona el rubro de tu comercio.' };
  }
  if (!cleanWhatsapp) {
    return { success: false, error: 'Por favor ingresa tu número de WhatsApp.' };
  }

  return createOrganizationStore({
    businessName: cleanBusinessName,
    username: cleanUsername,
    category: cleanCategory,
    whatsappNumber: cleanWhatsapp,
    personalPhone: cleanPhone,
    country: cleanCountry,
    currency: data.currency || 'PEN',
    whatsappOnboardingOptIn: data.whatsappOnboardingOptIn ?? true,
    email: cleanEmail,
    createAdditional: data.createAdditional,
  });
}

export async function getCurrentUserStoreSlug(): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: store } = await supabase
    .from('stores')
    .select('username')
    .eq('userId', user.id)
    .maybeSingle();

  return store?.username || null;
}

let rubrosClientCache: { data: string[]; expiresAt: number } | null = null;
let rubrosInFlight: Promise<string[]> | null = null;

export async function loadBusinessCategories(forceFresh: boolean = false): Promise<string[]> {
  if (!forceFresh && rubrosClientCache && rubrosClientCache.expiresAt > Date.now()) {
    return rubrosClientCache.data;
  }
  if (!forceFresh && rubrosInFlight) {
    return rubrosInFlight;
  }

  const run = (async () => {
    try {
      const res = await fetch(forceFresh ? '/api/rubros?fresh=1' : '/api/rubros', {
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.rubros) && json.rubros.length > 0) {
          const list = json.rubros.map((r: any) => String(r.name)).filter(Boolean);
          rubrosClientCache = { data: list, expiresAt: Date.now() + 20_000 };
          return list;
        }
      }
    } catch {}

    try {
      const { data, error } = await supabase
        .from('business_categories')
        .select('name')
        .eq('isActive', true)
        .order('sortOrder', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        const list = data.map((r: any) => String(r.name)).filter(Boolean);
        rubrosClientCache = { data: list, expiresAt: Date.now() + 20_000 };
        return list;
      }
    } catch {}

    return rubrosClientCache?.data || DEFAULT_BUSINESS_CATEGORIES;
  })();

  if (!forceFresh) rubrosInFlight = run;
  try {
    return await run;
  } finally {
    if (rubrosInFlight === run) rubrosInFlight = null;
  }
}

// ----------------------------------------------------------------------------
// CAJA (POS): CAMPOS DEL PEDIDO & CLIENTES EN BASE DE DATOS
// ----------------------------------------------------------------------------

export async function saveCajaFieldsToDB(
  storeSlug: string,
  fields: CajaOrderFieldsConfig
): Promise<{ success: boolean; cajaFields?: CajaOrderFieldsConfig; error?: string }> {
  let cleanSlug = sanitizeSlug(storeSlug || '');
  if (!cleanSlug) {
    const sess = getActiveSession();
    if (sess?.slug) cleanSlug = sanitizeSlug(sess.slug);
  }
  if (!cleanSlug) {
    return { success: false, error: 'No se encontró la tienda activa.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/caja/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        nombre: Boolean(fields.nombre),
        correo: Boolean(fields.correo),
        observacion: Boolean(fields.observacion),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      return {
        success: true,
        cajaFields: json.cajaFields || fields,
      };
    }
    if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
      return { success: false, error: json.error };
    }
  } catch (err) {
    console.warn('API PATCH /api/caja/settings fallback a Supabase:', err);
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada.' };
    }
    const { error } = await supabase
      .from('stores')
      .update({
        cajaAskName: Boolean(fields.nombre),
        cajaAskEmail: Boolean(fields.correo),
        cajaAskNote: Boolean(fields.observacion),
      })
      .eq('id', store.id);
    if (error) {
      return { success: false, error: error.message || 'No se pudo actualizar la configuración de Caja.' };
    }
    return { success: true, cajaFields: fields };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando configuración de Caja.' };
  }
}

export async function saveWorkspaceSettingsToBackend(
  storeSlug: string,
  payload: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug || cleanSlug === 'default') return { success: false, error: 'Store inválido' };
  try {
    let authHeader = await getClientAuthHeader();
    let res = await fetch('/api/store/workspace-settings', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
      },
      body: JSON.stringify({ storeSlug: cleanSlug, ...payload }),
    });
    if (res.status === 401) {
      const refreshed = await refreshClientSessionToken();
      if (refreshed && refreshed !== authHeader) {
        authHeader = refreshed;
        res = await fetch('/api/store/workspace-settings', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: refreshed,
          },
          body: JSON.stringify({ storeSlug: cleanSlug, ...payload }),
        });
      }
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return { success: false, error: json?.error || `Error (${res.status})` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando workspace settings' };
  }
}

export async function markStoreNewsSeenInBackend(
  storeSlug: string,
  seenAt?: string
): Promise<{ success: boolean; lastSeenNewsAt?: string; error?: string }> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { success: false, error: 'Store inválido' };
  try {
    let authHeader = await getClientAuthHeader();
    let res = await fetch('/api/store/news-seen', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
      },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        seenAt: seenAt || new Date().toISOString(),
      }),
    });
    if (res.status === 401) {
      const refreshed = await refreshClientSessionToken();
      if (refreshed && refreshed !== authHeader) {
        authHeader = refreshed;
        res = await fetch('/api/store/news-seen', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: refreshed,
          },
          body: JSON.stringify({
            storeSlug: cleanSlug,
            seenAt: seenAt || new Date().toISOString(),
          }),
        });
      }
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return { success: false, error: json?.error || `Error (${res.status})` };
    }
    return { success: true, lastSeenNewsAt: json?.lastSeenNewsAt };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error marcando novedades vistas' };
  }
}

export async function fetchTeamModulesApi(
  storeSlug: string
): Promise<{ success: boolean; teamModules?: TeamModulesConfig; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/store/team-modules?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'GET' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo cargar Tu equipo.' };
    }
    return { success: true, teamModules: json.teamModules };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export async function updateTeamModulesApi(
  storeSlug: string,
  patch: Partial<TeamModulesConfig>
): Promise<{ success: boolean; teamModules?: TeamModulesConfig; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry('/api/store/team-modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...patch }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo actualizar Tu equipo.' };
    }
    return { success: true, teamModules: json.teamModules };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export interface MercadoPagoConnectionStatus {
  connected: boolean;
  onlinePaymentEnabled: boolean;
  accountLabel: string;
  connectedAt: string | null;
  siteId: string | null;
  status: 'active' | 'revoked' | 'expired' | 'disconnected';
  needsReconnect: boolean;
  lastError: string | null;
}

export async function fetchMercadoPagoStatusApi(storeSlug: string): Promise<{
  success: boolean;
  status?: MercadoPagoConnectionStatus;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/payments/mercadopago/status?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'GET' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || 'No se pudo consultar el estado de Mercado Pago.',
      };
    }
    return { success: true, status: json.status };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export async function startMercadoPagoOAuthApi(
  storeSlug: string,
  origin?: string
): Promise<{
  success: boolean;
  authUrl?: string;
  redirectUri?: string;
  code?: string;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry('/api/payments/mercadopago/oauth/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug,
        origin: origin || (typeof window !== 'undefined' ? window.location.origin : undefined),
      }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success || !json?.authUrl) {
      return {
        success: false,
        code: json?.code,
        error: json?.error || 'No se pudo iniciar la conexión con Mercado Pago.',
      };
    }
    return {
      success: true,
      authUrl: String(json.authUrl),
      redirectUri: json.redirectUri ? String(json.redirectUri) : undefined,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export async function disconnectMercadoPagoApi(storeSlug: string): Promise<{
  success: boolean;
  status?: MercadoPagoConnectionStatus;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry('/api/payments/mercadopago/disconnect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lidini-Client-Id': CLIENT_TAB_ID,
      },
      body: JSON.stringify({ storeSlug }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return {
        success: false,
        error: json?.error || 'No se pudo desconectar Mercado Pago.',
      };
    }
    return { success: true, status: json.status };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export interface MercadoPagoPaymentLinkResult {
  paymentId: string;
  orderId: string;
  storeId: string;
  mpOrderId: string;
  checkoutUrl: string;
  status: 'pending' | 'approved' | 'rejected' | 'refunded' | 'cancelled' | 'expired';
  amount: number;
  currency: string;
  reused: boolean;
}

export async function createMercadoPagoPaymentLinkApi(params: {
  orderId: string;
  storeSlug?: string;
}): Promise<{
  success: boolean;
  payment?: MercadoPagoPaymentLinkResult;
  code?: string;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry('/api/payments/mercadopago/payment-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: params.orderId,
        ...(params.storeSlug ? { storeSlug: params.storeSlug } : {}),
      }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success || !json?.payment?.checkoutUrl) {
      return {
        success: false,
        code: json?.code,
        error: json?.error || 'No se pudo generar el link de pago en Mercado Pago.',
      };
    }
    return {
      success: true,
      payment: json.payment as MercadoPagoPaymentLinkResult,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}



