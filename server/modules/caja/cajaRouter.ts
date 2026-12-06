import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { updateCajaSettings } from './cajaService';
import { updateCajaSettingsRequestSchema } from './cajaSchemas';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';

export interface CajaRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary: (slugOrId: string) => Promise<{
    id: string;
    username: string;
    userId: string;
    isDisabled: boolean;
    disabledReason: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
}

export function createCajaRouter(deps: CajaRouterDeps): express.Router {
  const router = express.Router();
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateStoreLookupCache,
  } = deps;
  const requireCajaManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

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
    if (!requireCajaManager(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: 'Acceso denegado: Solo propietarios o administradores pueden modificar la configuración de Caja',
      });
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

      invalidateStoreLookupCache?.(ctx.store.id);
      invalidateStoreLookupCache?.(ctx.store.username);
      publishStoreInvalidate(ctx.store.id, ['workspace', 'settings', 'core']);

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

  return router;
}
