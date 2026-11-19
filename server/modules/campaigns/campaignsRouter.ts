import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  createCampaignRecord,
  createCampaignTemplate,
  deleteCampaignCustomColumn,
  deleteCampaignRecord,
  deleteCampaignTemplate,
  getCampaignsDashboardPayload,
  getTeamModulesState,
  sendCampaignNow,
  submitCampaignTemplateToMeta,
  syncCampaignTemplatesWithMeta,
  updateCampaignRecord,
  updateCampaignTemplate,
  updateTeamModulesState,
  upsertCampaignCustomColumn,
} from './campaignsService';

export interface CampaignsRouterDeps {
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

  // GET /api/campaigns/team-modules?storeSlug=...
  router.get('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const teamModules = await getTeamModulesState(prisma, ctx.store.id);
      return res.json({ success: true, teamModules });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tu equipo' });
    }
  });

  // PATCH /api/campaigns/team-modules
  router.patch('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const { sellerActive, showCampaignsModule, showMiWebModule } = req.body || {};

      const teamModules = await updateTeamModulesState(
        prisma,
        ctx.store.id,
        {
          ...(typeof sellerActive === 'boolean' ? { sellerActive } : {}),
          ...(typeof showCampaignsModule === 'boolean' ? { showCampaignsModule } : {}),
          ...(typeof showMiWebModule === 'boolean' ? { showMiWebModule } : {}),
        },
        ctx.auth.user?.email || ctx.auth.user?.id || 'owner'
      );

      return res.json({ success: true, teamModules });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/team-modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar Tu equipo' });
    }
  });

  // POST /api/campaigns/templates
  router.post('/templates', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const template = await createCampaignTemplate(prisma, ctx.store.id, req.body || {});
      return res.json({ success: true, template });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/templates:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear plantilla' });
    }
  });

  // PATCH /api/campaigns/templates/:id
  router.patch('/templates/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const template = await updateCampaignTemplate(prisma, ctx.store.id, templateId, req.body || {});
      if (!template) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }
      return res.json({ success: true, template });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/templates/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar plantilla' });
    }
  });

  // DELETE /api/campaigns/templates/:id
  router.delete('/templates/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const deleted = await deleteCampaignTemplate(prisma, ctx.store.id, templateId);
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar plantilla' });
    }
  });

  // POST /api/campaigns/templates/:id/submit-meta
  router.post('/templates/:id/submit-meta', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const result = await submitCampaignTemplateToMeta(prisma, ctx.store.id, templateId);
      if (result.kind === 'not_found') {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }
      if (result.kind === 'validation_error') {
        return res.status(400).json({
          success: false,
          error: result.errors[0] || 'Revisa los campos de la plantilla antes de enviar.',
          errors: result.errors,
        });
      }
      return res.json(result.payload);
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/templates/:id/submit-meta:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar a revisión de Meta' });
    }
  });

  // POST /api/campaigns/templates/sync-meta
  router.post('/templates/sync-meta', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;

      const result = await syncCampaignTemplatesWithMeta(prisma, ctx.store.id);
      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json(result.payload);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al sincronizar con Meta' });
    }
  });

  // POST /api/campaigns
  router.post('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaign = await createCampaignRecord(prisma, ctx.store.id, req.body || {});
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

      const campaignId = String(req.params.id || '');
      const campaign = await updateCampaignRecord(prisma, ctx.store.id, campaignId, req.body || {});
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

  // POST /api/campaigns/columns
  router.post('/columns', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const label = String(req.body?.label || '').trim();
      const tableScope = req.body?.tableScope === 'templates' ? 'templates' : 'campaigns';
      if (!label) {
        return res.status(400).json({ success: false, error: 'Ingresa un nombre para la columna.' });
      }

      const column = await upsertCampaignCustomColumn(prisma, ctx.store.id, label, tableScope);
      return res.json({ success: true, column });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear columna' });
    }
  });

  // DELETE /api/campaigns/columns/:id
  router.delete('/columns/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const colId = String(req.params.id || '');
      await deleteCampaignCustomColumn(prisma, ctx.store.id, colId);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar columna' });
    }
  });

  return router;
}
