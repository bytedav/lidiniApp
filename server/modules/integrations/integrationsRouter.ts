import express from 'express';
import type { PrismaClient } from '@prisma/client';
import type { StoreSummaryInfo } from '../store_settings';
import {
  connectIntegrationForStore,
  disconnectIntegrationForStore,
  listIntegrationCatalogForStore,
  listStoreModulesWithSettings,
  testIntegrationForStore,
  updateStoreModuleConfigForStore,
} from './integrationsService';
import {
  integrationConnectRequestSchema,
  integrationDisconnectRequestSchema,
} from './integrationsSchemas';
import { setIntegrationsPrismaClient } from './index';

export interface IntegrationsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getCachedStoreSummary: (slugOrId: string) => Promise<StoreSummaryInfo | null>;
  isStoreManagerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: StoreSummaryInfo) => boolean;
}

export function createIntegrationsRouter(deps: IntegrationsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
  } = deps;
  setIntegrationsPrismaClient(prisma);
  const router = express.Router();

  async function resolveAuthorizedStore(
    req: express.Request,
    res: express.Response,
    rawSlug: string,
    opts?: { mutating?: boolean }
  ): Promise<StoreSummaryInfo | null> {
    const auth = await getVerifiedAuth(req, res);
    if (!auth.authenticated) {
      res.status(401).json({ success: false, error: 'No autenticado' });
      return null;
    }

    const cleanSlug = String(rawSlug || '').trim().toLowerCase();
    if (!cleanSlug) {
      res.status(400).json({ success: false, error: 'storeSlug es requerido' });
      return null;
    }

    const store = await getCachedStoreSummary(cleanSlug);
    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }

    if (!isStoreManagerOrAdmin(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: 'Acceso denegado: Se requieren permisos de administración de tienda',
      });
      return null;
    }

    if (opts?.mutating && isStoreAdminSuspended(store)) {
      res.status(403).json({
        success: false,
        error: store.disabledReason || 'Tienda suspendida por administración',
      });
      return null;
    }

    return store;
  }

  router.get('/api/integrations/catalog', async (req, res) => {
    try {
      const rawSlug = String(req.query.storeSlug || req.query.slug || '').trim();
      const store = await resolveAuthorizedStore(req, res, rawSlug);
      if (!store) return;

      const data = await listIntegrationCatalogForStore({ prisma, storeId: store.id });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, ...data });
    } catch (err: any) {
      console.error('Error en GET /api/integrations/catalog:', err);
      return res.status(500).json({ success: false, error: 'Error al cargar integraciones.' });
    }
  });

  router.post('/api/integrations/:providerKey/connect', async (req, res) => {
    try {
      const parsed = integrationConnectRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Solicitud inválida.' });
      }
      const rawSlug =
        parsed.data.storeSlug || String(req.query.storeSlug || req.query.slug || '');
      const store = await resolveAuthorizedStore(req, res, rawSlug, { mutating: true });
      if (!store) return;

      const result = await connectIntegrationForStore({
        prisma,
        store,
        providerKey: String(req.params.providerKey || ''),
        rawConfig: parsed.data.config,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error en POST /api/integrations/:providerKey/connect:', err);
      return res.status(500).json({ success: false, error: 'No se pudo conectar la integración.' });
    }
  });

  router.post('/api/integrations/:providerKey/disconnect', async (req, res) => {
    try {
      const parsed = integrationDisconnectRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Solicitud inválida.' });
      }
      const rawSlug =
        parsed.data.storeSlug || String(req.query.storeSlug || req.query.slug || '');
      const store = await resolveAuthorizedStore(req, res, rawSlug, { mutating: true });
      if (!store) return;

      const result = await disconnectIntegrationForStore({
        prisma,
        store,
        providerKey: String(req.params.providerKey || ''),
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error en POST /api/integrations/:providerKey/disconnect:', err);
      return res.status(500).json({ success: false, error: 'No se pudo desconectar la integración.' });
    }
  });

  router.post('/api/integrations/:providerKey/test', async (req, res) => {
    try {
      const rawSlug = String(req.body?.storeSlug || req.query.storeSlug || '');
      const store = await resolveAuthorizedStore(req, res, rawSlug, { mutating: false });
      if (!store) return;

      const result = await testIntegrationForStore({
        prisma,
        store,
        providerKey: String(req.params.providerKey || ''),
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error en POST /api/integrations/:providerKey/test:', err);
      return res.status(500).json({ success: false, error: 'Error probando la integración.' });
    }
  });

  router.get('/api/store/:slug/modules', async (req, res) => {
    try {
      const store = await resolveAuthorizedStore(req, res, String(req.params.slug || ''));
      if (!store) return;

      const data = await listStoreModulesWithSettings({ prisma, storeId: store.id });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, ...data });
    } catch (err: any) {
      console.error('Error en GET /api/store/:slug/modules:', err);
      return res.status(500).json({ success: false, error: 'Error al consultar módulos.' });
    }
  });

  router.put('/api/store/:slug/modules/:moduleKey', async (req, res) => {
    try {
      const store = await resolveAuthorizedStore(req, res, String(req.params.slug || ''), {
        mutating: true,
      });
      if (!store) return;

      const result = await updateStoreModuleConfigForStore({
        prisma,
        store,
        moduleKey: String(req.params.moduleKey || ''),
        rawBody: req.body,
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      console.error('Error en PUT /api/store/:slug/modules/:moduleKey:', err);
      return res.status(500).json({ success: false, error: 'No se pudo actualizar el módulo.' });
    }
  });

  return router;
}
