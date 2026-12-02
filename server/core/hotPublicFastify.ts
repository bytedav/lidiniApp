import type http from 'node:http';
import zlib from 'node:zlib';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyCompress from '@fastify/compress';
import type { PrismaClient } from '@prisma/client';
import type { SlidingWindowRateLimiter } from '../privateMediaCrypto';
import {
  DEFAULT_SAAS_CONFIG,
  getPublicNews,
  getPublicSaasConfig,
} from '../modules/admin_saas/adminSaasService';
import { getCachedPublicOrderTrack } from '../modules/orders';
import { listActivePlans } from '../modules/plans_billing/plansBillingService';
import {
  fetchPublicStorefrontBySlug,
  getActiveRubros,
  getCachedStoreSummary,
} from '../modules/store_settings';
import { buildWeakPayloadEtag } from './httpCache';
import { SLOW_TIMING_THRESHOLD_MS } from './timing';
import { parseHostHeader } from '../../lib/hostConfig';

export interface HotPublicFastifyDeps {
  prisma: PrismaClient;
  getAppVersionInfo: () => {
    buildId: string;
    builtAt: string;
    startedAt: string;
    env: string;
  };
  publicOrderTrackRateLimiter: SlidingWindowRateLimiter;
  maskPersonName: (name: string | null | undefined) => string | null;
  maskPhoneNumber: (phone: string | null | undefined) => string | null;
  maskShippingAddress: (address: string | null | undefined) => string | null;
}

export interface HotPublicFastifyRouter {
  shouldHandle: (req: http.IncomingMessage) => boolean;
  handle: (req: http.IncomingMessage, res: http.ServerResponse) => void;
  close: () => Promise<void>;
}

const RESERVED_STORE_SLUGS = new Set(['settings', 'team-modules', 'news-seen', 'sync-limits']);
const AUTH_COOKIE_PATTERN = /(?:^|;\s*)(?:sb-[^=]+|[^=]*(?:auth-token|supabase)[^=]*)=(?!\s*;|\s*$)/i;

function extractPathname(rawUrl: string | undefined): string {
  if (!rawUrl) return '/';
  const qIdx = rawUrl.indexOf('?');
  const rawPath = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    return rawPath.slice(0, -1);
  }
  return rawPath;
}

function hasIncomingAuthHints(req: http.IncomingMessage): boolean {
  if (req.headers.authorization) return true;
  const cookieHeader = String(req.headers.cookie || '');
  if (!cookieHeader) return false;
  return AUTH_COOKIE_PATTERN.test(cookieHeader);
}

function normalizeEtagValue(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2).trim() : trimmed;
}

function matchesRequestIfNoneMatch(req: FastifyRequest, etag: string): boolean {
  const rawHeader = req.headers['if-none-match'];
  if (!rawHeader) return false;
  const headerVal = Array.isArray(rawHeader) ? rawHeader.join(',') : String(rawHeader);
  if (headerVal.trim() === '*') return true;
  const target = normalizeEtagValue(etag);
  return headerVal.split(',').some((candidate) => normalizeEtagValue(candidate) === target);
}

function sendConditionalFastifyJson(
  req: FastifyRequest,
  reply: FastifyReply,
  payload: unknown,
  options?: { cacheControl?: string; vary?: string }
) {
  const etag = buildWeakPayloadEtag(payload);
  reply.header('Cache-Control', options?.cacheControl || 'public, max-age=15, stale-while-revalidate=30');
  reply.header('Vary', options?.vary || 'Accept-Encoding');
  reply.header('ETag', etag);
  if (matchesRequestIfNoneMatch(req, etag)) {
    return reply.code(304).send();
  }
  return reply.send(payload);
}

function getRequestClientIp(req: FastifyRequest): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || req.socket?.remoteAddress || 'unknown';
}

