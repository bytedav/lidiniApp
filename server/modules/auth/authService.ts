import crypto from 'node:crypto';
import type express from 'express';
import type { PrismaClient } from '@prisma/client';
import { validarNombre } from '../../../lib/reserved';
import { createServerClient } from '@supabase/ssr';
import { LRUCache } from 'lru-cache';
import {
  addResponseTiming,
  createDistributedCache,
  registerAuthMeStoreInvalidator,
} from '../../core';
import {
  fetchFullStoreByOwner,
  fetchFullStoreBySlug,
  invalidateStoreLookupCache,
} from '../store_settings';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  acceptStoreInvitationByIdInRepo,
  checkRegisterPreconditions,
  checkUserEmailExists,
  computeUserStoreCreationQuota,
  confirmAuthUserEmailByEmail,
  confirmAuthUserEmailById,
  createPendingStoreOnLogin,
  createStoreAtomicOnRegister,
  executeRegisterStoreRpc,
  fetchPendingStoreAndSaasMetaForUser,
  findActiveUserStoreMemberRoles,
  findConcurrentStoreByUserId,
  findUserStoresAndQuota,
  findDbUserByIdOrEmail,
  findLiteStoreForAuthMe,
  findOnboardingProfileByUserId,
  findRecoveryStoreForUser,
  findStoreAccessSummary,
  findStoreInvitationByMemberIdInRepo,
  findStoreUsernameByUserId,
  generateUniqueStoreSlug,
  resolveBusinessCategoryForIndustry,
  respondToStoreInvitationInRepo,
  updateUserPhoneInDb,
  upsertDbUserSafe,
  upsertOnboardingProfileInDb,
  upsertUserProfileOnSignup,
} from './authRepo';
import { verifyStoreInviteToken } from './inviteToken';
import {
  ADMIN_SESSION_COOKIE,
  APP_SESSION_COOKIE,
  clearHostOnlyCookie,
  insertOAuthAuditLogInRepo,
  isAdminSessionReauthFresh,
  parseHostGroupFromReq,
  readLocalOidcSessionFromReq,
} from '../oidc/oidcService';

// Cache en memoria de JWKS de Supabase Auth para verificar tokens JWT localmente (<1 ms, sin HTTPS)
let cachedJwks: { keys: any[] } | null = null;
let jwksFetchedAt = 0;
let jwksInFlight: Promise<{ keys: any[] } | null> | null = null;
const JWKS_TTL_MS = 15 * 60 * 1000;

export async function getCachedJwks(forceRefresh = false): Promise<{ keys: any[] } | null> {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!supabaseUrl || supabaseUrl.includes('placeholder')) return null;
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - jwksFetchedAt < JWKS_TTL_MS) {
    return cachedJwks;
  }
  if (jwksInFlight) return jwksInFlight;
  jwksInFlight = (async () => {
    try {
      const resp = await fetch(`${supabaseUrl}/auth/v1/.well-known/jwks.json`, {
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const json: any = await resp.json().catch(() => null);
        if (Array.isArray(json?.keys) && json.keys.length > 0) {
          cachedJwks = { keys: json.keys };
          jwksFetchedAt = Date.now();
          return cachedJwks;
        }
      }
    } catch {}
    return cachedJwks;
  })().finally(() => {
    jwksInFlight = null;
  });
  return jwksInFlight;
}

// Cache corto en memoria de usuarios de PostgreSQL para omitir consultas repetidas en rutas de tienda
type CachedDbUser = {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
  fullName: string;
  phone: string;
  phoneCountryCode: string;
  onboardingCompletedAt: Date | string | null;
  memberStoreRoles: Record<string, 'Admin' | 'Usuario'>;
};
const USER_CACHE_TTL_MS = 60_000;
const userCacheById = new LRUCache<string, CachedDbUser>({
  max: 2000,
  ttl: USER_CACHE_TTL_MS,
});

export function primeUserCache(
  u:
    | {
        id: string;
        email: string;
        role: string;
        isActive: boolean;
        fullName?: string | null;
        phone?: string | null;
        phoneCountryCode?: string | null;
        onboardingCompletedAt?: Date | string | null;
        memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
      }
    | null
    | undefined,
  aliasId?: string
) {
  if (!u?.id) return;
  const entry: CachedDbUser = {
    id: u.id,
    email: u.email,
    role: u.role,
    isActive: Boolean(u.isActive),
    fullName: String(u.fullName || ''),
    phone: String(u.phone || ''),
    phoneCountryCode: String(u.phoneCountryCode || '+51'),
    onboardingCompletedAt: u.onboardingCompletedAt ?? null,
    memberStoreRoles: u.memberStoreRoles ? { ...u.memberStoreRoles } : {},
  };
  userCacheById.set(u.id, entry);
  if (aliasId && aliasId !== u.id) {
    userCacheById.set(aliasId, entry);
  }
}

const authMeCache = createDistributedCache<Record<string, any>>({
  namespace: 'auth_me',
  max: 400,
  ttlMs: 15_000,
});
const userAuthMeEpoch = new Map<string, number>();
let globalAuthMeEpoch = 0;

function bumpAuthMeUserVersion(userId?: string) {
  if (!userId) {
    globalAuthMeEpoch += 1;
    userAuthMeEpoch.clear();
    authMeCache.clear();
    return;
  }
  userAuthMeEpoch.set(userId, (userAuthMeEpoch.get(userId) ?? 0) + 1);
  const keysToDelete: string[] = [];
  for (const [k, v] of authMeCache.entries()) {
    if (k.startsWith(`${userId}:`) || v?.user?.id === userId) {
      keysToDelete.push(k);
    }
  }
  for (const k of keysToDelete) {
    authMeCache.deleteSync(k);
  }
}

registerAuthMeStoreInvalidator((aliases) => {
  if (!aliases) {
    bumpAuthMeUserVersion();
    return;
  }
  const keysToDelete: string[] = [];
  for (const [k, v] of authMeCache.entries()) {
    const storeId = String(v?.store?.id || '').toLowerCase();
    const storeUser = String(v?.store?.username || '').toLowerCase();
    const matchesPrimary = (storeId && aliases.has(storeId)) || (storeUser && aliases.has(storeUser));
    const matchesList =
      Array.isArray(v?.stores) &&
      v.stores.some((s: any) => {
        const sid = String(s?.id || '').toLowerCase();
        const suser = String(s?.username || '').toLowerCase();
        return (sid && aliases.has(sid)) || (suser && aliases.has(suser));
      });
    if (matchesPrimary || matchesList) {
      keysToDelete.push(k);
      if (v?.user?.id) {
        userAuthMeEpoch.set(String(v.user.id), (userAuthMeEpoch.get(String(v.user.id)) ?? 0) + 1);
      }
    }
  }
  for (const k of keysToDelete) {
    authMeCache.deleteSync(k);
  }
});

export function invalidateUserCache(userId?: string) {
  if (userId) userCacheById.delete(userId);
  else userCacheById.clear();
  bumpAuthMeUserVersion(userId);
}

export async function invalidateUserCacheForUsersOrEmails(
  prisma: PrismaClient,
  targets: { userIds?: Array<string | null | undefined>; emails?: Array<string | null | undefined> }
) {
  const userIds = new Set(
    (targets.userIds || []).map((v) => String(v || '').trim()).filter(Boolean)
  );
  const emails = new Set(
    (targets.emails || []).map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)
  );

  for (const id of userIds) {
    userCacheById.delete(id);
    bumpAuthMeUserVersion(id);
  }

  for (const [key, cached] of userCacheById.entries()) {
    if (
      userIds.has(key) ||
      userIds.has(cached.id) ||
      (cached.email && emails.has(cached.email.trim().toLowerCase()))
    ) {
      userCacheById.delete(key);
      bumpAuthMeUserVersion(cached.id);
    }
  }

  if (emails.size > 0) {
    const matched = await prisma.user
      .findMany({
        where: {
          OR: Array.from(emails).map((e) => ({
            email: { equals: e, mode: 'insensitive' as const },
          })),
        },
        select: { id: true },
      })
      .catch(() => []);
    for (const row of matched) {
      userCacheById.delete(row.id);
      bumpAuthMeUserVersion(row.id);
    }
  }
}

export function getCachedDbUser(userId: string): CachedDbUser | null {
  const hit = userCacheById.get(userId);
  if (!hit) return null;
  return { ...hit, memberStoreRoles: { ...(hit.memberStoreRoles || {}) } };
}

export function extractAccessTokenFromCookies(
  cookies: Record<string, string> | undefined
): string {
  if (!cookies) return '';
  try {
    const cookieKeys = Object.keys(cookies).filter(
      (k) => k.startsWith('sb-') && k.includes('-auth-token')
    );
    if (cookieKeys.length === 0) return '';
    const baseNames = new Set<string>();
    for (const k of cookieKeys) {
      baseNames.add(k.replace(/\.\d+$/, ''));
    }
    for (const base of baseNames) {
      let combined = cookies[base] || '';
      if (!combined) {
        const chunks: string[] = [];
        for (let i = 0; cookies[`${base}.${i}`] !== undefined; i++) {
          chunks.push(cookies[`${base}.${i}`] || '');
        }
        combined = chunks.join('');
      }
      if (!combined) continue;
      let text = combined.trim();
      if (text.startsWith('base64-')) {
        const b64 = text.slice(7).replace(/-/g, '+').replace(/_/g, '/');
        text = Buffer.from(b64, 'base64').toString('utf8');
      }
      const parsed = JSON.parse(text);
      if (parsed?.access_token && typeof parsed.access_token === 'string') {
        return parsed.access_token;
      }
    }
  } catch {}
  return '';
}

