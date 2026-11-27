import express from 'express';
import type { CrmRouteSharedContext } from './contactsRoutes';
import { createCustomFieldRequestSchema, patchCustomFieldRequestSchema } from './crmSchemas';
import { createCrmCustomField, deleteCrmCustomField, updateCrmCustomField } from './crmService';

export function createCrmCustomFieldsRoutes(shared: CrmRouteSharedContext) {
  const { prisma, resolveStoreAndAuth } = shared;
  const router = express.Router();

  // POST /api/contacts/columns
  router.post('/columns', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;
      const parsed = createCustomFieldRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await createCrmCustomField(prisma, ctx.store.id, bodyData);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.status(201).json({ success: true, column: result.column });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/columns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error creando columna' });
    }
  });

  // PATCH /api/contacts/columns/:colId
  router.patch('/columns/:colId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;
      const parsed = patchCustomFieldRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await updateCrmCustomField(prisma, ctx.store.id, req.params.colId, bodyData);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true, column: result.column });
    } catch (err: any) {
      console.error('Error in PATCH /api/contacts/columns/:colId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error actualizando columna' });
    }
  });

  // DELETE /api/contacts/columns/:colId
  router.delete('/columns/:colId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;

      const result = await deleteCrmCustomField(prisma, ctx.store.id, req.params.colId);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/columns/:colId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error eliminando columna' });
    }
  });

  return router;
}
