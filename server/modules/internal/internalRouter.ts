import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  domainEventBus,
  getDistributedStoreStatus,
  requireInternalServiceAuth,
  resolveStorePlanSnapshot,
  type InternalAuthenticatedRequest,
} from '../../core';
import { createFullOrder } from '../orders';
import { listCatalogProducts } from '../catalog/catalogService';

export interface InternalRouterDeps {
  prisma: PrismaClient;
}

/**
 * Router interno servicio-a-servicio (`/internal/v1/*`).
 * Protegido mediante `X-Internal-Service-Token` (HMAC-SHA256).
 * Sirve como puente Strangler Fig para llamadas desde `worker-chatbot` y futuros microservicios.
 */
export function createInternalRouter(deps: InternalRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();

  router.use('/internal/v1', requireInternalServiceAuth());

  router.get('/internal/v1/health', (req: InternalAuthenticatedRequest, res) => {
    return res.json({
      ok: true,
      caller: req.internalService?.sub || 'unknown',
      correlationId: req.correlationId,
      distributed: getDistributedStoreStatus(),
      eventBus: domainEventBus.getMetrics(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/internal/v1/stores/:storeId/snapshot', async (req, res) => {
    const storeId = String(req.params.storeId || '').trim();
    if (!storeId) {
      return res.status(400).json({ success: false, error: 'storeId requerido' });
    }
    try {
      const [store, planSnapshot] = await Promise.all([
        prisma.store.findUnique({
          where: { id: storeId },
          select: {
            id: true,
            userId: true,
            username: true,
            businessName: true,
            isDisabled: true,
            disabledReason: true,
            country: true,
            deletedAt: true,
          },
        }),
        resolveStorePlanSnapshot(prisma, storeId),
      ]);
      if (!store || store.deletedAt) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      return res.json({
        success: true,
        store,
        planSnapshot,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error consultando snapshot de tienda',
      });
    }
  });

  router.get('/internal/v1/catalog/:storeId/summary', async (req, res) => {
    const storeId = String(req.params.storeId || '').trim();
    if (!storeId) {
      return res.status(400).json({ success: false, error: 'storeId requerido' });
    }
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const onlyAvailable = String(req.query.onlyAvailable || 'true') !== 'false';
      const search = req.query.search ? String(req.query.search) : undefined;
      const items = await listCatalogProducts(prisma, storeId, {
        search,
        onlyAvailable,
        limit,
      });
      return res.json({ success: true, count: items.length, items });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error consultando catálogo interno',
      });
    }
  });

  router.post('/internal/v1/orders/create', async (req, res) => {
    const storeId = String(req.body?.storeId || '').trim();
    const orderBody = req.body?.order;
    if (!storeId || !orderBody || typeof orderBody !== 'object') {
      return res.status(400).json({
        success: false,
        error: 'Se requieren storeId y order en el cuerpo.',
      });
    }
    try {
      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: {
          id: true,
          userId: true,
          isDisabled: true,
          username: true,
          businessName: true,
        },
      });
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      const result = await createFullOrder(prisma, {
        targetStore: store,
        isOwnerOrAdminCaller: Boolean(req.body?.isOwnerOrAdminCaller),
        body: orderBody,
        req,
        baseUrl: typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({
          success: false,
          error: result.error,
        });
      }
      return res.status(201).json({
        success: true,
        order: result.order,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error creando pedido interno',
      });
    }
  });

  return router;
}
