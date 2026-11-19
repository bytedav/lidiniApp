import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  createCampaignRecord,
  deleteCampaignRecord,
  getCampaignsDashboardPayload,
  sendCampaignNow,
  updateCampaignRecord,
} from './campaignsService';
import { createCampaignRequestSchema, updateCampaignRequestSchema } from './campaignsSchemas';
import { createTeamModulesRoutes, type CampaignsSharedContext } from './teamModulesRoutes';
import { createTemplatesRoutes } from './templatesRoutes';
import { createColumnsRoutes } from './columnsRoutes';

export interface CampaignsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: Request,
    res: Response
  ) => Promise<{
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
}

export function createCampaignsRouter(deps: CampaignsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
  } = deps;

  const router = express.Router();

  async function resolveStoreAndAuth(
    req: Request,
    res: Response,
    options: { checkSuspension?: boolean } = {}
  ) {
    const rawSlug = String(req.query.storeSlug || req.body?.storeSlug || '').trim();
    if (!rawSlug) {
      res.status(400).json({ success: false, error: 'Falta storeSlug' });
      return null;
    }
    const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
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
    return { store, auth };
  }

  const shared: CampaignsSharedContext = { prisma, resolveStoreAndAuth };

  // Sub-routers específicos primero para no colisionar con /:id
  router.use(createTeamModulesRoutes(shared));
  router.use(createTemplatesRoutes(shared));
  router.use(createColumnsRoutes(shared));

  // GET /api/campaigns?storeSlug=...
  router.get('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;

      const payload = await getCampaignsDashboardPayload(prisma, ctx.store.id);
      return res.json({ success: true, ...payload });
    } catch (err: any) {
      console.error('Error in GET /api/campaigns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar campañas' });
    }
  });

  // POST /api/campaigns
  router.post('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = createCampaignRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de campaña inválidos' });
      }

      const campaign = await createCampaignRecord(prisma, ctx.store.id, parsed.data);
      return res.json({ success: true, campaign });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear campaña' });
    }
  });

  // PATCH /api/campaigns/:id
  router.patch('/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = updateCampaignRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de campaña inválidos' });
      }

      const campaignId = String(req.params.id || '');
      const campaign = await updateCampaignRecord(prisma, ctx.store.id, campaignId, parsed.data);
      if (!campaign) {
        return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      }
      return res.json({ success: true, campaign });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar campaña' });
    }
  });

  // DELETE /api/campaigns/:id
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaignId = String(req.params.id || '');
      const result = await deleteCampaignRecord(prisma, ctx.store.id, campaignId);
      if (result === 'not_found') {
        return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      }
      if (result === 'shalom_protected') {
        return res.status(400).json({
          success: false,
          error: 'Esta automatización es parte de la integración Shalom; puedes apagarla desde Abrir.',
        });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar campaña' });
    }
  });

  // POST /api/campaigns/:id/send
  router.post('/:id/send', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaignId = String(req.params.id || '');
      const result = await sendCampaignNow(prisma, ctx.store, campaignId);
      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json({ success: true, campaign: result.campaign });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/:id/send:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar campaña' });
    }
  });

  return router;
}
