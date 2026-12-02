import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { bumpStoreEtagVersion } from '../../core';
import type { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import {
  storefrontAddressCreateSchema,
  storefrontAddressPatchSchema,
  storefrontCheckoutQuoteSchema,
  storefrontCreateOrderSchema,
  storefrontPasswordLoginSchema,
  storefrontPasswordRegisterSchema,
  storefrontPatchMeSchema,
} from '../storefront_api/storefrontApiSchemas';
import {
  authenticateCustomerWithPassword,
  createCustomerAddressInRepo,
  createServerAuthoritativeStorefrontOrder,
  deleteCustomerAddressInRepo,
  getCustomerMe,
  getMyStoreOrderDetail,
  getPublicStoreOverviewForStorefront,
  getStorefrontCatalog,
  issueCustomerSessionTokens,
  listCustomerAddressesInRepo,
  listMyStoreOrders,
  logoutAllCustomerSessions,
  logoutCustomerSession,
  normalizePhoneE164,
  optionalCustomerAuth,
  patchCustomerMe,
  quoteStorefrontCheckout,
  refreshCustomerSession,
  registerCustomerAccountWithPassword,
  requireCustomerAuth,
  type StorefrontRequest,
  updateCustomerAddressInRepo,
} from '../storefront_api/storefrontApiService';

export interface PublicStorefrontRouterDeps {
  prisma: PrismaClient;
  publicOrderCreateRateLimiter?: SlidingWindowRateLimiter;
}

const REFRESH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function getRefreshCookieName(storeId: string): string {
  const safeId = String(storeId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20);
  return `lidini_crt_${safeId || 'store'}`;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.split(',').some((p) => p.trim() === 'https');
}

function setCustomerRefreshCookie(
  req: express.Request,
  res: express.Response,
  storeId: string,
  refreshToken: string
) {
  const isHttps = isHttpsRequest(req);
  const name = getRefreshCookieName(storeId);
  res.cookie(name, refreshToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
    path: '/',
  } as express.CookieOptions);
}

function clearCustomerRefreshCookie(
  req: express.Request,
  res: express.Response,
  storeId: string
) {
  const isHttps = isHttpsRequest(req);
  const name = getRefreshCookieName(storeId);
  res.clearCookie(name, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: '/',
  } as express.CookieOptions);
}

function passesSameOriginCookieGuard(req: express.Request): boolean {
  const xRequestedWith = String(req.headers['x-requested-with'] || '').trim();
  if (xRequestedWith === 'XMLHttpRequest') return true;
  const originHeader = String(req.headers.origin || '').trim();
  if (!originHeader) return false;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const requestHosts = [req.headers['x-forwarded-host'], req.get('host')]
      .flatMap((v) => (typeof v === 'string' ? v.split(',') : []))
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    return requestHosts.includes(originHost);
  } catch {
    return false;
  }
}

