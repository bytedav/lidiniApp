import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  listCajaCustomers,
  updateCajaSettings,
  upsertCajaCustomer,
} from './cajaService';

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

  // CAJA POS: Guardar configuración compartida de campos del pedido ("Vale para todos en esta tienda")
  router.patch('/api/caja/settings', async (req, res) => {
    try {
      const { storeSlug, nombre, correo, observacion, cajaAskName, cajaAskEmail, cajaAskNote } =
        req.body || {};
      if (!storeSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const cajaFields = await updateCajaSettings(prisma, store.id, {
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
      if (!rawSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const customers = await listCajaCustomers(prisma, store.id);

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
      const { storeSlug, name, phone, countryCode, email, docType, docNumber, notes } =
        req.body || {};
      if (!storeSlug) return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const cleanName = String(name || '').trim();
      const cleanPhone = String(phone || '').replace(/\D/g, '');
      if (!cleanName && !cleanPhone) {
        return res.status(400).json({
          success: false,
          error: 'Ingresa un nombre o teléfono para guardar el cliente.',
        });
      }

      const [store, auth] = await Promise.all([
        getCachedStoreSummary(cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await upsertCajaCustomer(prisma, store.id, {
        name,
        phone,
        countryCode,
        email,
        docType,
        docNumber,
        notes,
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