export function decodeJwtPayloadUnsafe(token: string): any {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

export function createExpressSupabaseClient(
  req: express.Request,
  res: express.Response,
  options?: { ignoreRequestCookies?: boolean; skipCodeVerifierCookies?: boolean }
) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('placeholder')) {
    return {
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
        getClaims: async () => ({ data: null, error: null }),
        signInWithPassword: async () => ({
          data: { user: null, session: null },
          error: { message: 'Servicio de autenticación no configurado (.env requerido).' },
        }),
        signUp: async () => ({
          data: { user: null, session: null },
          error: { message: 'Servicio de autenticación no configurado (.env requerido).' },
        }),
        signOut: async () => ({ error: null }),
      },
    } as any;
  }

  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https') ||
    process.env.NODE_ENV === 'production';

  return createServerClient(supabaseUrl, supabaseKey, {
    cookieOptions: {
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
    },
    cookies: {
      getAll() {
        if (options?.ignoreRequestCookies) return [];
        return Object.keys(req.cookies || {}).map((name) => ({
          name,
          value: req.cookies[name],
        }));
      },
      setAll(cookiesToSet) {
        if (res.headersSent) return;
        cookiesToSet.forEach(({ name, value, options: cookieOpts }) => {
          if (options?.skipCodeVerifierCookies && name.includes('code-verifier')) {
            return;
          }
          res.cookie(name, value, {
            ...cookieOpts,
            sameSite: isHttps ? 'none' : 'lax',
            secure: isHttps,
          });
        });
      },
    },
  });
}

export async function extractVerifiedUser(req: express.Request, res: express.Response) {
  const hostCtx = parseHostGroupFromReq(req);

  // En app.* y admin.*, las sesiones locales vienen de cookies host-only OIDC (sin leer la cookie del IdP)
  if (hostCtx.group === 'admin') {
    const adminOidc = readLocalOidcSessionFromReq(req, 'admin');
    if (!adminOidc) return null;
    (req as any).oidcSession = adminOidc;
    (req as any).oidcGroup = 'admin';
    return {
      id: adminOidc.sub,
      email: adminOidc.email,
      user_metadata: { full_name: adminOidc.name },
      app_metadata: { role: adminOidc.role },
    };
  }

  if (hostCtx.group === 'app') {
    const appOidc = readLocalOidcSessionFromReq(req, 'app');
    if (appOidc) {
      (req as any).oidcSession = appOidc;
      (req as any).oidcGroup = 'app';
      return {
        id: appOidc.sub,
        email: appOidc.email,
        user_metadata: { full_name: appOidc.name },
        app_metadata: { role: appOidc.role },
      };
    }
    // En app.* puro no se aceptan cookies locales de Supabase sin flujo OIDC
    return null;
  }

  if (hostCtx.group === 'preview') {
    const previewAdmin = readLocalOidcSessionFromReq(req, 'admin');
    const previewApp = readLocalOidcSessionFromReq(req, 'app');
    const isExplicitAdminPath = req.path.startsWith('/admin') || req.path.startsWith('/api/admin');
    const isExplicitAppPath = req.path.startsWith('/auth') || req.path.startsWith('/api/auth');
    const isAdminReferer = String(req.headers.referer || '').includes('/admin');
    const useAdminSession =
      isExplicitAdminPath || (!isExplicitAppPath && isAdminReferer && Boolean(previewAdmin));
    const chosen = useAdminSession ? previewAdmin : previewApp;
    if (chosen) {
      (req as any).oidcSession = chosen;
      (req as any).oidcGroup = useAdminSession ? 'admin' : 'app';
      return {
        id: chosen.sub,
        email: chosen.email,
        user_metadata: { full_name: chosen.name },
        app_metadata: { role: chosen.role },
      };
    }
  }

  const hasAuthCookie = Object.keys(req.cookies || {}).some(
    (k) => k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase')
  );
  const authHeader = req.headers.authorization;
  const rawBearer = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';

  // Rechaza explícitamente llaves públicas (pk_live_), secretas MCP (sk_live_) y Customer JWTs en auth de dashboard
  let bearerToken = rawBearer;
  if (
    bearerToken &&
    (bearerToken.startsWith('pk_live_') ||
      bearerToken.startsWith('sk_live_') ||
      bearerToken.startsWith('ldn_live_'))
  ) {
    bearerToken = '';
  } else if (bearerToken && bearerToken.split('.').length === 3) {
    try {
      const payloadJson = Buffer.from(
        bearerToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'),
        'base64'
      ).toString('utf8');
      const parsedPayload = JSON.parse(payloadJson);
      if (parsedPayload?.aud === 'lidini-storefront-customer') {
        bearerToken = '';
      }
    } catch {}
  }

  if (!hasAuthCookie && !bearerToken) {
    return null;
  }

  const supabase = (req as any).supabase || createExpressSupabaseClient(req, res);
  const candidateToken = bearerToken || extractAccessTokenFromCookies(req.cookies);

  if (candidateToken && typeof supabase.auth.getClaims === 'function') {
    try {
      let jwks = await getCachedJwks();
      let claimsRes = await supabase.auth.getClaims(candidateToken, jwks ? { jwks } : {});
      if (!claimsRes?.data?.claims && Date.now() - jwksFetchedAt > 10_000) {
        const errMsg = String(claimsRes?.error?.message || '').toLowerCase();
        if (!errMsg.includes('expired')) {
          jwks = await getCachedJwks(true);
          if (jwks) {
            claimsRes = await supabase.auth.getClaims(candidateToken, { jwks });
          }
        }
      }
      const claims = claimsRes?.data?.claims;
      if (claims?.sub) {
        return {
          id: String(claims.sub),
          email: String(claims.email || ''),
          user_metadata: claims.user_metadata || {},
          app_metadata: claims.app_metadata || {},
        };
      }
    } catch {}
  }

  if (bearerToken) {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser(bearerToken);
      if (user) return user;
    } catch {}
  }

  if (hasAuthCookie) {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) return user;
    } catch {}
  }

  return null;
}

export function createApiAuthContextMiddleware(): express.RequestHandler {
  return async (req, res, next) => {
    const p = req.path;
    const isCacheablePublicGet =
      req.method === 'GET' &&
      (p === '/plans' ||
        p === '/rubros' ||
        p === '/saas/config' ||
        (p === '/news' && !req.query.storeSlug && !req.query.storeId && req.query.fresh !== '1'));
    res.setHeader(
      'Cache-Control',
      isCacheablePublicGet ? 'public, max-age=15, stale-while-revalidate=30' : 'no-store'
    );
    if (
      p === '/auth/login' ||
      p === '/auth/register' ||
      p === '/auth/register-user' ||
      p === '/auth/logout' ||
      p === '/auth/google/start' ||
      p === '/auth/google/callback' ||
      p === '/auth/google/callback/' ||
      p === '/auth/oauth/callback' ||
      p === '/auth/oauth/callback/' ||
      p === '/r2/status' ||
      p === '/orders' ||
      p === '/saas/config' ||
      p === '/plans' ||
      p === '/rubros' ||
      p.startsWith('/store/') ||
      p.startsWith('/orders/track') ||
      p.startsWith('/chatbot/webhook') ||
      p === '/webhooks/mercadopago' ||
      p === '/payments/mercadopago/oauth/callback' ||
      p === '/payments/mercadopago/oauth/callback/' ||
      p.startsWith('/storefront/') ||
      p === '/mcp' ||
      p.startsWith('/mcp/')
    ) {
      return next();
    }

    try {
      const user = await extractVerifiedUser(req, res);
      (req as any).authUser = user;
    } catch {
      (req as any).authUser = null;
    } finally {
      (req as any)._authChecked = true;
    }

    next();
  };
}

export async function getVerifiedAdminUser(
  prisma: PrismaClient,
  req: express.Request,
  res: express.Response
) {
  const hostCtx = parseHostGroupFromReq(req);
  const user = (req as any)._authChecked
    ? (req as any).authUser
    : await extractVerifiedUser(req, res);
  if (!user) {
    return { authorized: false, error: 'No autenticado o sesión expirada', status: 401 };
  }

  const oidcSession = (req as any).oidcSession;
  if (hostCtx.group === 'admin' || (req as any).oidcGroup === 'admin') {
    if (!oidcSession || !isAdminSessionReauthFresh(oidcSession)) {
      return {
        authorized: false,
        reauthRequired: true,
        error: 'Se requiere verificación MFA y reautenticación reciente en accounts.lidini.com.',
        status: 401,
      };
    }
  }

  const cleanEmail = (user.email || '').toLowerCase().trim();
  const cachedDbUser = getCachedDbUser(user.id);
  const dbUser = cachedDbUser || (await findDbUserByIdOrEmail(prisma, user.id, cleanEmail));

  if (!dbUser || !dbUser.isActive) {
    return { authorized: false, error: 'Usuario no activo o no encontrado', status: 403 };
  }

  if (!cachedDbUser) {
    primeUserCache(dbUser, user.id);
  }

  if (dbUser.role !== 'admin' && dbUser.role !== 'superadmin') {
    return {
      authorized: false,
      error: 'Acceso denegado: Se requieren permisos de super_admin',
      status: 403,
    };
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    void insertOAuthAuditLogInRepo(prisma, {
      actorUserId: dbUser.id,
      action: `ADMIN_${req.method}_${req.path}`,
      targetType: 'admin_route',
      targetId: req.path,
      ip: String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || ''),
      userAgent: req.headers['user-agent'] || null,
    });
  }

  return { authorized: true, user: dbUser };
}

