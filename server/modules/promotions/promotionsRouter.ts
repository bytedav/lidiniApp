import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  deletePromotionRecord,
  listStorePromotionsAndHistory,
  savePromotionWithHistory,
  togglePromotionActiveStatus,
  undoPromotionHistoryEntry,
} from './promotionsService';
import {
  savePromotionRequestSchema,
  togglePromotionRequestSchema,
  undoPromotionRequestSchema,
} from './promotionsSchemas';

export interface PromotionsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
}

export function createPromotionsRouter(deps: PromotionsRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  } = deps;

  const serviceDeps = {
    prisma,
    invalidateStoreLookupCache,
  };

  router.get('/api/promotions', async (req, res) => {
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
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await listStorePromotionsAndHistory(prisma, store.id);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in GET /api/promotions:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar promociones' });
    }
  });

  router.post('/api/promotions', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      const parsed = savePromotionRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const cleanSlug = parsed.data.storeSlug.toLowerCase();
      const { promotion, historySummary, action } = parsed.data;
      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await savePromotionWithHistory(serviceDeps, {
        storeId: store.id,
        promotion,
        historySummary,
        action,
      });
      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/promotions:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar promoción' });
    }
  });

  router.post('/api/promotions/undo', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      const parsed = undoPromotionRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const cleanSlug = parsed.data.storeSlug.toLowerCase();
      const { historyId } = parsed.data;
      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await undoPromotionHistoryEntry(serviceDeps, {
        storeId: store.id,
        historyId,
      });
      if (!result.found) {
        return res.status(404).json({ success: false, error: 'Cambio no encontrado' });
      }
      return res.json({
        success: true,
        promotions: result.promotions,
        history: result.history,
      });
    } catch (err: any) {
      console.error('Error in POST /api/promotions/undo:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al deshacer cambio' });
    }
  });

  router.patch('/api/promotions/:id', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      const promoId = String(req.params.id || '').trim();
      const parsed = togglePromotionRequestSchema.safeParse(req.body || {});
      if (!promoId || !parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const cleanSlug = parsed.data.storeSlug.toLowerCase();
      const { isActive, historySummary } = parsed.data;
      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await togglePromotionActiveStatus(serviceDeps, {
        storeId: store.id,
        promoId,
        isActive,
        historySummary,
      });
      if (!result) {
        return res.status(404).json({ success: false, error: 'Promoción no encontrada' });
      }
      return res.json({
        success: true,
        promotions: result.promotions,
        history: result.history,
      });
    } catch (err: any) {
      console.error('Error in PATCH /api/promotions/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar promoción' });
    }
  });

  router.delete('/api/promotions/:id', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      const promoId = String(req.params.id || '').trim();
      const cleanSlug = String(req.body?.storeSlug || req.query.storeSlug || '')
        .toLowerCase()
        .trim();
      const historySummary = String(req.body?.historySummary || '').trim();
      if (!cleanSlug || !promoId) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await deletePromotionRecord(serviceDeps, {
        storeId: store.id,
        promoId,
        historySummary,
      });
      if (!result) {
        return res.status(404).json({ success: false, error: 'Promoción no encontrada' });
      }
      return res.json({
        success: true,
        promotions: result.promotions,
        history: result.history,
      });
    } catch (err: any) {
      console.error('Error in DELETE /api/promotions/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar promoción' });
    }
  });

  return router;
}
