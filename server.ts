import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { createChatbotModule } from './server/modules/chatbot';
import { createCrmRouter } from './server/modules/crm';
import { createCampaignsRouter } from './server/modules/campaigns';
import { createCatalogRouter } from './server/modules/catalog';
import { createPromotionsRouter } from './server/modules/promotions';
import { createOrdersRouter } from './server/modules/orders';
import { createCajaRouter } from './server/modules/caja';
import { createMiWebRouter } from './server/modules/mi_web';
import {
  ALL_DB_DAYS,
  createShippingPaymentsRouter,
} from './server/modules/shipping_payments';
import { createReportsRouter } from './server/modules/reports';
import { createPlansBillingRouter } from './server/modules/plans_billing';
import {
  createAdminSaasRouter,
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
} from './server/modules/admin_saas';
import {
  cleanupExpiredChatbotStorage,
  createMediaR2Router,
  deleteFromStorage,
  deleteUnreferencedMediaUrls,
  getS3Client,
  localUploadsDir,
  migrateLegacyPublicPrivateAssets,
  pendingPrivateUploadOwners,
  privateUploadsDir,
  promoteChatbotMediaToReceipt,
  uploadToStorage,
} from './server/modules/media_r2';
import {
  createStoreSettingsRouter,
  fetchFullStoreByOwner as fetchFullStoreByOwnerFromModule,
  fetchFullStoreBySlug as fetchFullStoreBySlugFromModule,
  getCachedStoreSummary as getCachedStoreSummaryFromModule,
  invalidateRubrosCache,
  invalidateStoreLookupCache,
  registerStoreCacheInvalidator,
} from './server/modules/store_settings';
import { registerAllPlatformModules } from './server/modules';
import { publishStoreEvent } from './server/chatbot/chatbotRealtime';
import {
  SlidingWindowRateLimiter,
  isValidPrivateMediaUrl,
  validatePrivateMediaSecretConfig,
} from './server/privateMediaCrypto';

dotenv.config();

function createMockPrisma(): PrismaClient {
  const noOpModel = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: any) => d?.data ?? {},
    update: async (d: any) => d?.data ?? {},
    delete: async () => ({}),
    upsert: async (d: any) => d?.create ?? d?.update ?? {},
    deleteMany: async () => ({ count: 0 }),
    updateMany: async () => ({ count: 0 }),
    count: async () => 0,
    aggregate: async () => ({}),
    groupBy: async () => [],
  };
  let proxy: any;
  proxy = new Proxy({}, {
    get: (_target, prop: string) => {
      if (prop === '$transaction') {
        return async (arg: any) => {
          if (typeof arg === 'function') return arg(proxy);
          if (Array.isArray(arg)) return Promise.all(arg);
          return null;
        };
      }
      if (prop === '$executeRawUnsafe' || prop === '$executeRaw') return async () => 0;
      if (prop === '$queryRawUnsafe' || prop === '$queryRaw') return async () => [];
      if (prop === '$connect' || prop === '$disconnect') return async () => {};
      return noOpModel;
    },
  });
  return proxy as PrismaClient;
}

let prisma: PrismaClient;
if (!process.env.DATABASE_URL) {
  console.warn('[AI Studio] DATABASE_URL not set — using mock Prisma client');
  prisma = createMockPrisma();
} else {
  try {
    prisma = new PrismaClient();
    void prisma.$connect().catch(() => {});
  } catch (err) {
    console.warn('[AI Studio] Database not connected — using mock', err);
    prisma = createMockPrisma();
  }
}

const app = express();
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const port = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT)) || 3000;

// CORS middleware para soporte completo en iframe y orígenes externos
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, X-Requested-With');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

const getCachedStoreSummary = (slugOrId: string) =>
  getCachedStoreSummaryFromModule(prisma, slugOrId);
const fetchFullStoreBySlug = (cleanSlug: string) =>
  fetchFullStoreBySlugFromModule(prisma, cleanSlug);
const fetchFullStoreByOwner = (userId: string, cleanEmail: string, extraUserId?: string) =>
  fetchFullStoreByOwnerFromModule(prisma, userId, cleanEmail, extraUserId);

// Chatbot WhatsApp (Evolution Go + IA) module
const chatbotModule = createChatbotModule({
  prisma,
  getVerifiedAuth,
  getVerifiedAdminUser,
  isStoreOwnerOrAdmin,
  fetchFullStoreBySlug,
  fetchFullStoreByOwner,
  uploadMediaBuffer: (buffer, originalName, mimeType) =>
    uploadToStorage(prisma, buffer, originalName, mimeType, 'chatbot-media'),
  deleteMediaUrl: (urlOrKey) => deleteFromStorage(urlOrKey),
  promoteMediaToReceipt: (urlOrKey, ownerUserId) =>
    promoteChatbotMediaToReceipt(prisma, urlOrKey, ownerUserId),
  cleanupExpiredMediaStorage: (cutoffDate) => cleanupExpiredChatbotStorage(prisma, cutoffDate),
});
registerStoreCacheInvalidator((keyOrId) => chatbotModule.invalidateStoreCache?.(keyOrId));

// Rutas de webhook con límite propio de 30mb (soporta media inline en base64 cuando Evolution Go tiene WebhookFiles activo) ANTES del parser global de 50mb
const webhookJsonParser = express.json({ limit: '30mb' });
app.post('/api/chatbot/webhook', webhookJsonParser, chatbotModule.handleWebhook);
app.post('/api/chatbot/webhook/:storeId', webhookJsonParser, chatbotModule.handleWebhook);

// Body & Cookie parsers
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// Cache en memoria de JWKS de Supabase Auth para verificar tokens JWT localmente (<1 ms, sin HTTPS)
let cachedJwks: { keys: any[] } | null = null;
let jwksFetchedAt = 0;
let jwksInFlight: Promise<{ keys: any[] } | null> | null = null;
const JWKS_TTL_MS = 15 * 60 * 1000;

