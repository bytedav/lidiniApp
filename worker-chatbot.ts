import express from 'express';
import http from 'node:http';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import {
  acquireDistributedLock,
  dequeueDistributedJob,
  distributedPubSub,
  getDistributedStoreStatus,
  shutdownDistributedStore,
} from './server/core';
import { validateEnvOrThrow } from './server/config/env';
import { registerAllPlatformModules } from './server/modules';
import { createChatbotModule } from './server/modules/chatbot';
import {
  getVerifiedAdminUser as getVerifiedAdminUserFromModule,
  getVerifiedAuth as getVerifiedAuthFromModule,
  isStoreManagerOrAdmin,
  isStoreOwnerOrAdmin,
} from './server/modules/auth';
import {
  cleanupExpiredChatbotStorage,
  deleteFromStorage,
  promoteChatbotMediaToReceipt,
  uploadToStorage,
} from './server/modules/media_r2';
import {
  fetchFullStoreByOwner as fetchFullStoreByOwnerFromModule,
  fetchFullStoreBySlug as fetchFullStoreBySlugFromModule,
  registerStoreCacheInvalidator,
} from './server/modules/store_settings';

dotenv.config({ override: process.env.NODE_ENV !== 'production' });
const hasExternalDb = Boolean(String(process.env.DATABASE_URL || '').trim());
try {
  validateEnvOrThrow(process.env, {
    strict: process.env.NODE_ENV === 'production' && hasExternalDb,
  });
} catch (err: any) {
  console.error('[FATAL][worker-chatbot] Error en variables de entorno:', err?.message || err);
  process.exit(1);
}

function normalizeWorkerDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', process.env.DB_CONNECTION_LIMIT || '6');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', process.env.DB_POOL_TIMEOUT || '20');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const rawDatabaseUrl = String(process.env.DATABASE_URL || '').trim();
const normalizedDatabaseUrl = rawDatabaseUrl ? normalizeWorkerDatabaseUrl(rawDatabaseUrl) : '';
if (normalizedDatabaseUrl) {
  process.env.DATABASE_URL = normalizedDatabaseUrl;
}

const mockWorkerPrisma = new Proxy(
  {},
  {
    get: (_t, prop) => {
      if (prop === '$connect' || prop === '$disconnect') return async () => {};
      if (prop === '$queryRaw' || prop === '$queryRawUnsafe') return async () => [];
      return {
        findMany: async () => [],
        findFirst: async () => null,
        findUnique: async () => null,
      };
    },
  }
) as unknown as PrismaClient;

let activePrisma: PrismaClient = normalizedDatabaseUrl
  ? new PrismaClient({
      datasources: { db: { url: normalizedDatabaseUrl } },
      transactionOptions: { maxWait: 10_000, timeout: 25_000 },
    })
  : mockWorkerPrisma;
let usingMockPrisma = !normalizedDatabaseUrl;

const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const val = (activePrisma as any)[prop];
    return typeof val === 'function' ? val.bind(activePrisma) : val;
  },
});

const CHATBOT_OUTBOUND_ORDER_CHANNEL = 'lidini:chatbot:outbound-order-status';
const CHATBOT_OUTBOUND_ORDER_QUEUE = 'chatbot:outbound-order-status';

const chatbotModule = createChatbotModule({
  prisma,
  getVerifiedAuth: (req, res) => getVerifiedAuthFromModule(prisma, req, res),
  getVerifiedAdminUser: (req, res) => getVerifiedAdminUserFromModule(prisma, req, res),
  isStoreOwnerOrAdmin,
  isStoreManagerOrAdmin,
  fetchFullStoreBySlug: (slug) => fetchFullStoreBySlugFromModule(prisma, slug),
  fetchFullStoreByOwner: (userId, email, extraId) =>
    fetchFullStoreByOwnerFromModule(prisma, userId, email, extraId),
  uploadMediaBuffer: (buffer, originalName, mimeType) =>
    uploadToStorage(prisma, buffer, originalName, mimeType, 'chatbot-media'),
  deleteMediaUrl: (urlOrKey) => deleteFromStorage(urlOrKey),
  promoteMediaToReceipt: (urlOrKey, ownerUserId) =>
    promoteChatbotMediaToReceipt(prisma, urlOrKey, ownerUserId),
  cleanupExpiredMediaStorage: (cutoffDate) => cleanupExpiredChatbotStorage(prisma, cutoffDate),
});

