import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  applyOrderStatusTransition,
  bulkApplyOrdersStatusTransition,
  createFullOrder,
  patchFullOrder,
} from './ordersService';

export interface OrdersRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string } | null;
    isAdmin: boolean;
  }>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  enforceIpRateLimit: (
    limiter: any,
    req: express.Request,
    res: express.Response,
    bucket: string,
    message: string
  ) => boolean;
  publicOrderCreateRateLimiter: any;
  publicOrderTrackRateLimiter: any;
  maskPersonName: (name: string | null | undefined) => string | null;
  maskPhoneNumber: (phone: string | null | undefined) => string | null;
  maskShippingAddress: (address: string | null | undefined) => string | null;
  notifyOrderStatusChangeToWhatsapp: (orderId: string, newStatus: string) => Promise<void> | void;
}

export function createOrdersRouter(deps: OrdersRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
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

  // AJAX API: Cambio rápido de estado y/o etapa normalizada de pedido con bitácora persistente
  router.post('/api/orders/status', async (req, res) => {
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

      return res.json({ success: true, order: result.order });
    } catch (err: any) {
      console.error('Error updating order status:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar pedido' });
    }
  });

  // AJAX API: Actualización masiva de pedidos seleccionados (mover etapa, confirmar o rechazar varios)
  router.post('/api/orders/bulk-status', async (req, res) => {
    try {
      const { orderIds, status, workflowStage: rawWorkflowStage, rejectionReason, rejectionComment } =
        req.body || {};
      if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Selecciona al menos un pedido' });
      }
      const cleanIds = Array.from(
        new Set(orderIds.map((id: any) => String(id).trim()).filter(Boolean))
      ).slice(0, 100);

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

      return res.json({ success: true, orders: result.orders });
    } catch (err: any) {
      console.error('Error in bulk status update:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error en actualización masiva' });
    }
  });

  // AJAX API: Edición completa de pedido (pago, productos, envío, promoción, cliente/entrega, facturación)
  router.patch('/api/orders/:id', async (req, res) => {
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

      const result = await patchFullOrder(prisma, {
        orderId,
        existing,
        body: req.body || {},
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }

      return res.json({ success: true, order: result.order });
    } catch (err: any) {
      console.error('Error updating order via PATCH:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar pedido' });
    }
  });

  // AJAX API: Eliminación rápida de pedido en 1 sola consulta SQL CTE con cascada
  router.post('/api/orders/delete', async (req, res) => {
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
          selfPauseReason.toLowerCase(),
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

  // API PÚBLICA DE SEGUIMIENTO / RASTREO DE PEDIDOS
  router.get('/api/orders/track/:orderId', async (req, res) => {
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
          error: 'Pedido no encontrado. Verifique el código del pedido.',
        });
      }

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
          isTerminal:
            order.status === 'Entregado' ||
            order.status === 'Cancelado' ||
            order.status === 'Rechazado' ||
            order.status === 'Historico',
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

  // API PÚBLICA PARA CREAR PEDIDOS DESDE EL CATÁLOGO CLIENTE / PANEL / CAJA
  router.post('/api/orders', async (req, res) => {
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
      const { storeSlug, storeId: providedStoreId, items } = req.body || {};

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
        return res.status(400).json({
          success: false,
          error: 'No se pudo identificar la tienda (falta storeSlug o storeId válido)',
        });
      }
      if (targetStore.isDisabled) {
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

      const result = await createFullOrder(prisma, {
        targetStore,
        isOwnerOrAdminCaller,
        body: req.body || {},
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }

      return res.status(201).json({
        success: true,
        order: result.order,
      });
    } catch (err: any) {
      console.error('Error creating order via API:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al registrar pedido' });
    }
  });

  return router;
}
