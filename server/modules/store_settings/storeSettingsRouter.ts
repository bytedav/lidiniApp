import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  markStoreNewsSeenRequestSchema,
  teamModulesPatchSchema,
  updateStoreSettingsRequestSchema,
  updateWorkspaceSettingsRequestSchema,
} from './storeSettingsSchemas';
import {
  fetchFullStoreBySlug,
  fetchPublicStorefrontBySlug,
  fetchStoreSectionsBySlug,
  getActiveRubros,
  getCachedStoreSummary,
  getTeamModulesState,
  markStoreNewsSeen,
  parseRequestedStoreSections,
  saveStoreWorkspaceSettings,
  updateStoreSettings,
  updateTeamModulesState,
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

  // API: Carga directa de tienda (fast-path cacheado sin PII para visitantes públicos; full store solo para dueño/admin)
  router.get('/api/store/:slug', async (req, res) => {
    try {
      const rawSlug = req.params.slug;
      if (!rawSlug) return res.status(400).json({ error: 'Falta slug' });
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) return res.status(400).json({ error: 'Falta slug' });

      const hasAuthHints = Boolean(
        req.headers.authorization ||
          Object.keys(req.cookies || {}).some(
            (k) => k.startsWith('sb-') || k.includes('auth-token') || k.includes('supabase')
          )
      );

      if (!hasAuthHints) {
        const publicStore = await fetchPublicStorefrontBySlug(prisma, cleanSlug);
        if (!publicStore) {
          return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        return res.status(200).json({ success: true, store: publicStore });
      }

      const [summary, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      if (!summary) {
        return res.status(404).json({ error: 'Tienda no encontrada' });
      }

      if (auth.authenticated && isStoreOwnerOrAdmin(auth, summary.userId)) {
        const requestedSections = parseRequestedStoreSections(req.query.sections);
        if (requestedSections.length > 0) {
          const partialStore = await fetchStoreSectionsBySlug(prisma, cleanSlug, requestedSections);
          if (!partialStore) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
          }
          return res.status(200).json({ success: true, store: partialStore, sections: requestedSections });
        }
        const fullStore = await fetchFullStoreBySlug(prisma, cleanSlug);
        if (!fullStore) {
          return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        return res.status(200).json({ success: true, store: fullStore });
      }

      const publicStore = await fetchPublicStorefrontBySlug(prisma, cleanSlug);
      if (!publicStore) {
        return res.status(404).json({ error: 'Tienda no encontrada' });
      }
      return res.status(200).json({ success: true, store: publicStore });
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

      const { storeSlug, settings: updatedSettings, originClientId: bodyClientId } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const headerClientId = String(req.headers['x-lidini-client-id'] || '').trim();
      const originClientId = headerClientId || bodyClientId || null;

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
        originClientId,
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

  // AJAX API: Persistencia de módulos workspace (Equipo, Maya, Tarjetas, API Keys, Integraciones, Notificaciones, Métricas)
  router.post('/api/store/workspace-settings', async (req, res) => {
    try {
      const parsed = updateWorkspaceSettingsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros inválidos' });
      }
      const { storeSlug, ...payload } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);

      const result = await saveStoreWorkspaceSettings({
        prisma,
        cleanSlug,
        store,
        auth,
        payload,
        isStoreOwnerOrAdmin,
        isStoreAdminSuspended,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/workspace-settings:', err);
      return res
        .status(err?.statusCode || 500)
        .json({ success: false, error: err?.message || 'Error al guardar configuración del workspace' });
    }
  });

  // AJAX API: Persistencia del timestamp de última lectura de novedades
  router.post('/api/store/news-seen', async (req, res) => {
    try {
      const parsed = markStoreNewsSeenRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = String(parsed.data.storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      const result = await markStoreNewsSeen({
        prisma,
        cleanSlug,
        store,
        auth,
        seenAt: parsed.data.seenAt,
        isStoreOwnerOrAdmin,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error in /api/store/news-seen:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al marcar novedades vistas' });
    }
  });

  // GET /api/store/team-modules?storeSlug=...
  router.get('/api/store/team-modules', async (req, res) => {
    try {
      const rawSlug = String(req.query.storeSlug || '').trim();
      if (!rawSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      const teamModules = await getTeamModulesState(prisma, store.id);
      return res.json({ success: true, teamModules });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tu equipo' });
    }
  });

  // PATCH /api/store/team-modules
  router.patch('/api/store/team-modules', async (req, res) => {
    try {
      const parsed = teamModulesPatchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos para Tu equipo' });
      }
      const { storeSlug, sellerActive, showMiWebModule } = parsed.data;
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(prisma, cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const teamModules = await updateTeamModulesState(
        prisma,
        store.id,
        {
          ...(typeof sellerActive === 'boolean' ? { sellerActive } : {}),
          ...(typeof showMiWebModule === 'boolean' ? { showMiWebModule } : {}),
        },
        auth.user?.email || auth.user?.id || 'owner'
      );

      return res.json({ success: true, teamModules });
    } catch (err: any) {
      console.error('Error in PATCH /api/store/team-modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar Tu equipo' });
    }
  });

  return router;
}