export function createPublicStorefrontRouter(deps: PublicStorefrontRouterDeps): express.Router {
  const { prisma, publicOrderCreateRateLimiter } = deps;
  const router = express.Router();

  const resolvePublicStore: express.RequestHandler = async (
    req: StorefrontRequest,
    res,
    next
  ) => {
    try {
      const rawSlug = String(req.params.slug || '').trim().toLowerCase();
      if (!rawSlug) {
        return res.status(400).json({ success: false, error: 'Tienda no especificada.' });
      }
      const store = await prisma.store.findFirst({
        where: {
          deletedAt: null,
          OR: [{ username: rawSlug }, { id: rawSlug }],
        },
        select: {
          id: true,
          username: true,
          userId: true,
          businessName: true,
          logoUrl: true,
          currency: true,
          country: true,
          isDisabled: true,
          moduleMayoristas: true,
        },
      });
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      if (store.isDisabled) {
        return res.status(403).json({
          success: false,
          error: 'Esta tienda se encuentra temporalmente inactiva.',
        });
      }
      req.storefrontStore = {
        id: store.id,
        username: store.username,
        userId: store.userId,
        businessName: store.businessName,
        logoUrl: store.logoUrl,
        currency: store.currency || 'PEN',
        country: store.country || 'Perú',
        isDisabled: store.isDisabled,
        moduleMayoristas: Boolean(store.moduleMayoristas),
      };
      next();
    } catch (err) {
      console.error('[PublicStorefront] Error resolviendo tienda:', err);
      return res.status(500).json({ success: false, error: 'Error cargando la tienda.' });
    }
  };

  router.use('/api/public/store/:slug', resolvePublicStore);

  // Store overview (store settings, shipping zones, payment config, promotions)
  router.get('/api/public/store/:slug/overview', async (req: StorefrontRequest, res) => {
    try {
      const store = await getPublicStoreOverviewForStorefront(prisma, req.storefrontStore!);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.json({ success: true, store });
    } catch (err) {
      console.error('[PublicStorefront] overview error:', err);
      return res.status(500).json({ success: false, error: 'Error cargando datos de la tienda.' });
    }
  });

  // Catalog (categories + active products)
  router.get('/api/public/store/:slug/catalog', async (req: StorefrontRequest, res) => {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const featuredOnly = req.query.featured === 'true' || req.query.featured === '1';
      const catalog = await getStorefrontCatalog(prisma, req.storefrontStore!.id, {
        category,
        search,
        featuredOnly,
      });
      return res.json({ success: true, ...catalog });
    } catch (err) {
      console.error('[PublicStorefront] catalog error:', err);
      return res.status(500).json({ success: false, error: 'Error cargando el catálogo.' });
    }
  });

  // Auth: Register
  router.post('/api/public/store/:slug/auth/register', async (req: StorefrontRequest, res) => {
    try {
      const parsed = storefrontPasswordRegisterSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.',
        });
      }
      const regRes = await registerCustomerAccountWithPassword(prisma, {
        store: req.storefrontStore!,
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        fullName: parsed.data.fullName,
        req,
      });
      if (regRes.status !== 201 || !regRes.account) {
        return res.status(regRes.status).json(regRes.body);
      }

      const session = await issueCustomerSessionTokens(prisma, {
        account: regRes.account,
        storeId: req.storefrontStore!.id,
        fullNameHint: parsed.data.fullName,
        req,
      });
      setCustomerRefreshCookie(req, res, req.storefrontStore!.id, session.refreshToken);

      return res.status(201).json({
        success: true,
        accessToken: session.accessToken,
        expiresIn: session.expiresIn,
        customer: session.customer,
      });
    } catch (err) {
      console.error('[PublicStorefront] auth/register error:', err);
      return res.status(500).json({ success: false, error: 'No se pudo completar el registro.' });
    }
  });

  // Auth: Login
  router.post('/api/public/store/:slug/auth/login', async (req: StorefrontRequest, res) => {
    try {
      const parsed = storefrontPasswordLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Ingresa tu correo/teléfono y contraseña.',
        });
      }
      const authRes = await authenticateCustomerWithPassword(prisma, {
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        req,
      });
      if (authRes.status !== 200 || !authRes.account) {
        return res.status(authRes.status).json(authRes.body);
      }

      const session = await issueCustomerSessionTokens(prisma, {
        account: authRes.account,
        storeId: req.storefrontStore!.id,
        req,
      });
      setCustomerRefreshCookie(req, res, req.storefrontStore!.id, session.refreshToken);

      return res.json({
        success: true,
        accessToken: session.accessToken,
        expiresIn: session.expiresIn,
        customer: session.customer,
      });
    } catch (err) {
      console.error('[PublicStorefront] auth/login error:', err);
      return res.status(500).json({ success: false, error: 'Error iniciando sesión.' });
    }
  });

  // Auth: Refresh from HttpOnly cookie
  router.post('/api/public/store/:slug/auth/refresh', async (req: StorefrontRequest, res) => {
    try {
      if (!passesSameOriginCookieGuard(req)) {
        return res.status(403).json({ success: false, error: 'Origen no autorizado.' });
      }
      const storeId = req.storefrontStore!.id;
      const cookieName = getRefreshCookieName(storeId);
      const rawRefresh = String((req.cookies || {})[cookieName] || '').trim();
      if (!rawRefresh) {
        return res.json({ success: false, authenticated: false });
      }

      const rotated = await refreshCustomerSession(prisma, {
        store: req.storefrontStore!,
        refreshToken: rawRefresh,
        req,
      });
      if (rotated.status !== 200 || !rotated.body?.refreshToken) {
        clearCustomerRefreshCookie(req, res, storeId);
        return res.json({ success: false, authenticated: false });
      }

      setCustomerRefreshCookie(req, res, storeId, rotated.body.refreshToken);
      return res.json({
        success: true,
        authenticated: true,
        accessToken: rotated.body.accessToken,
        expiresIn: rotated.body.expiresIn,
        customer: rotated.body.customer,
      });
    } catch (err) {
      console.error('[PublicStorefront] auth/refresh error:', err);
      return res.status(500).json({ success: false, error: 'Error renovando sesión.' });
    }
  });

  // Auth: Logout current device
  router.post('/api/public/store/:slug/auth/logout', async (req: StorefrontRequest, res) => {
    try {
      if (!passesSameOriginCookieGuard(req)) {
        return res.status(403).json({ success: false, error: 'Origen no autorizado.' });
      }
      const storeId = req.storefrontStore!.id;
      const cookieName = getRefreshCookieName(storeId);
      const rawRefresh = String((req.cookies || {})[cookieName] || '').trim();
      await logoutCustomerSession(prisma, storeId, rawRefresh || undefined);
      clearCustomerRefreshCookie(req, res, storeId);
      return res.json({ success: true });
    } catch (err) {
      console.error('[PublicStorefront] auth/logout error:', err);
      return res.status(500).json({ success: false, error: 'Error cerrando sesión.' });
    }
  });

  // Auth: Logout all devices
  router.post(
    '/api/public/store/:slug/auth/logout-all',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const result = await logoutAllCustomerSessions(prisma, req.storefrontCustomer!);
        clearCustomerRefreshCookie(req, res, req.storefrontStore!.id);
        return res.status(result.status).json(result.body);
      } catch (err) {
        console.error('[PublicStorefront] auth/logout-all error:', err);
        return res.status(500).json({ success: false, error: 'Error cerrando sesiones.' });
      }
    }
  );

  // Customer Profile
  router.get('/api/public/store/:slug/me', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      const profile = await getCustomerMe(prisma, req.storefrontCustomer!);
      if (!profile) {
        return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
      }
      return res.json({ success: true, customer: profile });
    } catch (err) {
      console.error('[PublicStorefront] GET /me error:', err);
      return res.status(500).json({ success: false, error: 'Error cargando perfil.' });
    }
  });

  router.patch('/api/public/store/:slug/me', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      const parsed = storefrontPatchMeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de perfil inválidos.',
        });
      }
      const patchData = { ...parsed.data };
      if (patchData.phone !== undefined) {
        const trimmedPhone = patchData.phone.trim();
        if (trimmedPhone) {
          const norm = normalizePhoneE164(trimmedPhone);
          if (!norm) {
            return res.status(400).json({
              success: false,
              error: 'Ingresa un número de teléfono válido con código de país (ej. +51999888777).',
            });
          }
          patchData.phone = norm;
        } else {
          patchData.phone = '';
        }
      }

      const customer = await patchCustomerMe(prisma, req.storefrontCustomer!, patchData);
      return res.json({ success: true, customer });
    } catch (err: any) {
      if (err?.code === 'EMAIL_IN_USE' || err?.code === 'PHONE_IN_USE') {
        return res.status(409).json({ success: false, error: err.message });
      }
      console.error('[PublicStorefront] PATCH /me error:', err);
      return res.status(500).json({ success: false, error: 'No se pudo actualizar el perfil.' });
    }
  });

  // Addresses CRUD
  router.get(
    '/api/public/store/:slug/me/addresses',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const addresses = await listCustomerAddressesInRepo(
          prisma,
          req.storefrontCustomer!.customerAccountId
        );
        return res.json({ success: true, addresses });
      } catch (err) {
        console.error('[PublicStorefront] GET /me/addresses error:', err);
        return res.status(500).json({ success: false, error: 'Error cargando direcciones.' });
      }
    }
  );

  router.post(
    '/api/public/store/:slug/me/addresses',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const parsed = storefrontAddressCreateSchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({
            success: false,
            error: parsed.error.issues[0]?.message || 'Datos de dirección inválidos.',
          });
        }
        const address = await createCustomerAddressInRepo(
          prisma,
          req.storefrontCustomer!.customerAccountId,
          parsed.data
        );
        return res.status(201).json({ success: true, address });
      } catch (err) {
        console.error('[PublicStorefront] POST /me/addresses error:', err);
        return res.status(500).json({ success: false, error: 'No se pudo guardar la dirección.' });
      }
    }
  );

  router.patch(
    '/api/public/store/:slug/me/addresses/:addressId',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const parsed = storefrontAddressPatchSchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({
            success: false,
            error: parsed.error.issues[0]?.message || 'Datos de dirección inválidos.',
          });
        }
        const address = await updateCustomerAddressInRepo(
          prisma,
          req.storefrontCustomer!.customerAccountId,
          String(req.params.addressId),
          parsed.data
        );
        if (!address) {
          return res.status(404).json({ success: false, error: 'Dirección no encontrada.' });
        }
        return res.json({ success: true, address });
      } catch (err) {
        console.error('[PublicStorefront] PATCH /me/addresses error:', err);
        return res.status(500).json({ success: false, error: 'No se pudo actualizar la dirección.' });
      }
    }
  );

  router.delete(
    '/api/public/store/:slug/me/addresses/:addressId',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const deleted = await deleteCustomerAddressInRepo(
          prisma,
          req.storefrontCustomer!.customerAccountId,
          String(req.params.addressId)
        );
        if (!deleted) {
          return res.status(404).json({ success: false, error: 'Dirección no encontrada.' });
        }
        return res.json({ success: true });
      } catch (err) {
        console.error('[PublicStorefront] DELETE /me/addresses error:', err);
        return res.status(500).json({ success: false, error: 'No se pudo eliminar la dirección.' });
      }
    }
  );

  // Customer Orders
  router.get(
    '/api/public/store/:slug/my-orders',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
        const offset = Math.max(0, Number(req.query.offset) || 0);
        const orders = await listMyStoreOrders(prisma, req.storefrontCustomer!, limit, offset);
        return res.json({ success: true, orders });
      } catch (err) {
        console.error('[PublicStorefront] GET /my-orders error:', err);
        return res.status(500).json({ success: false, error: 'Error cargando tus pedidos.' });
      }
    }
  );

  router.get(
    '/api/public/store/:slug/my-orders/:orderId',
    requireCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const order = await getMyStoreOrderDetail(
          prisma,
          req.storefrontCustomer!,
          String(req.params.orderId)
        );
        if (!order) {
          return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
        }
        return res.json({ success: true, order });
      } catch (err) {
        console.error('[PublicStorefront] GET /my-orders/:orderId error:', err);
        return res.status(500).json({ success: false, error: 'Error cargando el pedido.' });
      }
    }
  );

  // Checkout Quote (authoritative subtotal, wholesale, coupon, shipping)
  router.post(
    '/api/public/store/:slug/checkout/quote',
    optionalCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        const parsed = storefrontCheckoutQuoteSchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({
            success: false,
            error: parsed.error.issues[0]?.message || 'Carrito inválido para cotizar.',
          });
        }
        const quoteRes = await quoteStorefrontCheckout(prisma, {
          store: req.storefrontStore!,
          customerClaims: req.storefrontCustomer,
          body: parsed.data,
        });
        if (!quoteRes.ok) {
          return res.status(quoteRes.status).json({ success: false, error: quoteRes.error });
        }
        return res.json({ success: true, quote: quoteRes.quote });
      } catch (err) {
        console.error('[PublicStorefront] checkout/quote error:', err);
        return res.status(500).json({ success: false, error: 'Error calculando resumen del pedido.' });
      }
    }
  );

  // Authoritative Order Creation
  router.post(
    '/api/public/store/:slug/orders',
    optionalCustomerAuth,
    async (req: StorefrontRequest, res) => {
      try {
        if (publicOrderCreateRateLimiter) {
          const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
          const ip = forwarded || req.socket?.remoteAddress || 'unknown';
          const rateCheck = publicOrderCreateRateLimiter.check(`pub-order:${ip}`);
          if (!rateCheck.allowed) {
            res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
            return res.status(429).json({
              success: false,
              error: 'Demasiadas solicitudes. Intenta de nuevo en unos segundos.',
            });
          }
        }

        const parsed = storefrontCreateOrderSchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({
            success: false,
            error: parsed.error.issues[0]?.message || 'Datos del pedido inválidos.',
          });
        }

        const result = await createServerAuthoritativeStorefrontOrder(prisma, {
          store: req.storefrontStore!,
          customerClaims: req.storefrontCustomer,
          body: parsed.data,
          req,
        });

        if (!result.ok) {
          return res.status(result.httpStatus || 400).json({
            success: false,
            error: result.error,
          });
        }

        bumpStoreEtagVersion(`orders:${req.storefrontStore!.id}`);
        bumpStoreEtagVersion(`customers:${req.storefrontStore!.id}`);
        const latestPayment = Array.isArray((result.order as any)?.onlinePayments)
          ? (result.order as any).onlinePayments[0] || null
          : null;
        return res.status(201).json({
          success: true,
          order: result.order,
          checkoutUrl: latestPayment?.checkoutUrl || null,
          onlinePayment: latestPayment,
        });
      } catch (err) {
        console.error('[PublicStorefront] POST /orders error:', err);
        return res.status(500).json({
          success: false,
          error: 'No se pudo procesar el pedido. Intenta nuevamente.',
        });
      }
    }
  );

  return router;
}
