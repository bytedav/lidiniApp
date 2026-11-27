import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import {
  getOrInitVapidKeys,
  removePushSubscription,
  sendPushNotificationToStore,
  upsertPushSubscription,
} from './pushService';

export interface PushRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getCachedStoreSummary?: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, ownerUserId?: string | null, storeId?: string) => boolean;
}

const subscribeBodySchema = z.object({
  storeId: z.string().trim().min(1).optional(),
  storeSlug: z.string().trim().min(1).optional(),
  deviceLabel: z.string().trim().max(120).optional(),
  subscription: z.object({
    endpoint: z.string().trim().url().max(2000),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().trim().min(8).max(512),
      auth: z.string().trim().min(4).max(256),
    }),
  }),
});

const unsubscribeBodySchema = z.object({
  storeId: z.string().trim().min(1).optional(),
  storeSlug: z.string().trim().min(1).optional(),
  endpoint: z.string().trim().url().max(2000).optional(),
});

const testPushBodySchema = z.object({
  storeId: z.string().trim().min(1).optional(),
  storeSlug: z.string().trim().min(1).optional(),
  endpoint: z.string().trim().url().max(2000).optional(),
});

async function resolveTargetStore(
  prisma: PrismaClient,
  auth: any,
  storeIdOrSlug?: string
) {
  const cleanTarget = String(storeIdOrSlug || '').trim();
  if (cleanTarget) {
    return prisma.store.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: cleanTarget }, { username: cleanTarget }],
      },
      select: {
        id: true,
        userId: true,
        username: true,
        businessName: true,
      },
    });
  }

  const authUserId = auth?.dbUser?.id || auth?.user?.id;
  if (!authUserId) return null;

  const ownedStore = await prisma.store.findFirst({
    where: {
      deletedAt: null,
      userId: authUserId,
    },
    select: {
      id: true,
      userId: true,
      username: true,
      businessName: true,
    },
  });
  if (ownedStore) return ownedStore;

  const memberStoreIds = Object.keys(auth?.memberStoreRoles || {}).filter(Boolean);
  if (memberStoreIds.length === 0) return null;

  return prisma.store.findFirst({
    where: {
      deletedAt: null,
      id: { in: memberStoreIds },
    },
    select: {
      id: true,
      userId: true,
      username: true,
      businessName: true,
    },
  });
}

