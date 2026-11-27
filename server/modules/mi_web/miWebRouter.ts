import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
import {
  getMiWebLiveContext,
  publishMiWebStorefront,
  updateMiWebCategories,
} from './miWebService';
import {
  publishMiWebRequestSchema,
  updateMiWebCategoriesRequestSchema,
} from './miWebSchemas';

import type { StoreInvalidateScope } from '../../chatbot/chatbotRealtime';

export interface MiWebRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id?: string } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary: (slug: string) => Promise<{
    id: string;
    userId: string;
    username: string;
    businessName?: string;
    isDisabled?: boolean;
    disabledReason?: string | null;
    suspensionReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreOwnerOnly?: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
  fetchFullStoreBySlug: (cleanSlug: string) => Promise<any>;
  selfPauseReason: string;
}

export function createMiWebRouter(deps: MiWebRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreOwnerOnly,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
    fetchFullStoreBySlug,
    selfPauseReason,
  } = deps;
  const requireWebManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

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
    options: { checkSuspension?: boolean; unauthMsg?: string; requireManager?: boolean } = {}
  ) {
    const [auth, store] = await Promise.all([
      getVerifiedAuth(req, res),
      getCachedStoreSummary(cleanSlug),
    ]);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: options.unauthMsg || 'No autenticado' });
      return null;
    }
    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    const checkFn = options.requireManager ? requireWebManager : isStoreOwnerOrAdmin;
    if (!checkFn(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: options.requireManager
          ? 'Acceso denegado: Solo propietarios o administradores pueden editar Mi web'
          : 'Acceso denegado',
      });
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
      const parsed = publishMiWebRequestSchema.safeParse(req.body || {});
      const rawCleanSlug = parsed.success
        ? String(parsed.data.storeSlug || '')
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9_-]/g, '')
        : '';
      const validPublishBody =
        parsed.success &&
        Boolean(rawCleanSlug) &&
        Boolean(parsed.data.config) &&
        typeof parsed.data.config === 'object';

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        validPublishBody ? getCachedStoreSummary(rawCleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!validPublishBody || !parsed.success || !parsed.data.config) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }

      const { config, storePatch, categories: incomingCategories } = parsed.data;
      const cleanSlug = rawCleanSlug;
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!requireWebManager(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden publicar cambios en Mi web',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const isOwnerOrPlatformAdmin = isStoreOwnerOnly
        ? isStoreOwnerOnly(auth, store.userId)
        : Boolean(
            auth.isAdmin || store.userId === auth.user?.id || store.userId === auth.dbUser?.id
          );
      const headerClientId = String(req.headers['x-lidini-client-id'] || '').trim();
      const bodyClientId =
        typeof parsed.data.originClientId === 'string' ? parsed.data.originClientId.trim() : '';
      const originClientId = headerClientId || bodyClientId || null;

      const result = await publishMiWebStorefront(serviceDeps, {
        store,
        cleanSlug,
        config,
        storePatch,
        categories: incomingCategories,
        isOwnerOrPlatformAdmin,
        originClientId,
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

      const ctx = await resolveAuthAndStore(req, res, cleanSlug, { requireManager: true });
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

      const ctx = await resolveAuthAndStore(req, res, cleanSlug, { requireManager: true });
      if (!ctx) return;

      const context = await getMiWebLiveContext(prisma, ctx.store.id);
      if (!context) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });

      return sendWithConditionalEtag(
        req,
        res,
        { success: true, context },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/mi-web/live-context:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al consultar contexto de BD' });
    }
  });

  return router;
}
