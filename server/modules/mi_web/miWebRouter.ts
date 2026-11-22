import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  generateMiWebAiFill,
  getMiWebLiveContext,
  publishMiWebStorefront,
  updateMiWebCategories,
} from './miWebService';
import {
  miWebAiFillRequestSchema,
  publishMiWebRequestSchema,
  updateMiWebCategoriesRequestSchema,
} from './miWebSchemas';

export interface MiWebRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slug: string) => Promise<{
    id: string;
    userId: string;
    username: string;
    businessName?: string;
    isDisabled?: boolean;
    disabledReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  fetchFullStoreBySlug: (cleanSlug: string) => Promise<any>;
  selfPauseReason: string;
}

export function createMiWebRouter(deps: MiWebRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchFullStoreBySlug,
    selfPauseReason,
  } = deps;

  const router = express.Router();
  const serviceDeps = {
    prisma,
    invalidateStoreLookupCache,
    fetchFullStoreBySlug,
    selfPauseReason,
  };

  async function resolveAuthAndStore(
    req: Request,
    res: Response,
    cleanSlug: string,
    options: { checkSuspension?: boolean; unauthMsg?: string } = {}
  ) {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: options.unauthMsg || 'No autenticado' });
      return null;
    }
    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      res.status(403).json({ success: false, error: 'Acceso denegado' });
      return null;
    }
    if (options.checkSuspension && !auth.isAdmin && isStoreAdminSuspended(store)) {
      res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      return null;
    }
    return { auth, store };
  }

  // Mi web: Publicar configuración visual + sincronizar campos relacionales compartidos
  router.post('/api/mi-web/publish', async (req: Request, res: Response) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const parsed = publishMiWebRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const { storeSlug, config, storePatch, categories: incomingCategories } = parsed.data;
      const cleanSlug = String(storeSlug || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug || !config || typeof config !== 'object') {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const store = await getCachedStoreSummary(cleanSlug);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await publishMiWebStorefront(serviceDeps, {
        store,
        cleanSlug,
        isAdmin: auth.isAdmin,
        config,
        storePatch,
        categories: incomingCategories,
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in POST /api/mi-web/publish:', err);
      return res.status(err?.statusCode || 500).json({
        success: false,
        error: err?.message || 'Error al publicar Mi web',
      });
    }
  });

  // Mi web: Actualizar orden, visibilidad e imagen de categorías
  router.post('/api/mi-web/categories', async (req: Request, res: Response) => {
    try {
      const parsed = updateMiWebCategoriesRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      const { storeSlug, categories } = parsed.data;
      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      if (!cleanSlug || !Array.isArray(categories)) {
        const auth = await getVerifiedAuth(req, res);
        if (!auth.authenticated || !auth.user) {
          return res.status(401).json({ success: false, error: 'No autenticado' });
        }
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const ctx = await resolveAuthAndStore(req, res, cleanSlug);
      if (!ctx) return;

      const updatedCats = await updateMiWebCategories(serviceDeps, {
        storeId: ctx.store.id,
        cleanSlug,
        categories,
      });
      return res.json({ success: true, categories: updatedCats });
    } catch (err: any) {
      console.error('Error in POST /api/mi-web/categories:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar categorías' });
    }
  });

  // Mi web: Contexto vivo de base de datos para automatizar reglas de activación en cada bloque
  router.get('/api/mi-web/live-context', async (req: Request, res: Response) => {
    try {
      const cleanSlug = String(req.query.storeSlug || '').toLowerCase().trim();
      if (!cleanSlug) {
        const auth = await getVerifiedAuth(req, res);
        if (!auth.authenticated || !auth.user) {
          return res.status(401).json({ success: false, error: 'No autenticado' });
        }
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }

      const ctx = await resolveAuthAndStore(req, res, cleanSlug);
      if (!ctx) return;

      const context = await getMiWebLiveContext(prisma, ctx.store.id);
      if (!context) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });

      return res.json({ success: true, context });
    } catch (err: any) {
      console.error('Error in GET /api/mi-web/live-context:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al consultar contexto de BD' });
    }
  });

  // Mi web: Rellenar secciones con el proveedor de IA configurado (server-side)
  router.post('/api/mi-web/ai-fill', async (req: Request, res: Response) => {
    try {
      const parsed = miWebAiFillRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos' });
      }
      const cleanSlug = String(parsed.data.storeSlug || '').toLowerCase().trim();
      if (!cleanSlug) {
        const auth = await getVerifiedAuth(req, res);
        if (!auth.authenticated || !auth.user) {
          return res.status(401).json({ success: false, error: 'No autenticado' });
        }
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }

      const ctx = await resolveAuthAndStore(req, res, cleanSlug);
      if (!ctx) return;

      const result = await generateMiWebAiFill(serviceDeps, ctx.store, cleanSlug);
      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json({ success: true, generated: result.generated });
    } catch (err: any) {
      console.error('Error in POST /api/mi-web/ai-fill:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al generar textos con IA',
      });
    }
  });

  return router;
}
