import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  addResponseTiming,
  bumpStoreEtagVersion,
  createDistributedCache,
  getStoreEtagVersion,
  sendWithConditionalEtag,
  trySendNotModifiedByVersion,
} from '../../core';
import {
  findOrderWithItemsAndStoreByIdInRepo,
  findOrderWithStoreForStatusInRepo,
  findOrdersWithStoreByIdsInRepo,
  findPaginatedOrdersByStoreIdInRepo,
  resolveTargetStoreForOrderInRepo,
} from './ordersRepo';
import {
  bulkOrderStatusRequestSchema,
  createOrderRequestSchema,
  deleteOrderRequestSchema,
  patchOrderRequestSchema,
  updateOrderStatusRequestSchema,
} from './ordersSchemas';
import {
  applyOrderStatusTransition,
  bulkApplyOrdersStatusTransition,
  createFullOrder,
  deleteAuthorizedOrder,
  patchFullOrder,
  serializeFullOrder,
  trackOrderPublic,
} from './ordersService';

export interface OrdersRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string; email?: string } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  enforceIpRateLimit: (
    limiter: any,
    req: express.Request,
    res: express.Response,
    bucket: string,
    message: string
  ) => Promise<boolean>;
  publicOrderCreateRateLimiter: any;
  publicOrderTrackRateLimiter: any;
  maskPersonName: (name: string | null | undefined) => string | null;
  maskPhoneNumber: (phone: string | null | undefined) => string | null;
  maskShippingAddress: (address: string | null | undefined) => string | null;
  notifyOrderStatusChangeToWhatsapp: (orderId: string, newStatus: string) => Promise<void> | void;
}

const ordersFirstPageCache = createDistributedCache<{
  orders: any[];
  nextCursor: string | null;
  hasMore: boolean;
}>({
  namespace: 'orders_first_page',
  max: 300,
  ttlMs: 30_000,
});

const publicTrackCache = createDistributedCache<{ order: any }>({
  namespace: 'orders_public_track',
  max: 500,
  ttlMs: 10_000,
});

function invalidateTrackedOrderCache(order: { id?: string | null; orderNumber?: string | null } | string | null | undefined): void {
  if (!order) return;
  const keys =
    typeof order === 'string'
      ? [order.trim()].filter(Boolean)
      : [order.id, order.orderNumber].map((k) => String(k || '').trim()).filter(Boolean);
  if (keys.length === 0) return;
  for (const k of keys) {
    publicTrackCache.deleteSync(k);
  }
  publicTrackCache.invalidateAcrossInstances(keys);
}

export async function getCachedPublicOrderTrack(
  prisma: PrismaClient,
  orderId: string,
  deps: {
    maskPersonName: (name: string | null | undefined) => string | null;
    maskPhoneNumber: (phone: string | null | undefined) => string | null;
    maskShippingAddress: (address: string | null | undefined) => string | null;
    req: any;
  }
): Promise<any | null> {
  const cleanOrderId = String(orderId || '').trim();
  if (!cleanOrderId) return null;
  let cached = await publicTrackCache.get(cleanOrderId);
  if (!cached) {
    const trackedOrder = await trackOrderPublic(prisma, cleanOrderId, deps);
    if (trackedOrder) {
      cached = { order: trackedOrder };
      await publicTrackCache.set(cleanOrderId, cached);
    }
  }
  return cached?.order ?? null;
}

