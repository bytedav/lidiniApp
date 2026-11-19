import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { connectOrDisconnectShalom } from './shippingPaymentsService';
import { shalomIntegrationRequestSchema } from './shippingPaymentsSchemas';

export interface ShippingPaymentsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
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
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
}

export function createShippingPaymentsRouter(deps: ShippingPaymentsRouterDeps) {
  const { prisma, getVerifiedAuth, getCachedStoreSummary, isStoreOwnerOrAdmin } = deps;
  const router = express.Router();

  // Integración Shalom Pro (Conectar / Desconectar)
  router.post('/api/store/integrations/shalom', async (req: Request, res: Response) => {
    try {
      const parsed = shalomIntegrationRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos para Shalom Pro' });
      }
      const { storeSlug, action, accountUser, password, originAgency } = parsed.data;
      if (!storeSlug) {
        return res.status(400).json({ success: false, error: 'Falta storeSlug' });
      }
      const cleanSlug = String(storeSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
      const [store, auth] = await Promise.all([
        getCachedStoreSummary(cleanSlug),
        getVerifiedAuth(req, res),
      ]);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!isStoreOwnerOrAdmin(auth, store.userId)) {
        return res.status(403).json({ success: false, error: 'Acceso denegado' });
      }

      const result = await connectOrDisconnectShalom(prisma, store.id, {
        action,
        accountUser,
        password,
        originAgency,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json({ success: true, integration: result.integration });
    } catch (err: any) {
      console.error('Error in /api/store/integrations/shalom:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error conectando con Shalom Pro' });
    }
  });

  return router;
}