async function getCachedJwks(forceRefresh = false): Promise<{ keys: any[] } | null> {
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
type CachedDbUser = { id: string; email: string; role: string; isActive: boolean; expiresAt: number };
const USER_CACHE_TTL_MS = 30_000;
const userCacheById = new Map<string, CachedDbUser>();

function primeUserCache(u: { id: string; email: string; role: string; isActive: boolean } | null | undefined, aliasId?: string) {
  if (!u?.id) return;
  const entry: CachedDbUser = {
    id: u.id,
    email: u.email,
    role: u.role,
    isActive: Boolean(u.isActive),
    expiresAt: Date.now() + USER_CACHE_TTL_MS,
  };
  userCacheById.set(u.id, entry);
  if (aliasId && aliasId !== u.id) {
    userCacheById.set(aliasId, entry);
  }
}

function invalidateUserCache(userId?: string) {
  if (userId) userCacheById.delete(userId);
  else userCacheById.clear();
}

function getCachedDbUser(userId: string): { id: string; email: string; role: string; isActive: boolean } | null {
  const hit = userCacheById.get(userId);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    userCacheById.delete(userId);
    return null;
  }
  return { id: hit.id, email: hit.email, role: hit.role, isActive: hit.isActive };
}

const SERVER_STARTED_AT = new Date().toISOString();
const FALLBACK_BUILD_ID =
  process.env.BUILD_ID || process.env.K_REVISION || `srv-${Date.now().toString(36)}`;

function getAppVersionInfo() {
  let buildId = FALLBACK_BUILD_ID;
  let builtAt = SERVER_STARTED_AT;
  if (process.env.NODE_ENV === 'production') {
    try {
      const versionPath = path.resolve('dist/version.json');
      if (fs.existsSync(versionPath)) {
        const parsed = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
        if (parsed?.buildId) buildId = String(parsed.buildId);
        if (parsed?.builtAt) builtAt = String(parsed.builtAt);
      }
    } catch {}
  }
  return {
    buildId,
    builtAt,
    startedAt: SERVER_STARTED_AT,
    env: process.env.NODE_ENV || 'development',
  };
}

function extractAccessTokenFromCookies(cookies: Record<string, string> | undefined): string {
  if (!cookies) return '';
  try {
    const cookieKeys = Object.keys(cookies).filter((k) => k.startsWith('sb-') && k.includes('-auth-token'));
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

function decodeJwtPayloadUnsafe(token: string): any {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

// Helper para crear cliente SSR de Supabase con cookies
function createExpressSupabaseClient(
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

  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https') || process.env.NODE_ENV === 'production';
  return createServerClient(
    supabaseUrl,
    supabaseKey,
    {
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
          // Si la respuesta ya se envió (p. ej. por timeout) no se pueden fijar más cookies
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
    }
  );
}

// Helper para extraer usuario verificado: prioriza verificación criptográfica local con JWKS (<1 ms)
// y solo consulta Supabase Auth por HTTPS si la cookie requiere refresh o falta la clave pública.
async function extractVerifiedUser(req: express.Request, res: express.Response) {
  const hasAuthCookie = Object.keys(req.cookies || {}).some(
    (k) => k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase')
  );
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';

  // Cortocircuito inmediato (0ms) si la petición no trae ni cookies de sesión ni token Bearer
  if (!hasAuthCookie && !bearerToken) {
    return null;
  }

  const supabase = (req as any).supabase || createExpressSupabaseClient(req, res);
  const candidateToken = bearerToken || extractAccessTokenFromCookies(req.cookies);

  if (candidateToken && typeof supabase.auth.getClaims === 'function') {
    try {
      let jwks = await getCachedJwks();
      let claimsRes = await supabase.auth.getClaims(candidateToken, jwks ? { jwks } : {});
      if ((!claimsRes?.data?.claims) && Date.now() - jwksFetchedAt > 10_000) {
        // Reintentar una sola vez si hubo rotación de JWKS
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

  // Fallback remoto solo si el JWT no pudo verificarse localmente (p.ej. expirado con refresh cookie, o HMAC HS256)
  if (bearerToken) {
    try {
      const { data: { user } } = await supabase.auth.getUser(bearerToken);
      if (user) return user;
    } catch {}
  }

  if (hasAuthCookie) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) return user;
    } catch {}
  }

  return null;
}

// Middleware SSR: Solo se ejecuta para rutas /api protegidas, NUNCA para assets de Vite ni endpoints públicos
app.use('/api', async (req, res, next) => {
  // Las respuestas de la API (sesión, usuario, tienda) nunca deben quedar en caché
  res.setHeader('Cache-Control', 'no-store');
  const p = req.path;
  // Omitir endpoints públicos o de login/logout para no generar llamadas remotas innecesarias a Supabase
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
    p.startsWith('/chatbot/webhook')
  ) {
    return next();
  }

  const supabase = createExpressSupabaseClient(req, res);
  (req as any).supabase = supabase;

  try {
    const user = await extractVerifiedUser(req, res);
    (req as any).authUser = user;
  } catch {
    (req as any).authUser = null;
  } finally {
    (req as any)._authChecked = true;
  }

  next();
});

// Verificación estricta de rol admin en el servidor por acción (siempre verifica rol en PostgreSQL)
async function getVerifiedAdminUser(req: express.Request, res: express.Response) {
  const user = (req as any)._authChecked ? (req as any).authUser : await extractVerifiedUser(req, res);
  if (!user) {
    return { authorized: false, error: 'No autenticado o sesión expirada', status: 401 };
  }

  const cleanEmail = (user.email || '').toLowerCase().trim();
  const dbUser = await prisma.user.findFirst({
    where: {
      OR: [
        { id: user.id },
        ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }] : []),
      ],
    },
    select: { id: true, email: true, role: true, isActive: true },
  });

  if (!dbUser || !dbUser.isActive) {
    return { authorized: false, error: 'Usuario no activo o no encontrado', status: 403 };
  }

  primeUserCache(dbUser);

  if (dbUser.role !== 'admin' && dbUser.role !== 'superadmin') {
    return { authorized: false, error: 'Acceso denegado: Se requieren permisos de administrador', status: 403 };
  }

  return { authorized: true, user: dbUser };
}

