import express, { Request, Response } from 'express';
import { PrismaClient, ContactOptInStatus } from '@prisma/client';
import { domainEventBus } from '../../core';
import {
  buildEnrichedContactPayload,
  normalizePhoneTail,
  parseInternationalPhone,
  resolveOrCreateTagsByNames,
  slugifyFieldKey,
  syncCustomerTagsToConversations,
} from './crmService';

export { parseInternationalPhone };

export interface CrmRouterDeps {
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
    balance?: any;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  publishStoreEvent?: (event: any) => void;
}

export function createCrmRouter(deps: CrmRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    publishStoreEvent,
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

  // GET /api/contacts
  router.get('/', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const payload = await buildEnrichedContactPayload(prisma, ctx.store.id);
      return res.json({ success: true, ...payload });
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
      const { phone, name, email, tags, country, language, optInStatus, optInSource } =
        req.body || {};

      const parsedPhone = parseInternationalPhone(phone);
      if (!parsedPhone.valid) {
        return res.status(400).json({ success: false, error: parsedPhone.error });
      }

      const existing = await prisma.storeCustomer.findFirst({
        where: {
          storeId: ctx.store.id,
          OR: [{ phone: parsedPhone.digits }, { phone: parsedPhone.e164 }],
        },
      });
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Ya existe un contacto registrado con este número de teléfono.',
        });
      }

      const tagNames = Array.isArray(tags)
        ? tags
        : typeof tags === 'string'
          ? tags.split(/[|,]/g).map((s) => s.trim())
          : [];
      const tagIds = await resolveOrCreateTagsByNames(prisma, ctx.store.id, tagNames);

      const nextOptIn: ContactOptInStatus =
        optInStatus === 'confirmado' || optInStatus === 'de_baja'
          ? optInStatus
          : 'sin_confirmar';
      const now = new Date();

      const created = await prisma.storeCustomer.create({
        data: {
          storeId: ctx.store.id,
          name: String(name || '').trim(),
          phone: parsedPhone.digits,
          countryCode: parsedPhone.countryCode,
          email: email ? String(email).trim() : null,
          country: country ? String(country).trim() : null,
          language: language ? String(language).trim() : null,
          channel: 'whatsapp',
          optInStatus: nextOptIn,
          optInSource: nextOptIn === 'confirmado' ? String(optInSource || 'formulario') : null,
          optInAt: nextOptIn === 'confirmado' ? now : null,
          lastActivityAt: now,
        },
      });

      if (tagIds.length > 0) {
        await prisma.storeCustomerTag.createMany({
          data: tagIds.map((tagId) => ({ customerId: created.id, tagId })),
          skipDuplicates: true,
        });
      }

      await prisma.storeCustomerEvent.create({
        data: {
          storeId: ctx.store.id,
          customerId: created.id,
          eventType: 'contacto_creado',
          title: 'Contacto creado',
          occurredAt: now,
        },
      });

      const convTail = normalizePhoneTail(parsedPhone.digits);
      if (convTail) {
        await prisma.chatbotConversation
          .updateMany({
            where: {
              storeId: ctx.store.id,
              customerId: null,
              OR: [
                { realPhone: { contains: convTail } },
                { customerPhone: { contains: convTail } },
              ],
            },
            data: { customerId: created.id },
          })
          .catch(() => {});
        await syncCustomerTagsToConversations(prisma, created.id, ctx.store.id, publishStoreEvent);
      }

      void domainEventBus.emit(
        'contact.updated',
        {
          storeId: ctx.store.id,
          customerId: created.id,
          changedFields: ['created', 'phone', 'name'],
          optInStatus: nextOptIn,
          source: 'crm',
          actor: 'Panel CRM',
          updatedAt: now.toISOString(),
        },
        'crm'
      );

      return res.status(201).json({ success: true, customerId: created.id });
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
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        return res.status(400).json({ success: false, error: 'No hay filas válidas para importar.' });
      }
      if (rows.length > 1000) {
        return res
          .status(400)
          .json({ success: false, error: 'Máximo 1000 contactos por importación.' });
      }

      let imported = 0;
      let updated = 0;
      const errors: Array<{ row: number; phone: string; error: string }> = [];

      const existingCustomers = await prisma.storeCustomer.findMany({
        where: { storeId: ctx.store.id },
        select: { id: true, phone: true, name: true, email: true, country: true, language: true },
      });
      const phoneMap = new Map<string, (typeof existingCustomers)[number]>();
      for (const c of existingCustomers) {
        const d = String(c.phone || '').replace(/\D/g, '');
        if (d) phoneMap.set(d, c);
      }

      const now = new Date();
      for (let idx = 0; idx < rows.length; idx += 1) {
        const r = rows[idx] || {};
        const parsed = parseInternationalPhone(String(r.phone || r.telefono || ''));
        if (!parsed.valid) {
          errors.push({
            row: idx + 1,
            phone: String(r.phone || r.telefono || ''),
            error: parsed.error || 'Teléfono inválido',
          });
          continue;
        }

        const cleanName = String(r.name || r.nombre || '').trim();
        const cleanEmail = String(r.email || r.correo || '').trim() || null;
        const cleanCountry = String(r.country || r.pais || '').trim() || null;
        const cleanLang = String(r.language || r.idioma || '').trim() || null;
        const rawTags = String(r.tags || r.etiquetas || '');
        const tagIds = await resolveOrCreateTagsByNames(
          prisma,
          ctx.store.id,
          rawTags
            .split(/[|,]/g)
            .map((s) => s.trim())
            .filter(Boolean)
        );

        const match = phoneMap.get(parsed.digits);
        let custId = '';
        if (match) {
          await prisma.storeCustomer.update({
            where: { id: match.id },
            data: {
              ...(cleanName && !match.name ? { name: cleanName } : {}),
              ...(cleanEmail && !match.email ? { email: cleanEmail } : {}),
              ...(cleanCountry && !match.country ? { country: cleanCountry } : {}),
              ...(cleanLang && !match.language ? { language: cleanLang } : {}),
            },
          });
          custId = match.id;
          updated += 1;
        } else {
          const created = await prisma.storeCustomer.create({
            data: {
              storeId: ctx.store.id,
              name: cleanName,
              phone: parsed.digits,
              countryCode: parsed.countryCode,
              email: cleanEmail,
              country: cleanCountry,
              language: cleanLang,
              optInStatus: 'sin_confirmar',
              lastActivityAt: now,
            },
          });
          custId = created.id;
          phoneMap.set(parsed.digits, {
            id: custId,
            phone: parsed.digits,
            name: cleanName,
            email: cleanEmail,
            country: cleanCountry,
            language: cleanLang,
          });
          await prisma.storeCustomerEvent
            .create({
              data: {
                storeId: ctx.store.id,
                customerId: custId,
                eventType: 'contacto_creado',
                title: 'Contacto creado',
                details: 'Importación CSV',
                occurredAt: now,
              },
            })
            .catch(() => {});
          imported += 1;
        }

        if (tagIds.length > 0 && custId) {
          await prisma.storeCustomerTag.createMany({
            data: tagIds.map((tagId) => ({ customerId: custId, tagId })),
            skipDuplicates: true,
          });
        }
      }

      return res.json({ success: true, imported, updated, skipped: errors.length, errors });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/import:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error importando contactos' });
    }
  });

  // PATCH /api/contacts/:id
  router.patch('/:id', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      const body = req.body || {};
      const data: any = {};
      const convPatch: any = {};
      const now = new Date();

      if ('name' in body) {
        data.name = String(body.name || '').trim().slice(0, 120);
        convPatch.customerName = data.name || null;
      }
      if ('email' in body) {
        data.email = body.email ? String(body.email).trim().slice(0, 160) : null;
        convPatch.contactEmail = data.email;
      }
      if ('country' in body) {
        data.country = body.country ? String(body.country).trim().slice(0, 100) : null;
        convPatch.contactCountry = data.country;
      }
      if ('language' in body) {
        data.language = body.language ? String(body.language).trim().slice(0, 80) : null;
        convPatch.contactLanguage = data.language;
      }
      if ('notes' in body) {
        data.notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;
      }
      if ('repurchaseCycleDays' in body) {
        const val = body.repurchaseCycleDays;
        data.repurchaseCycleDays =
          val === null || val === '' ? null : Math.max(1, Math.min(3650, Math.round(Number(val))));
      }

      let statusEvent: { eventType: string; title: string; details?: string } | null = null;
      if ('optInStatus' in body) {
        const nextStatus = body.optInStatus as ContactOptInStatus;
        if (
          nextStatus === 'confirmado' ||
          nextStatus === 'de_baja' ||
          nextStatus === 'sin_confirmar'
        ) {
          data.optInStatus = nextStatus;
          if (nextStatus === 'confirmado') {
            data.optInSource = String(body.optInSource || cust.optInSource || 'formulario');
            data.optInAt = now;
            convPatch.unsubscribed = false;
            convPatch.contactPermission = true;
            if (cust.optInStatus !== 'confirmado') {
              statusEvent = {
                eventType: 'permiso_otorgado',
                title: 'Permiso otorgado',
                details: data.optInSource,
              };
            }
          } else if (nextStatus === 'de_baja') {
            convPatch.unsubscribed = true;
            convPatch.contactPermission = false;
            if (cust.optInStatus !== 'de_baja') {
              statusEvent = {
                eventType: 'dado_de_baja',
                title: 'Dado de baja',
              };
            }
          } else {
            data.optInSource = null;
            data.optInAt = null;
            convPatch.unsubscribed = false;
            convPatch.contactPermission = true;
            if (cust.optInStatus !== 'sin_confirmar') {
              statusEvent = {
                eventType: 'permiso_sin_confirmar',
                title: 'Permiso sin confirmar',
              };
            }
          }
        }
      }

      if (Object.keys(data).length > 0) {
        await prisma.storeCustomer.update({
          where: { id: cust.id },
          data,
        });
      }

      if (statusEvent) {
        await prisma.storeCustomerEvent
          .create({
            data: {
              storeId: ctx.store.id,
              customerId: cust.id,
              eventType: statusEvent.eventType,
              title: statusEvent.title,
              details: statusEvent.details || null,
              occurredAt: now,
            },
          })
          .catch(() => {});
      }

      if (body.fieldValues && typeof body.fieldValues === 'object') {
        const storeFields = await prisma.contactCustomField.findMany({
          where: { storeId: ctx.store.id },
          select: { id: true },
        });
        const validFieldIds = new Set(storeFields.map((f) => f.id));
        for (const [fieldId, val] of Object.entries(body.fieldValues)) {
          if (!validFieldIds.has(fieldId)) continue;
          const cleanVal = String(val ?? '').trim().slice(0, 500);
          await prisma.storeCustomerFieldValue.upsert({
            where: { customerId_fieldId: { customerId: cust.id, fieldId } },
            create: { customerId: cust.id, fieldId, value: cleanVal },
            update: { value: cleanVal },
          });
        }
      }

      if (Object.keys(convPatch).length > 0) {
        const linkedConvs = await prisma.chatbotConversation.findMany({
          where: { storeId: ctx.store.id, customerId: cust.id },
          select: { id: true },
        });
        if (linkedConvs.length > 0) {
          await prisma.chatbotConversation.updateMany({
            where: { storeId: ctx.store.id, customerId: cust.id },
            data: convPatch,
          });
          for (const lc of linkedConvs) {
            publishStoreEvent?.({
              type: 'conversation:updated',
              storeId: ctx.store.id,
              conversationId: lc.id,
              patch: convPatch,
            });
          }
        }
      }

      const changedFields = Object.keys(data).concat(
        body.fieldValues && typeof body.fieldValues === 'object' ? ['fieldValues'] : []
      );
      if (changedFields.length > 0) {
        void domainEventBus.emit(
          'contact.updated',
          {
            storeId: ctx.store.id,
            customerId: cust.id,
            changedFields,
            optInStatus: data.optInStatus || cust.optInStatus,
            source: 'crm',
            actor: 'Panel CRM',
            updatedAt: now.toISOString(),
          },
          'crm'
        );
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
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      await prisma.storeCustomer.delete({ where: { id: cust.id } });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error eliminando contacto' });
    }
  });

  // POST /api/contacts/bulk
  router.post('/bulk', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const { customerIds, action, tagName, tagId } = req.body || {};
      const ids: string[] = Array.isArray(customerIds)
        ? customerIds.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Selecciona al menos un contacto.' });
      }

      const owned = await prisma.storeCustomer.findMany({
        where: { storeId: ctx.store.id, id: { in: ids } },
        select: { id: true },
      });
      const validIds = owned.map((c) => c.id);
      if (validIds.length === 0) {
        return res
          .status(404)
          .json({ success: false, error: 'No se encontraron contactos válidos.' });
      }

      const now = new Date();
      if (action === 'delete') {
        await prisma.storeCustomer.deleteMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
        });
      } else if (action === 'grant_optin') {
        await prisma.storeCustomer.updateMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
          data: { optInStatus: 'confirmado', optInSource: 'formulario', optInAt: now },
        });
        await prisma.chatbotConversation.updateMany({
          where: { storeId: ctx.store.id, customerId: { in: validIds } },
          data: { unsubscribed: false, contactPermission: true },
        });
      } else if (action === 'unsubscribe') {
        await prisma.storeCustomer.updateMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
          data: { optInStatus: 'de_baja' },
        });
        await prisma.chatbotConversation.updateMany({
          where: { storeId: ctx.store.id, customerId: { in: validIds } },
          data: { unsubscribed: true, contactPermission: false },
        });
      } else if (action === 'add_tag') {
        let resolvedTagId = tagId ? String(tagId).trim() : '';
        if (!resolvedTagId && tagName) {
          const [createdId] = await resolveOrCreateTagsByNames(prisma, ctx.store.id, [
            String(tagName),
          ]);
          resolvedTagId = createdId || '';
        }
        if (!resolvedTagId) {
          return res.status(400).json({ success: false, error: 'Etiqueta requerida.' });
        }
        await prisma.storeCustomerTag.createMany({
          data: validIds.map((customerId) => ({ customerId, tagId: resolvedTagId })),
          skipDuplicates: true,
        });
        await Promise.all(
          validIds.map((cid) =>
            syncCustomerTagsToConversations(prisma, cid, ctx.store.id, publishStoreEvent)
          )
        );
      } else if (action === 'remove_tag' && tagId) {
        await prisma.storeCustomerTag.deleteMany({
          where: { customerId: { in: validIds }, tagId: String(tagId) },
        });
        await Promise.all(
          validIds.map((cid) =>
            syncCustomerTagsToConversations(prisma, cid, ctx.store.id, publishStoreEvent)
          )
        );
      }

      return res.json({ success: true, affected: validIds.length });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/bulk:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error en acción masiva' });
    }
  });

  // POST /api/contacts/:id/tags
  router.post('/:id/tags', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      let targetTagId = req.body?.tagId ? String(req.body.tagId).trim() : '';
      const label = req.body?.label ? String(req.body.label).trim() : '';
      if (!targetTagId && label) {
        const [tid] = await resolveOrCreateTagsByNames(prisma, ctx.store.id, [label]);
        targetTagId = tid || '';
      }
      if (!targetTagId) {
        return res.status(400).json({ success: false, error: 'Falta etiqueta' });
      }

      const validTag = await prisma.chatbotTag.findFirst({
        where: { id: targetTagId, storeId: ctx.store.id },
      });
      if (!validTag) {
        return res.status(404).json({ success: false, error: 'Etiqueta no encontrada' });
      }

      await prisma.storeCustomerTag.upsert({
        where: { customerId_tagId: { customerId: cust.id, tagId: validTag.id } },
        create: { customerId: cust.id, tagId: validTag.id },
        update: {},
      });

      await syncCustomerTagsToConversations(prisma, cust.id, ctx.store.id, publishStoreEvent);
      return res.json({
        success: true,
        tag: {
          id: validTag.id,
          storeId: validTag.storeId,
          name: validTag.name,
          color: validTag.color,
        },
      });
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

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      await prisma.storeCustomerTag.deleteMany({
        where: { customerId: cust.id, tagId: req.params.tagId },
      });
      await syncCustomerTagsToConversations(prisma, cust.id, ctx.store.id, publishStoreEvent);
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id/tags/:tagId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error quitando etiqueta' });
    }
  });

  // POST /api/contacts/columns
  router.post('/columns', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const label = String(req.body?.label || '').trim().slice(0, 60);
      const fieldType = ['text', 'number', 'date'].includes(req.body?.fieldType)
        ? req.body.fieldType
        : 'text';
      if (!label) {
        return res.status(400).json({ success: false, error: 'Ingresa un nombre para la columna.' });
      }
      const key = slugifyFieldKey(label) || `campo_${Date.now()}`;
      const existing = await prisma.contactCustomField.findFirst({
        where: { storeId: ctx.store.id, key },
      });
      if (existing) {
        return res
          .status(409)
          .json({ success: false, error: 'Ya existe una columna con ese nombre.' });
      }

      const maxOrder = await prisma.contactCustomField.count({ where: { storeId: ctx.store.id } });
      const created = await prisma.contactCustomField.create({
        data: {
          storeId: ctx.store.id,
          key,
          label,
          fieldType,
          isVisible: true,
          sortOrder: maxOrder,
        },
      });
      return res.status(201).json({ success: true, column: created });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/columns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error creando columna' });
    }
  });

  // PATCH /api/contacts/columns/:colId
  router.patch('/columns/:colId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const col = await prisma.contactCustomField.findFirst({
        where: { id: req.params.colId, storeId: ctx.store.id },
      });
      if (!col) {
        return res.status(404).json({ success: false, error: 'Columna no encontrada' });
      }

      const data: any = {};
      if ('label' in (req.body || {})) {
        const lbl = String(req.body.label || '').trim().slice(0, 60);
        if (lbl) data.label = lbl;
      }
      if ('isVisible' in (req.body || {})) {
        data.isVisible = Boolean(req.body.isVisible);
      }
      if ('sortOrder' in (req.body || {})) {
        data.sortOrder = Number(req.body.sortOrder || 0);
      }

      const updated = await prisma.contactCustomField.update({
        where: { id: col.id },
        data,
      });
      return res.json({ success: true, column: updated });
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
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const col = await prisma.contactCustomField.findFirst({
        where: { id: req.params.colId, storeId: ctx.store.id },
      });
      if (!col) {
        return res.status(404).json({ success: false, error: 'Columna no encontrada' });
      }
      await prisma.contactCustomField.delete({ where: { id: col.id } });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/columns/:colId:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error eliminando columna' });
    }
  });

  // POST /api/contacts/segments
  router.post('/segments', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const name = String(req.body?.name || '').trim().slice(0, 80);
      const groupOperator = req.body?.groupOperator === 'OR' ? 'OR' : 'AND';
      const groups = Array.isArray(req.body?.groups) ? req.body.groups : [];
      if (!name) {
        return res.status(400).json({ success: false, error: 'Ingresa el nombre del segmento.' });
      }
      if (groups.length === 0) {
        return res.status(400).json({ success: false, error: 'Agrega al menos una condición.' });
      }

      const existing = await prisma.contactSegment.findFirst({
        where: { storeId: ctx.store.id, name },
      });
      if (existing) {
        await prisma.contactSegment.delete({ where: { id: existing.id } });
      }

      const created = await prisma.contactSegment.create({
        data: {
          storeId: ctx.store.id,
          name,
          groupOperator,
          groups: {
            create: groups.map((g: any, gIdx: number) => ({
              sortOrder: gIdx,
              logicOp: g.logicOp === 'OR' ? 'OR' : 'AND',
              conditions: {
                create: (Array.isArray(g.conditions) ? g.conditions : []).map(
                  (c: any, cIdx: number) => ({
                    fieldKey: String(c.fieldKey || 'name'),
                    operator: String(c.operator || 'contains'),
                    value: String(c.value ?? ''),
                    logicOp: c.logicOp === 'OR' ? 'OR' : 'AND',
                    sortOrder: cIdx,
                  })
                ),
              },
            })),
          },
        },
        include: {
          groups: {
            orderBy: { sortOrder: 'asc' },
            include: { conditions: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      });

      return res.status(201).json({ success: true, segment: created });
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
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const seg = await prisma.contactSegment.findFirst({
        where: { id: req.params.segId, storeId: ctx.store.id },
      });
      if (!seg) {
        return res.status(404).json({ success: false, error: 'Segmento no encontrado' });
      }
      await prisma.contactSegment.delete({ where: { id: seg.id } });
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