export async function getVerifiedAuth(
  prisma: PrismaClient,
  req: express.Request,
  res: express.Response
) {
  const user = (req as any)._authChecked
    ? (req as any).authUser
    : await extractVerifiedUser(req, res);
  if (!user) {
    return {
      authenticated: false,
      user: null,
      dbUser: null,
      isAdmin: false,
      memberStoreRoles: {} as Record<string, 'Admin' | 'Usuario'>,
    };
  }

  let dbUser = getCachedDbUser(user.id);
  const cleanEmail = (user.email || '').toLowerCase().trim();
  const googleDisplayName = String(
    (user.user_metadata as any)?.full_name || (user.user_metadata as any)?.name || ''
  ).trim();
  if (!dbUser) {
    let rawDbUser = await findDbUserByIdOrEmail(prisma, user.id, cleanEmail);
    if (!rawDbUser && user.id && cleanEmail) {
      rawDbUser = await upsertDbUserSafe(prisma, user.id, cleanEmail, googleDisplayName);
    } else if (rawDbUser && googleDisplayName && !String(rawDbUser.fullName || '').trim()) {
      rawDbUser = await upsertDbUserSafe(prisma, rawDbUser.id, cleanEmail, googleDisplayName);
    }
    if (rawDbUser) {
      const memberStoreRoles = await findActiveUserStoreMemberRoles(
        prisma,
        user.id,
        cleanEmail,
        rawDbUser.id
      );
      primeUserCache({ ...rawDbUser, memberStoreRoles }, user.id);
      dbUser = getCachedDbUser(user.id) || {
        ...rawDbUser,
        fullName: String(rawDbUser.fullName || ''),
        phone: String(rawDbUser.phone || ''),
        phoneCountryCode: String(rawDbUser.phoneCountryCode || '+51'),
        onboardingCompletedAt: rawDbUser.onboardingCompletedAt ?? null,
        memberStoreRoles,
      };
    }
  }

  if (!dbUser || !dbUser.isActive) {
    return {
      authenticated: false,
      user: null,
      dbUser: null,
      isAdmin: false,
      memberStoreRoles: {} as Record<string, 'Admin' | 'Usuario'>,
    };
  }

  const isAdmin = dbUser.role === 'admin' || dbUser.role === 'superadmin';
  return {
    authenticated: true,
    user,
    dbUser,
    isAdmin,
    memberStoreRoles: dbUser.memberStoreRoles || {},
  };
}

export function isStoreOwnerOrAdmin(
  auth: {
    isAdmin?: boolean;
    user?: { id?: string } | null;
    dbUser?: { id?: string } | null;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'> | null;
  },
  ownerUserId?: string | null,
  storeId?: string | null
): boolean {
  if (auth.isAdmin) return true;
  if (ownerUserId && (ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id)) {
    return true;
  }
  if (storeId && auth.memberStoreRoles) {
    const role = auth.memberStoreRoles[storeId];
    if (role === 'Admin' || role === 'Usuario') return true;
  }
  return false;
}

export function isStoreManagerOrAdmin(
  auth: {
    isAdmin?: boolean;
    user?: { id?: string } | null;
    dbUser?: { id?: string } | null;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'> | null;
  },
  ownerUserId?: string | null,
  storeId?: string | null
): boolean {
  if (auth.isAdmin) return true;
  if (ownerUserId && (ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id)) {
    return true;
  }
  if (storeId && auth.memberStoreRoles) {
    return auth.memberStoreRoles[storeId] === 'Admin';
  }
  return false;
}

export function isStoreOwnerOnly(
  auth: {
    isAdmin?: boolean;
    user?: { id?: string } | null;
    dbUser?: { id?: string } | null;
  },
  ownerUserId?: string | null
): boolean {
  if (auth.isAdmin) return true;
  if (ownerUserId && (ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id)) {
    return true;
  }
  return false;
}

export function redactStorePayloadForAccessRole<T extends Record<string, any>>(
  storePayload: T,
  accessRole?: 'Propietario' | 'Admin' | 'Usuario' | null
): T {
  if (!storePayload || accessRole !== 'Usuario') {
    return storePayload;
  }

  const redacted: Record<string, any> = { ...storePayload };
  if ('apiKeys' in redacted) redacted.apiKeys = [];
  if ('billingCards' in redacted) redacted.billingCards = [];
  if ('mayaNumbers' in redacted) redacted.mayaNumbers = [];
  if ('transactions' in redacted) redacted.transactions = [];
  if ('notifyRecipientEmails' in redacted) redacted.notifyRecipientEmails = [];
  if ('webBuilderDraft' in redacted) redacted.webBuilderDraft = null;
  if ('balance' in redacted) redacted.balance = 0;

  if (Array.isArray(redacted.members)) {
    redacted.members = redacted.members
      .filter((m: any) => m && String(m.status || 'active').toLowerCase() !== 'pending')
      .map((m: any) => {
        if (!m || typeof m !== 'object') return m;
        const { inviteToken: _omitInviteToken, ...safeMember } = m;
        return safeMember;
      });
  }

  if (redacted.paymentConfig && typeof redacted.paymentConfig === 'object') {
    redacted.paymentConfig = {
      ...redacted.paymentConfig,
      mercadoPagoAccountLabel: '',
    };
  }

  return redacted as T;
}

export const SELF_PAUSE_REASON = 'Tienda pausada temporalmente';

export function isStoreAdminSuspended(
  store:
    | {
        isDisabled?: boolean | null;
        disabledReason?: string | null;
        suspensionReason?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!store?.isDisabled) return false;
  if (store.suspensionReason) {
    return (
      store.suspensionReason === 'admin_suspension' ||
      store.suspensionReason === 'admin_deleted'
    );
  }
  const reason = String(store.disabledReason || '').trim().toLowerCase();
  return reason !== SELF_PAUSE_REASON.toLowerCase();
}

const formatBasicStoreResponse = (s: any, fallbackEmail = '') => ({
  id: s.id,
  businessName: s.businessName,
  username: s.username,
  description: s.description || '',
  category: s.category || '',
  whatsappNumber: s.whatsappNumber || '',
  personalPhone: s.personalPhone || '',
  country: s.country || 'Perú',
  currency: s.currency || 'PEN',
  email: s.email || fallbackEmail,
  balance: Number(s.balance) || 0,
  primaryColor: s.primaryColor || '#1e5144',
  highlightMessage: s.highlightMessage || '¡Bienvenido a nuestra tienda online!',
  groupingMode: s.groupingMode || 'fluida',
  layoutBlock: s.layoutBlock || 'horizontal',
  moduleMayoristas: Boolean(s.moduleMayoristas),
  targetAudience: s.targetAudience || '',
});

function deriveStorePersonalization(
  cleanCategory: string,
  profile: {
    salesChannels?: string[] | null;
    businessModel?: string | null;
    catalogSizeRange?: string | null;
  } | null
): {
  moduleMayoristas: boolean;
  groupingMode: 'fluida' | 'colapsada';
  layoutBlock: 'vertical' | 'horizontal';
  targetAudience: string;
} {
  const lowerCat = cleanCategory.toLowerCase();
  const channels = Array.isArray(profile?.salesChannels) ? profile.salesChannels : [];
  const bizModel = String(profile?.businessModel || '').trim();
  const catalogSize = String(profile?.catalogSizeRange || '').trim();

  const moduleMayoristas =
    bizModel === 'mayorista' ||
    channels.includes('gamarra_ropa') ||
    channels.includes('mayorista_otra_zona') ||
    lowerCat === 'mayorista';

  const groupingMode: 'fluida' | 'colapsada' =
    catalogSize === '50_200' || catalogSize === 'mas_200' ? 'colapsada' : 'fluida';

  const layoutBlock: 'vertical' | 'horizontal' = [
    'moda',
    'belleza',
    'hogar',
    'mascotas',
    'suplementos',
    'variados',
  ].some((k) => lowerCat.includes(k))
    ? 'vertical'
    : 'horizontal';

  const targetAudienceMap: Record<string, string> = {
    mayorista: 'Mayoristas y negocios',
    marca_propia: 'Consumidor final (D2C)',
    importo_revendo: 'Compradores digitales',
    servicios: 'Clientes de servicios',
  };

  return {
    moduleMayoristas,
    groupingMode,
    layoutBlock,
    targetAudience: targetAudienceMap[bizModel] || '',
  };
}