// Verificación de usuario y rol para acciones de tienda (usa userCacheById de 30s + verificación de store.userId en DB)
async function getVerifiedAuth(req: express.Request, res: express.Response) {
  const user = (req as any)._authChecked ? (req as any).authUser : await extractVerifiedUser(req, res);
  if (!user) {
    return { authenticated: false, user: null, dbUser: null, isAdmin: false };
  }

  let dbUser = getCachedDbUser(user.id);
  if (!dbUser) {
    const cleanEmail = (user.email || '').toLowerCase().trim();
    dbUser = await prisma.user.findFirst({
      where: {
        OR: [
          { id: user.id },
          ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }] : []),
        ],
      },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!dbUser && user.id && cleanEmail) {
      dbUser = await prisma.user.upsert({
        where: { id: user.id },
        update: { email: cleanEmail, isActive: true },
        create: { id: user.id, email: cleanEmail, role: 'user', isActive: true },
        select: { id: true, email: true, role: true, isActive: true },
      }).catch(async () => {
        return prisma.user.findFirst({
          where: {
            OR: [
              { id: user.id },
              { email: { equals: cleanEmail, mode: 'insensitive' as const } },
            ],
          },
          select: { id: true, email: true, role: true, isActive: true },
        });
      });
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

function isStoreOwnerOrAdmin(
  auth: { isAdmin?: boolean; user?: { id?: string } | null; dbUser?: { id?: string } | null },
  ownerUserId?: string | null
): boolean {
  if (auth.isAdmin) return true;
  if (!ownerUserId) return false;
  return ownerUserId === auth.user?.id || ownerUserId === auth.dbUser?.id;
}


function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function enforceIpRateLimit(
  limiter: SlidingWindowRateLimiter,
  req: express.Request,
  res: express.Response,
  prefix: string,
  errorMessage: string
): boolean {
  const clientIp = getClientIp(req);
  const check = limiter.check(`${prefix}:${clientIp}`);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSeconds));
    res.status(429).json({
      success: false,
      error: errorMessage,
    });
    return false;
  }
  return true;
}