export function createPushRouter(deps: PushRouterDeps): express.Router {
  const router = express.Router();
  const { prisma, getVerifiedAuth, getCachedStoreSummary, isStoreOwnerOrAdmin } = deps;

  router.get('/api/push/vapid-public-key', async (req, res) => {
    try {
      const [auth, vapid] = await Promise.all([
        getVerifiedAuth(req, res),
        getOrInitVapidKeys(prisma),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      return res.json({
        success: true,
        publicKey: vapid.publicKey,
      });
    } catch (err: any) {
      console.error('[PushRouter] Error obteniendo VAPID public key:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error obteniendo clave pública VAPID',
      });
    }
  });

  router.get('/api/push/status', async (req, res) => {
    try {
      const targetKey = String(req.query.storeId || req.query.storeSlug || '').trim();
      const [auth, prefetchedStore, vapid] = await Promise.all([
        getVerifiedAuth(req, res),
        targetKey
          ? getCachedStoreSummary
            ? getCachedStoreSummary(targetKey)
            : resolveTargetStore(prisma, null, targetKey)
          : Promise.resolve(null),
        getOrInitVapidKeys(prisma),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const store = targetKey
        ? prefetchedStore
        : await resolveTargetStore(prisma, auth, undefined);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const endpointQuery = String(req.query.endpoint || '').trim();

      const [activeSubscriptionsCount, matchingEndpoint] = await Promise.all([
        prisma.pushSubscription.count({
          where: { storeId: store.id, isActive: true },
        }),
        endpointQuery
          ? prisma.pushSubscription.findFirst({
              where: { storeId: store.id, endpoint: endpointQuery, isActive: true },
              select: { id: true, lastSuccessAt: true },
            })
          : Promise.resolve(null),
      ]);

      return res.json({
        success: true,
        publicKey: vapid.publicKey,
        storeId: store.id,
        activeSubscriptionsCount,
        endpointSubscribed: Boolean(matchingEndpoint),
      });
    } catch (err: any) {
      console.error('[PushRouter] Error en GET /api/push/status:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error consultando estado de notificaciones push',
      });
    }
  });

  router.post('/api/push/subscribe', async (req, res) => {
    try {
      const parsed = subscribeBodySchema.safeParse(req.body || {});
      const targetKey = parsed.success
        ? String(parsed.data.storeId || parsed.data.storeSlug || '').trim()
        : '';

      const [auth, prefetchedStore] = await Promise.all([
        getVerifiedAuth(req, res),
        targetKey
          ? getCachedStoreSummary
            ? getCachedStoreSummary(targetKey)
            : resolveTargetStore(prisma, null, targetKey)
          : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'Suscripción Web Push inválida',
        });
      }

      const { deviceLabel, subscription } = parsed.data;
      const store = targetKey
        ? prefetchedStore
        : await resolveTargetStore(prisma, auth, undefined);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const saved = await upsertPushSubscription(prisma, {
        storeId: store.id,
        userId: auth.dbUser?.id || auth.user?.id || null,
        subscription,
        userAgent: String(req.headers['user-agent'] || ''),
        deviceLabel: deviceLabel || null,
      });

      const activeSubscriptionsCount = await prisma.pushSubscription.count({
        where: { storeId: store.id, isActive: true },
      });

      return res.json({
        success: true,
        subscriptionId: saved.id,
        storeId: store.id,
        activeSubscriptionsCount,
      });
    } catch (err: any) {
      console.error('[PushRouter] Error en POST /api/push/subscribe:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'No se pudo guardar la suscripción push',
      });
    }
  });

  const handleUnsubscribe: express.RequestHandler = async (req, res) => {
    try {
      const parsed = unsubscribeBodySchema.safeParse(req.body || {});
      const targetKey = parsed.success
        ? String(parsed.data.storeId || parsed.data.storeSlug || '').trim()
        : '';

      const [auth, prefetchedStore] = await Promise.all([
        getVerifiedAuth(req, res),
        targetKey
          ? getCachedStoreSummary
            ? getCachedStoreSummary(targetKey)
            : resolveTargetStore(prisma, null, targetKey)
          : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Solicitud inválida' });
      }

      const { endpoint } = parsed.data;
      const store = targetKey
        ? prefetchedStore
        : await resolveTargetStore(prisma, auth, undefined);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const removed = await removePushSubscription(prisma, {
        storeId: store.id,
        endpoint,
        userId: endpoint ? undefined : auth.dbUser?.id || auth.user?.id || null,
      });

      return res.json({
        success: true,
        removed,
      });
    } catch (err: any) {
      console.error('[PushRouter] Error desuscribiendo push:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error desactivando notificaciones push',
      });
    }
  };

  router.delete('/api/push/subscribe', handleUnsubscribe);
  router.post('/api/push/unsubscribe', handleUnsubscribe);

  router.post('/api/push/test', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }

      const parsed = testPushBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Solicitud inválida' });
      }

      const { storeId, storeSlug, endpoint } = parsed.data;
      const store = await resolveTargetStore(prisma, auth, storeId || storeSlug);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const summary = await sendPushNotificationToStore(
        prisma,
        store.id,
        {
          type: 'order.test',
          title: `Prueba de alertas · ${store.businessName}`,
          body: 'Las notificaciones push en tiempo real para nuevos pedidos están funcionando correctamente.',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `lidini-push-test-${store.id}`,
          url: '/dashboard/pedidos',
          requireInteraction: false,
          storeId: store.id,
          createdAt: new Date().toISOString(),
        },
        endpoint ? { endpointFilter: endpoint } : undefined
      );

      return res.json({
        success: true,
        ...summary,
      });
    } catch (err: any) {
      console.error('[PushRouter] Error en POST /api/push/test:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error enviando notificación push de prueba',
      });
    }
  });

  return router;
}