export async function completePendingStoreForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any; dbUser?: any },
  storeInput?: {
    businessName: string;
    username?: string | null;
    category: string;
    whatsappNumber?: string | null;
    personalPhone?: string | null;
    country?: string | null;
    currency?: string | null;
    whatsappOnboardingOptIn?: boolean;
    createAdditional?: boolean;
  } | null
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const cleanEmail = String(auth.user.email || '').trim().toLowerCase();
  const isAdditional = Boolean(storeInput?.createAdditional);
  const existingUserStore = await findRecoveryStoreForUser(prisma, auth.user.id, cleanEmail);
  if (existingUserStore?.username && !isAdditional) {
    return {
      status: 200,
      body: {
        success: true,
        slug: existingUserStore.username,
        store: formatBasicStoreResponse(existingUserStore, cleanEmail),
        created: false,
      },
    };
  }

  if (storeInput) {
    const cleanBusinessName = String(storeInput.businessName).trim();
    const cleanCategory = String(storeInput.category).trim();
    const cleanCountry = String(storeInput.country || 'Perú').trim();
    const cleanCurrency = String(storeInput.currency || 'PEN').trim().toUpperCase() || 'PEN';

    if (!cleanBusinessName || !cleanCategory) {
      return {
        status: 400,
        body: { success: false, error: 'Por favor completa el nombre de tu empresa y su industria.' },
      };
    }

    const dbUserRow =
      auth.dbUser || (await findDbUserByIdOrEmail(prisma, auth.user.id, cleanEmail));
    const fallbackUserPhone = String(
      dbUserRow?.phone || (auth.user.user_metadata as any)?.phone || ''
    ).trim();

    const cleanWhatsapp = String(storeInput.whatsappNumber || fallbackUserPhone || '').trim();
    const cleanPhone = String(storeInput.personalPhone || cleanWhatsapp || fallbackUserPhone || '').trim();

    let cleanUsername = '';
    if (storeInput.username) {
      const slugCheck = validarNombre(String(storeInput.username));
      if (!slugCheck.valid) {
        return {
          status: 400,
          body: {
            success: false,
            error: slugCheck.error || 'El nombre de usuario/enlace no es válido.',
          },
        };
      }
      cleanUsername = slugCheck.normalized;
    }

    if (!cleanUsername) {
      cleanUsername = await generateUniqueStoreSlug(prisma, cleanBusinessName);
    }

    const [precheck, onboardingProfile, businessCategoryId] = await Promise.all([
      checkRegisterPreconditions(prisma, cleanUsername, cleanEmail),
      findOnboardingProfileByUserId(prisma, auth.user.id).catch(() => null),
      resolveBusinessCategoryForIndustry(prisma, cleanCategory),
    ]);

    const { existingStore, existingStoreForEmail, saasWelcomeBonus, freePlanId } = precheck;

    if (existingStore) {
      if (!storeInput.username) {
        cleanUsername = await generateUniqueStoreSlug(prisma, `${cleanBusinessName}-${Date.now().toString(36).slice(-3)}`);
      } else {
        return {
          status: 400,
          body: {
            success: false,
            error: `El nombre de usuario/enlace "${cleanUsername}" ya se encuentra registrado por otra tienda. Elige otro por favor.`,
          },
        };
      }
    }
    if (existingStoreForEmail && !isAdditional) {
      return {
        status: 200,
        body: {
          success: true,
          slug: existingStoreForEmail.username,
          store: formatBasicStoreResponse(existingStoreForEmail, cleanEmail),
          created: false,
        },
      };
    }

    const quota = await computeUserStoreCreationQuota(
      prisma,
      auth.user.id,
      cleanEmail,
      auth.dbUser?.id
    );
    if (!quota.canCreateStore) {
      return {
        status: 403,
        body: {
          success: false,
          code: 'FREE_PLAN_STORE_LIMIT',
          quota,
          error:
            quota.maxStores === 1
              ? 'Tu plan gratuito permite crear 1 negocio. Actualiza a un plan pago para crear más negocios.'
              : `Has alcanzado el límite de ${quota.maxStores} negocios de tu plan actual. Actualiza tu plan para crear más.`,
        },
      };
    }

    const bonusAmount =
      isAdditional
        ? 0
        : saasWelcomeBonus != null
          ? Math.max(0, Number(saasWelcomeBonus) || 0)
          : 15.0;
    const resolvedFreePlanId = freePlanId || 'plan_gratuito';
    const newStoreId = existingUserStore ? crypto.randomUUID() : auth.user.id;
    const personalization = deriveStorePersonalization(cleanCategory, onboardingProfile);

    try {
      const newStore = await createStoreAtomicOnRegister(prisma, {
        storeId: newStoreId,
        userId: auth.user.id,
        cleanEmail,
        cleanUsername,
        cleanBusinessName,
        cleanCategory,
        cleanCountry,
        cleanCurrency,
        cleanWhatsapp,
        cleanPhone,
        bonusAmount,
        resolvedFreePlanId,
        businessCategoryId,
        moduleMayoristas: personalization.moduleMayoristas,
        groupingMode: personalization.groupingMode,
        layoutBlock: personalization.layoutBlock,
        targetAudience: personalization.targetAudience,
        whatsappOnboardingOptIn:
          typeof storeInput.whatsappOnboardingOptIn === 'boolean'
            ? storeInput.whatsappOnboardingOptIn
            : null,
      });

      await prisma.user
        .updateMany({
          where: { id: auth.user.id, onboardingCompletedAt: null },
          data: { onboardingCompletedAt: new Date() },
        })
        .catch(() => {});

      invalidateStoreLookupCache(cleanUsername);
      invalidateUserCache(auth.user.id);
      const updatedQuota = await computeUserStoreCreationQuota(
        prisma,
        auth.user.id,
        cleanEmail,
        auth.dbUser?.id
      );
      return {
        status: 200,
        body: {
          success: true,
          slug: newStore.username,
          store: formatBasicStoreResponse(newStore, cleanEmail),
          storeCreationQuota: updatedQuota,
          created: true,
        },
      };
    } catch (txErr: any) {
      if (
        !isAdditional &&
        (txErr?.code === 'P2002' ||
          txErr?.meta?.code === '23505' ||
          /unique constraint|duplicate key/i.test(String(txErr?.message || '')))
      ) {
        const concurrentStore = await findConcurrentStoreByUserId(prisma, auth.user.id);
        if (concurrentStore) {
          invalidateStoreLookupCache(concurrentStore.username);
          invalidateUserCache(auth.user.id);
          return {
            status: 200,
            body: {
              success: true,
              slug: concurrentStore.username,
              store: formatBasicStoreResponse(concurrentStore, cleanEmail),
              created: false,
            },
          };
        }
      }
      throw txErr;
    }
  }

  const pendingStore = (auth.user.user_metadata as any)?.pending_store;
  if (pendingStore?.username && pendingStore?.businessName && process.env.DATABASE_URL) {
    const cleanUsername = String(pendingStore.username).toLowerCase().trim();
    const rpcRes = await executeRegisterStoreRpc(prisma, {
      cleanUsername,
      businessName: String(pendingStore.businessName),
      category: String(pendingStore.category || 'General'),
      country: String(pendingStore.country || 'Perú'),
      whatsapp: String(pendingStore.whatsapp || ''),
      phone: String(pendingStore.phone || pendingStore.whatsapp || ''),
      userId: auth.user.id,
    });
    if (rpcRes?.success) {
      invalidateStoreLookupCache(cleanUsername);
      return { status: 200, body: { success: true, slug: cleanUsername, created: true } };
    }
    return {
      status: 400,
      body: {
        success: false,
        error: rpcRes?.error || 'No se pudo crear la tienda. Inténtalo de nuevo.',
      },
    };
  }

  return {
    status: 404,
    body: { success: false, error: 'Tienda no encontrada para este usuario.' },
  };
}