function maskPersonName(name: string | null | undefined): string | null {
  const clean = String(name || '').trim();
  if (!clean) return null;
  return clean
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(3, part.length - 1))}`))
    .join(' ');
}

function maskPhoneNumber(phone: string | null | undefined): string | null {
  const clean = String(phone || '').trim();
  if (!clean) return null;
  const digits = clean.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `***${digits.slice(-4)}`;
}

function maskShippingAddress(address: string | null | undefined): string | null {
  const clean = String(address || '').trim();
  if (!clean) return null;
  if (clean.length <= 8) return `${clean.slice(0, 2)}***`;
  return `${clean.slice(0, 6)}***${clean.slice(-4)}`;
}

// Per-IP rate limiters for auth, checkout & tracking endpoints
const authLoginRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});
const authRegisterRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 10,
});
const publicOrderCreateRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});
const publicOrderTrackRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 30,
});
const publicVisitRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 60,
});

const SELF_PAUSE_REASON = 'Tienda pausada temporalmente';

function isStoreAdminSuspended(
  store: { isDisabled?: boolean | null; disabledReason?: string | null } | null | undefined
): boolean {
  if (!store?.isDisabled) return false;
  const reason = String(store.disabledReason || '').trim().toLowerCase();
  return reason !== SELF_PAUSE_REASON.toLowerCase();
}

// Módulo Almacenamiento R2 y Medios Privados (/uploads, /api/r2/*, /api/media/private)
app.use(createMediaR2Router({ prisma, getVerifiedAuth }));


// API: Versión del despliegue activo para auto-actualización inmediata de clientes
app.get('/api/app-version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.json(getAppVersionInfo());
});

// Módulo Planes, Suscripciones y Saldo (/api/plans*, /api/balance*, /api/store/:slug/balance, /api/store/sync-limits)
app.use(
  createPlansBillingRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    isValidPrivateMediaUrl,
  })
);

// Módulo Configuración de Tienda, Rubros y Storefront (/api/rubros, /api/store/:slug, /api/store/settings)
app.use(
  createStoreSettingsRouter({
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    selfPauseReason: SELF_PAUSE_REASON,
    deleteUnreferencedMediaUrls: (urls) => deleteUnreferencedMediaUrls(prisma, urls),
  })
);

// Módulo Envíos, Horarios y Métodos de Pago (/api/store/integrations/shalom)
app.use(
  createShippingPaymentsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
  })
);

// Módulo Caja / Punto de Venta POS (/api/caja/*)
app.use(
  createCajaRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
  })
);


// Módulo Pedidos y Flujo Comercial (/api/orders*)
app.use(
  createOrdersRouter({
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    selfPauseReason: SELF_PAUSE_REASON,
    enforceIpRateLimit,
    publicOrderCreateRateLimiter,
    publicOrderTrackRateLimiter,
    maskPersonName,
    maskPhoneNumber,
    maskShippingAddress,
    notifyOrderStatusChangeToWhatsapp: (orderId, newStatus) =>
      chatbotModule.notifyOrderStatusChangeToWhatsapp(orderId, newStatus),
  })
);



// Módulo Reportes y Visitas (/api/visits)
app.use(
  createReportsRouter({
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    enforceIpRateLimit,
    publicVisitRateLimiter,
  })
);

// Módulo Catálogo y Variantes (/api/products/*, /api/catalog/reorder, /api/categories*)
app.use(
  createCatalogRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    deleteUnreferencedMediaUrls: (urls) => deleteUnreferencedMediaUrls(prisma, urls),
  })
);

// Módulo Promociones y Descuentos (/api/promotions*)
app.use(
  createPromotionsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  })
);



// Módulo Mi Web / Storefront (/api/mi-web/*)
app.use(
  createMiWebRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchFullStoreBySlug,
    selfPauseReason: SELF_PAUSE_REASON,
  })
);


app.post('/api/auth/complete-store', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No hay sesión de usuario activa.' });
    }

    const existingStore = await prisma.store.findFirst({
      where: { userId: auth.user.id },
      select: { username: true },
    });
    if (existingStore?.username) {
      return res.json({ success: true, slug: existingStore.username, created: false });
    }

    const pendingStore = (auth.user.user_metadata as any)?.pending_store;
    if (pendingStore?.username && pendingStore?.businessName && process.env.DATABASE_URL) {
      const cleanUsername = String(pendingStore.username).toLowerCase().trim();
      const rows = await prisma.$queryRawUnsafe<Array<{ result: any }>>(
        `SELECT public.register_store($1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::uuid) AS result`,
        cleanUsername,
        String(pendingStore.businessName),
        String(pendingStore.category || 'General'),
        String(pendingStore.country || 'Perú'),
        String(pendingStore.whatsapp || ''),
        String(pendingStore.phone || pendingStore.whatsapp || ''),
        auth.user.id
      );
      const rpcRes = rows?.[0]?.result;
      if (rpcRes?.success) {
        invalidateStoreLookupCache(cleanUsername);
        return res.json({ success: true, slug: cleanUsername, created: true });
      }
      return res.status(400).json({
        success: false,
        error: rpcRes?.error || 'No se pudo crear la tienda. Inténtalo de nuevo.',
      });
    }

    return res.status(404).json({ success: false, error: 'Tienda no encontrada para este usuario.' });
  } catch (err: any) {
    console.error('Error in POST /api/auth/complete-store:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al completar el registro.' });
  }
});

// Auth API: Registro atómico de usuario y tienda con verificación y auto-activación
app.post('/api/auth/register', async (req, res) => {
  if (
    !enforceIpRateLimit(
      authRegisterRateLimiter,
      req,
      res,
      'register',
      'Demasiados intentos de registro desde esta IP. Intenta nuevamente en un minuto.'
    )
  ) {
    return;
  }
  try {
    const {
      businessName,
      username,
      category,
      whatsappNumber,
      personalPhone,
      country,
      email,
      password,
    } = req.body;

    if (!businessName || !username || !category || !whatsappNumber || !email || !password) {
      return res.status(400).json({ success: false, error: 'Por favor completa todos los campos requeridos.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPassword = String(password).trim();
    const cleanUsername = String(username).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const cleanBusinessName = String(businessName).trim();
    const cleanCategory = String(category).trim();
    const cleanWhatsapp = String(whatsappNumber).trim();
    const cleanPhone = String(personalPhone || whatsappNumber).trim();
    const cleanCountry = String(country || 'Perú').trim();

    if (cleanUsername.length < 3) {
      return res.status(400).json({ success: false, error: 'El nombre de usuario/enlace debe tener al menos 3 caracteres.' });
    }
    if (cleanPassword.length < 8) {
      return res.status(400).json({ success: false, error: 'La contraseña debe tener al menos 8 caracteres.' });
    }

    // 1. Verificar disponibilidad de username, email, existencia previa y configuración base en 1 consulta SQL
    let existingStore: any = null;
    let existingStoreForEmail: any = null;
    let userAlreadyExists = false;
    let saasWelcomeBonus: number | null = null;
    let freePlanId: string | null = null;

    if (process.env.DATABASE_URL) {
      try {
        const precheckRows = await prisma.$queryRawUnsafe<any[]>(
          `SELECT
             (SELECT row_to_json(s) FROM (
               SELECT "id", "username", "email", "businessName", "description", "category", "whatsappNumber",
                      "personalPhone", "country", "balance", "primaryColor", "highlightMessage", "createdAt"
               FROM "stores"
               WHERE "username" = $1 AND "deletedAt" IS NULL
               LIMIT 1
             ) s) AS "existingStore",
             (SELECT row_to_json(s2) FROM (
               SELECT "id", "username", "businessName", "description", "category", "whatsappNumber",
                      "personalPhone", "country", "email", "balance", "primaryColor", "highlightMessage", "createdAt"
               FROM "stores"
               WHERE LOWER("email") = $2 AND "deletedAt" IS NULL
               LIMIT 1
             ) s2) AS "existingStoreForEmail",
             (
               EXISTS(SELECT 1 FROM "users" WHERE LOWER("email") = $2)
               OR EXISTS(SELECT 1 FROM auth.users WHERE LOWER(email) = $2)
             ) AS "userExists",
             (SELECT "welcomeBonusPEN" FROM "saas_settings" WHERE "id" = 'default' LIMIT 1) AS "welcomeBonusPEN",
             (SELECT "id" FROM "plans" WHERE "planKey" = 'gratuito' LIMIT 1) AS "freePlanId"`,
          cleanUsername,
          cleanEmail
        );
        const row = precheckRows?.[0];
        existingStore = row?.existingStore || null;
        existingStoreForEmail = row?.existingStoreForEmail || null;
        userAlreadyExists = Boolean(row?.userExists);
        saasWelcomeBonus = row?.welcomeBonusPEN != null ? Number(row.welcomeBonusPEN) : null;
        freePlanId = row?.freePlanId || null;
      } catch {
        const [es, ese, epu, scfg, fp] = await Promise.all([
          prisma.store.findFirst({ where: { username: cleanUsername, deletedAt: null } }),
          prisma.store.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' }, deletedAt: null } }),
          prisma.user.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' } }, select: { id: true } }),
          prisma.saasSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
          prisma.planConfig.findFirst({ where: { planKey: 'gratuito' }, select: { id: true } }).catch(() => null),
        ]);
        existingStore = es;
        existingStoreForEmail = ese;
        userAlreadyExists = Boolean(epu);
        saasWelcomeBonus = scfg ? Number(scfg.welcomeBonusPEN) : null;
        freePlanId = fp?.id || null;
      }
    } else {
      const [es, ese, epu, scfg, fp] = await Promise.all([
        prisma.store.findFirst({ where: { username: cleanUsername, deletedAt: null } }),
        prisma.store.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' }, deletedAt: null } }),
        prisma.user.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' } }, select: { id: true } }),
        prisma.saasSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
        prisma.planConfig.findFirst({ where: { planKey: 'gratuito' }, select: { id: true } }).catch(() => null),
      ]);
      existingStore = es;
      existingStoreForEmail = ese;
      userAlreadyExists = Boolean(epu);
      saasWelcomeBonus = scfg ? Number(scfg.welcomeBonusPEN) : null;
      freePlanId = fp?.id || null;
    }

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
        if (attempt < 2 && (msg.includes('email not confirmed') || msg.includes('email_not_confirmed') || msg.includes('invalid login'))) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        break;
      }

      if (!signInData?.user || !signInData?.session) return null;

      let matchedStore: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        matchedStore = await prisma.store.findFirst({
          where: {
            OR: [{ userId: signInData.user.id }, { email: { equals: cleanEmail, mode: 'insensitive' } }],
            deletedAt: null,
          },
          select: {
            id: true,
            username: true,
            businessName: true,
            description: true,
            category: true,
            whatsappNumber: true,
            personalPhone: true,
            country: true,
            email: true,
            balance: true,
            primaryColor: true,
            highlightMessage: true,
          },
        });
        if (matchedStore) break;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 850));
      }

      return { signInData, matchedStore };
    };

    // Recuperación idempotente: si el mismo registro recién creado (últimos 5 min, mismo email y username)
    // se reintenta por caída de red o doble clic, autenticar con su contraseña y completar el flujo a /welcome.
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
      if (retrySignInErr && (retrySignInErr.message || '').toLowerCase().includes('email not confirmed')) {
        await prisma.$executeRawUnsafe(
          `UPDATE auth.users SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()) WHERE LOWER(email) = $1;`,
          cleanEmail
        ).catch(() => {});
        const retried = await supabaseClient.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        retrySignIn = retried.data;
        retrySignInErr = retried.error;
      }
      if (!retrySignInErr && retrySignIn?.session) {
        console.log('[auth/register] Idempotent recovery -> /welcome:', cleanEmail, recentlyCreatedMatchingStore.username, `${Date.now() - regStartedAt}ms`);
        return res.json({
          success: true,
          store: formatStoreResponse(recentlyCreatedMatchingStore),
          slug: recentlyCreatedMatchingStore.username,
          session: retrySignIn.session,
        });
      }
    }

    if (existingStore) {
      return res.status(400).json({
        success: false,
        error: `El nombre de usuario/enlace "${cleanUsername}" ya se encuentra registrado por otra tienda. Elige otro por favor.`,
      });
    }

    if (existingStoreForEmail) {
      return res.status(400).json({
        success: false,
        error: 'Este correo electrónico ya tiene una tienda registrada. Por favor inicia sesión con tu contraseña.',
      });
    }

    let userId: string;
    let authSession: any = null;

    if (userAlreadyExists) {
      // El usuario ya existe en Auth pero no tiene tienda: autenticarlo con su contraseña para crearle su tienda
      const { data: signInData, error: signInErr } = await supabaseClient.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (signInErr || !signInData?.user) {
        const errLower = (signInErr?.message || '').toLowerCase();
        if (errLower.includes('email not confirmed') || errLower.includes('email_not_confirmed')) {
          return res.status(400).json({
            success: false,
            error: 'Este correo ya tiene una cuenta pendiente de confirmación. Revisa tu bandeja o intenta iniciar sesión.',
          });
        }
        return res.status(400).json({
          success: false,
          error: 'Este correo ya tiene una cuenta creada. Ingresa tu contraseña correcta para crear y activar tu tienda.',
        });
      }

      userId = signInData.user.id;
      authSession = signInData.session;
    } else {
      // Usuario nuevo: crear en Supabase Auth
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
            console.log('[auth/register] Recovered authError race -> /welcome:', cleanEmail, recovered.matchedStore.username);
            return res.json({
              success: true,
              store: formatStoreResponse(recovered.matchedStore),
              slug: recovered.matchedStore.username,
              session: recovered.signInData.session,
            });
          }
          if (recovered?.signInData?.user) {
            userId = recovered.signInData.user.id;
            authSession = recovered.signInData.session;
          } else {
            return res.status(400).json({
              success: false,
              error: authError.message || 'Error al crear la cuenta en el servicio de autenticación.',
            });
          }
        } else {
          return res.status(400).json({
            success: false,
            error: authError.message || 'Error al crear la cuenta en el servicio de autenticación.',
          });
        }
      } else if (!authData?.user) {
        return res.status(400).json({
          success: false,
          error: 'No se pudo crear la cuenta de usuario.',
        });
      } else if (!authData.user.identities || authData.user.identities.length === 0) {
        // Si Supabase devuelve identities vacío, el usuario ya existía (o se creó milisegundos antes en otra petición simultánea)
        const recovered = await recoverExistingUserSessionAndStore();
        if (recovered?.matchedStore) {
          console.log('[auth/register] Recovered concurrent signup -> /welcome:', cleanEmail, recovered.matchedStore.username);
          return res.json({
            success: true,
            store: formatStoreResponse(recovered.matchedStore),
            slug: recovered.matchedStore.username,
            session: recovered.signInData.session,
          });
        }
        if (recovered?.signInData?.user && recovered?.signInData?.session) {
          userId = recovered.signInData.user.id;
          authSession = recovered.signInData.session;
        } else {
          console.warn('[auth/register] Email already registered (identities empty):', cleanEmail);
          return res.status(400).json({
            success: false,
            error: 'Este correo electrónico ya se encuentra registrado. Por favor inicia sesión con tu contraseña.',
          });
        }
      } else {
        userId = authData.user.id;
        authSession = authData.session ?? null;

        // Solo auto-confirmar y hacer signInWithPassword si signUp no devolvió sesión
        if (!authSession) {
          await prisma.$executeRawUnsafe(
            `UPDATE auth.users 
             SET email_confirmed_at = NOW(), last_sign_in_at = NOW() 
             WHERE id = $1::uuid;`,
            userId
          ).catch((e: any) => console.warn('Could not auto-confirm user in auth.users:', e?.message));

          const { data: signInData } = await supabaseClient.auth.signInWithPassword({
            email: cleanEmail,
            password: cleanPassword,
          }).catch(() => ({ data: null }));

          if (signInData?.session) {
            authSession = signInData.session;
          }
        }
      }
    }

    // 7. Crear tienda, suscripción gratuita, bono de bienvenida, horarios y categoría en 1 consulta SQL CTE atómica
    const bonusAmount = saasWelcomeBonus != null ? Math.max(0, Number(saasWelcomeBonus) || 0) : 15.00;
    const resolvedFreePlanId = freePlanId || 'plan_gratuito';
    let newStore: any;
    try {
      if (process.env.DATABASE_URL) {
        const createdRows = await prisma.$queryRawUnsafe<any[]>(
          `WITH cfg AS (
             SELECT set_config('app.allow_balance_update', 'true', true) AS ok
           ),
           u AS (
             INSERT INTO "users" ("id", "email", "role", "isActive", "updatedAt")
             SELECT $1, $2, 'user'::"Role", true, NOW()
             FROM cfg
             ON CONFLICT ("id") DO UPDATE SET
               "email" = EXCLUDED."email",
               "isActive" = true,
               "updatedAt" = NOW()
             RETURNING "id"
           ),
           s AS (
             INSERT INTO "stores" (
               "id", "userId", "username", "businessName", "description", "category", "keywords",
               "country", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
               "email", "highlightMessage", "primaryColor", "groupingMode", "layoutBlock", "balance", "updatedAt"
             )
             SELECT
               u.id, u.id, $3, $4, $5, $6, $6,
               $7, $8, true, $9, true,
               $2, '¡Bienvenido a nuestra tienda online!', '#1e5144', 'fluida'::"GroupingMode", 'horizontal'::"LayoutBlock", $10::numeric(10,2), NOW()
             FROM u
             RETURNING "id", "username", "businessName", "description", "category", "whatsappNumber", "personalPhone", "country", "email", "balance", "primaryColor", "highlightMessage", "groupingMode", "layoutBlock"
           ),
           sub AS (
             INSERT INTO "subscriptions" ("id", "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
             SELECT 'sub_' || s.id, s.id, 'PLAN_GRATUITO'::"PlanName", 'mensual'::"BillingCycle", NULL, true, false, $11
             FROM s
             ON CONFLICT ("storeId") DO NOTHING
           ),
           tx AS (
             INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
             SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $10::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $12, 'Acreditación automática por registro de tienda en plataforma.'
             FROM s
             WHERE $10::numeric > 0
             ON CONFLICT ("id") DO NOTHING
           ),
           sched AS (
             INSERT INTO "day_schedules" ("storeId", "day", "mode")
             SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
             FROM s
             CROSS JOIN unnest($13::text[]) AS d(day)
             ON CONFLICT ("storeId", "day") DO NOTHING
           ),
           cat AS (
             INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
             SELECT $14, s.id, $6, 0
             FROM s
             WHERE $6 <> ''
             ON CONFLICT ("storeId", "name") DO NOTHING
           )
           SELECT * FROM s`,
          userId,
          cleanEmail,
          cleanUsername,
          cleanBusinessName,
          `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
          cleanCategory,
          cleanCountry,
          cleanWhatsapp,
          cleanPhone,
          bonusAmount,
          resolvedFreePlanId,
          new Date().toISOString(),
          ALL_DB_DAYS,
          `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        );
        newStore = createdRows?.[0];
      } else {
        newStore = await prisma.$transaction(async (txPrisma) => {
          await Promise.all([
            txPrisma.user.upsert({
              where: { id: userId },
              update: { email: cleanEmail, isActive: true },
              create: { id: userId, email: cleanEmail, role: 'user', isActive: true },
            }),
            txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`),
          ]);

          const store = await txPrisma.store.create({
            data: {
              id: userId,
              userId: userId,
              username: cleanUsername,
              businessName: cleanBusinessName,
              description: `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
              category: cleanCategory,
              keywords: cleanCategory,
              country: cleanCountry,
              whatsappNumber: cleanWhatsapp,
              isWhatsappVerified: true,
              personalPhone: cleanPhone,
              isPersonalPhoneVerified: true,
              email: cleanEmail,
              highlightMessage: '¡Bienvenido a nuestra tienda online!',
              primaryColor: '#1e5144',
              balance: bonusAmount,
            },
          });

          const postCreateOps: Promise<any>[] = [
            txPrisma.subscription.create({
              data: {
                id: `sub_${store.id}`,
                storeId: store.id,
                planName: 'PLAN_GRATUITO',
                billingCycle: 'mensual',
                planExpiryDate: null,
                planIsActive: true,
                isCancelled: false,
                planConfigId: resolvedFreePlanId,
              },
            }),
            txPrisma.daySchedule.createMany({
              data: ALL_DB_DAYS.map((day) => ({
                storeId: store.id,
                day,
                mode: 'abierto_24h',
              })),
              skipDuplicates: true,
            }),
          ];

          if (bonusAmount > 0) {
            postCreateOps.push(
              txPrisma.balanceTransaction.create({
                data: {
                  id: `tx_bono_${store.id.substring(0, 8)}`,
                  storeId: store.id,
                  type: 'recarga_manual_admin',
                  title: 'Bono promocional de bienvenida',
                  amount: bonusAmount,
                  bonusAmount: null,
                  status: 'completado',
                  approvedAt: new Date().toISOString(),
                  adminNotes: 'Acreditación automática por registro de tienda en plataforma.',
                },
              })
            );
          }

          if (cleanCategory) {
            postCreateOps.push(
              txPrisma.category.create({
                data: {
                  id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  storeId: store.id,
                  name: cleanCategory,
                  sortOrder: 0,
                },
              })
            );
          }

          await Promise.all(postCreateOps);
          return store;
        });
      }
    } catch (txErr: any) {
      if (txErr?.code === 'P2002' || txErr?.meta?.code === '23505' || /unique constraint|duplicate key/i.test(String(txErr?.message || ''))) {
        const concurrentStore = await prisma.store.findFirst({
          where: { userId, deletedAt: null },
        });
        if (concurrentStore) {
          primeUserCache({ id: userId, email: cleanEmail, role: 'user', isActive: true });
          console.log('[auth/register] Recovered store creation race -> /welcome:', cleanEmail, concurrentStore.username);
          return res.json({
            success: true,
            store: formatStoreResponse(concurrentStore),
            slug: concurrentStore.username,
            session: authSession,
          });
        }
      }
      throw txErr;
    }

    primeUserCache({ id: userId, email: cleanEmail, role: 'user', isActive: true });
    console.log('[auth/register] Success -> /welcome:', cleanEmail, newStore.username, `${Date.now() - regStartedAt}ms`);
    return res.json({
      success: true,
      store: formatStoreResponse(newStore),
      slug: newStore.username,
      session: authSession,
    });
  } catch (err: any) {
    console.error('Error in /api/auth/register:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al registrar comercio' });
  }
});

// Auth API: Iniciar sesión en el servidor con verificación en PostgreSQL (y carga completa de tienda en 1 paso)
app.post('/api/auth/login', async (req, res) => {
  if (
    !enforceIpRateLimit(
      authLoginRateLimiter,
      req,
      res,
      'login',
      'Demasiados intentos de inicio de sesión. Espera un minuto e intenta nuevamente.'
    )
  ) {
    return;
  }
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Por favor ingresa tu e-mail y contraseña.' });
    }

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
      return res.status(401).json({
        success: false,
        error: authError?.message || 'Correo o contraseña incorrectos.',
      });
    }

    const user = authData.user;

    // Consultar usuario y tienda completa en paralelo
    let [dbUser, fullStore] = await Promise.all([
      prisma.user.findFirst({
        where: {
          OR: [
            { id: user.id },
            { email: { equals: cleanEmail, mode: 'insensitive' } },
          ],
        },
        select: { id: true, email: true, role: true, isActive: true },
      }),
      fetchFullStoreByOwner(user.id, cleanEmail),
    ]);

    if (!dbUser) {
      dbUser = await prisma.user.upsert({
        where: { id: user.id },
        update: { email: cleanEmail, isActive: true },
        create: { id: user.id, email: cleanEmail, role: 'user', isActive: true },
        select: { id: true, email: true, role: true, isActive: true },
      }).catch(async () => {
        return prisma.user.findFirst({
          where: {
            OR: [
              { id: user.id },
              { email: { equals: cleanEmail, mode: 'insensitive' } },
            ],
          },
          select: { id: true, email: true, role: true, isActive: true },
        });
      });
    }

    if (dbUser) {
      primeUserCache(dbUser);
    }

    if (!fullStore && dbUser && dbUser.id !== user.id) {
      fullStore = await fetchFullStoreByOwner(user.id, cleanEmail, dbUser.id);
    }

    let store: { id: string; username: string; businessName: string } | null = fullStore
      ? { id: fullStore.id, username: fullStore.username, businessName: fullStore.businessName }
      : null;

    // Si el usuario no tiene tienda pero tiene pending_store en auth.users, auto-crearla de inmediato en 1 CTE SQL
    if (!store) {
      const metaRows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT
           (SELECT raw_user_meta_data FROM auth.users WHERE id = $1::uuid) AS "rawMeta",
           (SELECT "welcomeBonusPEN" FROM "saas_settings" WHERE "id" = 'default' LIMIT 1) AS "welcomeBonusPEN",
           (SELECT "id" FROM "plans" WHERE "planKey" = 'gratuito' LIMIT 1) AS "freePlanId"`,
        user.id
      ).catch(() => []);
      const pendingStore = metaRows?.[0]?.rawMeta?.pending_store;
      if (pendingStore && pendingStore.businessName) {
        try {
          const pUsername = String(pendingStore.username || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '') || `tienda-${Date.now().toString(36)}`;
          const pBusiness = String(pendingStore.businessName || 'Mi Tienda').trim();
          const pCategory = String(pendingStore.category || 'General').trim();
          const pWhatsapp = String(pendingStore.whatsapp || '').trim();
          const pPhone = String(pendingStore.phone || pWhatsapp).trim();
          const pCountry = String(pendingStore.country || 'Perú').trim();
          const bonusAmount = metaRows?.[0]?.welcomeBonusPEN != null ? Math.max(0, Number(metaRows[0].welcomeBonusPEN) || 0) : 15.00;
          const freePlanId = metaRows?.[0]?.freePlanId || 'plan_gratuito';

          const createdRows = await prisma.$queryRawUnsafe<Array<{ id: string; username: string; businessName: string }>>(
            `WITH cfg AS (
               SELECT set_config('app.allow_balance_update', 'true', true) AS ok
             ),
             s AS (
               INSERT INTO "stores" (
                 "id", "userId", "username", "businessName", "description", "category", "keywords",
                 "country", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
                 "email", "highlightMessage", "primaryColor", "balance", "updatedAt"
               )
               SELECT
                 $1, $1, $3, $4, $5, $6, $6,
                 $7, $8, true, $9, true,
                 $2, '¡Bienvenido a nuestra tienda online!', '#1e5144', $10::numeric(10,2), NOW()
               FROM cfg
               RETURNING "id", "username", "businessName"
             ),
             sub AS (
               INSERT INTO "subscriptions" ("id", "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
               SELECT 'sub_' || s.id, s.id, 'PLAN_GRATUITO'::"PlanName", 'mensual'::"BillingCycle", NULL, true, false, $11
               FROM s
               ON CONFLICT ("storeId") DO NOTHING
             ),
             tx AS (
               INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
               SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $10::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $12, 'Acreditación automática por registro de tienda en plataforma.'
               FROM s
               WHERE $10::numeric > 0
               ON CONFLICT ("id") DO NOTHING
             ),
             sched AS (
               INSERT INTO "day_schedules" ("storeId", "day", "mode")
               SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
               FROM s
               CROSS JOIN unnest($13::text[]) AS d(day)
               ON CONFLICT ("storeId", "day") DO NOTHING
             ),
             cat AS (
               INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
               SELECT $14, s.id, $6, 0
               FROM s
               WHERE $6 <> ''
               ON CONFLICT ("storeId", "name") DO NOTHING
             )
             SELECT * FROM s`,
            user.id,
            cleanEmail,
            pUsername,
            pBusiness,
            `Bienvenido a ${pBusiness}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
            pCategory,
            pCountry,
            pWhatsapp,
            pPhone,
            bonusAmount,
            freePlanId,
            new Date().toISOString(),
            ALL_DB_DAYS,
            `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          );
          store = createdRows?.[0] || null;
          if (store?.username) {
            fullStore = await fetchFullStoreBySlug(store.username);
          }
        } catch (e: any) {
          console.warn('Auto-creation of pending_store failed during login:', e?.message);
        }
      }
    }

    const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';
    const slug = store?.username || '';

    return res.json({
      success: true,
      user: dbUser || { id: user.id, email: user.email, role: 'user' },
      store,
      fullStore: fullStore || undefined,
      slug,
      isAdmin,
      noStore: !slug && !isAdmin,
      session: authData.session,
    });
  } catch (err: any) {
    console.error('Error in /api/auth/login:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al iniciar sesión' });
  }
});

