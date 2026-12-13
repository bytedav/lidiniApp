import express from 'express';
import http from 'http';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import net from 'node:net';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import {
  createHotPublicFastifyRouter,
  createRouteTimingMiddleware,
  runWithRequestContext,
  shutdownDistributedStore,
  withDistributedLock,
} from './server/core';
import { createChatbotModule } from './server/modules/chatbot';
import { createCrmRouter } from './server/modules/crm';
import { createCatalogRouter } from './server/modules/catalog';
import { createPromotionsRouter } from './server/modules/promotions';
import { createOrdersRouter } from './server/modules/orders';
import { createCajaRouter } from './server/modules/caja';
import { createMiWebRouter } from './server/modules/mi_web';
import { createReportsRouter } from './server/modules/reports';
import {
  createPlansBillingRouter,
  createPlatformMpSubscriptionWebhookHandler,
} from './server/modules/plans_billing';
import { createAdminSaasRouter } from './server/modules/admin_saas';
import {
  SELF_PAUSE_REASON,
  createApiAuthContextMiddleware,
  createAuthRouter,
  getCachedJwks,
  getVerifiedAdminUser as getVerifiedAdminUserFromModule,
  getVerifiedAuth as getVerifiedAuthFromModule,
  invalidateUserCache,
  invalidateUserCacheForUsersOrEmails,
  isStoreAdminSuspended,
  isStoreManagerOrAdmin,
  isStoreOwnerOnly,
  isStoreOwnerOrAdmin,
} from './server/modules/auth';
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
  fetchPublicStorefrontBySlug,
  getCachedStoreSummary as getCachedStoreSummaryFromModule,
  invalidateRubrosCache,
  invalidateStoreLookupCache,
  registerStoreCacheInvalidator,
} from './server/modules/store_settings';
import {
  createMercadoPagoWebhookHandler,
  createShippingPaymentsRouter,
  startMercadoPagoTokenRefreshMonitor,
  validateMpEncryptionConfig,
} from './server/modules/shipping_payments';
import { registerAllPlatformModules } from './server/modules';
import { createAgentRouter } from './server/agent';
import { publishStoreEvent } from './server/chatbot/chatbotRealtime';
import {
  SlidingWindowRateLimiter,
  isValidPrivateMediaUrl,
  validatePrivateMediaSecretConfig,
} from './server/privateMediaCrypto';
import { createPushRouter } from './server/push/pushRouter';
import { getOrInitVapidKeys, registerOrderPushEventListener } from './server/push/pushService';
import { validateEnvOrThrow } from './server/config/env';
import {
  createDomainsRouter,
  createHostResolutionMiddleware,
  startCustomDomainVerificationMonitor,
} from './server/modules/domains';
import { createStorefrontApiRouter } from './server/modules/storefront_api';
import { createMcpRouter } from './server/modules/mcp';
import { createIntegrationsRouter } from './server/modules/integrations';

const runtimeNodeEnv = process.env.NODE_ENV;
const runtimePort = process.env.PORT;
const runtimeAppUrl = process.env.APP_URL;
dotenv.config({ override: runtimeNodeEnv !== 'production' });
if (runtimeNodeEnv) process.env.NODE_ENV = runtimeNodeEnv;
if (runtimePort) process.env.PORT = runtimePort;
if (runtimeAppUrl && /ais-dev-|localhost|127\.0\.0\.1/i.test(runtimeAppUrl)) {
  process.env.APP_URL = runtimeAppUrl;
}
const hasExternalDb = Boolean(String(process.env.DATABASE_URL || '').trim());
try {
  validateEnvOrThrow(process.env, {
    strict: process.env.NODE_ENV === 'production' && hasExternalDb,
  });
} catch (err: any) {
  console.error('[FATAL] Error en variables de entorno:', err?.message || err);
  process.exit(1);
}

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

function normalizeDatabaseUrlForPool(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const isSupabasePooler = /\.pooler\.supabase\.com$/i.test(parsed.hostname);
    const isTransactionPort =
      parsed.port === '6543' || parsed.searchParams.get('pgbouncer') === 'true';

    if (isSupabasePooler && parsed.port === '6543' && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }

    const requestedLimit = Math.max(
      1,
      Number.parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10) || 10
    );
    // El Session Pooler de Supabase (*.pooler.supabase.com:5432) comparte pool_size=15 globalmente;
    // limitar conexiones por instancia si se usa ese endpoint evita FATAL: EMAXCONNSESSION.
    const isSupabaseSessionPooler = isSupabasePooler && !isTransactionPort;
    const effectiveLimit = isSupabaseSessionPooler
      ? Math.min(requestedLimit, 3)
      : requestedLimit;

    if (!parsed.searchParams.has('connection_limit') || isSupabaseSessionPooler) {
      const existing = Number.parseInt(parsed.searchParams.get('connection_limit') || '', 10);
      const finalLimit =
        Number.isFinite(existing) && existing > 0
          ? isSupabaseSessionPooler
            ? Math.min(existing, effectiveLimit)
            : existing
          : effectiveLimit;
      parsed.searchParams.set('connection_limit', String(finalLimit));
    }

    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', process.env.DB_POOL_TIMEOUT || '20');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function probeTcpReachable(host: string, port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const socket = net.connect({ host, port, timeout: timeoutMs }, () => {
      socket.destroy();
      finish(true);
    });
    socket.on('error', () => {
      socket.destroy();
      finish(false);
    });
    socket.on('timeout', () => {
      socket.destroy();
      finish(false);
    });
  });
}

function deriveSupabaseDirectUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!/\.pooler\.supabase\.com$/i.test(parsed.hostname)) return null;
    const decodedUser = decodeURIComponent(parsed.username || '');
    const match = decodedUser.match(/^([^.]+)\.([a-z0-9]{10,})$/i);
    if (!match) return null;
    const [, baseUser, projectRef] = match;
    const direct = new URL(parsed.toString());
    direct.username = baseUser;
    direct.hostname = `db.${projectRef}.supabase.co`;
    direct.port = '5432';
    direct.searchParams.delete('pgbouncer');
    return normalizeDatabaseUrlForPool(direct.toString());
  } catch {
    return null;
  }
}