export async function registerUserAndStore(params: {
  prisma: PrismaClient;
  req: express.Request;
  res: express.Response;
  body: Record<string, any>;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, req, res, body } = params;
  const {
    businessName,
    username,
    category,
    whatsappNumber,
    personalPhone,
    country,
    email,
    password,
  } = body || {};

  if (!businessName || !username || !category || !whatsappNumber || !email || !password) {
    return {
      status: 400,
      body: { success: false, error: 'Por favor completa todos los campos requeridos.' },
    };
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanPassword = String(password).trim();
  const usernameCheck = validarNombre(String(username));
  const cleanUsername = usernameCheck.normalized;
  const cleanBusinessName = String(businessName).trim();
  const cleanCategory = String(category).trim();
  const cleanWhatsapp = String(whatsappNumber).trim();
  const cleanPhone = String(personalPhone || whatsappNumber).trim();
  const cleanCountry = String(country || 'Perú').trim();

  if (!usernameCheck.valid) {
    return {
      status: 400,
      body: {
        success: false,
        error: usernameCheck.error || 'El nombre de usuario/enlace no es válido.',
      },
    };
  }
  if (cleanPassword.length < 8) {
    return {
      status: 400,
      body: { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' },
    };
  }

  const { existingStore, existingStoreForEmail, userAlreadyExists, saasWelcomeBonus, freePlanId } =
    await checkRegisterPreconditions(prisma, cleanUsername, cleanEmail);

  const regStartedAt = Date.now();
  const supabaseClient = createExpressSupabaseClient(req, res, {
    ignoreRequestCookies: true,
    skipCodeVerifierCookies: true,
  });

  const formatStoreResponse = (s: any) => ({
    id: s.id,
    businessName: s.businessName,
    username: s.username,
    description: s.description || '',
    category: s.category || '',
    whatsappNumber: s.whatsappNumber || '',
    personalPhone: s.personalPhone || '',
    country: s.country || 'Perú',
    email: s.email || cleanEmail,
    balance: Number(s.balance) || 0,
    primaryColor: s.primaryColor || '#1e5144',
    highlightMessage: s.highlightMessage || '¡Bienvenido a nuestra tienda online!',
  });

  const recoverExistingUserSessionAndStore = async () => {
    let signInData: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await supabaseClient.auth
        .signInWithPassword({ email: cleanEmail, password: cleanPassword })
        .catch(() => ({ data: null, error: null }));
      if (data?.user && data?.session) {
        signInData = data;
        break;
      }
      const msg = (error?.message || '').toLowerCase();
      if (
        attempt < 2 &&
        (msg.includes('email not confirmed') ||
          msg.includes('email_not_confirmed') ||
          msg.includes('invalid login'))
      ) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      break;
    }

    if (!signInData?.user || !signInData?.session) return null;

    let matchedStore: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      matchedStore = await findRecoveryStoreForUser(prisma, signInData.user.id, cleanEmail);
      if (matchedStore) break;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 850));
    }

    return { signInData, matchedStore };
  };

  const recentlyCreatedMatchingStore =
    existingStoreForEmail &&
    existingStoreForEmail.username === cleanUsername &&
    existingStoreForEmail.createdAt &&
    Date.now() - new Date(existingStoreForEmail.createdAt).getTime() < 5 * 60 * 1000
      ? existingStoreForEmail
      : null;

  if (recentlyCreatedMatchingStore) {
    let { data: retrySignIn, error: retrySignInErr } = await supabaseClient.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPassword,
    });
    if (
      retrySignInErr &&
      (retrySignInErr.message || '').toLowerCase().includes('email not confirmed')
    ) {
      await confirmAuthUserEmailByEmail(prisma, cleanEmail);
      const retried = await supabaseClient.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });
      retrySignIn = retried.data;
      retrySignInErr = retried.error;
    }
    if (!retrySignInErr && retrySignIn?.session) {
      console.log(
        '[auth/register] Idempotent recovery -> /welcome:',
        cleanEmail,
        recentlyCreatedMatchingStore.username,
        `${Date.now() - regStartedAt}ms`
      );
      return {
        status: 200,
        body: {
          success: true,
          store: formatStoreResponse(recentlyCreatedMatchingStore),
          slug: recentlyCreatedMatchingStore.username,
          session: retrySignIn.session,
        },
      };
    }
  }

  if (existingStore) {
    return {
      status: 400,
      body: {
        success: false,
        error: `El nombre de usuario/enlace "${cleanUsername}" ya se encuentra registrado por otra tienda. Elige otro por favor.`,
      },
    };
  }

  if (existingStoreForEmail) {
    return {
      status: 400,
      body: {
        success: false,
        error:
          'Este correo electrónico ya tiene una tienda registrada. Por favor inicia sesión con tu contraseña.',
      },
    };
  }

  let userId: string;
  let authSession: any = null;

  if (userAlreadyExists) {
    const { data: signInData, error: signInErr } = await supabaseClient.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPassword,
    });

    if (signInErr || !signInData?.user) {
      const errLower = (signInErr?.message || '').toLowerCase();
      if (errLower.includes('email not confirmed') || errLower.includes('email_not_confirmed')) {
        return {
          status: 400,
          body: {
            success: false,
            error:
              'Este correo ya tiene una cuenta pendiente de confirmación. Revisa tu bandeja o intenta iniciar sesión.',
          },
        };
      }
      return {
        status: 400,
        body: {
          success: false,
          error:
            'Este correo ya tiene una cuenta creada. Ingresa tu contraseña correcta para crear y activar tu tienda.',
        },
      };
    }

    userId = signInData.user.id;
    authSession = signInData.session;
  } else {
    const { data: authData, error: authError } = await supabaseClient.auth.signUp({
      email: cleanEmail,
      password: cleanPassword,
      options: {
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

    if (authError) {
      const errLower = (authError.message || '').toLowerCase();
      if (
        errLower.includes('database error saving new user') ||
        errLower.includes('already') ||
        errLower.includes('duplicate')
      ) {
        await new Promise((r) => setTimeout(r, 800));
        const recovered = await recoverExistingUserSessionAndStore();
        if (recovered?.matchedStore) {
          console.log(
            '[auth/register] Recovered authError race -> /welcome:',
            cleanEmail,
            recovered.matchedStore.username
          );
          return {
            status: 200,
            body: {
              success: true,
              store: formatStoreResponse(recovered.matchedStore),
              slug: recovered.matchedStore.username,
              session: recovered.signInData.session,
            },
          };
        }
        if (recovered?.signInData?.user) {
          userId = recovered.signInData.user.id;
          authSession = recovered.signInData.session;
        } else {
          return {
            status: 400,
            body: {
              success: false,
              error: authError.message || 'Error al crear la cuenta en el servicio de autenticación.',
            },
          };
        }
      } else {
        return {
          status: 400,
          body: {
            success: false,
            error: authError.message || 'Error al crear la cuenta en el servicio de autenticación.',
          },
        };
      }
    } else if (!authData?.user) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'No se pudo crear la cuenta de usuario.',
        },
      };
    } else if (!authData.user.identities || authData.user.identities.length === 0) {
      const recovered = await recoverExistingUserSessionAndStore();
      if (recovered?.matchedStore) {
        console.log(
          '[auth/register] Recovered concurrent signup -> /welcome:',
          cleanEmail,
          recovered.matchedStore.username
        );
        return {
          status: 200,
          body: {
            success: true,
            store: formatStoreResponse(recovered.matchedStore),
            slug: recovered.matchedStore.username,
            session: recovered.signInData.session,
          },
        };
      }
      if (recovered?.signInData?.user && recovered?.signInData?.session) {
        userId = recovered.signInData.user.id;
        authSession = recovered.signInData.session;
      } else {
        console.warn('[auth/register] Email already registered (identities empty):', cleanEmail);
        return {
          status: 400,
          body: {
            success: false,
            error:
              'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión con tu contraseña.',
          },
        };
      }
    } else {
      userId = authData.user.id;
      authSession = authData.session ?? null;

      if (!authSession) {
        await confirmAuthUserEmailById(prisma, userId);

        const { data: signInData } = await supabaseClient.auth
          .signInWithPassword({
            email: cleanEmail,
            password: cleanPassword,
          })
          .catch(() => ({ data: null }));

        if (signInData?.session) {
          authSession = signInData.session;
        }
      }
    }
  }

  const bonusAmount = saasWelcomeBonus != null ? Math.max(0, Number(saasWelcomeBonus) || 0) : 15.0;
  const resolvedFreePlanId = freePlanId || 'plan_gratuito';
  let newStore: any;

  try {
    newStore = await createStoreAtomicOnRegister(prisma, {
      userId,
      cleanEmail,
      cleanUsername,
      cleanBusinessName,
      cleanCategory,
      cleanCountry,
      cleanWhatsapp,
      cleanPhone,
      bonusAmount,
      resolvedFreePlanId,
    });
  } catch (txErr: any) {
    if (
      txErr?.code === 'P2002' ||
      txErr?.meta?.code === '23505' ||
      /unique constraint|duplicate key/i.test(String(txErr?.message || ''))
    ) {
      const concurrentStore = await findConcurrentStoreByUserId(prisma, userId);
      if (concurrentStore) {
        primeUserCache({ id: userId, email: cleanEmail, role: 'user', isActive: true });
        console.log(
          '[auth/register] Recovered store creation race -> /welcome:',
          cleanEmail,
          concurrentStore.username
        );
        return {
          status: 200,
          body: {
            success: true,
            store: formatStoreResponse(concurrentStore),
            slug: concurrentStore.username,
            session: authSession,
          },
        };
      }
    }
    throw txErr;
  }

  primeUserCache({ id: userId, email: cleanEmail, role: 'user', isActive: true });
  console.log(
    '[auth/register] Success -> /welcome:',
    cleanEmail,
    newStore.username,
    `${Date.now() - regStartedAt}ms`
  );
  return {
    status: 200,
    body: {
      success: true,
      store: formatStoreResponse(newStore),
      slug: newStore.username,
      session: authSession,
    },
  };
}