// Auth API: Verificar usuario actual usando supabase.auth.getUser() y rol en DB
app.get('/api/auth/me', async (req, res) => {
  const user = (req as any)._authChecked
    ? (req as any).authUser
    : await extractVerifiedUser(req, res);
  if (!user) {
    return res.status(401).json({ authenticated: false, user: null });
  }

  const cleanEmail = (user.email || '').toLowerCase().trim();
  const includeStore = req.query.includeStore === '1';

  let [dbUser, fullStore, liteStore] = await Promise.all([
    prisma.user.findFirst({
      where: {
        OR: [
          { id: user.id },
          { email: { equals: cleanEmail, mode: 'insensitive' } },
        ],
      },
      select: { id: true, email: true, role: true, isActive: true },
    }),
    includeStore ? fetchFullStoreByOwner(user.id, cleanEmail) : Promise.resolve(null),
    includeStore
      ? Promise.resolve(null)
      : prisma.store.findFirst({
          where: {
            OR: [
              { userId: user.id },
              { email: { equals: cleanEmail, mode: 'insensitive' } },
            ],
          },
          select: { id: true, username: true, businessName: true },
        }),
  ]);

  if (!dbUser) {
    dbUser = await prisma.user.upsert({
      where: { id: user.id },
      update: { email: cleanEmail, isActive: true },
      create: { id: user.id, email: cleanEmail, role: 'user', isActive: true },
      select: { id: true, email: true, role: true, isActive: true },
    }).catch(async () => {
      return prisma.user.findFirst({
        where: {
          OR: [
            { id: user.id },
            { email: { equals: cleanEmail, mode: 'insensitive' } },
          ],
        },
        select: { id: true, email: true, role: true, isActive: true },
      });
    });
  }

  if (includeStore && !fullStore && dbUser && dbUser.id !== user.id) {
    fullStore = await fetchFullStoreByOwner(user.id, cleanEmail, dbUser.id);
  } else if (!includeStore && !liteStore && dbUser && dbUser.id !== user.id) {
    liteStore = await prisma.store.findFirst({
      where: { userId: dbUser.id },
      select: { id: true, username: true, businessName: true },
    });
  }

  if (dbUser) {
    primeUserCache(dbUser);
  }

  const store = fullStore
    ? { id: fullStore.id, username: fullStore.username, businessName: fullStore.businessName }
    : liteStore;

  const isAdmin = dbUser?.role === 'admin' || dbUser?.role === 'superadmin';

  return res.json({
    authenticated: true,
    user: dbUser || { id: user.id, email: user.email, role: 'user' },
    store,
    ...(includeStore && fullStore ? { fullStore } : {}),
    isAdmin,
  });
});