export function createOrdersRouter(deps: OrdersRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    selfPauseReason,
    enforceIpRateLimit,
    publicOrderCreateRateLimiter,
    publicOrderTrackRateLimiter,
    maskPersonName,
    maskPhoneNumber,
    maskShippingAddress,
    notifyOrderStatusChangeToWhatsapp,
  } = deps;

  const serviceDeps = {
    prisma,
    notifyOrderStatusChangeToWhatsapp,
  };

  // AJAX API: Listado paginado de pedidos por tienda (con cursor y LIMIT)
  router.get('/api/orders', async (req, res) => {
    try {
      const storeSlug = req.query.storeSlug ? String(req.query.storeSlug).trim() : undefined;
      const storeId = req.query.storeId ? String(req.query.storeId).trim() : undefined;
      if (!storeSlug && !storeId) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug o storeId' });
      }

      const [auth, targetStore] = await Promise.all([
        getVerifiedAuth(req, res),
        resolveTargetStoreForOrderInRepo(prisma, { storeId, storeSlug }),
      ]);

      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!targetStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!isStoreOwnerOrAdmin(auth, targetStore.userId, targetStore.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const rawLimit = Number(req.query.limit || 30);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.trunc(rawLimit))) : 30;
      const cursor = req.query.cursor ? String(req.query.cursor).trim() : null;
      const workflowStage = req.query.workflowStage ? String(req.query.workflowStage).trim() : null;
      const status = req.query.status ? String(req.query.status).trim() : null;
      const search = req.query.search ? String(req.query.search).trim() : null;

      const isDefaultFirstPage = !cursor && !workflowStage && !status && !search;
      if (isDefaultFirstPage) {
        const ver = getStoreEtagVersion(`orders:${targetStore.id}`);
        const etag = `W/"ord-${targetStore.id}-${ver}-${limit}"`;
        if (trySendNotModifiedByVersion(req, res, etag)) {
          return;
        }
        const cacheKey = `${targetStore.id}:${ver}:${limit}`;
        const cached = await ordersFirstPageCache.get(cacheKey);
        if (cached) {
          addResponseTiming(res, 'orders_cache', 0, 'hit');
          return sendWithConditionalEtag(req, res, { success: true, ...cached }, { etag });
        }
        const tDb = performance.now();
        const result = await findPaginatedOrdersByStoreIdInRepo(prisma, targetStore.id, {
          limit,
          cursor,
          workflowStage,
          status,
          search,
        });
        const payload = {
          orders: result.rows.map(serializeFullOrder),
          nextCursor: result.nextCursor,
          hasMore: result.hasMore,
        };
        addResponseTiming(res, 'db', performance.now() - tDb, 'miss');
        await ordersFirstPageCache.set(cacheKey, payload);
        return sendWithConditionalEtag(req, res, { success: true, ...payload }, { etag });
      }

      const tDb = performance.now();
      const result = await findPaginatedOrdersByStoreIdInRepo(prisma, targetStore.id, {
        limit,
        cursor,
        workflowStage,
        status,
        search,
      });
      addResponseTiming(res, 'db', performance.now() - tDb);

      return sendWithConditionalEtag(req, res, {
        success: true,
        orders: result.rows.map(serializeFullOrder),
        nextCursor: result.nextCursor,
        hasMore: result.hasMore,
      });
    } catch (err: any) {
      console.error('Error in GET /api/orders:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al obtener pedidos' });
    }
  });

  // AJAX API: Cambio rápido de estado y/o etapa normalizada de pedido con bitácora persistente
  router.post('/api/orders/status', async (req, res) => {
    try {
      const parsed = updateOrderStatusRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res
          .status(400)
          .json({ success: false, error: 'Falta orderId o status/workflowStage' });
      }
      const {
        orderId,
        status,
        workflowStage: rawWorkflowStage,
        rejectionReason,
        rejectionComment,
        actor,
      } = parsed.data;

      const [auth, existing] = await Promise.all([
        getVerifiedAuth(req, res),
        findOrderWithStoreForStatusInRepo(prisma, orderId),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
      }
      if (!isStoreOwnerOrAdmin(auth, existing.store.userId, existing.storeId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(existing.store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await applyOrderStatusTransition(serviceDeps, {
        existing,
        status,
        workflowStage: rawWorkflowStage,
        rejectionReason,
        rejectionComment,
        actor,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      bumpStoreEtagVersion(`orders:${existing.storeId}`);
      invalidateTrackedOrderCache(existing);

      return res.json({ success: true, order: result.order });
    } catch (err: any) {
      console.error('Error updating order status:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al actualizar pedido' });
    }
  });

  // AJAX API: Actualización masiva de pedidos seleccionados (mover etapa, confirmar o rechazar varios)
  router.post('/api/orders/bulk-status', async (req, res) => {
    try {
      const parsed = bulkOrderStatusRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Selecciona al menos un pedido' });
      }
      const {
        orderIds,
        status,
        workflowStage: rawWorkflowStage,
        rejectionReason,
        rejectionComment,
      } = parsed.data;
      const cleanIds = Array.from(
        new Set(orderIds.map((id: any) => String(id).trim()).filter(Boolean))
      ).slice(0, 100);
      if (cleanIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Selecciona al menos un pedido' });
      }

      const [auth, targetOrders] = await Promise.all([
        getVerifiedAuth(req, res),
        findOrdersWithStoreByIdsInRepo(prisma, cleanIds),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (targetOrders.length === 0) {
        return res.status(404).json({ success: false, error: 'Pedidos no encontrados' });
      }
      for (const o of targetOrders) {
        if (!isStoreOwnerOrAdmin(auth, o.store.userId, o.storeId)) {
          return res
            .status(403)
            .json({ success: false, error: 'Acceso denegado a uno o más pedidos' });
        }
        if (!auth.isAdmin && isStoreAdminSuspended(o.store)) {
          return res
            .status(403)
            .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
        }
      }

      const result = await bulkApplyOrdersStatusTransition(serviceDeps, {
        targetOrders,
        status,
        workflowStage: rawWorkflowStage,
        rejectionReason,
        rejectionComment,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      for (const sid of new Set(targetOrders.map((o: any) => o.storeId || o.store?.id).filter(Boolean))) {
        bumpStoreEtagVersion(`orders:${sid}`);
      }
      for (const o of targetOrders) {
        invalidateTrackedOrderCache(o);
      }

      return res.json({ success: true, orders: result.orders });
    } catch (err: any) {
      console.error('Error in bulk status update:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error en actualización masiva' });
    }
  });

  // AJAX API: Edición completa de pedido (pago, productos, envío, promoción, cliente/entrega, facturación)
  router.patch('/api/orders/:id', async (req, res) => {
    try {
      const orderId = String(req.params.id || '').trim();
      if (!orderId) {
        return res.status(400).json({ success: false, error: 'Falta ID de pedido' });
      }

      const parsedBody = patchOrderRequestSchema.safeParse(req.body || {});
      const bodyData = parsedBody.success ? parsedBody.data : req.body || {};

      const [auth, existing] = await Promise.all([
        getVerifiedAuth(req, res),
        findOrderWithItemsAndStoreByIdInRepo(prisma, orderId),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
      }
      if (!isStoreOwnerOrAdmin(auth, existing.store.userId, existing.storeId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(existing.store)) {
        return res
          .status(403)
          .json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }
      if (existing.workflowStage === 'finalizado') {
        return res.status(400).json({
          success: false,
          error: 'Un pedido finalizado es de solo vista y no se puede editar.',
        });
      }

      const result = await patchFullOrder(prisma, {
        orderId,
        existing,
        body: bodyData,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      bumpStoreEtagVersion(`orders:${existing.storeId}`);
      invalidateTrackedOrderCache(existing);

      return res.json({ success: true, order: result.order });
    } catch (err: any) {
      console.error('Error updating order via PATCH:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al actualizar pedido' });
    }
  });

  // AJAX API: Eliminación rápida de pedido en 1 sola consulta SQL CTE con cascada
  router.post('/api/orders/delete', async (req, res) => {
    try {
      const parsed = deleteOrderRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta orderId' });
      }
      const { orderId } = parsed.data;

      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const result = await deleteAuthorizedOrder(prisma, {
        orderId,
        auth: {
          isAdmin: auth.isAdmin,
          user: { id: auth.user.id, email: auth.user.email },
          dbUser: auth.dbUser,
          memberStoreRoles: auth.memberStoreRoles,
        },
        selfPauseReason,
        isStoreOwnerOrAdmin,
        isStoreManagerOrAdmin,
        isStoreAdminSuspended,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      invalidateTrackedOrderCache(orderId);

      return res.json({ success: true, deleted: true });
    } catch (err: any) {
      console.error('Error deleting order:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al eliminar pedido' });
    }
  });

  // API PÚBLICA DE SEGUIMIENTO / RASTREO DE PEDIDOS
  router.get('/api/orders/track/:orderId', async (req, res) => {
    if (
      !(await enforceIpRateLimit(
        publicOrderTrackRateLimiter,
        req,
        res,
        'track',
        'Demasiadas consultas de seguimiento. Intenta nuevamente en unos segundos.'
      ))
    ) {
      return;
    }
    try {
      const rawOrderId = req.params.orderId;
      if (!rawOrderId) {
        return res.status(400).json({ success: false, error: 'Falta orderId' });
      }

      const trackedOrder = await getCachedPublicOrderTrack(prisma, rawOrderId, {
        maskPersonName,
        maskPhoneNumber,
        maskShippingAddress,
        req,
      });

      if (!trackedOrder) {
        return res.status(404).json({
          success: false,
          error: 'Pedido no encontrado. Verifique el código del pedido.',
        });
      }

      return sendWithConditionalEtag(
        req,
        res,
        {
          success: true,
          order: trackedOrder,
        },
        {
          cacheControl: 'public, max-age=5, stale-while-revalidate=10',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error tracking order:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al rastrear pedido' });
    }
  });

  // API PÚBLICA PARA CREAR PEDIDOS DESDE EL CATÁLOGO CLIENTE / PANEL / CAJA
  router.post('/api/orders', async (req, res) => {
    if (
      !(await enforceIpRateLimit(
        publicOrderCreateRateLimiter,
        req,
        res,
        'orders',
        'Demasiados pedidos enviados en poco tiempo. Espera unos segundos e intenta de nuevo.'
      ))
    ) {
      return;
    }
    try {
      const parsedBody = createOrderRequestSchema.safeParse(req.body || {});
      if (!parsedBody.success) {
        return res.status(400).json({
          success: false,
          error: parsedBody.error.issues[0]?.message || 'Datos de pedido inválidos.',
        });
      }
      const bodyData = parsedBody.data;
      const { storeSlug, storeId: providedStoreId, items } = bodyData;

      const hasAuthHints = Boolean(
        req.headers.authorization ||
          Object.keys(req.cookies || {}).some((k) => k.startsWith('sb-'))
      );

      const [targetStore, auth] = await Promise.all([
        resolveTargetStoreForOrderInRepo(prisma, {
          storeId: providedStoreId,
          storeSlug,
        }),
        hasAuthHints
          ? getVerifiedAuth(req, res).catch(() => ({
              authenticated: false,
              user: null,
              dbUser: null,
              isAdmin: false,
            }))
          : Promise.resolve(null),
      ]);

      if (!targetStore) {
        return res.status(400).json({
          success: false,
          error: 'No se pudo identificar la tienda (falta storeSlug o storeId válido)',
        });
      }
      const isAdminCaller = Boolean(auth && auth.authenticated && auth.isAdmin);
      const isOwnerOrAdminCaller = Boolean(
        auth && auth.authenticated && isStoreOwnerOrAdmin(auth, targetStore.userId, targetStore.id)
      );

      if (!isAdminCaller && isStoreAdminSuspended(targetStore)) {
        return res.status(403).json({
          success: false,
          error: 'Cuenta suspendida por el administrador.',
        });
      }
      if (targetStore.isDisabled && !isOwnerOrAdminCaller) {
        return res.status(403).json({
          success: false,
          error: 'Esta tienda no está recibiendo pedidos en este momento.',
        });
      }

      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'El pedido debe contener al menos un producto (items)',
        });
      }

      const result = await createFullOrder(prisma, {
        targetStore,
        isOwnerOrAdminCaller,
        body: bodyData,
        req,
        deferBackgroundTasks: true,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      bumpStoreEtagVersion(`orders:${targetStore.id}`);

      res.status(201).json({
        success: true,
        order: result.order,
      });

      if (result.runBackgroundTasks) {
        setImmediate(result.runBackgroundTasks);
      }
      return;
    } catch (err: any) {
      console.error('Error creating order via API:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al registrar pedido' });
    }
  });

  return router;
}