export async function registerUserAccount(params: {
  prisma: PrismaClient;
  req: express.Request;
  res: express.Response;
  body: {
    fullName: string;
    email: string;
    phone?: string | null;
    countryCode?: string | null;
    password: string;
  };
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, req, res, body } = params;
  const cleanName = String(body.fullName || '').trim();
  const cleanEmail = String(body.email || '').trim().toLowerCase();
  const cleanPassword = String(body.password || '').trim();
  const rawPhone = String(body.phone || '').trim();
  const cleanCountryCode = String(body.countryCode || '+51').trim();
  const fullPhone = rawPhone
    ? rawPhone.startsWith('+')
      ? rawPhone
      : `${cleanCountryCode} ${rawPhone}`.trim()
    : '';

  if (cleanName.length < 2 || !cleanEmail || !cleanEmail.includes('@')) {
    return {
      status: 400,
      body: { success: false, error: 'Por favor completa tu nombre y un correo electrónico válido.' },
    };
  }
  if (cleanPassword.length < 8) {
    return {
      status: 400,
      body: { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' },
    };
  }

  const alreadyExists = await checkUserEmailExists(prisma, cleanEmail);
  if (alreadyExists) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión.',
      },
    };
  }

  const supabaseClient = createExpressSupabaseClient(req, res, {
    ignoreRequestCookies: true,
    skipCodeVerifierCookies: true,
  });

  const { data: authData, error: authError } = await supabaseClient.auth.signUp({
    email: cleanEmail,
    password: cleanPassword,
    options: {
      data: {
        full_name: cleanName,
        name: cleanName,
        ...(fullPhone ? { phone: fullPhone } : {}),
      },
    },
  });

  if (authError) {
    const errLower = (authError.message || '').toLowerCase();
    if (errLower.includes('already') || errLower.includes('duplicate')) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión.',
        },
      };
    }
    return {
      status: 400,
      body: {
        success: false,
        error: authError.message || 'No se pudo crear la cuenta de usuario.',
      },
    };
  }

  if (!authData?.user) {
    return {
      status: 400,
      body: { success: false, error: 'No se pudo crear la cuenta de usuario.' },
    };
  }

  if (!authData.user.identities || authData.user.identities.length === 0) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión.',
      },
    };
  }

  const userId = authData.user.id;
  let authSession = authData.session ?? null;

  if (!authSession) {
    await confirmAuthUserEmailById(prisma, userId);
    const { data: signInData } = await supabaseClient.auth
      .signInWithPassword({ email: cleanEmail, password: cleanPassword })
      .catch(() => ({ data: null }));
    if (signInData?.session) {
      authSession = signInData.session;
    }
  }

  const dbUser = await upsertUserProfileOnSignup(prisma, {
    userId,
    cleanEmail,
    fullName: cleanName,
    phone: fullPhone,
    countryCode: cleanCountryCode,
  });
  if (dbUser) {
    primeUserCache(dbUser, userId);
  }

  const hasPhone = fullPhone.replace(/\D/g, '').length >= 6;

  return {
    status: 200,
    body: {
      success: true,
      user: dbUser || { id: userId, email: cleanEmail, role: 'user', isActive: true },
      email: cleanEmail,
      fullName: cleanName,
      phone: fullPhone,
      phoneCountryCode: cleanCountryCode,
      hasPhone,
      hasCompletedOnboarding: false,
      session: authSession,
    },
  };
}

function buildUserOnboardingFlags(dbUser: any, authUser?: any) {
  const metaPhone = String((authUser?.user_metadata as any)?.phone || '').trim();
  const phone = String(dbUser?.phone || metaPhone || '').trim();
  const phoneCountryCode = String(dbUser?.phoneCountryCode || '+51').trim() || '+51';
  const hasPhone = phone.replace(/\D/g, '').length >= 6;
  const hasCompletedOnboarding = Boolean(dbUser?.onboardingCompletedAt);
  return { phone, phoneCountryCode, hasPhone, hasCompletedOnboarding };
}

export async function capturePhoneForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any },
  input: { phone: string; countryCode: string }
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const cleanCountryCode = String(input.countryCode || '+51').trim() || '+51';
  const rawPhone = String(input.phone || '').trim();
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 18) {
    return {
      status: 400,
      body: { success: false, error: 'Ingresa un número de teléfono válido.' },
    };
  }

  const fullPhone = rawPhone.startsWith('+')
    ? rawPhone
    : `${cleanCountryCode} ${rawPhone}`.trim();
  const cleanEmail = String(auth.user.email || '').trim().toLowerCase();

  const updatedUser = await updateUserPhoneInDb(prisma, {
    userId: auth.user.id,
    cleanEmail,
    phone: fullPhone,
    countryCode: cleanCountryCode,
  });

  invalidateUserCache(auth.user.id);
  if (updatedUser) {
    primeUserCache(updatedUser, auth.user.id);
  }

  return {
    status: 200,
    body: {
      success: true,
      phone: fullPhone,
      phoneCountryCode: cleanCountryCode,
      hasPhone: true,
    },
  };
}

export async function getOnboardingStateForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any; dbUser?: any }
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const cleanEmail = String(auth.user.email || '').trim().toLowerCase();
  const [dbUser, profile] = await Promise.all([
    auth.dbUser
      ? Promise.resolve(auth.dbUser)
      : findDbUserByIdOrEmail(prisma, auth.user.id, cleanEmail),
    findOnboardingProfileByUserId(prisma, auth.user.id),
  ]);

  const flags = buildUserOnboardingFlags(dbUser, auth.user);

  return {
    status: 200,
    body: {
      success: true,
      ...flags,
      profile: profile
        ? {
            salesChannels: profile.salesChannels || [],
            dailyOrdersRange: profile.dailyOrdersRange || '',
            businessModel: profile.businessModel || '',
            catalogSizeRange: profile.catalogSizeRange || '',
            monthlyAdSpendRange: profile.monthlyAdSpendRange || '',
            acquisitionSource: profile.acquisitionSource || '',
            acquisitionOtherDetail: profile.acquisitionOtherDetail || '',
            whatsappOnboardingOptIn: Boolean(profile.whatsappOnboardingOptIn),
            completedSteps: profile.completedSteps || 0,
            completedAt: profile.completedAt ? profile.completedAt.toISOString() : null,
          }
        : null,
    },
  };
}

export async function saveOnboardingProgressForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any },
  input: {
    salesChannels?: string[];
    dailyOrdersRange?: string;
    businessModel?: string;
    catalogSizeRange?: string;
    monthlyAdSpendRange?: string;
    acquisitionSource?: string;
    acquisitionOtherDetail?: string | null;
    whatsappOnboardingOptIn?: boolean;
    completedSteps?: number;
    markCompleted?: boolean;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const profile = await upsertOnboardingProfileInDb(prisma, {
    userId: auth.user.id,
    ...input,
  });

  if (input.markCompleted) {
    invalidateUserCache(auth.user.id);
  }

  return {
    status: 200,
    body: {
      success: true,
      hasCompletedOnboarding: Boolean(profile.completedAt || input.markCompleted),
      profile: {
        salesChannels: profile.salesChannels || [],
        dailyOrdersRange: profile.dailyOrdersRange || '',
        businessModel: profile.businessModel || '',
        catalogSizeRange: profile.catalogSizeRange || '',
        monthlyAdSpendRange: profile.monthlyAdSpendRange || '',
        acquisitionSource: profile.acquisitionSource || '',
        acquisitionOtherDetail: profile.acquisitionOtherDetail || '',
        whatsappOnboardingOptIn: Boolean(profile.whatsappOnboardingOptIn),
        completedSteps: profile.completedSteps || 0,
        completedAt: profile.completedAt ? profile.completedAt.toISOString() : null,
      },
    },
  };
}

export async function loginUserAndLoadStore(params: {
  prisma: PrismaClient;
  req: express.Request;
  res: express.Response;
  email: string;
  password: string;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, req, res, email, password } = params;
  const cleanEmail = String(email).trim().toLowerCase();
  const supabaseClient = createExpressSupabaseClient(req, res, {
    ignoreRequestCookies: true,
    skipCodeVerifierCookies: true,
  });

  const { data: authData, error: authError } = await supabaseClient.auth.signInWithPassword({
    email: cleanEmail,
    password: String(password).trim(),
  });

  if (authError || !authData?.user) {
    return {
      status: 401,
      body: {
        success: false,
        error: authError?.message || 'Correo o contraseña incorrectos.',
      },
    };
  }

  const user = authData.user;

  let [dbUser, fullStore] = await Promise.all([
    findDbUserByIdOrEmail(prisma, user.id, cleanEmail),
    fetchFullStoreByOwner(prisma, user.id, cleanEmail),
  ]);

  if (!dbUser) {
    dbUser = await upsertDbUserSafe(prisma, user.id, cleanEmail);
  }

  if (dbUser) {
    primeUserCache(dbUser);
  }

  if (!fullStore && dbUser && dbUser.id !== user.id) {
    fullStore = await fetchFullStoreByOwner(prisma, user.id, cleanEmail, dbUser.id);
  }

  let store: { id: string; username: string; businessName: string } | null = fullStore
    ? { id: fullStore.id, username: fullStore.username, businessName: fullStore.businessName }
    : null;

  if (!store) {
    const metaRows = await fetchPendingStoreAndSaasMetaForUser(prisma, user.id);
    const pendingStore = metaRows?.[0]?.rawMeta?.pending_store;
    if (pendingStore && pendingStore.businessName) {
      try {
        const pUsername =
          String(pendingStore.username || '')
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9_-]/g, '') || `tienda-${Date.now().toString(36)}`;
        const pBusiness = String(pendingStore.businessName || 'Mi Tienda').trim();
        const pCategory = String(pendingStore.category || 'General').trim();
        const pWhatsapp = String(pendingStore.whatsapp || '').trim();
        const pPhone = String(pendingStore.phone || pWhatsapp).trim();
        const pCountry = String(pendingStore.country || 'Perú').trim();
        const bonusAmount =
          metaRows?.[0]?.welcomeBonusPEN != null
            ? Math.max(0, Number(metaRows[0].welcomeBonusPEN) || 0)
            : 15.0;
        const freePlanId = metaRows?.[0]?.freePlanId || 'plan_gratuito';

        store = await createPendingStoreOnLogin(prisma, {
          userId: user.id,
          cleanEmail,
          pUsername,
          pBusiness,
          pCategory,
          pCountry,
          pWhatsapp,
          pPhone,
          bonusAmount,
          freePlanId,
        });
        if (store?.username) {
          fullStore = await fetchFullStoreBySlug(prisma, store.username);
        }
      } catch (e: any) {
        console.warn('Auto-creation of pending_store failed during login:', e?.message);
      }
    }
  }

  const { stores, memberStoreRoles, storeCreationQuota } = await findUserStoresAndQuota(
    prisma,
    user.id,
    cleanEmail,
    dbUser?.id
  );

  if (!fullStore && stores.length > 0) {
    const firstActive = stores.find((s) => s.membershipStatus === 'active');
    if (firstActive?.username) {
      fullStore = await fetchFullStoreBySlug(prisma, firstActive.username);
      if (fullStore) {
        store = {
          id: fullStore.id,
          username: fullStore.username,
          businessName: fullStore.businessName,
        };
      }
    }
  }

  if (dbUser) {
    primeUserCache({ ...dbUser, memberStoreRoles }, user.id);
  }

  const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';
  const slug = store?.username || '';
  const currentUserAccessRole: 'Propietario' | 'Admin' | 'Usuario' = store
    ? fullStore?.userId === user.id || fullStore?.userId === dbUser?.id
      ? 'Propietario'
      : memberStoreRoles[store.id] || (isAdmin ? 'Admin' : 'Propietario')
    : 'Propietario';

  const responseFullStore = fullStore
    ? redactStorePayloadForAccessRole(
        { ...fullStore, currentUserAccessRole },
        currentUserAccessRole
      )
    : undefined;

  const onboardingFlags = buildUserOnboardingFlags(dbUser, user);

  return {
    status: 200,
    body: {
      success: true,
      user: dbUser || { id: user.id, email: user.email, role: 'user' },
      store,
      stores,
      storeCreationQuota,
      currentUserAccessRole,
      fullStore: responseFullStore,
      slug,
      isAdmin,
      noStore: !slug && !isAdmin && stores.length === 0,
      ...onboardingFlags,
      session: authData.session,
    },
  };
}

