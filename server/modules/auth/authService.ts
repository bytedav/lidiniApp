import type express from 'express';
import type { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { LRUCache } from 'lru-cache';
import {
  fetchFullStoreByOwner,
  fetchFullStoreBySlug,
  invalidateStoreLookupCache,
} from '../store_settings';
import {
  checkRegisterPreconditions,
  confirmAuthUserEmailByEmail,
  confirmAuthUserEmailById,
  createPendingStoreOnLogin,
  createStoreAtomicOnRegister,
  executeRegisterStoreRpc,
  fetchPendingStoreAndSaasMetaForUser,
  findConcurrentStoreByUserId,
  findDbUserByIdOrEmail,
  findLiteStoreByUserId,
  findLiteStoreForAuthMe,
  findRecoveryStoreForUser,
  findStoreAccessSummary,
  findStoreUsernameByUserId,
  upsertDbUserSafe,
} from './authRepo';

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
type CachedDbUser = { id: string; email: string; role: string; isActive: boolean };
const USER_CACHE_TTL_MS = 60_000;
const userCacheById = new LRUCache<string, CachedDbUser>({
  max: 2000,
  ttl: USER_CACHE_TTL_MS,
});

export function primeUserCache(
  u: { id: string; email: string; role: string; isActive: boolean } | null | undefined,
  aliasId?: string
) {
  if (!u?.id) return;
  const entry: CachedDbUser = {
    id: u.id,
    email: u.email,
    role: u.role,
    isActive: Boolean(u.isActive),
  };
  userCacheById.set(u.id, entry);
  if (aliasId && aliasId !== u.id) {
    userCacheById.set(aliasId, entry);
  }
}

export function invalidateUserCache(userId?: string) {
  if (userId) userCacheById.delete(userId);
  else userCacheById.clear();
}

export function getCachedDbUser(
  userId: string
): { id: string; email: string; role: string; isActive: boolean } | null {
  const hit = userCacheById.get(userId);
  if (!hit) return null;
  return { id: hit.id, email: hit.email, role: hit.role, isActive: hit.isActive };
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
  const hasAuthCookie = Object.keys(req.cookies || {}).some(
    (k) => k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase')
  );
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';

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
      p === '/auth/logout' ||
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
      p === '/payments/mercadopago/oauth/callback/'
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
  const user = (req as any)._authChecked
    ? (req as any).authUser
    : await extractVerifiedUser(req, res);
  if (!user) {
    return { authorized: false, error: 'No autenticado o sesión expirada', status: 401 };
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
      error: 'Acceso denegado: Se requieren permisos de administrador',
      status: 403,
    };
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
    return { authenticated: false, user: null, dbUser: null, isAdmin: false };
  }

  let dbUser = getCachedDbUser(user.id);
  if (!dbUser) {
    const cleanEmail = (user.email || '').toLowerCase().trim();
    dbUser = await findDbUserByIdOrEmail(prisma, user.id, cleanEmail);
    if (!dbUser && user.id && cleanEmail) {
      dbUser = await upsertDbUserSafe(prisma, user.id, cleanEmail);
    }
    if (dbUser) {
      primeUserCache(dbUser, user.id);
    }
  }

  if (!dbUser || !dbUser.isActive) {
    return { authenticated: false, user: null, dbUser: null, isAdmin: false };
  }

  const isAdmin = dbUser.role === 'admin' || dbUser.role === 'superadmin';
  return {
    authenticated: true,
    user,
    dbUser,
    isAdmin,
  };
}

export function isStoreOwnerOrAdmin(
  auth: { isAdmin?: boolean; user?: { id?: string } | null; dbUser?: { id?: string } | null },
  ownerUserId?: string | null
): boolean {
  if (auth.isAdmin) return true;
  if (!ownerUserId) return false;
  return ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id;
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

export async function completePendingStoreForUser(
  prisma: PrismaClient,
  auth: { authenticated: boolean; user?: any }
): Promise<{ status: number; body: Record<string, any> }> {
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No hay sesión de usuario activa.' } };
  }

  const existingStore = await findStoreUsernameByUserId(prisma, auth.user.id);
  if (existingStore?.username) {
    return { status: 200, body: { success: true, slug: existingStore.username, created: false } };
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
  const cleanUsername = String(username)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '');
  const cleanBusinessName = String(businessName).trim();
  const cleanCategory = String(category).trim();
  const cleanWhatsapp = String(whatsappNumber).trim();
  const cleanPhone = String(personalPhone || whatsappNumber).trim();
  const cleanCountry = String(country || 'Perú').trim();

  if (cleanUsername.length < 3) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'El nombre de usuario/enlace debe tener al menos 3 caracteres.',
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

  const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';
  const slug = store?.username || '';

  return {
    status: 200,
    body: {
      success: true,
      user: dbUser || { id: user.id, email: user.email, role: 'user' },
      store,
      fullStore: fullStore || undefined,
      slug,
      isAdmin,
      noStore: !slug && !isAdmin,
      session: authData.session,
    },
  };
}

function buildLiteBootstrapStorePayload(rawStore: any) {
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

  return {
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
    isLiteBootstrap: true,
  };
}

export async function getCurrentAuthSession(params: {
  prisma: PrismaClient;
  user: any;
  includeStore: boolean;
}) {
  const { prisma, user, includeStore } = params;
  const cleanEmail = (user.email || '').toLowerCase().trim();

  const cachedDbUser = getCachedDbUser(user.id);
  let [dbUser, liteStore] = await Promise.all([
    cachedDbUser
      ? Promise.resolve(cachedDbUser)
      : findDbUserByIdOrEmail(prisma, user.id, cleanEmail),
    findLiteStoreForAuthMe(prisma, user.id, cleanEmail, { includeBootstrap: includeStore }),
  ]);

  if (!dbUser) {
    dbUser = await upsertDbUserSafe(prisma, user.id, cleanEmail);
  }

  if (!liteStore && dbUser && dbUser.id !== user.id) {
    liteStore = await findLiteStoreByUserId(prisma, dbUser.id, { includeBootstrap: includeStore });
  }

  if (dbUser && !cachedDbUser) {
    primeUserCache(dbUser, user.id);
  }

  const store = liteStore
    ? { id: liteStore.id, username: liteStore.username, businessName: liteStore.businessName }
    : null;
  const fullStore = includeStore && liteStore ? buildLiteBootstrapStorePayload(liteStore) : undefined;

  const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';

  return {
    authenticated: true,
    user: dbUser || { id: user.id, email: user.email, role: 'user' },
    store,
    ...(fullStore ? { fullStore } : {}),
    isAdmin,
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
