import express, { Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
import {
  addContactTagRequestSchema,
  bulkContactsRequestSchema,
  createContactRequestSchema,
  importContactsRequestSchema,
  patchContactRequestSchema,
} from './crmSchemas';
import {
  addTagToCrmContact,
  buildEnrichedContactPayload,
  bulkCrmContactAction,
  createCrmContact,
  deleteCrmContact,
  importCrmContacts,
  patchCrmContact,
  removeTagFromCrmContact,
} from './crmService';

export interface CrmRouteSharedContext {
  prisma: PrismaClient;
  resolveStoreAndAuth: (
    req: Request,
    res: Response,
    options?: { checkSuspension?: boolean; requireManager?: boolean }
  ) => Promise<{ store: { id: string }; auth: any } | null>;
  publishStoreEvent?: (event: any) => void;
}

export function createCrmContactsRoutes(shared: CrmRouteSharedContext) {
  const { prisma, resolveStoreAndAuth, publishStoreEvent } = shared;
  const router = express.Router();

  // GET /api/contacts
  router.get('/', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const payload = await buildEnrichedContactPayload(prisma, ctx.store.id);
      return sendWithConditionalEtag(req, res, { success: true, ...payload });
    } catch (err: any) {
      console.error('Error in GET /api/contacts:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error cargando contactos' });
    }
  });

  // POST /api/contacts
  router.post('/', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const parsed = createContactRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await createCrmContact(prisma, {
        storeId: ctx.store.id,
        body: bodyData,
        publishStoreEvent,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.status(result.isUpdate ? 200 : 201).json({
        success: true,
        customerId: result.customerId,
        contact: result.contact,
        isUpdate: result.isUpdate,
      });
    } catch (err: any) {
      console.error('Error in POST /api/contacts:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error creando contacto' });
    }
  });

  // POST /api/contacts/import
  router.post('/import', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;
      const parsed = importContactsRequestSchema.safeParse(req.body || {});
      const rows = parsed.success && Array.isArray(parsed.data.rows) ? parsed.data.rows : [];

      const result = await importCrmContacts(prisma, ctx.store.id, rows);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({
        success: true,
        imported: result.imported,
        updated: result.updated,
        skipped: result.skipped,
        errors: result.errors,
      });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/import:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error importando contactos' });
    }
  });

  // POST /api/contacts/bulk
  router.post('/bulk', async (req, res) => {
    try {
      const rawAction = String(req.body?.action || '').trim().toLowerCase();
      const isDestructiveBulk = rawAction === 'delete' || rawAction === 'unsubscribe';
      const ctx = await resolveStoreAndAuth(req, res, {
        checkSuspension: true,
        requireManager: isDestructiveBulk,
      });
      if (!ctx) return;
      const parsed = bulkContactsRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await bulkCrmContactAction(prisma, {
        storeId: ctx.store.id,
        customerIds: Array.isArray(bodyData.customerIds) ? bodyData.customerIds : [],
        action: bodyData.action,
        tagName: bodyData.tagName,
        tagId: bodyData.tagId,
        publishStoreEvent,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true, affected: result.affected });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/bulk:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error en acción masiva' });
    }
  });

  // PATCH /api/contacts/:id
  router.patch('/:id', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const parsed = patchContactRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await patchCrmContact(prisma, {
        storeId: ctx.store.id,
        customerId: req.params.id,
        body: bodyData,
        publishStoreEvent,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in PATCH /api/contacts/:id:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error actualizando contacto' });
    }
  });

  // DELETE /api/contacts/:id
  router.delete('/:id', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true, requireManager: true });
      if (!ctx) return;

      const result = await deleteCrmContact(prisma, ctx.store.id, req.params.id);
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error eliminando contacto' });
    }
  });

  // POST /api/contacts/:id/tags
  router.post('/:id/tags', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const parsed = addContactTagRequestSchema.safeParse(req.body || {});
      const bodyData = parsed.success ? parsed.data : req.body || {};

      const result = await addTagToCrmContact(prisma, {
        storeId: ctx.store.id,
        customerId: req.params.id,
        tagId: bodyData.tagId,
        label: bodyData.label,
        publishStoreEvent,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true, tag: result.tag });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/:id/tags:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error agregando etiqueta' });
    }
  });

  // DELETE /api/contacts/:id/tags/:tagId
  router.delete('/:id/tags/:tagId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const result = await removeTagFromCrmContact(prisma, {
        storeId: ctx.store.id,
        customerId: req.params.id,
        tagId: req.params.tagId,
        publishStoreEvent,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id/tags/:tagId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error quitando etiqueta' });
    }
  });

  return router;
}