function buildLiteBootstrapStorePayload(
  rawStore: any,
  currentUserAccessRole: 'Propietario' | 'Admin' | 'Usuario' = 'Propietario'
) {
  if (!rawStore) return undefined;
  const sub = rawStore.subscription;
  const normalizedPlanKey = String(sub?.planConfig?.planKey || 'gratuito').toLowerCase();
  const normalizedSub = sub
    ? {
        id: sub.id,
        storeId: sub.storeId,
        planName: `PLAN_${normalizedPlanKey.toUpperCase()}`,
        billingCycle: sub.billingCycle ? String(sub.billingCycle) : undefined,
        planExpiryDate:
          normalizedPlanKey === 'gratuito' || !sub.planExpiryDate
            ? null
            : sub.planExpiryDate instanceof Date
              ? sub.planExpiryDate.toISOString()
              : String(sub.planExpiryDate),
        planIsActive: sub.planIsActive,
        isCancelled: sub.isCancelled,
        productLimit: sub.planConfig?.productLimit ?? null,
        planConfigId: sub.planConfig?.id || sub.planConfigId,
        planConfigName: sub.planConfig?.name,
        planKey: sub.planConfig?.planKey,
      }
    : null;

  return redactStorePayloadForAccessRole(
    {
      ...rawStore,
      balance: rawStore.balance != null ? Number(rawStore.balance) : 15,
      minOrderGeneral: rawStore.minOrderGeneral != null ? Number(rawStore.minOrderGeneral) : 0,
      minOrderPickup: rawStore.minOrderPickup != null ? Number(rawStore.minOrderPickup) : null,
      minOrderDelivery: rawStore.minOrderDelivery != null ? Number(rawStore.minOrderDelivery) : null,
      lastPublishedAt:
        rawStore.lastPublishedAt instanceof Date
          ? rawStore.lastPublishedAt.toISOString()
          : rawStore.lastPublishedAt || '',
      lastSeenNewsAt:
        rawStore.lastSeenNewsAt instanceof Date
          ? rawStore.lastSeenNewsAt.toISOString()
          : rawStore.lastSeenNewsAt || null,
      subscription: normalizedSub,
      currentUserAccessRole,
      isLiteBootstrap: true,
    },
    currentUserAccessRole
  );
}

export async function getCurrentAuthSession(params: {
  prisma: PrismaClient;
  user: any;
  includeStore: boolean;
  preferredSlug?: string;
  res?: express.Response;
}) {
  const { prisma, user, includeStore, preferredSlug, res } = params;
  const cleanEmail = (user.email || '').toLowerCase().trim();
  const userVer = userAuthMeEpoch.get(user.id) ?? 0;
  const cacheKey = `${user.id}:${globalAuthMeEpoch}:${userVer}:${includeStore ? '1' : '0'}:${preferredSlug || ''}`;

  const tCache0 = performance.now();
  const cachedSession = await authMeCache.get(cacheKey);
  if (cachedSession) {
    if (res) addResponseTiming(res, 'auth_cache', performance.now() - tCache0, 'hit');
    return cachedSession;
  }

  const tDb0 = performance.now();
  const cachedDbUser = getCachedDbUser(user.id);
  let dbUser = cachedDbUser
    ? cachedDbUser
    : await findDbUserByIdOrEmail(prisma, user.id, cleanEmail).then((r) =>
        r
          ? {
              ...r,
              fullName: String(r.fullName || ''),
              phone: String(r.phone || ''),
              phoneCountryCode: String(r.phoneCountryCode || '+51'),
              onboardingCompletedAt: r.onboardingCompletedAt ?? null,
              memberStoreRoles: {} as Record<string, 'Admin' | 'Usuario'>,
            }
          : null
      );

  const googleDisplayName = String(
    (user.user_metadata as any)?.full_name || (user.user_metadata as any)?.name || ''
  ).trim();
  if (!dbUser) {
    const upserted = await upsertDbUserSafe(prisma, user.id, cleanEmail, googleDisplayName);
    if (upserted) {
      dbUser = {
        ...upserted,
        fullName: String(upserted.fullName || ''),
        phone: String(upserted.phone || ''),
        phoneCountryCode: String(upserted.phoneCountryCode || '+51'),
        onboardingCompletedAt: upserted.onboardingCompletedAt ?? null,
        memberStoreRoles: {},
      };
    }
  } else if (googleDisplayName && !String(dbUser.fullName || '').trim()) {
    const upserted = await upsertDbUserSafe(prisma, dbUser.id, cleanEmail, googleDisplayName);
    if (upserted) {
      dbUser = {
        ...upserted,
        fullName: String(upserted.fullName || ''),
        phone: String(upserted.phone || ''),
        phoneCountryCode: String(upserted.phoneCountryCode || '+51'),
        onboardingCompletedAt: upserted.onboardingCompletedAt ?? null,
        memberStoreRoles: dbUser.memberStoreRoles || {},
      };
    }
  }

  const [liteStore, storesBundle] = await Promise.all([
    findLiteStoreForAuthMe(prisma, user.id, cleanEmail, {
      includeBootstrap: includeStore,
      preferredSlug,
      dbUserId: dbUser?.id,
    }),
    findUserStoresAndQuota(prisma, user.id, cleanEmail, dbUser?.id),
  ]);

  const stores = storesBundle.stores;
  const storeCreationQuota = storesBundle.storeCreationQuota;
  const memberStoreRoles = cachedDbUser
    ? cachedDbUser.memberStoreRoles || {}
    : storesBundle.memberStoreRoles;

  if (dbUser && !cachedDbUser) {
    primeUserCache({ ...dbUser, memberStoreRoles }, user.id);
  }

  const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';
  const currentUserAccessRole: 'Propietario' | 'Admin' | 'Usuario' = liteStore
    ? (liteStore as any).userId === user.id || (liteStore as any).userId === dbUser?.id
      ? 'Propietario'
      : memberStoreRoles[liteStore.id] || (isAdmin ? 'Admin' : 'Propietario')
    : 'Propietario';

  const store = liteStore
    ? { id: liteStore.id, username: liteStore.username, businessName: liteStore.businessName }
    : null;
  const fullStore =
    includeStore && liteStore
      ? buildLiteBootstrapStorePayload(liteStore, currentUserAccessRole)
      : undefined;

  const onboardingFlags = buildUserOnboardingFlags(dbUser, user);

  const payload = {
    authenticated: true,
    user: dbUser || { id: user.id, email: user.email, role: 'user' },
    store,
    stores,
    storeCreationQuota,
    currentUserAccessRole,
    ...(fullStore ? { fullStore } : {}),
    isAdmin,
    ...onboardingFlags,
  };

  if (res) addResponseTiming(res, 'db', performance.now() - tDb0, 'miss');
  await authMeCache.set(cacheKey, payload);
  return payload;
}