async function resolveReachableDatabaseUrl(
  rawUrl: string,
  rawDirectUrl?: string
): Promise<string> {
  const primary = normalizeDatabaseUrlForPool(rawUrl);
  const trimmedDirect = String(rawDirectUrl || '').trim();
  const normalizedDirect = trimmedDirect ? normalizeDatabaseUrlForPool(trimmedDirect) : '';

  try {
    const parsedPrimary = new URL(primary);
    const primaryPort = Number(parsedPrimary.port || '5432');

    // Priorizar siempre DATABASE_URL (Transaction Pooler :6543 cuando está configurado) para no
    // saturar el límite reducido de conexiones simultáneas del Session Pooler (:5432).
    if (await probeTcpReachable(parsedPrimary.hostname, primaryPort, 1500)) {
      return primary;
    }

    const candidates: string[] = [];
    if (normalizedDirect) {
      candidates.push(normalizedDirect);
    }
    const derivedDirect = deriveSupabaseDirectUrl(primary);
    if (derivedDirect && !candidates.includes(derivedDirect)) {
      candidates.push(derivedDirect);
    }

    for (const candidate of candidates) {
      try {
        const parsedCand = new URL(candidate);
        const candPort = Number(parsedCand.port || '5432');
        if (
          parsedCand.hostname === parsedPrimary.hostname &&
          candPort === primaryPort
        ) {
          continue;
        }
        if (await probeTcpReachable(parsedCand.hostname, candPort, 1500)) {
          console.warn(
            `[DB] Host ${parsedPrimary.hostname}:${primaryPort} no responde; usando conexión alternativa ${parsedCand.hostname}:${candPort}.`
          );
          return candidate;
        }
      } catch {
        // Ignorar candidato malformado
      }
    }
  } catch {
    // URL no parseable; devolver valor normalizado original
  }
  return primary;
}

const isProductionEnv = process.env.NODE_ENV === 'production';
const rawDatabaseUrl = String(process.env.DATABASE_URL || '').trim();
const rawDirectUrl = String(process.env.DIRECT_URL || '').trim();
const normalizedDatabaseUrl = rawDatabaseUrl
  ? await resolveReachableDatabaseUrl(rawDatabaseUrl, rawDirectUrl)
  : '';
if (normalizedDatabaseUrl) {
  process.env.DATABASE_URL = normalizedDatabaseUrl;
}

let prisma: PrismaClient;
if (!normalizedDatabaseUrl) {
  console.warn('[AI Studio] DATABASE_URL not set — using mock Prisma client');
  prisma = createMockPrisma();
} else {
  try {
    prisma = new PrismaClient({
      datasources: { db: { url: normalizedDatabaseUrl } },
      transactionOptions: {
        maxWait: 10_000,
        timeout: 25_000,
      },
    });
    void prisma
      .$connect()
      .then(() => prisma.$queryRawUnsafe('SELECT 1'))
      .catch(() => {});
  } catch (err) {
    if (isProductionEnv) {
      console.error('[FATAL] No se pudo inicializar PrismaClient en producción:', err);
      process.exit(1);
    }
    console.warn('[AI Studio] Database not connected — using mock (development only)', err);
    prisma = createMockPrisma();
  }
}

const app = express();
app.set('etag', 'weak');
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const containerEnvPort =
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? Number(process.env.DEFAULT_APP_PORT || 3000)
    : Number(process.env.PORT);
const port = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : containerEnvPort) || 3000;

// CORS middleware para soporte completo en iframe y orígenes externos
app.use((req, res, next) => {
  // Storefront API v1 maneja su propia política CORS dinámica estricta por llave pública pk_live_
  if (
    req.path.startsWith('/api/storefront/v1') ||
    req.path === '/api/mcp' ||
    req.path.startsWith('/api/mcp/') ||
    req.path.startsWith('/.well-known/oauth-') ||
    req.path === '/.well-known/openid-configuration'
  ) {
    return next();
  }
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, X-Requested-With, X-Lidini-Client-Id'
  );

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
const getVerifiedAuth = (req: express.Request, res: express.Response) =>
  getVerifiedAuthFromModule(prisma, req, res);
const getVerifiedAdminUser = (req: express.Request, res: express.Response) =>
  getVerifiedAdminUserFromModule(prisma, req, res);

// Chatbot WhatsApp (Evolution Go + IA) module
const chatbotModule = createChatbotModule({
  prisma,
  getVerifiedAuth,
  getVerifiedAdminUser,
  isStoreOwnerOrAdmin,
  isStoreManagerOrAdmin,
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

// Rutas de webhook y upload de archivos con límite específico ANTES del parser global de 1mb
const webhookJsonParser = express.json({ limit: '30mb' });
app.post('/api/chatbot/webhook', webhookJsonParser, chatbotModule.handleWebhook);
app.post('/api/chatbot/webhook/:storeId', webhookJsonParser, chatbotModule.handleWebhook);
app.use('/api/r2/upload', express.json({ limit: '25mb' }));

const mpWebhookJsonParser = express.json({ limit: '1mb' });
app.post(
  '/api/webhooks/mercadopago',
  mpWebhookJsonParser,
  createMercadoPagoWebhookHandler({
    prisma,
    invalidateStoreLookupCache,
    notifyOrderStatusChangeToWhatsapp: (orderId, newStatus) =>
      chatbotModule.notifyOrderStatusChangeToWhatsapp(orderId, newStatus),
  })
);
app.post(
  '/api/webhooks/mercadopago/subscriptions',
  mpWebhookJsonParser,
  createPlatformMpSubscriptionWebhookHandler({
    prisma,
    invalidateStoreLookupCache,
  })
);

// Body & Cookie parsers (1mb por defecto para prevenir payloads excesivos)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(
  ['/api/visits', '/api/storefront/v1/visits'],
  express.text({ type: ['text/plain', 'text/*'], limit: '16kb' })
);
app.use(cookieParser());
app.use(createHostResolutionMiddleware({ prisma }));
app.use('/api', (req, _res, next) => {
  const rawClientId = req.headers['x-lidini-client-id'];
  const originClientId =
    typeof rawClientId === 'string' && rawClientId.trim()
      ? rawClientId.trim().slice(0, 120)
      : null;
  runWithRequestContext({ originClientId }, next);
});
app.use('/api', createRouteTimingMiddleware());

// Compresión Brotli rápida para respuestas JSON >= 1.5 KB (ahorra 20-35% vs gzip)
app.use('/api', (req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (
    !/\bbr\b/i.test(accept) ||
    req.path === '/chatbot/events' ||
    req.path === '/media/private' ||
    req.originalUrl?.startsWith('/api/chatbot/events') ||
    req.originalUrl?.startsWith('/api/media/private')
  ) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    if (
      res.headersSent ||
      res.statusCode === 204 ||
      res.statusCode === 304 ||
      res.getHeader('Content-Encoding') ||
      /no-transform/i.test(String(res.getHeader('Cache-Control') || ''))
    ) {
      return origJson(body);
    }
    try {
      const jsonStr = JSON.stringify(body);
      const buf = Buffer.from(jsonStr, 'utf8');
      if (buf.byteLength < 1536) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(buf.byteLength));
        return res.end(buf);
      }
      zlib.brotliCompress(
        buf,
        {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
            [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
          },
        },
        (err, compressed) => {
          if (res.writableEnded || res.headersSent) return;
          if (!err && compressed && compressed.byteLength < buf.byteLength) {
            res.setHeader('Content-Encoding', 'br');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.vary('Accept-Encoding');
            res.setHeader('Content-Length', String(compressed.byteLength));
            res.end(compressed);
            return;
          }
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Length', String(buf.byteLength));
          res.end(buf);
        }
      );
      return res;
    } catch {
      return origJson(body);
    }
  }) as any;
  return next();
});

