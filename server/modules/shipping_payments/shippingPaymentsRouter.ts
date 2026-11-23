import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  mercadoPagoDisconnectSchema,
  mercadoPagoOAuthStartSchema,
  mercadoPagoStatusQuerySchema,
} from './shippingPaymentsSchemas';
import {
  disconnectMercadoPago,
  getMercadoPagoConnectionStatus,
  handleMercadoPagoOAuthCallback,
  MercadoPagoAuthError,
  startMercadoPagoOAuth,
} from './mercadoPagoService';

export interface ShippingPaymentsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slug: string) => Promise<{
    id: string;
    userId: string;
    username: string;
    businessName?: string;
    isDisabled?: boolean;
    disabledReason?: string | null;
    suspensionReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
}

async function authorizeStorePaymentOwner(
  deps: ShippingPaymentsRouterDeps,
  req: Request,
  res: Response,
  rawStoreSlug: string
) {
  const auth = await deps.getVerifiedAuth(req, res);
  if (!auth.authenticated || !auth.user) {
    res.status(401).json({ success: false, error: 'No autenticado o sesión expirada.' });
    return null;
  }

  const cleanSlug = String(rawStoreSlug || '').toLowerCase().trim();
  const store = await deps.getCachedStoreSummary(cleanSlug);
  if (!store) {
    res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
    return null;
  }

  if (!deps.isStoreOwnerOrAdmin(auth, store.userId)) {
    res.status(403).json({
      success: false,
      error: 'Acceso denegado: no tienes permisos para gestionar pagos de esta tienda.',
    });
    return null;
  }

  if (!auth.isAdmin && deps.isStoreAdminSuspended(store)) {
    res.status(403).json({
      success: false,
      error: 'Tu cuenta está suspendida por el administrador.',
    });
    return null;
  }

  return { auth, store };
}

export function createShippingPaymentsRouter(deps: ShippingPaymentsRouterDeps) {
  const router = express.Router();

  router.get('/api/payments/mercadopago/status', async (req: Request, res: Response) => {
    try {
      const parsed = mercadoPagoStatusQuerySchema.safeParse({
        storeSlug: req.query.storeSlug ?? req.query.slug ?? '',
      });
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'storeSlug es requerido.' });
      }

      const access = await authorizeStorePaymentOwner(deps, req, res, parsed.data.storeSlug);
      if (!access) return;

      const status = await getMercadoPagoConnectionStatus({
        prisma: deps.prisma,
        storeId: access.store.id,
        invalidateStoreLookupCache: deps.invalidateStoreLookupCache,
      });

      return res.status(200).json({ success: true, status });
    } catch (err: any) {
      console.error('[MP OAuth Status Error]', err?.message || err);
      return res.status(500).json({
        success: false,
        error: 'No se pudo consultar el estado de Mercado Pago.',
      });
    }
  });

  router.post('/api/payments/mercadopago/oauth/start', async (req: Request, res: Response) => {
    try {
      const parsed = mercadoPagoOAuthStartSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'storeSlug es requerido.' });
      }

      const access = await authorizeStorePaymentOwner(deps, req, res, parsed.data.storeSlug);
      if (!access) return;

      const actorUserId = String(access.auth.dbUser?.id || access.auth.user?.id || '');
      const result = await startMercadoPagoOAuth({
        prisma: deps.prisma,
        req,
        storeId: access.store.id,
        userId: actorUserId,
        clientOrigin: parsed.data.origin || null,
      });

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      if (err instanceof MercadoPagoAuthError) {
        return res.status(err.statusCode).json({
          success: false,
          code: err.code,
          error: err.message,
        });
      }
      console.error('[MP OAuth Start Error]', err?.message || err);
      return res.status(500).json({
        success: false,
        error: 'No se pudo iniciar la autorización con Mercado Pago.',
      });
    }
  });

  const handleOAuthCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const forwardedFor = String(req.headers['x-forwarded-for'] || '')
        .split(',')[0]
        .trim();
      const result = await handleMercadoPagoOAuthCallback({
        prisma: deps.prisma,
        code: typeof req.query.code === 'string' ? req.query.code : undefined,
        state: typeof req.query.state === 'string' ? req.query.state : undefined,
        error: typeof req.query.error === 'string' ? req.query.error : undefined,
        errorDescription:
          typeof req.query.error_description === 'string'
            ? req.query.error_description
            : undefined,
        clientIp: forwardedFor || req.ip || 'unknown',
        invalidateStoreLookupCache: deps.invalidateStoreLookupCache,
      });
      return res.status(result.status).type('html').send(result.html);
    } catch (err: any) {
      console.error('[MP OAuth Callback Error]', err?.message || err);
      return res
        .status(500)
        .type('html')
        .send(
          '<!DOCTYPE html><html lang="es"><body><p>Ocurrió un error interno al conectar Mercado Pago. Cierra esta ventana e intenta nuevamente.</p></body></html>'
        );
    }
  };

  router.get(
    ['/api/payments/mercadopago/oauth/callback', '/api/payments/mercadopago/oauth/callback/'],
    handleOAuthCallback
  );

  router.post('/api/payments/mercadopago/disconnect', async (req: Request, res: Response) => {
    try {
      const parsed = mercadoPagoDisconnectSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'storeSlug es requerido.' });
      }

      const access = await authorizeStorePaymentOwner(deps, req, res, parsed.data.storeSlug);
      if (!access) return;

      const status = await disconnectMercadoPago({
        prisma: deps.prisma,
        storeId: access.store.id,
        invalidateStoreLookupCache: deps.invalidateStoreLookupCache,
      });

      return res.status(200).json({ success: true, status });
    } catch (err: any) {
      console.error('[MP OAuth Disconnect Error]', err?.message || err);
      return res.status(500).json({
        success: false,
        error: 'No se pudo desconectar la cuenta de Mercado Pago.',
      });
    }
  });

  return router;
}
