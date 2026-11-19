import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  listCajaCustomers,
  updateCajaSettings,
  upsertCajaCustomer,
} from './cajaService';
import {
  updateCajaSettingsRequestSchema,
  upsertCajaCustomerRequestSchema,
} from './cajaSchemas';

export interface CajaRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
}

export function createCajaRouter(deps: CajaRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
  } = deps;

  async function resolveStoreAndAuth(
    req: express.Request,
    res: express.Response,
    rawSlug: unknown,
    options: { checkSuspension?: boolean } = {}
  ) {
    if (!rawSlug) {
      res.status(400).json({ success: false, error: 'Falta storeSlug' });
      return null;
    }
    const cleanSlug = String(rawSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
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

  // CAJA POS: Guardar configuración compartida de campos del pedido ("Vale para todos en esta tienda")
  router.patch('/api/caja/settings', async (req, res) => {
    try {
      const parsed = updateCajaSettingsRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos para Caja' });
      }
      const { storeSlug, nombre, correo, observacion, cajaAskName, cajaAskEmail, cajaAskNote } =
        parsed.data;

      const ctx = await resolveStoreAndAuth(req, res, storeSlug, { checkSuspension: true });
      if (!ctx) return;

      const cajaFields = await updateCajaSettings(prisma, ctx.store.id, {
        nombre,
        correo,
        observacion,
        cajaAskName,
        cajaAskEmail,
        cajaAskNote,
      });

      return res.json({
        success: true,
        cajaFields,
      });
    } catch (err: any) {
      console.error('Error in PATCH /api/caja/settings:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al guardar campos de Caja' });
    }
  });

  // CAJA POS: Listar clientes persistidos de la tienda
  router.get('/api/caja/customers', async (req, res) => {
    try {
      const rawSlug = String(req.query.storeSlug || '');
      const ctx = await resolveStoreAndAuth(req, res, rawSlug);
      if (!ctx) return;

      const customers = await listCajaCustomers(prisma, ctx.store.id);

      return res.json({
        success: true,
        customers,
      });
    } catch (err: any) {
      console.error('Error in GET /api/caja/customers:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error cargando clientes' });
    }
  });

  // CAJA POS: Crear o actualizar cliente en la base de datos
  router.post('/api/caja/customers', async (req, res) => {
    try {
      const parsed = upsertCajaCustomerRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos de cliente' });
      }
      const { storeSlug, name, phone, countryCode, email, docType, docNumber, notes } =
        parsed.data;
      if (!storeSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });

      const cleanName = String(name || '').trim();
      const cleanPhone = String(phone || '').replace(/\D/g, '');
      if (!cleanName && !cleanPhone) {
        return res.status(400).json({
          success: false,
          error: 'Ingresa un nombre o teléfono para guardar el cliente.',
        });
      }

      const ctx = await resolveStoreAndAuth(req, res, storeSlug, { checkSuspension: true });
      if (!ctx) return;

      const result = await upsertCajaCustomer(prisma, ctx.store.id, {
        name,
        phone,
        countryCode,
        email,
        docType,
        docNumber,
        notes,
        actorLabel: ctx.auth.user?.email || ctx.auth.user?.id || 'Caja POS',
      });

      return res.status(result.isUpdate ? 200 : 201).json({
        success: true,
        customer: result.customer,
      });
    } catch (err: any) {
      console.error('Error in POST /api/caja/customers:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error guardando cliente' });
    }
  });

  return router;
}