// Compresión gzip adaptativa estándar para respuestas JSON/texto >= 1 KB (omite SSE y media binaria/range)
app.use(
  compression({
    threshold: 1024,
    level: 1,
    filter: (req, res) => {
      if (
        req.path === '/api/chatbot/events' ||
        req.path === '/api/media/private' ||
        req.path.startsWith('/uploads/')
      ) {
        return false;
      }
      if (/no-transform/i.test(String(res.getHeader('Cache-Control') || ''))) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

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

// Middleware SSR: Solo se ejecuta para rutas /api protegidas, NUNCA para assets de Vite ni endpoints públicos
app.use('/api', createApiAuthContextMiddleware());


function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

async function enforceIpRateLimit(
  limiter: SlidingWindowRateLimiter,
  req: express.Request,
  res: express.Response,
  prefix: string,
  errorMessage: string
): Promise<boolean> {
  const clientIp = getClientIp(req);
  const check = await limiter.checkAsync(`${prefix}:${clientIp}`);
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
    isStoreManagerOrAdmin,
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
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    selfPauseReason: SELF_PAUSE_REASON,
    deleteUnreferencedMediaUrls: (urls) => deleteUnreferencedMediaUrls(prisma, urls),
    invalidateMemberUserCaches: (targets) => invalidateUserCacheForUsersOrEmails(prisma, targets),
  })
);

// Módulo Caja / Punto de Venta POS (/api/caja/*)
app.use(
  createCajaRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  })
);


// Módulo Pedidos y Flujo Comercial (/api/orders*)
app.use(
  createOrdersRouter({
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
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
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    enforceIpRateLimit,
    publicVisitRateLimiter,
    invalidateStoreLookupCache,
  })
);

// Módulo Catálogo y Variantes (/api/products/*, /api/catalog/reorder, /api/categories*)
app.use(
  createCatalogRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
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
    isStoreManagerOrAdmin,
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
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchFullStoreBySlug,
    selfPauseReason: SELF_PAUSE_REASON,
  })
);


// Módulo Autenticación y Sesiones (/api/auth/*)
app.use(
  createAuthRouter({
    prisma,
    enforceIpRateLimit,
    authRegisterRateLimiter,
    authLoginRateLimiter,
  })
);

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
    invalidateUserCacheForUsersOrEmails: (targets) =>
      invalidateUserCacheForUsersOrEmails(prisma, targets),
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
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    publishStoreEvent,
  })
);
app.use(
  '/api/agent',
  createAgentRouter({
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  })
);
app.use(
  createPushRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
  })
);
app.use(
  createShippingPaymentsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  })
);
app.use(
  createDomainsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchPublicStorefrontBySlug,
  })
);
app.use(
  createStorefrontApiRouter({
    prisma,
    invalidateStoreLookupCache,
    enforceIpRateLimit,
    publicVisitRateLimiter,
  })
);
app.use(
  createMcpRouter({
    prisma,
    getVerifiedAuth,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  })
);
app.use(
  createIntegrationsRouter({
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  })
);

app.all('/api/{*splat}', (_req, res) => {
  res.status(404).json({ success: false, error: 'Ruta API no encontrada' });
});