registerStoreCacheInvalidator((keyOrId) => chatbotModule.invalidateStoreCache?.(keyOrId));

const app = express();
const workerPort = Number(process.env.CHATBOT_WORKER_PORT || process.env.PORT || 3001);

app.get('/healthz', (_req, res) => {
  return res.json({
    ok: true,
    service: 'chatbot-ai-worker',
    distributed: getDistributedStoreStatus(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/readyz', async (_req, res) => {
  let dbReady = !normalizedDatabaseUrl;
  if (normalizedDatabaseUrl) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReady = true;
    } catch {
      dbReady = false;
    }
  }
  const distributed = getDistributedStoreStatus();
  const statusCode = dbReady ? 200 : 503;
  return res.status(statusCode).json({
    ok: dbReady,
    service: 'chatbot-ai-worker',
    dbReady,
    distributed,
    timestamp: new Date().toISOString(),
  });
});

const webhookJsonParser = express.json({ limit: '30mb' });
app.post('/api/chatbot/webhook', webhookJsonParser, chatbotModule.handleWebhook);
app.post('/api/chatbot/webhook/:storeId', webhookJsonParser, chatbotModule.handleWebhook);

app.all('/{*splat}', (_req, res) => {
  res.status(404).json({ success: false, error: 'Chatbot worker route not found' });
});

async function startWorker() {
  if (normalizedDatabaseUrl && !usingMockPrisma) {
    if (process.env.NODE_ENV === 'production') {
      await prisma.$connect();
    } else {
      const probeOk = await Promise.race([
        activePrisma.$queryRawUnsafe('SELECT 1 FROM "public"."stores" LIMIT 1').then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
      ]).catch(() => false);
      if (!probeOk) {
        const oldClient = activePrisma;
        activePrisma = mockWorkerPrisma;
        usingMockPrisma = true;
        void oldClient.$disconnect().catch(() => {});
      }
    }
  }
  registerAllPlatformModules();

  // Suscripción PubSub para notificaciones de estado de pedido emitidas por el API principal
  distributedPubSub.subscribe(
    CHATBOT_OUTBOUND_ORDER_CHANNEL,
    (msg: { orderId?: string; newStatus?: string }) => {
      if (!msg?.orderId || !msg?.newStatus) return;
      void chatbotModule.notifyOrderStatusChangeToWhatsapp(msg.orderId, msg.newStatus);
    }
  );

  // Drenado periódico de jobs en cola Redis como respaldo durable ante desconexiones PubSub
  const queueDrainTimer = setInterval(async () => {
    const lock = await acquireDistributedLock('chatbot:outbound-queue-drain', 4_500);
    if (!lock.acquired) return;
    try {
      for (let i = 0; i < 10; i++) {
        const job = await dequeueDistributedJob<{ orderId?: string; newStatus?: string }>(
          CHATBOT_OUTBOUND_ORDER_QUEUE
        );
        if (!job) break;
        if (job.orderId && job.newStatus) {
          await chatbotModule.notifyOrderStatusChangeToWhatsapp(job.orderId, job.newStatus);
        }
      }
    } finally {
      await lock.release();
    }
  }, 3_000);
  queueDrainTimer.unref?.();

  chatbotModule.startChatbotHealthMonitor();

  const server = http.createServer(app);
  server.listen(workerPort, '0.0.0.0', () => {
    console.log(`[chatbot-ai-worker] Listening on http://0.0.0.0:${workerPort}`);
  });

  const gracefulShutdown = async () => {
    clearInterval(queueDrainTimer);
    server.close();
    await Promise.allSettled([shutdownDistributedStore(), prisma.$disconnect()]);
    process.exit(0);
  };
  process.once('SIGINT', () => void gracefulShutdown());
  process.once('SIGTERM', () => void gracefulShutdown());
}

startWorker().catch((err) => {
  console.error('[FATAL][worker-chatbot] Error iniciando worker:', err);
  process.exit(1);
});
