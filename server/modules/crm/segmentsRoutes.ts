import express from 'express';
import type { CrmRouteSharedContext } from './contactsRoutes';
import { createSegmentRequestSchema } from './crmSchemas';
import { deleteCrmSegment, saveCrmSegment } from './crmService';

export function createCrmSegmentsRoutes(shared: CrmRouteSharedContext) {
  const { prisma, resolveStoreAndAuth } = shared;
  const router = express.Router();

  // POST /api/contacts/segments
  router.post('/segments', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;
      const parsed = createSegmentRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await saveCrmSegment(prisma, ctx.store.id, bodyData);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.status(201).json({ success: true, segment: result.segment });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/segments:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error guardando segmento' });
    }
  });

  // DELETE /api/contacts/segments/:segId
  router.delete('/segments/:segId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;

      const result = await deleteCrmSegment(prisma, ctx.store.id, req.params.segId);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/segments/:segId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error eliminando segmento' });
    }
  });

  return router;
}