async function ensureWholesaleSchema(db: PrismaClient): Promise<void> {
  if (!normalizedDatabaseUrl || process.env.SKIP_STARTUP_DDL === 'true') return;
  try {
    const checkRows = await db.$queryRawUnsafe<
      Array<{ has_step: boolean; has_disc: boolean; has_sku_tbl: boolean }>
    >(
      `SELECT
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'wholesaleStepQuantity') AS has_step,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_wholesale_tiers' AND column_name = 'discountType') AS has_disc,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'product_sku_wholesale_tiers') AS has_sku_tbl`
    );
    const status = checkRows?.[0];
    if (status?.has_step && status?.has_disc && status?.has_sku_tbl) {
      return;
    }

    await db.$transaction(async (tx: any) => {
      const lockRows = await tx.$queryRawUnsafe(
        `SELECT pg_try_advisory_xact_lock(hashtext('lidini:ddl:wholesale_v2')) AS locked`
      );
      if (!lockRows?.[0]?.locked) return;

      const recheck = await tx.$queryRawUnsafe(
        `SELECT
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'wholesaleStepQuantity') AS has_step,
           EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_wholesale_tiers' AND column_name = 'discountType') AS has_disc,
           EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'product_sku_wholesale_tiers') AS has_sku_tbl`
      );
      const rs = recheck?.[0];
      if (rs?.has_step && rs?.has_disc && rs?.has_sku_tbl) return;

      const statements = [
        `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WholesaleDiscountType') THEN CREATE TYPE "WholesaleDiscountType" AS ENUM ('fixed', 'percent'); END IF; END $$;`,
        `ALTER TABLE public.products ADD COLUMN IF NOT EXISTS "wholesaleStepQuantity" INTEGER NOT NULL DEFAULT 1;`,
        `ALTER TABLE public.product_wholesale_tiers ADD COLUMN IF NOT EXISTS "discountType" "WholesaleDiscountType" NOT NULL DEFAULT 'fixed', ADD COLUMN IF NOT EXISTS "discountPercent" DECIMAL(5, 2);`,
        `CREATE TABLE IF NOT EXISTS public.product_sku_wholesale_tiers (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "productSkuId" TEXT NOT NULL,
          "minQuantity" INTEGER NOT NULL,
          "discountType" "WholesaleDiscountType" NOT NULL DEFAULT 'fixed',
          "unitPrice" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
          "discountPercent" DECIMAL(5, 2),
          "sortOrder" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "product_sku_wholesale_tiers_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "product_sku_wholesale_tiers_productSkuId_fkey"
            FOREIGN KEY ("productSkuId") REFERENCES public.product_skus("id") ON DELETE CASCADE ON UPDATE CASCADE
        );`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "product_sku_wholesale_tiers_productSkuId_minQuantity_key" ON public.product_sku_wholesale_tiers ("productSkuId", "minQuantity");`,
        `CREATE INDEX IF NOT EXISTS "product_sku_wholesale_tiers_productSkuId_sortOrder_idx" ON public.product_sku_wholesale_tiers ("productSkuId", "sortOrder");`,
      ];
      for (const stmt of statements) {
        await tx.$executeRawUnsafe(stmt);
      }
      console.log('[DB] Esquema mayorista (2 capas) verificado/actualizado.');
    });
  } catch (err: any) {
    console.warn('[DB] No se pudo verificar/aplicar esquema mayorista en arranque:', err?.message || err);
  }
}

async function ensureStoreVisitsSchema(db: PrismaClient): Promise<void> {
  if (!normalizedDatabaseUrl || process.env.SKIP_STARTUP_DDL === 'true') return;
  try {
    const checkRows = await db.$queryRawUnsafe<Array<{ has_idx: boolean }>>(
      `SELECT EXISTS (
         SELECT 1
         FROM pg_indexes
         WHERE schemaname = 'public'
           AND tablename = 'store_visits'
           AND indexname = 'store_visits_storeId_sessionKey_key'
       ) AS has_idx`
    );
    if (checkRows?.[0]?.has_idx) return;
    await db.$transaction(async (tx: any) => {
      const lockRows = await tx.$queryRawUnsafe(
        `SELECT pg_try_advisory_xact_lock(hashtext('lidini:ddl:store_visits_idx')) AS locked`
      );
      if (!lockRows?.[0]?.locked) return;
      await tx.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "store_visits_storeId_sessionKey_key"
         ON "public"."store_visits" ("storeId", "sessionKey")
         WHERE "sessionKey" IS NOT NULL;`
      );
      console.log('[DB] Índice único parcial de store_visits verificado/creado.');
    });
  } catch (err: any) {
    console.warn('[DB] No se pudo verificar índice único de store_visits en arranque:', err?.message || err);
  }
}

