import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { updateStoreSettingsRequestSchema } from './storeSettingsSchemas';
import {
  buildStorefrontGetResponse,
  fetchFullStoreBySlug,
  getActiveRubros,
  getCachedStoreSummary,
  updateStoreSettings,
} from './storeSettingsService';

export interface StoreSettingsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: Request,
    res: Response
  ) => Promise<{ authenticated: boolean; user?: any; isAdmin?: boolean }>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  deleteUnreferencedMediaUrls: (urls: string[]) => Promise<any>;
}

export function createStoreSettingsRouter(deps: StoreSettingsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    selfPauseReason,
    deleteUnreferencedMediaUrls,
  } = deps;

  const router = Router();

  // API: Catálogo de rubros comerciales vigentes desde PostgreSQL (con cache en memoria)
  router.get('/api/rubros', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const rubros = await getActiveRubros(prisma, forceFresh);
      return res.json({ success: true, rubros });
    } catch (err: any) {
      console.error('Error in GET /api/rubros:', err);
      return res.status(500).json({
        success: false,
        rubros: [],
        error: err?.message || 'Error al obtener rubros',
      });
    }
  });

  // API: Carga directa y fresca de la tienda desde PostgreSQL (1 sola consulta SQL)
  router.get('/api/store/:slug', async (req, res) => {
    try {
      const rawSlug = req.params.slug;
      if (!rawSlug) return res.status(400).json({ error: 'Falta slug' });
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [store, auth] = await Promise.all([
        fetchFullStoreBySlug(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      const result = buildStorefrontGetResponse(store, auth, isStoreOwnerOrAdmin);
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error fetching store from DB:', err);
      return res.status(500).json({ error: err?.message || 'Error cargando tienda' });
    }
  });

  // AJAX API: Actualización rápida de configuración de tienda en PostgreSQL (Prisma + Bulk SQL)
  router.post('/api/store/settings', async (req, res) => {
    try {
      const parsed = updateStoreSettingsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const { storeSlug, settings: updatedSettings } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      const result = await updateStoreSettings({
        prisma,
        cleanSlug,
        store,
        auth,
        updatedSettings,
        isStoreOwnerOrAdmin,
        isStoreAdminSuspended,
        selfPauseReason,
        deleteUnreferencedMediaUrls,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/settings:', err);
      const status = err?.statusCode || 500;
      return res
        .status(status)
        .json({ success: false, error: err?.message || 'Error al actualizar configuración' });
    }
  });

  return router;
}
