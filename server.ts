import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { GoogleGenAI, Type } from '@google/genai';
import { createChatbotModule } from './server/chatbot/chatbotRouter';
import { createCrmRouter } from './server/crmRouter';
import { createCampaignsRouter } from './server/campaignsRouter';
import { publishStoreEvent } from './server/chatbot/chatbotRealtime';
import {
  MAX_AV_MEDIA_BYTES,
  MAX_PRIVATE_OBJECT_READ_BYTES,
  PrivateMediaMeta,
  SlidingWindowRateLimiter,
  StorageValidationError,
  decryptPrivatePayload,
  encryptPrivatePayload,
  isPublicStorageFolder,
  isValidPrivateMediaUrl,
  normalizeAllowedUploadFolder,
  parseHttpByteRange,
  redactStorageKeyForLog,
  validatePrivateMediaSecretConfig,
  validateUploadAsset,
} from './server/privateMediaCrypto';
import {
  deleteEvolutionInstance,
  getEvolutionConfig,
  listAllEvolutionGoInstances,
  normalizeEvolutionInstanceName,
} from './server/chatbot/evolutionClient';
import {
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
} from './server/maintenanceAudit';

const resolveOrderFieldSystemKey = (f: { name?: string; id?: string; systemKey?: string | null }): string | null => {
  if (f.systemKey && ['nombre', 'pago', 'entrega', 'direccion', 'aclaraciones'].includes(f.systemKey)) {
    return f.systemKey;
  }
  if (f.id === 'f1') return 'nombre';
  if (f.id === 'f2') return 'pago';
  if (f.id === 'f3') return 'entrega';
  if (f.id === 'f4') return 'direccion';
  if (f.id === 'f5') return 'aclaraciones';
  const norm = (f.name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (norm === 'nombre completo') return 'nombre';
  if (norm === 'forma de pago' || norm === 'metodo de pago') return 'pago';
  if (norm === 'metodo de entrega') return 'entrega';
  if (norm === 'direccion de envio') return 'direccion';
  if (norm === 'aclaraciones del pedido') return 'aclaraciones';
  return null;
};

const resolveOrderFieldOptions = (f: { name?: string; id?: string; systemKey?: string | null; options?: string[] }): string[] => {
  const isDelivery = resolveOrderFieldSystemKey(f) === 'entrega';
  if (isDelivery) {
    const first = String(f.options?.[0] || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (first.includes('envio') || first.includes('domicilio')) {
      return ['Envío a domicilio', 'Retiro en el comercio'];
    }
    return ['Retiro en el comercio', 'Envío a domicilio'];
  }
  return f.options || [];
};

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

// Chatbot WhatsApp (Evolution Go + IA) module
const chatbotModule = createChatbotModule({
  prisma,
  getVerifiedAuth,
  getVerifiedAdminUser,
  isStoreOwnerOrAdmin,
  fetchFullStoreBySlug,
  fetchFullStoreByOwner,
  uploadMediaBuffer: (buffer, originalName, mimeType) =>
    uploadToStorage(buffer, originalName, mimeType, 'chatbot-media'),
  deleteMediaUrl: (urlOrKey) => deleteFromStorage(urlOrKey),
  promoteMediaToReceipt: (urlOrKey, ownerUserId) =>
    promoteChatbotMediaToReceipt(urlOrKey, ownerUserId),
  cleanupExpiredMediaStorage: (cutoffDate) => cleanupExpiredChatbotStorage(cutoffDate),
});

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

// Cache corto en memoria para metadatos de tienda, planes, rubros, config SaaS y novedades globales
type CachedStoreSummary = {
  id: string;
  username: string;
  userId: string;
  isDisabled: boolean;
  disabledReason: string | null;
  expiresAt: number;
};
const STORE_LOOKUP_TTL_MS = 30_000;
const storeLookupCache = new Map<string, CachedStoreSummary>();

function primeStoreLookupCache(s: { id: string; username?: string | null; userId: string; isDisabled?: boolean | null; disabledReason?: string | null } | null | undefined, extraKey?: string) {
  if (!s?.id) return;
  const entry: CachedStoreSummary = {
    id: s.id,
    username: s.username || '',
    userId: s.userId,
    isDisabled: Boolean(s.isDisabled),
    disabledReason: s.disabledReason || null,
    expiresAt: Date.now() + STORE_LOOKUP_TTL_MS,
  };
  storeLookupCache.set(s.id.toLowerCase(), entry);
  if (s.username) storeLookupCache.set(s.username.toLowerCase(), entry);
  if (extraKey) storeLookupCache.set(extraKey.toLowerCase(), entry);
}

function invalidateStoreLookupCache(keyOrId?: string) {
  if (!keyOrId) {
    storeLookupCache.clear();
    return;
  }
  const low = keyOrId.toLowerCase().trim();
  const hit = storeLookupCache.get(low);
  storeLookupCache.delete(low);
  if (hit) {
    storeLookupCache.delete(hit.id.toLowerCase());
    if (hit.username) storeLookupCache.delete(hit.username.toLowerCase());
  }
}

async function getCachedStoreSummary(slugOrId: string): Promise<{ id: string; username: string; userId: string; isDisabled: boolean; disabledReason: string | null } | null> {
  const cleanSlug = (slugOrId || '').toLowerCase().trim();
  if (!cleanSlug) return null;
  const hit = storeLookupCache.get(cleanSlug);
  if (hit && hit.expiresAt > Date.now()) {
    return hit;
  }
  const store = await prisma.store.findFirst({
    where: {
      deletedAt: null,
      OR: [{ username: cleanSlug }, { id: cleanSlug }],
    },
    select: {
      id: true,
      username: true,
      userId: true,
      isDisabled: true,
      disabledReason: true,
    },
  });
  if (!store) return null;
  primeStoreLookupCache(store, cleanSlug);
  return {
    id: store.id,
    username: store.username,
    userId: store.userId,
    isDisabled: Boolean(store.isDisabled),
    disabledReason: store.disabledReason || null,
  };
}

let plansCache: { data: any[]; expiresAt: number } | null = null;
let saasConfigCache: { data: any; expiresAt: number } | null = null;
let rubrosCache: { data: any[]; expiresAt: number } | null = null;
let newsGlobalCache: { data: any[]; expiresAt: number } | null = null;
const PUBLIC_CACHE_TTL_MS = 20_000;
const NEWS_GLOBAL_CACHE_TTL_MS = 15_000;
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

// Strict public vs private storage separation:
// ONLY 'products' and 'design' (logo/banners) are public storefront assets.
// ONLY 'receipts' and 'chatbot-media' are allowed as private encrypted assets served via /api/media/private.

const localUploadsDir = path.resolve('public/uploads');
const privateUploadsDir = path.resolve('private_uploads');
const localPublicProductsDir = path.join(localUploadsDir, 'products');
const localPublicDesignDir = path.join(localUploadsDir, 'design');
fs.mkdirSync(localPublicProductsDir, { recursive: true });
fs.mkdirSync(localPublicDesignDir, { recursive: true });
fs.mkdirSync(privateUploadsDir, { recursive: true });

app.use('/uploads/products', express.static(localPublicProductsDir));
app.use('/uploads/design', express.static(localPublicDesignDir));
app.use('/uploads', (_req, res) => {
  return res.status(403).json({ success: false, error: 'Acceso denegado' });
});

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

// Per-IP and per-user rate limiters for /api/media/private decryption & streaming
const privateMediaIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 180,
});
const privateMediaUserRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 120,
});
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

// In-memory ownership tracker for freshly uploaded private files before DB transaction linkage (30 min TTL)
const pendingPrivateUploadOwners = new Map<string, { userId: string; expiresAt: number }>();
function trackPendingPrivateUploadOwner(key: string, userId?: string | null): void {
  if (!key || !userId) return;
  const now = Date.now();
  if (pendingPrivateUploadOwners.size > 1000) {
    for (const [k, v] of pendingPrivateUploadOwners.entries()) {
      if (v.expiresAt <= now) pendingPrivateUploadOwners.delete(k);
    }
  }
  pendingPrivateUploadOwners.set(key, { userId, expiresAt: now + 30 * 60 * 1000 });
}

// Cloudflare R2 Dynamic Configuration
function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini';
  const privateBucketName = process.env.R2_PRIVATE_BUCKET_NAME || process.env.CLOUDFLARE_R2_PRIVATE_BUCKET || '';
  const publicUrl = (process.env.R2_PUBLIC_URL || process.env.CLOUDFLARE_R2_PUBLIC_URL || '').replace(/\/+$/, '');

  const isConfigured = Boolean(accountId && accessKeyId && secretAccessKey);
  return { accountId, accessKeyId, secretAccessKey, bucketName, privateBucketName, publicUrl, isConfigured };
}

let cachedS3Client: S3Client | null = null;
function getS3Client(): { s3: S3Client | null; config: ReturnType<typeof getR2Config> } {
  const config = getR2Config();
  if (!config.isConfigured) {
    return { s3: null, config };
  }
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    console.log(`[Cloudflare R2] S3Client inicializado para bucket "${config.bucketName}".`);
  }
  return { s3: cachedS3Client, config };
}

function normalizeStorageKey(rawKey: string | null | undefined): string | null {
  return normalizeMaintenanceStorageKey(rawKey);
}

function isPrivateStorageKey(key: string): boolean {
  const clean = key.replace(/^\/+/, '');
  return !clean.startsWith('products/') && !clean.startsWith('design/');
}

function buildPrivateMediaUrl(key: string): string {
  return `/api/media/private?key=${encodeURIComponent(key)}`;
}

function inferMimeFromExtension(filePathOrKey: string): string {
  const ext = path.extname(filePathOrKey).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

/**
 * Extracts storage key from an owned R2 / local / private media URL or key string.
 * External third-party URLs return null so they are never treated as R2 objects.
 */
function extractStorageKey(urlOrKey: string): string | null {
  const { config } = getS3Client();
  return extractOwnedStorageKey(urlOrKey, config);
}

async function readStreamToBuffer(body: any, maxBytes = MAX_PRIVATE_OBJECT_READ_BYTES): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) {
    if (body.length > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    return body;
  }
  if (typeof body.transformToByteArray === 'function') {
    const arr = await body.transformToByteArray();
    if (arr.byteLength > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readPrivateObjectFromStorage(key: string): Promise<{ raw: Buffer; s3ContentType?: string } | null> {
  const { s3, config } = getS3Client();
  if (s3) {
    const candidateBuckets = Array.from(
      new Set([config.privateBucketName, config.bucketName].filter(Boolean))
    );
    for (const bucket of candidateBuckets) {
      try {
        const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (typeof res.ContentLength === 'number' && res.ContentLength > MAX_PRIVATE_OBJECT_READ_BYTES) {
          throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
        }
        if (res.Body) {
          const raw = await readStreamToBuffer(res.Body, MAX_PRIVATE_OBJECT_READ_BYTES);
          return { raw, s3ContentType: res.ContentType };
        }
      } catch (err) {
        if (err instanceof StorageValidationError) throw err;
        // try next bucket / local fallback
      }
    }
  }

  for (const baseDir of [privateUploadsDir, localUploadsDir]) {
    const fullPath = path.resolve(baseDir, key);
    if (!fullPath.startsWith(baseDir + path.sep)) continue;
    try {
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        if (stat.size > MAX_PRIVATE_OBJECT_READ_BYTES) {
          throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
        }
        return { raw: fs.readFileSync(fullPath) };
      }
    } catch (err) {
      if (err instanceof StorageValidationError) throw err;
      // ignore read failure
    }
  }

  return null;
}

/**
 * Deletes an object from Cloudflare R2 or local fallback storage
 */
async function deleteFromStorage(urlOrKey: string): Promise<boolean> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return false;

  pendingPrivateUploadOwners.delete(key);
  let deleted = false;
  const { s3, config } = getS3Client();

  // 1. Delete from Cloudflare R2 if configured (check both private & public buckets)
  if (s3) {
    const candidateBuckets = Array.from(
      new Set([config.privateBucketName, config.bucketName].filter(Boolean))
    );
    for (const bucket of candidateBuckets) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: key,
          })
        );
        deleted = true;
      } catch (err) {
        console.warn(`[Cloudflare R2] No se pudo eliminar ${redactStorageKeyForLog(key)}:`, (err as any)?.message || err);
      }
    }
    if (deleted) {
      console.log(`[Cloudflare R2] Objeto eliminado: ${redactStorageKeyForLog(key)}`);
    }
  }

  // 2. Also check and remove from private & local fallback directories if present
  for (const baseDir of [privateUploadsDir, localUploadsDir]) {
    try {
      const localPath = path.resolve(baseDir, key);
      if (localPath.startsWith(baseDir + path.sep) && fs.existsSync(localPath)) {
        fs.unlinkSync(localPath);
        console.log(`[LocalStorage] Eliminado archivo local: ${redactStorageKeyForLog(key)}`);
        deleted = true;
      }
    } catch (err) {
      console.warn(`[LocalStorage] No se pudo eliminar archivo local ${redactStorageKeyForLog(key)}:`, (err as any)?.message || err);
    }
  }

  return deleted;
}

/**
 * Safely deletes owned R2/local URLs only if no remaining record in PostgreSQL still references them.
 */
async function deleteUnreferencedMediaUrls(candidateUrls: Array<string | null | undefined>): Promise<number> {
  const uniqueUrls = Array.from(
    new Set(
      candidateUrls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => Boolean(u) && Boolean(extractStorageKey(u)))
    )
  );
  if (uniqueUrls.length === 0) return 0;

  let urlsToDelete = uniqueUrls;
  if (process.env.DATABASE_URL) {
    try {
      const [refStores, refProducts, refTxs, refChatPay, refChatMsgs, refPayConfigs] = await Promise.all([
        prisma.store.findMany({
          where: {
            OR: [
              { logoUrl: { in: uniqueUrls } },
              { bannerUrl: { in: uniqueUrls } },
              { mobileBannerUrl: { in: uniqueUrls } },
            ],
          },
          select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
        }),
        prisma.product.findMany({
          where: { images: { hasSome: uniqueUrls } },
          select: { images: true },
        }),
        prisma.balanceTransaction.findMany({
          where: { receiptUrl: { in: uniqueUrls } },
          select: { receiptUrl: true },
        }),
        prisma.chatbotPaymentRequest.findMany({
          where: { receiptUrl: { in: uniqueUrls } },
          select: { receiptUrl: true },
        }),
        prisma.chatbotMessage.findMany({
          where: { mediaUrl: { in: uniqueUrls } },
          select: { mediaUrl: true },
        }),
        prisma.storePaymentConfig.findMany({
          where: { qrImages: { hasSome: uniqueUrls } },
          select: { qrImages: true },
        }),
      ]);

      const stillReferenced = new Set<string>();
      for (const s of refStores) {
        if (s.logoUrl) stillReferenced.add(s.logoUrl.trim());
        if (s.bannerUrl) stillReferenced.add(s.bannerUrl.trim());
        if (s.mobileBannerUrl) stillReferenced.add(s.mobileBannerUrl.trim());
      }
      for (const p of refProducts) {
        for (const img of p.images || []) {
          if (img) stillReferenced.add(img.trim());
        }
      }
      for (const t of refTxs) if (t.receiptUrl) stillReferenced.add(t.receiptUrl.trim());
      for (const pr of refChatPay) if (pr.receiptUrl) stillReferenced.add(pr.receiptUrl.trim());
      for (const cm of refChatMsgs) if (cm.mediaUrl) stillReferenced.add(cm.mediaUrl.trim());
      for (const pc of refPayConfigs) {
        for (const qr of pc.qrImages || []) {
          if (qr) stillReferenced.add(qr.trim());
        }
      }

      urlsToDelete = uniqueUrls.filter((u) => !stillReferenced.has(u));
    } catch {
      // Do not delete if DB reference check failed
      return 0;
    }
  }

  if (urlsToDelete.length === 0) return 0;
  let deletedCount = 0;
  const results = await Promise.allSettled(urlsToDelete.map((u) => deleteFromStorage(u)));
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) deletedCount += 1;
  }
  return deletedCount;
}

/**
 * Promotes/copies an encrypted chatbot media file into `private/receipts/` so payment/recharge
 * receipts are preserved permanently when 7-day chatbot media cleanup runs.
 */
async function promoteChatbotMediaToReceipt(
  urlOrKey: string,
  ownerUserId?: string | null
): Promise<string | null> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return null;
  if (key.startsWith('private/receipts/')) {
    return buildPrivateMediaUrl(key);
  }

  const stored = await readPrivateObjectFromStorage(key);
  if (!stored || stored.raw.length === 0) return null;

  const { meta, data } = decryptPrivatePayload(stored.raw);
  const mimeType =
    meta.mimeType ||
    (stored.s3ContentType && stored.s3ContentType !== 'application/octet-stream'
      ? stored.s3ContentType
      : inferMimeFromExtension(key));
  const origName = meta.fileName || path.basename(key) || 'comprobante.jpg';

  const uploaded = await uploadToStorage(data, origName, mimeType, 'receipts', undefined, {
    ownerUserId: ownerUserId || meta.ownerUserId || null,
  });
  return uploaded.url;
}

/**
 * Sweeps expired chatbot media files (older than cutoffDate and no longer referenced in DB) from R2 and local fallback storage.
 * Any expired chatbot media still linked to balance_transactions or chatbot_payment_requests is promoted to private/receipts/ first.
 */
async function cleanupExpiredChatbotStorage(cutoffDate: Date): Promise<number> {
  const cutoffMs = cutoffDate.getTime();
  if (!Number.isFinite(cutoffMs)) return 0;

  const activeMediaKeys = new Set<string>();
  if (process.env.DATABASE_URL && typeof (prisma.chatbotMessage as any)?.findMany === 'function') {
    try {
      const [msgRows, txRows, payReqRows] = await Promise.all([
        prisma.chatbotMessage.findMany({
          where: { mediaUrl: { not: null } },
          select: { mediaUrl: true },
        }),
        typeof (prisma.balanceTransaction as any)?.findMany === 'function'
          ? prisma.balanceTransaction.findMany({
              where: { receiptUrl: { not: null } },
              select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
            })
          : Promise.resolve([]),
        typeof (prisma.chatbotPaymentRequest as any)?.findMany === 'function'
          ? prisma.chatbotPaymentRequest.findMany({
              where: { receiptUrl: { not: null } },
              select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
            })
          : Promise.resolve([]),
      ]);

      for (const row of msgRows) {
        if (typeof row.mediaUrl === 'string') {
          const key = extractStorageKey(row.mediaUrl);
          if (key) activeMediaKeys.add(key);
        }
      }

      // If any receipt still points into chatbot-media storage, promote to private/receipts/ before sweeping
      for (const tx of txRows as Array<{ id: string; receiptUrl: string | null; store?: { userId?: string | null } }>) {
        if (!tx.receiptUrl) continue;
        const k = extractStorageKey(tx.receiptUrl);
        if (!k) continue;
        if (k.startsWith('private/chatbot-media/') || k.startsWith('chatbot-media/')) {
          let promotedUrl: string | null = null;
          try {
            promotedUrl = await promoteChatbotMediaToReceipt(tx.receiptUrl, tx.store?.userId || null);
            if (promotedUrl) {
              await prisma.balanceTransaction.update({
                where: { id: tx.id },
                data: { receiptUrl: promotedUrl },
              });
            }
          } catch {
            promotedUrl = null;
          }
          if (!promotedUrl) {
            activeMediaKeys.add(k);
          }
        } else {
          activeMediaKeys.add(k);
        }
      }

      for (const pr of payReqRows as Array<{ id: string; receiptUrl: string | null; store?: { userId?: string | null } }>) {
        if (!pr.receiptUrl) continue;
        const k = extractStorageKey(pr.receiptUrl);
        if (!k) continue;
        if (k.startsWith('private/chatbot-media/') || k.startsWith('chatbot-media/')) {
          let promotedUrl: string | null = null;
          try {
            promotedUrl = await promoteChatbotMediaToReceipt(pr.receiptUrl, pr.store?.userId || null);
            if (promotedUrl) {
              await prisma.chatbotPaymentRequest.update({
                where: { id: pr.id },
                data: { receiptUrl: promotedUrl },
              });
            }
          } catch {
            promotedUrl = null;
          }
          if (!promotedUrl) {
            activeMediaKeys.add(k);
          }
        } else {
          activeMediaKeys.add(k);
        }
      }
    } catch (err) {
      console.warn(
        '[Chatbot Retention] No se pudieron verificar referencias de media en BD:',
        (err as any)?.message || err
      );
      return 0;
    }
  }

  let deletedCount = 0;
  const { s3, config } = getS3Client();

  if (s3) {
    const candidateBuckets = Array.from(
      new Set([config.privateBucketName, config.bucketName].filter(Boolean))
    );
    const prefixes = ['private/chatbot-media/', 'chatbot-media/'];

    for (const bucket of candidateBuckets) {
      for (const prefix of prefixes) {
        try {
          let continuationToken: string | undefined;
          const expiredKeys: string[] = [];

          do {
            const listRes = await s3.send(
              new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: prefix,
                ContinuationToken: continuationToken,
              })
            );

            for (const obj of listRes.Contents || []) {
              if (!obj.Key || !obj.LastModified) continue;
              if (obj.LastModified.getTime() < cutoffMs && !activeMediaKeys.has(obj.Key)) {
                expiredKeys.push(obj.Key);
              }
            }

            continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
          } while (continuationToken);

          for (let i = 0; i < expiredKeys.length; i += 1000) {
            const batch = expiredKeys.slice(i, i + 1000);
            const delRes = await s3.send(
              new DeleteObjectsCommand({
                Bucket: bucket,
                Delete: {
                  Objects: batch.map((Key) => ({ Key })),
                  Quiet: true,
                },
              })
            );
            const failedCount = delRes.Errors?.length || 0;
            deletedCount += batch.length - failedCount;
          }
        } catch (err) {
          console.warn(
            `[Chatbot Retention] Error limpiando objetos expirados (${bucket}/${prefix}):`,
            (err as any)?.message || err
          );
        }
      }
    }
  }

  const localScanTargets: Array<{ baseDir: string; subDir: string }> = [
    { baseDir: privateUploadsDir, subDir: path.join(privateUploadsDir, 'private', 'chatbot-media') },
    { baseDir: privateUploadsDir, subDir: path.join(privateUploadsDir, 'chatbot-media') },
    { baseDir: localUploadsDir, subDir: path.join(localUploadsDir, 'chatbot-media') },
  ];

  for (const { baseDir, subDir } of localScanTargets) {
    try {
      if (!fs.existsSync(subDir)) continue;
      const walkAndDelete = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walkAndDelete(fullPath);
            try {
              if (fs.readdirSync(fullPath).length === 0) {
                fs.rmdirSync(fullPath);
              }
            } catch {
              // ignore non-empty or race
            }
          } else if (entry.isFile()) {
            try {
              const stat = fs.statSync(fullPath);
              const relKey = path.relative(baseDir, fullPath).split(path.sep).join('/');
              if (stat.mtime.getTime() < cutoffMs && !activeMediaKeys.has(relKey)) {
                fs.unlinkSync(fullPath);
                deletedCount += 1;
              }
            } catch {
              // ignore single file errors
            }
          }
        }
      };
      walkAndDelete(subDir);
    } catch (err) {
      console.warn('[Chatbot Retention] Error limpiando media local expirada:', (err as any)?.message || err);
    }
  }

  return deletedCount;
}

/**
 * Uploads a file buffer to Cloudflare R2 or local fallback.
 * Validates folder allowlist, buffer magic bytes, MIME consistency, and per-folder size limits.
 * Generates non-predictable crypto.randomUUID() keys with forced extension derived from detected binary type.
 */
async function uploadToStorage(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  folder: string,
  oldUrl?: string,
  options?: { ownerUserId?: string | null }
): Promise<{ success: boolean; url: string; key: string; storage: string }> {
  const validated = validateUploadAsset(buffer, folder, mimeType, originalName);
  const fileName = `${crypto.randomUUID()}${validated.ext}`;
  const key = validated.isPublic
    ? `${validated.folder}/${fileName}`
    : `private/${validated.folder}/${fileName}`;

  const { s3, config } = getS3Client();

  if (validated.isPublic) {
    if (s3) {
      await s3.send(
        new PutObjectCommand({
          Bucket: config.bucketName,
          Key: key,
          Body: buffer,
          ContentType: validated.mimeType,
        })
      );

      if (oldUrl) {
        void deleteUnreferencedMediaUrls([oldUrl]).catch(() => {});
      }

      const publicUrl = config.publicUrl
        ? `${config.publicUrl}/${key}`
        : `https://${config.bucketName}.${config.accountId}.r2.cloudflarestorage.com/${key}`;

      console.log(`[Cloudflare R2] Subido público: ${key}`);
      return { success: true, url: publicUrl, key, storage: 'cloudflare-r2' };
    }

    const localTarget = path.join(localUploadsDir, key);
    fs.mkdirSync(path.dirname(localTarget), { recursive: true });
    fs.writeFileSync(localTarget, buffer);

    if (oldUrl) {
      void deleteUnreferencedMediaUrls([oldUrl]).catch(() => {});
    }

    const localUrl = `/uploads/${key}`;
    console.log(`[LocalStorage] Guardado público local: ${key}`);
    return { success: true, url: localUrl, key, storage: 'local-fallback' };
  }

  // PRIVATE ASSET: Encrypt payload with AES-256-GCM (HKDF + key version LDNP2) before storing in R2 or private_uploads
  const encryptedBody = encryptPrivatePayload(buffer, {
    mimeType: validated.mimeType,
    ownerUserId: options?.ownerUserId || undefined,
    fileName: originalName,
  });

  if (s3) {
    const targetBucket = config.privateBucketName || config.bucketName;
    await s3.send(
      new PutObjectCommand({
        Bucket: targetBucket,
        Key: key,
        Body: encryptedBody,
        ContentType: 'application/octet-stream',
        ContentDisposition: 'attachment',
      })
    );

    if (oldUrl) {
      void deleteUnreferencedMediaUrls([oldUrl]).catch(() => {});
    }
    trackPendingPrivateUploadOwner(key, options?.ownerUserId);

    const privateUrl = buildPrivateMediaUrl(key);
    console.log(`[Cloudflare R2 Private] Subido cifrado: ${redactStorageKeyForLog(key)}`);
    return { success: true, url: privateUrl, key, storage: 'cloudflare-r2-private' };
  }

  const privateTarget = path.join(privateUploadsDir, key);
  fs.mkdirSync(path.dirname(privateTarget), { recursive: true });
  fs.writeFileSync(privateTarget, encryptedBody);

  if (oldUrl) {
    void deleteUnreferencedMediaUrls([oldUrl]).catch(() => {});
  }
  trackPendingPrivateUploadOwner(key, options?.ownerUserId);

  const privateUrl = buildPrivateMediaUrl(key);
  console.log(`[LocalStorage Private] Guardado cifrado local: ${redactStorageKeyForLog(key)}`);
  return { success: true, url: privateUrl, key, storage: 'local-private' };
}

/**
 * Migrates any legacy unencrypted private URLs (chatbot_messages.mediaUrl, balance_transactions.receiptUrl,
 * chatbot_payment_requests.receiptUrl) from public R2 /uploads to encrypted private storage, and removes
 * lingering unreferenced objects under legacy public 'receipts/' and 'chatbot-media/' prefixes.
 */
async function migrateLegacyPublicPrivateAssets(): Promise<{
  migratedDbRecords: number;
  deletedLegacyObjects: number;
}> {
  if (!process.env.DATABASE_URL) {
    return { migratedDbRecords: 0, deletedLegacyObjects: 0 };
  }

  let migratedDbRecords = 0;
  let deletedLegacyObjects = 0;
  const { s3, config } = getS3Client();

  const isLegacyUrl = (u: string | null | undefined): u is string => {
    if (!u || typeof u !== 'string') return false;
    const clean = u.trim();
    if (!clean) return false;
    if (clean.startsWith('/api/media/private') || clean.startsWith('data:') || clean.startsWith('blob:')) {
      return false;
    }
    return true;
  };

  const fetchLegacyBytes = async (
    url: string,
    oldKey: string | null
  ): Promise<{ buffer: Buffer; mimeType: string } | null> => {
    if (oldKey) {
      const fromStorage = await readPrivateObjectFromStorage(oldKey);
      if (fromStorage && fromStorage.raw.length > 0) {
        const mime =
          fromStorage.s3ContentType && fromStorage.s3ContentType !== 'application/octet-stream'
            ? fromStorage.s3ContentType
            : inferMimeFromExtension(oldKey);
        return { buffer: fromStorage.raw, mimeType: mime };
      }
    }

    const isOurR2 =
      (config.publicUrl && url.startsWith(config.publicUrl)) ||
      url.includes('.r2.dev/') ||
      url.includes('.r2.cloudflarestorage.com/');
    if (isOurR2) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (resp.ok) {
          const arr = await resp.arrayBuffer();
          const buf = Buffer.from(arr);
          if (buf.length > 0) {
            const ct = resp.headers.get('content-type')?.split(';')[0].trim() || inferMimeFromExtension(url);
            return { buffer: buf, mimeType: ct };
          }
        }
      } catch {
        // ignore unreachable legacy URL
      }
    }
    return null;
  };

  try {
    const [chatMsgs, txs, payReqs] = await Promise.all([
      prisma.chatbotMessage.findMany({
        where: { mediaUrl: { not: null } },
        select: {
          id: true,
          mediaUrl: true,
          mediaMimeType: true,
          mediaFileName: true,
          conversation: { select: { store: { select: { userId: true } } } },
        },
      }),
      prisma.balanceTransaction.findMany({
        where: { receiptUrl: { not: null } },
        select: {
          id: true,
          receiptUrl: true,
          receiptName: true,
          store: { select: { userId: true } },
        },
      }),
      prisma.chatbotPaymentRequest.findMany({
        where: { receiptUrl: { not: null } },
        select: {
          id: true,
          receiptUrl: true,
          store: { select: { userId: true } },
        },
      }),
    ]);

    const urlCache = new Map<string, { newUrl: string; oldKey: string | null }>();

    for (const msg of chatMsgs) {
      if (!isLegacyUrl(msg.mediaUrl)) continue;
      const oldUrl = msg.mediaUrl.trim();
      const oldKey = extractStorageKey(oldUrl);
      let migrated = urlCache.get(oldUrl);

      if (!migrated) {
        try {
          const loaded = await fetchLegacyBytes(oldUrl, oldKey);
          if (!loaded) continue;
          const mime = msg.mediaMimeType || loaded.mimeType;
          const origName = msg.mediaFileName || 'media';
          const up = await uploadToStorage(loaded.buffer, origName, mime, 'chatbot-media', undefined, {
            ownerUserId: msg.conversation?.store?.userId || null,
          });
          migrated = { newUrl: up.url, oldKey };
          urlCache.set(oldUrl, migrated);
        } catch {
          continue;
        }
      }

      await prisma.chatbotMessage.update({
        where: { id: msg.id },
        data: { mediaUrl: migrated.newUrl },
      });
      migratedDbRecords += 1;
    }

    for (const tx of txs) {
      if (!isLegacyUrl(tx.receiptUrl)) continue;
      const oldUrl = tx.receiptUrl.trim();
      const oldKey = extractStorageKey(oldUrl);
      let migrated = urlCache.get(oldUrl);

      if (!migrated) {
        try {
          const loaded = await fetchLegacyBytes(oldUrl, oldKey);
          if (!loaded) continue;
          const origName = tx.receiptName || 'receipt';
          const up = await uploadToStorage(loaded.buffer, origName, loaded.mimeType, 'receipts', undefined, {
            ownerUserId: tx.store?.userId || null,
          });
          migrated = { newUrl: up.url, oldKey };
          urlCache.set(oldUrl, migrated);
        } catch {
          continue;
        }
      }

      await prisma.balanceTransaction.update({
        where: { id: tx.id },
        data: { receiptUrl: migrated.newUrl },
      });
      migratedDbRecords += 1;
    }

    for (const pr of payReqs) {
      if (!isLegacyUrl(pr.receiptUrl)) continue;
      const oldUrl = pr.receiptUrl.trim();
      const oldKey = extractStorageKey(oldUrl);
      let migrated = urlCache.get(oldUrl);

      if (!migrated) {
        try {
          const loaded = await fetchLegacyBytes(oldUrl, oldKey);
          if (!loaded) continue;
          const up = await uploadToStorage(loaded.buffer, 'receipt', loaded.mimeType, 'receipts', undefined, {
            ownerUserId: pr.store?.userId || null,
          });
          migrated = { newUrl: up.url, oldKey };
          urlCache.set(oldUrl, migrated);
        } catch {
          continue;
        }
      }

      await prisma.chatbotPaymentRequest.update({
        where: { id: pr.id },
        data: { receiptUrl: migrated.newUrl },
      });
      migratedDbRecords += 1;
    }

    // Delete old unencrypted objects that were migrated
    for (const { oldKey } of urlCache.values()) {
      if (oldKey && isPrivateStorageKey(oldKey) && !oldKey.startsWith('private/')) {
        const ok = await deleteFromStorage(oldKey);
        if (ok) deletedLegacyObjects += 1;
      }
    }

    // Collect any still-unmigrated keys to avoid deleting something that failed download
    const [remainingChat, remainingTx, remainingPay] = await Promise.all([
      prisma.chatbotMessage.findMany({ where: { mediaUrl: { not: null } }, select: { mediaUrl: true } }),
      prisma.balanceTransaction.findMany({ where: { receiptUrl: { not: null } }, select: { receiptUrl: true } }),
      prisma.chatbotPaymentRequest.findMany({ where: { receiptUrl: { not: null } }, select: { receiptUrl: true } }),
    ]);
    const stillReferencedKeys = new Set<string>();
    for (const r of [...remainingChat, ...remainingTx, ...remainingPay]) {
      const u = (r as any).mediaUrl || (r as any).receiptUrl;
      if (typeof u === 'string') {
        const k = extractStorageKey(u);
        if (k) stillReferencedKeys.add(k);
      }
    }

    // Sweep any unreferenced unencrypted objects lingering under public R2 'receipts/' or 'chatbot-media/'
    if (s3) {
      for (const prefix of ['receipts/', 'chatbot-media/']) {
        try {
          let continuationToken: string | undefined;
          const orphanKeys: string[] = [];
          do {
            const listRes = await s3.send(
              new ListObjectsV2Command({
                Bucket: config.bucketName,
                Prefix: prefix,
                ContinuationToken: continuationToken,
              })
            );
            for (const obj of listRes.Contents || []) {
              if (obj.Key && !stillReferencedKeys.has(obj.Key)) {
                orphanKeys.push(obj.Key);
              }
            }
            continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
          } while (continuationToken);

          for (let i = 0; i < orphanKeys.length; i += 1000) {
            const batch = orphanKeys.slice(i, i + 1000);
            await s3.send(
              new DeleteObjectsCommand({
                Bucket: config.bucketName,
                Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
              })
            );
            deletedLegacyObjects += batch.length;
          }
        } catch (err) {
          console.warn(`[PrivateMedia Migration] Error barriendo prefijo legado ${prefix}:`, (err as any)?.message || err);
        }
      }
    }

    for (const legacyDirName of ['receipts', 'chatbot-media']) {
      const legacyDir = path.join(localUploadsDir, legacyDirName);
      if (fs.existsSync(legacyDir)) {
        const walk = (dir: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              walk(fullPath);
            } else if (entry.isFile()) {
              const relKey = path.relative(localUploadsDir, fullPath).split(path.sep).join('/');
              if (!stillReferencedKeys.has(relKey)) {
                fs.unlinkSync(fullPath);
                deletedLegacyObjects += 1;
              }
            }
          }
        };
        walk(legacyDir);
      }
    }
  } catch (err) {
    console.warn('[PrivateMedia Migration] Error migrando archivos privados:', (err as any)?.message || err);
  }

  return { migratedDbRecords, deletedLegacyObjects };
}

// Multer memory storage (capped to MAX_AV_MEDIA_BYTES = 16 MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AV_MEDIA_BYTES },
});

function handleSingleUploadMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'El archivo supera el límite máximo permitido de 16 MB.',
        });
      }
      return res.status(400).json({
        success: false,
        error: err?.message || 'Error procesando archivo adjunto',
      });
    }
    next();
  });
}

const SELF_PAUSE_REASON = 'Tienda pausada temporalmente';

function isStoreAdminSuspended(
  store: { isDisabled?: boolean | null; disabledReason?: string | null } | null | undefined
): boolean {
  if (!store?.isDisabled) return false;
  const reason = String(store.disabledReason || '').trim().toLowerCase();
  return reason !== SELF_PAUSE_REASON.toLowerCase();
}

async function isAssetOwnedByOtherUser(userId: string, urlOrKey: string): Promise<boolean> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return false;
  const pending = pendingPrivateUploadOwners.get(key);
  if (pending && pending.expiresAt > Date.now() && pending.userId !== userId) {
    return true;
  }
  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const rows = await prisma.$queryRawUnsafe<Array<{ found: number }>>(
    `SELECT 1 AS found FROM stores s
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND (s."logoUrl" LIKE $2 OR s."bannerUrl" LIKE $2 OR s."mobileBannerUrl" LIKE $2)
     UNION ALL
     SELECT 1 AS found FROM products p
     JOIN stores s ON s.id = p."storeId"
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND EXISTS (SELECT 1 FROM unnest(p.images) img WHERE img LIKE $2)
     UNION ALL
     SELECT 1 AS found FROM balance_transactions bt
     JOIN stores s ON s.id = bt."storeId"
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND (bt."receiptUrl" LIKE $2 OR bt."receiptUrl" LIKE $3)
     UNION ALL
     SELECT 1 AS found FROM chatbot_payment_requests cpr
     JOIN stores s ON s.id = cpr."storeId"
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND (cpr."receiptUrl" LIKE $2 OR cpr."receiptUrl" LIKE $3)
     UNION ALL
     SELECT 1 AS found FROM chatbot_messages cm
     JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
     JOIN stores s ON s.id = cc."storeId"
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND (cm."mediaUrl" LIKE $2 OR cm."mediaUrl" LIKE $3)
     UNION ALL
     SELECT 1 AS found FROM store_payment_configs spc
     JOIN stores s ON s.id = spc."storeId"
     WHERE (s."userId" IS DISTINCT FROM $1)
       AND EXISTS (SELECT 1 FROM unnest(spc."qrImages") qi WHERE qi LIKE $2)
     LIMIT 1`,
    userId,
    pattern,
    encodedPattern
  ).catch(() => []);
  return Boolean(rows && rows.length > 0);
}

async function canUserAccessPrivateMedia(
  auth: { isAdmin?: boolean; user?: { id?: string } | null; dbUser?: { id?: string } | null },
  key: string,
  meta: PrivateMediaMeta
): Promise<boolean> {
  if (auth.isAdmin) return true;
  const uid1 = auth.user?.id || '';
  const uid2 = auth.dbUser?.id || uid1;
  if (!uid1 && !uid2) return false;

  if (meta.ownerUserId && (meta.ownerUserId === uid1 || meta.ownerUserId === uid2)) {
    return true;
  }

  const pending = pendingPrivateUploadOwners.get(key);
  if (pending && pending.expiresAt > Date.now() && (pending.userId === uid1 || pending.userId === uid2)) {
    return true;
  }

  if (!process.env.DATABASE_URL) return false;

  const pattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;
  const rows = await prisma.$queryRawUnsafe<Array<{ found: number }>>(
    `SELECT 1 AS found FROM chatbot_messages cm
     JOIN chatbot_conversations cc ON cc.id = cm."conversationId"
     JOIN stores s ON s.id = cc."storeId"
     WHERE (s."userId" = $1 OR s."userId" = $2)
       AND (cm."mediaUrl" LIKE $3 OR cm."mediaUrl" LIKE $4)
     UNION ALL
     SELECT 1 AS found FROM balance_transactions bt
     JOIN stores s ON s.id = bt."storeId"
     WHERE (s."userId" = $1 OR s."userId" = $2)
       AND (bt."receiptUrl" LIKE $3 OR bt."receiptUrl" LIKE $4)
     UNION ALL
     SELECT 1 AS found FROM chatbot_payment_requests cpr
     JOIN stores s ON s.id = cpr."storeId"
     WHERE (s."userId" = $1 OR s."userId" = $2)
       AND (cpr."receiptUrl" LIKE $3 OR cpr."receiptUrl" LIKE $4)
     LIMIT 1`,
    uid1,
    uid2,
    pattern,
    encodedPattern
  ).catch(() => []);

  return Boolean(rows && rows.length > 0);
}

// API Routes
app.post('/api/r2/upload', handleSingleUploadMiddleware, async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const file = req.file;
    const rawFolder = req.body?.folder;
    const folder = normalizeAllowedUploadFolder(rawFolder ?? 'products');
    const oldUrl = req.body.oldUrl || req.body.previousUrl || '';

    if (oldUrl && !auth.isAdmin && await isAssetOwnedByOtherUser(auth.user.id, oldUrl)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado sobre el archivo anterior' });
    }

    if (!file && !req.body.base64) {
      return res.status(400).json({ success: false, error: 'No se envió archivo para subir' });
    }

    let buffer: Buffer;
    let mimeType = file?.mimetype || '';
    let originalName = file?.originalname || '';

    if (file) {
      buffer = file.buffer;
    } else {
      const base64Data = String(req.body.base64 || '');
      const matches = base64Data.match(/^data:([A-Za-z0-9_.+-]+\/[A-Za-z0-9_.+-]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        mimeType = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(base64Data, 'base64');
      }
      originalName = String(req.body.name || '');
    }

    const result = await uploadToStorage(buffer, originalName, mimeType, folder, oldUrl, {
      ownerUserId: auth.user.id,
    });
    return res.json(result);
  } catch (err: any) {
    if (err instanceof StorageValidationError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    console.error('Error al subir a R2:', err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al procesar el archivo' });
  }
});

// Authenticated & authorized private media streaming endpoint (receipts, chatbot photos/audio/video/docs)
app.get('/api/media/private', async (req, res) => {
  const clientIp =
    (String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  const ipLimit = privateMediaIpRateLimiter.check(`ip:${clientIp}`);
  if (!ipLimit.allowed) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
    return res.status(429).json({
      success: false,
      error: 'Demasiadas solicitudes de medios privados desde esta IP. Intenta nuevamente en unos segundos.',
    });
  }

  let redactedKey = '<unknown>';
  try {
    const key = normalizeStorageKey(typeof req.query.key === 'string' ? req.query.key : '');
    if (!key || !isPrivateStorageKey(key)) {
      return res.status(400).json({ success: false, error: 'Recurso privado inválido' });
    }
    redactedKey = redactStorageKeyForLog(key);

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const userLimit = privateMediaUserRateLimiter.check(`user:${auth.user.id}`);
    if (!userLimit.allowed) {
      res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: 'Límite temporal de descargas privadas alcanzado para tu cuenta.',
      });
    }

    const stored = await readPrivateObjectFromStorage(key);
    if (!stored || stored.raw.length === 0) {
      return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
    }

    const { meta, data } = decryptPrivatePayload(stored.raw);
    const allowed = await canUserAccessPrivateMedia(auth, key, meta);
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'Acceso denegado a este recurso privado' });
    }

    const mimeType =
      meta.mimeType ||
      (stored.s3ContentType && stored.s3ContentType !== 'application/octet-stream'
        ? stored.s3ContentType
        : inferMimeFromExtension(key));

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType);

    const total = data.length;
    const parsedRange = parseHttpByteRange(req.headers.range, total);
    if (parsedRange.kind === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).json({ success: false, error: 'Rango solicitado no satisfacible' });
    }
    if (parsedRange.kind === 'partial') {
      const chunk = data.subarray(parsedRange.start, parsedRange.end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${parsedRange.start}-${parsedRange.end}/${total}`);
      res.setHeader('Content-Length', String(chunk.length));
      return res.end(chunk);
    }

    res.setHeader('Content-Length', String(total));
    return res.status(200).end(data);
  } catch (err: any) {
    if (err instanceof StorageValidationError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    console.error(`[PrivateMedia] Error sirviendo ${redactedKey}:`, err?.message || 'error interno');
    return res.status(500).json({ success: false, error: 'Error cargando recurso privado' });
  }
});

app.post('/api/r2/delete', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const { url, key } = req.body;
    const target = url || key;
    if (!target) {
      return res.json({ success: true, deleted: false });
    }

    if (!auth.isAdmin && await isAssetOwnedByOtherUser(auth.user.id, target)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: no puedes eliminar recursos de otra tienda' });
    }

    // Solo elimina de R2 si ningún otro registro en BD referencia esta URL/key
    const deletedCount = await deleteUnreferencedMediaUrls([target]).catch(() => 0);
    return res.json({ success: true, deleted: deletedCount > 0 });
  } catch (err: any) {
    console.error('Error al eliminar de R2:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar la imagen' });
  }
});

app.get('/api/r2/status', (_req, res) => {
  const config = getR2Config();
  res.json({
    configured: config.isConfigured,
    bucket: config.bucketName,
    publicUrl: config.publicUrl || null,
    storageType: config.isConfigured ? 'cloudflare-r2' : 'local-fallback',
  });
});

const FULL_STORE_SUBQUERIES_SQL = `
  (to_jsonb(s) - 'adminNotes') AS store,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', pr.id,
        'storeId', pr."storeId",
        'categoryId', pr."categoryId",
        'name', pr.name,
        'price', pr.price,
        'categoryName', COALESCE(cat.name, 'General'),
        'description', pr.description,
        'images', pr.images,
        'productType', pr."productType",
        'isAvailable', pr."isAvailable",
        'hasStock', pr."hasStock",
        'stockQuantity', pr."stockQuantity",
        'manageStock', pr."manageStock",
        'previousPrice', pr."previousPrice",
        'isFeatured', pr."isFeatured",
        'badges', pr.badges,
        'isArchived', pr."isArchived",
        'weight', pr.weight,
        'depth', pr.depth,
        'height', pr.height,
        'width', pr.width,
        'sku', pr.sku,
        'barcode', pr.barcode,
        'createdAt', to_char(pr."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'sortOrder', pr."sortOrder",
        'variants', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', pv.id,
              'title', pv.title,
              'isRequired', pv."isRequired",
              'selectionType', pv."selectionType",
              'minSelections', pv."minSelections",
              'maxSelections', pv."maxSelections",
              'sortOrder', pv."sortOrder",
              'options', COALESCE((
                SELECT json_agg(row_to_json(pvo) ORDER BY pvo."sortOrder" ASC)
                FROM product_variant_options pvo
                WHERE pvo."variantId" = pv.id
              ), '[]'::json)
            ) ORDER BY pv."sortOrder" ASC
          )
          FROM product_variants pv
          WHERE pv."productId" = pr.id
        ), '[]'::json)
      ) ORDER BY pr."sortOrder" ASC, pr."createdAt" ASC
    )
    FROM products pr
    LEFT JOIN categories cat ON cat.id = pr."categoryId"
    WHERE pr."storeId" = s.id
  ), '[]'::json) AS products,
  COALESCE((SELECT json_agg(row_to_json(c) ORDER BY c."sortOrder" ASC) FROM categories c WHERE c."storeId" = s.id), '[]'::json) AS categories,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', ds.id,
        'day', ds.day,
        'mode', ds.mode,
        'ranges', COALESCE((SELECT json_agg(row_to_json(tr)) FROM time_ranges tr WHERE tr."scheduleId" = ds.id), '[]'::json)
      )
      ORDER BY CASE ds.day
        WHEN 'Lunes' THEN 1
        WHEN 'Martes' THEN 2
        WHEN 'Miercoles' THEN 3
        WHEN 'Jueves' THEN 4
        WHEN 'Viernes' THEN 5
        WHEN 'Sabado' THEN 6
        WHEN 'Domingo' THEN 7
        ELSE 8
      END
    )
    FROM day_schedules ds WHERE ds."storeId" = s.id
  ), '[]'::json) AS schedules,
  COALESCE((SELECT json_agg(row_to_json(pm)) FROM store_payment_methods pm WHERE pm."storeId" = s.id), '[]'::json) AS "paymentMethods",
  COALESCE((SELECT json_agg(row_to_json(ofld) ORDER BY ofld."sortOrder" ASC) FROM order_fields ofld WHERE ofld."storeId" = s.id), '[]'::json) AS "orderFields",
  COALESCE((SELECT json_agg(row_to_json(cp)) FROM coupons cp WHERE cp."storeId" = s.id), '[]'::json) AS coupons,
  COALESCE((
    SELECT json_agg(
      (to_jsonb(prmt) || jsonb_build_object(
        'normalizedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = false), '[]'::json),
        'normalizedExcludedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = true), '[]'::json),
        'normalizedCategoryNames', COALESCE((SELECT json_agg(cat.name) FROM promotion_categories pc JOIN categories cat ON cat.id = pc."categoryId" WHERE pc."promotionId" = prmt.id), '[]'::json)
      ))
      ORDER BY prmt."createdAt" DESC
    )
    FROM promotions prmt WHERE prmt."storeId" = s.id
  ), '[]'::json) AS promotions,
  (
    SELECT json_build_object(
      'id', sub.id,
      'storeId', sub."storeId",
      'planName', sub."planName"::text,
      'billingCycle', sub."billingCycle"::text,
      'planExpiryDate', CASE WHEN sub."planName"::text = 'PLAN_GRATUITO' THEN NULL ELSE sub."planExpiryDate" END,
      'planIsActive', sub."planIsActive",
      'isCancelled', sub."isCancelled",
      'productLimit', p."productLimit",
      'planConfigId', COALESCE(p.id, sub."planConfigId"),
      'planConfigName', p.name,
      'planKey', p."planKey"
    )
    FROM subscriptions sub
    LEFT JOIN plans p ON (
      p.id = sub."planConfigId"
      OR LOWER(p."planKey") = LOWER(REPLACE(sub."planName"::text, 'PLAN_', ''))
    )
    WHERE sub."storeId" = s.id
    ORDER BY CASE WHEN p.id = sub."planConfigId" THEN 0 ELSE 1 END
    LIMIT 1
  ) AS subscription,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', bt.id,
        'storeId', bt."storeId",
        'type', bt.type,
        'title', bt.title,
        'amount', bt.amount,
        'bonusAmount', bt."bonusAmount",
        'status', bt.status,
        'receiptUrl', bt."receiptUrl",
        'receiptName', bt."receiptName",
        'operationCode', bt."operationCode",
        'planName', bt."planName",
        'approvedAt', bt."approvedAt",
        'createdAt', to_char(bt."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY bt."createdAt" DESC
    )
    FROM (SELECT * FROM balance_transactions WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 50) bt
  ), '[]'::json) AS transactions,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', o.id,
        'storeId', o."storeId",
        'orderNumber', o."orderNumber",
        'amount', o.amount,
        'currency', o.currency,
        'status', o.status::text,
        'workflowStage', o."workflowStage"::text,
        'paymentCondition', o."paymentCondition"::text,
        'pendingPaymentAmount', o."pendingPaymentAmount",
        'paidAmount', o."paidAmount",
        'salesChannel', o."salesChannel",
        'orderOrigin', o."orderOrigin",
        'isTestOrder', o."isTestOrder",
        'customerId', o."customerId",
        'customerName', o."customerName",
        'customerPhone', o."customerPhone",
        'customerEmail', o."customerEmail",
        'customerDocType', o."customerDocType",
        'customerDocNumber', o."customerDocNumber",
        'paymentMethod', o."paymentMethod",
        'deliveryMethod', o."deliveryMethod",
        'shippingCarrier', o."shippingCarrier",
        'shippingCost', o."shippingCost",
        'trackingCode', o."trackingCode",
        'trackingStatus', o."trackingStatus",
        'trackingUrl', o."trackingUrl",
        'shippingAddress', o."shippingAddress",
        'shippingDistrict', o."shippingDistrict",
        'shippingCity', o."shippingCity",
        'shippingRegion', o."shippingRegion",
        'deliveryInstructions', o."deliveryInstructions",
        'billingType', o."billingType",
        'billingCountry', o."billingCountry",
        'billingName', o."billingName",
        'billingDocType', o."billingDocType",
        'billingDocNumber', o."billingDocNumber",
        'promotionId', o."promotionId",
        'promotionName', o."promotionName",
        'discountAmount', o."discountAmount",
        'rejectionReason', o."rejectionReason",
        'rejectionComment', o."rejectionComment",
        'notes', o.notes,
        'additionalFieldValues', o."additionalFieldValues",
        'stockCommitted', o."stockCommitted",
        'chatbotConversationId', o."chatbotConversationId",
        'createdAt', to_char(o."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(o."updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'items', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', oi.id,
              'orderId', oi."orderId",
              'name', oi.name,
              'price', oi.price,
              'quantity', oi.quantity,
              'productId', oi."productId",
              'imageUrl', COALESCE(NULLIF(oi."imageUrl", ''), pr.images[1]),
              'variantOptionIds', oi."variantOptionIds"
            )
          )
          FROM order_items oi
          LEFT JOIN products pr ON pr.id = oi."productId"
          WHERE oi."orderId" = o.id
        ), '[]'::json),
        'history', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', oh.id,
              'orderId', oh."orderId",
              'action', oh.action,
              'fromStage', oh."fromStage",
              'toStage', oh."toStage",
              'title', oh.title,
              'details', oh.details,
              'actor', oh.actor,
              'createdAt', to_char(oh."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
            ) ORDER BY oh."createdAt" DESC
          )
          FROM order_history oh
          WHERE oh."orderId" = o.id
        ), '[]'::json)
      ) ORDER BY o."createdAt" DESC
    )
    FROM (SELECT * FROM orders WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 200) o
  ), '[]'::json) AS orders,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sv.id,
        'visitedAt', to_char(sv."visitedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY sv."visitedAt" DESC
    )
    FROM (SELECT id, "visitedAt" FROM store_visits WHERE "storeId" = s.id ORDER BY "visitedAt" DESC LIMIT 10000) sv
  ), '[]'::json) AS visits,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sc.id,
        'storeId', sc."storeId",
        'name', sc.name,
        'phone', sc.phone,
        'countryCode', sc."countryCode",
        'email', sc.email,
        'docType', sc."docType",
        'docNumber', sc."docNumber",
        'notes', sc.notes,
        'optInStatus', sc."optInStatus"::text,
        'optInSource', sc."optInSource",
        'lastActivityAt', CASE WHEN sc."lastActivityAt" IS NOT NULL THEN to_char(sc."lastActivityAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'ordersCount', sc."ordersCount",
        'totalSpent', sc."totalSpent",
        'lastOrderAt', CASE WHEN sc."lastOrderAt" IS NOT NULL THEN to_char(sc."lastOrderAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'createdAt', to_char(sc."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY sc."ordersCount" DESC, sc."updatedAt" DESC
    )
    FROM (SELECT * FROM store_customers WHERE "storeId" = s.id ORDER BY "ordersCount" DESC, "updatedAt" DESC LIMIT 500) sc
  ), '[]'::json) AS customers,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'provider', ssi.provider,
        'isConnected', ssi."isConnected",
        'accountUser', ssi."accountUser",
        'originAgency', ssi."originAgency",
        'connectedAt', CASE WHEN ssi."connectedAt" IS NOT NULL THEN to_char(ssi."connectedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'config', CASE WHEN ssi.provider = 'shalom' THEN '{}'::jsonb ELSE ssi.config END
      )
    )
    FROM store_shipping_integrations ssi
    WHERE ssi."storeId" = s.id
      AND ssi.provider NOT IN ('tu_negocio_profile', 'envios_plazos', 'metodos_pago')
  ), '[]'::json) AS "shippingIntegrations",
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sz.id,
        'name', sz.name,
        'isActive', sz."isActive",
        'regions', COALESCE(sz.regions, ARRAY[]::TEXT[]),
        'deliveryTypes', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', sdt.id,
              'template', sdt.template::text,
              'customName', sdt."customName",
              'isReady', sdt."isReady",
              'costMode', sdt."costMode"::text,
              'fixedCost', sdt."fixedCost",
              'minCost', sdt."minCost",
              'maxCost', sdt."maxCost",
              'freeShippingFrom', sdt."freeShippingFrom",
              'carrierReference', sdt."carrierReference",
              'deliveryDaysMode', sdt."deliveryDaysMode",
              'otherSchedulesNote', sdt."otherSchedulesNote",
              'pickupPointName', sdt."pickupPointName",
              'pickupAddress', sdt."pickupAddress",
              'pickupMapsUrl', sdt."pickupMapsUrl",
              'pickupReadyValue', sdt."pickupReadyValue",
              'pickupReadyUnit', sdt."pickupReadyUnit",
              'pickupCutoffTime', sdt."pickupCutoffTime",
              'pickupPromiseText', sdt."pickupPromiseText",
              'pickupPromiseAuto', sdt."pickupPromiseAuto",
              'paymentAhead', sdt."paymentAhead",
              'paymentOnDelivery', sdt."paymentOnDelivery",
              'allowPartialPayments', sdt."allowPartialPayments",
              'partialPaymentUnit', sdt."partialPaymentUnit",
              'partialPaymentMin', sdt."partialPaymentMin",
              'requiredFields', COALESCE(sdt."requiredFields", ARRAY[]::TEXT[]),
              'customGuideField', sdt."customGuideField",
              'additionalRules', sdt."additionalRules",
              'deliverySchedules', COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'id', sp.id,
                    'from', sp."from",
                    'to', sp."to",
                    'promise', sp.promise
                  ) ORDER BY sp."sortOrder" ASC
                )
                FROM shipping_schedule_promises sp
                WHERE sp."deliveryTypeId" = sdt.id
              ), '[]'::json),
              'pickupHours', COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'day', spds.day,
                    'isOpen', spds."isOpen",
                    'slots', COALESCE((
                      SELECT json_agg(
                        json_build_object(
                          'open', spts.open,
                          'close', spts.close
                        ) ORDER BY spts."sortOrder" ASC
                      )
                      FROM shipping_pickup_time_slots spts
                      WHERE spts."pickupDayId" = spds.id
                    ), '[]'::json)
                  ) ORDER BY spds."sortOrder" ASC
                )
                FROM shipping_pickup_day_schedules spds
                WHERE spds."deliveryTypeId" = sdt.id
              ), '[]'::json)
            ) ORDER BY sdt."sortOrder" ASC, sdt."createdAt" ASC
          )
          FROM shipping_delivery_types sdt
          WHERE sdt."zoneId" = sz.id
        ), '[]'::json)
      ) ORDER BY sz."sortOrder" ASC, sz."createdAt" ASC
    )
    FROM shipping_zones sz
    WHERE sz."storeId" = s.id
  ), '[]'::json) AS "shippingZones",
  (
    SELECT json_build_object(
      'id', spc.id,
      'onlinePaymentEnabled', spc."onlinePaymentEnabled",
      'mercadoPagoConnected', spc."mercadoPagoConnected",
      'mercadoPagoAccountLabel', spc."mercadoPagoAccountLabel",
      'mercadoPagoConnectedAt', spc."mercadoPagoConnectedAt",
      'paymentTiming', spc."paymentTiming"::text,
      'qrAttachmentEnabled', spc."qrAttachmentEnabled",
      'qrImages', COALESCE(spc."qrImages", ARRAY[]::TEXT[]),
      'notifyNewReceipts', spc."notifyNewReceipts",
      'notifyBuyerRejection', spc."notifyBuyerRejection",
      'manualMethods', COALESCE((
        SELECT json_agg(
          json_build_object(
            'id', sm.id,
            'name', sm.name,
            'instructions', sm.instructions,
            'category', sm.category,
            'isActive', sm."isActive"
          ) ORDER BY sm."sortOrder" ASC, sm."createdAt" ASC
        )
        FROM store_manual_payment_methods sm
        WHERE sm."storeId" = s.id
      ), '[]'::json)
    )
    FROM store_payment_configs spc
    WHERE spc."storeId" = s.id
    LIMIT 1
  ) AS "paymentConfig"
`;

const ALL_DB_DAYS = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'] as const;

function normalizeServerSchedules(rawSchedules: any[]) {
  const map = new Map<string, any>();
  for (const s of rawSchedules || []) {
    if (!s || !s.day) continue;
    const key = s.day === 'Miércoles' ? 'Miercoles' : s.day === 'Sábado' ? 'Sabado' : String(s.day);
    if (!map.has(key)) map.set(key, s);
  }
  return ALL_DB_DAYS.map((day) => {
    const existing = map.get(day);
    if (existing) return existing;
    return {
      day,
      mode: 'abierto_24h',
      ranges: [],
    };
  });
}

function mapSqlRowToFullStore(r: any) {
  if (!r || !r.store) return null;
  return {
    ...r.store,
    products: r.products || [],
    categories: r.categories || [],
    schedules: normalizeServerSchedules(r.schedules || []),
    paymentMethods: r.paymentMethods || [],
    orderFields: r.orderFields || [],
    coupons: r.coupons || [],
    promotions: Array.isArray(r.promotions) ? r.promotions.map(mapDbPromotionRow).filter(Boolean) : [],
    subscription: r.subscription || null,
    transactions: r.transactions || [],
    orders: r.orders || [],
    visits: r.visits || [],
    customers: r.customers || [],
    shippingIntegrations: r.shippingIntegrations || [],
    shippingZones: r.shippingZones || [],
    paymentConfig: r.paymentConfig || null,
  };
}

async function fetchFullStoreBySlug(cleanSlug: string) {
  if (!process.env.DATABASE_URL) return null;
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT ${FULL_STORE_SUBQUERIES_SQL}
       FROM stores s
       WHERE s.username = $1 OR s.id = $1 OR LOWER(s."businessName") = LOWER($1)
       ORDER BY CASE WHEN s.username = $1 THEN 0 WHEN s.id = $1 THEN 1 ELSE 2 END ASC
       LIMIT 1`,
      cleanSlug
    );
    return mapSqlRowToFullStore(rows?.[0]);
  } catch (err) {
    console.warn('SQL fullStore lookup failed, using Prisma fallback:', err);
    const fallbackStore = await prisma.store.findFirst({
      where: {
        OR: [
          { username: cleanSlug },
          { id: cleanSlug },
          { businessName: { equals: cleanSlug, mode: 'insensitive' } },
        ],
      },
      include: {
        products: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            category: { select: { name: true } },
            variants: {
              orderBy: { sortOrder: 'asc' },
              include: { options: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        categories: { orderBy: { sortOrder: 'asc' } },
        schedules: { include: { ranges: true } },
        paymentMethods: true,
        orderFields: { orderBy: { sortOrder: 'asc' } },
        coupons: true,
        promotions: {
          orderBy: { createdAt: 'desc' },
          include: {
            promotionProducts: { select: { productId: true, isExcluded: true } },
            promotionCategories: { include: { category: { select: { name: true } } } },
          },
        },
        subscription: { include: { planConfig: true } },
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 200,
          include: {
            items: true,
            history: { orderBy: { createdAt: 'desc' } },
          },
        },
        visits: { orderBy: { visitedAt: 'desc' }, take: 10000, select: { id: true, visitedAt: true } },
        customers: { orderBy: [{ ordersCount: 'desc' }, { updatedAt: 'desc' }], take: 500 },
        shippingIntegrations: {
          where: { provider: { notIn: ['tu_negocio_profile', 'envios_plazos', 'metodos_pago'] } },
        },
        shippingZones: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            deliveryTypes: {
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              include: {
                deliverySchedules: { orderBy: { sortOrder: 'asc' } },
                pickupHours: {
                  orderBy: { sortOrder: 'asc' },
                  include: { slots: { orderBy: { sortOrder: 'asc' } } },
                },
              },
            },
          },
        },
        paymentConfig: {
          include: {
            manualMethods: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
          },
        },
      },
    });
    if (!fallbackStore) return null;
    const { adminNotes: _omitAdminNotes, ...safeFallbackStore } = fallbackStore as any;
    return {
      ...safeFallbackStore,
      shippingIntegrations: (fallbackStore.shippingIntegrations || []).map((ssi: any) => ({
        provider: ssi.provider,
        isConnected: ssi.isConnected,
        accountUser: ssi.accountUser,
        originAgency: ssi.originAgency,
        connectedAt: ssi.connectedAt,
        config: ssi.provider === 'shalom' ? {} : ssi.config,
      })),
      schedules: normalizeServerSchedules(fallbackStore.schedules || []),
      products: fallbackStore.products.map((pr: any) => ({
        ...pr,
        categoryName: pr.category?.name || 'General',
      })),
      promotions: Array.isArray((fallbackStore as any).promotions)
        ? (fallbackStore as any).promotions.map(mapDbPromotionRow).filter(Boolean)
        : [],
      subscription: fallbackStore.subscription
        ? {
            ...fallbackStore.subscription,
            productLimit: fallbackStore.subscription.planConfig?.productLimit ?? null,
            planConfigName: fallbackStore.subscription.planConfig?.name,
            planKey: fallbackStore.subscription.planConfig?.planKey,
          }
        : null,
    };
  }
}

async function fetchFullStoreByOwner(userId: string, cleanEmail: string, extraUserId?: string) {
  if (!process.env.DATABASE_URL) return null;
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT ${FULL_STORE_SUBQUERIES_SQL}
       FROM stores s
       WHERE s."userId" = $1
          OR (NULLIF($2, '') IS NOT NULL AND LOWER(s.email) = LOWER($2))
          OR (NULLIF($3, '') IS NOT NULL AND s."userId" = $3)
       ORDER BY CASE WHEN s."userId" = $1 THEN 0 ELSE 1 END ASC
       LIMIT 1`,
      userId,
      cleanEmail || '',
      extraUserId || ''
    );
    return mapSqlRowToFullStore(rows?.[0]);
  } catch (err) {
    console.warn('SQL fullStore owner lookup failed, using Prisma fallback:', err);
    return null;
  }
}

// API: Versión del despliegue activo para auto-actualización inmediata de clientes
app.get('/api/app-version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.json(getAppVersionInfo());
});

// API: Lista global de planes vigentes desde PostgreSQL (con cache en memoria de 20s)
app.get('/api/plans', async (req, res) => {
  try {
    const forceFresh = req.query.fresh === '1';
    if (!forceFresh && plansCache && plansCache.expiresAt > Date.now()) {
      return res.json({ success: true, plans: plansCache.data });
    }

    const plans = await prisma.planConfig.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    const formatted = plans.map((p) => {
      const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
      const anualTotal = Number(p.anualTotalPricePEN) || 0;
      return {
        ...p,
        monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
        trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
        trimestralTotalPricePEN: trimTotal,
        trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
        anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
        anualTotalPricePEN: anualTotal,
        anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
      };
    });
    plansCache = { data: formatted, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return res.json({ success: true, plans: formatted });
  } catch (err: any) {
    console.error('Error in GET /api/plans:', err);
    return res.status(500).json({ success: false, plans: [], error: err?.message || 'Error al obtener planes' });
  }
});

// API: Catálogo de rubros comerciales vigentes desde PostgreSQL (con cache en memoria de 60s)
app.get('/api/rubros', async (req, res) => {
  try {
    const forceFresh = req.query.fresh === '1';
    if (!forceFresh && rubrosCache && rubrosCache.expiresAt > Date.now()) {
      return res.json({ success: true, rubros: rubrosCache.data });
    }

    const rubros = await prisma.businessCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    rubrosCache = { data: rubros, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return res.json({ success: true, rubros });
  } catch (err: any) {
    console.error('Error in GET /api/rubros:', err);
    return res.status(500).json({ success: false, rubros: [], error: err?.message || 'Error al obtener rubros' });
  }
});

// API: Carga directa y fresca de la tienda desde PostgreSQL (1 sola consulta SQL)
app.get('/api/store/:slug', async (req, res) => {
  try {
    const rawSlug = req.params.slug;
    if (!rawSlug) return res.status(400).json({ error: 'Falta slug' });
    const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

    const [store, auth] = await Promise.all([
      fetchFullStoreBySlug(cleanSlug),
      getVerifiedAuth(req, res),
    ]);

    if (!store) {
      return res.status(404).json({ error: 'Tienda no encontrada' });
    }

    const canViewPrivateData =
      auth.authenticated && isStoreOwnerOrAdmin(auth, store.userId);

    if (!canViewPrivateData) {
      const {
        userId: _omitUserId,
        email: _omitEmail,
        balance: _omitBalance,
        personalPhone: _omitPersonalPhone,
        adminNotes: _omitAdminNotes,
        lastPublishedAt: _omitLastPublishedAt,
        isPersonalPhoneVerified: _omitPersonalVerified,
        isWhatsappVerified: _omitWhatsappVerified,
        webBuilderDraft: _omitDraft,
        webBuilderPublished: rawPublishedBuilder,
        coupons: rawCoupons,
        promotions: rawPromotions,
        shippingZones: rawShippingZones,
        paymentConfig: rawPaymentConfig,
        ...publicStoreFields
      } = store as any;
      const activePublicCoupons = Array.isArray(rawCoupons)
        ? rawCoupons.filter((c: any) => c && c.isActive !== false)
        : [];
      const activePublicPromotions = Array.isArray(rawPromotions)
        ? rawPromotions.filter((p: any) => p && p.isActive !== false)
        : [];
      const activePublicZones = Array.isArray(rawShippingZones)
        ? rawShippingZones.filter((z: any) => z && z.isActive !== false)
        : [];
      const sanitizedPublicPaymentConfig = rawPaymentConfig
        ? {
            onlinePaymentEnabled: Boolean(rawPaymentConfig.onlinePaymentEnabled),
            paymentTiming: rawPaymentConfig.paymentTiming || 'al_confirmar',
            qrAttachmentEnabled: Boolean(rawPaymentConfig.qrAttachmentEnabled),
            qrImages: Array.isArray(rawPaymentConfig.qrImages) ? rawPaymentConfig.qrImages : [],
            manualMethods: Array.isArray(rawPaymentConfig.manualMethods)
              ? rawPaymentConfig.manualMethods.filter((m: any) => m && m.isActive !== false)
              : [],
          }
        : null;
      return res.json({
        success: true,
        store: {
          ...publicStoreFields,
          webBuilderPublished: rawPublishedBuilder || null,
          coupons: activePublicCoupons,
          promotions: activePublicPromotions,
          shippingZones: activePublicZones,
          paymentConfig: sanitizedPublicPaymentConfig,
          transactions: [],
          orders: [],
          visits: [],
          customers: [],
        },
      });
    }

    return res.json({ success: true, store });
  } catch (err: any) {
    console.error('Error fetching store from DB:', err);
    return res.status(500).json({ error: err?.message || 'Error cargando tienda' });
  }
});

// API: Consulta ligera de saldo y últimos 50 movimientos en 1 sola consulta SQL
app.get('/api/store/:slug/balance', async (req, res) => {
  try {
    const rawSlug = req.params.slug;
    if (!rawSlug) return res.status(400).json({ success: false, error: 'Falta slug' });
    const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    if (!process.env.DATABASE_URL) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT
         s.id AS "storeId",
         s."userId" AS "userId",
         s.balance::numeric AS "balance",
         COALESCE((
           SELECT json_agg(
             json_build_object(
               'id', bt.id,
               'storeId', bt."storeId",
               'type', bt.type,
               'title', bt.title,
               'amount', bt.amount,
               'bonusAmount', bt."bonusAmount",
               'status', bt.status,
               'receiptUrl', bt."receiptUrl",
               'receiptName', bt."receiptName",
               'operationCode', bt."operationCode",
               'planName', bt."planName",
               'approvedAt', bt."approvedAt",
               'createdAt', to_char(bt."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
             ) ORDER BY bt."createdAt" DESC
           )
           FROM (
             SELECT * FROM balance_transactions WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 50
           ) bt
         ), '[]'::json) AS transactions
       FROM stores s
       WHERE s.username = $1 OR s.id = $1 OR LOWER(s."businessName") = LOWER($1)
       ORDER BY CASE WHEN s.username = $1 THEN 0 WHEN s.id = $1 THEN 1 ELSE 2 END ASC
       LIMIT 1`,
      cleanSlug
    );

    const row = rows?.[0];
    if (!row) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    if (!isStoreOwnerOrAdmin(auth, row.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    return res.json({
      success: true,
      storeId: row.storeId,
      balance: Number(row.balance) || 0,
      transactions: row.transactions || [],
    });
  } catch (err: any) {
    console.error('Error in GET /api/store/:slug/balance:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al obtener saldo' });
  }
});

// AJAX API: Actualización rápida de configuración de tienda en PostgreSQL (Prisma + Bulk SQL)
app.post('/api/store/settings', async (req, res) => {
  try {
    const { storeSlug, settings: updatedSettings } = req.body;
    if (!storeSlug || !updatedSettings) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);

    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: No tienes permisos para modificar esta tienda' });
    }

    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({
        success: false,
        error: 'Tu cuenta está suspendida por el administrador. Contacta a soporte para reactivarla.',
      });
    }

    let targetUsername = store.username;
    if (updatedSettings.username !== undefined && String(updatedSettings.username).trim() !== '') {
      const cleanNew = String(updatedSettings.username).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (cleanNew && cleanNew !== store.username) {
        targetUsername = cleanNew;
      }
    }

    const storeUpdateData: any = {};
    if (targetUsername !== store.username) storeUpdateData.username = targetUsername;
    if (updatedSettings.businessName !== undefined) storeUpdateData.businessName = updatedSettings.businessName;
    if (updatedSettings.description !== undefined) storeUpdateData.description = updatedSettings.description;
    if (updatedSettings.category !== undefined) storeUpdateData.category = String(updatedSettings.category).trim();
    if (updatedSettings.whatsappNumber !== undefined) storeUpdateData.whatsappNumber = updatedSettings.whatsappNumber;
    if (updatedSettings.isWhatsappVerified !== undefined) storeUpdateData.isWhatsappVerified = updatedSettings.isWhatsappVerified;
    if (updatedSettings.personalPhone !== undefined) storeUpdateData.personalPhone = updatedSettings.personalPhone;
    if (updatedSettings.isPersonalPhoneVerified !== undefined) storeUpdateData.isPersonalPhoneVerified = updatedSettings.isPersonalPhoneVerified;
    if (updatedSettings.country !== undefined) storeUpdateData.country = updatedSettings.country;
    if (updatedSettings.email !== undefined) storeUpdateData.email = updatedSettings.email;
    if (updatedSettings.address !== undefined) storeUpdateData.address = updatedSettings.address;
    if (updatedSettings.highlightMessage !== undefined) storeUpdateData.highlightMessage = updatedSettings.highlightMessage;
    if (updatedSettings.keywords !== undefined) storeUpdateData.keywords = updatedSettings.keywords;
    if (updatedSettings.hasBusinessHours !== undefined) storeUpdateData.hasBusinessHours = updatedSettings.hasBusinessHours;
    if (updatedSettings.businessHoursTimezone !== undefined) storeUpdateData.businessHoursTimezone = updatedSettings.businessHoursTimezone;
    if (updatedSettings.facebookPage !== undefined) storeUpdateData.facebookPage = updatedSettings.facebookPage;
    if (updatedSettings.instagramUser !== undefined) storeUpdateData.instagramUser = updatedSettings.instagramUser;
    if (updatedSettings.twitterUser !== undefined) storeUpdateData.twitterUser = updatedSettings.twitterUser;
    if (updatedSettings.tiktokUser !== undefined) storeUpdateData.tiktokUser = updatedSettings.tiktokUser;
    if (updatedSettings.primaryColor !== undefined) storeUpdateData.primaryColor = updatedSettings.primaryColor;
    if (updatedSettings.isDarkMode !== undefined) storeUpdateData.isDarkMode = updatedSettings.isDarkMode;
    if (updatedSettings.hideDecimals !== undefined) storeUpdateData.hideDecimals = updatedSettings.hideDecimals;
    if (updatedSettings.groupingMode !== undefined) storeUpdateData.groupingMode = updatedSettings.groupingMode;
    if (updatedSettings.layoutBlock !== undefined) storeUpdateData.layoutBlock = updatedSettings.layoutBlock;
    if (updatedSettings.cajaAskName !== undefined) storeUpdateData.cajaAskName = Boolean(updatedSettings.cajaAskName);
    if (updatedSettings.cajaAskEmail !== undefined) storeUpdateData.cajaAskEmail = Boolean(updatedSettings.cajaAskEmail);
    if (updatedSettings.cajaAskNote !== undefined) storeUpdateData.cajaAskNote = Boolean(updatedSettings.cajaAskNote);
    if (updatedSettings.targetAudience !== undefined) storeUpdateData.targetAudience = String(updatedSettings.targetAudience || '').trim();
    if (updatedSettings.websiteUrl !== undefined) storeUpdateData.websiteUrl = String(updatedSettings.websiteUrl || '').trim();
    if (updatedSettings.lastPublishedAt !== undefined) storeUpdateData.lastPublishedAt = String(updatedSettings.lastPublishedAt || '').trim();
    if (updatedSettings.webBuilderDraft !== undefined) storeUpdateData.webBuilderDraft = updatedSettings.webBuilderDraft ?? undefined;
    if (updatedSettings.webBuilderPublished !== undefined) storeUpdateData.webBuilderPublished = updatedSettings.webBuilderPublished ?? undefined;
    if (updatedSettings.isDisabled !== undefined) {
      const nextDisabled = Boolean(updatedSettings.isDisabled);
      storeUpdateData.isDisabled = nextDisabled;
      if (!auth.isAdmin) {
        // El dueño solo puede realizar pausa voluntaria temporal o reactivar esa misma pausa (nunca suspenderse)
        storeUpdateData.disabledReason = nextDisabled ? SELF_PAUSE_REASON : null;
      } else {
        const incomingReason = updatedSettings.disabledReason !== undefined
          ? String(updatedSettings.disabledReason || '').trim()
          : '';
        storeUpdateData.disabledReason = nextDisabled
          ? (incomingReason || (store.disabledReason && isStoreAdminSuspended(store) ? store.disabledReason : SELF_PAUSE_REASON))
          : null;
      }
    } else if (auth.isAdmin && updatedSettings.disabledReason !== undefined) {
      storeUpdateData.disabledReason = updatedSettings.disabledReason ? String(updatedSettings.disabledReason) : null;
    }
    const isUpdatingMedia =
      updatedSettings.logoUrl !== undefined ||
      updatedSettings.bannerUrl !== undefined ||
      updatedSettings.mobileBannerUrl !== undefined;
    let previousStoreMedia: { logoUrl?: string | null; bannerUrl?: string | null; mobileBannerUrl?: string | null } | null = null;
    if (isUpdatingMedia && process.env.DATABASE_URL) {
      previousStoreMedia = await prisma.store.findUnique({
        where: { id: store.id },
        select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
      }).catch(() => null);
    }

    if (updatedSettings.logoUrl !== undefined) {
      const clean = (updatedSettings.logoUrl || '').trim();
      storeUpdateData.logoUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
    if (updatedSettings.bannerUrl !== undefined) {
      const clean = (updatedSettings.bannerUrl || '').trim();
      storeUpdateData.bannerUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
    if (updatedSettings.mobileBannerUrl !== undefined) {
      const clean = (updatedSettings.mobileBannerUrl || '').trim();
      storeUpdateData.mobileBannerUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
    }
    if (updatedSettings.minOrder !== undefined) {
      if (updatedSettings.minOrder.general !== undefined) {
        storeUpdateData.minOrderGeneral = updatedSettings.minOrder.general != null ? Number(updatedSettings.minOrder.general) : 0;
      }
      if ('pickup' in updatedSettings.minOrder) {
        storeUpdateData.minOrderPickup = (updatedSettings.minOrder.pickup !== undefined && updatedSettings.minOrder.pickup !== null) ? Number(updatedSettings.minOrder.pickup) : null;
      }
      if ('delivery' in updatedSettings.minOrder) {
        storeUpdateData.minOrderDelivery = (updatedSettings.minOrder.delivery !== undefined && updatedSettings.minOrder.delivery !== null) ? Number(updatedSettings.minOrder.delivery) : null;
      }
    }

    const tasks: Promise<any>[] = [];

    if (Object.keys(storeUpdateData).length > 0) {
      tasks.push(
        prisma.store
          .update({
            where: { id: store.id },
            data: storeUpdateData,
          })
          .catch((e: any) => {
            if (e?.code === 'P2002') {
              const dupErr: any = new Error(`El nombre de usuario "${targetUsername}" ya está en uso por otra tienda.`);
              dupErr.statusCode = 400;
              throw dupErr;
            }
            throw e;
          })
      );
    }

    const hasDatabase = Boolean(process.env.DATABASE_URL);

    // Métodos de pago (1 sola sentencia SQL unnest)
    if (updatedSettings.paymentMethods) {
      const pm = updatedSettings.paymentMethods;
      const pmList: { key: string; name: string; isAct: boolean; inst: string | null; bank: string | null; holder: string | null; num: string | null; cci: string | null; ph: string | null; opt: string; unit: string; amt: number | null; note: string }[] = [];

      if (pm.cash) {
        const isAct = pm.cash.isActive ?? true;
        const opt = isAct ? (pm.cash.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.cash.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
        pmList.push({
          key: 'cash',
          name: 'Efectivo',
          isAct,
          inst: isAct ? (pm.cash.instructions || null) : null,
          bank: null,
          holder: null,
          num: null,
          cci: null,
          ph: null,
          opt,
          unit: pm.cash.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
          amt: isAct && opt !== 'ninguna_opcion' && pm.cash.fieldConfig?.amount != null && String(pm.cash.fieldConfig.amount).trim() !== '' ? Number(pm.cash.fieldConfig.amount) : null,
          note: isAct ? (pm.cash.fieldConfig?.clientNote || '') : '',
        });
      }

      if (pm.transfer) {
        const isAct = pm.transfer.isActive ?? true;
        const opt = isAct ? (pm.transfer.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.transfer.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
        pmList.push({
          key: 'transfer',
          name: 'Transferencia',
          isAct,
          inst: null,
          bank: isAct ? (pm.transfer.bankName || null) : null,
          holder: isAct ? (pm.transfer.accountHolder || null) : null,
          num: isAct ? (pm.transfer.accountNumber || null) : null,
          cci: isAct ? (pm.transfer.cciOrAlias || null) : null,
          ph: null,
          opt,
          unit: pm.transfer.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
          amt: isAct && opt !== 'ninguna_opcion' && pm.transfer.fieldConfig?.amount != null && String(pm.transfer.fieldConfig.amount).trim() !== '' ? Number(pm.transfer.fieldConfig.amount) : null,
          note: isAct ? (pm.transfer.fieldConfig?.clientNote || '') : '',
        });
      }

      if (pm.coordinate) {
        const isAct = pm.coordinate.isActive ?? true;
        const opt = isAct ? (pm.coordinate.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.coordinate.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
        pmList.push({
          key: 'coordinate',
          name: 'A coordinar',
          isAct,
          inst: isAct ? (pm.coordinate.instructions || null) : null,
          bank: null,
          holder: null,
          num: null,
          cci: null,
          ph: null,
          opt,
          unit: pm.coordinate.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
          amt: isAct && opt !== 'ninguna_opcion' && pm.coordinate.fieldConfig?.amount != null && String(pm.coordinate.fieldConfig.amount).trim() !== '' ? Number(pm.coordinate.fieldConfig.amount) : null,
          note: isAct ? (pm.coordinate.fieldConfig?.clientNote || '') : '',
        });
      }

      if (pm.yapePlin) {
        const isAct = pm.yapePlin.isActive ?? true;
        const opt = isAct ? (pm.yapePlin.fieldConfig?.option === 'Descuento' ? 'descuento' : pm.yapePlin.fieldConfig?.option === 'Recargo' ? 'recargo' : 'ninguna_opcion') : 'ninguna_opcion';
        pmList.push({
          key: 'yapePlin',
          name: 'Yape / Plin',
          isAct,
          inst: null,
          bank: null,
          holder: isAct ? (pm.yapePlin.holderName || null) : null,
          num: null,
          cci: null,
          ph: isAct ? (pm.yapePlin.phone || null) : null,
          opt,
          unit: pm.yapePlin.fieldConfig?.unit === '%' ? 'porcentaje' : 'dolar',
          amt: isAct && opt !== 'ninguna_opcion' && pm.yapePlin.fieldConfig?.amount != null && String(pm.yapePlin.fieldConfig.amount).trim() !== '' ? Number(pm.yapePlin.fieldConfig.amount) : null,
          note: isAct ? (pm.yapePlin.fieldConfig?.clientNote || '') : '',
        });
      }

      if (pmList.length > 0 && hasDatabase) {
        tasks.push(
          (async () => {
            await prisma.$executeRawUnsafe(
              `INSERT INTO "store_payment_methods" (
                 "id", "storeId", "methodKey", "name", "isActive",
                 "instructions", "bankName", "accountHolder", "accountNumber", "cciOrAlias", "phone",
                 "adjustmentOption", "adjustmentUnit", "adjustmentAmount", "clientNote"
               )
               SELECT
                 v.id, $1, v.method_key, v.name, v.is_active,
                 v.instructions, v.bank_name, v.account_holder, v.account_number, v.cci_or_alias, v.phone,
                 v.adj_opt::"PaymentAdjustmentOption", v.adj_unit::"PaymentAdjustmentUnit", v.adj_amt::numeric(10,2), v.client_note
               FROM unnest(
                 $2::text[], $3::text[], $4::text[], $5::boolean[],
                 $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[],
                 $12::text[], $13::text[], $14::numeric[], $15::text[]
               ) AS v(id, method_key, name, is_active, instructions, bank_name, account_holder, account_number, cci_or_alias, phone, adj_opt, adj_unit, adj_amt, client_note)
               ON CONFLICT ("storeId", "methodKey") DO UPDATE SET
                 "name" = EXCLUDED."name",
                 "isActive" = EXCLUDED."isActive",
                 "instructions" = EXCLUDED."instructions",
                 "bankName" = EXCLUDED."bankName",
                 "accountHolder" = EXCLUDED."accountHolder",
                 "accountNumber" = EXCLUDED."accountNumber",
                 "cciOrAlias" = EXCLUDED."cciOrAlias",
                 "phone" = EXCLUDED."phone",
                 "adjustmentOption" = EXCLUDED."adjustmentOption",
                 "adjustmentUnit" = EXCLUDED."adjustmentUnit",
                 "adjustmentAmount" = EXCLUDED."adjustmentAmount",
                 "clientNote" = EXCLUDED."clientNote"`,
              store.id,
              pmList.map(() => globalThis.crypto.randomUUID()),
              pmList.map((i) => i.key),
              pmList.map((i) => i.name),
              pmList.map((i) => i.isAct),
              pmList.map((i) => i.inst),
              pmList.map((i) => i.bank),
              pmList.map((i) => i.holder),
              pmList.map((i) => i.num),
              pmList.map((i) => i.cci),
              pmList.map((i) => i.ph),
              pmList.map((i) => i.opt),
              pmList.map((i) => i.unit),
              pmList.map((i) => i.amt),
              pmList.map((i) => i.note)
            );
            // Mantener sincronizada la tabla normalizada cuando solo se actualiza paymentMethods
            if (updatedSettings.paymentConfig === undefined) {
              const cfg = await prisma.storePaymentConfig.upsert({
                where: { storeId: store.id },
                update: {},
                create: { id: `paycfg_${store.id}`, storeId: store.id },
              });
              const existingManual = await prisma.storeManualPaymentMethod.findMany({
                where: { storeId: store.id },
                select: { id: true, name: true, category: true },
              });
              for (const item of pmList) {
                const pattern =
                  item.key === 'yapePlin'
                    ? /yape|plin/i
                    : item.key === 'cash'
                      ? /efectivo|cash/i
                      : item.key === 'transfer'
                        ? /transfer|banco/i
                        : /coordinar/i;
                const matched = existingManual.filter((m) => pattern.test(m.name) || (item.key === 'cash' && m.category === 'Efectivo'));
                if (matched.length > 0) {
                  await prisma.storeManualPaymentMethod.updateMany({
                    where: { id: { in: matched.map((m) => m.id) } },
                    data: { isActive: item.isAct },
                  });
                } else if (existingManual.length === 0) {
                  await prisma.storeManualPaymentMethod.create({
                    data: {
                      id: `pm_man_${store.id}_${item.key}`,
                      storeId: store.id,
                      paymentConfigId: cfg.id,
                      name: item.name,
                      instructions: item.inst || item.ph || item.num || '',
                      category:
                        item.key === 'yapePlin'
                          ? 'Billetera digital'
                          : item.key === 'transfer'
                            ? 'Transferencia bancaria'
                            : item.key === 'cash'
                              ? 'Efectivo'
                              : 'Otro',
                      isActive: item.isAct,
                      sortOrder: pmList.indexOf(item),
                    },
                  });
                }
              }
            }
          })().catch((e: any) => console.warn('Error bulk upserting payment methods:', e?.message))
        );
      }
    }

    // Campos del pedido (1 lectura + actualizaciones en paralelo)
    if (updatedSettings.orderFields && Array.isArray(updatedSettings.orderFields)) {
      tasks.push(
        (async () => {
          const existingFields = await prisma.orderField.findMany({
            where: { storeId: store.id },
            select: { id: true, systemKey: true, name: true },
          });
          const byKey = new Map<string, string>();
          const byName = new Map<string, string>();
          for (const ef of existingFields) {
            if (ef.systemKey) byKey.set(ef.systemKey, ef.id);
            if (ef.name) byName.set(ef.name, ef.id);
          }

          const keepCustomIds: string[] = [];
          const fieldOps: Promise<any>[] = updatedSettings.orderFields.map((f: any, i: number) => {
            const sysKey = resolveOrderFieldSystemKey(f);
            const isDelivery = sysKey === 'entrega';
            const service = isDelivery ? (f.shippingService || 'costo-fijo') : null;
            const data = {
              name: f.name,
              isActive: f.isActive ?? true,
              isRequired: f.isRequired ?? false,
              description: f.description || '',
              clientNote: f.clientNote || '',
              type: f.type || 'text',
              options: resolveOrderFieldOptions({ ...f, systemKey: sysKey }),
              optionNotes: Array.isArray(f.optionNotes) ? f.optionNotes : [],
              shippingService: service,
              fixedShippingCost: service === 'costo-fijo' ? Number(f.fixedShippingCost) || 0 : null,
              systemKey: sysKey,
              sortOrder: i,
            };

            const runOp = async () => {
              if (sysKey) {
                const matchId = byKey.get(sysKey) || byName.get(f.name);
                if (matchId) {
                  await prisma.orderField.update({ where: { id: matchId }, data });
                } else {
                  await prisma.orderField.create({ data: { ...data, storeId: store.id } });
                }
              } else {
                const fieldId = f.id || globalThis.crypto.randomUUID();
                keepCustomIds.push(fieldId);
                await prisma.orderField.upsert({
                  where: { id: fieldId },
                  update: data,
                  create: { ...data, id: fieldId, storeId: store.id },
                });
              }
            };

            return runOp().catch((e: any) => {
              console.warn('Error upserting order field:', e?.message);
              throw new Error(`No se pudo guardar el campo "${f.name}": ${e?.message || 'error desconocido'}`);
            });
          });

          await Promise.all([
            ...fieldOps,
            prisma.orderField.deleteMany({
              where: { storeId: store.id, systemKey: null, id: { notIn: keepCustomIds } },
            }),
          ]);
        })()
      );
    }

    // Cupones (1 sola consulta SQL atómica: borra eliminados + upsert vigentes)
    if (updatedSettings.coupons && Array.isArray(updatedSettings.coupons) && hasDatabase) {
      const validCoupons = updatedSettings.coupons.filter((c: any) => c?.code && String(c.code).trim());
      const keepIds = validCoupons.map((c: any) => String(c.id || `cp_${Date.now()}_${String(c.code).trim().toUpperCase()}`));
      if (validCoupons.length > 0) {
        tasks.push(
          prisma
            .$executeRawUnsafe(
              `WITH del_cp AS (
                 DELETE FROM "coupons"
                 WHERE "storeId" = $1
                   AND NOT ("id" = ANY($2::text[]))
                   AND NOT ("code" = ANY($3::text[]))
               )
               INSERT INTO "coupons" (
                 "id", "storeId", "code", "title", "description", "type", "value", "minPurchase", "expirationDate", "isActive"
               )
               SELECT
                 v.id, $1, v.code, v.title, v.description, v.ctype::"CouponType", v.val::numeric(10,2), v.min_p::numeric(10,2), v.exp_date, v.is_act
               FROM unnest(
                 $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::text[], $10::boolean[]
               ) AS v(id, code, title, description, ctype, val, min_p, exp_date, is_act)
               ON CONFLICT ("storeId", "code") DO UPDATE SET
                 "title" = EXCLUDED."title",
                 "description" = EXCLUDED."description",
                 "type" = EXCLUDED."type",
                 "value" = EXCLUDED."value",
                 "minPurchase" = EXCLUDED."minPurchase",
                 "expirationDate" = EXCLUDED."expirationDate",
                 "isActive" = EXCLUDED."isActive"`,
              store.id,
              keepIds,
              validCoupons.map((c: any) => String(c.code).trim().toUpperCase()),
              validCoupons.map((c: any) => c.title || null),
              validCoupons.map((c: any) => c.description || null),
              validCoupons.map((c: any) => (c.type === 'fixed' ? 'fixed' : 'percentage')),
              validCoupons.map((c: any) => Number(c.value) || 0),
              validCoupons.map((c: any) => Number(c.minPurchase) || 0),
              validCoupons.map((c: any) => c.expirationDate || null),
              validCoupons.map((c: any) => c.isActive ?? true)
            )
            .catch((e: any) => console.warn('Error bulk upserting coupons:', e?.message))
        );
      } else {
        tasks.push(
          prisma.coupon.deleteMany({ where: { storeId: store.id } }).catch(() => {})
        );
      }
    }

    // Horarios de atención (1 sola sentencia SQL CTE para los 7 días + franjas horarias)
    if (updatedSettings.businessHoursSchedule && Array.isArray(updatedSettings.businessHoursSchedule) && hasDatabase) {
      const incomingByDay = new Map<string, any>();
      for (const s of updatedSettings.businessHoursSchedule) {
        if (!s || !s.day) continue;
        const dayKey = s.day === 'Miércoles' ? 'Miercoles' : s.day === 'Sábado' ? 'Sabado' : String(s.day);
        if (!incomingByDay.has(dayKey)) incomingByDay.set(dayKey, s);
      }

      const schedIds: string[] = [];
      const schedDays: string[] = [];
      const schedModes: string[] = [];
      const trIds: string[] = [];
      const trDays: string[] = [];
      const trOpens: string[] = [];
      const trCloses: string[] = [];
      const nowStamp = Date.now();

      for (const dayKey of ALL_DB_DAYS) {
        const s = incomingByDay.get(dayKey);
        const modeDb =
          !s ? 'abierto_24h' : s.mode === 'cerrado' ? 'cerrado' : s.mode === 'con-horarios' || s.mode === 'con_horarios' ? 'con_horarios' : 'abierto_24h';
        schedIds.push(globalThis.crypto.randomUUID());
        schedDays.push(dayKey);
        schedModes.push(modeDb);
        if (modeDb === 'con_horarios' && Array.isArray(s?.ranges)) {
          s.ranges.forEach((r: any, idx: number) => {
            trIds.push(r.id || `tr_${nowStamp}_${dayKey}_${idx}_${Math.random().toString(36).slice(2, 6)}`);
            trDays.push(dayKey);
            trOpens.push(String(r.open || '09:00'));
            trCloses.push(String(r.close || '18:00'));
          });
        }
      }

      tasks.push(
        prisma.$executeRawUnsafe(
          `WITH ds AS (
             INSERT INTO "day_schedules" ("id", "storeId", "day", "mode")
             SELECT v.id, $1, v.day::"DayOfWeek", v.mode::"DayScheduleMode"
             FROM unnest($2::text[], $3::text[], $4::text[]) AS v(id, day, mode)
             ON CONFLICT ("storeId", "day") DO UPDATE SET "mode" = EXCLUDED."mode"
             RETURNING "id", "day"::text AS "day", "mode"::text AS "mode"
           ),
           del_tr AS (
             DELETE FROM "time_ranges" tr
             USING ds
             WHERE tr."scheduleId" = ds."id"
           )
           INSERT INTO "time_ranges" ("id", "scheduleId", "open", "close")
           SELECT r.id, ds."id", r.open, r.close
           FROM unnest($5::text[], $6::text[], $7::text[], $8::text[]) AS r(id, day, open, close)
           JOIN ds ON ds."day" = r.day AND ds."mode" = 'con_horarios'`,
          store.id,
          schedIds,
          schedDays,
          schedModes,
          trIds,
          trDays,
          trOpens,
          trCloses
        )
      );
    }

    // Zonas de envío y plazos normalizadas (Envíos y plazos)
    if (updatedSettings.shippingZones !== undefined && Array.isArray(updatedSettings.shippingZones) && hasDatabase) {
      tasks.push(
        (async () => {
          const validTemplates = new Set(['motorizado', 'shalom', 'olva', 'recojo_tienda', 'personalizado']);
          const validCostModes = new Set(['gratis', 'fijo', 'rango', 'transportista']);
          const rawZones = updatedSettings.shippingZones as any[];

          await prisma.$transaction(async (tx) => {
            // Verificar IDs ya existentes en otras tiendas para evitar colisiones de PK global
            const candidateZoneIds = rawZones.map((z) => String(z?.id || '').trim()).filter(Boolean);
            const collidingZones = candidateZoneIds.length
              ? await tx.shippingZone.findMany({
                  where: { id: { in: candidateZoneIds }, storeId: { not: store.id } },
                  select: { id: true },
                })
              : [];
            const badZoneIds = new Set(collidingZones.map((z) => z.id));

            const candidateDtIds = rawZones
              .flatMap((z) => (Array.isArray(z?.deliveryTypes) ? z.deliveryTypes : []))
              .map((dt) => String(dt?.id || '').trim())
              .filter(Boolean);
            const collidingDts = candidateDtIds.length
              ? await tx.shippingDeliveryType.findMany({
                  where: { id: { in: candidateDtIds }, zone: { storeId: { not: store.id } } },
                  select: { id: true },
                })
              : [];
            const badDtIds = new Set(collidingDts.map((dt) => dt.id));

            // Reemplazo limpio por storeId garantizando orden, cascadas y CERO huérfanos
            await tx.shippingZone.deleteMany({ where: { storeId: store.id } });

            for (let zIdx = 0; zIdx < rawZones.length; zIdx++) {
              const z = rawZones[zIdx];
              if (!z) continue;
              const rawZoneId = String(z.id || '').trim();
              const zoneId =
                rawZoneId && !badZoneIds.has(rawZoneId)
                  ? rawZoneId
                  : `${store.id}_${rawZoneId || globalThis.crypto.randomUUID()}`;

              await tx.shippingZone.create({
                data: {
                  id: zoneId,
                  storeId: store.id,
                  name: String(z.name || 'Zona').trim() || 'Zona',
                  isActive: z.isActive !== false,
                  regions: Array.isArray(z.regions) ? z.regions.map((r: any) => String(r)) : [],
                  sortOrder: zIdx,
                },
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

                const template = validTemplates.has(String(dt.template || ''))
                  ? String(dt.template)
                  : 'personalizado';
                const costMode = validCostModes.has(String(dt.costMode || ''))
                  ? String(dt.costMode)
                  : 'fijo';

                await tx.shippingDeliveryType.create({
                  data: {
                    id: dtId,
                    zoneId,
                    template: template as any,
                    customName: dt.customName ? String(dt.customName) : null,
                    isReady: Boolean(dt.isReady),
                    costMode: costMode as any,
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
                  },
                });

                const schedules = Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : [];
                if (schedules.length > 0) {
                  await tx.shippingSchedulePromise.createMany({
                    data: schedules.map((sp: any, spIdx: number) => ({
                      id: `${dtId}_sp_${spIdx}_${globalThis.crypto.randomUUID().slice(0, 8)}`,
                      deliveryTypeId: dtId,
                      from: String(sp?.from || '00:00'),
                      to: String(sp?.to || '00:00'),
                      promise: String(sp?.promise || ''),
                      sortOrder: spIdx,
                    })),
                  });
                }

                const pickupHours = Array.isArray(dt.pickupHours) ? dt.pickupHours : [];
                for (let phIdx = 0; phIdx < pickupHours.length; phIdx++) {
                  const ph = pickupHours[phIdx];
                  if (!ph?.day) continue;
                  const phRow = await tx.shippingPickupDaySchedule.create({
                    data: {
                      deliveryTypeId: dtId,
                      day: String(ph.day),
                      isOpen: ph.isOpen !== false,
                      sortOrder: phIdx,
                    },
                  });
                  const slots = Array.isArray(ph.slots) ? ph.slots : [];
                  if (slots.length > 0) {
                    await tx.shippingPickupTimeSlot.createMany({
                      data: slots.map((sl: any, sIdx: number) => ({
                        pickupDayId: phRow.id,
                        open: String(sl?.open || '09:00'),
                        close: String(sl?.close || '18:00'),
                        sortOrder: sIdx,
                      })),
                    });
                  }
                }
              }
            }
          });
        })().catch((e: any) => console.warn('Error saving normalized shipping_zones:', e?.message))
      );
    }

    // Configuración normalizada de pagos y métodos manuales (MetodosDePagoView)
    let removedPaymentQrUrls: string[] = [];
    if (updatedSettings.paymentConfig !== undefined && updatedSettings.paymentConfig && typeof updatedSettings.paymentConfig === 'object' && hasDatabase) {
      tasks.push(
        (async () => {
          const pc = updatedSettings.paymentConfig as any;
          const validTimings = new Set(['al_confirmar', 'antes_enviar', 'contraentrega']);
          const paymentTiming = validTimings.has(String(pc.paymentTiming || ''))
            ? String(pc.paymentTiming)
            : 'al_confirmar';
          const nextQrImages = Array.isArray(pc.qrImages)
            ? pc.qrImages.map((u: any) => String(u || '').trim()).filter((u: string) => Boolean(u) && !u.startsWith('blob:') && !u.startsWith('data:'))
            : [];

          const prevConfig = await prisma.storePaymentConfig.findUnique({
            where: { storeId: store.id },
            select: { qrImages: true },
          });
          if (prevConfig?.qrImages?.length) {
            const nextQrSet = new Set(nextQrImages);
            removedPaymentQrUrls = prevConfig.qrImages.filter((u) => u && !nextQrSet.has(u.trim()));
          }

          await prisma.$transaction(async (tx) => {
            const upsertedCfg = await tx.storePaymentConfig.upsert({
              where: { storeId: store.id },
              update: {
                onlinePaymentEnabled: Boolean(pc.onlinePaymentEnabled),
                mercadoPagoConnected: Boolean(pc.mercadoPagoConnected),
                mercadoPagoAccountLabel: String(pc.mercadoPagoAccountLabel || ''),
                mercadoPagoConnectedAt: pc.mercadoPagoConnectedAt ? String(pc.mercadoPagoConnectedAt) : null,
                paymentTiming: paymentTiming as any,
                qrAttachmentEnabled: Boolean(pc.qrAttachmentEnabled),
                qrImages: nextQrImages,
                notifyNewReceipts: Boolean(pc.notifyNewReceipts),
                notifyBuyerRejection: pc.notifyBuyerRejection !== undefined ? Boolean(pc.notifyBuyerRejection) : true,
              },
              create: {
                id: `paycfg_${store.id}`,
                storeId: store.id,
                onlinePaymentEnabled: Boolean(pc.onlinePaymentEnabled),
                mercadoPagoConnected: Boolean(pc.mercadoPagoConnected),
                mercadoPagoAccountLabel: String(pc.mercadoPagoAccountLabel || ''),
                mercadoPagoConnectedAt: pc.mercadoPagoConnectedAt ? String(pc.mercadoPagoConnectedAt) : null,
                paymentTiming: paymentTiming as any,
                qrAttachmentEnabled: Boolean(pc.qrAttachmentEnabled),
                qrImages: nextQrImages,
                notifyNewReceipts: Boolean(pc.notifyNewReceipts),
                notifyBuyerRejection: pc.notifyBuyerRejection !== undefined ? Boolean(pc.notifyBuyerRejection) : true,
              },
            });

            if (Array.isArray(pc.manualMethods)) {
              const rawMethods = pc.manualMethods as any[];
              const candidateMethodIds = rawMethods.map((m) => String(m?.id || '').trim()).filter(Boolean);
              const collidingMethods = candidateMethodIds.length
                ? await tx.storeManualPaymentMethod.findMany({
                    where: { id: { in: candidateMethodIds }, storeId: { not: store.id } },
                    select: { id: true },
                  })
                : [];
              const badMethodIds = new Set(collidingMethods.map((m) => m.id));

              await tx.storeManualPaymentMethod.deleteMany({ where: { storeId: store.id } });
              if (rawMethods.length > 0) {
                await tx.storeManualPaymentMethod.createMany({
                  data: rawMethods.map((m: any, mIdx: number) => {
                    const rawId = String(m?.id || '').trim();
                    const methodId =
                      rawId && !badMethodIds.has(rawId)
                        ? rawId
                        : `${store.id}_${rawId || globalThis.crypto.randomUUID()}`;
                    return {
                      id: methodId,
                      storeId: store.id,
                      paymentConfigId: upsertedCfg.id,
                      name: String(m?.name || 'Método de pago').trim() || 'Método de pago',
                      instructions: String(m?.instructions || ''),
                      category: String(m?.category || 'Otro').trim() || 'Otro',
                      isActive: m?.isActive !== false,
                      sortOrder: mIdx,
                    };
                  }),
                });
              }
              // Mantener sincronizada la tabla heredada store_payment_methods para evitar desfases
              if (!updatedSettings.paymentMethods) {
                const activeYapePlin = rawMethods.some((m: any) => m?.isActive !== false && (/yape|plin/i.test(String(m?.name || '')) || m?.category === 'Billetera digital'));
                const activeCash = rawMethods.some((m: any) => m?.isActive !== false && (/efectivo|cash/i.test(String(m?.name || '')) || m?.category === 'Efectivo'));
                const activeTransfer = rawMethods.some((m: any) => m?.isActive !== false && (/transfer|bcp|bbva|interbank|scotiabank|banco/i.test(String(m?.name || '')) || m?.category === 'Transferencia bancaria'));
                const activeCoord = rawMethods.some((m: any) => m?.isActive !== false && /coordinar/i.test(String(m?.name || '')));
                const syncKeys: Array<{ key: string; name: string; active: boolean }> = [
                  { key: 'yapePlin', name: 'Yape / Plin', active: activeYapePlin },
                  { key: 'cash', name: 'Efectivo', active: activeCash },
                  { key: 'transfer', name: 'Transferencia', active: activeTransfer },
                  { key: 'coordinate', name: 'A coordinar', active: activeCoord },
                ];
                for (const sk of syncKeys) {
                  await tx.storePaymentMethod.upsert({
                    where: { storeId_methodKey: { storeId: store.id, methodKey: sk.key } },
                    update: { isActive: sk.active },
                    create: {
                      id: `${store.id}_pm_${sk.key}`,
                      storeId: store.id,
                      methodKey: sk.key,
                      name: sk.name,
                      isActive: sk.active,
                    },
                  });
                }
              }
            }
          });
        })().catch((e: any) => console.warn('Error saving normalized payment config:', e?.message))
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }

    if (removedPaymentQrUrls.length > 0) {
      await deleteUnreferencedMediaUrls(removedPaymentQrUrls).catch(() => {});
    }

    if (previousStoreMedia) {
      const replacedStoreUrls: string[] = [];
      if (updatedSettings.logoUrl !== undefined && previousStoreMedia.logoUrl && previousStoreMedia.logoUrl.trim() !== (storeUpdateData.logoUrl || '')) {
        replacedStoreUrls.push(previousStoreMedia.logoUrl);
      }
      if (updatedSettings.bannerUrl !== undefined && previousStoreMedia.bannerUrl && previousStoreMedia.bannerUrl.trim() !== (storeUpdateData.bannerUrl || '')) {
        replacedStoreUrls.push(previousStoreMedia.bannerUrl);
      }
      if (updatedSettings.mobileBannerUrl !== undefined && previousStoreMedia.mobileBannerUrl && previousStoreMedia.mobileBannerUrl.trim() !== (storeUpdateData.mobileBannerUrl || '')) {
        replacedStoreUrls.push(previousStoreMedia.mobileBannerUrl);
      }
      if (replacedStoreUrls.length > 0) {
        await deleteUnreferencedMediaUrls(replacedStoreUrls).catch(() => {});
      }
    }

    if (storeUpdateData.username !== undefined || storeUpdateData.isDisabled !== undefined || storeUpdateData.disabledReason !== undefined) {
      invalidateStoreLookupCache(cleanSlug);
      invalidateStoreLookupCache(store.id);
      if (targetUsername) invalidateStoreLookupCache(targetUsername);
    }

    return res.json({
      success: true,
      newUsername: targetUsername,
      ...(storeUpdateData.isDisabled !== undefined ? { isDisabled: storeUpdateData.isDisabled } : {}),
      ...(storeUpdateData.disabledReason !== undefined ? { disabledReason: storeUpdateData.disabledReason || '' } : {}),
    });
  } catch (err: any) {
    console.error('Error in /api/store/settings:', err);
    const status = err?.statusCode || 500;
    return res.status(status).json({ success: false, error: err?.message || 'Error al actualizar configuración' });
  }
});

// Integración Shalom Pro (Conectar / Desconectar)
app.post('/api/store/integrations/shalom', async (req, res) => {
  try {
    const { storeSlug, action, accountUser, password, originAgency } = req.body || {};
    if (!storeSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }
    const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    if (action === 'disconnect') {
      await prisma.storeShippingIntegration.upsert({
        where: { storeId_provider: { storeId: store.id, provider: 'shalom' } },
        update: {
          isConnected: false,
          accountUser: null,
          originAgency: null,
          connectedAt: null,
          config: {},
        },
        create: {
          storeId: store.id,
          provider: 'shalom',
          isConnected: false,
          config: {},
        },
      });
      return res.json({
        success: true,
        integration: { isConnected: false, accountUser: '', originAgency: '', connectedAt: null },
      });
    }

    const cleanUser = String(accountUser || '').trim();
    const cleanPass = String(password || '');
    if (!cleanUser) {
      return res.status(400).json({ success: false, error: 'Ingresa tu usuario o correo de Shalom Pro.' });
    }
    if (cleanPass.length < 4) {
      return res.status(400).json({ success: false, error: 'Ingresa tu contraseña de Shalom Pro.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(cleanPass, salt, 32).toString('hex');
    const now = new Date();

    await prisma.storeShippingIntegration.upsert({
      where: { storeId_provider: { storeId: store.id, provider: 'shalom' } },
      update: {
        isConnected: true,
        accountUser: cleanUser,
        originAgency: originAgency ? String(originAgency).trim() : null,
        connectedAt: now,
        config: { passwordHash: `${salt}:${derived}` },
      },
      create: {
        storeId: store.id,
        provider: 'shalom',
        isConnected: true,
        accountUser: cleanUser,
        originAgency: originAgency ? String(originAgency).trim() : null,
        connectedAt: now,
        config: { passwordHash: `${salt}:${derived}` },
      },
    });

    return res.json({
      success: true,
      integration: {
        isConnected: true,
        accountUser: cleanUser,
        originAgency: originAgency ? String(originAgency).trim() : '',
        connectedAt: now.toISOString(),
      },
    });
  } catch (err: any) {
    console.error('Error in /api/store/integrations/shalom:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error conectando con Shalom Pro' });
  }
});

// CAJA POS: Guardar configuración compartida de campos del pedido ("Vale para todos en esta tienda")
app.patch('/api/caja/settings', async (req, res) => {
  try {
    const { storeSlug, nombre, correo, observacion, cajaAskName, cajaAskEmail, cajaAskNote } = req.body || {};
    if (!storeSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }
    const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    const updateData: any = {};
    const nextName = cajaAskName !== undefined ? cajaAskName : nombre;
    const nextEmail = cajaAskEmail !== undefined ? cajaAskEmail : correo;
    const nextNote = cajaAskNote !== undefined ? cajaAskNote : observacion;
    if (nextName !== undefined) updateData.cajaAskName = Boolean(nextName);
    if (nextEmail !== undefined) updateData.cajaAskEmail = Boolean(nextEmail);
    if (nextNote !== undefined) updateData.cajaAskNote = Boolean(nextNote);

    const updated = await prisma.store.update({
      where: { id: store.id },
      data: updateData,
      select: { id: true, cajaAskName: true, cajaAskEmail: true, cajaAskNote: true },
    });

    return res.json({
      success: true,
      cajaFields: {
        nombre: updated.cajaAskName,
        correo: updated.cajaAskEmail,
        observacion: updated.cajaAskNote,
      },
    });
  } catch (err: any) {
    console.error('Error in PATCH /api/caja/settings:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar campos de Caja' });
  }
});

// CAJA POS: Listar clientes persistidos de la tienda
app.get('/api/caja/customers', async (req, res) => {
  try {
    const rawSlug = String(req.query.storeSlug || '');
    if (!rawSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    const customers = await prisma.storeCustomer.findMany({
      where: { storeId: store.id },
      orderBy: [{ ordersCount: 'desc' }, { updatedAt: 'desc' }],
      take: 500,
    });

    return res.json({
      success: true,
      customers: customers.map((c: any) => ({
        ...c,
        totalSpent: Number(c.totalSpent || 0),
      })),
    });
  } catch (err: any) {
    console.error('Error in GET /api/caja/customers:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error cargando clientes' });
  }
});

// CAJA POS: Crear o actualizar cliente en la base de datos
app.post('/api/caja/customers', async (req, res) => {
  try {
    const { storeSlug, name, phone, countryCode, email, docType, docNumber, notes } = req.body || {};
    if (!storeSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const cleanDial = String(countryCode || '+51').trim() || '+51';
    if (!cleanName && !cleanPhone) {
      return res.status(400).json({ success: false, error: 'Ingresa un nombre o teléfono para guardar el cliente.' });
    }

    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    let existing: any = null;
    if (cleanPhone) {
      existing = await prisma.storeCustomer.findFirst({
        where: { storeId: store.id, phone: cleanPhone },
      });
    } else if (cleanName) {
      existing = await prisma.storeCustomer.findFirst({
        where: {
          storeId: store.id,
          phone: '',
          name: { equals: cleanName, mode: 'insensitive' },
        },
      });
    }

    const saved = existing
      ? await prisma.storeCustomer.update({
          where: { id: existing.id },
          data: {
            name: cleanName || existing.name,
            countryCode: cleanDial || existing.countryCode,
            ...(email !== undefined ? { email: email ? String(email).trim() : null } : {}),
            ...(docType !== undefined ? { docType: docType ? String(docType).trim() : null } : {}),
            ...(docNumber !== undefined ? { docNumber: docNumber ? String(docNumber).trim() : null } : {}),
            ...(notes !== undefined ? { notes: notes ? String(notes).trim() : null } : {}),
          },
        })
      : await prisma.storeCustomer.create({
          data: {
            storeId: store.id,
            name: cleanName || cleanPhone,
            phone: cleanPhone,
            countryCode: cleanDial,
            email: email ? String(email).trim() : null,
            docType: docType ? String(docType).trim() : null,
            docNumber: docNumber ? String(docNumber).trim() : null,
            notes: notes ? String(notes).trim() : null,
          },
        });

    return res.status(existing ? 200 : 201).json({
      success: true,
      customer: {
        ...saved,
        totalSpent: Number((saved as any).totalSpent || 0),
      },
    });
  } catch (err: any) {
    console.error('Error in POST /api/caja/customers:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error guardando cliente' });
  }
});

// Helpers normalizados para etapas y condiciones de pago de Pedidos
type ServerWorkflowStage =
  | 'en_validacion'
  | 'en_preparacion'
  | 'listo_para_envio'
  | 'enviado'
  | 'entregado'
  | 'finalizado'
  | 'rechazado'
  | 'cancelado';

type ServerPaymentCondition = 'pendiente' | 'parcial' | 'completo' | 'por_validar' | 'contra_entrega';

const VALID_WORKFLOW_STAGES = new Set<ServerWorkflowStage>([
  'en_validacion',
  'en_preparacion',
  'listo_para_envio',
  'enviado',
  'entregado',
  'finalizado',
  'rechazado',
  'cancelado',
]);

const VALID_PAYMENT_CONDITIONS = new Set<ServerPaymentCondition>([
  'pendiente',
  'parcial',
  'completo',
  'por_validar',
  'contra_entrega',
]);

const STAGE_LABELS_ES: Record<ServerWorkflowStage, string> = {
  en_validacion: 'En validación',
  en_preparacion: 'En preparación',
  listo_para_envio: 'Listo para envío',
  enviado: 'Enviado',
  entregado: 'Entregado',
  finalizado: 'Finalizado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

function mapStageToDbStatus(stage: ServerWorkflowStage, paymentCondition?: string | null): string {
  switch (stage) {
    case 'en_validacion':
      return 'Pendiente';
    case 'en_preparacion':
    case 'listo_para_envio':
      return paymentCondition === 'completo' ? 'Cobrado' : 'Confirmado';
    case 'enviado':
      return 'Enviado';
    case 'entregado':
    case 'finalizado':
      return 'Entregado';
    case 'rechazado':
      return 'Rechazado';
    case 'cancelado':
      return 'Cancelado';
    default:
      return 'Pendiente';
  }
}

function mapDbStatusToDefaultStage(status: string): ServerWorkflowStage {
  switch (status) {
    case 'Pendiente':
      return 'en_validacion';
    case 'Confirmado':
    case 'Cobrado':
      return 'en_preparacion';
    case 'Enviado':
      return 'enviado';
    case 'Entregado':
      return 'entregado';
    case 'Rechazado':
      return 'rechazado';
    case 'Cancelado':
      return 'cancelado';
    case 'Historico':
    case 'Histórico':
      return 'finalizado';
    default:
      return 'en_validacion';
  }
}

async function generateNextStoreOrderNumber(storeId: string): Promise<string> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ maxnum: string | null }>>(
      `SELECT COALESCE(MAX(CASE WHEN "orderNumber" ~ '^\\d+$' THEN "orderNumber"::bigint ELSE 0 END), 0)::text AS maxnum
       FROM "orders" WHERE "storeId" = $1`,
      storeId
    );
    const maxNum = Number(rows?.[0]?.maxnum || 0);
    return String(Math.max(177500, maxNum) + 1);
  } catch {
    return String(Math.floor(177500 + Math.random() * 80000));
  }
}

function serializeFullOrder(order: any) {
  if (!order) return null;
  return {
    id: order.id,
    storeId: order.storeId,
    orderNumber: order.orderNumber || order.id,
    amount: Number(order.amount || 0),
    currency: order.currency || 'PEN',
    status: order.status === 'Historico' ? 'Histórico' : order.status,
    workflowStage: order.workflowStage || mapDbStatusToDefaultStage(order.status),
    paymentCondition: order.paymentCondition || 'pendiente',
    pendingPaymentAmount: order.pendingPaymentAmount != null ? Number(order.pendingPaymentAmount) : null,
    paidAmount: order.paidAmount != null ? Number(order.paidAmount) : null,
    salesChannel: order.salesChannel || 'Página web',
    orderOrigin: order.orderOrigin || 'Catálogo web',
    isTestOrder: Boolean(order.isTestOrder),
    customerId: order.customerId || undefined,
    customerName: order.customerName || undefined,
    customerPhone: order.customerPhone || undefined,
    customerEmail: order.customerEmail || undefined,
    customerDocType: order.customerDocType || undefined,
    customerDocNumber: order.customerDocNumber || undefined,
    paymentMethod: order.paymentMethod || undefined,
    deliveryMethod: order.deliveryMethod || undefined,
    shippingCarrier: order.shippingCarrier || undefined,
    shippingCost: Number(order.shippingCost || 0),
    trackingCode: order.trackingCode || undefined,
    trackingStatus: order.trackingStatus || undefined,
    trackingUrl: order.trackingUrl || undefined,
    shippingAddress: order.shippingAddress || undefined,
    shippingDistrict: order.shippingDistrict || undefined,
    shippingCity: order.shippingCity || undefined,
    shippingRegion: order.shippingRegion || undefined,
    deliveryInstructions: order.deliveryInstructions || undefined,
    billingType: order.billingType || undefined,
    billingCountry: order.billingCountry || 'Perú',
    billingName: order.billingName || undefined,
    billingDocType: order.billingDocType || undefined,
    billingDocNumber: order.billingDocNumber || undefined,
    promotionId: order.promotionId || undefined,
    promotionName: order.promotionName || undefined,
    discountAmount: Number(order.discountAmount || 0),
    rejectionReason: order.rejectionReason || undefined,
    rejectionComment: order.rejectionComment || undefined,
    notes: order.notes || undefined,
    additionalFieldValues: order.additionalFieldValues || undefined,
    stockCommitted: Boolean(order.stockCommitted),
    chatbotConversationId: order.chatbotConversationId || undefined,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: (order.items || []).map((it: any) => ({
      id: it.id,
      orderId: it.orderId,
      name: it.name,
      price: Number(it.price || 0),
      quantity: it.quantity || 1,
      productId: it.productId || null,
      imageUrl: it.imageUrl || it.product?.images?.[0] || null,
      variantOptionIds: it.variantOptionIds || [],
    })),
    history: (order.history || []).map((h: any) => ({
      id: h.id,
      orderId: h.orderId,
      action: h.action,
      fromStage: h.fromStage || undefined,
      toStage: h.toStage || undefined,
      title: h.title,
      details: h.details || undefined,
      actor: h.actor || 'Tienda',
      createdAt: h.createdAt,
    })),
  };
}

// AJAX API: Cambio rápido de estado y/o etapa normalizada de pedido con bitácora persistente
app.post('/api/orders/status', async (req, res) => {
  try {
    const {
      orderId,
      status,
      workflowStage: rawWorkflowStage,
      rejectionReason,
      rejectionComment,
      actor,
    } = req.body;
    if (!orderId || (!status && !rawWorkflowStage)) {
      return res.status(400).json({ success: false, error: 'Falta orderId o status/workflowStage' });
    }

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const existing = await prisma.order.findUnique({
      where: { id: String(orderId) },
      include: {
        store: { select: { userId: true, isDisabled: true, disabledReason: true } },
      },
    });
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
    }
    if (!isStoreOwnerOrAdmin(auth, existing.store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(existing.store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }
    if (existing.workflowStage === 'finalizado') {
      return res.status(400).json({
        success: false,
        error: 'Un pedido finalizado es de solo vista y no se puede editar.',
      });
    }

    let nextStage: ServerWorkflowStage = VALID_WORKFLOW_STAGES.has(rawWorkflowStage)
      ? rawWorkflowStage
      : (existing.workflowStage as ServerWorkflowStage);

    let cleanStatus = '';
    if (status) {
      const normalizedStatus = status === 'Histórico' ? 'Historico' : status === 'Cobrados' ? 'Cobrado' : String(status).trim();
      const validStatuses = new Set(['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado', 'Historico']);
      cleanStatus = validStatuses.has(normalizedStatus) ? normalizedStatus : '';
      if (!cleanStatus) {
        return res.status(400).json({ success: false, error: 'Estado de pedido inválido' });
      }
      if (!VALID_WORKFLOW_STAGES.has(rawWorkflowStage)) {
        if (cleanStatus === 'Pendiente') nextStage = 'en_validacion';
        else if (cleanStatus === 'Confirmado' || cleanStatus === 'Cobrado') {
          nextStage = existing.workflowStage === 'listo_para_envio' ? 'listo_para_envio' : 'en_preparacion';
        } else if (cleanStatus === 'Enviado') nextStage = 'enviado';
        else if (cleanStatus === 'Entregado') {
          nextStage = 'entregado';
        } else if (cleanStatus === 'Rechazado') nextStage = 'rechazado';
        else if (cleanStatus === 'Cancelado') nextStage = 'cancelado';
        else if (cleanStatus === 'Historico') nextStage = 'finalizado';
      }
    } else {
      cleanStatus = mapStageToDbStatus(nextStage, existing.paymentCondition);
    }

    const prevStage = (existing.workflowStage as ServerWorkflowStage) || mapDbStatusToDefaultStage(existing.status);
    const cleanReason = typeof rejectionReason === 'string' && rejectionReason.trim() ? rejectionReason.trim() : undefined;
    const cleanComment = typeof rejectionComment === 'string' && rejectionComment.trim() ? rejectionComment.trim() : undefined;

    const historyTitle =
      nextStage === 'rechazado'
        ? `Pedido rechazado${cleanReason ? `: ${cleanReason}` : ''}`
        : nextStage === 'cancelado'
          ? `Pedido cancelado${cleanReason ? `: ${cleanReason}` : ''}`
          : `Estado actualizado a ${STAGE_LABELS_ES[nextStage] || cleanStatus}`;
    const historyDetails =
      cleanComment ||
      (prevStage !== nextStage
        ? `${STAGE_LABELS_ES[prevStage] || existing.status} → ${STAGE_LABELS_ES[nextStage] || cleanStatus}`
        : `Estado: ${cleanStatus}`);

    const updated = await prisma.order.update({
      where: { id: existing.id },
      data: {
        status: cleanStatus as any,
        workflowStage: nextStage as any,
        ...(cleanReason ? { rejectionReason: cleanReason } : {}),
        ...(cleanComment ? { rejectionComment: cleanComment } : {}),
        history: {
          create: {
            action: nextStage === 'rechazado' ? 'rejected' : nextStage === 'cancelado' ? 'cancelled' : 'status_changed',
            fromStage: prevStage,
            toStage: nextStage,
            title: historyTitle,
            details: historyDetails,
            actor: typeof actor === 'string' && actor.trim() ? actor.trim() : 'Tienda',
          },
        },
      },
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' } },
      },
    });

    void chatbotModule.notifyOrderStatusChangeToWhatsapp(updated.id, cleanStatus);
    return res.json({ success: true, order: serializeFullOrder(updated) });
  } catch (err: any) {
    console.error('Error updating order status:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar pedido' });
  }
});

// AJAX API: Actualización masiva de pedidos seleccionados (mover etapa, confirmar o rechazar varios)
app.post('/api/orders/bulk-status', async (req, res) => {
  try {
    const { orderIds, status, workflowStage: rawWorkflowStage, rejectionReason, rejectionComment } = req.body || {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, error: 'Selecciona al menos un pedido' });
    }
    const cleanIds = Array.from(new Set(orderIds.map((id: any) => String(id).trim()).filter(Boolean))).slice(0, 100);

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const targetOrders = await prisma.order.findMany({
      where: { id: { in: cleanIds } },
      include: { store: { select: { userId: true, isDisabled: true, disabledReason: true } } },
    });
    if (targetOrders.length === 0) {
      return res.status(404).json({ success: false, error: 'Pedidos no encontrados' });
    }
    for (const o of targetOrders) {
      if (!isStoreOwnerOrAdmin(auth, o.store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado a uno o más pedidos' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(o.store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }
    }

    const nextStage: ServerWorkflowStage | null = VALID_WORKFLOW_STAGES.has(rawWorkflowStage)
      ? rawWorkflowStage
      : null;

    let normalizedBulkStatus = '';
    if (status !== undefined && status !== null && String(status).trim() !== '') {
      const candidate =
        status === 'Histórico' ? 'Historico' : status === 'Cobrados' ? 'Cobrado' : String(status).trim();
      const validStatuses = new Set(['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado', 'Historico']);
      if (!validStatuses.has(candidate)) {
        return res.status(400).json({ success: false, error: 'Estado de pedido inválido' });
      }
      normalizedBulkStatus = candidate;
    }

    if (!nextStage && !normalizedBulkStatus) {
      return res.status(400).json({ success: false, error: 'Debes indicar un estado o etapa válida' });
    }

    const editableOrders = targetOrders.filter((o) => o.workflowStage !== 'finalizado');
    if (editableOrders.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Los pedidos finalizados son de solo vista y no se pueden editar.',
      });
    }

    const updatedOrders: any[] = [];
    for (const o of editableOrders) {
      const resolvedStage: ServerWorkflowStage =
        nextStage || mapDbStatusToDefaultStage(normalizedBulkStatus || o.status);
      const resolvedStatus = normalizedBulkStatus || mapStageToDbStatus(resolvedStage, o.paymentCondition);
      const prevStage = (o.workflowStage as ServerWorkflowStage) || mapDbStatusToDefaultStage(o.status);

      const upd = await prisma.order.update({
        where: { id: o.id },
        data: {
          status: resolvedStatus as any,
          workflowStage: resolvedStage as any,
          ...(typeof rejectionReason === 'string' && rejectionReason.trim() ? { rejectionReason: rejectionReason.trim() } : {}),
          ...(typeof rejectionComment === 'string' && rejectionComment.trim() ? { rejectionComment: rejectionComment.trim() } : {}),
          history: {
            create: {
              action: resolvedStage === 'rechazado' ? 'rejected' : 'status_changed',
              fromStage: prevStage,
              toStage: resolvedStage,
              title: `Actualización masiva: ${STAGE_LABELS_ES[resolvedStage] || resolvedStatus}`,
              details: `${STAGE_LABELS_ES[prevStage] || o.status} → ${STAGE_LABELS_ES[resolvedStage] || resolvedStatus}`,
              actor: 'Tienda',
            },
          },
        },
        include: {
          items: true,
          history: { orderBy: { createdAt: 'desc' } },
        },
      });
      updatedOrders.push(serializeFullOrder(upd));
      void chatbotModule.notifyOrderStatusChangeToWhatsapp(upd.id, resolvedStatus);
    }

    return res.json({ success: true, orders: updatedOrders });
  } catch (err: any) {
    console.error('Error in bulk status update:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error en actualización masiva' });
  }
});

// AJAX API: Edición completa de pedido (pago, productos, envío, promoción, cliente/entrega, facturación)
app.patch('/api/orders/:id', async (req, res) => {
  try {
    const orderId = String(req.params.id || '').trim();
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'Falta ID de pedido' });
    }

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        store: { select: { id: true, userId: true, isDisabled: true, disabledReason: true } },
      },
    });
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
    }
    if (!isStoreOwnerOrAdmin(auth, existing.store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(existing.store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }
    if (existing.workflowStage === 'finalizado') {
      return res.status(400).json({
        success: false,
        error: 'Un pedido finalizado es de solo vista y no se puede editar.',
      });
    }

    const body = req.body || {};
    const updateData: Record<string, any> = {};
    const historyEvents: Array<{
      action: string;
      fromStage?: string | null;
      toStage?: string | null;
      title: string;
      details?: string | null;
    }> = [];

    // 1. Condición de pago y montos pagados / pendientes
    if (body.paymentCondition !== undefined) {
      if (!VALID_PAYMENT_CONDITIONS.has(body.paymentCondition)) {
        return res.status(400).json({ success: false, error: 'Condición de pago inválida' });
      }
      updateData.paymentCondition = body.paymentCondition;
      const condLabelMap: Record<string, string> = {
        pendiente: 'Pendiente',
        parcial: 'Pago parcial',
        completo: 'Pago completo',
        por_validar: 'Pago por validar',
        contra_entrega: 'Contra entrega',
      };
      historyEvents.push({
        action: 'payment_updated',
        title: `Condición de pago: ${condLabelMap[body.paymentCondition] || body.paymentCondition}`,
        details:
          body.paymentCondition === 'parcial' && body.pendingPaymentAmount != null
            ? `Saldo pendiente: S/ ${Number(body.pendingPaymentAmount).toFixed(2)}`
            : null,
      });
    }
    if (body.pendingPaymentAmount !== undefined) {
      updateData.pendingPaymentAmount =
        body.pendingPaymentAmount === null || body.pendingPaymentAmount === ''
          ? null
          : Math.max(0, Number(body.pendingPaymentAmount) || 0);
    }
    if (body.paidAmount !== undefined) {
      updateData.paidAmount =
        body.paidAmount === null || body.paidAmount === ''
          ? null
          : Math.max(0, Number(body.paidAmount) || 0);
    }
    if (body.paymentMethod !== undefined) {
      updateData.paymentMethod = body.paymentMethod ? String(body.paymentMethod).trim() : null;
    }

    // 2. Campos simples de cliente, entrega, facturación, canal, prueba y notas
    const strFields = [
      'customerName',
      'customerPhone',
      'customerEmail',
      'customerDocType',
      'customerDocNumber',
      'deliveryMethod',
      'shippingCarrier',
      'trackingCode',
      'trackingStatus',
      'trackingUrl',
      'shippingAddress',
      'shippingDistrict',
      'shippingCity',
      'shippingRegion',
      'deliveryInstructions',
      'billingType',
      'billingCountry',
      'billingName',
      'billingDocType',
      'billingDocNumber',
      'salesChannel',
      'orderOrigin',
      'promotionId',
      'promotionName',
      'notes',
    ] as const;

    let customerOrDeliveryEdited = false;
    let shippingCarrierEdited = false;
    for (const f of strFields) {
      if (body[f] !== undefined) {
        updateData[f] = body[f] === null || String(body[f]).trim() === '' ? null : String(body[f]).trim();
        if (['customerName', 'customerPhone', 'customerEmail', 'customerDocType', 'customerDocNumber', 'shippingAddress', 'shippingDistrict', 'shippingCity', 'shippingRegion', 'deliveryInstructions'].includes(f)) {
          customerOrDeliveryEdited = true;
        }
        if (['deliveryMethod', 'shippingCarrier', 'trackingCode'].includes(f)) {
          shippingCarrierEdited = true;
        }
      }
    }
    if (body.isTestOrder !== undefined) {
      updateData.isTestOrder = Boolean(body.isTestOrder);
    }
    if (customerOrDeliveryEdited) {
      historyEvents.push({
        action: 'customer_updated',
        title: 'Datos de cliente y entrega actualizados',
        details: updateData.shippingAddress || updateData.customerName || null,
      });
    }
    if (shippingCarrierEdited) {
      historyEvents.push({
        action: 'shipping_updated',
        title: `Envío actualizado: ${updateData.shippingCarrier || updateData.deliveryMethod || 'Sin definir'}`,
        details: updateData.trackingCode ? `Tracking: ${updateData.trackingCode}` : null,
      });
    }

    // 3. Costo de envío, descuento de promoción y recálculo de items si se enviaron
    const nextShippingCost =
      body.shippingCost !== undefined ? Math.max(0, Number(body.shippingCost) || 0) : Number(existing.shippingCost || 0);
    const nextDiscountAmount =
      body.discountAmount !== undefined ? Math.max(0, Number(body.discountAmount) || 0) : Number(existing.discountAmount || 0);

    if (updateData.promotionId) {
      const validPromo = await prisma.promotion.findFirst({
        where: { id: String(updateData.promotionId), storeId: existing.storeId },
        select: { id: true, name: true },
      });
      if (!validPromo) {
        updateData.promotionId = null;
      } else if (body.promotionName === undefined && !existing.promotionName) {
        updateData.promotionName = validPromo.name;
      }
    }
    if (body.shippingCost !== undefined) {
      updateData.shippingCost = nextShippingCost;
    }
    if (body.discountAmount !== undefined) {
      updateData.discountAmount = nextDiscountAmount;
    }
    if (body.promotionName !== undefined && body.promotionName) {
      historyEvents.push({
        action: 'promotion_applied',
        title: `Promoción aplicada: ${String(body.promotionName)}`,
        details: nextDiscountAmount > 0 ? `Descuento S/ ${nextDiscountAmount.toFixed(2)}` : null,
      });
    }

    let replacementItems: Array<{
      name: string;
      price: number;
      quantity: number;
      productId: string | null;
      imageUrl: string | null;
      variantOptionIds: string[];
    }> | null = null;

    if (Array.isArray(body.items)) {
      if (body.items.length === 0) {
        return res.status(400).json({ success: false, error: 'Un pedido necesita al menos un producto.' });
      }
      const pIds: string[] = Array.from(
        new Set<string>(body.items.map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : '')).filter(Boolean))
      );
      const dbProds = pIds.length
        ? await prisma.product.findMany({ where: { id: { in: pIds }, storeId: existing.storeId }, select: { id: true, images: true } })
        : [];
      const imgMap = new Map<string, string | null>();
      for (const p of dbProds) {
        imgMap.set(p.id, Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null);
      }

      const builtItems = body.items.map((it: any) => {
        const pid = it.productId ? String(it.productId).trim() : null;
        return {
          name: String(it.name || 'Producto').trim(),
          price: Math.max(0, Number(it.price) || 0),
          quantity: Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1)),
          productId: pid,
          imageUrl: it.imageUrl ? String(it.imageUrl) : (pid ? imgMap.get(pid) || null : null),
          variantOptionIds: Array.isArray(it.variantOptionIds) ? it.variantOptionIds.map(String) : [],
        };
      });
      replacementItems = builtItems;

      const itemsSubtotal = builtItems.reduce((sum: number, it: { price: number; quantity: number }) => sum + it.price * it.quantity, 0);
      updateData.amount = Math.max(0, Number((itemsSubtotal - nextDiscountAmount + nextShippingCost).toFixed(2)));
      historyEvents.push({
        action: 'items_updated',
        title: 'Productos y envío editados',
        details: `${builtItems.reduce((s: number, i: { quantity: number }) => s + i.quantity, 0)} unidad(es) · Total S/ ${updateData.amount.toFixed(2)}`,
      });
    } else if (body.shippingCost !== undefined || body.discountAmount !== undefined) {
      const currentItemsSubtotal = existing.items.reduce((sum, it) => sum + Number(it.price) * it.quantity, 0);
      updateData.amount = Math.max(0, Number((currentItemsSubtotal - nextDiscountAmount + nextShippingCost).toFixed(2)));
    } else if (body.amount !== undefined && Number.isFinite(Number(body.amount)) && Number(body.amount) >= 0) {
      updateData.amount = Number(body.amount);
    }

    // Recalcular pendingPaymentAmount y paidAmount de manera coherente ante cambios de total o condición
    const finalAmt = Math.max(0, Number(updateData.amount !== undefined ? updateData.amount : existing.amount) || 0);
    const effectivePayCond = (updateData.paymentCondition ?? existing.paymentCondition) as ServerPaymentCondition;
    const amountOrCondChanged =
      updateData.amount !== undefined ||
      updateData.paymentCondition !== undefined ||
      updateData.pendingPaymentAmount !== undefined ||
      updateData.paidAmount !== undefined;

    if (amountOrCondChanged) {
      if (effectivePayCond === 'completo') {
        updateData.pendingPaymentAmount = 0;
        updateData.paidAmount = finalAmt;
      } else if (
        effectivePayCond === 'pendiente' ||
        effectivePayCond === 'contra_entrega' ||
        effectivePayCond === 'por_validar'
      ) {
        updateData.pendingPaymentAmount = finalAmt;
        updateData.paidAmount = 0;
      } else if (effectivePayCond === 'parcial') {
        const rawPending =
          updateData.pendingPaymentAmount !== undefined
            ? Number(updateData.pendingPaymentAmount)
            : Number(existing.pendingPaymentAmount ?? 0);
        const clampedPending = Math.min(finalAmt, Math.max(0, +(Number.isFinite(rawPending) ? rawPending : 0).toFixed(2)));
        updateData.pendingPaymentAmount = clampedPending;
        if (
          updateData.paidAmount === undefined ||
          updateData.pendingPaymentAmount !== undefined ||
          updateData.amount !== undefined
        ) {
          updateData.paidAmount = Math.max(0, +(finalAmt - clampedPending).toFixed(2));
        } else {
          updateData.paidAmount = Math.min(finalAmt, Math.max(0, Number(updateData.paidAmount) || 0));
        }
      }
    }

    // 4. Etapa de flujo opcional (y sincronización de status legado si cambió condición de pago)
    if (body.workflowStage && VALID_WORKFLOW_STAGES.has(body.workflowStage)) {
      const nextStage: ServerWorkflowStage = body.workflowStage;
      updateData.workflowStage = nextStage;
      updateData.status = mapStageToDbStatus(nextStage, effectivePayCond);
      if (nextStage !== existing.workflowStage) {
        historyEvents.push({
          action: 'status_changed',
          fromStage: existing.workflowStage,
          toStage: nextStage,
          title: `Estado actualizado a ${STAGE_LABELS_ES[nextStage]}`,
          details: null,
        });
      }
    } else if (
      updateData.paymentCondition !== undefined &&
      (existing.workflowStage === 'en_preparacion' || existing.workflowStage === 'listo_para_envio')
    ) {
      updateData.status = mapStageToDbStatus(existing.workflowStage as ServerWorkflowStage, effectivePayCond);
    }

    const updatedOrder = await prisma.$transaction(async (tx) => {
      if (replacementItems) {
        // Trigger order_items_before_delete_stock devuelve el stock previo si stockCommitted = true,
        // y order_items_after_insert_stock descuenta los nuevos items automáticamente.
        await tx.orderItem.deleteMany({ where: { orderId } });
      }
      return tx.order.update({
        where: { id: orderId },
        data: {
          ...updateData,
          ...(replacementItems ? { items: { create: replacementItems } } : {}),
          ...(historyEvents.length > 0
            ? {
                history: {
                  create: historyEvents.map((ev) => ({
                    action: ev.action,
                    fromStage: ev.fromStage || null,
                    toStage: ev.toStage || null,
                    title: ev.title,
                    details: ev.details || null,
                    actor: 'Tienda',
                  })),
                },
              }
            : {}),
        },
        include: {
          items: true,
          history: { orderBy: { createdAt: 'desc' } },
        },
      });
    });

    return res.json({ success: true, order: serializeFullOrder(updatedOrder) });
  } catch (err: any) {
    console.error('Error updating order via PATCH:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar pedido' });
  }
});

// AJAX API: Eliminación rápida de pedido en 1 sola consulta SQL CTE con cascada
app.post('/api/orders/delete', async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'Falta orderId' });
    }

    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    if (process.env.DATABASE_URL) {
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `WITH target AS (
           SELECT o.id, o."workflowStage", s."userId", s."isDisabled", s."disabledReason"
           FROM "orders" o
           JOIN "stores" s ON s.id = o."storeId"
           WHERE o.id = $1
         ),
         del AS (
           DELETE FROM "orders" o
           USING target t
           WHERE o.id = t.id
             AND t."workflowStage" <> 'finalizado'
             AND ($2::boolean OR t."userId" = $3 OR t."userId" = $5)
             AND ($2::boolean OR NOT (t."isDisabled" = true AND LOWER(COALESCE(t."disabledReason", '')) <> $4))
           RETURNING o.id
         )
         SELECT
           (SELECT COUNT(*)::int FROM target) AS found,
           (SELECT "workflowStage"::text FROM target LIMIT 1) AS "workflowStage",
           (SELECT "userId" FROM target LIMIT 1) AS "userId",
           (SELECT "isDisabled" FROM target LIMIT 1) AS "isDisabled",
           (SELECT "disabledReason" FROM target LIMIT 1) AS "disabledReason",
           (SELECT id FROM del LIMIT 1) AS "deletedId"`,
        orderId,
        auth.isAdmin,
        auth.user.id,
        SELF_PAUSE_REASON.toLowerCase(),
        auth.dbUser?.id || auth.user.id
      );
      const r = rows?.[0];
      if (!r || !r.found) {
        return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
      }
      if (!isStoreOwnerOrAdmin(auth, r.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended({ isDisabled: r.isDisabled, disabledReason: r.disabledReason })) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }
      if (r.workflowStage === 'finalizado') {
        return res.status(400).json({
          success: false,
          error: 'Un pedido finalizado es de solo vista y no se puede eliminar.',
        });
      }
      return res.json({ success: true, deleted: true });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        workflowStage: true,
        store: { select: { userId: true, isDisabled: true, disabledReason: true } },
      },
    });
    if (!order) {
      return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
    }

    if (!isStoreOwnerOrAdmin(auth, order.store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (order.workflowStage === 'finalizado') {
      return res.status(400).json({
        success: false,
        error: 'Un pedido finalizado es de solo vista y no se puede eliminar.',
      });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(order.store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    await prisma.order.delete({ where: { id: orderId } });

    return res.json({ success: true, deleted: true });
  } catch (err: any) {
    console.error('Error deleting order:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar pedido' });
  }
});

/**
 * API PÚBLICA DE SEGUIMIENTO / RASTREO DE PEDIDOS
 * Permite a los clientes consultar el estado en tiempo real de su pedido por ID
 * sin requerir autenticación de comerciante.
 */
app.get('/api/orders/track/:orderId', async (req, res) => {
  if (
    !enforceIpRateLimit(
      publicOrderTrackRateLimiter,
      req,
      res,
      'track',
      'Demasiadas consultas de seguimiento. Intenta nuevamente en unos segundos.'
    )
  ) {
    return;
  }
  try {
    const rawOrderId = req.params.orderId;
    if (!rawOrderId) {
      return res.status(400).json({ success: false, error: 'Falta orderId' });
    }
    const orderId = rawOrderId.trim();

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        store: {
          select: {
            id: true,
            username: true,
            businessName: true,
            whatsappNumber: true,
            primaryColor: true,
            logoUrl: true,
          },
        },
      },
    });

    if (!order) {
      return res.status(404).json({ 
        success: false, 
        error: 'Pedido no encontrado. Verifique el código del pedido.' 
      });
    }

    // Mapeo amigable de etapas de seguimiento para la barra de progreso
    const statusProgression: { [key: string]: number } = {
      Pendiente: 1,
      Confirmado: 2,
      Cobrado: 3,
      Enviado: 4,
      Entregado: 5,
      Cancelado: -1,
      Rechazado: -1,
      Historico: 5,
    };

    const currentStep = statusProgression[order.status] ?? 1;

    return res.json({
      success: true,
      order: {
        id: order.id,
        status: order.status === 'Historico' ? 'Histórico' : order.status,
        rawStatus: order.status,
        step: currentStep,
        isTerminal: order.status === 'Entregado' || order.status === 'Cancelado' || order.status === 'Rechazado' || order.status === 'Historico',
        isCancelled: order.status === 'Cancelado' || order.status === 'Rechazado',
        amount: Number(order.amount),
        currency: order.currency || 'PEN',
        customerName: maskPersonName(order.customerName),
        customerPhone: maskPhoneNumber(order.customerPhone),
        paymentMethod: order.paymentMethod,
        deliveryMethod: order.deliveryMethod,
        shippingAddress: maskShippingAddress(order.shippingAddress),
        notes: order.notes,
        additionalFieldValues: null,
        createdAt: order.createdAt,
        items: order.items.map((it) => ({
          id: it.id,
          name: it.name,
          price: Number(it.price),
          quantity: it.quantity,
          productId: it.productId,
          variantOptionIds: it.variantOptionIds,
        })),
        store: order.store,
      },
    });
  } catch (err: any) {
    console.error('Error tracking order:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al rastrear pedido' });
  }
});

/**
 * API PÚBLICA PARA CREAR PEDIDOS DESDE EL CATÁLOGO CLIENTE
 * Permite registrar pedidos en la base de datos sin requerir autenticación
 */
app.post('/api/orders', async (req, res) => {
  if (
    !enforceIpRateLimit(
      publicOrderCreateRateLimiter,
      req,
      res,
      'orders',
      'Demasiados pedidos enviados en poco tiempo. Espera unos segundos e intenta de nuevo.'
    )
  ) {
    return;
  }
  try {
    const {
      id: providedOrderId,
      orderNumber: providedOrderNumber,
      storeSlug,
      storeId: providedStoreId,
      amount,
      currency = 'PEN',
      status: providedStatus,
      workflowStage: providedWorkflowStage,
      paymentCondition: providedPaymentCondition,
      pendingPaymentAmount,
      paidAmount,
      salesChannel: providedSalesChannel,
      orderOrigin: providedOrderOrigin,
      isTestOrder,
      customerId: providedCustomerId,
      customerName,
      customerPhone,
      customerEmail,
      customerDocType,
      customerDocNumber,
      paymentMethod,
      deliveryMethod,
      shippingCarrier,
      shippingCost: providedShippingCost,
      shippingAddress,
      shippingDistrict,
      shippingCity,
      shippingRegion,
      deliveryInstructions,
      billingType,
      billingCountry,
      billingName,
      billingDocType,
      billingDocNumber,
      promotionId,
      promotionName,
      chatbotConversationId,
      discountAmount: providedDiscountAmount,
      notes,
      additionalFieldValues,
      couponCode,
      items,
    } = req.body;

    let targetStore: { id: string; userId: string; isDisabled: boolean } | null = null;
    if (providedStoreId) {
      targetStore = await prisma.store.findUnique({
        where: { id: String(providedStoreId) },
        select: { id: true, userId: true, isDisabled: true },
      });
    } else if (storeSlug) {
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      targetStore = await prisma.store.findFirst({
        where: {
          deletedAt: null,
          OR: [
            { username: cleanSlug },
            { id: cleanSlug },
            { businessName: { equals: cleanSlug, mode: 'insensitive' } },
          ],
        },
        select: { id: true, userId: true, isDisabled: true },
      });
    }

    if (!targetStore) {
      return res.status(400).json({ success: false, error: 'No se pudo identificar la tienda (falta storeSlug o storeId válido)' });
    }
    if (targetStore.isDisabled) {
      return res.status(403).json({ success: false, error: 'Esta tienda no está recibiendo pedidos en este momento.' });
    }
    const targetStoreId = targetStore.id;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'El pedido debe contener al menos un producto (items)' });
    }

    let isOwnerOrAdminCaller = false;
    const hasAuthHints = Boolean(
      req.headers.authorization ||
      Object.keys(req.cookies || {}).some((k) => k.startsWith('sb-'))
    );
    if (hasAuthHints) {
      const auth = await getVerifiedAuth(req, res).catch(() => ({
        authenticated: false,
        user: null,
        dbUser: null,
        isAdmin: false,
      }));
      isOwnerOrAdminCaller = auth.authenticated && isStoreOwnerOrAdmin(auth, targetStore.userId);
    }

    let normalizedItems: Array<{
      name: string;
      price: number;
      quantity: number;
      productId: string | null;
      imageUrl: string | null;
      variantOptionIds: string[];
    }> = [];
    let calculatedAmount = 0;
    let resolvedShippingCost = Math.max(0, Number(providedShippingCost) || 0);
    let resolvedDiscountAmount = Math.max(0, Number(providedDiscountAmount) || 0);

    if (process.env.DATABASE_URL && !isOwnerOrAdminCaller) {
      const productIds = Array.from(
        new Set(
          items
            .map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : ''))
            .filter(Boolean)
        )
      );
      if (productIds.length === 0 || items.some((it: any) => !it?.productId || typeof it.productId !== 'string')) {
        return res.status(400).json({
          success: false,
          error: 'Cada producto del pedido debe incluir un productId válido de la tienda.',
        });
      }

      const dbProducts = await prisma.product.findMany({
        where: {
          id: { in: productIds },
          storeId: targetStoreId,
          isArchived: false,
        },
        include: {
          variants: {
            include: {
              options: true,
            },
          },
        },
      });
      const productMap = new Map<string, (typeof dbProducts)[number]>();
      for (const p of dbProducts) {
        productMap.set(p.id, p);
      }

      const requestedProductTotals = new Map<string, number>();
      const requestedOptionTotals = new Map<string, { qty: number; productId: string }>();
      let itemsSubtotal = 0;

      for (const it of items) {
        const pid = String(it.productId).trim();
        const dbProduct = productMap.get(pid);
        const disallowedType =
          dbProduct &&
          (dbProduct.productType === 'Oculto:' ||
            dbProduct.productType === 'Sin stock:' ||
            dbProduct.productType === 'A consultar:');
        if (!dbProduct || disallowedType || (!dbProduct.isAvailable && dbProduct.productType !== 'Variante:')) {
          return res.status(400).json({
            success: false,
            error: `El producto "${String(it.name || pid)}" no está disponible en esta tienda.`,
          });
        }
        const qty = Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1));
        requestedProductTotals.set(pid, (requestedProductTotals.get(pid) || 0) + qty);

        const optionMap = new Map<string, { price: number; name: string; hasStock: boolean; stockQuantity: number | null }>();
        for (const variant of dbProduct.variants || []) {
          for (const opt of variant.options || []) {
            if (opt.visible !== false) {
              optionMap.set(opt.id, {
                price: Number(opt.price) || 0,
                name: opt.name,
                hasStock: Boolean(opt.hasStock),
                stockQuantity: typeof opt.stockQuantity === 'number' ? opt.stockQuantity : null,
              });
            }
          }
        }
        const requestedOptionIds: string[] = Array.isArray(it.variantOptionIds)
          ? Array.from(
              new Set<string>(
                it.variantOptionIds.map((id: any) => String(id).trim()).filter((id: string) => optionMap.has(id))
              )
            )
          : [];
        for (const optId of requestedOptionIds) {
          const prev = requestedOptionTotals.get(optId);
          requestedOptionTotals.set(optId, { qty: (prev?.qty || 0) + qty, productId: pid });
        }

        const optionsDelta = requestedOptionIds.reduce((sum: number, id: string) => sum + (optionMap.get(id)?.price || 0), 0);
        const unitPrice = Math.max(0, Number(dbProduct.price) + optionsDelta);

        itemsSubtotal += unitPrice * qty;
        normalizedItems.push({
          name: String(it.name || dbProduct.name).trim(),
          price: unitPrice,
          quantity: qty,
          productId: dbProduct.id,
          imageUrl: Array.isArray(dbProduct.images) && dbProduct.images.length > 0 ? dbProduct.images[0] : null,
          variantOptionIds: requestedOptionIds,
        });
      }

      if (!isTestOrder) {
        for (const [pid, reqQty] of requestedProductTotals.entries()) {
          const dbProduct = productMap.get(pid);
          if (dbProduct && dbProduct.manageStock && typeof dbProduct.stockQuantity === 'number') {
            if (reqQty > dbProduct.stockQuantity) {
              return res.status(400).json({
                success: false,
                error:
                  dbProduct.stockQuantity <= 0
                    ? `"${dbProduct.name}" ya no tiene stock disponible.`
                    : `Stock insuficiente para "${dbProduct.name}" (disponible: ${dbProduct.stockQuantity}).`,
              });
            }
          }
        }
        for (const [optId, info] of requestedOptionTotals.entries()) {
          const dbProduct = productMap.get(info.productId);
          const optObj = (dbProduct?.variants || [])
            .flatMap((v) => v.options || [])
            .find((o) => o.id === optId);
          if (optObj && optObj.hasStock && typeof optObj.stockQuantity === 'number') {
            if (info.qty > optObj.stockQuantity) {
              return res.status(400).json({
                success: false,
                error:
                  optObj.stockQuantity <= 0
                    ? `"${dbProduct?.name || 'Producto'} (${optObj.name})" ya no tiene stock disponible.`
                    : `Stock insuficiente para "${dbProduct?.name || 'Producto'} (${optObj.name})" (disponible: ${optObj.stockQuantity}).`,
              });
            }
          }
        }
      }

      let discountAmount = 0;
      const cleanCouponCode = typeof couponCode === 'string' ? couponCode.trim() : '';
      if (cleanCouponCode) {
        const promoMatch = await prisma.promotion.findFirst({
          where: {
            storeId: targetStoreId,
            code: { equals: cleanCouponCode, mode: 'insensitive' },
            type: 'descuento',
            isActive: true,
          },
        });
        if (promoMatch) {
          const nowMs = Date.now();
          const minPurchase = Number(promoMatch.minPurchase || 0);
          const notStarted =
            promoMatch.startDate &&
            !isNaN(Date.parse(promoMatch.startDate)) &&
            Date.parse(promoMatch.startDate) > nowMs;
          const isExpired =
            promoMatch.endDate &&
            !isNaN(Date.parse(promoMatch.endDate)) &&
            Date.parse(promoMatch.endDate) < nowMs;
          if (!notStarted && !isExpired && itemsSubtotal >= minPurchase) {
            const val = Number(promoMatch.discountValue || 0);
            let calc =
              promoMatch.discountMode === 'porcentaje'
                ? (itemsSubtotal * val) / 100
                : val;
            if (promoMatch.maxDiscountCap != null && Number(promoMatch.maxDiscountCap) > 0) {
              calc = Math.min(calc, Number(promoMatch.maxDiscountCap));
            }
            discountAmount = Math.min(itemsSubtotal, Math.max(0, Number(calc.toFixed(2))));
          }
        } else {
          const coupon = await prisma.coupon.findFirst({
            where: {
              storeId: targetStoreId,
              code: { equals: cleanCouponCode, mode: 'insensitive' },
              isActive: true,
            },
          });
          if (coupon) {
            const minPurchase = Number(coupon.minPurchase || 0);
            const isExpired =
              coupon.expirationDate &&
              !isNaN(Date.parse(coupon.expirationDate)) &&
              Date.parse(coupon.expirationDate) < Date.now();
            if (!isExpired && itemsSubtotal >= minPurchase) {
              const val = Number(coupon.value || 0);
              discountAmount =
                coupon.type === 'percentage'
                  ? Math.min(itemsSubtotal, (itemsSubtotal * val) / 100)
                  : Math.min(itemsSubtotal, val);
            }
          }
        }
      }
      resolvedDiscountAmount = discountAmount;
      const discountedSubtotal = Math.max(0, itemsSubtotal - discountAmount);

      let shippingCost = 0;
      const normalizeStr = (s: unknown) =>
        String(s || '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
      const normalizedDelivery = normalizeStr(deliveryMethod);
      const normalizedCarrier = normalizeStr(shippingCarrier);
      const isPickupSelected =
        normalizedDelivery.includes('recojo') ||
        normalizedDelivery.includes('retiro') ||
        normalizedDelivery.includes('tienda');

      if (!isPickupSelected && (normalizedDelivery.includes('envio') || normalizedDelivery.includes('domicilio') || normalizedCarrier)) {
        const activeZones = await prisma.shippingZone.findMany({
          where: { storeId: targetStoreId, isActive: true },
          orderBy: { sortOrder: 'asc' },
          include: {
            deliveryTypes: {
              where: { isReady: true },
              orderBy: { sortOrder: 'asc' },
            },
          },
        });
        const allReadyTypes = activeZones.flatMap((z) => z.deliveryTypes || []);
        const matchedDeliveryType = allReadyTypes.find((dt) => {
          const tplName = normalizeStr(dt.template);
          const customName = normalizeStr(dt.customName);
          return (
            (normalizedCarrier && (tplName === normalizedCarrier || customName === normalizedCarrier || normalizedCarrier.includes(tplName))) ||
            (normalizedDelivery && (tplName === normalizedDelivery || (customName && normalizedDelivery.includes(customName))))
          );
        });

        if (matchedDeliveryType) {
          if (matchedDeliveryType.costMode === 'gratis') {
            shippingCost = 0;
          } else if (matchedDeliveryType.costMode === 'fijo') {
            const freeFrom = Number(matchedDeliveryType.freeShippingFrom || 0);
            if (freeFrom > 0 && discountedSubtotal >= freeFrom) {
              shippingCost = 0;
            } else {
              shippingCost = Math.max(0, Number(matchedDeliveryType.fixedCost) || 0);
            }
          }
        } else {
          const deliveryField = await prisma.orderField.findFirst({
            where: {
              storeId: targetStoreId,
              isActive: true,
              OR: [{ systemKey: 'entrega' }, { id: 'f3' }],
            },
          });
          if (deliveryField?.shippingService === 'costo-fijo' && deliveryField.fixedShippingCost != null) {
            shippingCost = Math.max(0, Number(deliveryField.fixedShippingCost));
          }
        }
      }
      resolvedShippingCost = shippingCost;

      let paymentAdjustment = 0;
      if (paymentMethod) {
        const cleanPayMethod = String(paymentMethod).trim();
        const lowerPay = cleanPayMethod.toLowerCase();
        const aliasKey =
          /yape|plin/.test(lowerPay)
            ? 'yapePlin'
            : /efectivo|cash|contra entrega/.test(lowerPay)
              ? 'cash'
              : /transfer|banco|bcp|bbva|interbank|scotiabank/.test(lowerPay)
                ? 'transfer'
                : /coordinar/.test(lowerPay)
                  ? 'coordinate'
                  : cleanPayMethod;
        const pm = await prisma.storePaymentMethod.findFirst({
          where: {
            storeId: targetStoreId,
            isActive: true,
            OR: [
              { methodKey: { equals: cleanPayMethod, mode: 'insensitive' } },
              { methodKey: { equals: aliasKey, mode: 'insensitive' } },
              { name: { equals: cleanPayMethod, mode: 'insensitive' } },
            ],
          },
        });
        if (pm && pm.adjustmentOption !== 'ninguna_opcion' && pm.adjustmentAmount != null) {
          const rawAdj = Number(pm.adjustmentAmount) || 0;
          const adjValue =
            pm.adjustmentUnit === 'porcentaje' ? (discountedSubtotal * rawAdj) / 100 : rawAdj;
          paymentAdjustment = pm.adjustmentOption === 'descuento' ? -adjValue : adjValue;
        }
      }

      calculatedAmount = Math.max(0, Number((discountedSubtotal + shippingCost + paymentAdjustment).toFixed(2)));
    } else {
      const pIds = Array.from(
        new Set(items.map((it: any) => (typeof it?.productId === 'string' ? it.productId.trim() : '')).filter(Boolean))
      );
      const dbProds = pIds.length
        ? await prisma.product.findMany({
            where: { id: { in: pIds }, storeId: targetStoreId },
            include: {
              variants: {
                include: {
                  options: true,
                },
              },
            },
          })
        : [];
      const imgMap = new Map<string, string | null>();
      const ownerProductMap = new Map<string, (typeof dbProds)[number]>();
      for (const p of dbProds) {
        ownerProductMap.set(p.id, p);
        imgMap.set(p.id, Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null);
      }

      normalizedItems = items.map((it: any) => {
        const pid = it.productId ? String(it.productId).trim() : null;
        return {
          name: String(it.name || 'Producto').trim(),
          price: Math.max(0, Number(it.price) || 0),
          quantity: Math.min(1000, Math.max(1, parseInt(it.quantity, 10) || 1)),
          productId: pid,
          imageUrl: it.imageUrl ? String(it.imageUrl) : (pid ? imgMap.get(pid) || null : null),
          variantOptionIds: Array.isArray(it.variantOptionIds)
            ? Array.from(
                new Set<string>(
                  it.variantOptionIds.map((id: any) => String(id).trim()).filter(Boolean)
                )
              )
            : [],
        };
      });

      if (process.env.DATABASE_URL && providedOrderOrigin === 'Caja' && !isTestOrder) {
        const reqProdTotals = new Map<string, number>();
        const reqOptTotals = new Map<string, { qty: number; productId: string }>();
        for (const it of normalizedItems) {
          if (!it.productId) continue;
          const dbP = ownerProductMap.get(it.productId);
          if (
            !dbP ||
            dbP.isArchived ||
            dbP.productType === 'Oculto:' ||
            dbP.productType === 'Sin stock:' ||
            dbP.productType === 'A consultar:'
          ) {
            return res.status(400).json({
              success: false,
              error: `El producto "${it.name}" ya no está disponible para la venta en Caja.`,
            });
          }
          reqProdTotals.set(it.productId, (reqProdTotals.get(it.productId) || 0) + it.quantity);
          for (const optId of it.variantOptionIds) {
            const prev = reqOptTotals.get(optId);
            reqOptTotals.set(optId, { qty: (prev?.qty || 0) + it.quantity, productId: it.productId });
          }
        }
        for (const [pid, reqQty] of reqProdTotals.entries()) {
          const dbP = ownerProductMap.get(pid);
          if (dbP && dbP.manageStock && typeof dbP.stockQuantity === 'number' && reqQty > dbP.stockQuantity) {
            return res.status(400).json({
              success: false,
              error:
                dbP.stockQuantity <= 0
                  ? `"${dbP.name}" ya no tiene stock disponible.`
                  : `Stock insuficiente para "${dbP.name}" (disponible: ${dbP.stockQuantity}).`,
            });
          }
        }
        for (const [optId, info] of reqOptTotals.entries()) {
          const dbP = ownerProductMap.get(info.productId);
          const optObj = (dbP?.variants || [])
            .flatMap((v) => v.options || [])
            .find((o) => o.id === optId);
          if (optObj && optObj.hasStock && typeof optObj.stockQuantity === 'number' && info.qty > optObj.stockQuantity) {
            return res.status(400).json({
              success: false,
              error:
                optObj.stockQuantity <= 0
                  ? `"${dbP?.name || 'Producto'} (${optObj.name})" ya no tiene stock disponible.`
                  : `Stock insuficiente para "${dbP?.name || 'Producto'} (${optObj.name})" (disponible: ${optObj.stockQuantity}).`,
            });
          }
        }
      }

      const itemsSum = normalizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
      const parsedAmount = Number(amount);
      calculatedAmount =
        Number.isFinite(parsedAmount) && parsedAmount >= 0
          ? parsedAmount
          : Math.max(0, Number((itemsSum - resolvedDiscountAmount + resolvedShippingCost).toFixed(2)));
    }

    const cleanOrderId =
      typeof providedOrderId === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(providedOrderId.trim())
        ? providedOrderId.trim()
        : undefined;

    const orderNumber =
      typeof providedOrderNumber === 'string' && providedOrderNumber.trim()
        ? providedOrderNumber.trim()
        : await generateNextStoreOrderNumber(targetStoreId);

    const payMethodLower = String(paymentMethod || '').toLowerCase();
    const defaultPayCondition: ServerPaymentCondition =
      /yape|plin|transfer|tarjeta|mercado/.test(payMethodLower)
        ? 'por_validar'
        : /efectivo|contra/.test(payMethodLower)
          ? 'contra_entrega'
          : 'pendiente';

    const resolvedPayCondition: ServerPaymentCondition =
      isOwnerOrAdminCaller && VALID_PAYMENT_CONDITIONS.has(providedPaymentCondition)
        ? providedPaymentCondition
        : defaultPayCondition;

    const resolvedStage: ServerWorkflowStage =
      isOwnerOrAdminCaller && VALID_WORKFLOW_STAGES.has(providedWorkflowStage)
        ? providedWorkflowStage
        : isOwnerOrAdminCaller && providedStatus && ['Confirmado', 'Cobrado', 'Enviado', 'Entregado'].includes(String(providedStatus))
          ? mapDbStatusToDefaultStage(String(providedStatus))
          : 'en_validacion';

    const resolvedStatus = isOwnerOrAdminCaller
      ? (providedStatus && ['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado'].includes(String(providedStatus))
          ? String(providedStatus)
          : mapStageToDbStatus(resolvedStage, resolvedPayCondition))
      : 'Pendiente';

    const resolvedChannel =
      isOwnerOrAdminCaller && typeof providedSalesChannel === 'string' && providedSalesChannel.trim()
        ? providedSalesChannel.trim()
        : 'Página web';
    const resolvedOrigin =
      isOwnerOrAdminCaller && typeof providedOrderOrigin === 'string' && providedOrderOrigin.trim()
        ? providedOrderOrigin.trim()
        : 'Catálogo web';

    const normalizedPendingPayment =
      resolvedPayCondition === 'completo'
        ? 0
        : pendingPaymentAmount != null
          ? Math.min(calculatedAmount, Math.max(0, +(Number(pendingPaymentAmount) || 0).toFixed(2)))
          : calculatedAmount;

    const normalizedPaidAmount =
      resolvedPayCondition === 'completo'
        ? calculatedAmount
        : resolvedPayCondition === 'parcial'
          ? (paidAmount != null
              ? Math.min(calculatedAmount, Math.max(0, +(Number(paidAmount) || 0).toFixed(2)))
              : Math.max(0, +(calculatedAmount - normalizedPendingPayment).toFixed(2)))
          : 0;

    let resolvedCustomerId: string | null = null;
    const cleanCustName = customerName ? String(customerName).trim() : '';
    const cleanCustPhone = customerPhone ? String(customerPhone).replace(/\D/g, '') : '';
    const cleanCustEmail = customerEmail ? String(customerEmail).trim() : '';
    const isGenericCounterName = cleanCustName.toLowerCase() === 'cliente mostrador';

    if (process.env.DATABASE_URL && !isTestOrder) {
      try {
        if (providedCustomerId && typeof providedCustomerId === 'string') {
          const matchedById = await prisma.storeCustomer.findFirst({
            where: { id: providedCustomerId.trim(), storeId: targetStoreId },
          });
          if (matchedById) {
            resolvedCustomerId = matchedById.id;
            await prisma.storeCustomer.update({
              where: { id: matchedById.id },
              data: {
                lastActivityAt: new Date(),
                ...(cleanCustName && !isGenericCounterName && !matchedById.name ? { name: cleanCustName } : {}),
                ...(cleanCustEmail && !matchedById.email ? { email: cleanCustEmail } : {}),
              },
            });
          }
        }

        if (!resolvedCustomerId && (cleanCustPhone.length >= 5 || (cleanCustName && !isGenericCounterName))) {
          const existingCust = cleanCustPhone
            ? await prisma.storeCustomer.findFirst({
                where: { storeId: targetStoreId, phone: cleanCustPhone },
              })
            : await prisma.storeCustomer.findFirst({
                where: {
                  storeId: targetStoreId,
                  phone: '',
                  name: { equals: cleanCustName, mode: 'insensitive' },
                },
              });

          if (existingCust) {
            resolvedCustomerId = existingCust.id;
            await prisma.storeCustomer.update({
              where: { id: existingCust.id },
              data: {
                lastActivityAt: new Date(),
                ...(cleanCustName && !isGenericCounterName && (!existingCust.name || existingCust.name === existingCust.phone)
                  ? { name: cleanCustName }
                  : {}),
                ...(cleanCustEmail && !existingCust.email ? { email: cleanCustEmail } : {}),
              },
            });
          } else {
            const nowCust = new Date();
            // ordersCount, totalSpent y lastOrderAt se calculan automáticamente vía trg_orders_sync_customer_stats
            const newCust = await prisma.storeCustomer.create({
              data: {
                storeId: targetStoreId,
                name: isGenericCounterName ? '' : cleanCustName,
                phone: cleanCustPhone,
                countryCode: '+51',
                email: cleanCustEmail || null,
                docType: customerDocType ? String(customerDocType).trim() : null,
                docNumber: customerDocNumber ? String(customerDocNumber).trim() : null,
                ordersCount: 0,
                totalSpent: 0,
                lastOrderAt: null,
                lastActivityAt: nowCust,
              },
            });
            resolvedCustomerId = newCust.id;
            await prisma.storeCustomerEvent
              .create({
                data: {
                  storeId: targetStoreId,
                  customerId: newCust.id,
                  eventType: 'contacto_creado',
                  title: 'Contacto creado',
                  occurredAt: nowCust,
                },
              })
              .catch(() => {});
          }
        }

        if (resolvedCustomerId) {
          await prisma.storeCustomerEvent
            .create({
              data: {
                storeId: targetStoreId,
                customerId: resolvedCustomerId,
                eventType: 'compra',
                title: 'Última compra',
                occurredAt: new Date(),
              },
            })
            .catch(() => {});
        }
      } catch (custErr) {
        console.warn('No se pudo vincular store_customer en pedido:', custErr);
      }
    }

    let validPromotionId: string | null = null;
    let resolvedPromotionName: string | null = promotionName ? String(promotionName).trim() : null;
    if (promotionId && typeof promotionId === 'string' && promotionId.trim()) {
      const matchedPromo = await prisma.promotion.findFirst({
        where: { id: promotionId.trim(), storeId: targetStoreId },
        select: { id: true, name: true },
      });
      if (matchedPromo) {
        validPromotionId = matchedPromo.id;
        if (!resolvedPromotionName) resolvedPromotionName = matchedPromo.name;
      }
    }

    let validConversationId: string | null = null;
    if (chatbotConversationId && typeof chatbotConversationId === 'string' && chatbotConversationId.trim()) {
      const matchedConv = await prisma.chatbotConversation.findFirst({
        where: { id: chatbotConversationId.trim(), storeId: targetStoreId },
        select: { id: true },
      });
      if (matchedConv) {
        validConversationId = matchedConv.id;
      }
    }

    const createdOrder = await prisma.order.create({
      data: {
        ...(cleanOrderId ? { id: cleanOrderId } : {}),
        storeId: targetStoreId,
        orderNumber,
        amount: calculatedAmount,
        currency: currency || 'PEN',
        status: resolvedStatus as any,
        workflowStage: resolvedStage as any,
        paymentCondition: resolvedPayCondition as any,
        pendingPaymentAmount: normalizedPendingPayment,
        paidAmount: normalizedPaidAmount,
        salesChannel: resolvedChannel,
        orderOrigin: resolvedOrigin,
        isTestOrder: isOwnerOrAdminCaller ? Boolean(isTestOrder) : false,
        customerId: resolvedCustomerId,
        customerName: cleanCustName || null,
        customerPhone: customerPhone ? String(customerPhone).trim() : null,
        customerEmail: cleanCustEmail || null,
        customerDocType: customerDocType ? String(customerDocType).trim() : null,
        customerDocNumber: customerDocNumber ? String(customerDocNumber).trim() : null,
        paymentMethod: paymentMethod ? String(paymentMethod).trim() : null,
        deliveryMethod: deliveryMethod ? String(deliveryMethod).trim() : null,
        shippingCarrier: shippingCarrier ? String(shippingCarrier).trim() : null,
        shippingCost: resolvedShippingCost,
        shippingAddress: shippingAddress ? String(shippingAddress).trim() : null,
        shippingDistrict: shippingDistrict ? String(shippingDistrict).trim() : null,
        shippingCity: shippingCity ? String(shippingCity).trim() : null,
        shippingRegion: shippingRegion ? String(shippingRegion).trim() : null,
        deliveryInstructions: deliveryInstructions ? String(deliveryInstructions).trim() : null,
        billingType: billingType ? String(billingType).trim() : null,
        billingCountry: billingCountry ? String(billingCountry).trim() : 'Perú',
        billingName: billingName ? String(billingName).trim() : null,
        billingDocType: billingDocType ? String(billingDocType).trim() : null,
        billingDocNumber: billingDocNumber ? String(billingDocNumber).trim() : null,
        promotionId: validPromotionId,
        promotionName: resolvedPromotionName,
        chatbotConversationId: validConversationId,
        discountAmount: resolvedDiscountAmount,
        notes: notes ? String(notes).trim() : null,
        additionalFieldValues: additionalFieldValues || null,
        items: {
          create: normalizedItems,
        },
        history: {
          create: {
            action: 'created',
            fromStage: null,
            toStage: resolvedStage,
            title: 'Pedido registrado',
            details: `Pedido #${orderNumber} registrado vía ${resolvedChannel} (${resolvedOrigin}).`,
            actor: resolvedOrigin,
          },
        },
      },
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' } },
      },
    });

    return res.status(201).json({
      success: true,
      order: serializeFullOrder(createdOrder),
    });
  } catch (err: any) {
    console.error('Error creating order via API:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al registrar pedido' });
  }
});

/**
 * API PÚBLICA PARA REGISTRAR VISITAS POR SESIÓN DE NAVEGADOR
 * Evita inflar visitas por recargas en la misma sesión y excluye pruebas del dueño autenticado.
 */
app.post('/api/visits', async (req, res) => {
  if (
    !enforceIpRateLimit(
      publicVisitRateLimiter,
      req,
      res,
      'visits',
      'Demasiadas solicitudes de visita.'
    )
  ) {
    return;
  }
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const { storeSlug, storeId: providedStoreId, sessionKey: rawSessionKey } = body || {};

    let targetStore: { id: string; userId: string; isDisabled: boolean; deletedAt: Date | null } | null = null;
    if (providedStoreId) {
      targetStore = await prisma.store.findUnique({
        where: { id: String(providedStoreId) },
        select: { id: true, userId: true, isDisabled: true, deletedAt: true },
      });
    } else if (storeSlug) {
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (cleanSlug) {
        targetStore = await prisma.store.findFirst({
          where: {
            deletedAt: null,
            OR: [
              { username: cleanSlug },
              { id: cleanSlug },
              { businessName: { equals: cleanSlug, mode: 'insensitive' } },
            ],
          },
          select: { id: true, userId: true, isDisabled: true, deletedAt: true },
        });
      }
    }

    if (!targetStore || targetStore.deletedAt) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }
    if (targetStore.isDisabled) {
      return res.json({ success: true, recorded: false, reason: 'disabled' });
    }

    // Si el dueño está autenticado en este navegador probando su propia tienda, no contar la visita
    const hasAuthCookieOrHeader = Boolean(
      req.headers.authorization ||
      Object.keys(req.cookies || {}).some((k) => k.startsWith('sb-'))
    );
    if (hasAuthCookieOrHeader) {
      const auth = await getVerifiedAuth(req, res).catch(() => ({ authenticated: false, user: null, dbUser: null, isAdmin: false }));
      if (auth.authenticated && (auth.user?.id === targetStore.userId || auth.dbUser?.id === targetStore.userId)) {
        return res.json({ success: true, recorded: false, reason: 'owner' });
      }
    }

    // Deduplicación por sesión del navegador: usa sessionKey enviado o cookie de sesión generada
    let sessionKey = typeof rawSessionKey === 'string' ? rawSessionKey.trim().slice(0, 128) : '';
    if (!sessionKey) {
      const existingCookie = typeof req.cookies?.lidini_visit_sid === 'string' ? req.cookies.lidini_visit_sid.trim() : '';
      if (existingCookie) {
        sessionKey = existingCookie.slice(0, 128);
      } else {
        sessionKey = `sid_${globalThis.crypto.randomUUID()}`;
        const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
        res.cookie('lidini_visit_sid', sessionKey, {
          httpOnly: true,
          sameSite: isHttps ? 'none' : 'lax',
          secure: isHttps,
          path: '/',
        });
      }
    }

    if (process.env.DATABASE_URL) {
      const inserted = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
         VALUES ($1, $2, NOW())
         ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
         RETURNING id`,
        targetStore.id,
        sessionKey
      );
      const visitId = inserted?.[0]?.id || null;
      return res.status(visitId ? 201 : 200).json({
        success: true,
        recorded: Boolean(visitId),
        id: visitId,
      });
    }

    return res.json({ success: true, recorded: false });
  } catch (err: any) {
    console.error('Error recording visit via API:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al registrar visita' });
  }
});

/**
 * API PROTEGIDA PARA CONSULTAR VISITAS DE LA TIENDA
 */
app.get('/api/visits', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }

    const storeSlug = String(req.query.storeSlug || '').toLowerCase().trim();
    const providedStoreId = String(req.query.storeId || '').trim();

    const targetStore = providedStoreId
      ? await prisma.store.findUnique({ where: { id: providedStoreId }, select: { id: true, userId: true } })
      : storeSlug
      ? await prisma.store.findFirst({ where: { username: storeSlug, deletedAt: null }, select: { id: true, userId: true } })
      : await prisma.store.findFirst({ where: { userId: auth.dbUser?.id || auth.user.id, deletedAt: null }, select: { id: true, userId: true } });

    if (!targetStore) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }
    if (!isStoreOwnerOrAdmin(auth, targetStore.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    const visits = await prisma.storeVisit.findMany({
      where: { storeId: targetStore.id },
      orderBy: { visitedAt: 'desc' },
      take: 10000,
      select: { id: true, visitedAt: true },
    });

    return res.json({
      success: true,
      visits: visits.map((v) => ({
        id: v.id,
        visitedAt: v.visitedAt instanceof Date ? v.visitedAt.toISOString() : String(v.visitedAt),
      })),
    });
  } catch (err: any) {
    console.error('Error fetching visits:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al obtener visitas' });
  }
});

const deletedProductIds = new Set<string>(['prod-1794134429787']);

// Database API: Product Deletion with Server Role Verification & Cascade Cleanup
app.post('/api/products/delete', async (req, res) => {
  try {
    const { productId, storeSlug } = req.body;
    if (!productId) {
      return res.status(400).json({ success: false, error: 'Falta productId' });
    }

    // Regla clave: Verifica el rol en el servidor en cada ruta y cada acción
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({
        success: false,
        error: 'No autenticado o sesión expirada',
      });
    }

    const cleanSlug = storeSlug ? String(storeSlug).toLowerCase().trim() : '';
    const [prod, targetStore] = await Promise.all([
      prisma.product.findUnique({
        where: { id: productId },
        select: { storeId: true, images: true, store: { select: { userId: true, isDisabled: true, disabledReason: true } } },
      }),
      cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
    ]);

    if (!auth.isAdmin && prod?.store) {
      if (!isStoreOwnerOrAdmin(auth, prod.store.userId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: No tienes permisos para eliminar productos de esta tienda',
        });
      }
      if (isStoreAdminSuspended(prod.store)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }
    } else if (!auth.isAdmin && !prod && targetStore) {
      if (!isStoreOwnerOrAdmin(auth, targetStore.userId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: No tienes permisos para eliminar productos de esta tienda',
        });
      }
      if (isStoreAdminSuspended(targetStore)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }
    }

    deletedProductIds.add(productId);

    // 1. Desvincular de order_items antes de borrar producto (ON DELETE CASCADE en BD elimina variantes y opciones)
    await prisma.orderItem.updateMany({
      where: { productId },
      data: { productId: null },
    }).catch(() => {});

    await prisma.product.delete({
      where: { id: productId },
    }).catch((e: any) => {
      console.warn(`[API] El producto ${productId} no se encontró en DB o ya fue eliminado:`, e?.message);
      return null;
    });

    if (Array.isArray(prod?.images) && prod.images.length > 0) {
      await deleteUnreferencedMediaUrls(prod.images).catch(() => {});
    }

    // 2. Sincronizar límites de producto y limpiar categorías vacías en 1 sola consulta SQL CTE
    const resolvedStoreId = prod?.storeId || targetStore?.id || '';
    if (resolvedStoreId && process.env.DATABASE_URL) {
      await prisma.$executeRawUnsafe(
        `WITH lim AS (
           SELECT public.sync_store_product_limits($1::text) AS ok
         )
         DELETE FROM "categories" c
         USING lim
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        resolvedStoreId
      ).catch(() => {});
    }

    return res.json({ success: true, deleted: true, productId });
  } catch (err: any) {
    console.error('Error in /api/products/delete:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar producto' });
  }
});

const sanitizeProductImageUrl = (url: any): string | null => {
  if (!url || typeof url !== 'string') return null;
  const clean = url.trim();
  if (clean.startsWith('blob:') || clean.startsWith('data:') || !clean) return null;
  return clean;
};

// Database API: Product Upsert with Server Role Verification (CTE + Bulk Variant SQL)
app.post('/api/products/sync', async (req, res) => {
  try {
    const { product, storeSlug } = req.body;
    if (!product || !product.id) {
      return res.status(400).json({ success: false, error: 'Falta producto o id' });
    }

    if (deletedProductIds.has(product.id)) {
      return res.json({ success: true, ignored: true, reason: 'deleted' });
    }

    const cleanSlug = (storeSlug || '').toLowerCase().trim();
    const hasDatabase = Boolean(process.env.DATABASE_URL);

    let store: { id: string; userId: string; isDisabled: boolean; disabledReason: string | null } | null = null;
    let existingProdOwner: { id: string; storeId: string; sortOrder: number; images: string[] } | null = null;

    const [combinedRows, auth] = await Promise.all([
      hasDatabase
        ? prisma.$queryRawUnsafe<any[]>(
            `SELECT
               s.id, s."userId", s."isDisabled", s."disabledReason",
               p.id AS "existingProdId", p."storeId" AS "existingProdStoreId", p."sortOrder" AS "existingSortOrder", p."images" AS "existingImages"
             FROM stores s
             LEFT JOIN products p ON p.id = $2
             WHERE s.username = $1 OR s.id = $1
             LIMIT 1`,
            cleanSlug,
            product.id
          )
        : Promise.all([
            prisma.store.findFirst({
              where: { OR: [{ username: cleanSlug }, { id: cleanSlug }] },
              select: { id: true, userId: true, isDisabled: true, disabledReason: true },
            }),
            prisma.product.findUnique({
              where: { id: product.id },
              select: { id: true, storeId: true, sortOrder: true, images: true },
            }),
          ]).then(([s, p]) =>
            s ? [{ ...s, existingProdId: p?.id || null, existingProdStoreId: p?.storeId || null, existingSortOrder: p?.sortOrder ?? 0, existingImages: p?.images || [] }] : []
          ),
      getVerifiedAuth(req, res),
    ]);

    const row = combinedRows?.[0];
    if (row) {
      store = {
        id: row.id,
        userId: row.userId,
        isDisabled: Boolean(row.isDisabled),
        disabledReason: row.disabledReason || null,
      };
      if (row.existingProdId) {
        existingProdOwner = {
          id: row.existingProdId,
          storeId: row.existingProdStoreId,
          sortOrder: Number(row.existingSortOrder) || 0,
          images: Array.isArray(row.existingImages) ? row.existingImages : [],
        };
      }
    }

    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({
        success: false,
        error: 'No autenticado o sesión expirada',
      });
    }

    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({
        success: false,
        error: 'Acceso denegado: No tienes permisos para modificar esta tienda',
      });
    }

    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({
        success: false,
        error: 'Cuenta suspendida por el administrador.',
      });
    }

    if (existingProdOwner && existingProdOwner.storeId !== store.id) {
      return res.status(403).json({
        success: false,
        error: 'Acceso denegado: El producto no pertenece a esta tienda',
      });
    }

    const categoryName = (product.category || 'General').trim() || 'General';
    const catSeedId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const hasStk = product.hasStock ?? false;
    const tracksStock = product.manageStock !== undefined ? Boolean(product.manageStock) : hasStk;
    const isPromo = product.productType === 'Promocional:';

    const cleanImgUrl = sanitizeProductImageUrl(product.imageUrl);
    const rawImgs = Array.isArray(product.images) ? product.images : [];
    const cleanImgs = rawImgs
      .map(sanitizeProductImageUrl)
      .filter((u: string | null): u is string => Boolean(u));

    const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
    const finalImgs = cleanImgs.length > 0 ? cleanImgs : (finalImgUrl ? [finalImgUrl] : []);

    const hasVariantsInput = Array.isArray(product.variants) && product.variants.length > 0;
    const incomingVarIds = hasVariantsInput
      ? product.variants.map((v: any) => v?.id).filter((id: any): id is string => typeof id === 'string' && id.length > 0)
      : [];
    const incomingOptIds = hasVariantsInput
      ? product.variants.flatMap((v: any) =>
          Array.isArray(v?.options)
            ? v.options.map((o: any) => o?.id).filter((id: any): id is string => typeof id === 'string' && id.length > 0)
            : []
        )
      : [];

    const hasExplicitSortOrder = typeof product.sortOrder === 'number' && Number.isFinite(product.sortOrder);
    const explicitSortOrder = hasExplicitSortOrder ? Math.trunc(product.sortOrder) : null;

    const saveProductPromise = hasDatabase
      ? (async () => {
          const rows = await prisma.$queryRawUnsafe<any[]>(
            `WITH cat AS (
               INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
               VALUES ($1, $2, $3, 0)
               ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
               RETURNING "id"
             ),
             next_sort AS (
               SELECT COALESCE($22::int4, COALESCE(MAX("sortOrder"), -1) + 1) AS val
               FROM "products"
               WHERE "storeId" = $2
             )
             INSERT INTO "products" (
               "id", "storeId", "categoryId", "name", "price", "description", "images", "productType",
               "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
               "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode", "sortOrder", "updatedAt"
             )
             SELECT
               $4, $2, cat.id, $5, $6::numeric(10,2), $7, $8::text[], $9,
               $10, $11, $12::int4, $13, $14::numeric(10,2), $15,
               $16::text[], $17, $18, $19, $20, $21, $23, $24, next_sort.val, NOW()
             FROM cat, next_sort
             ON CONFLICT ("id") DO UPDATE SET
               "categoryId" = EXCLUDED."categoryId",
               "name" = EXCLUDED."name",
               "price" = EXCLUDED."price",
               "description" = EXCLUDED."description",
               "images" = EXCLUDED."images",
               "productType" = EXCLUDED."productType",
               "isAvailable" = EXCLUDED."isAvailable",
               "hasStock" = EXCLUDED."hasStock",
               "stockQuantity" = EXCLUDED."stockQuantity",
               "manageStock" = EXCLUDED."manageStock",
               "previousPrice" = EXCLUDED."previousPrice",
               "isFeatured" = EXCLUDED."isFeatured",
               "badges" = EXCLUDED."badges",
               "isArchived" = EXCLUDED."isArchived",
               "weight" = EXCLUDED."weight",
               "depth" = EXCLUDED."depth",
               "height" = EXCLUDED."height",
               "width" = EXCLUDED."width",
               "sku" = EXCLUDED."sku",
               "barcode" = EXCLUDED."barcode",
               "sortOrder" = COALESCE($22::int4, "products"."sortOrder"),
               "updatedAt" = NOW()
             RETURNING *`,
            catSeedId,
            store.id,
            categoryName,
            product.id,
            product.name,
            Number(product.price) || 0,
            product.description || '',
            finalImgs,
            product.productType || 'Disponible:',
            product.isAvailable ?? true,
            hasStk,
            tracksStock ? (product.stockQuantity ?? null) : null,
            tracksStock ? (product.manageStock ?? false) : false,
            isPromo && product.previousPrice !== undefined && product.previousPrice !== null && Number.isFinite(Number(product.previousPrice))
              ? Number(product.previousPrice)
              : null,
            Boolean(product.isFeatured),
            product.badges || [],
            product.isArchived ?? false,
            product.weight || null,
            product.depth || null,
            product.height || null,
            product.width || null,
            explicitSortOrder,
            product.sku ? String(product.sku).trim() : null,
            product.barcode ? String(product.barcode).trim() : null
          );
          return rows?.[0] || { id: product.id, storeId: store.id, name: product.name };
        })()
      : prisma.product.upsert({
          where: { id: product.id },
          update: { name: product.name, price: product.price },
          create: { id: product.id, storeId: store.id, name: product.name, price: product.price },
        });

    const [saved, existingVariants, foreignVariants, foreignOptions] = await Promise.all([
      saveProductPromise,
      hasVariantsInput
        ? prisma.productVariant.findMany({
            where: { productId: product.id },
            select: {
              id: true,
              title: true,
              options: { select: { id: true, name: true } },
            },
          })
        : Promise.resolve([]),
      incomingVarIds.length > 0
        ? prisma.productVariant.findMany({
            where: { id: { in: incomingVarIds }, productId: { not: product.id } },
            select: { id: true },
          })
        : Promise.resolve([]),
      incomingOptIds.length > 0
        ? prisma.productVariantOption.findMany({
            where: { id: { in: incomingOptIds }, variant: { productId: { not: product.id } } },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);

    const postSaveOps: Promise<any>[] = [
      prisma.$executeRawUnsafe(
        `SELECT public.sync_store_product_limits($1::text)`,
        store.id
      ).catch(() => {}),
      prisma.$executeRawUnsafe(
        `DELETE FROM "categories" c
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        store.id
      ).catch(() => {}),
    ];

    if (hasVariantsInput && hasDatabase) {
      const nowTs = Date.now();
      const rand = Math.random().toString(36).slice(2, 6);
      const variantById = new Map(existingVariants.map((ev) => [ev.id, ev]));
      const variantByTitle = new Map(existingVariants.map((ev) => [ev.title, ev]));
      const foreignVarIdSet = new Set(foreignVariants.map((fv) => fv.id));
      const foreignOptIdSet = new Set(foreignOptions.map((fo) => fo.id));

      const seenVarTitles = new Set<string>();
      const vIds: string[] = [];
      const vTitles: string[] = [];
      const vReq: boolean[] = [];
      const vSelType: string[] = [];
      const vMinSel: Array<number | null> = [];
      const vMaxSel: Array<number | null> = [];
      const vSort: number[] = [];

      const oIds: string[] = [];
      const oVarIds: string[] = [];
      const oNames: string[] = [];
      const oPrices: number[] = [];
      const oHasStk: boolean[] = [];
      const oStkQty: Array<number | null> = [];
      const oVis: boolean[] = [];
      const oSort: number[] = [];
      const oSkus: Array<string | null> = [];
      const oBarcodes: Array<string | null> = [];

      product.variants.forEach((v: any, vIdx: number) => {
        const baseTitle = String(v?.title || '').trim() || `Variante ${vIdx + 1}`;
        let safeTitle = baseTitle;
        let suffix = 2;
        while (seenVarTitles.has(safeTitle.toLowerCase())) {
          safeTitle = `${baseTitle} (${suffix++})`;
        }
        seenVarTitles.add(safeTitle.toLowerCase());

        const rawVId = v.id && !foreignVarIdSet.has(v.id) ? v.id : `var_${nowTs}_${rand}_${vIdx}`;
        const existingVar = variantById.get(rawVId) || variantByTitle.get(safeTitle);
        const resolvedVId = existingVar?.id || rawVId;

        vIds.push(resolvedVId);
        vTitles.push(safeTitle);
        vReq.push(v.isRequired ?? false);
        vSelType.push(v.selectionType || 'una');
        vMinSel.push(v.minSelections ?? null);
        vMaxSel.push(v.maxSelections ?? null);
        vSort.push(vIdx);

        if (Array.isArray(v.options) && v.options.length > 0) {
          const existingOptions = existingVar?.options || [];
          const optById = new Map(existingOptions.map((eo) => [eo.id, eo.id]));
          const optByName = new Map(existingOptions.map((eo) => [eo.name, eo.id]));
          const seenOptNames = new Set<string>();

          v.options.forEach((opt: any, oIdx: number) => {
            const baseOptName = String(opt?.name || '').trim() || `Opción ${oIdx + 1}`;
            let safeOptName = baseOptName;
            let optSuffix = 2;
            while (seenOptNames.has(safeOptName.toLowerCase())) {
              safeOptName = `${baseOptName} (${optSuffix++})`;
            }
            seenOptNames.add(safeOptName.toLowerCase());

            const rawOptId = opt.id && !foreignOptIdSet.has(opt.id) ? opt.id : `opt_${nowTs}_${rand}_${vIdx}_${oIdx}`;
            const resolvedOptId = optById.get(rawOptId) || optByName.get(safeOptName) || rawOptId;
            const optHasStk = opt.hasStock ?? false;

            oIds.push(resolvedOptId);
            oVarIds.push(resolvedVId);
            oNames.push(safeOptName);
            oPrices.push(Number(opt.price) || 0);
            oHasStk.push(optHasStk);
            oStkQty.push(optHasStk ? (opt.stockQuantity ?? null) : null);
            oVis.push(opt.visible ?? true);
            oSort.push(oIdx);
            oSkus.push(opt.sku ? String(opt.sku).trim() : null);
            oBarcodes.push(opt.barcode ? String(opt.barcode).trim() : null);
          });
        }
      });

      if (vIds.length > 0) {
        postSaveOps.push(
          prisma.$executeRawUnsafe(
            `WITH v_up AS (
               INSERT INTO "product_variants" (
                 "id", "productId", "title", "isRequired", "selectionType", "minSelections", "maxSelections", "sortOrder"
               )
               SELECT
                 v.id, $1, v.title, v.is_req, v.sel_type::"VariantSelectionType", v.min_sel, v.max_sel, v.sort_ord
               FROM unnest(
                 $2::text[], $3::text[], $4::boolean[], $5::text[], $6::int4[], $7::int4[], $8::int4[]
               ) AS v(id, title, is_req, sel_type, min_sel, max_sel, sort_ord)
               ON CONFLICT ("id") DO UPDATE SET
                 "title" = EXCLUDED."title",
                 "isRequired" = EXCLUDED."isRequired",
                 "selectionType" = EXCLUDED."selectionType",
                 "minSelections" = EXCLUDED."minSelections",
                 "maxSelections" = EXCLUDED."maxSelections",
                 "sortOrder" = EXCLUDED."sortOrder"
               RETURNING "id"
             )
             INSERT INTO "product_variant_options" (
               "id", "variantId", "name", "price", "hasStock", "stockQuantity", "visible", "sortOrder", "sku", "barcode"
             )
             SELECT
               o.id, v_up.id, o.name, o.price::numeric(10,2), o.has_stk, o.stk_qty, o.vis, o.sort_ord, o.sku, o.barcode
             FROM unnest(
               $9::text[], $10::text[], $11::text[], $12::numeric[], $13::boolean[], $14::int4[], $15::boolean[], $16::int4[], $17::text[], $18::text[]
             ) AS o(id, var_id, name, price, has_stk, stk_qty, vis, sort_ord, sku, barcode)
             JOIN v_up ON v_up.id = o.var_id
             ON CONFLICT ("id") DO UPDATE SET
               "name" = EXCLUDED."name",
               "price" = EXCLUDED."price",
               "hasStock" = EXCLUDED."hasStock",
               "stockQuantity" = EXCLUDED."stockQuantity",
               "visible" = EXCLUDED."visible",
               "sortOrder" = EXCLUDED."sortOrder",
               "sku" = EXCLUDED."sku",
               "barcode" = EXCLUDED."barcode"`,
            product.id,
            vIds,
            vTitles,
            vReq,
            vSelType,
            vMinSel,
            vMaxSel,
            vSort,
            oIds,
            oVarIds,
            oNames,
            oPrices,
            oHasStk,
            oStkQty,
            oVis,
            oSort,
            oSkus,
            oBarcodes
          )
        );
      }
    }

    await Promise.all(postSaveOps);

    if (existingProdOwner?.images?.length) {
      const keptImageSet = new Set(finalImgs.map((u: string) => u.trim()));
      const removedImages = existingProdOwner.images.filter(
        (u) => typeof u === 'string' && u.trim() && !keptImageSet.has(u.trim())
      );
      if (removedImages.length > 0) {
        await deleteUnreferencedMediaUrls(removedImages).catch(() => {});
      }
    }

    return res.json({ success: true, product: { ...saved, categoryName } });
  } catch (err: any) {
    console.error('Error in /api/products/sync:', err);
    const rawMsg = err?.meta?.message || err?.message || 'Error al sincronizar producto';
    const isLimitErr = /l[ií]mite de \d+ productos/i.test(rawMsg);
    return res.status(isLimitErr ? 400 : 500).json({ success: false, error: rawMsg });
  }
});

// Database API: Sincronización masiva de productos en 1-2 consultas SQL (edición masiva, stock, CSV, renombrar categoría)
app.post('/api/products/bulk-sync', async (req, res) => {
  try {
    const { products: incomingProducts, storeSlug } = req.body || {};
    const cleanSlug = (storeSlug || '').toLowerCase().trim();
    const [auth, store] = await Promise.all([
      getVerifiedAuth(req, res),
      cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
    ]);

    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }
    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: No tienes permisos para modificar esta tienda' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    if (!Array.isArray(incomingProducts) || incomingProducts.length === 0) {
      return res.json({ success: true, count: 0 });
    }

    const filtered = incomingProducts.filter((p: any) => p && p.id && !deletedProductIds.has(p.id));
    if (filtered.length === 0) {
      return res.json({ success: true, count: 0 });
    }

    const prodIds = filtered.map((p: any) => String(p.id));
    const existingProds = await prisma.product.findMany({
      where: { id: { in: prodIds } },
      select: { id: true, storeId: true, images: true },
    });
    const foreign = existingProds.find((ep) => ep.storeId !== store.id);
    if (foreign) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: uno o más productos no pertenecen a esta tienda' });
    }
    const existingIdSet = new Set(existingProds.map((ep) => ep.id));
    const existingImagesById = new Map(existingProds.map((ep) => [ep.id, Array.isArray(ep.images) ? ep.images : []]));

    const uniqueCatNames = Array.from(
      new Set(filtered.map((p: any) => (String(p.category || 'General').trim() || 'General')))
    );

    if (process.env.DATABASE_URL) {
      const catSeedIds = uniqueCatNames.map((_, idx) => `cat_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`);
      const catRows = await prisma.$queryRawUnsafe<Array<{ id: string; name: string }>>(
        `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
         SELECT v.id, $1, v.name, 0
         FROM unnest($2::text[], $3::text[]) AS v(id, name)
         ON CONFLICT ("storeId", "name") DO UPDATE SET "name" = EXCLUDED."name"
         RETURNING "id", "name"`,
        store.id,
        catSeedIds,
        uniqueCatNames
      );
      const catIdByName = new Map(catRows.map((c) => [c.name, c.id]));

      const toUpdate = filtered.filter((p: any) => existingIdSet.has(String(p.id)));
      const toInsert = filtered.filter((p: any) => !existingIdSet.has(String(p.id)));

      const buildArrays = (list: any[]) => {
        const ids: string[] = [];
        const catIds: Array<string | null> = [];
        const names: string[] = [];
        const prices: number[] = [];
        const descs: string[] = [];
        const imgsJson: string[] = [];
        const pTypes: string[] = [];
        const avails: boolean[] = [];
        const hasStks: boolean[] = [];
        const stkQtys: Array<number | null> = [];
        const mgrStks: boolean[] = [];
        const prevPrices: Array<number | null> = [];
        const featFlags: boolean[] = [];
        const badgesJson: string[] = [];
        const archFlags: boolean[] = [];
        const weights: Array<string | null> = [];
        const depths: Array<string | null> = [];
        const heights: Array<string | null> = [];
        const widths: Array<string | null> = [];
        const skus: Array<string | null> = [];
        const barcodes: Array<string | null> = [];
        const sorts: Array<number | null> = [];

        for (const p of list) {
          const catName = String(p.category || 'General').trim() || 'General';
          const hasStk = p.hasStock ?? false;
          const tracksStock = p.manageStock !== undefined ? Boolean(p.manageStock) : hasStk;
          const isPromo = p.productType === 'Promocional:';
          const cleanImgUrl = sanitizeProductImageUrl(p.imageUrl);
          const rawImgs = Array.isArray(p.images) ? p.images : [];
          const cleanImgs = rawImgs.map(sanitizeProductImageUrl).filter((u: string | null): u is string => Boolean(u));
          const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
          const finalImgs = cleanImgs.length > 0 ? cleanImgs : (finalImgUrl ? [finalImgUrl] : []);

          ids.push(String(p.id));
          catIds.push(catIdByName.get(catName) || null);
          names.push(String(p.name || 'Producto'));
          prices.push(Number(p.price) || 0);
          descs.push(p.description || '');
          imgsJson.push(JSON.stringify(finalImgs));
          pTypes.push(p.productType || 'Disponible:');
          avails.push(p.isAvailable ?? true);
          hasStks.push(hasStk);
          stkQtys.push(tracksStock ? (p.stockQuantity ?? null) : null);
          mgrStks.push(tracksStock ? (p.manageStock ?? false) : false);
          prevPrices.push(
            isPromo && p.previousPrice !== undefined && p.previousPrice !== null && Number.isFinite(Number(p.previousPrice))
              ? Number(p.previousPrice)
              : null
          );
          featFlags.push(Boolean(p.isFeatured));
          badgesJson.push(JSON.stringify(Array.isArray(p.badges) ? p.badges : []));
          archFlags.push(p.isArchived ?? false);
          weights.push(p.weight || null);
          depths.push(p.depth || null);
          heights.push(p.height || null);
          widths.push(p.width || null);
          skus.push(typeof p.sku === 'string' && p.sku.trim() ? p.sku.trim() : null);
          barcodes.push(typeof p.barcode === 'string' && p.barcode.trim() ? p.barcode.trim() : null);
          sorts.push(typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder) ? Math.trunc(p.sortOrder) : null);
        }

        return { ids, catIds, names, prices, descs, imgsJson, pTypes, avails, hasStks, stkQtys, mgrStks, prevPrices, featFlags, badgesJson, archFlags, weights, depths, heights, widths, skus, barcodes, sorts };
      };

      const dbOps: Promise<any>[] = [];

      if (toUpdate.length > 0) {
        const u = buildArrays(toUpdate);
        dbOps.push(
          prisma.$executeRawUnsafe(
            `UPDATE "products" AS p SET
               "categoryId" = v.cat_id,
               "name" = v.name,
               "price" = v.price::numeric(10,2),
               "description" = v.descr,
               "images" = ARRAY(SELECT jsonb_array_elements_text(v.imgs::jsonb)),
               "productType" = v.ptype,
               "isAvailable" = v.avail,
               "hasStock" = v.has_stk,
               "stockQuantity" = v.stk_qty,
               "manageStock" = v.mgr_stk,
               "previousPrice" = v.prev_price::numeric(10,2),
               "isFeatured" = v.feat,
               "badges" = ARRAY(SELECT jsonb_array_elements_text(v.badges::jsonb)),
               "isArchived" = v.arch,
               "weight" = v.weight,
               "depth" = v.depth,
               "height" = v.height,
               "width" = v.width,
               "sku" = v.sku,
               "barcode" = v.barcode,
               "sortOrder" = COALESCE(v.sort_ord, p."sortOrder"),
               "updatedAt" = NOW()
             FROM unnest(
               $1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[],
               $6::text[], $7::text[], $8::boolean[], $9::boolean[], $10::int4[],
               $11::boolean[], $12::numeric[], $13::boolean[], $14::text[], $15::boolean[],
               $16::text[], $17::text[], $18::text[], $19::text[], $20::text[],
               $21::text[], $22::int4[]
             ) AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord)
             WHERE p.id = v.id AND p."storeId" = $23`,
            u.ids, u.catIds, u.names, u.prices, u.descs,
            u.imgsJson, u.pTypes, u.avails, u.hasStks, u.stkQtys,
            u.mgrStks, u.prevPrices, u.featFlags, u.badgesJson, u.archFlags,
            u.weights, u.depths, u.heights, u.widths, u.skus, u.barcodes, u.sorts, store.id
          )
        );
      }

      if (toInsert.length > 0) {
        const ins = buildArrays(toInsert);
        dbOps.push(
          prisma.$executeRawUnsafe(
            `WITH base_sort AS (
               SELECT COALESCE(MAX("sortOrder"), -1) + 1 AS start_ord
               FROM "products"
               WHERE "storeId" = $23
             )
             INSERT INTO "products" (
               "id", "storeId", "categoryId", "name", "price", "description", "images", "productType",
               "isAvailable", "hasStock", "stockQuantity", "manageStock", "previousPrice", "isFeatured",
               "badges", "isArchived", "weight", "depth", "height", "width", "sku", "barcode", "sortOrder", "updatedAt"
             )
             SELECT
               v.id, $23, v.cat_id, v.name, v.price::numeric(10,2), v.descr,
               ARRAY(SELECT jsonb_array_elements_text(v.imgs::jsonb)),
               v.ptype, v.avail, v.has_stk, v.stk_qty, v.mgr_stk, v.prev_price::numeric(10,2), v.feat,
               ARRAY(SELECT jsonb_array_elements_text(v.badges::jsonb)),
               v.arch, v.weight, v.depth, v.height, v.width, v.sku, v.barcode,
               COALESCE(v.sort_ord, base_sort.start_ord + (v.rn - 1)::int4), NOW()
             FROM unnest(
               $1::text[], $2::text[], $3::text[], $4::numeric[], $5::text[],
               $6::text[], $7::text[], $8::boolean[], $9::boolean[], $10::int4[],
               $11::boolean[], $12::numeric[], $13::boolean[], $14::text[], $15::boolean[],
               $16::text[], $17::text[], $18::text[], $19::text[], $20::text[],
               $21::text[], $22::int4[]
             ) WITH ORDINALITY AS v(id, cat_id, name, price, descr, imgs, ptype, avail, has_stk, stk_qty, mgr_stk, prev_price, feat, badges, arch, weight, depth, height, width, sku, barcode, sort_ord, rn),
             base_sort
             ON CONFLICT ("id") DO UPDATE SET
               "categoryId" = EXCLUDED."categoryId",
               "name" = EXCLUDED."name",
               "price" = EXCLUDED."price",
               "sku" = EXCLUDED."sku",
               "barcode" = EXCLUDED."barcode",
               "updatedAt" = NOW()`,
            ins.ids, ins.catIds, ins.names, ins.prices, ins.descs,
            ins.imgsJson, ins.pTypes, ins.avails, ins.hasStks, ins.stkQtys,
            ins.mgrStks, ins.prevPrices, ins.featFlags, ins.badgesJson, ins.archFlags,
            ins.weights, ins.depths, ins.heights, ins.widths, ins.skus, ins.barcodes, ins.sorts, store.id
          )
        );
      }

      if (dbOps.length > 0) {
        await Promise.all(dbOps);
      }

      await prisma.$executeRawUnsafe(
        `WITH lim AS (
           SELECT public.sync_store_product_limits($1::text) AS ok
         )
         DELETE FROM "categories" c
         USING lim
         WHERE c."storeId" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
           )`,
        store.id
      ).catch(() => {});

      // Limpiar imágenes de productos que hayan sido removidas/reemplazadas en el bulk-sync
      const removedBulkImages: string[] = [];
      for (const p of toUpdate) {
        const oldImgs = existingImagesById.get(String(p.id)) || [];
        if (oldImgs.length === 0) continue;
        const cleanImgUrl = sanitizeProductImageUrl(p.imageUrl);
        const rawImgs = Array.isArray(p.images) ? p.images : [];
        const cleanImgs: string[] = rawImgs.map(sanitizeProductImageUrl).filter((u: string | null): u is string => Boolean(u));
        const finalImgUrl = cleanImgUrl || (cleanImgs.length > 0 ? cleanImgs[0] : null);
        const finalImgs: string[] = cleanImgs.length > 0 ? cleanImgs : (finalImgUrl ? [finalImgUrl] : []);
        const keptSet = new Set(finalImgs.map((u: string) => u.trim()));
        for (const oldU of oldImgs) {
          if (typeof oldU === 'string' && oldU.trim() && !keptSet.has(oldU.trim())) {
            removedBulkImages.push(oldU.trim());
          }
        }
      }
      if (removedBulkImages.length > 0) {
        await deleteUnreferencedMediaUrls(removedBulkImages).catch(() => {});
      }
    }

    return res.json({ success: true, count: filtered.length });
  } catch (err: any) {
    console.error('Error in /api/products/bulk-sync:', err);
    const rawMsg = err?.meta?.message || err?.message || 'Error al sincronizar productos masivamente';
    const isLimitErr = /l[ií]mite de \d+ productos/i.test(rawMsg);
    return res.status(isLimitErr ? 400 : 500).json({ success: false, error: rawMsg });
  }
});

// Database API: Persiste orden de categorías y orden/categoría de productos en 1 sola consulta SQL CTE
app.post('/api/catalog/reorder', async (req, res) => {
  try {
    const { storeSlug, categories: orderedCategories, products: orderedProducts } = req.body || {};
    if (!storeSlug || (!Array.isArray(orderedCategories) && !Array.isArray(orderedProducts))) {
      return res.status(400).json({ success: false, error: 'Faltan datos de ordenamiento' });
    }

    const cleanSlug = String(storeSlug).toLowerCase().trim();
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);

    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: No tienes permisos para modificar esta tienda' });
    }

    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    const prodList: Array<{ id: string; category: string; sortOrder: number }> = Array.isArray(orderedProducts)
      ? orderedProducts.map((p: any, idx: number) => ({
          id: String(p.id),
          category: (String(p.category || 'General').trim() || 'General'),
          sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : idx,
        }))
      : [];

    const activeCatLower = new Set(prodList.map((p) => p.category.toLowerCase()));
    const rawCats: string[] = Array.isArray(orderedCategories)
      ? orderedCategories.map((c: any) => String(c || '').trim()).filter(Boolean)
      : [];

    const finalCatNames: string[] = [];
    const seenLower = new Set<string>();
    for (const c of rawCats) {
      const low = c.toLowerCase();
      if (!seenLower.has(low) && (activeCatLower.size === 0 || activeCatLower.has(low))) {
        seenLower.add(low);
        finalCatNames.push(c);
      }
    }
    for (const p of prodList) {
      const low = p.category.toLowerCase();
      if (!seenLower.has(low)) {
        seenLower.add(low);
        finalCatNames.push(p.category);
      }
    }

    if (process.env.DATABASE_URL) {
      const nowTs = Date.now();
      const catSeedIds = finalCatNames.map((_, idx) => `cat_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 5)}`);
      const catOrders = finalCatNames.map((_, idx) => idx);
      const keepCatLowerList = finalCatNames.map((c) => c.toLowerCase());

      const prodIds = prodList.map((p) => p.id);
      const prodCatLowers = prodList.map((p) => p.category.toLowerCase());
      const prodSortOrders = prodList.map((p) => p.sortOrder);

      await prisma.$executeRawUnsafe(
        `WITH up_cats AS (
           INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
           SELECT v.id, $1, v.name, v.sort_ord
           FROM unnest($2::text[], $3::text[], $4::int4[]) AS v(id, name, sort_ord)
           ON CONFLICT ("storeId", "name") DO UPDATE SET "sortOrder" = EXCLUDED."sortOrder"
           RETURNING "id", LOWER(TRIM("name")) AS low_name
         ),
         all_cats AS (
           SELECT id, low_name FROM up_cats
           UNION
           SELECT id, LOWER(TRIM(name)) AS low_name FROM "categories" WHERE "storeId" = $1
         ),
         upd_prods AS (
           UPDATE "products" AS p
           SET "categoryId" = c.id,
               "sortOrder" = vp.sort_ord,
               "updatedAt" = NOW()
           FROM unnest($5::text[], $6::text[], $7::int4[]) AS vp(id, cat_low, sort_ord)
           LEFT JOIN all_cats c ON c.low_name = vp.cat_low
           WHERE p.id = vp.id AND p."storeId" = $1
         )
         DELETE FROM "categories" c
         WHERE c."storeId" = $1
           AND ($8::text[] IS NULL OR cardinality($8::text[]) = 0 OR LOWER(TRIM(c.name)) <> ALL($8::text[]))
           AND NOT EXISTS (
             SELECT 1 FROM "products" p
             WHERE p."storeId" = $1
               AND p."categoryId" = c.id
               AND (cardinality($5::text[]) = 0 OR p.id <> ALL($5::text[]))
           )`,
        store.id,
        catSeedIds,
        finalCatNames,
        catOrders,
        prodIds,
        prodCatLowers,
        prodSortOrders,
        keepCatLowerList
      );

      return res.json({ success: true });
    }

    return res.json({ success: true });
  } catch (err: any) {
    console.error('Error in /api/catalog/reorder:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar el orden del catálogo' });
  }
});

// ============================================================================
// Fast Merchant Endpoints: Categorías, Saldo/Movimientos, Planes y Feedback
// ============================================================================

app.post('/api/categories', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { storeSlug, name } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanName || !cleanSlug) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
    if (!auth.isAdmin && isStoreAdminSuspended(store)) return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });

    const newId = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (process.env.DATABASE_URL) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
         VALUES ($1, $2, $3, 0)
         ON CONFLICT ("storeId", "name") DO NOTHING`,
        newId,
        store.id,
        cleanName
      );
    }
    return res.json({ success: true });
  } catch (err: any) {
    console.error('Error in POST /api/categories:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al crear categoría' });
  }
});

app.post('/api/categories/rename', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { storeSlug, oldName, newName } = req.body || {};
    const cleanOld = String(oldName || '').trim();
    const cleanNew = String(newName || '').trim();
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanOld || !cleanNew || !cleanSlug) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
    if (!auth.isAdmin && isStoreAdminSuspended(store)) return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });

    await prisma.$transaction(async (tx) => {
      await tx.category.updateMany({
        where: { storeId: store.id, name: cleanOld },
        data: { name: cleanNew },
      });
      // Mantener categoryNames en promociones sincronizado con el renombre de categoría
      const impactedPromos = await tx.promotion.findMany({
        where: { storeId: store.id },
        select: {
          id: true,
          categoryNames: true,
          promotionCategories: { include: { category: { select: { name: true } } } },
        },
      });
      for (const pr of impactedPromos) {
        const relNames = pr.promotionCategories.map((pc) => pc.category.name).filter(Boolean);
        const currentJsonNames = Array.isArray(pr.categoryNames) ? (pr.categoryNames as any[]).map(String) : [];
        const hasOld = currentJsonNames.some((n) => n.toLowerCase() === cleanOld.toLowerCase());
        if (relNames.length > 0 || hasOld) {
          const updatedList = Array.from(
            new Set([
              ...relNames,
              ...currentJsonNames.map((n) => (n.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : n)),
            ])
          ).filter((n) => n.toLowerCase() !== cleanOld.toLowerCase() || n === cleanNew);
          await tx.promotion.update({
            where: { id: pr.id },
            data: { categoryNames: updatedList as any },
          });
        }
      }
    });
    return res.json({ success: true });
  } catch (err: any) {
    console.error('Error in POST /api/categories/rename:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al renombrar categoría' });
  }
});

app.post('/api/balance/transactions', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { storeSlug, transaction } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !transaction || !transaction.id || !transaction.type) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
    if (!auth.isAdmin && isStoreAdminSuspended(store)) return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });

    const allowedMerchantTypes = ['recarga_yape', 'recarga_transferencia', 'pago_plan'];
    if (!auth.isAdmin && !allowedMerchantTypes.includes(String(transaction.type))) {
      return res.status(403).json({ success: false, error: 'Tipo de transacción no permitido' });
    }

    const rawReceiptUrl =
      typeof transaction.receiptUrl === 'string' && transaction.receiptUrl.trim()
        ? transaction.receiptUrl.trim()
        : null;
    if (rawReceiptUrl && !isValidPrivateMediaUrl(rawReceiptUrl)) {
      return res.status(400).json({
        success: false,
        error: 'URL de comprobante inválida: debe guardarse como recurso privado cifrado.',
      });
    }

    const cleanOpCode =
      typeof transaction.operationCode === 'string' && transaction.operationCode.trim()
        ? transaction.operationCode.trim()
        : null;

    if (
      cleanOpCode &&
      (transaction.type === 'recarga_yape' || transaction.type === 'recarga_transferencia') &&
      process.env.DATABASE_URL
    ) {
      const duplicateTx = await prisma.balanceTransaction.findFirst({
        where: {
          storeId: store.id,
          operationCode: { equals: cleanOpCode, mode: 'insensitive' },
          status: { in: ['pendiente_verificacion', 'completado'] },
        },
        select: { id: true, status: true },
      });
      if (duplicateTx) {
        return res.status(409).json({
          success: false,
          error: 'Ya existe una recarga registrada con este código de operación.',
        });
      }
    }

    const created = await prisma.balanceTransaction.create({
      data: {
        id: String(transaction.id),
        storeId: store.id,
        type: transaction.type,
        title: String(transaction.title || 'Movimiento'),
        amount: Number(transaction.amount) || 0,
        bonusAmount: transaction.bonusAmount != null ? Number(transaction.bonusAmount) : null,
        status: auth.isAdmin && transaction.status ? transaction.status : 'pendiente_verificacion',
        receiptUrl: rawReceiptUrl,
        receiptName: transaction.receiptName || null,
        operationCode: cleanOpCode,
        planName: transaction.planName || null,
        approvedAt: auth.isAdmin && transaction.approvedAt ? transaction.approvedAt : null,
      },
    });
    return res.json({ success: true, transaction: created });
  } catch (err: any) {
    console.error('Error in POST /api/balance/transactions:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al registrar transacción' });
  }
});

app.post('/api/plans/pay-balance', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { storeSlug, amountPEN, planName, billingCycle, txId } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !planName || !billingCycle) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
    if (!auth.isAdmin && isStoreAdminSuspended(store)) return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });

    const normalizedPlan = String(planName).toLowerCase();
    const planKey = normalizedPlan.includes('premium')
      ? 'premium'
      : normalizedPlan.includes('comercial')
      ? 'comercial'
      : normalizedPlan.includes('inicial')
      ? 'inicial'
      : 'gratuito';
    const normalizedCycle =
      billingCycle === 'anual' ? 'anual' : billingCycle === 'trimestral' ? 'trimestral' : 'mensual';

    let authoritativeAmount = Number(amountPEN) || 0;
    if (process.env.DATABASE_URL) {
      const dbPlan = await prisma.planConfig.findFirst({
        where: { planKey: { equals: planKey, mode: 'insensitive' }, isActive: true },
      });
      if (!dbPlan) {
        return res.status(400).json({ success: false, error: 'El plan seleccionado no existe o no está activo.' });
      }
      authoritativeAmount =
        planKey === 'gratuito'
          ? 0
          : normalizedCycle === 'anual'
          ? Number(dbPlan.anualTotalPricePEN || 0)
          : normalizedCycle === 'trimestral'
          ? Number(dbPlan.trimestralTotalPricePEN || 0)
          : Number(dbPlan.monthlyRatePEN || 0);
    }

    const targetDate = new Date();
    const monthsToAdd = normalizedCycle === 'anual' ? 12 : normalizedCycle === 'trimestral' ? 3 : 1;
    targetDate.setMonth(targetDate.getMonth() + monthsToAdd);
    const resolvedExpiry = planKey === 'gratuito' ? null : targetDate.toISOString();
    const resolvedTxId =
      typeof txId === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(txId.trim()) ? txId.trim() : `TX-${Date.now()}`;
    const verifiedCallerId = auth.dbUser?.id || auth.user.id;

    const rows = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('request.jwt.claim.sub', $1, true)`, verifiedCallerId);
      return tx.$queryRawUnsafe<Array<{ result: any }>>(
        `SELECT public.pay_plan_with_balance($1::text, $2::numeric, $3::text, $4::text, $5::text, $6::text, $7::timestamptz) AS result`,
        store.username || cleanSlug,
        authoritativeAmount,
        resolvedTxId,
        `Pago ${planName} (Saldo)`,
        planName,
        normalizedCycle,
        resolvedExpiry
      );
    });
    const rpcRes = rows?.[0]?.result;
    if (!rpcRes?.success) {
      return res.status(400).json({ success: false, error: rpcRes?.error || 'Saldo insuficiente o error al procesar pago.' });
    }
    return res.json({
      success: true,
      newBalance: Number(rpcRes.newBalance),
      txId: rpcRes.txId || resolvedTxId,
      expiryDate: rpcRes.expiryDate || resolvedExpiry,
    });
  } catch (err: any) {
    console.error('Error in POST /api/plans/pay-balance:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al procesar pago del plan' });
  }
});

app.post('/api/plans/cancel', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { storeSlug } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const verifiedCallerId = auth.dbUser?.id || auth.user.id;
    const rows = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('request.jwt.claim.sub', $1, true)`, verifiedCallerId);
      return tx.$queryRawUnsafe<Array<{ result: any }>>(
        `SELECT public.cancel_and_downgrade_to_free_plan($1::text) AS result`,
        store.id
      );
    });
    return res.json({ success: true, subscription: rows?.[0]?.result || null });
  } catch (err: any) {
    console.error('Error in POST /api/plans/cancel:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cancelar plan' });
  }
});

app.post('/api/feedbacks', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }

    const { storeSlug, message } = req.body || {};
    const cleanMessage = String(message || '').trim();
    if (!cleanMessage) return res.status(400).json({ success: false, error: 'Falta el mensaje' });

    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    const store = cleanSlug ? await getCachedStoreSummary(cleanSlug) : null;

    await prisma.feedback.create({
      data: {
        storeId: store?.id || null,
        userId: auth.user.id,
        message: cleanMessage,
      },
    });
    return res.json({ success: true });
  } catch (err: any) {
    console.error('Error in POST /api/feedbacks:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al enviar comentario' });
  }
});

const migratedCouponsStoreIds = new Set<string>();
const memoryPromotionsByStore = new Map<string, any[]>();
const memoryPromotionHistoryByStore = new Map<string, any[]>();

function mapDbPromotionRow(row: any) {
  if (!row) return null;
  const parseArr = (v: any): string[] => {
    if (Array.isArray(v)) return v.map(String);
    if (typeof v === 'string') {
      try {
        const parsed = JSON.parse(v);
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [];
      }
    }
    return [];
  };
  const relProductIds = Array.isArray(row.promotionProducts)
    ? row.promotionProducts.filter((pp: any) => !pp.isExcluded).map((pp: any) => String(pp.productId))
    : Array.isArray(row.normalizedProductIds)
      ? row.normalizedProductIds.map(String)
      : null;
  const relExcludedIds = Array.isArray(row.promotionProducts)
    ? row.promotionProducts.filter((pp: any) => pp.isExcluded).map((pp: any) => String(pp.productId))
    : Array.isArray(row.normalizedExcludedProductIds)
      ? row.normalizedExcludedProductIds.map(String)
      : null;
  const relCategoryNames = Array.isArray(row.promotionCategories)
    ? row.promotionCategories.map((pc: any) => String(pc?.category?.name || '')).filter(Boolean)
    : Array.isArray(row.normalizedCategoryNames)
      ? row.normalizedCategoryNames.map(String).filter(Boolean)
      : null;

  const productIds =
    relProductIds && relProductIds.length > 0 ? relProductIds : parseArr(row.productIds);
  const excludedProductIds =
    relExcludedIds && relExcludedIds.length > 0 ? relExcludedIds : parseArr(row.excludedProductIds);
  const categoryNames =
    relCategoryNames && relCategoryNames.length > 0 ? relCategoryNames : parseArr(row.categoryNames);

  return {
    id: String(row.id),
    storeId: String(row.storeId || ''),
    name: String(row.name || ''),
    type: String(row.type || 'descuento'),
    discountMode: row.discountMode ? String(row.discountMode) : 'porcentaje',
    discountValue: row.discountValue != null ? Number(row.discountValue) : 0,
    minPurchase: row.minPurchase != null ? Number(row.minPurchase) : null,
    maxDiscountCap: row.maxDiscountCap != null ? Number(row.maxDiscountCap) : null,
    buyQuantity: row.buyQuantity != null ? Number(row.buyQuantity) : undefined,
    payQuantity: row.payQuantity != null ? Number(row.payQuantity) : undefined,
    giftDescription: row.giftDescription != null ? String(row.giftDescription) : undefined,
    scope: String(row.scope || 'todo_catalogo'),
    productIds,
    tagFilterMode: String(row.tagFilterMode || 'todos'),
    categoryNames,
    excludedProductIds,
    firstPurchaseOnly: Boolean(row.firstPurchaseOnly),
    code: row.code ? String(row.code) : null,
    startDate: row.startDate ? String(row.startDate) : null,
    endDate: row.endDate ? String(row.endDate) : null,
    maxTotalUses: row.maxTotalUses != null ? Number(row.maxTotalUses) : null,
    maxUsesPerCustomer: row.maxUsesPerCustomer != null ? Number(row.maxUsesPerCustomer) : null,
    isActive: row.isActive !== false,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || new Date().toISOString()),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || new Date().toISOString()),
  };
}

function mapDbHistoryRow(row: any) {
  if (!row) return null;
  let prevPromo: any = null;
  if (row.previousPromotion) {
    if (typeof row.previousPromotion === 'string') {
      try { prevPromo = JSON.parse(row.previousPromotion); } catch { prevPromo = null; }
    } else {
      prevPromo = row.previousPromotion;
    }
  }
  return {
    id: String(row.id),
    action: String(row.action || 'create'),
    summary: String(row.summary || ''),
    actorLabel: String(row.actorLabel || 'Tú · desde el panel'),
    targetPromotionId: String(row.targetPromotionId || ''),
    previousPromotion: prevPromo,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || new Date().toISOString()),
  };
}

async function syncLegacyCouponsToPromotions(storeId: string): Promise<void> {
  if (!process.env.DATABASE_URL || migratedCouponsStoreIds.has(storeId)) return;
  migratedCouponsStoreIds.add(storeId);
  try {
    const legacyCoupons = await prisma.coupon.findMany({ where: { storeId } });
    if (!legacyCoupons || legacyCoupons.length === 0) return;
    const existingPromos = await prisma.promotion.findMany({
      where: { storeId },
      select: { id: true, code: true },
    });
    const existingCodes = new Set(
      existingPromos
        .map((p) => (p.code ? String(p.code).trim().toUpperCase() : ''))
        .filter(Boolean)
    );
    const existingIds = new Set(existingPromos.map((p) => p.id));

    for (const c of legacyCoupons) {
      const upperCode = String(c.code || '').trim().toUpperCase();
      if (!upperCode) continue;
      if (existingCodes.has(upperCode)) continue;
      const migratedId = existingIds.has(`promo_cp_${c.id}`)
        ? `promo_cp_${c.id}_${Date.now()}`
        : `promo_cp_${c.id}`;
      await prisma.promotion.create({
        data: {
          id: migratedId,
          storeId,
          name: String(c.title || c.description || `Cupón ${upperCode}`).trim().slice(0, 120),
          type: 'descuento',
          discountMode: c.type === 'fixed' ? 'monto_fijo' : 'porcentaje',
          discountValue: Number(c.value) || 0,
          minPurchase: Number(c.minPurchase) > 0 ? Number(c.minPurchase) : null,
          maxDiscountCap: null,
          scope: 'todo_catalogo',
          productIds: [] as any,
          tagFilterMode: 'todos',
          categoryNames: [] as any,
          excludedProductIds: [] as any,
          firstPurchaseOnly: false,
          code: upperCode,
          startDate: null,
          endDate: c.expirationDate ? String(c.expirationDate) : null,
          maxTotalUses: null,
          maxUsesPerCustomer: null,
          isActive: c.isActive !== false,
        },
      });
      existingCodes.add(upperCode);
    }
  } catch (err: any) {
    migratedCouponsStoreIds.delete(storeId);
    console.warn('Error migrating legacy coupons to promotions:', err?.message || err);
  }
}

async function listStorePromotionsAndHistory(storeId: string) {
  if (!process.env.DATABASE_URL) {
    return {
      promotions: [...(memoryPromotionsByStore.get(storeId) || [])],
      history: [...(memoryPromotionHistoryByStore.get(storeId) || [])],
    };
  }
  await syncLegacyCouponsToPromotions(storeId);
  const [promoRows, histRows] = await Promise.all([
    prisma.promotion.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      include: {
        promotionProducts: { select: { productId: true, isExcluded: true } },
        promotionCategories: { include: { category: { select: { name: true } } } },
      },
    }),
    prisma.promotionHistory.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);
  return {
    promotions: (promoRows || []).map(mapDbPromotionRow).filter(Boolean),
    history: (histRows || []).map(mapDbHistoryRow).filter(Boolean),
  };
}

async function upsertPromotionRecord(storeId: string, p: any) {
  const nowIso = new Date().toISOString();
  const promoId = String(p.id || `promo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const normalized = {
    id: promoId,
    storeId,
    name: String(p.name || 'Promoción').trim() || 'Promoción',
    type: String(p.type || 'descuento'),
    discountMode: p.discountMode ? String(p.discountMode) : 'porcentaje',
    discountValue: p.discountValue != null && Number.isFinite(Number(p.discountValue)) ? Number(p.discountValue) : 0,
    minPurchase: p.minPurchase != null && Number.isFinite(Number(p.minPurchase)) ? Number(p.minPurchase) : null,
    maxDiscountCap: p.maxDiscountCap != null && Number.isFinite(Number(p.maxDiscountCap)) ? Number(p.maxDiscountCap) : null,
    buyQuantity: p.buyQuantity != null && Number.isFinite(Number(p.buyQuantity)) ? Number(p.buyQuantity) : null,
    payQuantity: p.payQuantity != null && Number.isFinite(Number(p.payQuantity)) ? Number(p.payQuantity) : null,
    giftDescription: p.giftDescription ? String(p.giftDescription) : null,
    scope: String(p.scope || 'todo_catalogo'),
    productIds: Array.isArray(p.productIds) ? p.productIds.map(String) : [],
    tagFilterMode: String(p.tagFilterMode || 'todos'),
    categoryNames: Array.isArray(p.categoryNames) ? p.categoryNames.map(String) : [],
    excludedProductIds: Array.isArray(p.excludedProductIds) ? p.excludedProductIds.map(String) : [],
    firstPurchaseOnly: Boolean(p.firstPurchaseOnly),
    code: p.code ? String(p.code).trim().toUpperCase() : null,
    startDate: p.startDate ? String(p.startDate).trim() : null,
    endDate: p.endDate ? String(p.endDate).trim() : null,
    maxTotalUses: p.maxTotalUses != null && Number.isFinite(Number(p.maxTotalUses)) ? Number(p.maxTotalUses) : null,
    maxUsesPerCustomer: p.maxUsesPerCustomer != null && Number.isFinite(Number(p.maxUsesPerCustomer)) ? Number(p.maxUsesPerCustomer) : null,
    isActive: p.isActive !== false,
    createdAt: p.createdAt ? String(p.createdAt) : nowIso,
    updatedAt: nowIso,
  };

  if (!process.env.DATABASE_URL) {
    const list = memoryPromotionsByStore.get(storeId) || [];
    const idx = list.findIndex((item) => item.id === normalized.id);
    if (idx >= 0) {
      list[idx] = { ...normalized, createdAt: list[idx].createdAt };
    } else {
      list.unshift(normalized);
    }
    memoryPromotionsByStore.set(storeId, list);
    return normalized;
  }

  const updateFields = {
    name: normalized.name,
    type: normalized.type,
    discountMode: normalized.discountMode,
    discountValue: normalized.discountValue,
    minPurchase: normalized.minPurchase,
    maxDiscountCap: normalized.maxDiscountCap,
    buyQuantity: normalized.buyQuantity,
    payQuantity: normalized.payQuantity,
    giftDescription: normalized.giftDescription,
    scope: normalized.scope,
    productIds: normalized.productIds as any,
    tagFilterMode: normalized.tagFilterMode,
    categoryNames: normalized.categoryNames as any,
    excludedProductIds: normalized.excludedProductIds as any,
    firstPurchaseOnly: normalized.firstPurchaseOnly,
    code: normalized.code,
    startDate: normalized.startDate,
    endDate: normalized.endDate,
    maxTotalUses: normalized.maxTotalUses,
    maxUsesPerCustomer: normalized.maxUsesPerCustomer,
    isActive: normalized.isActive,
  };

  const requestedProductIds = Array.from(
    new Set<string>((normalized.productIds as unknown[]).map((id) => String(id)).filter(Boolean))
  );
  const requestedExcludedIds = Array.from(
    new Set<string>(
      (normalized.excludedProductIds as unknown[])
        .map((id) => String(id))
        .filter((id) => Boolean(id) && !requestedProductIds.includes(id))
    )
  );
  const allCandidateProdIds = [...requestedProductIds, ...requestedExcludedIds];

  const [validProdRows, storeCats] = await Promise.all([
    allCandidateProdIds.length > 0
      ? prisma.product.findMany({
          where: { storeId, id: { in: allCandidateProdIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    normalized.categoryNames.length > 0
      ? prisma.category.findMany({
          where: { storeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const validProdSet = new Set(validProdRows.map((pr) => pr.id));
  const syncedProductIds = requestedProductIds.filter((id) => validProdSet.has(id));
  const syncedExcludedIds = requestedExcludedIds.filter((id) => validProdSet.has(id));

  const catByLowerName = new Map(storeCats.map((c) => [c.name.trim().toLowerCase(), c]));
  const matchedCatRows: Array<{ id: string; name: string }> = [];
  const seenCatIds = new Set<string>();
  for (const rawName of normalized.categoryNames) {
    const matched = catByLowerName.get(String(rawName || '').trim().toLowerCase());
    if (matched && !seenCatIds.has(matched.id)) {
      seenCatIds.add(matched.id);
      matchedCatRows.push(matched);
    }
  }

  const syncedCategoryNames = matchedCatRows.length > 0 ? matchedCatRows.map((c) => c.name) : normalized.categoryNames;
  const syncedUpdateFields = {
    ...updateFields,
    productIds: syncedProductIds as any,
    excludedProductIds: syncedExcludedIds as any,
    categoryNames: syncedCategoryNames as any,
  };

  const createdDate = new Date(normalized.createdAt);
  await prisma.$transaction(async (tx) => {
    await tx.promotion.upsert({
      where: { id: normalized.id },
      create: {
        id: normalized.id,
        storeId,
        ...syncedUpdateFields,
        createdAt: Number.isNaN(createdDate.getTime()) ? new Date() : createdDate,
      },
      update: syncedUpdateFields,
    });
    await tx.promotionProduct.deleteMany({ where: { promotionId: normalized.id } });
    await tx.promotionCategory.deleteMany({ where: { promotionId: normalized.id } });
    const ppRows = [
      ...syncedProductIds.map((productId) => ({ promotionId: normalized.id, productId, isExcluded: false })),
      ...syncedExcludedIds.map((productId) => ({ promotionId: normalized.id, productId, isExcluded: true })),
    ];
    if (ppRows.length > 0) {
      await tx.promotionProduct.createMany({ data: ppRows, skipDuplicates: true });
    }
    if (matchedCatRows.length > 0) {
      await tx.promotionCategory.createMany({
        data: matchedCatRows.map((c) => ({ promotionId: normalized.id, categoryId: c.id })),
        skipDuplicates: true,
      });
    }
  });

  return {
    ...normalized,
    productIds: syncedProductIds,
    excludedProductIds: syncedExcludedIds,
    categoryNames: syncedCategoryNames,
  };
}

async function appendPromotionHistory(
  storeId: string,
  entry: {
    action: string;
    summary: string;
    targetPromotionId: string;
    previousPromotion?: any;
  }
) {
  const histEntry = {
    id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    storeId,
    action: entry.action,
    summary: entry.summary,
    actorLabel: 'Tú · desde el panel',
    targetPromotionId: entry.targetPromotionId,
    previousPromotion: entry.previousPromotion || null,
    createdAt: new Date().toISOString(),
  };

  if (!process.env.DATABASE_URL) {
    const list = memoryPromotionHistoryByStore.get(storeId) || [];
    list.unshift(histEntry);
    memoryPromotionHistoryByStore.set(storeId, list.slice(0, 10));
    return histEntry;
  }

  await prisma.promotionHistory.create({
    data: {
      id: histEntry.id,
      storeId,
      action: histEntry.action,
      summary: histEntry.summary,
      actorLabel: histEntry.actorLabel,
      targetPromotionId: histEntry.targetPromotionId,
      previousPromotion: histEntry.previousPromotion ?? undefined,
    },
  });
  return histEntry;
}

app.get('/api/promotions', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const cleanSlug = String(req.query.storeSlug || '').toLowerCase().trim();
    if (!cleanSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const result = await listStorePromotionsAndHistory(store.id);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Error in GET /api/promotions:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar promociones' });
  }
});

app.post('/api/promotions', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const { storeSlug, promotion, historySummary, action } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !promotion) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    const currentData = await listStorePromotionsAndHistory(store.id);
    const existing = currentData.promotions.find((item: any) => item && item.id === promotion.id) || null;
    const saved = await upsertPromotionRecord(store.id, promotion);
    await appendPromotionHistory(store.id, {
      action: action || (existing ? 'update' : 'create'),
      summary: String(historySummary || saved.name),
      targetPromotionId: saved.id,
      previousPromotion: existing,
    });

    const updated = await listStorePromotionsAndHistory(store.id);
    return res.json({ success: true, promotion: saved, ...updated });
  } catch (err: any) {
    console.error('Error in POST /api/promotions:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar promoción' });
  }
});

app.post('/api/promotions/undo', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const { storeSlug, historyId } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !historyId) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const currentData = await listStorePromotionsAndHistory(store.id);
    const entry = currentData.history.find((h: any) => h && h.id === historyId);
    if (!entry) {
      return res.status(404).json({ success: false, error: 'Cambio no encontrado' });
    }

    if (entry.action === 'create' || entry.action === 'duplicate') {
      if (!process.env.DATABASE_URL) {
        const list = memoryPromotionsByStore.get(store.id) || [];
        memoryPromotionsByStore.set(
          store.id,
          list.filter((item) => item.id !== entry.targetPromotionId)
        );
      } else {
        await prisma.promotion.deleteMany({
          where: { storeId: store.id, id: entry.targetPromotionId },
        });
      }
    } else if (entry.previousPromotion) {
      await upsertPromotionRecord(store.id, entry.previousPromotion);
    }

    if (!process.env.DATABASE_URL) {
      const hist = memoryPromotionHistoryByStore.get(store.id) || [];
      memoryPromotionHistoryByStore.set(
        store.id,
        hist.filter((h) => h.id !== historyId)
      );
    } else {
      await prisma.promotionHistory.deleteMany({
        where: { storeId: store.id, id: historyId },
      });
    }

    const updated = await listStorePromotionsAndHistory(store.id);
    return res.json({ success: true, ...updated });
  } catch (err: any) {
    console.error('Error in POST /api/promotions/undo:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al deshacer cambio' });
  }
});

app.patch('/api/promotions/:id', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const promoId = String(req.params.id || '').trim();
    const { storeSlug, isActive, historySummary } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !promoId || typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const currentData = await listStorePromotionsAndHistory(store.id);
    const existing = currentData.promotions.find((item: any) => item && item.id === promoId);
    if (!existing) return res.status(404).json({ success: false, error: 'Promoción no encontrada' });

    await upsertPromotionRecord(store.id, { ...existing, isActive });
    await appendPromotionHistory(store.id, {
      action: 'toggle',
      summary: String(historySummary || existing.name),
      targetPromotionId: promoId,
      previousPromotion: existing,
    });

    const updated = await listStorePromotionsAndHistory(store.id);
    return res.json({ success: true, ...updated });
  } catch (err: any) {
    console.error('Error in PATCH /api/promotions/:id:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar promoción' });
  }
});

app.delete('/api/promotions/:id', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const promoId = String(req.params.id || '').trim();
    const cleanSlug = String(req.body?.storeSlug || req.query.storeSlug || '').toLowerCase().trim();
    const historySummary = String(req.body?.historySummary || '').trim();
    if (!cleanSlug || !promoId) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const currentData = await listStorePromotionsAndHistory(store.id);
    const existing = currentData.promotions.find((item: any) => item && item.id === promoId);
    if (!existing) return res.status(404).json({ success: false, error: 'Promoción no encontrada' });

    if (!process.env.DATABASE_URL) {
      const list = memoryPromotionsByStore.get(store.id) || [];
      memoryPromotionsByStore.set(
        store.id,
        list.filter((item) => item.id !== promoId)
      );
    } else {
      await prisma.promotion.deleteMany({
        where: { storeId: store.id, id: promoId },
      });
    }

    await appendPromotionHistory(store.id, {
      action: 'delete',
      summary: historySummary || `Eliminada: ${existing.name}`,
      targetPromotionId: promoId,
      previousPromotion: existing,
    });

    const updated = await listStorePromotionsAndHistory(store.id);
    return res.json({ success: true, ...updated });
  } catch (err: any) {
    console.error('Error in DELETE /api/promotions/:id:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar promoción' });
  }
});

app.post('/api/store/sync-limits', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }

    const { storeSlug } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    let syncResult: any = null;
    if (process.env.DATABASE_URL) {
      const rows = await prisma.$queryRawUnsafe<Array<{ result: any }>>(
        `SELECT public.sync_store_product_limits($1::text) AS result`,
        store.id
      );
      syncResult = rows?.[0]?.result ?? null;
    }
    return res.json({ success: true, result: syncResult });
  } catch (err: any) {
    console.error('Error in POST /api/store/sync-limits:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al sincronizar límites' });
  }
});

// Mi web: Publicar configuración visual + sincronizar campos relacionales compartidos
app.post('/api/mi-web/publish', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
    }

    const { storeSlug, config, storePatch, categories: incomingCategories } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    if (!cleanSlug || !config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }
    if (!auth.isAdmin && isStoreAdminSuspended(store)) {
      return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
    }

    const sanitizeMedia = (val: any): string => {
      const s = String(val || '').trim();
      return s.startsWith('blob:') || s.startsWith('data:') ? '' : s;
    };

    let targetUsername = store.username;
    if (storePatch?.username !== undefined && String(storePatch.username).trim() !== '') {
      const cleanNew = String(storePatch.username).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (cleanNew && cleanNew !== store.username) {
        targetUsername = cleanNew;
      }
    }

    const publishedAtStr = new Date().toISOString();
    const storeUpdate: any = {
      webBuilderDraft: config,
      webBuilderPublished: config,
      lastPublishedAt: publishedAtStr,
    };

    if (targetUsername !== store.username) storeUpdate.username = targetUsername;
    const cleanBusinessName = storePatch?.businessName !== undefined ? String(storePatch.businessName || '').trim() : '';
    if (cleanBusinessName) storeUpdate.businessName = cleanBusinessName;
    if (storePatch?.whatsappNumber !== undefined) storeUpdate.whatsappNumber = String(storePatch.whatsappNumber || '').trim();
    if (storePatch?.country !== undefined) storeUpdate.country = String(storePatch.country || '').trim();
    if (storePatch?.instagramUser !== undefined) storeUpdate.instagramUser = String(storePatch.instagramUser || '').trim();
    if (storePatch?.tiktokUser !== undefined) storeUpdate.tiktokUser = String(storePatch.tiktokUser || '').trim();
    if (storePatch?.primaryColor !== undefined) storeUpdate.primaryColor = String(storePatch.primaryColor || '#164e43').trim();
    if (storePatch?.isDarkMode !== undefined) storeUpdate.isDarkMode = Boolean(storePatch.isDarkMode);
    if (storePatch?.hideDecimals !== undefined) storeUpdate.hideDecimals = Boolean(storePatch.hideDecimals);
    if (storePatch?.highlightMessage !== undefined) storeUpdate.highlightMessage = String(storePatch.highlightMessage || '').trim();
    if (storePatch?.groupingMode !== undefined) storeUpdate.groupingMode = String(storePatch.groupingMode);
    if (storePatch?.layoutBlock !== undefined) storeUpdate.layoutBlock = String(storePatch.layoutBlock);
    if (storePatch?.logoUrl !== undefined) storeUpdate.logoUrl = sanitizeMedia(storePatch.logoUrl);
    if (storePatch?.bannerUrl !== undefined) storeUpdate.bannerUrl = sanitizeMedia(storePatch.bannerUrl);
    if (storePatch?.mobileBannerUrl !== undefined) storeUpdate.mobileBannerUrl = sanitizeMedia(storePatch.mobileBannerUrl);
    if (storePatch?.minOrderDelivery !== undefined) {
      storeUpdate.minOrderDelivery =
        storePatch.minOrderDelivery !== null && storePatch.minOrderDelivery !== ''
          ? Number(storePatch.minOrderDelivery)
          : null;
    }
    if (storePatch?.isDisabled !== undefined) {
      const nextDisabled = Boolean(storePatch.isDisabled);
      storeUpdate.isDisabled = nextDisabled;
      if (!auth.isAdmin) {
        storeUpdate.disabledReason = nextDisabled ? SELF_PAUSE_REASON : null;
      } else {
        storeUpdate.disabledReason = nextDisabled ? String(storePatch.disabledReason || SELF_PAUSE_REASON) : null;
      }
    }

    const updatedStore = await prisma.store
      .update({
        where: { id: store.id },
        data: storeUpdate,
      })
      .catch((e: any) => {
        if (e?.code === 'P2002') {
          const dupErr: any = new Error(`El enlace "${targetUsername}" ya está en uso por otra tienda.`);
          dupErr.statusCode = 400;
          throw dupErr;
        }
        throw e;
      });

    // Sincronizar visibilidad/orden/imagen de categorías si fueron incluidas
    if (Array.isArray(incomingCategories) && incomingCategories.length > 0) {
      await Promise.all(
        incomingCategories.map((cat: any, idx: number) =>
          cat?.id
            ? prisma.category
                .updateMany({
                  where: { id: String(cat.id), storeId: store.id },
                  data: {
                    sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
                    isVisible: cat.isVisible !== false,
                    imageUrl: cat.imageUrl ? sanitizeMedia(cat.imageUrl) || null : null,
                  },
                })
                .catch(() => null)
            : Promise.resolve(null)
        )
      );
    }

    // Mantener OrderField 'direccion' sincronizado con Finalizar compra -> Pedir datos de entrega
    if (typeof config?.checkout?.askDeliveryInStore === 'boolean') {
      await prisma.orderField
        .updateMany({
          where: { storeId: store.id, systemKey: 'direccion' },
          data: { isActive: Boolean(config.checkout.askDeliveryInStore) },
        })
        .catch(() => null);
    }

    invalidateStoreLookupCache(cleanSlug);
    invalidateStoreLookupCache(store.id);
    if (targetUsername) invalidateStoreLookupCache(targetUsername);

    return res.json({
      success: true,
      newUsername: updatedStore.username,
      lastPublishedAt: updatedStore.lastPublishedAt,
      webBuilderDraft: updatedStore.webBuilderDraft,
      webBuilderPublished: updatedStore.webBuilderPublished,
    });
  } catch (err: any) {
    console.error('Error in POST /api/mi-web/publish:', err);
    return res.status(err?.statusCode || 500).json({
      success: false,
      error: err?.message || 'Error al publicar Mi web',
    });
  }
});

// Mi web: Actualizar orden, visibilidad e imagen de categorías
app.post('/api/mi-web/categories', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const { storeSlug, categories } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !Array.isArray(categories)) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    await Promise.all(
      categories.map((cat: any, idx: number) =>
        cat?.id
          ? prisma.category.updateMany({
              where: { id: String(cat.id), storeId: store.id },
              data: {
                sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
                isVisible: cat.isVisible !== false,
                imageUrl: cat.imageUrl && !String(cat.imageUrl).startsWith('blob:') ? String(cat.imageUrl).trim() : null,
              },
            })
          : Promise.resolve(null)
      )
    );

    const updatedCats = await prisma.category.findMany({
      where: { storeId: store.id },
      orderBy: { sortOrder: 'asc' },
    });
    invalidateStoreLookupCache(cleanSlug);
    invalidateStoreLookupCache(store.id);
    return res.json({ success: true, categories: updatedCats });
  } catch (err: any) {
    console.error('Error in POST /api/mi-web/categories:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar categorías' });
  }
});

// Mi web: Contexto vivo de base de datos para automatizar reglas de activación en cada bloque
app.get('/api/mi-web/live-context', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const cleanSlug = String(req.query.storeSlug || '').toLowerCase().trim();
    if (!cleanSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }
    const storeSummary = await getCachedStoreSummary(cleanSlug);
    if (!storeSummary) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, storeSummary.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    const store = await prisma.store.findUnique({
      where: { id: storeSummary.id },
      select: {
        id: true,
        username: true,
        userId: true,
        hasBusinessHours: true,
        whatsappNumber: true,
        instagramUser: true,
        tiktokUser: true,
      },
    });
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });

    const [
      productsList,
      categoriesList,
      promotionsList,
      couponsList,
      shippingZonesList,
      paymentMethodsList,
      manualPaymentMethodsList,
      paymentConfigRow,
      orderFieldsList,
      schedulesList,
    ] = await Promise.all([
      prisma.product.findMany({
        where: { storeId: store.id, isArchived: false },
        select: {
          id: true,
          isAvailable: true,
          isFeatured: true,
          price: true,
          previousPrice: true,
          productType: true,
        },
      }),
      prisma.category.findMany({
        where: { storeId: store.id },
        select: { id: true, isVisible: true },
      }),
      prisma.promotion.findMany({
        where: { storeId: store.id, isActive: true },
        select: { id: true, name: true, discountMode: true, discountValue: true },
      }),
      prisma.coupon.findMany({
        where: { storeId: store.id, isActive: true },
        select: { id: true, code: true },
      }),
      prisma.shippingZone.findMany({
        where: { storeId: store.id, isActive: true },
        include: { deliveryTypes: { select: { id: true } } },
      }),
      prisma.storePaymentMethod.findMany({
        where: { storeId: store.id, isActive: true },
        select: { id: true },
      }),
      prisma.storeManualPaymentMethod.findMany({
        where: { storeId: store.id, isActive: true },
        select: { id: true },
      }),
      prisma.storePaymentConfig.findUnique({
        where: { storeId: store.id },
        select: { mercadoPagoConnected: true },
      }),
      prisma.orderField.findMany({
        where: { storeId: store.id },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.daySchedule.findMany({
        where: { storeId: store.id },
        include: { ranges: true },
      }),
    ]);

    const visibleProds = productsList.filter((p) => p.productType !== 'Oculto:');
    const featuredCount = visibleProds.filter((p) => p.isFeatured).length;
    const discountedCount = visibleProds.filter(
      (p) => p.previousPrice !== null && Number(p.previousPrice) > Number(p.price)
    ).length;
    const outOfStockCount = visibleProds.filter((p) => p.productType === 'Sin stock:').length;
    const consultCount = visibleProds.filter((p) => p.productType === 'A consultar:').length;

    const deliveryTypesCount = shippingZonesList.reduce(
      (sum, z) => sum + (z.deliveryTypes?.length || 0),
      0
    );

    const anyOpen24h = schedulesList.some((d) => d.mode === 'abierto_24h');
    const allClosed = schedulesList.length > 0 && schedulesList.every((d) => d.mode === 'cerrado');
    const statusLabel = !store.hasBusinessHours
      ? 'Abierto 24 horas'
      : allClosed
        ? 'Cerrado temporalmente'
        : anyOpen24h
          ? 'Abierto 24 horas'
          : 'Abierto ahora';

    return res.json({
      success: true,
      context: {
        storeId: store.id,
        username: store.username,
        products: {
          total: visibleProds.length,
          available: visibleProds.filter((p) => p.isAvailable !== false && p.productType !== 'Sin stock:').length,
          featured: featuredCount,
          discounted: discountedCount,
          outOfStock: outOfStockCount,
          consult: consultCount,
        },
        categories: {
          total: categoriesList.length,
          visible: categoriesList.filter((c) => c.isVisible !== false).length,
        },
        promotions: {
          activeCount: promotionsList.length,
          items: promotionsList.map((pr) => ({
            id: pr.id,
            name: pr.name,
            discountType: pr.discountMode || undefined,
            discountValue: pr.discountValue != null ? Number(pr.discountValue) : undefined,
          })),
        },
        coupons: {
          activeCount: couponsList.length,
          codes: couponsList.map((c) => c.code),
        },
        shipping: {
          zonesCount: shippingZonesList.length,
          deliveryTypesCount,
        },
        payments: {
          manualCount: manualPaymentMethodsList.length,
          activeMethodsCount:
            (manualPaymentMethodsList.length > 0 ? manualPaymentMethodsList.length : paymentMethodsList.length) +
            (paymentConfigRow?.mercadoPagoConnected ? 1 : 0),
          mercadoPagoConnected: Boolean(paymentConfigRow?.mercadoPagoConnected),
        },
        orderFields: orderFieldsList.map((f) => ({
          id: f.id,
          name: f.name,
          systemKey: resolveOrderFieldSystemKey(f),
          isActive: Boolean(f.isActive),
          isRequired: Boolean(f.isRequired),
          type: f.type,
          options: resolveOrderFieldOptions(f),
        })),
        schedules: {
          hasBusinessHours: Boolean(store.hasBusinessHours),
          isOpenNow: !allClosed,
          statusLabel,
        },
        channels: {
          hasWhatsapp: Boolean((store.whatsappNumber || '').trim()),
          hasInstagram: Boolean((store.instagramUser || '').trim()),
          hasTiktok: Boolean((store.tiktokUser || '').trim()),
        },
      },
    });
  } catch (err: any) {
    console.error('Error in GET /api/mi-web/live-context:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al consultar contexto de BD' });
  }
});

// Mi web: Activar/desactivar campos del pedido directamente desde el constructor
app.post('/api/mi-web/order-fields', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const { storeSlug, fieldId, isActive, isRequired } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug || !fieldId) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    const updateData: any = {};
    if (typeof isActive === 'boolean') updateData.isActive = isActive;
    if (typeof isRequired === 'boolean') updateData.isRequired = isRequired;

    await prisma.orderField.updateMany({
      where: { id: String(fieldId), storeId: store.id },
      data: updateData,
    });

    const updatedFields = await prisma.orderField.findMany({
      where: { storeId: store.id },
      orderBy: { sortOrder: 'asc' },
    });

    invalidateStoreLookupCache(cleanSlug);
    invalidateStoreLookupCache(store.id);
    return res.json({
      success: true,
      orderFields: updatedFields.map((f) => ({
        id: f.id,
        name: f.name,
        systemKey: resolveOrderFieldSystemKey(f),
        isActive: Boolean(f.isActive),
        isRequired: Boolean(f.isRequired),
        type: f.type,
        options: resolveOrderFieldOptions(f),
      })),
    });
  } catch (err: any) {
    console.error('Error in POST /api/mi-web/order-fields:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar campo' });
  }
});

// Mi web: Rellenar secciones con Gemini AI (server-side @google/genai)
app.post('/api/mi-web/ai-fill', async (req, res) => {
  try {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    const { storeSlug } = req.body || {};
    const cleanSlug = String(storeSlug || '').toLowerCase().trim();
    if (!cleanSlug) {
      return res.status(400).json({ success: false, error: 'Falta storeSlug' });
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    if (!isStoreOwnerOrAdmin(auth, store.userId)) return res.status(403).json({ success: false, error: 'Acceso denegado' });

    const apiKey =
      (process.env.GEMINI_API_KEY || '').trim() ||
      ((process.env.AI_PROVIDER || '').trim().toLowerCase() === 'gemini' ? (process.env.AI_API_KEY || '').trim() : '');
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'La clave GEMINI_API_KEY no está configurada en el servidor.',
      });
    }

    const fullStore = await fetchFullStoreBySlug(cleanSlug);
    const sampleProducts = (fullStore?.products || [])
      .filter((p: any) => !p.isArchived && p.isAvailable !== false)
      .slice(0, 12)
      .map((p: any) => `${p.name} (${p.categoryName || 'General'})`)
      .join(', ');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      'Eres copywriter especialista en ecommerce latinoamericano.',
      `Negocio: "${fullStore?.businessName || store.username}"`,
      `Rubro: "${fullStore?.category || 'General'}"`,
      fullStore?.description ? `Descripción: "${fullStore.description}"` : '',
      fullStore?.targetAudience ? `Público objetivo: "${fullStore.targetAudience}"` : '',
      sampleProducts ? `Productos destacados: ${sampleProducts}` : '',
      '',
      'Genera textos claros, atractivos, naturales y breves en español neutro/latinoamericano para las secciones de la tienda online (sin emojis excesivos y sin mencionar ninguna otra marca externa).',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            announcementText: { type: Type.STRING, description: 'Texto corto (máx 65 caracteres) para la barra superior de avisos.' },
            coverTitle: { type: Type.STRING, description: 'Título principal de portada (máx 45 caracteres).' },
            coverSubtitle: { type: Type.STRING, description: 'Subtítulo persuasivo de portada (máx 110 caracteres).' },
            coverCtaText: { type: Type.STRING, description: 'Texto corto de botón CTA (máx 24 caracteres).' },
            catalogTitle: { type: Type.STRING, description: 'Título para la sección de catálogo (máx 32 caracteres).' },
            promises: {
              type: Type.ARRAY,
              description: 'Exactamente 3 promesas de valor de compra para el cliente.',
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  icon: { type: Type.STRING, description: 'Uno de: shipping, whatsapp, shield, sparkles' },
                },
                required: ['title', 'description', 'icon'],
              },
            },
          },
          required: ['announcementText', 'coverTitle', 'coverSubtitle', 'coverCtaText', 'catalogTitle', 'promises'],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return res.status(502).json({ success: false, error: 'Gemini no devolvió contenido.' });
    }
    const generated = JSON.parse(rawText);
    return res.json({ success: true, generated });
  } catch (err: any) {
    console.error('Error in POST /api/mi-web/ai-fill:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Error al generar textos con IA',
    });
  }
});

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

// Admin API: Delete News (Verifica rol en el servidor en cada acción)
app.post('/api/admin/news/delete', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { newsId } = req.body;
    if (!newsId) {
      return res.status(400).json({ success: false, error: 'Falta newsId' });
    }

    console.log(`[API /api/admin/news/delete] Admin ${adminCheck.user?.email} eliminando novedad ${newsId}...`);
    const newsItem = await prisma.newsItem.findUnique({
      where: { id: newsId },
    });

    if (newsItem) {
      await prisma.newsItem.delete({
        where: { id: newsId },
      });
      newsGlobalCache = null;

      void prisma.adminAuditLog.create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'ELIMINAR_NOVEDAD',
          targetEntity: 'News',
          targetId: newsId,
          targetName: newsItem.title,
          details: { deletedId: newsId, title: newsItem.title, deletedBy: adminCheck.user?.email },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      }).catch((e: any) => console.warn('Could not record audit log:', e?.message));
    }

    console.log(`[API /api/admin/news/delete] Novedad ${newsId} eliminada con éxito.`);
    return res.json({ success: true, deleted: true, newsId });
  } catch (err: any) {
    console.error('Error in /api/admin/news/delete:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar novedad' });
  }
});

// Admin API: Delete Store & Associated User (Eliminación Total en Cascada sin huérfanos)
app.post('/api/admin/stores/delete', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId, hardDelete = true } = req.body;
    if (!storeId || typeof storeId !== 'string') {
      return res.status(400).json({ success: false, error: 'Falta storeId' });
    }

    console.log(`[API /api/admin/stores/delete] Admin ${adminCheck.user?.email} eliminando tienda ${storeId}...`);

    const store = await prisma.store.findUnique({
      where: { id: storeId },
      include: {
        user: true,
        products: { select: { id: true, images: true } },
        transactions: { select: { receiptUrl: true } },
        chatbotConfig: { select: { evolutionInstanceName: true } },
        chatbotPaymentRequests: { select: { receiptUrl: true } },
      },
    });

    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    const targetUserId = store.userId;
    const targetUserEmail = (store.user?.email || store.email || '').trim().toLowerCase();
    const evolutionInstanceName = store.chatbotConfig?.evolutionInstanceName || null;
    const isOwnerAdmin =
      store.user?.role === 'admin' ||
      store.user?.role === 'superadmin' ||
      store.userId === adminCheck.user?.id;

    // 1. Recolectar todas las URLs de imágenes/archivos asociadas a la empresa (logo, banners, productos y comprobantes)
    const rawUrls: string[] = [];
    if (store.logoUrl) rawUrls.push(store.logoUrl);
    if (store.bannerUrl) rawUrls.push(store.bannerUrl);
    if (store.mobileBannerUrl) rawUrls.push(store.mobileBannerUrl);
    for (const p of store.products) {
      if (Array.isArray(p.images)) {
        for (const img of p.images) {
          if (img) rawUrls.push(img);
        }
      }
    }
    for (const t of store.transactions) {
      if (t.receiptUrl) rawUrls.push(t.receiptUrl);
    }
    for (const reqPay of store.chatbotPaymentRequests) {
      if (reqPay.receiptUrl) rawUrls.push(reqPay.receiptUrl);
    }
    const storeChatbotMedia = await prisma.chatbotMessage.findMany({
      where: {
        conversation: { storeId: store.id },
        mediaUrl: { not: null },
      },
      select: { mediaUrl: true },
    });
    for (const cm of storeChatbotMedia) {
      if (cm.mediaUrl) rawUrls.push(cm.mediaUrl);
    }

    const uniqueCandidateUrls = Array.from(
      new Set(
        rawUrls
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter((u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:'))
      )
    );

    if (hardDelete) {
      // Evitar que cualquier sincronización en vuelo de otra pestaña recree productos eliminados
      for (const p of store.products) {
        if (p.id) deletedProductIds.add(p.id);
      }

      // Verificar si alguna URL de imagen estuviera compartida con otra tienda (defensivo)
      let urlsToDelete = uniqueCandidateUrls;
      if (uniqueCandidateUrls.length > 0) {
        const [otherStores, otherProducts, otherTxs, otherChatbotReceipts, otherChatbotMedia] = await Promise.all([
          prisma.store.findMany({
            where: {
              id: { not: store.id },
              OR: [
                { logoUrl: { in: uniqueCandidateUrls } },
                { bannerUrl: { in: uniqueCandidateUrls } },
                { mobileBannerUrl: { in: uniqueCandidateUrls } },
              ],
            },
            select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
          }),
          prisma.product.findMany({
            where: {
              storeId: { not: store.id },
              images: { hasSome: uniqueCandidateUrls },
            },
            select: { images: true },
          }),
          prisma.balanceTransaction.findMany({
            where: {
              storeId: { not: store.id },
              receiptUrl: { in: uniqueCandidateUrls },
            },
            select: { receiptUrl: true },
          }),
          prisma.chatbotPaymentRequest.findMany({
            where: {
              storeId: { not: store.id },
              receiptUrl: { in: uniqueCandidateUrls },
            },
            select: { receiptUrl: true },
          }),
          prisma.chatbotMessage.findMany({
            where: {
              conversation: { storeId: { not: store.id } },
              mediaUrl: { in: uniqueCandidateUrls },
            },
            select: { mediaUrl: true },
          }),
        ]);

        const sharedUrls = new Set<string>();
        for (const os of otherStores) {
          if (os.logoUrl) sharedUrls.add(os.logoUrl.trim());
          if (os.bannerUrl) sharedUrls.add(os.bannerUrl.trim());
          if (os.mobileBannerUrl) sharedUrls.add(os.mobileBannerUrl.trim());
        }
        for (const op of otherProducts) {
          for (const img of op.images || []) {
            if (img) sharedUrls.add(img.trim());
          }
        }
        for (const ot of otherTxs) {
          if (ot.receiptUrl) sharedUrls.add(ot.receiptUrl.trim());
        }
        for (const ocr of otherChatbotReceipts) {
          if (ocr.receiptUrl) sharedUrls.add(ocr.receiptUrl.trim());
        }
        for (const ocm of otherChatbotMedia) {
          if (ocm.mediaUrl) sharedUrls.add(ocm.mediaUrl.trim());
        }

        if (sharedUrls.size > 0) {
          urlsToDelete = uniqueCandidateUrls.filter((u) => !sharedUrls.has(u));
        }
      }

      // 2. Eliminación atómica en PostgreSQL (datos secundarios, chatbot, visitas, tienda, usuario y auth.users)
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      let userDeleted = false;

      await prisma.$transaction(
        async (tx) => {
          // 2a. Chatbot WhatsApp (mensajes, conversaciones, comprobantes y configuración)
          await tx.$executeRawUnsafe(
            `DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
              SELECT id FROM public.chatbot_conversations WHERE "storeId" = $1
            )`,
            store.id
          );
          await tx.chatbotConversation.deleteMany({ where: { storeId: store.id } });
          await tx.chatbotPaymentRequest.deleteMany({ where: { storeId: store.id } });
          await tx.chatbotConfig.deleteMany({ where: { storeId: store.id } });

          // 2b. Visitas de tienda
          await tx.storeVisit.deleteMany({ where: { storeId: store.id } });

          // 2c. Feedbacks y novedades de la tienda / usuario
          await tx.feedback.deleteMany({
            where: {
              OR: [
                { storeId: store.id },
                ...(targetUserId && !isOwnerAdmin ? [{ userId: targetUserId }] : []),
              ],
            },
          });

          await tx.newsItem.deleteMany({
            where: {
              OR: [
                { storeId: store.id },
                ...(targetUserId && !isOwnerAdmin ? [{ authorId: targetUserId }] : []),
              ],
            },
          });

          // 2d. Pedidos e ítems (desvincular también order_items externos si algún otro pedido apuntara a un producto de la tienda)
          await tx.$executeRawUnsafe(
            `UPDATE public.order_items
             SET "productId" = NULL
             WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = $1)`,
            store.id
          );

          await tx.$executeRawUnsafe(
            `DELETE FROM public.order_items WHERE "orderId" IN (SELECT id FROM public.orders WHERE "storeId" = $1)`,
            store.id
          );

          await tx.order.deleteMany({ where: { storeId: store.id } });

          // 2e. Variantes, opciones, productos y categorías
          await tx.$executeRawUnsafe(
            `DELETE FROM public.product_variant_options WHERE "variantId" IN (
              SELECT pv.id FROM public.product_variants pv
              JOIN public.products p ON pv."productId" = p.id
              WHERE p."storeId" = $1
            )`,
            store.id
          );

          await tx.$executeRawUnsafe(
            `DELETE FROM public.product_variants WHERE "productId" IN (
              SELECT id FROM public.products WHERE "storeId" = $1
            )`,
            store.id
          );

          await tx.product.deleteMany({ where: { storeId: store.id } });
          await tx.category.deleteMany({ where: { storeId: store.id } });

          // 2f. Horarios, suscripción, transacciones, cupones, campos y pagos
          await tx.$executeRawUnsafe(
            `DELETE FROM public.time_ranges WHERE "scheduleId" IN (
              SELECT id FROM public.day_schedules WHERE "storeId" = $1
            )`,
            store.id
          );

          await tx.daySchedule.deleteMany({ where: { storeId: store.id } });
          await tx.subscription.deleteMany({ where: { storeId: store.id } });
          await tx.balanceTransaction.deleteMany({ where: { storeId: store.id } });
          await tx.coupon.deleteMany({ where: { storeId: store.id } });
          await tx.orderField.deleteMany({ where: { storeId: store.id } });
          await tx.storePaymentMethod.deleteMany({ where: { storeId: store.id } });

          // 2g. Eliminar la tienda raíz
          await tx.store.delete({ where: { id: store.id } });

          // 2h. Si el usuario dueño no es admin y no tiene más tiendas, eliminarlo de public.users y auth.users
          if (targetUserId && !isOwnerAdmin) {
            const remainingStores = await tx.store.count({
              where: { userId: targetUserId },
            });

            if (remainingStores === 0) {
              console.log(
                `[API /api/admin/stores/delete] Eliminando usuario ${targetUserEmail || targetUserId} (${targetUserId}) de public.users y auth.users...`
              );

              await tx.balanceTransaction.updateMany({
                where: { adminUserId: targetUserId },
                data: { adminUserId: null },
              });
              await tx.chatbotPaymentRequest.updateMany({
                where: { reviewedByUserId: targetUserId },
                data: { reviewedByUserId: null },
              });
              await tx.adminAuditLog.updateMany({
                where: { adminUserId: targetUserId },
                data: { adminUserId: null },
              });

              if (uuidRegex.test(targetUserId)) {
                await tx.$executeRawUnsafe(
                  `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                  targetUserId
                );
              }

              await tx.user.deleteMany({ where: { id: targetUserId } });

              // Limpieza defensiva si existiera otro registro residual sin tiendas con exactamente el mismo email
              if (targetUserEmail) {
                const residualUsers = await tx.user.findMany({
                  where: {
                    email: { equals: targetUserEmail, mode: 'insensitive' },
                    role: 'user',
                  },
                  select: { id: true, _count: { select: { stores: true } } },
                });
                for (const ru of residualUsers) {
                  if (ru._count.stores === 0) {
                    await tx.feedback.deleteMany({ where: { userId: ru.id } });
                    await tx.newsItem.deleteMany({ where: { authorId: ru.id } });
                    await tx.balanceTransaction.updateMany({
                      where: { adminUserId: ru.id },
                      data: { adminUserId: null },
                    });
                    await tx.chatbotPaymentRequest.updateMany({
                      where: { reviewedByUserId: ru.id },
                      data: { reviewedByUserId: null },
                    });
                    await tx.adminAuditLog.updateMany({
                      where: { adminUserId: ru.id },
                      data: { adminUserId: null },
                    });
                    if (uuidRegex.test(ru.id)) {
                      await tx.$executeRawUnsafe(
                        `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                        ru.id
                      );
                    }
                    await tx.user.deleteMany({ where: { id: ru.id } });
                  }
                }

                // Si ya no queda ningún usuario ni tienda con ese email en public, limpiar también auth.users residual por email
                const [leftUsers, leftStores] = await Promise.all([
                  tx.user.count({ where: { email: { equals: targetUserEmail, mode: 'insensitive' } } }),
                  tx.store.count({ where: { email: { equals: targetUserEmail, mode: 'insensitive' } } }),
                ]);
                if (leftUsers === 0 && leftStores === 0) {
                  await tx.$executeRawUnsafe(
                    `DO $$ BEGIN DELETE FROM auth.users WHERE LOWER(email) = LOWER($1); EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                    targetUserEmail
                  );
                }
              }

              userDeleted = true;
            }
          }
        },
        { timeout: 30000 }
      );

      // 3. Una vez confirmada la transacción en BD, limpiar caches + estado chatbot en memoria + instancias Evolution Go + imágenes R2
      invalidateStoreLookupCache(store.id);
      invalidateStoreLookupCache(store.username);
      chatbotModule.cleanupStoreState(store.id);
      newsGlobalCache = null;
      if (targetUserId && userDeleted) {
        invalidateUserCache(targetUserId);
      }

      const deletedEvolutionInstances: string[] = [];
      if (getEvolutionConfig().isConfigured) {
        try {
          const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
          const candidateNames = new Set(
            [
              evolutionInstanceName,
              store.username ? normalizeEvolutionInstanceName(store.username) : null,
              normalizeEvolutionInstanceName(store.id),
            ].filter((v): v is string => Boolean(v && v.trim() && v !== systemInstance))
          );

          const evoList = await listAllEvolutionGoInstances().catch(() => ({ ok: false, instances: [] }));
          const targetsToDelete = new Set<string>();
          if (evoList.ok) {
            const webhookNeedle = `/api/chatbot/webhook/${store.id}`;
            for (const inst of evoList.instances) {
              if (!inst.name || (systemInstance && inst.name === systemInstance)) continue;
              if (
                candidateNames.has(inst.name) ||
                (inst.webhook && inst.webhook.includes(webhookNeedle))
              ) {
                targetsToDelete.add(inst.name);
              }
            }
          } else if (evolutionInstanceName && evolutionInstanceName !== systemInstance) {
            targetsToDelete.add(evolutionInstanceName);
          }

          if (targetsToDelete.size > 0) {
            const results = await Promise.allSettled(
              Array.from(targetsToDelete).map(async (instName) => {
                const ok = await deleteEvolutionInstance(instName);
                return { instName, ok };
              })
            );
            for (const r of results) {
              if (r.status === 'fulfilled' && r.value.ok) {
                deletedEvolutionInstances.push(r.value.instName);
              }
            }
          }
        } catch (err) {
          console.warn(`[API /api/admin/stores/delete] Error limpiando instancias Evolution para tienda ${store.id}:`, err);
        }
      }

      let storageDeletedCount = 0;
      if (urlsToDelete.length > 0) {
        const storageResults = await Promise.allSettled(urlsToDelete.map((u) => deleteFromStorage(u)));
        for (const r of storageResults) {
          if (r.status === 'fulfilled' && r.value) {
            storageDeletedCount += 1;
          }
        }
      }

      // 4. Registro de auditoría no bloqueante
      void prisma.adminAuditLog
        .create({
          data: {
            adminUserId: adminCheck.user?.id,
            action: 'ELIMINAR_EMPRESA',
            targetEntity: 'Store',
            targetId: store.id,
            targetName: store.username,
            details: {
              storeId: store.id,
              username: store.username,
              businessName: store.businessName,
              userDeleted,
              userEmail: store.user?.email || store.email,
              evolutionInstancesDeleted: deletedEvolutionInstances,
              storageUrlsFound: urlsToDelete.length,
              storageDeletedCount,
              deletedBy: adminCheck.user?.email,
            },
            ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
            userAgent: (req.headers['user-agent'] as string) || undefined,
          },
        })
        .catch((e: any) => console.warn('Could not record audit log:', e?.message));

      console.log(
        `[API /api/admin/stores/delete] Tienda ${store.username} eliminada (userDeleted=${userDeleted}, storageFiles=${storageDeletedCount}/${urlsToDelete.length}, evolutionDeleted=${deletedEvolutionInstances.join(',') || 'none'}).`
      );
      return res.json({
        success: true,
        deleted: true,
        storeId: store.id,
        userDeleted,
        storageDeletedCount,
        evolutionInstancesDeleted: deletedEvolutionInstances.length,
      });
    } else {
      // Soft-delete
      await prisma.store.update({
        where: { id: store.id },
        data: {
          deletedAt: new Date(),
          isDisabled: true,
          disabledReason: 'Eliminada por el administrador',
        },
      });
      invalidateStoreLookupCache(store.id);
      invalidateStoreLookupCache(store.username);

      return res.json({ success: true, softDeleted: true, storeId: store.id });
    }
  } catch (err: any) {
    console.error('Error in /api/admin/stores/delete:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar tienda y usuario' });
  }
});

// Public / Store API: Fetch News con soporte para filtro de tienda específica y cache global
app.get('/api/news', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const { storeId, username } = req.query;
    let targetStoreId: string | null = null;

    if (typeof storeId === 'string' && storeId.trim()) {
      targetStoreId = storeId.trim();
    } else if (typeof username === 'string' && username.trim()) {
      const store = await getCachedStoreSummary(username.trim().toLowerCase());
      if (store) targetStoreId = store.id;
    }

    const forceFresh = req.query.fresh === '1';
    if (!forceFresh && !targetStoreId && newsGlobalCache && newsGlobalCache.expiresAt > Date.now()) {
      return res.json({ success: true, news: newsGlobalCache.data });
    }

    const news = await prisma.newsItem.findMany({
      where: {
        isPublished: true,
        ...(targetStoreId
          ? {
              OR: [{ storeId: null }, { storeId: targetStoreId }],
            }
          : {
              storeId: null,
            }),
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!targetStoreId) {
      newsGlobalCache = { data: news, expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS };
    }

    return res.json({ success: true, news });
  } catch (err: any) {
    console.error('Error in GET /api/news:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al obtener novedades' });
  }
});

// Admin API: Review Recharge Transaction (Aprobar o Rechazar con generación automática de Novedad/Aviso para el negocio)
app.post('/api/admin/recharges/review', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { txId, newStatus, adminNotes, badge } = req.body;
    if (!txId || !newStatus) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos (txId, newStatus)' });
    }

    const tx = await prisma.balanceTransaction.findUnique({
      where: { id: txId },
      include: {
        store: { select: { id: true, username: true, businessName: true, balance: true } },
      },
    });

    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transacción no encontrada' });
    }

    if (tx.status !== 'pendiente_verificacion') {
      return res.status(400).json({ success: false, error: 'La transacción ya fue procesada anteriormente' });
    }

    const isApprove = newStatus === 'completado';
    const cleanNotes = (adminNotes || '').trim();
    const effectiveBadge = (badge || 'AVISO').toUpperCase();

    let newBalance = Number(tx.store.balance);
    let createdNewsId: string | null = null;

    if (isApprove) {
      const creditToAdd = Number(tx.amount) + Number(tx.bonusAmount || 0);
      const updatedStore = await prisma.$transaction(async (txPrisma) => {
        await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
        return txPrisma.store.update({
          where: { id: tx.storeId },
          data: {
            balance: { increment: creditToAdd },
          },
        });
      });
      newBalance = Number(updatedStore.balance);

      await prisma.balanceTransaction.update({
        where: { id: txId },
        data: {
          status: 'completado',
          approvedAt: new Date().toISOString(),
          adminNotes: cleanNotes || undefined,
          adminUserId: adminCheck.user?.id,
        },
      });

      void prisma.adminAuditLog.create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'APROBAR_RECARGA',
          targetEntity: 'BalanceTransaction',
          targetId: txId,
          targetName: tx.store.username,
          details: {
            amount: Number(tx.amount),
            bonus: tx.bonusAmount ? Number(tx.bonusAmount) : 0,
            totalCredit: creditToAdd,
            newBalance,
            notes: cleanNotes,
          },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      }).catch((e: any) => console.warn('Could not record audit log:', e?.message));
    } else {
      // RECHAZADO: Actualizar transacción y crear novedad en la tabla news para ese negocio
      const newsDesc = cleanNotes
        ? `Tu comprobante de recarga por S/ ${Number(tx.amount).toFixed(2)}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado.\n\nMotivo / Observación: ${cleanNotes}\n\nPor favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.`
        : `Tu comprobante de recarga por S/ ${Number(tx.amount).toFixed(2)}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado por el administrador.\n\nPor favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.`;

      const [, newsItem] = await Promise.all([
        prisma.balanceTransaction.update({
          where: { id: txId },
          data: {
            status: 'rechazado',
            adminNotes: cleanNotes || undefined,
            adminUserId: adminCheck.user?.id,
          },
        }),
        prisma.newsItem.create({
          data: {
            badge: effectiveBadge as any,
            title: `Recarga Rechazada (S/ ${Number(tx.amount).toFixed(2)})`,
            description: newsDesc,
            targetAudience: 'todos',
            isPublished: true,
            authorId: adminCheck.user?.id,
            storeId: tx.storeId,
          },
        }),
      ]);
      createdNewsId = newsItem.id;

      void prisma.adminAuditLog.create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'RECHAZAR_RECARGA',
          targetEntity: 'BalanceTransaction',
          targetId: txId,
          targetName: tx.store.username,
          details: {
            amount: Number(tx.amount),
            notes: cleanNotes,
            storeId: tx.storeId,
            storeUsername: tx.store.username,
            createdNewsId,
          },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      }).catch((e: any) => console.warn('Could not record audit log:', e?.message));
    }

    return res.json({
      success: true,
      status: isApprove ? 'completado' : 'rechazado',
      newBalance,
      newsId: createdNewsId,
    });
  } catch (err: any) {
    console.error('Error in /api/admin/recharges/review:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al procesar recarga' });
  }
});

// ============================================================================
// SaaS Global Config (Público lectura / Admin escritura)
// ============================================================================
const DEFAULT_SAAS_CONFIG = {
  id: 'default',
  welcomeBonusPEN: 15,
  yapeHolderName: 'Lidini Pagos S.A.C.',
  yapePhone: '+51 987 654 321',
  yapeEnabled: true,
  bankName: 'BCP',
  bankAccountTitle: 'Lidini Soles Oficial (BCP)',
  bankAccountNumber: '193-94827102-0-44',
  bankCci: '0021930094827102044',
  bankCurrencyLabel: 'Soles',
  transferEnabled: true,
  rechargeTiers: [
    { amount: 20, bonus: 0, label: 'Básico', isPopular: false },
    { amount: 50, bonus: 3, label: 'Popular', isPopular: true },
    { amount: 100, bonus: 10, label: 'Mejor Bono (+10%)', isPopular: false },
  ],
  customTier50Bonus: 3,
  customTier100Pct: 10,
  supportWhatsapp: '',
};

function serializeSaasConfig(row: any) {
  if (!row) return DEFAULT_SAAS_CONFIG;
  const tiers = Array.isArray(row.rechargeTiers)
    ? row.rechargeTiers.map((t: any) => ({
        amount: Number(t?.amount) || 0,
        bonus: Number(t?.bonus) || 0,
        label: String(t?.label || ''),
        isPopular: Boolean(t?.isPopular),
      }))
    : DEFAULT_SAAS_CONFIG.rechargeTiers;
  return {
    id: row.id || 'default',
    welcomeBonusPEN: Number(row.welcomeBonusPEN ?? 15),
    yapeHolderName: row.yapeHolderName ?? DEFAULT_SAAS_CONFIG.yapeHolderName,
    yapePhone: row.yapePhone ?? DEFAULT_SAAS_CONFIG.yapePhone,
    yapeEnabled: row.yapeEnabled ?? true,
    bankName: row.bankName ?? DEFAULT_SAAS_CONFIG.bankName,
    bankAccountTitle: row.bankAccountTitle ?? DEFAULT_SAAS_CONFIG.bankAccountTitle,
    bankAccountNumber: row.bankAccountNumber ?? DEFAULT_SAAS_CONFIG.bankAccountNumber,
    bankCci: row.bankCci ?? DEFAULT_SAAS_CONFIG.bankCci,
    bankCurrencyLabel: row.bankCurrencyLabel ?? DEFAULT_SAAS_CONFIG.bankCurrencyLabel,
    transferEnabled: row.transferEnabled ?? true,
    rechargeTiers: tiers,
    customTier50Bonus: Number(row.customTier50Bonus ?? 3),
    customTier100Pct: Number(row.customTier100Pct ?? 10),
    supportWhatsapp: row.supportWhatsapp ?? '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

app.get('/api/saas/config', async (req, res) => {
  try {
    const forceFresh = req.query.fresh === '1';
    if (!forceFresh && saasConfigCache && saasConfigCache.expiresAt > Date.now()) {
      return res.json({ success: true, config: saasConfigCache.data });
    }
    const row = await prisma.saasSetting.findUnique({ where: { id: 'default' } });
    const serialized = serializeSaasConfig(row);
    saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return res.json({ success: true, config: serialized });
  } catch (err: any) {
    console.warn('Error in GET /api/saas/config:', err?.message);
    return res.json({ success: true, config: DEFAULT_SAAS_CONFIG });
  }
});

app.put('/api/admin/saas-config', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const body = req.body || {};
    const cleanTiers = Array.isArray(body.rechargeTiers)
      ? body.rechargeTiers
          .map((t: any) => ({
            amount: Math.max(1, Number(t?.amount) || 0),
            bonus: Math.max(0, Number(t?.bonus) || 0),
            label: String(t?.label || '').trim() || `S/ ${Number(t?.amount) || 0}`,
            isPopular: Boolean(t?.isPopular),
          }))
          .filter((t: any) => t.amount > 0)
      : DEFAULT_SAAS_CONFIG.rechargeTiers;

    const data = {
      welcomeBonusPEN: Math.max(0, Number(body.welcomeBonusPEN ?? 15)),
      yapeHolderName: String(body.yapeHolderName ?? '').trim() || DEFAULT_SAAS_CONFIG.yapeHolderName,
      yapePhone: String(body.yapePhone ?? '').trim(),
      yapeEnabled: body.yapeEnabled !== false,
      bankName: String(body.bankName ?? '').trim() || 'BCP',
      bankAccountTitle: String(body.bankAccountTitle ?? '').trim(),
      bankAccountNumber: String(body.bankAccountNumber ?? '').trim(),
      bankCci: String(body.bankCci ?? '').trim(),
      bankCurrencyLabel: String(body.bankCurrencyLabel ?? '').trim() || 'Soles',
      transferEnabled: body.transferEnabled !== false,
      rechargeTiers: cleanTiers,
      customTier50Bonus: Math.max(0, Number(body.customTier50Bonus ?? 3)),
      customTier100Pct: Math.max(0, Math.min(100, Number(body.customTier100Pct ?? 10))),
      supportWhatsapp: String(body.supportWhatsapp ?? '').trim(),
    };

    const saved = await prisma.saasSetting.upsert({
      where: { id: 'default' },
      update: data,
      create: { id: 'default', ...data },
    });

    const serialized = serializeSaasConfig(saved);
    saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'EDITAR_CONFIG_SAAS',
          targetEntity: 'SaasSetting',
          targetId: 'default',
          targetName: 'Configuración SaaS',
          details: data,
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, config: serialized });
  } catch (err: any) {
    console.error('Error in PUT /api/admin/saas-config:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar configuración SaaS' });
  }
});

// ============================================================================
// Admin API: Métricas Financieras, Adopción y Alertas de Vencimiento
// ============================================================================
app.get('/api/admin/metrics', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const now = new Date();
    const limaParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .format(now)
      .split('-');
    const currentYear = Number(limaParts[0]);
    const currentMonth = Number(limaParts[1]); // 1-12
    const lastMonthDate = new Date(Date.UTC(currentYear, currentMonth - 2, 1));
    const lastMonthYear = lastMonthDate.getUTCFullYear();
    const lastMonthNum = lastMonthDate.getUTCMonth() + 1;
    const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    const getLimaYearMonth = (dt: Date) => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Lima',
        year: 'numeric',
        month: '2-digit',
      })
        .format(dt)
        .split('-');
      return { y: Number(parts[0]), m: Number(parts[1]) };
    };

    const [stores, txs, newsCount] = await Promise.all([
      prisma.store.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          username: true,
          businessName: true,
          whatsappNumber: true,
          email: true,
          balance: true,
          isDisabled: true,
          disabledReason: true,
          createdAt: true,
          subscription: {
            select: {
              planName: true,
              billingCycle: true,
              planExpiryDate: true,
              planIsActive: true,
              isCancelled: true,
            },
          },
          _count: {
            select: { products: true },
          },
        },
      }),
      prisma.balanceTransaction.findMany({
        where: {
          store: { deletedAt: null },
        },
        select: {
          id: true,
          type: true,
          title: true,
          amount: true,
          bonusAmount: true,
          status: true,
          approvedAt: true,
          createdAt: true,
        },
      }),
      prisma.newsItem.count(),
    ]);

    const totalStores = stores.length;
    const activeStores = stores.filter((s) => !s.isDisabled).length;
    const disabledStores = stores.filter((s) => isStoreAdminSuspended(s)).length;
    const pausedStores = stores.filter((s) => s.isDisabled && !isStoreAdminSuspended(s)).length;
    const totalCirculatingBalance = stores.reduce((acc, s) => acc + (Number(s.balance) || 0), 0);
    const newStoresThisWeek = stores.filter((s) => s.createdAt && new Date(s.createdAt).getTime() >= sevenDaysAgoMs).length;
    const newStoresThisMonth = stores.filter((s) => {
      if (!s.createdAt) return false;
      const ym = getLimaYearMonth(new Date(s.createdAt));
      return ym.y === currentYear && ym.m === currentMonth;
    }).length;
    const storesWithoutProducts = stores.filter((s) => (s._count?.products ?? 0) === 0).length;

    let activeSubs = 0;
    let freeSubs = 0;
    let inicialSubs = 0;
    let commercialSubs = 0;
    let premiumSubs = 0;

    const expiringSoonSubs: any[] = [];
    const expiredSubs: any[] = [];

    const nowMs = now.getTime();
    const sevenDaysAheadMs = nowMs + 7 * 24 * 60 * 60 * 1000;

    for (const s of stores) {
      const sub = s.subscription;
      const planName = String(sub?.planName || 'PLAN_GRATUITO').toUpperCase();
      const isFree = planName === 'PLAN_GRATUITO' || !sub || sub.isCancelled || !sub.planIsActive;

      if (sub?.planIsActive) activeSubs++;
      if (isFree) {
        freeSubs++;
      } else if (planName === 'PLAN_INICIAL') {
        inicialSubs++;
      } else if (planName === 'PLAN_COMERCIAL') {
        commercialSubs++;
      } else if (planName === 'PLAN_PREMIUM') {
        premiumSubs++;
      }

      if (!isFree && sub?.planExpiryDate) {
        const expMs = new Date(sub.planExpiryDate).getTime();
        if (!isNaN(expMs)) {
          const daysRemaining = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
          const item = {
            storeId: s.id,
            username: s.username,
            businessName: s.businessName || s.username,
            whatsappNumber: s.whatsappNumber || '',
            email: s.email || '',
            planName,
            billingCycle: sub.billingCycle,
            planExpiryDate: sub.planExpiryDate,
            daysRemaining,
          };
          if (expMs < nowMs) {
            expiredSubs.push(item);
          } else if (expMs <= sevenDaysAheadMs) {
            expiringSoonSubs.push(item);
          }
        }
      }
    }

    expiringSoonSubs.sort((a, b) => a.daysRemaining - b.daysRemaining);
    expiredSubs.sort((a, b) => b.daysRemaining - a.daysRemaining);

    const paidSubs = inicialSubs + commercialSubs + premiumSubs;
    const conversionRate = totalStores > 0 ? Number(((paidSubs / totalStores) * 100).toFixed(1)) : 0;

    let pendingRecharges = 0;
    let revenueThisMonth = 0;
    let revenueLastMonth = 0;
    let revenueTotal = 0;
    let revenueLast30Days = 0;
    let planSalesThisMonth = 0;
    let bonusesGrantedTotal = 0;

    for (const t of txs) {
      if (t.status === 'pendiente_verificacion') {
        pendingRecharges++;
      }
      if (t.status !== 'completado') continue;

      const amt = Number(t.amount) || 0;
      const bonus = Number(t.bonusAmount) || 0;
      const refDateRaw = t.approvedAt || t.createdAt;
      const refDate = refDateRaw ? new Date(refDateRaw) : new Date(t.createdAt);
      const validDate = !isNaN(refDate.getTime()) ? refDate : new Date(t.createdAt);
      const ym = getLimaYearMonth(validDate);

      if (t.type === 'recarga_yape' || t.type === 'recarga_transferencia') {
        revenueTotal += amt;
        bonusesGrantedTotal += bonus;
        if (ym.y === currentYear && ym.m === currentMonth) revenueThisMonth += amt;
        if (ym.y === lastMonthYear && ym.m === lastMonthNum) revenueLastMonth += amt;
        if (validDate.getTime() >= thirtyDaysAgoMs) revenueLast30Days += amt;
      } else if (t.type === 'recarga_manual_admin') {
        const isWelcomeOrPromo =
          /bienvenida/i.test(t.title || '') || /^tx[-_]bono/i.test(t.id || '');
        if (isWelcomeOrPromo) {
          bonusesGrantedTotal += amt + bonus;
        } else {
          bonusesGrantedTotal += bonus;
        }
      } else if (t.type === 'pago_plan') {
        const spent = Math.abs(amt);
        if (ym.y === currentYear && ym.m === currentMonth) planSalesThisMonth += spent;
      }
    }

    return res.json({
      success: true,
      metrics: {
        totalStores,
        activeStores,
        disabledStores,
        pausedStores,
        totalCirculatingBalance: Number(totalCirculatingBalance.toFixed(2)),
        activeSubs,
        freeSubs,
        inicialSubs,
        commercialSubs,
        premiumSubs,
        paidSubs,
        conversionRate,
        pendingRecharges,
        totalNews: newsCount,
        revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
        revenueLastMonth: Number(revenueLastMonth.toFixed(2)),
        revenueLast30Days: Number(revenueLast30Days.toFixed(2)),
        revenueTotal: Number(revenueTotal.toFixed(2)),
        planSalesThisMonth: Number(planSalesThisMonth.toFixed(2)),
        bonusesGrantedTotal: Number(bonusesGrantedTotal.toFixed(2)),
        newStoresThisWeek,
        newStoresThisMonth,
        storesWithoutProducts,
        expiringSoonSubs,
        expiredSubs,
      },
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/metrics:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error cargando métricas' });
  }
});

// ============================================================================
// Admin API: Detalle e historial financiero de una empresa
// ============================================================================
app.get('/api/admin/stores/:storeId/history', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId } = req.params;
    const [transactions, subscription] = await Promise.all([
      prisma.balanceTransaction.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.subscription.findUnique({
        where: { storeId },
        include: { planConfig: { select: { name: true, productLimit: true, planKey: true } } },
      }),
    ]);

    return res.json({
      success: true,
      transactions: transactions.map((t) => ({
        ...t,
        amount: Number(t.amount) || 0,
        bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
      })),
      subscription,
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/stores/:storeId/history:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al obtener historial' });
  }
});

// Admin API: Editar notas internas de una empresa
app.post('/api/admin/stores/notes', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId, adminNotes } = req.body || {};
    if (!storeId) {
      return res.status(400).json({ success: false, error: 'Falta storeId' });
    }

    const cleanNotes = typeof adminNotes === 'string' ? adminNotes.trim() : '';
    const updated = await prisma.store.update({
      where: { id: storeId },
      data: { adminNotes: cleanNotes || null },
      select: { id: true, username: true, adminNotes: true },
    });

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'EDITAR_NOTAS_EMPRESA',
          targetEntity: 'Store',
          targetId: updated.id,
          targetName: updated.username,
          details: { adminNotes: updated.adminNotes },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, adminNotes: updated.adminNotes || '' });
  } catch (err: any) {
    console.error('Error in POST /api/admin/stores/notes:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar notas' });
  }
});

// Admin API: Acreditar (+) o Ajustar (+/-) saldo manualmente en una empresa
app.post('/api/admin/stores/balance', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId, mode = 'credit', amount, bonusAmount = 0, reason } = req.body || {};
    if (!storeId) {
      return res.status(400).json({ success: false, error: 'Falta storeId' });
    }

    const numericAmount = Number(amount);
    const numericBonus = Math.max(0, Number(bonusAmount) || 0);
    const cleanReason = String(reason || '').trim();

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ success: false, error: 'El monto debe ser mayor a 0' });
    }
    if (!cleanReason) {
      return res.status(400).json({ success: false, error: 'Debes indicar el motivo del movimiento' });
    }

    const isDebit = mode === 'debit';
    const delta = isDebit ? -numericAmount : numericAmount + numericBonus;

    const result = await prisma.$transaction(async (txPrisma) => {
      const store = await txPrisma.store.findUnique({
        where: { id: storeId },
        select: { id: true, username: true, balance: true },
      });
      if (!store) {
        throw new Error('Tienda no encontrada');
      }

      const currentBalance = Number(store.balance) || 0;
      const nextBalance = Number((currentBalance + delta).toFixed(2));
      if (nextBalance < 0) {
        throw new Error(`El descuento excede el saldo actual (S/ ${currentBalance.toFixed(2)})`);
      }

      await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
      const updatedStore = await txPrisma.store.update({
        where: { id: storeId },
        data: { balance: nextBalance },
        select: { id: true, username: true, balance: true },
      });

      const txRecord = await txPrisma.balanceTransaction.create({
        data: {
          id: `tx_${isDebit ? 'adj' : 'adm'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          storeId,
          type: isDebit ? 'ajuste_admin' : 'recarga_manual_admin',
          title: isDebit ? `Ajuste administrativo: ${cleanReason}` : `Acreditación manual: ${cleanReason}`,
          amount: isDebit ? -numericAmount : numericAmount,
          bonusAmount: !isDebit && numericBonus > 0 ? numericBonus : null,
          status: 'completado',
          approvedAt: new Date().toISOString(),
          adminNotes: cleanReason,
          adminUserId: adminCheck.user?.id,
        },
      });

      return { updatedStore, txRecord, previousBalance: currentBalance, nextBalance };
    });

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: isDebit ? 'AJUSTAR_SALDO' : 'AGREGAR_SALDO_MANUAL',
          targetEntity: 'Store',
          targetId: result.updatedStore.id,
          targetName: result.updatedStore.username,
          details: {
            mode,
            amount: numericAmount,
            bonus: isDebit ? 0 : numericBonus,
            previousBalance: result.previousBalance,
            newBalance: result.nextBalance,
            reason: cleanReason,
            transactionId: result.txRecord.id,
          },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, newBalance: result.nextBalance });
  } catch (err: any) {
    console.error('Error in POST /api/admin/stores/balance:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Error al actualizar saldo' });
  }
});

// Admin API: Cambiar o extender plan/suscripción manualmente
app.post('/api/admin/stores/subscription', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId, planName, billingCycle, planExpiryDate, planIsActive = true, reason } = req.body || {};
    if (!storeId || !planName) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos (storeId, planName)' });
    }

    const validPlans = ['PLAN_GRATUITO', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM'];
    const normalizedPlan = String(planName).toUpperCase();
    if (!validPlans.includes(normalizedPlan)) {
      return res.status(400).json({ success: false, error: 'Plan no válido' });
    }

    const validCycles = ['mensual', 'trimestral', 'anual'];
    const normalizedCycle = validCycles.includes(billingCycle) ? billingCycle : 'mensual';
    const isFree = normalizedPlan === 'PLAN_GRATUITO';

    const store = await prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, username: true },
    });
    if (!store) {
      return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    const planKey = normalizedPlan.replace('PLAN_', '').toLowerCase();
    const planCfg = await prisma.planConfig.findFirst({
      where: { planKey },
      select: { id: true, name: true },
    });

    let normalizedExpiry: string | null = null;
    if (!isFree && planExpiryDate) {
      const dt = new Date(planExpiryDate);
      if (!isNaN(dt.getTime())) {
        normalizedExpiry = dt.toISOString();
      }
    } else if (!isFree && !planExpiryDate) {
      const days = normalizedCycle === 'anual' ? 365 : normalizedCycle === 'trimestral' ? 90 : 30;
      normalizedExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    const sub = await prisma.subscription.upsert({
      where: { storeId },
      update: {
        planName: normalizedPlan as any,
        billingCycle: normalizedCycle as any,
        planExpiryDate: normalizedExpiry,
        planIsActive: isFree ? true : Boolean(planIsActive),
        isCancelled: false,
        ...(planCfg?.id ? { planConfigId: planCfg.id } : {}),
      },
      create: {
        id: `sub_${storeId}`,
        storeId,
        planName: normalizedPlan as any,
        billingCycle: normalizedCycle as any,
        planExpiryDate: normalizedExpiry,
        planIsActive: isFree ? true : Boolean(planIsActive),
        isCancelled: false,
        planConfigId: planCfg?.id || `plan_${planKey}`,
      },
    });

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'MODIFICAR_SUSCRIPCION',
          targetEntity: 'Subscription',
          targetId: sub.id,
          targetName: store.username,
          details: {
            storeId,
            planName: normalizedPlan,
            billingCycle: normalizedCycle,
            planExpiryDate: normalizedExpiry,
            planIsActive: sub.planIsActive,
            reason: String(reason || '').trim() || 'Actualización manual desde SuperAdmin',
          },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, subscription: sub });
  } catch (err: any) {
    console.error('Error in POST /api/admin/stores/subscription:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al modificar suscripción' });
  }
});

// ============================================================================
// Admin API: Gestión de Rubros (business_categories)
// ============================================================================
app.get('/api/admin/rubros', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }
    const rubros = await prisma.businessCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return res.json({ success: true, rubros });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar rubros' });
  }
});

app.post('/api/admin/rubros', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { id, name, sortOrder, isActive } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, error: 'El nombre del rubro es obligatorio' });
    }

    const slugId =
      id && String(id).trim()
        ? String(id).trim()
        : `rubro_${cleanName
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')}`;

    const duplicate = await prisma.businessCategory.findFirst({
      where: {
        name: { equals: cleanName, mode: 'insensitive' },
        ...(id ? { id: { not: String(id) } } : {}),
      },
    });
    if (duplicate) {
      return res.status(400).json({ success: false, error: `Ya existe un rubro llamado "${duplicate.name}"` });
    }

    const saved = await prisma.businessCategory.upsert({
      where: { id: slugId },
      update: {
        name: cleanName,
        ...(sortOrder !== undefined ? { sortOrder: Number(sortOrder) || 0 } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
      create: {
        id: slugId,
        name: cleanName,
        sortOrder: Number(sortOrder) || 0,
        isActive: isActive !== false,
      },
    });
    rubrosCache = null;

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'GESTIONAR_RUBRO',
          targetEntity: 'BusinessCategory',
          targetId: saved.id,
          targetName: saved.name,
          details: { operation: id ? 'update' : 'create', rubro: saved },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, rubro: saved });
  } catch (err: any) {
    console.error('Error in POST /api/admin/rubros:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar rubro' });
  }
});

app.delete('/api/admin/rubros/:id', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { id } = req.params;
    const existing = await prisma.businessCategory.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Rubro no encontrado' });
    }

    await prisma.businessCategory.delete({ where: { id } });
    rubrosCache = null;

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'GESTIONAR_RUBRO',
          targetEntity: 'BusinessCategory',
          targetId: id,
          targetName: existing.name,
          details: { operation: 'delete', name: existing.name },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar rubro' });
  }
});

// ============================================================================
// Admin API Fast Endpoints: Tiendas, Recargas, Planes, Novedades, Feedbacks y Auditoría
// ============================================================================

app.get('/api/admin/stores', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const search = String(req.query.q || '').trim().toLowerCase();
    const statusFilter = String(req.query.filter || 'todas').trim();

    const [stores, plans] = await Promise.all([
      prisma.store.findMany({
        where: {
          deletedAt: null,
          ...(statusFilter === 'activas' ? { isDisabled: false } : {}),
          ...(statusFilter === 'inactivas' || statusFilter === 'deshabilitadas' ? { isDisabled: true } : {}),
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          userId: true,
          username: true,
          businessName: true,
          category: true,
          country: true,
          whatsappNumber: true,
          email: true,
          balance: true,
          isDisabled: true,
          disabledReason: true,
          adminNotes: true,
          createdAt: true,
          subscription: {
            select: {
              planName: true,
              billingCycle: true,
              planExpiryDate: true,
              planIsActive: true,
              isCancelled: true,
            },
          },
          _count: {
            select: { products: true, orders: true },
          },
        },
      }),
      prisma.planConfig.findMany({ select: { planKey: true, productLimit: true } }),
    ]);

    const plansLimitMap: Record<string, number | null> = {};
    for (const p of plans) {
      if (p.planKey) plansLimitMap[String(p.planKey).toLowerCase()] = p.productLimit ?? null;
    }

    let items = stores.map((st) => {
      const sub = st.subscription;
      const rawPlanName = String(sub?.planName || 'PLAN_GRATUITO').toUpperCase();
      const isFree =
        rawPlanName === 'PLAN_GRATUITO' ||
        !sub?.planName ||
        sub?.isCancelled ||
        sub?.planIsActive === false;
      const planKey = isFree ? 'gratuito' : rawPlanName.replace('PLAN_', '').toLowerCase();
      const hasPlanConfig = Object.prototype.hasOwnProperty.call(plansLimitMap, planKey);
      const resolvedLimit = hasPlanConfig
        ? plansLimitMap[planKey]
        : (planKey === 'premium' ? null : (planKey === 'comercial' ? 100 : (planKey === 'inicial' ? 50 : 25)));

      return {
        id: st.id,
        userId: st.userId,
        username: st.username,
        businessName: st.businessName || st.username,
        category: st.category || 'General',
        country: st.country || 'Perú',
        whatsappNumber: st.whatsappNumber || '',
        email: st.email || '',
        balance: Number(st.balance) || 0,
        isDisabled: Boolean(st.isDisabled),
        disabledReason: st.disabledReason || '',
        adminNotes: st.adminNotes || '',
        planName: isFree ? 'PLAN_GRATUITO' : rawPlanName,
        billingCycle: sub?.billingCycle || 'mensual',
        planExpiryDate: isFree ? '' : (sub?.planExpiryDate || ''),
        planIsActive: sub?.planIsActive ?? true,
        productLimit: resolvedLimit,
        productCount: st._count?.products ?? 0,
        orderCount: st._count?.orders ?? 0,
        createdAt: st.createdAt ? new Date(st.createdAt).toLocaleDateString('es-PE') : '',
      };
    });

    if (statusFilter === 'inactivas') {
      items = items.filter((st) => isStoreAdminSuspended(st));
    } else if (statusFilter === 'deshabilitadas') {
      items = items.filter((st) => st.isDisabled && !isStoreAdminSuspended(st));
    }

    if (search) {
      items = items.filter(
        (st) =>
          st.username.toLowerCase().includes(search) ||
          st.businessName.toLowerCase().includes(search) ||
          st.email.toLowerCase().includes(search) ||
          st.whatsappNumber.includes(search)
      );
    }

    return res.json({ success: true, stores: items });
  } catch (err: any) {
    console.error('Error in GET /api/admin/stores:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tiendas' });
  }
});

app.post('/api/admin/stores/toggle', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { storeId, isDisabled, reason } = req.body || {};
    if (!storeId) {
      return res.status(400).json({ success: false, error: 'Falta storeId' });
    }

    const nextDisabled = Boolean(isDisabled);
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    const updated = await prisma.store.update({
      where: { id: storeId },
      data: {
        isDisabled: nextDisabled,
        disabledReason: nextDisabled ? (cleanReason || 'Desactivado por el administrador') : null,
      },
      select: { id: true, username: true, isDisabled: true, disabledReason: true },
    });

    invalidateStoreLookupCache(updated.id);
    invalidateStoreLookupCache(updated.username);

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: nextDisabled ? 'DESACTIVAR_EMPRESA' : 'ACTIVAR_EMPRESA',
          targetEntity: 'Store',
          targetId: updated.id,
          targetName: updated.username,
          details: { isDisabled: nextDisabled, reason: updated.disabledReason },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, store: updated });
  } catch (err: any) {
    console.error('Error in POST /api/admin/stores/toggle:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cambiar estado' });
  }
});

app.get('/api/admin/recharges', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const filter = String(req.query.filter || 'todas').trim();
    const where: any = {};
    if (filter === 'pendientes') where.status = 'pendiente_verificacion';
    else if (filter === 'completados') where.status = 'completado';
    else if (filter === 'rechazados') where.status = 'rechazado';

    const txs = await prisma.balanceTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 250,
      include: {
        store: { select: { username: true, businessName: true, email: true } },
      },
    });

    return res.json({
      success: true,
      recharges: txs.map((t) => ({
        ...t,
        amount: Number(t.amount) || 0,
        bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
        storeName: t.store?.businessName || t.store?.username || 'Empresa',
        storeUsername: t.store?.username || '',
        storeEmail: t.store?.email || '',
      })),
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/recharges:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar recargas' });
  }
});

app.get('/api/admin/plans', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const plans = await prisma.planConfig.findMany({
      orderBy: { sortOrder: 'asc' },
    });

    return res.json({
      success: true,
      plans: plans.map((p) => {
        const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
        const anualTotal = Number(p.anualTotalPricePEN) || 0;
        return {
          id: p.id,
          planKey: p.planKey,
          name: p.name,
          maxProducts: p.productLimit ? `Hasta ${p.productLimit} productos.` : 'Sin límite.',
          productLimit: p.productLimit ?? null,
          badgeBg: p.badgeBg || 'bg-[#86efac]',
          badgeText: p.badgeText || 'text-slate-800',
          monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
          trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
          trimestralTotalPricePEN: trimTotal,
          trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
          trimestralDiscountPercent: Number(p.trimestralDiscountPercent) || 0,
          anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
          anualTotalPricePEN: anualTotal,
          anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
          anualDiscountPercent: Number(p.anualDiscountPercent) || 0,
          features: p.features || [],
          isActive: p.isActive ?? true,
          sortOrder: p.sortOrder ?? 0,
        };
      }),
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/plans:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar planes' });
  }
});

app.post('/api/admin/plans/update', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { planId, planData } = req.body || {};
    if (!planId || !planData) {
      return res.status(400).json({ success: false, error: 'Falta planId o planData' });
    }

    const updatePayload: any = {};
    if (planData.name !== undefined) updatePayload.name = String(planData.name).trim();
    if ('productLimit' in planData) {
      updatePayload.productLimit = planData.productLimit === null || planData.productLimit === '' ? null : Math.max(1, Number(planData.productLimit));
    }
    if (planData.monthlyRatePEN !== undefined) updatePayload.monthlyRatePEN = Number(planData.monthlyRatePEN) || 0;
    if (planData.trimestralTotalPricePEN !== undefined) updatePayload.trimestralTotalPricePEN = Number(planData.trimestralTotalPricePEN) || 0;
    if (planData.trimestralOriginalPricePEN !== undefined) updatePayload.trimestralOriginalPricePEN = Number(planData.trimestralOriginalPricePEN) || 0;
    if (planData.trimestralDiscountPercent !== undefined) updatePayload.trimestralDiscountPercent = Number(planData.trimestralDiscountPercent) || 0;
    if (planData.anualTotalPricePEN !== undefined) updatePayload.anualTotalPricePEN = Number(planData.anualTotalPricePEN) || 0;
    if (planData.anualOriginalPricePEN !== undefined) updatePayload.anualOriginalPricePEN = Number(planData.anualOriginalPricePEN) || 0;
    if (planData.anualDiscountPercent !== undefined) updatePayload.anualDiscountPercent = Number(planData.anualDiscountPercent) || 0;
    if (Array.isArray(planData.features)) updatePayload.features = planData.features;
    if (planData.isActive !== undefined) updatePayload.isActive = Boolean(planData.isActive);

    const updated = await prisma.planConfig.update({
      where: { id: String(planId) },
      data: updatePayload,
    });

    plansCache = null;

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'EDITAR_PLAN',
          targetEntity: 'Plan',
          targetId: updated.id,
          targetName: updated.name,
          details: updatePayload,
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, plan: updated });
  } catch (err: any) {
    console.error('Error in POST /api/admin/plans/update:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar plan' });
  }
});

app.get('/api/admin/news', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const newsRows = await prisma.newsItem.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        store: { select: { username: true, businessName: true } },
      },
    });

    const defaultBadges = ['NUEVO', 'MEJORA', 'ACTUALIZACION', 'AVISO', 'IMPORTANTE', 'MANTENIMIENTO', 'PROMO'];
    const distinctBadges = Array.from(new Set([...defaultBadges, ...newsRows.map((n) => String(n.badge)).filter(Boolean)]));

    return res.json({
      success: true,
      badges: distinctBadges,
      news: newsRows.map((n) => ({
        id: n.id,
        badge: n.badge || 'NUEVO',
        dateStr: n.createdAt ? new Date(n.createdAt).toLocaleDateString('es-PE') : '',
        title: n.title,
        description: n.description,
        targetAudience: n.targetAudience || 'todos',
        isPublished: n.isPublished ?? true,
        authorId: n.authorId,
        storeId: n.storeId || null,
        storeName: n.store?.businessName || (n.store?.username ? `/${n.store.username}` : undefined),
        storeUsername: n.store?.username,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })),
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/news:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar novedades' });
  }
});

app.post('/api/admin/news', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const { id, badge, title, description, targetAudience, isPublished, storeId } = req.body || {};
    const cleanTitle = String(title || '').trim();
    const cleanDesc = String(description || '').trim();
    if (!cleanTitle || !cleanDesc) {
      return res.status(400).json({ success: false, error: 'El título y la descripción son obligatorios' });
    }

    const payload: any = {
      badge: (String(badge || 'NUEVO').toUpperCase()) as any,
      title: cleanTitle,
      description: cleanDesc,
      targetAudience: String(targetAudience || 'todos'),
      isPublished: isPublished !== false,
      storeId: storeId || null,
      authorId: adminCheck.user?.id || null,
    };

    const saved = id
      ? await prisma.newsItem.update({ where: { id: String(id) }, data: payload })
      : await prisma.newsItem.create({ data: payload });

    newsGlobalCache = null;

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: id ? 'EDITAR_NOVEDAD' : 'CREAR_NOVEDAD',
          targetEntity: 'News',
          targetId: saved.id,
          targetName: saved.title,
          details: { badge: saved.badge, targetAudience: saved.targetAudience },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({
      success: true,
      news: {
        id: saved.id,
        badge: saved.badge,
        dateStr: saved.createdAt ? new Date(saved.createdAt).toLocaleDateString('es-PE') : new Date().toLocaleDateString('es-PE'),
        title: saved.title,
        description: saved.description,
        targetAudience: saved.targetAudience,
        isPublished: saved.isPublished,
        storeId: saved.storeId || null,
        createdAt: saved.createdAt,
      },
    });
  } catch (err: any) {
    console.error('Error in POST /api/admin/news:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al guardar novedad' });
  }
});

app.get('/api/admin/feedbacks', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const rows = await prisma.feedback.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: {
        store: { select: { businessName: true, username: true } },
      },
    });

    return res.json({
      success: true,
      feedbacks: rows.map((f) => ({
        id: f.id,
        storeId: f.storeId,
        userId: f.userId,
        message: f.message,
        createdAt: f.createdAt
          ? new Date(f.createdAt).toLocaleDateString('es-PE', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
        storeName: f.store?.businessName || f.store?.username || 'Tienda',
      })),
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/feedbacks:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar feedbacks' });
  }
});

app.get('/api/admin/audit-logs', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const logs = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return res.json({ success: true, logs });
  } catch (err: any) {
    console.error('Error in GET /api/admin/audit-logs:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar auditoría' });
  }
});

// ============================================================================
// Admin API: Gestión de Usuarios y Roles Administrativos (SuperAdmin)
// ============================================================================
app.get('/api/admin/users', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const q = String(req.query.q || '').trim();
    const roleFilter = String(req.query.role || 'admins').trim();

    const where: any = {};
    if (roleFilter === 'admins') {
      where.role = { in: ['admin', 'superadmin'] };
    } else if (roleFilter === 'users') {
      where.role = 'user';
    }
    if (q) {
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { stores: { some: { OR: [{ username: { contains: q, mode: 'insensitive' } }, { businessName: { contains: q, mode: 'insensitive' } }] } } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
      take: 80,
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        stores: {
          where: { deletedAt: null },
          select: { id: true, username: true, businessName: true },
        },
      },
    });

    return res.json({ success: true, users });
  } catch (err: any) {
    console.error('Error in GET /api/admin/users:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al cargar usuarios' });
  }
});

app.post('/api/admin/users/role', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    if (adminCheck.user?.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        error: 'Solo un SuperAdmin puede modificar roles o estados de administradores.',
      });
    }

    const { userId, role, isActive } = req.body || {};
    if (!userId) {
      return res.status(400).json({ success: false, error: 'Falta userId' });
    }

    if (userId === adminCheck.user.id) {
      return res.status(400).json({
        success: false,
        error: 'No puedes cambiar tu propio rol ni desactivar tu propia cuenta por seguridad.',
      });
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!target) {
      return res.status(404).json({ success: false, error: 'Usuario no encontrado' });
    }

    const updateData: any = {};
    if (role !== undefined) {
      if (!['user', 'admin', 'superadmin'].includes(role)) {
        return res.status(400).json({ success: false, error: 'Rol no válido' });
      }
      updateData.role = role;
    }
    if (isActive !== undefined) {
      updateData.isActive = Boolean(isActive);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: { id: true, email: true, role: true, isActive: true },
    });

    invalidateUserCache(updated.id);

    void prisma.adminAuditLog
      .create({
        data: {
          adminUserId: adminCheck.user?.id,
          action: 'GESTIONAR_ROL_ADMIN',
          targetEntity: 'User',
          targetId: updated.id,
          targetName: updated.email,
          details: {
            previousRole: target.role,
            newRole: updated.role,
            previousActive: target.isActive,
            newActive: updated.isActive,
          },
          ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || undefined,
        },
      })
      .catch((e: any) => console.warn('Could not record audit log:', e?.message));

    return res.json({ success: true, user: updated });
  } catch (err: any) {
    console.error('Error in POST /api/admin/users/role:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar usuario' });
  }
});


// Admin Maintenance API: Auditoría y limpieza de R2/fotos y datos huérfanos en BD
app.post('/api/admin/maintenance/r2-audit', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const dryRun = req.body?.dryRun !== false;
    const graceMinutes =
      typeof req.body?.graceMinutes === 'number' && Number.isFinite(req.body.graceMinutes)
        ? req.body.graceMinutes
        : 15;
    const checkExternalUrls = Boolean(req.body?.checkExternalUrls);

    const { s3, config } = getS3Client();
    const report = await runR2AndMediaAudit(
      {
        prisma,
        s3,
        r2Config: config,
        localUploadsDir,
        privateUploadsDir,
        pendingPrivateUploadOwners,
        onStoresModified: () => invalidateStoreLookupCache(),
      },
      { dryRun, graceMinutes, checkExternalUrls }
    );

    if (!dryRun && process.env.DATABASE_URL) {
      void prisma.adminAuditLog
        .create({
          data: {
            adminUserId: adminCheck.user?.id,
            action: 'EDITAR_CONFIG_SAAS',
            targetEntity: 'SaasSetting',
            targetId: 'r2-audit',
            targetName: 'Auditoría R2 y Fotos',
            details: {
              maintenanceType: 'r2_audit',
              graceMinutes: report.graceMinutes,
              checkExternalUrls: report.checkExternalUrls,
              summary: report.summary,
              executedBy: adminCheck.user?.email,
            },
            ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
            userAgent: (req.headers['user-agent'] as string) || undefined,
          },
        })
        .catch((e: any) => console.warn('Could not record audit log:', e?.message));
    }

    return res.json({ success: true, report });
  } catch (err: any) {
    console.error('Error in POST /api/admin/maintenance/r2-audit:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al auditar almacenamiento R2' });
  }
});

app.post('/api/admin/maintenance/db-orphans-audit', async (req, res) => {
  try {
    const adminCheck = await getVerifiedAdminUser(req, res);
    if (!adminCheck.authorized) {
      return res.status(adminCheck.status || 403).json({ success: false, error: adminCheck.error });
    }

    const dryRun = req.body?.dryRun !== false;
    const cleanSoftDeletedStores = req.body?.cleanSoftDeletedStores !== false;
    const cleanOrphanUsers = req.body?.cleanOrphanUsers !== false;
    const cleanAuthOrphanUsers = req.body?.cleanAuthOrphanUsers !== false;

    const report = await runDatabaseOrphansAudit(
      {
        prisma,
        deleteStorageUrl: (urlOrKey) => deleteFromStorage(urlOrKey),
        cleanupStoreMemory: (storeId) => chatbotModule.cleanupStoreState(storeId),
        invalidateStoreCache: (keyOrId) => invalidateStoreLookupCache(keyOrId),
        invalidateUserCache: (userId) => invalidateUserCache(userId),
        invalidateNewsCache: () => {
          newsGlobalCache = null;
        },
      },
      {
        dryRun,
        cleanSoftDeletedStores,
        cleanOrphanUsers,
        cleanAuthOrphanUsers,
      }
    );

    if (!dryRun && process.env.DATABASE_URL) {
      void prisma.adminAuditLog
        .create({
          data: {
            adminUserId: adminCheck.user?.id,
            action: 'EDITAR_CONFIG_SAAS',
            targetEntity: 'SaasSetting',
            targetId: 'db-orphans-audit',
            targetName: 'Auditoría BD Huérfanos',
            details: {
              maintenanceType: 'db_orphans_audit',
              options: report.options,
              counts: report.counts,
              executed: report.executed,
              executedBy: adminCheck.user?.email,
            },
            ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
            userAgent: (req.headers['user-agent'] as string) || undefined,
          },
        })
        .catch((e: any) => console.warn('Could not record audit log:', e?.message));
    }

    return res.json({ success: true, report });
  } catch (err: any) {
    console.error('Error in POST /api/admin/maintenance/db-orphans-audit:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al auditar huérfanos en BD' });
  }
});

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
  try {
    validatePrivateMediaSecretConfig();
  } catch (err: any) {
    console.warn('[AI Studio] Private media secret validation warning:', err?.message || err);
  }
  void getCachedJwks().catch(() => {});
  void migrateLegacyPublicPrivateAssets()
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