export async function respondStoreInvitationForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any; dbUser?: any },
  memberId: string,
  action: 'accept' | 'reject'
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const cleanEmail = String(auth.user.email || '').trim().toLowerCase();
  const res = await respondToStoreInvitationInRepo(prisma, {
    memberId,
    userId: auth.user.id,
    cleanEmail,
    dbUserId: auth.dbUser?.id,
    action,
  });

  if (!res.ok) {
    return { status: res.status, body: { success: false, error: res.error } };
  }

  invalidateUserCache(auth.user.id);
  if (auth.dbUser?.id && auth.dbUser.id !== auth.user.id) {
    invalidateUserCache(auth.dbUser.id);
  }
  invalidateStoreLookupCache(res.storeUsername);
  invalidateStoreLookupCache(res.storeId);
  publishStoreInvalidate(res.storeId, ['workspace', 'settings', 'core']);

  const { stores, storeCreationQuota } = await findUserStoresAndQuota(
    prisma,
    auth.user.id,
    cleanEmail,
    auth.dbUser?.id
  );

  return {
    status: 200,
    body: {
      success: true,
      action,
      storeUsername: res.storeUsername,
      stores,
      storeCreationQuota,
    },
  };
}

export async function getStoreInvitationPreviewByToken(
  prisma: PrismaClient,
  token: string
): Promise<{ status: number; body: Record<string, any> }> {
  const verified = verifyStoreInviteToken(token);
  if (!verified.ok) {
    return { status: 400, body: { success: false, error: verified.error } };
  }

  const { payload } = verified;
  const member = await findStoreInvitationByMemberIdInRepo(prisma, payload.m);
  if (
    !member ||
    !member.store ||
    member.store.deletedAt ||
    member.storeId !== payload.s ||
    member.email.trim().toLowerCase() !== payload.e
  ) {
    return {
      status: 404,
      body: { success: false, error: 'Esta invitación ya no es válida o fue cancelada.' },
    };
  }

  if (String(member.status || '').trim().toLowerCase() === 'active') {
    return {
      status: 409,
      body: {
        success: false,
        code: 'ALREADY_ACCEPTED',
        error: 'Esta invitación ya fue aceptada anteriormente. Inicia sesión para entrar al negocio.',
      },
    };
  }

  if (String(member.status || '').trim().toLowerCase() !== 'pending') {
    return {
      status: 404,
      body: { success: false, error: 'Esta invitación ya no está disponible.' },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      invitation: {
        memberId: member.id,
        storeName: member.store.businessName || member.store.username,
        storeUsername: member.store.username,
        logoUrl: member.store.logoUrl || null,
        role: member.role === 'Admin' ? 'Admin' : 'Usuario',
        invitedEmail: member.email.trim().toLowerCase(),
      },
    },
  };
}

export async function acceptStoreInvitationByTokenForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any; dbUser?: any },
  token: string
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'Inicia sesión o crea tu cuenta para aceptar.' } };
  }

  const verified = verifyStoreInviteToken(token);
  if (!verified.ok) {
    return { status: 400, body: { success: false, error: verified.error } };
  }

  const { payload } = verified;
  const member = await findStoreInvitationByMemberIdInRepo(prisma, payload.m);
  if (
    !member ||
    !member.store ||
    member.store.deletedAt ||
    member.storeId !== payload.s ||
    member.email.trim().toLowerCase() !== payload.e
  ) {
    return {
      status: 404,
      body: { success: false, error: 'Esta invitación ya no es válida o fue cancelada.' },
    };
  }

  const currentEmail = String(auth.user.email || '').trim().toLowerCase();
  const invitedEmail = member.email.trim().toLowerCase();
  if (!currentEmail || currentEmail !== invitedEmail) {
    return {
      status: 403,
      body: {
        success: false,
        code: 'EMAIL_MISMATCH',
        invitedEmail,
        currentEmail,
        error: `Esta invitación fue enviada a ${invitedEmail}. Tu sesión actual es ${currentEmail || 'otra cuenta'}.`,
      },
    };
  }

  const statusLower = String(member.status || '').trim().toLowerCase();
  if (statusLower === 'active') {
    const { stores, storeCreationQuota } = await findUserStoresAndQuota(
      prisma,
      auth.user.id,
      currentEmail,
      auth.dbUser?.id
    );
    return {
      status: 200,
      body: {
        success: true,
        alreadyAccepted: true,
        storeUsername: member.store.username,
        storeName: member.store.businessName || member.store.username,
        role: member.role === 'Admin' ? 'Admin' : 'Usuario',
        stores,
        storeCreationQuota,
      },
    };
  }

  if (statusLower !== 'pending') {
    return { status: 400, body: { success: false, error: 'Esta invitación ya no está disponible.' } };
  }

  await acceptStoreInvitationByIdInRepo(prisma, {
    memberId: member.id,
    userId: auth.dbUser?.id || auth.user.id,
  });

  invalidateUserCache(auth.user.id);
  if (auth.dbUser?.id && auth.dbUser.id !== auth.user.id) {
    invalidateUserCache(auth.dbUser.id);
  }
  invalidateStoreLookupCache(member.store.username);
  invalidateStoreLookupCache(member.store.id);
  publishStoreInvalidate(member.store.id, ['workspace', 'settings', 'core']);

  const { stores, storeCreationQuota } = await findUserStoresAndQuota(
    prisma,
    auth.user.id,
    currentEmail,
    auth.dbUser?.id
  );

  return {
    status: 200,
    body: {
      success: true,
      storeUsername: member.store.username,
      storeName: member.store.businessName || member.store.username,
      role: member.role === 'Admin' ? 'Admin' : 'Usuario',
      stores,
      storeCreationQuota,
    },
  };
}

export function logoutAuthSession(req: express.Request, res: express.Response) {
  res.setHeader('Cache-Control', 'no-store');

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
  const tok = bearerToken || extractAccessTokenFromCookies(req.cookies);
  if (tok) {
    const payload = decodeJwtPayloadUnsafe(tok);
    if (payload?.sub) {
      invalidateUserCache(String(payload.sub));
    }
  }

  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https') ||
    process.env.NODE_ENV === 'production';
  const names = Object.keys(req.cookies || {}).filter(
    (n) => n.startsWith('sb-') || n.includes('auth-token') || n.includes('supabase')
  );
  for (const name of names) {
    res.clearCookie(name, {
      path: '/',
      httpOnly: false,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
    });
    res.clearCookie(name, { path: '/' });
  }
  clearHostOnlyCookie(req, res, APP_SESSION_COOKIE);
  clearHostOnlyCookie(req, res, ADMIN_SESSION_COOKIE);
}

export async function getStoreAccessSummaryForAgent(prisma: PrismaClient, storeId: string) {
  const store = await findStoreAccessSummary(prisma, storeId);
  if (!store) return null;
  return {
    storeId: store.id,
    username: store.username,
    businessName: store.businessName,
    ownerUserId: store.userId,
    ownerEmail: store.user?.email || null,
    ownerRole: store.user?.role || 'user',
    ownerIsActive: Boolean(store.user?.isActive),
    storeIsDisabled: Boolean(store.isDisabled),
    storeDisabledReason: store.disabledReason || null,
    storeSuspensionReason: store.suspensionReason || null,
  };
}

function escapeCallbackHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeCallbackJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildGoogleOAuthCallbackHtml(params: {
  code?: string;
  error?: string;
  errorCode?: string;
  errorDescription?: string;
}): string {
  const hasError = Boolean(params.error || params.errorCode);
  const title = hasError ? 'No se pudo completar el acceso' : 'Conectando con Lidini';
  const subtitle = hasError
    ? 'Puedes cerrar esta ventana e intentarlo nuevamente.'
    : 'Completa el ingreso automáticamente. Esta ventana se cerrará en un instante.';

  const queryPayload = {
    code: String(params.code || '').slice(0, 2048),
    error: String(params.error || '').slice(0, 256),
    errorCode: String(params.errorCode || '').slice(0, 256),
    errorDescription: String(params.errorDescription || '').slice(0, 512),
  };

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeCallbackHtml(title)} · Lidini</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #062019;
      color: #0f172a;
      padding: 20px;
    }
    .card {
      max-width: 400px;
      width: 100%;
      background: #ffffff;
      border-radius: 18px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 14px;
      background: ${hasError ? '#fef2f2' : '#ecfdf5'};
      color: ${hasError ? '#dc2626' : '#164e43'};
    }
    h1 { font-size: 18px; margin: 0 0 8px; color: #0f172a; }
    p { font-size: 13.5px; color: #475569; margin: 0 0 18px; line-height: 1.45; }
    button {
      border: 0;
      border-radius: 10px;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      background: #164e43;
      color: #ffffff;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${hasError ? '!' : '✓'}</div>
    <h1>${escapeCallbackHtml(title)}</h1>
    <p>${escapeCallbackHtml(subtitle)}</p>
    <button type="button" onclick="window.close()">Cerrar ventana</button>
  </div>
  <script>
    (function () {
      var qp = ${serializeCallbackJson(queryPayload)};
      var hashParams = new URLSearchParams(
        (window.location.hash || '').replace(/^#/, '')
      );
      var payload = {
        type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
        code: qp.code || hashParams.get('code') || '',
        accessToken: hashParams.get('access_token') || '',
        refreshToken: hashParams.get('refresh_token') || '',
        expiresIn: Number(hashParams.get('expires_in') || 0) || 0,
        error: qp.error || hashParams.get('error') || '',
        errorCode: qp.errorCode || hashParams.get('error_code') || '',
        errorDescription: qp.errorDescription || hashParams.get('error_description') || ''
      };
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          window.setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 200);
          return;
        }
      } catch (e) {}
      try {
        window.location.replace('/auth/callback' + (window.location.search || '') + (window.location.hash || ''));
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}