// Auth API: Cerrar sesión en el servidor y limpiar de inmediato todas las cookies de autenticación
app.post('/api/auth/logout', (req, res) => {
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

  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https') || process.env.NODE_ENV === 'production';
  const names = Object.keys(req.cookies || {}).filter(
    (n) => n.startsWith('sb-') || n.includes('auth-token') || n.includes('supabase')
  );
  for (const name of names) {
    res.clearCookie(name, { path: '/', httpOnly: false, secure: isHttps, sameSite: isHttps ? 'none' : 'lax' });
    res.clearCookie(name, { path: '/' });
  }

  return res.json({ success: true });
});

// Módulo Portal Admin SaaS, Novedades, Feedbacks y Auditoría/Mantenimiento (/api/admin/*, /api/saas/config, /api/news, /api/feedbacks)
app.use(
  createAdminSaasRouter({
    prisma,
    getVerifiedAuth,
    getVerifiedAdminUser,
    getCachedStoreSummary,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    invalidateUserCache,
    invalidateRubrosCache,
    cleanupChatbotStoreState: (storeId) => chatbotModule.cleanupStoreState(storeId),
    deleteFromStorage,
    getS3Client,
    localUploadsDir,
    privateUploadsDir,
    pendingPrivateUploadOwners,
  })
);

