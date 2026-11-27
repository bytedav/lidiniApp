import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
import {
  mercadoPagoCreatePaymentLinkSchema,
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
import {
  createMercadoPagoOrderPaymentLink,
  MercadoPagoOrderError,
} from './mercadoPagoOrdersService';
import { findOrderForOnlinePaymentLink } from './shippingPaymentsRepo';

export interface ShippingPaymentsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string; email?: string; role?: string } | null;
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
    suspensionReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: any[],
    extraAliases?: string[]
  ) => void;
}

async function authorizeStorePaymentOwner(
  deps: ShippingPaymentsRouterDeps,
  req: Request,
  res: Response,
  rawStoreSlug: string,
  options: { requireManager?: boolean } = {}
) {
  const cleanSlug = String(rawStoreSlug || '').toLowerCase().trim();
  const [auth, store] = await Promise.all([
    deps.getVerifiedAuth(req, res),
    cleanSlug ? deps.getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
  ]);
  if (!auth.authenticated || !auth.user) {
    res.status(401).json({ success: false, error: 'No autenticado o sesión expirada.' });
    return null;
  }

  if (!store) {
    res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
    return null;
  }

  const checkFn = options.requireManager
    ? deps.isStoreManagerOrAdmin || deps.isStoreOwnerOrAdmin
    : deps.isStoreOwnerOrAdmin;
  if (!checkFn(auth, store.userId, store.id)) {
    res.status(403).json({
      success: false,
      error: options.requireManager
        ? 'Acceso denegado: solo propietarios o administradores pueden configurar Mercado Pago.'
        : 'Acceso denegado: no tienes permisos para gestionar pagos de esta tienda.',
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

      return sendWithConditionalEtag(
        req,
        res,
        { success: true, status },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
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

      const access = await authorizeStorePaymentOwner(deps, req, res, parsed.data.storeSlug, {
        requireManager: true,
      });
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

      const access = await authorizeStorePaymentOwner(deps, req, res, parsed.data.storeSlug, {
        requireManager: true,
      });
      if (!access) return;

      const rawClientId = req.headers['x-lidini-client-id'];
      const originClientId =
        typeof rawClientId === 'string' && rawClientId.trim() ? rawClientId.trim().slice(0, 64) : null;

      const status = await disconnectMercadoPago({
        prisma: deps.prisma,
        storeId: access.store.id,
        storeUsername: access.store.username,
        originClientId,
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

  router.post('/api/payments/mercadopago/payment-link', async (req: Request, res: Response) => {
    try {
      const parsed = mercadoPagoCreatePaymentLinkSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'orderId es requerido.' });
      }

      const cleanSlug = parsed.data.storeSlug ? parsed.data.storeSlug.toLowerCase().trim() : '';
      const [auth, storeSummary, order] = await Promise.all([
        deps.getVerifiedAuth(req, res),
        cleanSlug ? deps.getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
        findOrderForOnlinePaymentLink(deps.prisma, parsed.data.orderId),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada.' });
      }

      let expectedStoreId: string | null = null;
      if (cleanSlug) {
        if (!storeSummary) {
          return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
        }
        if (!deps.isStoreOwnerOrAdmin(auth, storeSummary.userId, storeSummary.id)) {
          return res.status(403).json({
            success: false,
            error: 'Acceso denegado: no tienes permisos para gestionar pagos de esta tienda.',
          });
        }
        if (!auth.isAdmin && deps.isStoreAdminSuspended(storeSummary)) {
          return res.status(403).json({
            success: false,
            error: 'Tu cuenta está suspendida por el administrador.',
          });
        }
        expectedStoreId = storeSummary.id;
      }

      if (!order || !order.store || order.store.deletedAt) {
        return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
      }

      if (expectedStoreId && order.storeId !== expectedStoreId) {
        return res.status(404).json({
          success: false,
          error: 'El pedido no pertenece a la tienda seleccionada.',
        });
      }

      if (!deps.isStoreOwnerOrAdmin(auth, order.store.userId, order.storeId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: no tienes permisos para cobrar este pedido.',
        });
      }

      if (!auth.isAdmin && deps.isStoreAdminSuspended(order.store)) {
        return res.status(403).json({
          success: false,
          error: 'Tu cuenta está suspendida por el administrador.',
        });
      }

      const paymentLink = await createMercadoPagoOrderPaymentLink({
        prisma: deps.prisma,
        order,
        req,
        invalidateStoreLookupCache: deps.invalidateStoreLookupCache,
      });

      return res.status(200).json({
        success: true,
        payment: paymentLink,
      });
    } catch (err: any) {
      if (err instanceof MercadoPagoOrderError || err instanceof MercadoPagoAuthError) {
        return res.status(err.statusCode).json({
          success: false,
          code: err.code,
          error: err.message,
        });
      }
      console.error('[MP Payment Link Error]', err?.message || err);
      return res.status(500).json({
        success: false,
        error: 'No se pudo generar el link de pago en Mercado Pago.',
      });
    }
  });

  return router;
}
