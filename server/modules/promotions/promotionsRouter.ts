import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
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
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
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
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  } = deps;
  const requirePromoManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

  const serviceDeps = {
    prisma,
    invalidateStoreLookupCache,
  };

  router.get('/api/promotions', async (req, res) => {
    try {
      const cleanSlug = String(req.query.storeSlug || '').toLowerCase().trim();
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!cleanSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await listStorePromotionsAndHistory(prisma, store.id);
      return sendWithConditionalEtag(req, res, { success: true, ...result });
    } catch (err: any) {
      console.error('Error in GET /api/promotions:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar promociones' });
    }
  });

  router.post('/api/promotions', async (req, res) => {
    try {
      const parsed = savePromotionRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const { promotion, historySummary, action } = parsed.data;
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requirePromoManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden gestionar promociones',
        });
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
      const parsed = undoPromotionRequestSchema.safeParse(req.body || {});
      const cleanSlug = parsed.success ? parsed.data.storeSlug.toLowerCase() : '';
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const { historyId } = parsed.data;
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requirePromoManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden deshacer cambios en promociones',
        });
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
      const promoId = String(req.params.id || '').trim();
      const parsed = togglePromotionRequestSchema.safeParse(req.body || {});
      const cleanSlug = promoId && parsed.success ? parsed.data.storeSlug.toLowerCase() : '';
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!promoId || !parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const { isActive, historySummary } = parsed.data;
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requirePromoManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden actualizar promociones',
        });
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
      const promoId = String(req.params.id || '').trim();
      const cleanSlug = String(req.body?.storeSlug || req.query.storeSlug || '')
        .toLowerCase()
        .trim();
      const historySummary = String(req.body?.historySummary || '').trim();
      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        cleanSlug && promoId ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!cleanSlug || !promoId) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requirePromoManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden eliminar promociones',
        });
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
