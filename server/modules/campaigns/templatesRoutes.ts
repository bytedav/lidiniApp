import express, { Request, Response } from 'express';
import {
  createCampaignTemplate,
  deleteCampaignTemplate,
  submitCampaignTemplateToMeta,
  syncCampaignTemplatesWithMeta,
  updateCampaignTemplate,
} from './campaignsService';
import {
  createCampaignTemplateRequestSchema,
  updateCampaignTemplateRequestSchema,
} from './campaignsSchemas';
import type { CampaignsSharedContext } from './teamModulesRoutes';

export function createTemplatesRoutes(shared: CampaignsSharedContext) {
  const { prisma, resolveStoreAndAuth } = shared;
  const router = express.Router();

  // POST /api/campaigns/templates
  router.post('/templates', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = createCampaignTemplateRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de plantilla inválidos' });
      }

      const template = await createCampaignTemplate(prisma, ctx.store.id, parsed.data);
      return res.json({ success: true, template });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/templates:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear plantilla' });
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

  // PATCH /api/campaigns/templates/:id
  router.patch('/templates/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = updateCampaignTemplateRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de plantilla inválidos' });
      }

      const templateId = String(req.params.id || '');
      const template = await updateCampaignTemplate(prisma, ctx.store.id, templateId, parsed.data);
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

  return router;
}
