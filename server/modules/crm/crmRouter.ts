import express, { Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { parseInternationalPhone } from './crmService';
import { createCrmContactsRoutes } from './contactsRoutes';
import { createCrmCustomFieldsRoutes } from './customFieldsRoutes';
import { createCrmSegmentsRoutes } from './segmentsRoutes';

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
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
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
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  publishStoreEvent?: (event: any) => void;
}

export function createCrmRouter(deps: CrmRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    publishStoreEvent,
  } = deps;
  const requireCrmManager = isStoreManagerOrAdmin || isStoreOwnerOrAdmin;

  const router = express.Router();

  async function resolveStoreAndAuth(
    req: Request,
    res: Response,
    options: { checkSuspension?: boolean; requireManager?: boolean } = {}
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
    const checkFn = options.requireManager ? requireCrmManager : isStoreOwnerOrAdmin;
    if (!checkFn(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: options.requireManager
          ? 'Acceso denegado: Solo propietarios o administradores pueden realizar esta acción en contactos'
          : 'Acceso denegado',
      });
      return null;
    }
    if (options.checkSuspension && !auth.isAdmin && isStoreAdminSuspended(store)) {
      res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      return null;
    }
    return { store, auth };
  }

  const shared = { prisma, resolveStoreAndAuth, publishStoreEvent };
  router.use(createCrmCustomFieldsRoutes(shared));
  router.use(createCrmSegmentsRoutes(shared));
  router.use(createCrmContactsRoutes(shared));

  return router;
}
