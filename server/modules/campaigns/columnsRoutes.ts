import express, { Request, Response } from 'express';
import { deleteCampaignCustomColumn, upsertCampaignCustomColumn } from './campaignsService';
import { createCampaignColumnRequestSchema } from './campaignsSchemas';
import type { CampaignsSharedContext } from './teamModulesRoutes';

export function createColumnsRoutes(shared: CampaignsSharedContext) {
  const { prisma, resolveStoreAndAuth } = shared;
  const router = express.Router();

  // POST /api/campaigns/columns
  router.post('/columns', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = createCampaignColumnRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de columna inválidos' });
      }

      const label = String(parsed.data.label || '').trim();
      const tableScope = parsed.data.tableScope === 'templates' ? 'templates' : 'campaigns';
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