// Chatbot WhatsApp routers (las rutas /webhook* ya fueron montadas arriba con límite de 1mb)
app.use('/api/chatbot', chatbotModule.router);
app.use('/api/admin/chatbot', chatbotModule.adminRouter);
app.use(
  '/api/contacts',
  createCrmRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    publishStoreEvent,
  })
);
app.use(
  '/api/campaigns',
  createCampaignsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
  })
);

// Vite Middleware & SPA serving
async function startServer() {
  registerAllPlatformModules();
  try {
    validatePrivateMediaSecretConfig();
  } catch (err: any) {
    console.warn('[AI Studio] Private media secret validation warning:', err?.message || err);
  }
  void getCachedJwks().catch(() => {});
  void migrateLegacyPublicPrivateAssets(prisma)
    .then((r) => {
      if (r.migratedDbRecords > 0 || r.deletedLegacyObjects > 0) {
        console.log(
          `[PrivateMedia Migration] Migrados ${r.migratedDbRecords} registros privados y eliminados ${r.deletedLegacyObjects} objetos legados públicos.`
        );
      }
    })
    .catch(() => {});
  chatbotModule.startChatbotHealthMonitor();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: isHmrDisabled ? false : true,
        ws: isHmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    const hmrActive =
      !isHmrDisabled &&
      vite.config.server.hmr !== false &&
      vite.config.server.ws !== false;

    if (!hmrActive) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const safeCode = result.code.replace(
            /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/,
            '/* HMR disabled: WebSocket connection skipped */'
          );
          res.setHeader('Cache-Control', 'no-cache');
          res.type('application/javascript; charset=utf-8').send(safeCode);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    const NO_CACHE_FILES = new Set([
      'index.html',
      'sw.js',
      'registerSW.js',
      'manifest.webmanifest',
      'version.json',
    ]);
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (NO_CACHE_FILES.has(base) || /^workbox-.*\.js$/i.test(base)) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Lidini app and R2 storage API running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Error iniciando el servidor:', err);
  process.exit(1);
});