export async function createHotPublicFastifyRouter(
  deps: HotPublicFastifyDeps
): Promise<HotPublicFastifyRouter> {
  const {
    prisma,
    getAppVersionInfo,
    publicOrderTrackRateLimiter,
    maskPersonName,
    maskPhoneNumber,
    maskShippingAddress,
  } = deps;

  const fastify = Fastify({
    logger: false,
    disableRequestLogging: true,
    ignoreTrailingSlash: true,
    trustProxy: true,
  });

  await fastify.register(fastifyCompress, {
    global: true,
    threshold: 1024,
    encodings: ['br', 'gzip', 'deflate'],
    brotliOptions: {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
        [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
      },
    },
    zlibOptions: { level: 1 },
  });

  const startTimeMap = new WeakMap<FastifyRequest, bigint>();

  fastify.addHook('onRequest', async (req, reply) => {
    startTimeMap.set(req, process.hrtime.bigint());
    const origin = req.headers.origin;
    reply.header('Access-Control-Allow-Origin', origin ? String(origin) : '*');
    reply.header('Access-Control-Allow-Credentials', 'true');
    reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    reply.header(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Accept, X-Requested-With, X-Lidini-Client-Id'
    );
  });

  fastify.addHook('onSend', async (req, reply, payload) => {
    const startNs = startTimeMap.get(req);
    if (startNs !== undefined) {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      if (!reply.hasHeader('Server-Timing')) {
        reply.header('Server-Timing', `app;dur=${elapsedMs.toFixed(1)}`);
      }
      if (elapsedMs >= SLOW_TIMING_THRESHOLD_MS) {
        console.warn(
          `[SlowFastify] ${req.method} ${req.url} -> ${reply.statusCode} in ${elapsedMs.toFixed(1)}ms`
        );
      }
    }
    return payload;
  });

  // 1. Versión de despliegue (esquema compilado con fast-json-stringify)
  fastify.get(
    '/api/app-version',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              buildId: { type: 'string' },
              builtAt: { type: 'string' },
              startedAt: { type: 'string' },
              env: { type: 'string' },
            },
          },
        },
      },
    },
    async (_req, reply) => {
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
      return reply.send(getAppVersionInfo());
    }
  );

  // 2. Rubros comerciales públicos
  fastify.get('/api/rubros', async (req, reply) => {
    try {
      const query = (req.query || {}) as { fresh?: string };
      const forceFresh = query.fresh === '1';
      const rubros = await getActiveRubros(prisma, forceFresh);
      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, rubros },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=30',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in Fastify GET /api/rubros:', err);
      return reply.code(500).send({
        success: false,
        rubros: [],
        error: err?.message || 'Error al obtener rubros',
      });
    }
  });

  // 3. Planes públicos
  fastify.get('/api/plans', async (req, reply) => {
    try {
      const query = (req.query || {}) as { fresh?: string };
      const forceFresh = query.fresh === '1';
      const plans = await listActivePlans(prisma, forceFresh);
      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, plans },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=30',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in Fastify GET /api/plans:', err);
      return reply.code(500).send({
        success: false,
        plans: [],
        error: err?.message || 'Error al obtener planes',
      });
    }
  });

  // 4. Configuración pública SaaS
  fastify.get('/api/saas/config', async (req, reply) => {
    try {
      const query = (req.query || {}) as { fresh?: string };
      const forceFresh = query.fresh === '1';
      const config = await getPublicSaasConfig(prisma, forceFresh);
      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, config },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=45',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.warn('Error in Fastify GET /api/saas/config:', err?.message);
      return reply.send({ success: true, config: DEFAULT_SAAS_CONFIG });
    }
  });

  // 5. Novedades públicas
  fastify.get('/api/news', async (req, reply) => {
    try {
      const query = (req.query || {}) as { storeId?: string; username?: string; fresh?: string };
      let targetStoreId: string | null = null;
      if (typeof query.storeId === 'string' && query.storeId.trim()) {
        targetStoreId = query.storeId.trim();
      } else if (typeof query.username === 'string' && query.username.trim()) {
        const store = await getCachedStoreSummary(prisma, query.username.trim().toLowerCase());
        if (store) targetStoreId = store.id;
      }

      const forceFresh = query.fresh === '1';
      const news = await getPublicNews(prisma, { targetStoreId, forceFresh });
      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, news },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=45',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in Fastify GET /api/news:', err);
      return reply.code(500).send({
        success: false,
        error: err?.message || 'Error al obtener novedades',
      });
    }
  });

  // 6. Seguimiento público de pedidos (polling frecuente)
  fastify.get('/api/orders/track/:orderId', async (req, reply) => {
    const clientIp = getRequestClientIp(req);
    const rate = publicOrderTrackRateLimiter.check(`track:${clientIp}`);
    if (!rate.allowed) {
      reply.header('Retry-After', String(rate.retryAfterSeconds));
      return reply.code(429).send({
        success: false,
        error: 'Demasiadas consultas de seguimiento. Intenta nuevamente en unos segundos.',
      });
    }

    try {
      const params = (req.params || {}) as { orderId?: string };
      const rawOrderId = params.orderId;
      if (!rawOrderId) {
        return reply.code(400).send({ success: false, error: 'Falta orderId' });
      }

      const trackedOrder = await getCachedPublicOrderTrack(prisma, rawOrderId, {
        maskPersonName,
        maskPhoneNumber,
        maskShippingAddress,
        req: req.raw,
      });

      if (!trackedOrder) {
        return reply.code(404).send({
          success: false,
          error: 'Pedido no encontrado. Verifique el código del pedido.',
        });
      }

      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, order: trackedOrder },
        {
          cacheControl: 'public, max-age=5, stale-while-revalidate=10',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in Fastify GET /api/orders/track/:orderId:', err);
      return reply.code(500).send({
        success: false,
        error: err?.message || 'Error al rastrear pedido',
      });
    }
  });

  // 7. Catálogo / Storefront público (visitantes sin credenciales de sesión)
  fastify.get('/api/store/:slug', async (req, reply) => {
    try {
      const params = (req.params || {}) as { slug?: string };
      const cleanSlug = String(params.slug || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) {
        return reply.code(400).send({ error: 'Falta slug' });
      }

      const publicStore = await fetchPublicStorefrontBySlug(prisma, cleanSlug);
      if (!publicStore) {
        return reply.code(404).send({ error: 'Tienda no encontrada' });
      }

      return sendConditionalFastifyJson(
        req,
        reply,
        { success: true, store: publicStore },
        {
          cacheControl: 'public, max-age=5, stale-while-revalidate=20',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in Fastify GET /api/store/:slug:', err);
      return reply.code(500).send({ error: err?.message || 'Error cargando tienda' });
    }
  });

  await fastify.ready();

  return {
    shouldHandle(req: http.IncomingMessage): boolean {
      const method = req.method;
      if (method !== 'GET' && method !== 'HEAD') return false;
      const pathname = extractPathname(req.url);
      if (!pathname.startsWith('/api/')) return false;

      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const hostCtx = parseHostHeader(rawHost);
      if (hostCtx.group === 'accounts' || hostCtx.group === 'admin') {
        return false;
      }
      if (hostCtx.group === 'app' && pathname !== '/api/app-version') {
        return false;
      }

      if (
        pathname === '/api/app-version' ||
        pathname === '/api/rubros' ||
        pathname === '/api/plans' ||
        pathname === '/api/saas/config' ||
        pathname === '/api/news'
      ) {
        return true;
      }

      if (pathname.startsWith('/api/orders/track/')) {
        const rest = pathname.slice('/api/orders/track/'.length);
        return rest.length > 0 && !rest.includes('/');
      }

      if (pathname.startsWith('/api/store/')) {
        const slug = pathname.slice('/api/store/'.length);
        if (!slug || slug.includes('/') || RESERVED_STORE_SLUGS.has(slug.toLowerCase())) {
          return false;
        }
        return !hasIncomingAuthHints(req);
      }

      return false;
    },
    handle(req: http.IncomingMessage, res: http.ServerResponse): void {
      fastify.routing(req, res);
    },
    async close(): Promise<void> {
      await fastify.close();
    },
  };
}
