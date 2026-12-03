import express from 'express';
import http from 'http';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import {
  createHotPublicFastifyRouter,
  createRouteTimingMiddleware,
  distributedPubSub,
  domainEventBus,
  enqueueDistributedJob,
  getDistributedStoreStatus,
  shutdownDistributedStore,
  startOutboxRelay,
} from './server/core';
import { createInternalRouter } from './server/modules/internal/internalRouter';
import { createChatbotModule } from './server/modules/chatbot';
import { createCrmRouter } from './server/modules/crm';
import { createCatalogRouter } from './server/modules/catalog';
import { createPromotionsRouter } from './server/modules/promotions';
import { createOrdersRouter } from './server/modules/orders';
import { createCajaRouter } from './server/modules/caja';
import { createMiWebRouter } from './server/modules/mi_web';
import { createReportsRouter } from './server/modules/reports';
import { createPlansBillingRouter } from './server/modules/plans_billing';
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
import { createPublicStorefrontRouter } from './server/modules/public_storefront';
import { createMcpRouter } from './server/modules/mcp';
import { createHostRouterMiddleware } from './server/middleware/hostRouter';
import {
  createAccountsIdpRouter,
  createAdminOidcClientRouter,
  createApiOAuthRouter,
  createAppOidcClientRouter,
} from './server/modules/oidc';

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
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', process.env.DB_CONNECTION_LIMIT || '10');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', process.env.DB_POOL_TIMEOUT || '20');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const isProductionEnv = process.env.NODE_ENV === 'production';
const rawDatabaseUrl = String(process.env.DATABASE_URL || '').trim();
const normalizedDatabaseUrl = rawDatabaseUrl ? normalizeDatabaseUrlForPool(rawDatabaseUrl) : '';
if (normalizedDatabaseUrl) {
  process.env.DATABASE_URL = normalizedDatabaseUrl;
}

let activePrisma: PrismaClient;
let usingMockPrisma = false;
if (!normalizedDatabaseUrl) {
  console.warn('[AI Studio] DATABASE_URL not set — using mock Prisma client');
  activePrisma = createMockPrisma();
  usingMockPrisma = true;
} else {
  try {
    activePrisma = new PrismaClient({
      datasources: { db: { url: normalizedDatabaseUrl } },
      transactionOptions: {
        maxWait: 10_000,
        timeout: 25_000,
      },
    });
  } catch (err) {
    if (isProductionEnv) {
      console.error('[FATAL] No se pudo inicializar PrismaClient en producción:', err);
      process.exit(1);
    }
    console.warn('[AI Studio] Database not connected — using mock (development only)', err);
    activePrisma = createMockPrisma();
    usingMockPrisma = true;
  }
}

const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const val = (activePrisma as any)[prop];
    return typeof val === 'function' ? val.bind(activePrisma) : val;
  },
});

const app = express();
app.set('etag', 'weak');
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const isNginxSharedPort =
  Boolean(process.env.NGINX_PORT) && process.env.PORT === process.env.NGINX_PORT;
const envPort =
  !isProductionEnv || isNginxSharedPort
    ? Number(process.env.DEFAULT_APP_PORT || 3000)
    : Number(process.env.PORT);
const port = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : envPort) || 3000;