async function ensureAdminContentSchema(db: PrismaClient): Promise<void> {
  if (!normalizedDatabaseUrl || process.env.SKIP_STARTUP_DDL === 'true') return;
  try {
    const checkRows = await db.$queryRawUnsafe<
      Array<{
        has_news_ver: boolean;
        has_ann_tbl: boolean;
        has_ann_recip_tbl: boolean;
        has_ann_is_global: boolean;
        has_blog_cat_tbl: boolean;
        has_blog_cat_id: boolean;
        has_tut_cat_tbl: boolean;
        has_tut_cat_id: boolean;
        has_redundant_cols: boolean;
      }>
    >(
      `SELECT
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'news' AND column_name = 'version') AS has_news_ver,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'admin_announcements') AS has_ann_tbl,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'admin_announcement_recipients') AS has_ann_recip_tbl,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'admin_announcements' AND column_name = 'isGlobal') AS has_ann_is_global,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'blog_categories') AS has_blog_cat_tbl,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'blog_posts' AND column_name = 'categoryId') AS has_blog_cat_id,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tutorial_categories') AS has_tut_cat_tbl,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tutorials' AND column_name = 'categoryId') AS has_tut_cat_id,
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public'
             AND (
               (table_name = 'news' AND column_name IN ('category', 'targetAudience', 'storeId')) OR
               (table_name = 'admin_announcements' AND column_name IN ('targetAudience', 'storeId', 'ctaLabel', 'expiresAt')) OR
               (table_name = 'blog_posts' AND column_name IN ('category', 'excerpt', 'tags', 'authorName', 'publishedAt')) OR
               (table_name = 'tutorials' AND column_name IN ('category', 'thumbnailUrl', 'durationLabel', 'level', 'sortOrder'))
             )
         ) AS has_redundant_cols`
    );
    const status = checkRows?.[0];
    if (
      status?.has_news_ver &&
      status?.has_ann_tbl &&
      status?.has_ann_recip_tbl &&
      status?.has_ann_is_global &&
      status?.has_blog_cat_tbl &&
      status?.has_blog_cat_id &&
      status?.has_tut_cat_tbl &&
      status?.has_tut_cat_id &&
      !status?.has_redundant_cols
    ) {
      return;
    }

    const enumStatements = [
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'CREAR_ANUNCIO';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'EDITAR_ANUNCIO';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'ELIMINAR_ANUNCIO';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'CREAR_BLOG';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'EDITAR_BLOG';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'ELIMINAR_BLOG';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'CREAR_TUTORIAL';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'EDITAR_TUTORIAL';`,
      `ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'ELIMINAR_TUTORIAL';`,
      `ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'Announcement';`,
      `ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'BlogPost';`,
      `ALTER TYPE "AdminAuditTargetEntity" ADD VALUE IF NOT EXISTS 'Tutorial';`,
    ];
    for (const stmt of enumStatements) {
      await db.$executeRawUnsafe(stmt).catch(() => {});
    }

    await db.$transaction(async (tx: any) => {
      const lockRows = await tx.$queryRawUnsafe(
        `SELECT pg_try_advisory_xact_lock(hashtext('lidini:ddl:admin_content_v3')) AS locked`
      );
      if (!lockRows?.[0]?.locked) return;

      const statements = [
        // 1. Normalized lookup tables
        `CREATE TABLE IF NOT EXISTS public.blog_categories (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "slug" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "sortOrder" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "blog_categories_pkey" PRIMARY KEY ("id")
        );`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "blog_categories_slug_key" ON public.blog_categories ("slug");`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "blog_categories_name_key" ON public.blog_categories ("name");`,
        `INSERT INTO public.blog_categories ("id", "slug", "name", "sortOrder") VALUES
          ('general', 'general', 'General', 0),
          ('guias', 'guias', 'Guías', 1),
          ('estrategia', 'estrategia', 'Estrategia', 2),
          ('operaciones', 'operaciones', 'Operaciones', 3),
          ('casos-de-exito', 'casos-de-exito', 'Casos de éxito', 4),
          ('novedades', 'novedades', 'Novedades', 5),
          ('comunidad', 'comunidad', 'Comunidad', 6)
        ON CONFLICT ("slug") DO NOTHING;`,

        `CREATE TABLE IF NOT EXISTS public.tutorial_categories (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "slug" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "sortOrder" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "tutorial_categories_pkey" PRIMARY KEY ("id")
        );`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "tutorial_categories_slug_key" ON public.tutorial_categories ("slug");`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "tutorial_categories_name_key" ON public.tutorial_categories ("name");`,
        `INSERT INTO public.tutorial_categories ("id", "slug", "name", "sortOrder") VALUES
          ('primeros-pasos', 'primeros-pasos', 'Primeros pasos', 0),
          ('catalogo-y-productos', 'catalogo-y-productos', 'Catálogo y Productos', 1),
          ('ventas-y-caja', 'ventas-y-caja', 'Ventas y Caja', 2),
          ('vendedor-ai', 'vendedor-ai', 'Vendedor AI', 3),
          ('mi-web', 'mi-web', 'Mi Web', 4),
          ('pagos-y-envios', 'pagos-y-envios', 'Pagos y Envíos', 5),
          ('otros', 'otros', 'Otros', 6)
        ON CONFLICT ("slug") DO NOTHING;`,

        // 2. Announcements & N:M recipient junction table
        `CREATE TABLE IF NOT EXISTS public.admin_announcements (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "badge" "NewsBadge" NOT NULL DEFAULT 'AVISO',
          "title" TEXT NOT NULL,
          "description" TEXT NOT NULL,
          "ctaUrl" TEXT,
          "isGlobal" BOOLEAN NOT NULL DEFAULT true,
          "isPublished" BOOLEAN NOT NULL DEFAULT true,
          "authorId" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "admin_announcements_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "admin_announcements_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES public.users("id") ON DELETE SET NULL ON UPDATE CASCADE
        );`,
        `ALTER TABLE public.admin_announcements ADD COLUMN IF NOT EXISTS "isGlobal" BOOLEAN NOT NULL DEFAULT true;`,
        `CREATE INDEX IF NOT EXISTS "admin_announcements_authorId_idx" ON public.admin_announcements ("authorId");`,

        `CREATE TABLE IF NOT EXISTS public.admin_announcement_recipients (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "announcementId" TEXT NOT NULL,
          "storeId" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "admin_announcement_recipients_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "admin_announcement_recipients_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES public.admin_announcements("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "admin_announcement_recipients_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
        );`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "admin_announcement_recipients_announcementId_storeId_key" ON public.admin_announcement_recipients ("announcementId", "storeId");`,
        `CREATE INDEX IF NOT EXISTS "admin_announcement_recipients_storeId_idx" ON public.admin_announcement_recipients ("storeId");`,

        // Migrate legacy admin_announcements."storeId" and legacy news rows before dropping columns
        `DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'admin_announcements' AND column_name = 'storeId'
          ) THEN
            INSERT INTO public.admin_announcement_recipients ("id", "announcementId", "storeId", "createdAt")
            SELECT (gen_random_uuid())::text, aa."id", aa."storeId", aa."createdAt"
            FROM public.admin_announcements aa
            WHERE aa."storeId" IS NOT NULL
              AND EXISTS (SELECT 1 FROM public.stores s WHERE s."id" = aa."storeId")
            ON CONFLICT ("announcementId", "storeId") DO NOTHING;

            UPDATE public.admin_announcements SET "isGlobal" = false WHERE "storeId" IS NOT NULL;
          END IF;

          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'news' AND column_name = 'storeId'
          ) THEN
            INSERT INTO public.admin_announcements ("id", "badge", "title", "description", "isGlobal", "isPublished", "authorId", "createdAt", "updatedAt")
            SELECT n."id", n."badge", n."title", n."description", (n."storeId" IS NULL), n."isPublished", n."authorId", n."createdAt", n."updatedAt"
            FROM public.news n
            WHERE n."storeId" IS NOT NULL OR n."badge"::text IN ('PROMO', 'AVISO', 'IMPORTANTE', 'MANTENIMIENTO')
            ON CONFLICT ("id") DO NOTHING;

            INSERT INTO public.admin_announcement_recipients ("id", "announcementId", "storeId", "createdAt")
            SELECT (gen_random_uuid())::text, n."id", n."storeId", n."createdAt"
            FROM public.news n
            WHERE n."storeId" IS NOT NULL
              AND EXISTS (SELECT 1 FROM public.stores s WHERE s."id" = n."storeId")
              AND EXISTS (SELECT 1 FROM public.admin_announcements aa WHERE aa."id" = n."id")
            ON CONFLICT ("announcementId", "storeId") DO NOTHING;

            DELETE FROM public.news
            WHERE "storeId" IS NOT NULL OR "badge"::text IN ('PROMO', 'AVISO', 'IMPORTANTE', 'MANTENIMIENTO');
          END IF;
        END $$;`,

        // Clean redundant columns on news and admin_announcements
        `ALTER TABLE public.news ADD COLUMN IF NOT EXISTS "version" TEXT;`,
        `DROP INDEX IF EXISTS "news_storeId_idx";`,
        `ALTER TABLE public.news DROP COLUMN IF EXISTS "category", DROP COLUMN IF EXISTS "targetAudience", DROP COLUMN IF EXISTS "storeId";`,

        `DROP INDEX IF EXISTS "admin_announcements_storeId_idx";`,
        `DROP INDEX IF EXISTS "admin_announcements_isPublished_createdAt_idx";`,
        `ALTER TABLE public.admin_announcements DROP COLUMN IF EXISTS "targetAudience", DROP COLUMN IF EXISTS "storeId", DROP COLUMN IF EXISTS "ctaLabel", DROP COLUMN IF EXISTS "expiresAt";`,
        `CREATE INDEX IF NOT EXISTS "admin_announcements_isPublished_isGlobal_createdAt_idx" ON public.admin_announcements ("isPublished", "isGlobal", "createdAt");`,

        // 3. Blog posts with categoryId FK
        `CREATE TABLE IF NOT EXISTS public.blog_posts (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "title" TEXT NOT NULL,
          "slug" TEXT NOT NULL,
          "content" TEXT NOT NULL,
          "coverImageUrl" TEXT,
          "categoryId" TEXT NOT NULL DEFAULT 'general',
          "authorId" TEXT,
          "isPublished" BOOLEAN NOT NULL DEFAULT false,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "blog_posts_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES public.blog_categories("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "blog_posts_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES public.users("id") ON DELETE SET NULL ON UPDATE CASCADE
        );`,
        `ALTER TABLE public.blog_posts ADD COLUMN IF NOT EXISTS "categoryId" TEXT;`,
        `DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'blog_posts' AND column_name = 'category'
          ) THEN
            INSERT INTO public.blog_categories ("id", "slug", "name")
            SELECT DISTINCT
              COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(bp."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(bp."category")))),
              COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(bp."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(bp."category")))),
              trim(bp."category")
            FROM public.blog_posts bp
            WHERE bp."category" IS NOT NULL AND trim(bp."category") <> ''
              AND NOT EXISTS (
                SELECT 1 FROM public.blog_categories bc
                WHERE lower(bc."name") = lower(trim(bp."category"))
                   OR bc."slug" = COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(bp."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(bp."category"))))
              )
            ON CONFLICT DO NOTHING;

            UPDATE public.blog_posts bp
            SET "categoryId" = COALESCE(
              (SELECT bc."id" FROM public.blog_categories bc WHERE lower(bc."name") = lower(trim(bp."category")) LIMIT 1),
              (SELECT bc."id" FROM public.blog_categories bc WHERE bc."slug" = trim(both '-' from regexp_replace(lower(trim(bp."category")), '[^a-z0-9]+', '-', 'g')) LIMIT 1),
              'general'
            )
            WHERE bp."categoryId" IS NULL;
          END IF;

          UPDATE public.blog_posts
          SET "categoryId" = COALESCE((SELECT "id" FROM public.blog_categories WHERE "slug" = 'general' LIMIT 1), 'general')
          WHERE "categoryId" IS NULL;

          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'blog_posts_categoryId_fkey'
          ) THEN
            ALTER TABLE public.blog_posts
              ADD CONSTRAINT "blog_posts_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES public.blog_categories("id") ON DELETE RESTRICT ON UPDATE CASCADE;
          END IF;
        END $$;`,
        `ALTER TABLE public.blog_posts ALTER COLUMN "categoryId" SET DEFAULT 'general';`,
        `ALTER TABLE public.blog_posts ALTER COLUMN "categoryId" SET NOT NULL;`,
        `DROP INDEX IF EXISTS "blog_posts_isPublished_publishedAt_idx";`,
        `DROP INDEX IF EXISTS "blog_posts_category_idx";`,
        `ALTER TABLE public.blog_posts DROP COLUMN IF EXISTS "category", DROP COLUMN IF EXISTS "excerpt", DROP COLUMN IF EXISTS "tags", DROP COLUMN IF EXISTS "authorName", DROP COLUMN IF EXISTS "publishedAt";`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "blog_posts_slug_key" ON public.blog_posts ("slug");`,
        `CREATE INDEX IF NOT EXISTS "blog_posts_categoryId_idx" ON public.blog_posts ("categoryId");`,
        `CREATE INDEX IF NOT EXISTS "blog_posts_authorId_idx" ON public.blog_posts ("authorId");`,
        `CREATE INDEX IF NOT EXISTS "blog_posts_isPublished_createdAt_idx" ON public.blog_posts ("isPublished", "createdAt");`,

        // 4. Tutorials with categoryId FK
        `CREATE TABLE IF NOT EXISTS public.tutorials (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "title" TEXT NOT NULL,
          "description" TEXT NOT NULL DEFAULT '',
          "categoryId" TEXT NOT NULL DEFAULT 'primeros-pasos',
          "videoUrl" TEXT NOT NULL,
          "isPublished" BOOLEAN NOT NULL DEFAULT true,
          "authorId" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "tutorials_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "tutorials_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES public.tutorial_categories("id") ON DELETE RESTRICT ON UPDATE CASCADE,
          CONSTRAINT "tutorials_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES public.users("id") ON DELETE SET NULL ON UPDATE CASCADE
        );`,
        `ALTER TABLE public.tutorials ADD COLUMN IF NOT EXISTS "categoryId" TEXT;`,
        `DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'tutorials' AND column_name = 'category'
          ) THEN
            INSERT INTO public.tutorial_categories ("id", "slug", "name")
            SELECT DISTINCT
              COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(t."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(t."category")))),
              COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(t."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(t."category")))),
              trim(t."category")
            FROM public.tutorials t
            WHERE t."category" IS NOT NULL AND trim(t."category") <> ''
              AND NOT EXISTS (
                SELECT 1 FROM public.tutorial_categories tc
                WHERE lower(tc."name") = lower(trim(t."category"))
                   OR tc."slug" = COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(trim(t."category")), '[^a-z0-9]+', '-', 'g')), ''), md5(lower(trim(t."category"))))
              )
            ON CONFLICT DO NOTHING;

            UPDATE public.tutorials t
            SET "categoryId" = COALESCE(
              (SELECT tc."id" FROM public.tutorial_categories tc WHERE lower(tc."name") = lower(trim(t."category")) LIMIT 1),
              (SELECT tc."id" FROM public.tutorial_categories tc WHERE tc."slug" = trim(both '-' from regexp_replace(lower(trim(t."category")), '[^a-z0-9]+', '-', 'g')) LIMIT 1),
              'primeros-pasos'
            )
            WHERE t."categoryId" IS NULL;
          END IF;

          UPDATE public.tutorials
          SET "categoryId" = COALESCE((SELECT "id" FROM public.tutorial_categories WHERE "slug" = 'primeros-pasos' LIMIT 1), 'primeros-pasos')
          WHERE "categoryId" IS NULL;

          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'tutorials_categoryId_fkey'
          ) THEN
            ALTER TABLE public.tutorials
              ADD CONSTRAINT "tutorials_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES public.tutorial_categories("id") ON DELETE RESTRICT ON UPDATE CASCADE;
          END IF;
        END $$;`,
        `ALTER TABLE public.tutorials ALTER COLUMN "categoryId" SET DEFAULT 'primeros-pasos';`,
        `ALTER TABLE public.tutorials ALTER COLUMN "categoryId" SET NOT NULL;`,
        `DROP INDEX IF EXISTS "tutorials_isPublished_sortOrder_createdAt_idx";`,
        `DROP INDEX IF EXISTS "tutorials_category_idx";`,
        `ALTER TABLE public.tutorials DROP COLUMN IF EXISTS "category", DROP COLUMN IF EXISTS "thumbnailUrl", DROP COLUMN IF EXISTS "durationLabel", DROP COLUMN IF EXISTS "level", DROP COLUMN IF EXISTS "sortOrder";`,
        `CREATE INDEX IF NOT EXISTS "tutorials_categoryId_idx" ON public.tutorials ("categoryId");`,
        `CREATE INDEX IF NOT EXISTS "tutorials_authorId_idx" ON public.tutorials ("authorId");`,
        `CREATE INDEX IF NOT EXISTS "tutorials_isPublished_createdAt_idx" ON public.tutorials ("isPublished", "createdAt");`,
      ];
      for (const stmt of statements) {
        await tx.$executeRawUnsafe(stmt);
      }

      console.log('[DB] Esquema normalizado de novedades, anuncios, blog y tutoriales verificado/creado.');
    });
  } catch (err: any) {
    console.warn('[DB] No se pudo verificar/aplicar esquema de contenido admin en arranque:', err?.message || err);
  }
}

async function ensurePlatformSubscriptionsSchema(client: PrismaClient): Promise<void> {
  if (!normalizedDatabaseUrl) return;
  try {
    await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(78349203);`);

      const statements = [
        `CREATE TABLE IF NOT EXISTS public.platform_mercadopago_config (
          "id" TEXT NOT NULL DEFAULT 'default',
          "enabled" BOOLEAN NOT NULL DEFAULT false,
          "environment" TEXT NOT NULL DEFAULT 'production',
          "publicKey" TEXT NOT NULL DEFAULT '',
          "accessTokenEnc" TEXT,
          "webhookSecretEnc" TEXT,
          "keyVersion" INTEGER NOT NULL DEFAULT 1,
          "collectorId" TEXT,
          "accountLabel" TEXT NOT NULL DEFAULT '',
          "lastVerifiedAt" TIMESTAMPTZ(6),
          "lastError" TEXT,
          "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "platform_mercadopago_config_pkey" PRIMARY KEY ("id")
        );`,

        `ALTER TABLE public.subscriptions
          ADD COLUMN IF NOT EXISTS "paymentProvider" TEXT NOT NULL DEFAULT 'free',
          ADD COLUMN IF NOT EXISTS "mpPreapprovalId" TEXT,
          ADD COLUMN IF NOT EXISTS "mpStatus" TEXT,
          ADD COLUMN IF NOT EXISTS "mpPayerEmail" TEXT,
          ADD COLUMN IF NOT EXISTS "mpNextPaymentDate" TIMESTAMPTZ(6),
          ADD COLUMN IF NOT EXISTS "autoRenew" BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS "lastPaymentAt" TIMESTAMPTZ(6),
          ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMPTZ(6);`,

        `UPDATE public.subscriptions s
         SET "paymentProvider" = CASE
           WHEN p."planKey" = 'gratuito' OR s."isCancelled" = true OR s."planIsActive" = false THEN 'free'
           ELSE 'balance'
         END
         FROM public.plans p
         WHERE s."planConfigId" = p.id AND s."paymentProvider" = 'free' AND p."planKey" <> 'gratuito' AND s."isCancelled" = false;`,

        `DROP INDEX IF EXISTS "subscriptions_mpPreapprovalId_key";`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_mpPreapprovalId_key" ON public.subscriptions ("mpPreapprovalId");`,
        `CREATE INDEX IF NOT EXISTS "subscriptions_paymentProvider_idx" ON public.subscriptions ("paymentProvider");`,

        `CREATE TABLE IF NOT EXISTS public.subscription_payments (
          "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
          "storeId" TEXT NOT NULL,
          "subscriptionId" TEXT NOT NULL,
          "planConfigId" TEXT NOT NULL,
          "billingCycle" "BillingCycle" NOT NULL DEFAULT 'mensual',
          "provider" TEXT NOT NULL DEFAULT 'mercadopago',
          "externalReference" TEXT NOT NULL,
          "mpPreapprovalId" TEXT,
          "mpAuthorizedPaymentId" TEXT,
          "checkoutUrl" TEXT,
          "amount" DECIMAL(10, 2) NOT NULL,
          "currency" TEXT NOT NULL DEFAULT 'PEN',
          "status" TEXT NOT NULL DEFAULT 'pending',
          "statusDetail" TEXT,
          "paidAt" TIMESTAMPTZ(6),
          "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "subscription_payments_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "subscription_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES public.subscriptions("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "subscription_payments_planConfigId_fkey" FOREIGN KEY ("planConfigId") REFERENCES public.plans("id") ON DELETE RESTRICT ON UPDATE CASCADE
        );`,

        `CREATE UNIQUE INDEX IF NOT EXISTS "subscription_payments_externalReference_key" ON public.subscription_payments ("externalReference");`,
        `DROP INDEX IF EXISTS "subscription_payments_mpAuthorizedPaymentId_key";`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "subscription_payments_mpAuthorizedPaymentId_key" ON public.subscription_payments ("mpAuthorizedPaymentId");`,
        `CREATE INDEX IF NOT EXISTS "subscription_payments_storeId_createdAt_idx" ON public.subscription_payments ("storeId", "createdAt");`,
        `CREATE INDEX IF NOT EXISTS "subscription_payments_subscriptionId_createdAt_idx" ON public.subscription_payments ("subscriptionId", "createdAt");`,
        `CREATE INDEX IF NOT EXISTS "subscription_payments_mpPreapprovalId_idx" ON public.subscription_payments ("mpPreapprovalId");`,
        `CREATE INDEX IF NOT EXISTS "subscription_payments_status_idx" ON public.subscription_payments ("status");`,
      ];

      for (const stmt of statements) {
        await tx.$executeRawUnsafe(stmt);
      }

      console.log('[DB] Esquema de suscripciones y Mercado Pago plataforma verificado/creado.');
    });
  } catch (err: any) {
    console.warn('[DB] No se pudo verificar/aplicar esquema de suscripciones en arranque:', err?.message || err);
  }
}

// Vite Middleware & SPA serving
async function startServer() {
  if (isProductionEnv) {
    await prisma.$connect();
  }
  await ensureWholesaleSchema(prisma);
  await ensureStoreVisitsSchema(prisma);
  await ensureAdminContentSchema(prisma);
  await ensurePlatformSubscriptionsSchema(prisma);
  registerAllPlatformModules();
  registerOrderPushEventListener(prisma);
  void getOrInitVapidKeys(prisma).catch(() => {});
  if (normalizedDatabaseUrl || !isProductionEnv) {
    validatePrivateMediaSecretConfig();
    validateMpEncryptionConfig();
  }
  void getCachedJwks().catch(() => {});
  void withDistributedLock('boot:migrate_legacy_private_media', 300_000, async () => {
    const r = await migrateLegacyPublicPrivateAssets(prisma);
    if (r.migratedDbRecords > 0 || r.deletedLegacyObjects > 0) {
      console.log(
        `[PrivateMedia Migration] Migrados ${r.migratedDbRecords} registros privados y eliminados ${r.deletedLegacyObjects} objetos legados públicos.`
      );
    }
  }).catch(() => {});
  const stopChatbotMonitor = chatbotModule.startChatbotHealthMonitor();
  const stopMpMonitor = startMercadoPagoTokenRefreshMonitor(prisma, invalidateStoreLookupCache);
  const stopDomainMonitor = startCustomDomainVerificationMonitor(prisma);
  const hotFastify = await createHotPublicFastifyRouter({
    prisma,
    getAppVersionInfo,
    publicOrderTrackRateLimiter,
    maskPersonName,
    maskPhoneNumber,
    maskShippingAddress,
  });
  const httpServer = http.createServer((req, res) => {
    if (hotFastify.shouldHandle(req)) {
      hotFastify.handle(req, res);
      return;
    }
    app(req, res);
  });
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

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
      'sw-push.js',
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
    app.get('/{*splat}', (req, res) => {
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/uploads/')
      ) {
        return res.status(404).end();
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Lidini app and R2 storage API running on http://0.0.0.0:${port}`);
  });

  const gracefulShutdown = async () => {
    stopChatbotMonitor();
    stopMpMonitor();
    stopDomainMonitor();
    httpServer.close();
    await Promise.allSettled([hotFastify.close(), shutdownDistributedStore(), prisma.$disconnect()]);
    process.exit(0);
  };
  process.once('SIGINT', () => void gracefulShutdown());
  process.once('SIGTERM', () => void gracefulShutdown());
}

startServer().catch((err) => {
  console.error('Error iniciando el servidor:', err);
  process.exit(1);
});
