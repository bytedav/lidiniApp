import { supabase } from '../utils/supabase';
import { authRedirectUrl } from './authRedirect';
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
  OrderWorkflowStage,
  OrderPaymentCondition,
  OrderHistoryEntry,
  StoreVisit,
  PaymentMethodsConfig,
  StoreCustomer,
  CajaOrderFieldsConfig
} from '../types';
import { 
  getStoreDataBySlug, 
  initialSettings, 
  initialOrderFields, 
  ensureDefaultOrderFields,
  resolveSystemKey,
  resolveOrderFieldOptions,
  initialPaymentMethods, 
  initialCoupons, 
  initialMinOrder, 
  initialSchedule,
  normalizeBusinessHoursSchedule,
  DEFAULT_BUSINESS_CATEGORIES,
  createDefaultShippingZones,
  createDefaultPaymentPageConfig,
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

function cleanLegacyMockCoupons(coups: Coupon[]): Coupon[] {
  return (coups || []).filter((c) => c && typeof c === 'object' && c.code);
}

// ----------------------------------------------------------------------------
// SEGURIDAD & SESIÓN SSR (@supabase/ssr con Cookies)
// ----------------------------------------------------------------------------

export interface LidiniSession {
  userId: string;
  email: string;
  slug: string;
  isAdmin: boolean;
  role: string;
  timestamp: number;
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
  let res = await fetch(url, {
    ...init,
    credentials: init.credentials ?? 'include',
    headers: baseHeaders,
  });
  if (res.status === 401) {
    const refreshed = await refreshClientSessionToken();
    if (refreshed && refreshed !== authHeader) {
      const retryHeaders = new Headers(init.headers || {});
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

// Consulta de sesión verificada en el servidor mediante getUser() y roles en PostgreSQL
export async function getVerifiedSession(options?: { includeStore?: boolean }): Promise<LidiniSession | null> {
  // Cortocircuito inmediato (0ms) si no existe ninguna cookie ni token de Supabase en el navegador
  if (!hasBrowserAuthHints()) {
    inMemorySession = null;
    return null;
  }

  try {
    const authHeader = await getClientAuthHeader();

    const url = options?.includeStore ? '/api/auth/me?includeStore=1' : '/api/auth/me';
    let res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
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
          signal: AbortSignal.timeout(8000),
          headers: {
            'Accept': 'application/json',
            'Authorization': refreshed,
          },
        });
      }
    }
    if (res.ok) {
      const data = await res.json();
      if (data.authenticated && data.user) {
        const slug = data.store?.username || '';
        if (options?.includeStore && data.fullStore && slug) {
          primeStoreDataCache(slug, data.fullStore);
        }
        const sess: LidiniSession = {
          userId: data.user.id,
          email: data.user.email,
          slug,
          isAdmin: Boolean(data.isAdmin),
          role: data.user.role || 'user',
          timestamp: Date.now(),
        };
        inMemorySession = sess;
        return sess;
      }
    }
    if (res.status === 401) {
      inMemorySession = null;
      return null;
    }
  } catch {
    // Si la API falla por red, validar en cliente usando getUser()
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: dbUser } = await supabase
          .from('users')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();

        const { data: store } = await supabase
          .from('stores')
          .select('username')
          .eq('userId', user.id)
          .maybeSingle();

        const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';
        const sess: LidiniSession = {
          userId: user.id,
          email: user.email || '',
          slug: store?.username || '',
          isAdmin,
          role: dbUser?.role || 'user',
          timestamp: Date.now(),
        };
        inMemorySession = sess;
        return sess;
      }
    } catch {}
  }
  return null;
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
  // Si el mensaje ya está redactado en español descriptivo, preservarlo
  if (/[áéíóúñ¿¡]|(correo|tienda|usuario|contraseña|registrado|enlace|comercio)/i.test(errMsg)) {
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
      const { user, store, fullStore, isAdmin, slug, session } = srvData;
      const effectiveSlug = slug || store?.username || '';
      const effectiveAdmin = Boolean(isAdmin);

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
        slug: effectiveSlug,
        isAdmin: effectiveAdmin,
        role: user?.role || (effectiveAdmin ? 'admin' : 'user'),
      });

      return {
        success: true,
        slug: effectiveSlug,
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

    try {
      const token = authData.session?.access_token;
      const meRes = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'Accept': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
      });
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData?.store?.username) {
          storeSlug = meData.store.username;
        }
        if (meData?.isAdmin) {
          isAdmin = true;
        }
        if (meData?.user?.role) {
          role = meData.user.role;
        }
      }
    } catch {}

    // Si aún no se obtuvo el slug, consultar tablas vía cliente
    if (!storeSlug) {
      const { data: store } = await supabase
        .from('stores')
        .select('username')
        .eq('userId', userId)
        .maybeSingle();

      if (store?.username) {
        storeSlug = store.username;
      } else {
        const { data: storeByEmail } = await supabase
          .from('stores')
          .select('username')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (storeByEmail?.username) {
          storeSlug = storeByEmail.username;
        }
      }
    }

    if (!isAdmin) {
      const { data: userRow } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle();

      isAdmin = userRow?.role === 'admin' || userRow?.role === 'superadmin';
      if (userRow?.role) role = userRow.role;
    }

    setActiveSession({
      userId,
      email: cleanEmail,
      slug: storeSlug,
      isAdmin,
      role: role || (isAdmin ? 'admin' : 'user'),
    });

    if (storeSlug) {
      return { success: true, slug: storeSlug, isAdmin };
    }

    if (isAdmin) {
      return { success: true, slug: '', isAdmin: true, noStore: false };
    }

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

  const redirectUrl = typeof window !== 'undefined' ? authRedirectUrl('recovery') : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: redirectUrl,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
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
  };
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
    isWhatsappVerified: storeRow.isWhatsappVerified ?? true,
    personalPhone: storeRow.personalPhone ?? '',
    isPersonalPhoneVerified: storeRow.isPersonalPhoneVerified ?? true,
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    isDisabled: storeRow.isDisabled ?? false,
    disabledReason: storeRow.disabledReason ?? '',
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
    balance: storeRow.balance != null ? Number(storeRow.balance) : 15.00,
    minOrder: {
      general: storeRow.minOrderGeneral != null ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup != null ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery != null ? Number(storeRow.minOrderDelivery) : undefined,
    },
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: JSON.parse(JSON.stringify(initialCoupons)),
    targetAudience: storeRow.targetAudience ?? '',
    websiteUrl: storeRow.websiteUrl ?? '',
    lastPublishedAt: storeRow.lastPublishedAt ?? '',
    shippingZones:
      Array.isArray(storeRow.shippingZones) && storeRow.shippingZones.length > 0
        ? storeRow.shippingZones.map((z: any) => ({
            id: String(z.id || ''),
            name: String(z.name || 'Zona'),
            isActive: z.isActive !== false,
            regions: Array.isArray(z.regions) ? z.regions : [],
            deliveryTypes: Array.isArray(z.deliveryTypes)
              ? z.deliveryTypes.map((dt: any) => ({
                  ...dt,
                  deliverySchedules: Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : [],
                  pickupHours: Array.isArray(dt.pickupHours) ? dt.pickupHours : [],
                  requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields : [],
                }))
              : [],
          }))
        : createDefaultShippingZones(),
    shalomIntegration: { isConnected: false, accountUser: '', originAgency: '', connectedAt: null },
    transactions: [],
    links: [],
  };

  if (storeRow.paymentConfig && typeof storeRow.paymentConfig === 'object') {
    const defaults = createDefaultPaymentPageConfig(baseSettings.paymentMethods);
    const rawPc = storeRow.paymentConfig as any;
    baseSettings.paymentConfig = {
      ...defaults,
      ...rawPc,
      qrImages: Array.isArray(rawPc.qrImages) ? rawPc.qrImages : defaults.qrImages,
      manualMethods: Array.isArray(rawPc.manualMethods) ? rawPc.manualMethods : defaults.manualMethods,
    };
  }

  if (Array.isArray(storeRow.shippingIntegrations)) {
    for (const ssi of storeRow.shippingIntegrations) {
      if (!ssi || !ssi.provider) continue;
      if (ssi.provider === 'shalom') {
        baseSettings.shalomIntegration = {
          isConnected: Boolean(ssi.isConnected),
          accountUser: ssi.accountUser || '',
          originAgency: ssi.originAgency || '',
          connectedAt: ssi.connectedAt ? String(ssi.connectedAt) : null,
        };
      }
    }
  }

  baseSettings.businessHoursSchedule = normalizeBusinessHoursSchedule(storeRow.schedules);

  if (storeRow.paymentMethods && Array.isArray(storeRow.paymentMethods) && storeRow.paymentMethods.length > 0) {
    const pmConfig: PaymentMethodsConfig = { ...baseSettings.paymentMethods };
    for (const pm of storeRow.paymentMethods) {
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
          holderName: pm.accountHolder || pm.holderName || pmConfig.yapePlin.holderName,
          fieldConfig: {
            option: adjOption,
            unit: adjUnit,
            amount: pm.adjustmentAmount != null ? String(pm.adjustmentAmount) : '',
            clientNote: pm.clientNote || '',
          },
        };
      }
    }
    baseSettings.paymentMethods = pmConfig;
  }

  if (!baseSettings.paymentConfig) {
    baseSettings.paymentConfig = createDefaultPaymentPageConfig(baseSettings.paymentMethods);
  }

  if (storeRow.orderFields && Array.isArray(storeRow.orderFields) && storeRow.orderFields.length > 0) {
    baseSettings.orderFields = ensureDefaultOrderFields(
      storeRow.orderFields.map((f: any) => ({
        id: f.id,
        systemKey: resolveSystemKey(f),
        name: f.name,
        isActive: f.isActive,
        isRequired: f.isRequired,
        description: f.description || '',
        clientNote: f.clientNote || '',
        type: f.type || 'text',
        options: f.options || [],
        optionNotes: f.optionNotes || [],
        shippingService: f.shippingService || undefined,
        fixedShippingCost: f.fixedShippingCost != null ? Number(f.fixedShippingCost) : undefined,
      }))
    );
  }

  if (storeRow.coupons && Array.isArray(storeRow.coupons) && storeRow.coupons.length > 0) {
    baseSettings.coupons = storeRow.coupons.map((c: any) => ({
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

  const products: Product[] = (storeRow.products || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    category: p.category?.name || p.categoryName || '',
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
    badges: p.badges || [],
    isArchived: p.isArchived ?? false,
    variants: (p.variants || []).map((v: any) => ({
      id: v.id,
      title: v.title,
      isRequired: v.isRequired ?? false,
      selectionType: (v.selectionType as any) || 'una',
      minSelections: v.minSelections ?? undefined,
      maxSelections: v.maxSelections ?? undefined,
      options: (v.options || []).map((opt: any) => ({
        id: opt.id,
        name: opt.name,
        price: Number(opt.price) || 0,
        hasStock: opt.hasStock ?? false,
        stockQuantity: opt.stockQuantity ?? undefined,
        visible: opt.visible ?? true,
        sku: opt.sku || undefined,
        barcode: opt.barcode || undefined,
      })),
    })),
    weight: p.weight || undefined,
    depth: p.depth || undefined,
    height: p.height || undefined,
    width: p.width || undefined,
    sku: p.sku || undefined,
    barcode: p.barcode || undefined,
    sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : undefined,
  }));

  const categories: string[] = (storeRow.categories || []).map((c: any) => c.name);

  const transactions: BalanceTransaction[] = (storeRow.transactions || []).map((t: any) => {
    const isPureBonus = (t.title && /bienvenida/i.test(t.title)) || (t.id && /^tx[-_]bono/i.test(t.id)) || (t.bonusAmount && Number(t.bonusAmount) === Number(t.amount));
    const amountNum = Number(t.amount || 0);
    const bonusNum = (!isPureBonus && t.bonusAmount) ? Number(t.bonusAmount) : undefined;
    const totalCredit = t.totalCredit ? Number(t.totalCredit) : (isPureBonus ? (amountNum || Number(t.bonusAmount) || 15.00) : (amountNum + (bonusNum || 0)));

    return {
      id: t.id,
      type: t.type,
      title: t.title,
      amount: amountNum,
      bonusAmount: bonusNum,
      totalCredit,
      date: t.date || (t.createdAt ? new Date(t.createdAt).toLocaleString('es-PE') : new Date().toLocaleString('es-PE')),
      status: t.status,
      receiptUrl: t.receiptUrl || undefined,
      receiptName: t.receiptName || undefined,
      operationCode: t.operationCode || undefined,
      planName: t.planName || undefined,
      approvedAt: t.approvedAt || undefined,
    };
  });

  const orders: Order[] = (storeRow.orders || []).map(mapRawOrder);

  const visits: StoreVisit[] = (storeRow.visits || []).map((v: any) => ({
    id: v.id,
    visitedAt: v.visitedAt ? (v.visitedAt instanceof Date ? v.visitedAt.toISOString() : String(v.visitedAt)) : new Date().toISOString(),
  }));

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

  let subscription: any = storeRow.subscription ? { ...storeRow.subscription } : null;
  if (subscription) {
    const rawName = String(subscription.planName || '').toUpperCase();
    if (rawName === 'PLAN_GRATUITO' || !subscription.planName) {
      subscription.planName = 'PLAN_GRATUITO';
      subscription.planExpiryDate = null;
      subscription.isCancelled = false;
      subscription.planIsActive = true;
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
    };
  }

  return {
    settings: baseSettings,
    products,
    categories,
    balance: baseSettings.balance ?? 15.00,
    transactions,
    orders,
    customers,
    visits,
    subscription,
  };
}

const inFlightStoreLoad = new Map<string, Promise<{
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  customers?: StoreCustomer[];
  visits?: StoreVisit[];
  subscription?: any;
} | null>>();

export async function loadStoreData(slug: string): Promise<{
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  customers?: StoreCustomer[];
  visits?: StoreVisit[];
  subscription?: any;
} | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;

  const inFlight = inFlightStoreLoad.get(cleanSlug);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      return await internalLoadStoreData(cleanSlug);
    } finally {
      inFlightStoreLoad.delete(cleanSlug);
    }
  })();

  inFlightStoreLoad.set(cleanSlug, promise);
  return promise;
}