// CORS middleware para soporte completo en iframe y orígenes externos
app.use((req, res, next) => {
  // Storefront API v1 maneja su propia política CORS dinámica estricta por llave pública pk_live_
  if (
    req.path.startsWith('/api/storefront/v1') ||
    req.path === '/api/mcp' ||
    req.path.startsWith('/api/mcp/') ||
    req.path === '/mcp' ||
    req.path.startsWith('/mcp/') ||
    req.path.startsWith('/api/oauth/') ||
    req.path.startsWith('/oauth/') ||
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

const enableChatbotWorker = process.env.ENABLE_CHATBOT_WORKER !== 'false';
const notifyOrderStatusChangeToWhatsapp = async (orderId: string, newStatus: string) => {
  if (enableChatbotWorker) {
    await chatbotModule.notifyOrderStatusChangeToWhatsapp(orderId, newStatus);
    return;
  }
  await Promise.allSettled([
    distributedPubSub.publish('lidini:chatbot:outbound-order-status', { orderId, newStatus }),
    enqueueDistributedJob('chatbot:outbound-order-status', { orderId, newStatus }),
  ]);
};

// Middleware de separación y reescritura por subdominio (accounts / app / admin / api / storefronts)
app.use(createHostRouterMiddleware());

// Probes de observabilidad y orquestación (K8s / Cloud Run / Docker)
app.get('/healthz', (_req, res) => {
  return res.json({
    ok: true,
    service: process.env.SERVICE_NAME || 'lidini-api',
    enableChatbotWorker,
    distributed: getDistributedStoreStatus(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/readyz', async (_req, res) => {
  let dbReady = !normalizedDatabaseUrl || usingMockPrisma;
  if (normalizedDatabaseUrl && !usingMockPrisma) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReady = true;
    } catch {
      dbReady = false;
    }
  }
  const statusCode = dbReady ? 200 : 503;
  return res.status(statusCode).json({
    ok: dbReady,
    service: process.env.SERVICE_NAME || 'lidini-api',
    dbReady,
    enableChatbotWorker,
    distributed: getDistributedStoreStatus(),
    eventBus: domainEventBus.getMetrics(),
    timestamp: new Date().toISOString(),
  });
});

// Rutas de webhook y upload de archivos con límite específico ANTES del parser global de 1mb
if (enableChatbotWorker) {
  const webhookJsonParser = express.json({ limit: '30mb' });
  app.post('/api/chatbot/webhook', webhookJsonParser, chatbotModule.handleWebhook);
  app.post('/api/chatbot/webhook/:storeId', webhookJsonParser, chatbotModule.handleWebhook);
} else {
  console.log('[server.ts] ENABLE_CHATBOT_WORKER=false: webhooks y monitor delegados a worker-chatbot.');
}
app.use('/api/r2/upload', express.json({ limit: '25mb' }));

const mpWebhookJsonParser = express.json({ limit: '1mb' });
app.post(
  '/api/webhooks/mercadopago',
  mpWebhookJsonParser,
  createMercadoPagoWebhookHandler({
    prisma,
    invalidateStoreLookupCache,
    notifyOrderStatusChangeToWhatsapp,
  })
);

// Body & Cookie parsers (1mb por defecto para prevenir payloads excesivos)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(createHostResolutionMiddleware({ prisma }));
app.use('/api', createRouteTimingMiddleware(200));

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
      const compressed = zlib.brotliCompressSync(buf, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
          [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
        },
      });
      if (compressed.byteLength < buf.byteLength) {
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.vary('Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.byteLength));
        return res.end(compressed);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', String(buf.byteLength));
      return res.end(buf);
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
    notifyOrderStatusChangeToWhatsapp,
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


// Módulos OIDC / OAuth 2.1 estrictamente separados por subdominio (accounts.* IdP, api.* OAuth, app.* RP, admin.* RP)
app.use(createAccountsIdpRouter({ prisma }));
app.use(createApiOAuthRouter({ prisma }));
app.use(createAppOidcClientRouter({ prisma }));
app.use(createAdminOidcClientRouter({ prisma }));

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
app.use(createStorefrontApiRouter({ prisma }));
app.use(createPublicStorefrontRouter({ prisma, publicOrderCreateRateLimiter }));
app.use(
  createMcpRouter({
    prisma,
    getVerifiedAuth,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  })
);

app.use(createInternalRouter({ prisma }));

app.all('/api/{*splat}', (_req, res) => {
  res.status(404).json({ success: false, error: 'Ruta API no encontrada' });
});

// Vite Middleware & SPA serving
async function startServer() {
  if (isProductionEnv) {
    await prisma.$connect();
  } else if (normalizedDatabaseUrl && !usingMockPrisma) {
    const probeOk = await Promise.race([
      activePrisma.$queryRawUnsafe('SELECT 1 FROM "public"."stores" LIMIT 1').then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
    ]).catch((err: any) => {
      console.warn(
        '[AI Studio] Database unreachable or schema not initialized — using mock Prisma client:',
        err?.message || err
      );
      return false;
    });
    if (!probeOk) {
      const oldClient = activePrisma;
      activePrisma = createMockPrisma();
      usingMockPrisma = true;
      void oldClient.$disconnect().catch(() => {});
    }
  }
  registerAllPlatformModules();
  registerOrderPushEventListener(prisma);
  void getOrInitVapidKeys(prisma).catch(() => {});
  if (normalizedDatabaseUrl || !isProductionEnv) {
    validatePrivateMediaSecretConfig();
    validateMpEncryptionConfig();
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
  if (enableChatbotWorker) {
    chatbotModule.startChatbotHealthMonitor();
  }
  const stopOutboxRelay = startOutboxRelay(prisma);
  startMercadoPagoTokenRefreshMonitor(prisma, invalidateStoreLookupCache);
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
    stopOutboxRelay();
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