async function internalLoadStoreData(cleanSlug: string): Promise<{
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  balance: number;
  transactions: BalanceTransaction[];
  orders: Order[];
  customers?: StoreCustomer[];
  visits?: StoreVisit[];
  subscription?: any;
} | null> {
  // 0. Reutilizar datos precargados del login o /api/auth/me (consumo único)
  const prefetched = prefetchedStoreCache.get(cleanSlug);
  if (prefetched) {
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
      const { data: storeByName } = await supabase
        .from('stores')
        .select('*')
        .ilike('businessName', cleanSlug)
        .maybeSingle();

      if (storeByName) {
        storeRow = storeByName;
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
    isWhatsappVerified: storeRow.isWhatsappVerified ?? true,
    personalPhone: storeRow.personalPhone ?? '',
    isPersonalPhoneVerified: storeRow.isPersonalPhoneVerified ?? true,
    email: storeRow.email ?? '',
    address: storeRow.address ?? '',
    highlightMessage: storeRow.highlightMessage ?? '',
    isDisabled: storeRow.isDisabled ?? false,
    disabledReason: storeRow.disabledReason ?? '',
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
    balance: storeRow.balance != null ? Number(storeRow.balance) : 15.00,
    minOrder: {
      general: storeRow.minOrderGeneral != null ? Number(storeRow.minOrderGeneral) : 0,
      pickup: storeRow.minOrderPickup != null ? Number(storeRow.minOrderPickup) : undefined,
      delivery: storeRow.minOrderDelivery != null ? Number(storeRow.minOrderDelivery) : undefined,
    },
    paymentMethods: JSON.parse(JSON.stringify(initialPaymentMethods)),
    orderFields: JSON.parse(JSON.stringify(initialOrderFields)),
    coupons: JSON.parse(JSON.stringify(initialCoupons)),
    targetAudience: storeRow.targetAudience ?? '',
    websiteUrl: storeRow.websiteUrl ?? '',
    lastPublishedAt: storeRow.lastPublishedAt ?? '',
    shippingZones: createDefaultShippingZones(),
    shalomIntegration: { isConnected: false, accountUser: '', originAgency: '', connectedAt: null },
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
        .select('*, category:categories(name), product_variants(*, product_variant_options(*))')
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
              sku: opt.sku || undefined,
              barcode: opt.barcode || undefined,
            })),
          })),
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
              holderName: pm.accountHolder || pm.holderName || pmConfig.yapePlin.holderName,
              fieldConfig: {
                option: adjOption,
                unit: adjUnit,
                amount: pm.adjustmentAmount != null ? String(pm.adjustmentAmount) : '',
                clientNote: pm.clientNote || '',
              },
            };
          }
        }
        resolvedSettings.paymentMethods = pmConfig;
      }

      const { data: fieldsData } = await supabase
        .from('order_fields')
        .select('*')
        .eq('storeId', storeId)
        .order('sortOrder', { ascending: true });

      if (fieldsData && fieldsData.length > 0) {
        resolvedSettings.orderFields = ensureDefaultOrderFields(
          fieldsData.map((f) => ({
            id: f.id,
            systemKey: resolveSystemKey(f),
            name: f.name,
            isActive: f.isActive,
            isRequired: f.isRequired,
            description: f.description || '',
            clientNote: f.clientNote || '',
            type: f.type || 'text',
            options: f.options || [],
            optionNotes: f.optionNotes || [],
            shippingService: f.shippingService || undefined,
            fixedShippingCost: f.fixedShippingCost != null ? Number(f.fixedShippingCost) : undefined,
          }))
        );
      }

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
        const rawPlanName = (resolvedSubscription.planName || '').toUpperCase();
        const isFree =
          rawPlanName === 'PLAN_GRATUITO' ||
          !resolvedSubscription.planName ||
          resolvedSubscription.isCancelled ||
          !resolvedSubscription.planIsActive;

        if (isFree) {
          resolvedSubscription.planName = 'PLAN_GRATUITO';
          resolvedSubscription.planExpiryDate = null;
          resolvedSubscription.planIsActive = true;
          resolvedSubscription.isCancelled = false;
          const freeLimit = freePlanCfg ? freePlanCfg.productLimit : 25;
          resolvedSubscription.productLimit = freeLimit;
          resolvedSubscription.planMaxProducts = freeLimit !== null && freeLimit !== undefined ? String(freeLimit) : 'Sin límite.';
          resolvedSubscription.planConfigName = freePlanCfg?.name || 'PLAN GRATUITO';
          resolvedSubscription.planConfigId = freePlanCfg?.id || resolvedSubscription.planConfigId || 'plan_gratuito';
        } else {
          const derivedKey = rawPlanName.replace('PLAN_', '').toLowerCase();
          const matchedCfg = (resolvedSubscription.planConfigId && planById.get(resolvedSubscription.planConfigId))
            || planByKey.get(derivedKey);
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
        resolvedTransactions = txData.map((t) => {
          const isPureBonus = (t.title && /bienvenida/i.test(t.title)) || (t.id && /^tx[-_]bono/i.test(t.id)) || (t.bonusAmount && Number(t.bonusAmount) === Number(t.amount));
          const amountNum = Number(t.amount || 0);
          const bonusNum = (!isPureBonus && t.bonusAmount) ? Number(t.bonusAmount) : undefined;
          const totalCredit = isPureBonus ? (amountNum || Number(t.bonusAmount) || 15.00) : (amountNum + (bonusNum || 0));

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
            planName: t.planName || undefined,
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

      if (!resolvedSettings.orderFields || resolvedSettings.orderFields.length === 0) {
        resolvedSettings.orderFields = JSON.parse(JSON.stringify(initialOrderFields));
      }
      resolvedSettings.businessHoursSchedule = normalizeBusinessHoursSchedule(resolvedSettings.businessHoursSchedule);
      if (!resolvedSettings.paymentMethods) {
        resolvedSettings.paymentMethods = JSON.parse(JSON.stringify(initialPaymentMethods));
      }
      if (!resolvedSettings.coupons) {
        resolvedSettings.coupons = JSON.parse(JSON.stringify(initialCoupons));
      }
      if (!resolvedSettings.minOrder) {
        resolvedSettings.minOrder = JSON.parse(JSON.stringify(initialMinOrder));
      }

      try {
        const [
          { data: ssiData },
          { data: szData },
          { data: spcData },
          { data: smData },
        ] = await Promise.all([
          supabase
            .from('store_shipping_integrations')
            .select('provider, isConnected, accountUser, originAgency, connectedAt')
            .eq('storeId', storeId),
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

        if (Array.isArray(ssiData)) {
          for (const ssi of ssiData) {
            if (ssi.provider === 'shalom') {
              resolvedSettings.shalomIntegration = {
                isConnected: Boolean(ssi.isConnected),
                accountUser: ssi.accountUser || '',
                originAgency: ssi.originAgency || '',
                connectedAt: ssi.connectedAt ? String(ssi.connectedAt) : null,
              };
            }
          }
        }

        if (Array.isArray(szData) && szData.length > 0) {
          resolvedSettings.shippingZones = szData.map((z: any) => ({
            id: String(z.id),
            name: String(z.name || 'Zona'),
            isActive: z.isActive !== false,
            regions: Array.isArray(z.regions) ? z.regions : [],
            deliveryTypes: Array.isArray(z.deliveryTypes)
              ? [...z.deliveryTypes]
                  .sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                  .map((dt: any) => ({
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
                  }))
              : [],
          }));
        }

        if (spcData || (Array.isArray(smData) && smData.length > 0)) {
          const defaults = createDefaultPaymentPageConfig(resolvedSettings.paymentMethods);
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
                }))
              : defaults.manualMethods,
          };
        }
      } catch {}

      if (!resolvedSettings.paymentConfig) {
        resolvedSettings.paymentConfig = createDefaultPaymentPageConfig(resolvedSettings.paymentMethods);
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
        balance: resolvedSettings.balance ?? 15.00,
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
    balance: resolvedSettings.balance ?? 15.00,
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

export async function syncStoreSettingsToSupabase(
  username: string,
  updatedSettings: Partial<StoreSettings>
): Promise<{ success: boolean; error?: string; newUsername?: string; isDisabled?: boolean; disabledReason?: string }> {
  try {
    const currentSlug = username.toLowerCase().trim();
    let targetUsername = currentSlug;

    if (updatedSettings.username !== undefined && updatedSettings.username.trim() !== '') {
      const cleanNew = updatedSettings.username.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (!cleanNew) {
        return { 
          success: false, 
          error: 'El nombre de usuario no es válido. Debe contener solo letras, números, guiones (-) o guiones bajos (_).' 
        };
      }

      if (cleanNew !== currentSlug) {
        targetUsername = cleanNew;
      }
    }

    // 1. Intento rápido vía API AJAX del backend (actualización atómica en PostgreSQL y validación de username único)
    let serverErrorMsg = '';
    try {
      let authHeader = await getClientAuthHeader();

      let srvRes = await fetch('/api/store/settings', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { 'Authorization': authHeader } : {}),
        },
        body: JSON.stringify({ storeSlug: currentSlug, settings: updatedSettings }),
      });
      if (srvRes.status === 401) {
        const refreshed = await refreshClientSessionToken();
        if (refreshed && refreshed !== authHeader) {
          authHeader = refreshed;
          srvRes = await fetch('/api/store/settings', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': refreshed,
            },
            body: JSON.stringify({ storeSlug: currentSlug, settings: updatedSettings }),
          });
        }
      }
      const srvData = await srvRes.json().catch(() => null);
      if (srvRes.ok) {
        if (srvData?.success) {
          if (targetUsername !== currentSlug) {
            resolvedStoreCache.delete(currentSlug);
          }
          return {
            success: true,
            newUsername: srvData.newUsername || targetUsername,
            ...(srvData.isDisabled !== undefined ? { isDisabled: Boolean(srvData.isDisabled) } : {}),
            ...(srvData.disabledReason !== undefined ? { disabledReason: srvData.disabledReason || '' } : {}),
          };
        }
        if (srvData?.error) {
          return { success: false, error: srvData.error };
        }
      } else {
        serverErrorMsg = srvData?.error || `Error del servidor (${srvRes.status})`;
        if (srvRes.status >= 400 && srvRes.status < 500 && srvRes.status !== 401 && srvRes.status !== 404) {
          return { success: false, error: serverErrorMsg };
        }
      }
    } catch (e: any) {
      console.warn('API /api/store/settings fallback a Supabase client:', e);
      serverErrorMsg = e?.message || '';
    }

    // 2. Fallback complementario directo a Supabase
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
    if (updatedSettings.cajaAskName !== undefined) payload.cajaAskName = Boolean(updatedSettings.cajaAskName);
    if (updatedSettings.cajaAskEmail !== undefined) payload.cajaAskEmail = Boolean(updatedSettings.cajaAskEmail);
    if (updatedSettings.cajaAskNote !== undefined) payload.cajaAskNote = Boolean(updatedSettings.cajaAskNote);
    if (updatedSettings.targetAudience !== undefined) payload.targetAudience = String(updatedSettings.targetAudience || '');
    if (updatedSettings.websiteUrl !== undefined) payload.websiteUrl = String(updatedSettings.websiteUrl || '');
    if (updatedSettings.lastPublishedAt !== undefined) payload.lastPublishedAt = String(updatedSettings.lastPublishedAt || '');
    if (updatedSettings.logoUrl !== undefined) {
      const clean = (updatedSettings.logoUrl || '').trim();
      payload.logoUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
    if (updatedSettings.bannerUrl !== undefined) {
      const clean = (updatedSettings.bannerUrl || '').trim();
      payload.bannerUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
    if (updatedSettings.mobileBannerUrl !== undefined) {
      const clean = (updatedSettings.mobileBannerUrl || '').trim();
      payload.mobileBannerUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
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

    try {
      let store: { id: string; userId: string } | null = null;
      const { data: byUsername } = await supabase
        .from('stores')
        .select('id, userId')
        .eq('username', currentSlug)
        .maybeSingle();
      if (byUsername?.id) {
        store = byUsername;
      } else {
        const { data: byName } = await supabase
          .from('stores')
          .select('id, userId')
          .ilike('businessName', currentSlug)
          .limit(1)
          .maybeSingle();
        if (byName?.id) store = byName;
      }

      if (!store?.id) {
        return {
          success: false,
          error: serverErrorMsg || 'No se pudo verificar tu sesión para guardar los cambios. Recarga la página e inicia sesión nuevamente.',
        };
      }

      const storeId = store.id;
      const fallbackTasks: Promise<any>[] = [];

      if (Object.keys(payload).length > 0) {
        fallbackTasks.push(
          (async () => {
            const { data: updatedRow, error: storeErr } = await supabase
              .from('stores')
              .update(payload)
              .eq('id', storeId)
              .select('id')
              .maybeSingle();
            if (storeErr) {
              throw new Error('No se pudo guardar en la base de datos: ' + storeErr.message);
            }
            if (!updatedRow?.id) {
              throw new Error(serverErrorMsg || 'No tienes permisos activos para actualizar esta tienda. Inicia sesión nuevamente.');
            }
          })()
        );
      }

      if (updatedSettings.paymentMethods) {
        const pm = updatedSettings.paymentMethods;
        const pmRows: Record<string, any>[] = [];

        if (pm.cash) {
          const isCashActive = pm.cash.isActive ?? true;
          const cashOpt = isCashActive ? (pm.cash.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.cash.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
          const cashAmt = isCashActive && cashOpt !== 'ninguna_opcion' && pm.cash.fieldConfig?.amount != null && String(pm.cash.fieldConfig.amount).trim() !== '' ? Number(pm.cash.fieldConfig.amount) : null;
          const cashNote = isCashActive ? (pm.cash.fieldConfig?.clientNote || '') : '';
          pmRows.push({
            storeId,
            methodKey: 'cash',
            name: 'Efectivo',
            isActive: isCashActive,
            instructions: isCashActive ? (pm.cash.instructions || null) : null,
            adjustmentOption: cashOpt,
            adjustmentUnit: pm.cash.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
            adjustmentAmount: cashAmt,
            clientNote: cashNote,
          });
        }

        if (pm.transfer) {
          const isTransferActive = pm.transfer.isActive ?? true;
          const transferOpt = isTransferActive ? (pm.transfer.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.transfer.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
          const transferAmt = isTransferActive && transferOpt !== 'ninguna_opcion' && pm.transfer.fieldConfig?.amount != null && String(pm.transfer.fieldConfig.amount).trim() !== '' ? Number(pm.transfer.fieldConfig.amount) : null;
          const transferNote = isTransferActive ? (pm.transfer.fieldConfig?.clientNote || '') : '';
          pmRows.push({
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
          });
        }

        if (pm.coordinate) {
          const isCoordActive = pm.coordinate.isActive ?? true;
          const coordOpt = isCoordActive ? (pm.coordinate.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.coordinate.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
          const coordAmt = isCoordActive && coordOpt !== 'ninguna_opcion' && pm.coordinate.fieldConfig?.amount != null && String(pm.coordinate.fieldConfig.amount).trim() !== '' ? Number(pm.coordinate.fieldConfig.amount) : null;
          const coordNote = isCoordActive ? (pm.coordinate.fieldConfig?.clientNote || '') : '';
          pmRows.push({
            storeId,
            methodKey: 'coordinate',
            name: 'A coordinar',
            isActive: isCoordActive,
            instructions: isCoordActive ? (pm.coordinate.instructions || null) : null,
            adjustmentOption: coordOpt,
            adjustmentUnit: pm.coordinate.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
            adjustmentAmount: coordAmt,
            clientNote: coordNote,
          });
        }

        if (pm.yapePlin) {
          const isYapeActive = pm.yapePlin.isActive ?? true;
          const yapeOpt = isYapeActive ? (pm.yapePlin.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.yapePlin.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
          const yapeAmt = isYapeActive && yapeOpt !== 'ninguna_opcion' && pm.yapePlin.fieldConfig?.amount != null && String(pm.yapePlin.fieldConfig.amount).trim() !== '' ? Number(pm.yapePlin.fieldConfig.amount) : null;
          const yapeNote = isYapeActive ? (pm.yapePlin.fieldConfig?.clientNote || '') : '';
          pmRows.push({
            storeId,
            methodKey: 'yapePlin',
            name: 'Yape / Plin',
            isActive: isYapeActive,
            phone: isYapeActive ? (pm.yapePlin.phone || null) : null,
            accountHolder: isYapeActive ? (pm.yapePlin.holderName || null) : null,
            adjustmentOption: yapeOpt,
            adjustmentUnit: pm.yapePlin.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
            adjustmentAmount: yapeAmt,
            clientNote: yapeNote,
          });
        }

        if (pmRows.length > 0) {
          fallbackTasks.push(
            Promise.resolve(supabase.from('store_payment_methods').upsert(pmRows, { onConflict: 'storeId,methodKey' }))
          );
        }
      }

      if (updatedSettings.orderFields && Array.isArray(updatedSettings.orderFields)) {
        fallbackTasks.push(
          (async () => {
            const incoming = updatedSettings.orderFields!;
            const rows = incoming.map((f, i) => {
              const sysKey = resolveSystemKey(f);
              const row: Record<string, unknown> = {
                storeId,
                name: f.name,
                isActive: f.isActive ?? true,
                isRequired: f.isRequired ?? false,
                description: f.description || '',
                clientNote: f.clientNote || '',
                type: f.type || 'text',
                options: resolveOrderFieldOptions({ ...f, systemKey: sysKey }),
                optionNotes: f.optionNotes || [],
                shippingService: sysKey === 'entrega' ? (f.shippingService || 'costo-fijo') : null,
                fixedShippingCost:
                  sysKey === 'entrega' && (f.shippingService || 'costo-fijo') === 'costo-fijo'
                    ? String(Number(f.fixedShippingCost) || 0)
                    : null,
                systemKey: sysKey,
                sortOrder: i,
              };
              if (!sysKey) row.id = f.id || (globalThis.crypto as Crypto).randomUUID();
              return row;
            });

            const sys = rows.filter((r) => r.systemKey);
            const custom = rows.filter((r) => !r.systemKey);
            const keepIds = custom.map((r) => String(r.id));

            const [{ error: sysErr }, { error: customErr }, { data: existing }] = await Promise.all([
              sys.length > 0 ? supabase.from('order_fields').upsert(sys, { onConflict: 'storeId,systemKey' }) : Promise.resolve({ error: null }),
              custom.length > 0 ? supabase.from('order_fields').upsert(custom, { onConflict: 'id' }) : Promise.resolve({ error: null }),
              supabase.from('order_fields').select('id, name, systemKey').eq('storeId', storeId),
            ]);

            if (sysErr) throw new Error(`No se pudieron guardar los campos base: ${sysErr.message}`);
            if (customErr) throw new Error(`No se pudieron guardar los campos adicionales: ${customErr.message}`);

            const toDelete = (existing || []).filter((r: any) => !resolveSystemKey(r) && !keepIds.includes(r.id)).map((r: any) => r.id);
            if (toDelete.length > 0) {
              await supabase.from('order_fields').delete().eq('storeId', storeId).in('id', toDelete);
            }
          })()
        );
      }

      if (updatedSettings.coupons && Array.isArray(updatedSettings.coupons) && updatedSettings.coupons.length > 0) {
        fallbackTasks.push(
          Promise.resolve(
            supabase.from('coupons').upsert(
              updatedSettings.coupons.map((c) => ({
                id: c.id || `coup_${Date.now()}_${c.code}`,
                storeId,
                code: c.code,
                title: c.title || '',
                description: c.description || '',
                type: c.type || 'percentage',
                value: String(c.value),
                minPurchase: c.minPurchase ? String(c.minPurchase) : '0',
                expirationDate: c.expirationDate || null,
                isActive: c.isActive ?? true,
              })),
              { onConflict: 'id' }
            )
          )
        );
      }

      if (updatedSettings.businessHoursSchedule && Array.isArray(updatedSettings.businessHoursSchedule)) {
        fallbackTasks.push(
          Promise.all(
            updatedSettings.businessHoursSchedule.map(async (s) => {
              const dayKey = s.day === 'Miércoles' ? 'Miercoles' : s.day === 'Sábado' ? 'Sabado' : s.day;
              const modeDb = s.mode === 'abierto-24h' ? 'abierto_24h' : s.mode === 'cerrado' ? 'cerrado' : 'con_horarios';

              const { data: schedRow } = await supabase
                .from('day_schedules')
                .upsert({ storeId, day: dayKey, mode: modeDb }, { onConflict: 'storeId,day' })
                .select('id')
                .single();

              if (schedRow?.id && s.ranges && Array.isArray(s.ranges)) {
                await supabase.from('time_ranges').delete().eq('scheduleId', schedRow.id);
                if (modeDb === 'con_horarios' && s.ranges.length > 0) {
                  await supabase.from('time_ranges').insert(
                    s.ranges.map((r, rIdx) => ({
                      id: r.id || `tr_${Date.now()}_${rIdx}`,
                      scheduleId: schedRow.id,
                      open: r.open,
                      close: r.close,
                    }))
                  );
                }
              }
            })
          )
        );
      }

      if (updatedSettings.shippingZones !== undefined && Array.isArray(updatedSettings.shippingZones)) {
        fallbackTasks.push(
          (async () => {
            const validTemplates = new Set(['motorizado', 'shalom', 'olva', 'recojo_tienda', 'personalizado']);
            const validCostModes = new Set(['gratis', 'fijo', 'rango', 'transportista']);
            const rawZones = updatedSettings.shippingZones as any[];

            const candidateZoneIds = rawZones.map((z) => String(z?.id || '').trim()).filter(Boolean);
            const { data: collidingZones } = candidateZoneIds.length
              ? await supabase
                  .from('shipping_zones')
                  .select('id')
                  .in('id', candidateZoneIds)
                  .neq('storeId', storeId)
              : { data: [] as any[] };
            const badZoneIds = new Set((collidingZones || []).map((z: any) => z.id));

            const candidateDtIds = rawZones
              .flatMap((z) => (Array.isArray(z?.deliveryTypes) ? z.deliveryTypes : []))
              .map((dt) => String(dt?.id || '').trim())
              .filter(Boolean);
            const { data: collidingDts } = candidateDtIds.length
              ? await supabase
                  .from('shipping_delivery_types')
                  .select('id, shipping_zones!inner(storeId)')
                  .in('id', candidateDtIds)
              : { data: [] as any[] };
            const badDtIds = new Set(
              (collidingDts || [])
                .filter((dt: any) => dt?.shipping_zones?.storeId && dt.shipping_zones.storeId !== storeId)
                .map((dt: any) => dt.id)
            );

            await supabase.from('shipping_zones').delete().eq('storeId', storeId);

            for (let zIdx = 0; zIdx < rawZones.length; zIdx++) {
              const z = rawZones[zIdx];
              if (!z) continue;
              const rawZoneId = String(z.id || '').trim();
              const zoneId =
                rawZoneId && !badZoneIds.has(rawZoneId)
                  ? rawZoneId
                  : `${storeId}_${rawZoneId || globalThis.crypto.randomUUID()}`;

              await supabase.from('shipping_zones').insert({
                id: zoneId,
                storeId,
                name: String(z.name || 'Zona').trim() || 'Zona',
                isActive: z.isActive !== false,
                regions: Array.isArray(z.regions) ? z.regions.map((r: any) => String(r)) : [],
                sortOrder: zIdx,
              });

              const dts = Array.isArray(z.deliveryTypes) ? z.deliveryTypes : [];
              for (let dtIdx = 0; dtIdx < dts.length; dtIdx++) {
                const dt = dts[dtIdx];
                if (!dt) continue;
                const rawDtId = String(dt.id || '').trim();
                const dtId =
                  rawDtId && !badDtIds.has(rawDtId)
                    ? rawDtId
                    : `${zoneId}_${rawDtId || globalThis.crypto.randomUUID()}`;
                const template = validTemplates.has(String(dt.template || '')) ? String(dt.template) : 'personalizado';
                const costMode = validCostModes.has(String(dt.costMode || '')) ? String(dt.costMode) : 'fijo';

                await supabase.from('shipping_delivery_types').insert({
                  id: dtId,
                  zoneId,
                  template,
                  customName: dt.customName ? String(dt.customName) : null,
                  isReady: Boolean(dt.isReady),
                  costMode,
                  fixedCost: dt.fixedCost != null && String(dt.fixedCost) !== '' ? String(dt.fixedCost) : null,
                  minCost: dt.minCost != null && String(dt.minCost) !== '' ? String(dt.minCost) : null,
                  maxCost: dt.maxCost != null && String(dt.maxCost) !== '' ? String(dt.maxCost) : null,
                  freeShippingFrom: dt.freeShippingFrom != null && String(dt.freeShippingFrom) !== '' ? String(dt.freeShippingFrom) : null,
                  carrierReference: dt.carrierReference ? String(dt.carrierReference) : null,
                  deliveryDaysMode: String(dt.deliveryDaysMode || 'Todos los días'),
                  otherSchedulesNote: dt.otherSchedulesNote ? String(dt.otherSchedulesNote) : null,
                  pickupPointName: dt.pickupPointName ? String(dt.pickupPointName) : null,
                  pickupAddress: dt.pickupAddress ? String(dt.pickupAddress) : null,
                  pickupMapsUrl: dt.pickupMapsUrl ? String(dt.pickupMapsUrl) : null,
                  pickupReadyValue: dt.pickupReadyValue != null && String(dt.pickupReadyValue) !== '' ? String(dt.pickupReadyValue) : null,
                  pickupReadyUnit: dt.pickupReadyUnit ? String(dt.pickupReadyUnit) : null,
                  pickupCutoffTime: dt.pickupCutoffTime ? String(dt.pickupCutoffTime) : null,
                  pickupPromiseText: dt.pickupPromiseText ? String(dt.pickupPromiseText) : null,
                  pickupPromiseAuto: typeof dt.pickupPromiseAuto === 'boolean' ? dt.pickupPromiseAuto : null,
                  paymentAhead: Boolean(dt.paymentAhead),
                  paymentOnDelivery: dt.paymentOnDelivery !== undefined ? Boolean(dt.paymentOnDelivery) : true,
                  allowPartialPayments: Boolean(dt.allowPartialPayments),
                  partialPaymentUnit: String(dt.partialPaymentUnit || '%'),
                  partialPaymentMin: dt.partialPaymentMin != null && String(dt.partialPaymentMin) !== '' ? String(dt.partialPaymentMin) : null,
                  requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields.map((rf: any) => String(rf)) : [],
                  customGuideField: dt.customGuideField ? String(dt.customGuideField) : null,
                  additionalRules: dt.additionalRules ? String(dt.additionalRules) : null,
                  sortOrder: dtIdx,
                });

                const schedules = Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : [];
                if (schedules.length > 0) {
                  await supabase.from('shipping_schedule_promises').insert(
                    schedules.map((sp: any, spIdx: number) => ({
                      id: `${dtId}_sp_${spIdx}_${Date.now()}`,
                      deliveryTypeId: dtId,
                      from: String(sp?.from || '00:00'),
                      to: String(sp?.to || '00:00'),
                      promise: String(sp?.promise || ''),
                      sortOrder: spIdx,
                    }))
                  );
                }

                const pickupHours = Array.isArray(dt.pickupHours) ? dt.pickupHours : [];
                for (let phIdx = 0; phIdx < pickupHours.length; phIdx++) {
                  const ph = pickupHours[phIdx];
                  if (!ph?.day) continue;
                  const { data: phRow } = await supabase
                    .from('shipping_pickup_day_schedules')
                    .insert({
                      deliveryTypeId: dtId,
                      day: String(ph.day),
                      isOpen: ph.isOpen !== false,
                      sortOrder: phIdx,
                    })
                    .select('id')
                    .maybeSingle();
                  const slots = Array.isArray(ph.slots) ? ph.slots : [];
                  if (phRow?.id && slots.length > 0) {
                    await supabase.from('shipping_pickup_time_slots').insert(
                      slots.map((sl: any, sIdx: number) => ({
                        pickupDayId: phRow.id,
                        open: String(sl?.open || '09:00'),
                        close: String(sl?.close || '18:00'),
                        sortOrder: sIdx,
                      }))
                    );
                  }
                }
              }
            }
          })()
        );
      }

      if (updatedSettings.paymentConfig && typeof updatedSettings.paymentConfig === 'object') {
        fallbackTasks.push(
          (async () => {
            const pc = updatedSettings.paymentConfig as any;
            const cfgId = `paycfg_${storeId}`;
            const validTimings = new Set(['al_confirmar', 'antes_enviar', 'contraentrega']);
            const paymentTiming = validTimings.has(String(pc.paymentTiming || ''))
              ? String(pc.paymentTiming)
              : 'al_confirmar';
            const qrImages = Array.isArray(pc.qrImages)
              ? pc.qrImages.map((u: any) => String(u || '').trim()).filter((u: string) => Boolean(u) && !u.startsWith('blob:') && !u.startsWith('data:'))
              : [];

            const { data: upCfg } = await supabase
              .from('store_payment_configs')
              .upsert(
                {
                  id: cfgId,
                  storeId,
                  onlinePaymentEnabled: Boolean(pc.onlinePaymentEnabled),
                  mercadoPagoConnected: Boolean(pc.mercadoPagoConnected),
                  mercadoPagoAccountLabel: String(pc.mercadoPagoAccountLabel || ''),
                  mercadoPagoConnectedAt: pc.mercadoPagoConnectedAt ? String(pc.mercadoPagoConnectedAt) : null,
                  paymentTiming,
                  qrAttachmentEnabled: Boolean(pc.qrAttachmentEnabled),
                  qrImages,
                  notifyNewReceipts: Boolean(pc.notifyNewReceipts),
                  notifyBuyerRejection: pc.notifyBuyerRejection !== undefined ? Boolean(pc.notifyBuyerRejection) : true,
                },
                { onConflict: 'storeId' }
              )
              .select('id')
              .maybeSingle();

            const resolvedCfgId = upCfg?.id || cfgId;
            if (Array.isArray(pc.manualMethods)) {
              await supabase.from('store_manual_payment_methods').delete().eq('storeId', storeId);
              if (pc.manualMethods.length > 0) {
                await supabase.from('store_manual_payment_methods').insert(
                  pc.manualMethods.map((m: any, mIdx: number) => ({
                    id: `${storeId}_pm_${mIdx}_${Date.now()}`,
                    storeId,
                    paymentConfigId: resolvedCfgId,
                    name: String(m?.name || 'Método').trim() || 'Método',
                    instructions: String(m?.instructions || ''),
                    category: String(m?.category || 'Otro'),
                    isActive: m?.isActive !== false,
                    sortOrder: mIdx,
                  }))
                );
              }
            }
          })()
        );
      }

      if (fallbackTasks.length > 0) {
        await Promise.all(fallbackTasks);
      }
      return { success: true, newUsername: targetUsername };
    } catch (e: any) {
      console.warn('Error sincronizando con Supabase:', e);
      return {
        success: false,
        error: serverErrorMsg || e?.message || 'Error al guardar configuración en la base de datos.',
      };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración.' };
  }
}

export async function connectShalomIntegrationApi(
  storeSlug: string,
  payload: { action?: 'connect' | 'disconnect'; accountUser?: string; password?: string; originAgency?: string }
): Promise<{ success: boolean; error?: string; integration?: StoreSettings['shalomIntegration'] }> {
  try {
    const cleanSlug = sanitizeSlug(storeSlug);
    if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };
    let authHeader = await getClientAuthHeader();
    let res = await fetch('/api/store/integrations/shalom', {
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
        res = await fetch('/api/store/integrations/shalom', {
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
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo actualizar la integración con Shalom Pro.' };
    }
    return { success: true, integration: data.integration };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión con Shalom Pro' };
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

      const { data: byName } = await supabase
        .from('stores')
        .select('id, userId, username, balance')
        .ilike('businessName', clean)
        .limit(1)
        .maybeSingle();
      if (byName?.id) return cacheStoreRecord(byName);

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
export async function refreshBalanceData(
  slug: string
): Promise<{ storeId: string; balance: number; transactions: BalanceTransaction[] } | null> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return null;

  const mapTxList = (txData: any[]): BalanceTransaction[] =>
    (txData || []).map((t: any) => {
      const isPureBonus = (t.title && /bienvenida/i.test(t.title)) || (t.id && /^tx[-_]bono/i.test(t.id)) || (t.bonusAmount && Number(t.bonusAmount) === Number(t.amount));
      const amountNum = Number(t.amount || 0);
      const bonusNum = (!isPureBonus && t.bonusAmount) ? Number(t.bonusAmount) : undefined;
      const totalCredit = t.totalCredit ? Number(t.totalCredit) : (isPureBonus ? (amountNum || Number(t.bonusAmount) || 15.00) : (amountNum + (bonusNum || 0)));

      return {
        id: t.id,
        type: t.type,
        title: t.title,
        amount: amountNum,
        bonusAmount: bonusNum,
        totalCredit,
        date: t.date || (t.createdAt ? new Date(t.createdAt).toLocaleString('es-PE') : new Date().toLocaleString('es-PE')),
        status: t.status,
        receiptUrl: t.receiptUrl || undefined,
        receiptName: t.receiptName || undefined,
        operationCode: t.operationCode || undefined,
        planName: t.planName || undefined,
        approvedAt: t.approvedAt || undefined,
      };
    });

  // 1. Ruta rápida vía servidor (1 RTT en PostgreSQL con caché de JWKS)
  try {
    let authHeader = await getClientAuthHeader();
    let res = await fetch(`/api/store/${encodeURIComponent(cleanSlug)}/balance`, {
      credentials: 'include',
      cache: 'no-store',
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
          cache: 'no-store',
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
}

export async function toggleStoreDisabledStatus(
  storeSlug: string,
  isDisabled: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSlug = (storeSlug || '').toLowerCase().trim();
    const resolvedReason = isDisabled ? 'Tienda pausada temporalmente' : null;

    // 1. Ruta del servidor (evita que trg_protect_store_admin_fields bloquee al dueño autenticado)
    try {
      const srvRes = await fetchWithAuthRetry('/api/store/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeSlug: cleanSlug,
          settings: { isDisabled, disabledReason: resolvedReason },
        }),
      });
      const srvData = await srvRes.json().catch(() => null);
      if (srvRes.ok && srvData?.success) {
        return { success: true };
      }
      if (srvRes.status === 401 || srvRes.status === 403 || srvRes.status === 400) {
        return { success: false, error: srvData?.error || 'No se pudo actualizar estado de la tienda' };
      }
    } catch {}

    // 2. Fallback directo a Supabase
    const store = await resolveStoreRecord(storeSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada' };
    }

    const { error } = await supabase
      .from('stores')
      .update({
        isDisabled,
        disabledReason: resolvedReason,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', store.id);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar estado' };
  }
}

export async function updateStorePaymentMethodInSupabase(
  storeSlug: string,
  methodKey: 'cash' | 'transfer' | 'coordinate' | 'yapePlin',
  fields: any
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSlug = (storeSlug || '').toLowerCase().trim();
    const isAct = fields.isActive ?? true;
    const optionLabel =
      fields.adjustmentOption === 'Descuento' || fields.adjustmentOption === 'descuento'
        ? 'Descuento'
        : fields.adjustmentOption === 'Recargo' || fields.adjustmentOption === 'recargo'
        ? 'Recargo'
        : 'Ninguna opción';
    const unitLabel = fields.adjustmentUnit === 'porcentaje' || fields.adjustmentUnit === '%' ? '%' : 'S/';

    try {
      const srvRes = await fetchWithAuthRetry('/api/store/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeSlug: cleanSlug,
          settings: {
            paymentMethods: {
              [methodKey]: {
                ...fields,
                isActive: isAct,
                holderName: fields.holderName || fields.accountHolder || undefined,
                accountHolder: fields.accountHolder || fields.holderName || undefined,
                fieldConfig: fields.fieldConfig || {
                  option: optionLabel,
                  unit: unitLabel,
                  amount: fields.adjustmentAmount != null ? String(fields.adjustmentAmount) : '',
                  clientNote: fields.clientNote || '',
                },
              },
            },
          },
        }),
      });
      const srvData = await srvRes.json().catch(() => null);
      if (srvRes.ok && srvData?.success) {
        return { success: true };
      }
      if (srvRes.status >= 400 && srvRes.status < 500 && srvRes.status !== 401 && srvRes.status !== 404 && srvData?.error) {
        return { success: false, error: srvData.error };
      }
    } catch {}

    const store = await resolveStoreRecord(storeSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada' };
    }

    const adjOpt = isAct ? (fields.adjustmentOption === 'Descuento' ? 'descuento' : fields.adjustmentOption === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
    const adjAmt = isAct && adjOpt !== 'ninguna_opcion' && fields.adjustmentAmount != null && fields.adjustmentAmount !== '' ? Number(fields.adjustmentAmount) : null;

    const payload: Record<string, any> = {
      storeId: store.id,
      methodKey,
      name: methodKey === 'cash' ? 'Efectivo' : methodKey === 'transfer' ? 'Transferencia' : methodKey === 'yapePlin' ? 'Yape / Plin' : 'A coordinar',
      isActive: isAct,
      instructions: isAct ? (fields.instructions || null) : null,
      bankName: isAct ? (fields.bankName || null) : null,
      accountHolder: isAct ? (fields.accountHolder || fields.holderName || null) : null,
      accountNumber: isAct ? (fields.accountNumber || null) : null,
      cciOrAlias: isAct ? (fields.cciOrAlias || null) : null,
      phone: isAct ? (fields.phone || null) : null,
      adjustmentOption: adjOpt,
      adjustmentUnit: fields.adjustmentUnit || 'dolar',
      adjustmentAmount: adjAmt,
      clientNote: isAct ? (fields.clientNote || '') : '',
    };

    const { error } = await supabase
      .from('store_payment_methods')
      .upsert(payload, { onConflict: 'storeId,methodKey' });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar medio de pago' };
  }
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
    badges: product.badges || [],
    isArchived: product.isArchived ?? false,
    weight: product.weight || null,
    depth: product.depth || null,
    height: product.height || null,
    width: product.width || null,
    sku: typeof product.sku === 'string' && product.sku.trim() ? product.sku.trim() : null,
    barcode: typeof product.barcode === 'string' && product.barcode.trim() ? product.barcode.trim() : null,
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

  await Promise.all([
    (async () => {
      try {
        await supabase.rpc('sync_store_product_limits', { p_store_id: store.id });
      } catch {}
    })(),
    cleanupEmptyCategoriesInSupabase(store.id),
  ]);

  if (product.variants && Array.isArray(product.variants) && product.variants.length > 0) {
    const nowTs = Date.now();
    await Promise.all(
      product.variants.map(async (v, vIdx) => {
        const vId = v.id || `var_${nowTs}_${vIdx}`;
        const { error: vErr } = await supabase.from('product_variants').upsert({
          id: vId,
          productId: product.id,
          title: v.title,
          isRequired: v.isRequired ?? false,
          selectionType: v.selectionType || 'una',
          minSelections: v.minSelections ?? null,
          maxSelections: v.maxSelections ?? null,
          sortOrder: vIdx,
        });
        if (vErr) console.warn('Error guardando variante:', vErr.message);

        if (v.options && Array.isArray(v.options) && v.options.length > 0) {
          await Promise.all(
            v.options.map((opt, oIdx) => {
              const optId = opt.id || `opt_${nowTs}_${vIdx}_${oIdx}`;
              const optHasStk = opt.hasStock ?? false;
              return supabase.from('product_variant_options').upsert({
                id: optId,
                variantId: vId,
                name: opt.name,
                price: opt.price || 0,
                hasStock: optHasStk,
                stockQuantity: optHasStk ? (opt.stockQuantity ?? null) : null,
                visible: opt.visible ?? true,
                sku: typeof opt.sku === 'string' && opt.sku.trim() ? opt.sku.trim() : null,
                barcode: typeof opt.barcode === 'string' && opt.barcode.trim() ? opt.barcode.trim() : null,
                sortOrder: oIdx,
              });
            })
          );
        }
      })
    );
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

  const hasVariants = valid.some((p) => Array.isArray(p.variants) && p.variants.length > 0);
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
  let dbDeleted = false;

  // 1. Eliminación en el backend con verificación de permisos y cascada en PostgreSQL (limpia R2 de forma segura)
  try {
    const res = await fetchWithAuthRetry('/api/products/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, storeSlug: cleanSlug }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success) return { success: true, mediaCleanedOnServer: true };
    }
  } catch (apiErr) {
    console.warn('API /api/products/delete fallback a Supabase client:', apiErr);
  }

  // 2. Eliminación directa en Supabase
  try {
    const { error: sbErr } = await supabase.from('products').delete().eq('id', productId);
    if (!sbErr) dbDeleted = true;

    if (cleanSlug) {
      const store = await resolveStoreRecord(cleanSlug);
      if (store?.id) {
        await supabase.rpc('sync_store_product_limits', { p_store_id: store.id });
        await cleanupEmptyCategoriesInSupabase(store.id);
      }
    }
  } catch (err) {
    console.warn('Error eliminando producto de Supabase:', err);
  }

  return { success: dbDeleted, mediaCleanedOnServer: false };
}

export async function cancelAndDowngradeToFreePlan(storeSlug: string): Promise<{ success: boolean; error?: string; subscription?: any }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    try {
      const res = await fetchWithAuthRetry('/api/plans/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return { success: true, subscription: json.subscription };
      }
      if (res.status >= 400 && res.status < 500 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return { success: false, error: 'Tienda no encontrada.' };

    const { data, error } = await supabase.rpc('cancel_and_downgrade_to_free_plan', {
      p_store_id: store.id,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, subscription: data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error inesperado al dar de baja el plan.' };
  }
}

export async function syncStoreProductLimits(storeSlug: string): Promise<any> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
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
    } catch {}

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

  try {
    try {
      const res = await fetchWithAuthRetry('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, name: cleanCat }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('categories').upsert({
      id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      storeId: store.id,
      name: cleanCat,
    }, { onConflict: 'storeId,name' });
  } catch (err) {
    console.warn('Error agregando categoría a Supabase:', err);
  }
}

async function cleanupEmptyCategoriesInSupabase(storeId: string): Promise<void> {
  if (!storeId) return;
  try {
    const [{ data: cats }, { data: prods }] = await Promise.all([
      supabase.from('categories').select('id').eq('storeId', storeId),
      supabase.from('products').select('categoryId').eq('storeId', storeId),
    ]);
    if (!cats || cats.length === 0) return;
    const usedIds = new Set((prods || []).map((p: any) => p.categoryId).filter(Boolean));
    const emptyIds = cats
      .filter((c: any) => !usedIds.has(c.id))
      .map((c: any) => c.id);
    if (emptyIds.length > 0) {
      await supabase.from('categories').delete().in('id', emptyIds);
    }
  } catch (err) {
    console.warn('Error limpiando categorías vacías en Supabase:', err);
  }
}

export async function syncCategoryRenameToSupabase(oldName: string, newName: string, storeSlug: string): Promise<void> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  const cleanSlug = storeSlug.toLowerCase().trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

  try {
    try {
      const res = await fetchWithAuthRetry('/api/categories/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, oldName: cleanOld, newName: cleanNew }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('categories').update({ name: cleanNew }).eq('storeId', store.id).eq('name', cleanOld);
  } catch (err) {
    console.warn('Error renombrando categoría en Supabase:', err);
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
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success) return true;
    }
  } catch (apiErr) {
    console.warn('API /api/catalog/reorder fallback a Supabase:', apiErr);
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return false;

    const { data: existingCats } = await supabase
      .from('categories')
      .select('id, name')
      .eq('storeId', store.id);

    const catByLower = new Map<string, { id: string; name: string }>();
    for (const c of existingCats || []) {
      catByLower.set(String(c.name || '').trim().toLowerCase(), { id: c.id, name: c.name });
    }

    const catOps: Promise<any>[] = [];
    for (let i = 0; i < orderedCategories.length; i++) {
      const catName = orderedCategories[i].trim();
      if (!catName) continue;
      const existing = catByLower.get(catName.toLowerCase());
      if (existing) {
        catOps.push(supabase.from('categories').update({ sortOrder: i }).eq('id', existing.id) as unknown as Promise<any>);
      } else {
        const newId = `cat_${Date.now()}_${i}`;
        catOps.push(
          (async () => {
            const { data: created } = await supabase
              .from('categories')
              .insert({ id: newId, storeId: store.id, name: catName, sortOrder: i })
              .select('id, name')
              .single();
            if (created?.id) {
              catByLower.set(catName.toLowerCase(), { id: created.id, name: created.name });
            }
          })()
        );
      }
    }
    if (catOps.length > 0) await Promise.all(catOps);

    if (prodPayload.length > 0) {
      await Promise.all(
        prodPayload.map((p) => {
          const matched = catByLower.get(p.category.toLowerCase());
          return supabase
            .from('products')
            .update({
              categoryId: matched?.id || null,
              sortOrder: p.sortOrder,
              updatedAt: new Date().toISOString(),
            })
            .eq('id', p.id)
            .eq('storeId', store.id);
        })
      );
    }

    await cleanupEmptyCategoriesInSupabase(store.id);
    return true;
  } catch (err) {
    console.warn('Error sincronizando orden del catálogo en Supabase:', err);
    return false;
  }
}

export async function deleteCouponFromSupabase(couponIdOrCode: string, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    try {
      const res = await fetchWithAuthRetry('/api/coupons/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, couponIdOrCode }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    await supabase.from('coupons').delete().eq('storeId', store.id).or(`id.eq.${couponIdOrCode.replace(/[^A-Za-z0-9_-]/g, '')},code.eq.${couponIdOrCode.replace(/[^A-Za-z0-9_-]/g, '')}`);
  } catch (err) {
    console.warn('Error eliminando cupón en Supabase:', err);
  }
}

export async function deleteOrderFieldFromSupabase(fieldId: string, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    try {
      const res = await fetchWithAuthRetry('/api/order-fields/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, fieldId }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;
    // Solo campos personalizados: los campos base (systemKey) nunca se eliminan.
    await supabase.from('order_fields').delete().eq('storeId', store.id).eq('id', fieldId).is('systemKey', null);
  } catch (err) {
    console.warn('Error eliminando campo adicional en Supabase:', err);
  }
}

/**
 * Cambia el estado. El stock lo descuenta/devuelve el trigger orders_after_status_stock
 * en la base de datos según el estado (ver migración 20261108080000_order_stock_by_status).
 */
export async function updateOrderStatusInSupabase(orderId: string, status: OrderStatus, _storeSlug?: string): Promise<boolean> {
  // 1. Intento rápido vía API AJAX del backend (atómico en PostgreSQL)
  try {
    const res = await fetchWithAuthRetry('/api/orders/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success) return true;
    }
  } catch {}

  // 2. Fallback complementario directo a Supabase
  try {
    const { error } = await supabase.from('orders').update({ status: orderStatusToDb(status) }).eq('id', orderId);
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
    if (payload.status) {
      const ok = await updateOrderStatusInSupabase(orderId, payload.status);
      if (ok) return { success: true };
    }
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
  // 1. Intento vía API AJAX del backend (valida autenticación, propietario e inmutabilidad de finalizados)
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
    if (res.status >= 400 && res.status < 500) {
      return {
        success: false,
        error: json?.error || 'No se pudo eliminar el pedido',
      };
    }
  } catch {}

  // 2. Fallback directo a Supabase solo si el backend no respondió o devolvió 5xx
  try {
    const { error } = await supabase.from('orders').delete().eq('id', orderId);
    if (error) {
      return { success: false, error: error.message || 'No se pudo eliminar el pedido' };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Error eliminando pedido de Supabase:', err);
    return { success: false, error: err?.message || 'Error al eliminar el pedido' };
  }
}

export async function createOrderInSupabase(
  order: Order,
  storeSlug: string
): Promise<{ success: boolean; order?: Order; error?: string }> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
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
      if (res.status >= 400 && res.status < 500) {
        return { success: false, error: json?.error || 'Error validando el pedido' };
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return { success: false, error: 'Tienda no encontrada' };

    await supabase.from('orders').insert({
      id: order.id,
      storeId: store.id,
      amount: order.amount,
      currency: order.currency || 'PEN',
      status: orderStatusToDb(order.status || 'Pendiente'),
      workflowStage: order.workflowStage || undefined,
      paymentCondition: order.paymentCondition || undefined,
      pendingPaymentAmount: order.pendingPaymentAmount ?? undefined,
      paidAmount: order.paidAmount ?? undefined,
      salesChannel: order.salesChannel || null,
      orderOrigin: order.orderOrigin || null,
      customerId: order.customerId || null,
      customerName: order.customerName || null,
      customerPhone: order.customerPhone || null,
      customerEmail: order.customerEmail || null,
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
          variantOptionIds: it.variantOptionIds || [],
        }))
      );
    }
    return { success: true, order };
  } catch (err: any) {
    console.warn('Error creando pedido en Supabase:', err);
    return { success: false, error: err?.message || 'Error creando pedido' };
  }
}

export async function addBalanceTransactionToSupabase(tx: BalanceTransaction, storeSlug: string): Promise<void> {
  const cleanSlug = storeSlug.toLowerCase().trim();
  try {
    try {
      const res = await fetchWithAuthRetry('/api/balance/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, transaction: tx }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success) return;
      }
      if (res.status >= 400 && res.status < 500) {
        return;
      }
    } catch {}

    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) return;

    await supabase.from('balance_transactions').insert({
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
      planName: tx.planName || null,
      approvedAt: tx.approvedAt || null,
    });
  } catch (err) {
    console.warn('Error registrando transacción en Supabase:', err);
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
        return {
          success: true,
          newBalance: Number(json.newBalance),
          txId: json.txId || txId,
          expiryDate: json.expiryDate || calculatedExpiryIso,
        };
      }
      if (res.status >= 400 && res.status < 500 && json?.error) {
        return { success: false, error: json.error };
      }
    } catch {}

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
      return { 
        success: false, 
        error: rpcErr.message || 'Error al procesar el pago del plan en el servidor.' 
      };
    }

    if (!rpcRes?.success) {
      return { 
        success: false, 
        error: rpcRes?.error || 'Saldo insuficiente o tienda no encontrada.' 
      };
    }

    return { 
      success: true, 
      newBalance: Number(rpcRes.newBalance), 
      txId: rpcRes.txId || txId,
      expiryDate: rpcRes.expiryDate || calculatedExpiryIso
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error de conexión al procesar el cobro.'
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

export async function fetchNewsFromSupabase(
  storeId?: string,
  username?: string,
  forceFresh: boolean = false,
  signal?: AbortSignal
): Promise<any[]> {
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
    let query = supabase.from('news').select('*').eq('isPublished', true);
    if (storeId) {
      query = query.or(`storeId.is.null,storeId.eq.${storeId}`);
    } else {
      query = query.is('storeId', null);
    }
    const { data, error } = await query.order('createdAt', { ascending: false });
    if (!error && Array.isArray(data)) {
      return data;
    }
  } catch (err) {
    console.warn('Error al consultar tabla news en Supabase:', err);
  }
  return [];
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
    balance: Number(rawStore?.balance) || 15.0,
    primaryColor: rawStore?.primaryColor || '#1e5144',
    highlightMessage: rawStore?.highlightMessage || '¡Bienvenido a nuestra tienda online!',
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
        balance: Number(rpcRes.initialBalance) || 15.00,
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

export async function saveCajaCustomerToDB(
  storeSlug: string,
  input: {
    name?: string;
    phone?: string;
    countryCode?: string;
    email?: string;
    docType?: string;
    docNumber?: string;
    notes?: string;
  }
): Promise<{ success: boolean; customer?: StoreCustomer; error?: string }> {
  let cleanSlug = sanitizeSlug(storeSlug || '');
  if (!cleanSlug) {
    const sess = getActiveSession();
    if (sess?.slug) cleanSlug = sanitizeSlug(sess.slug);
  }
  if (!cleanSlug) {
    return { success: false, error: 'No se encontró la tienda activa.' };
  }

  const cleanName = String(input.name || '').trim();
  const cleanPhone = String(input.phone || '').trim();
  const cleanCountry = String(input.countryCode || '+51').trim() || '+51';
  if (!cleanName && !cleanPhone) {
    return { success: false, error: 'Ingresa un nombre o teléfono de WhatsApp.' };
  }

  try {
    const res = await fetchWithAuthRetry('/api/caja/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        name: cleanName,
        phone: cleanPhone,
        countryCode: cleanCountry,
        email: input.email?.trim() || undefined,
        docType: input.docType?.trim() || undefined,
        docNumber: input.docNumber?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.customer) {
      const c = json.customer;
      return {
        success: true,
        customer: {
          id: String(c.id),
          storeId: c.storeId,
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
        },
      };
    }
    if (res.status >= 400 && res.status < 500 && res.status !== 404 && json?.error) {
      return { success: false, error: json.error };
    }
  } catch (err) {
    console.warn('API POST /api/caja/customers fallback a Supabase:', err);
  }

  try {
    const store = await resolveStoreRecord(cleanSlug);
    if (!store?.id) {
      return { success: false, error: 'Tienda no encontrada.' };
    }

    if (cleanPhone) {
      const { data: existing } = await supabase
        .from('store_customers')
        .select('*')
        .eq('storeId', store.id)
        .eq('phone', cleanPhone)
        .maybeSingle();

      if (existing) {
        const { data: updated, error: updErr } = await supabase
          .from('store_customers')
          .update({
            name: cleanName || existing.name || '',
            countryCode: cleanCountry,
            ...(input.email?.trim() ? { email: input.email.trim() } : {}),
            updatedAt: new Date().toISOString(),
          })
          .eq('id', existing.id)
          .select('*')
          .single();
        if (updErr) {
          return { success: false, error: updErr.message || 'No se pudo actualizar la clienta.' };
        }
        return {
          success: true,
          customer: {
            id: String(updated.id),
            storeId: updated.storeId,
            name: updated.name || '',
            phone: updated.phone || '',
            countryCode: updated.countryCode || '+51',
            email: updated.email || undefined,
            ordersCount: Number(updated.ordersCount || 0),
            totalSpent: updated.totalSpent != null ? Number(updated.totalSpent) : 0,
            lastOrderAt: updated.lastOrderAt || null,
            createdAt: updated.createdAt || undefined,
          },
        };
      }
    }

    const newId = `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const { data: inserted, error: insErr } = await supabase
      .from('store_customers')
      .insert({
        id: newId,
        storeId: store.id,
        name: cleanName || cleanPhone,
        phone: cleanPhone,
        countryCode: cleanCountry,
        email: input.email?.trim() || null,
        docType: input.docType?.trim() || null,
        docNumber: input.docNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        ordersCount: 0,
        totalSpent: 0,
      })
      .select('*')
      .single();

    if (insErr) {
      return { success: false, error: insErr.message || 'No se pudo guardar la clienta.' };
    }

    return {
      success: true,
      customer: {
        id: String(inserted.id),
        storeId: inserted.storeId,
        name: inserted.name || '',
        phone: inserted.phone || '',
        countryCode: inserted.countryCode || '+51',
        email: inserted.email || undefined,
        ordersCount: Number(inserted.ordersCount || 0),
        totalSpent: inserted.totalSpent != null ? Number(inserted.totalSpent) : 0,
        lastOrderAt: inserted.lastOrderAt || null,
        createdAt: inserted.createdAt || undefined,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando clienta en la base de datos.' };
  }
}
