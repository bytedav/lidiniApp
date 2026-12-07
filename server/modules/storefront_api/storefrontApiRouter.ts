import express from 'express';
import type { PrismaClient } from '@prisma/client';
import {
  getAiStudioOriginCounterpart,
  normalizePublicIntegrationOrigin,
} from '../../../lib/publicOrigin';
import { bumpStoreEtagVersion } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { recordPublicStoreVisit } from '../reports';
import { normalizeAllowedOriginUrl } from '../store_settings';
import {
  oauthCustomerLoginSchema,
  oauthPasswordResetSendOtpSchema,
  oauthPasswordResetVerifySchema,
  oauthPkceBaseSchema,
  oauthRegisterSendOtpSchema,
  oauthRegisterVerifySchema,
  oauthTokenExchangeSchema,
  storefrontAddressCreateSchema,
  storefrontAddressPatchSchema,
  storefrontCheckoutPreviewSchema,
  storefrontCreateOrderSchema,
  storefrontCustomerLoginSchema,
  storefrontLogoutSchema,
  storefrontPasswordResetSendOtpSchema,
  storefrontPasswordResetVerifySchema,
  storefrontPatchMeSchema,
  storefrontRefreshSchema,
  storefrontRegisterSendOtpSchema,
  storefrontRegisterVerifySchema,
  storefrontVisitSchema,
} from './storefrontApiSchemas';
import {
  createCustomerAddressInRepo,
  createRequirePublishableKeyMiddleware,
  createServerAuthoritativeStorefrontOrder,
  deleteCustomerAddressInRepo,
  exchangeCustomerOAuthCode,
  getCustomerMe,
  getMyStoreOrderDetail,
  getPublicStoreOverviewForStorefront,
  getStorefrontCatalog,
  getStorefrontProductDetail,
  issueCustomerOAuthAuthorizationCode,
  listCustomerAddressesInRepo,
  listMyStoreOrders,
  loginStorefrontCustomerWithPassword,
  logoutCustomerSession,
  optionalCustomerAuth,
  patchCustomerMe,
  previewStorefrontCheckout,
  refreshCustomerSession,
  requireCustomerAuth,
  sendStorefrontPasswordResetOtp,
  sendStorefrontRegisterOtp,
  type StorefrontRequest,
  updateCustomerAddressInRepo,
  validateOAuthClientAndRedirectUri,
  verifyStorefrontPasswordResetOtp,
  verifyStorefrontRegisterOtp,
} from './storefrontApiService';
import { buildStorefrontSkillMarkdown } from './storefrontSkillTemplate';

export interface StorefrontApiRouterDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache?: (storeIdOrSlug?: string) => void;
  enforceIpRateLimit?: (
    limiter: any,
    req: express.Request,
    res: express.Response,
    bucket: string,
    message: string
  ) => boolean;
  publicVisitRateLimiter?: any;
}

function resolveRequestBaseUrl(req: express.Request): string {
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (rawHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) {
    return normalizePublicIntegrationOrigin(`${proto}://${rawHost}`);
  }
  const envUrl = String(process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim();
  if (envUrl) return normalizePublicIntegrationOrigin(envUrl);
  if (rawHost) return `${proto}://${rawHost}`;
  return 'https://app.lidini.com';
}

function isSelfPlatformOrigin(req: express.Request, requestOrigin: string): boolean {
  const normalized = normalizeAllowedOriginUrl(requestOrigin);
  if (!normalized) return false;
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  if (host) {
    const selfOrigin = normalizeAllowedOriginUrl(`${proto}://${host}`);
    const counterpart = getAiStudioOriginCounterpart(selfOrigin);
    if (
      (selfOrigin && selfOrigin === normalized) ||
      (counterpart && counterpart === normalized)
    ) {
      return true;
    }
  }
  const appOrigins = [process.env.APP_URL, process.env.PUBLIC_APP_URL]
    .flatMap((u) => {
      const norm = normalizeAllowedOriginUrl(u);
      const cp = getAiStudioOriginCounterpart(norm);
      return [norm, cp];
    })
    .filter((v): v is string => Boolean(v));
  return appOrigins.includes(normalized);
}

function applyOAuthCors(res: express.Response, origin: string) {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-lidini-key, Accept');
  res.setHeader('Access-Control-Max-Age', '600');
}

export function createStorefrontApiRouter(deps: StorefrontApiRouterDeps): express.Router {
  const {
    prisma,
    invalidateStoreLookupCache,
    enforceIpRateLimit,
    publicVisitRateLimiter,
  } = deps;
  const fallbackVisitLimiter =
    publicVisitRateLimiter || new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 60 });
  const router = express.Router();

  // 1) Skill oficial pública (para descargar o copiar en proyectos externos / IA builders)
  router.get('/api/storefront/skill.md', async (req, res) => {
    try {
      const storeQuery = String(req.query.store || '').trim().toLowerCase();
      const pkQuery = String(req.query.pk || '').trim();
      let storeInfo: { businessName: string; username: string; currency: string } | null = null;
      let resolvedPk = pkQuery.startsWith('pk_live_') ? pkQuery : '';

      if (storeQuery) {
        storeInfo = await prisma.store.findFirst({
          where: {
            deletedAt: null,
            OR: [{ username: storeQuery }, { id: storeQuery }],
          },
          select: {
            businessName: true,
            username: true,
            currency: true,
          },
        });
      }

      const md = buildStorefrontSkillMarkdown({
        baseUrl: resolveRequestBaseUrl(req),
        storeSlug: storeInfo?.username || storeQuery || null,
        storeName: storeInfo?.businessName || null,
        currency: storeInfo?.currency || 'PEN',
        publishableKey: resolvedPk || null,
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.type('text/markdown; charset=utf-8').send(md);
    } catch (err) {
      console.error('Error generando SKILL.md:', err);
      return res.status(500).json({ success: false, error: 'Error generando SKILL.md' });
    }
  });

  // 2) Endpoints de flujo OAuth 2.0 + PKCE ("Continuar con Lidini" en /oauth/authorize)
  router.options('/api/storefront/v1/oauth/token', (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin && normalizeAllowedOriginUrl(origin)) {
      applyOAuthCors(res, origin);
      return res.status(204).end();
    }
    return res.status(403).json({ success: false, error: 'Origen inválido para OAuth token.' });
  });

  router.get('/api/storefront/v1/oauth/client-info', async (req, res) => {
    try {
      const parsed = oauthPkceBaseSchema.safeParse({
        client_id: req.query.client_id,
        redirect_uri: req.query.redirect_uri,
        code_challenge: req.query.code_challenge,
        code_challenge_method: req.query.code_challenge_method || 'S256',
        state: typeof req.query.state === 'string' ? req.query.state : undefined,
        scope: typeof req.query.scope === 'string' ? req.query.scope : 'profile addresses orders',
      });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros OAuth PKCE inválidos.',
        });
      }

      const check = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!check.ok) {
        return res.status(check.status).json({ success: false, error: check.error });
      }

      return res.json({
        success: true,
        store: {
          id: check.store.id,
          username: check.store.username,
          businessName: check.store.businessName,
          logoUrl: check.store.logoUrl,
          currency: check.store.currency,
        },
        redirectOrigin: check.redirectOrigin,
        scope: parsed.data.scope,
      });
    } catch (err) {
      console.error('Error en OAuth client-info:', err);
      return res.status(500).json({ success: false, error: 'Error validando aplicación OAuth.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/login', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthCustomerLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const loginRes = await loginStorefrontCustomerWithPassword(prisma, {
        store: clientCheck.store,
        rawPhone: parsed.data.phone,
        password: parsed.data.password,
        req,
      });
      if (loginRes.status !== 200 || !loginRes.account) {
        return res.status(loginRes.status).json(loginRes.body);
      }

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: clientCheck.store.id,
        customerAccountId: loginRes.account.id,
        redirectUri: parsed.data.redirect_uri,
        codeChallenge: parsed.data.code_challenge,
        codeChallengeMethod: parsed.data.code_challenge_method,
        scope: parsed.data.scope,
        state: parsed.data.state,
      });

      return res.json({
        success: true,
        code: issued.code,
        state: parsed.data.state || null,
        redirectTo: issued.redirectTo,
      });
    } catch (err) {
      console.error('Error en OAuth login:', err);
      return res.status(500).json({ success: false, error: 'Error iniciando sesión.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/register-send', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthRegisterSendOtpSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const result = await sendStorefrontRegisterOtp(prisma, {
        store: clientCheck.store,
        rawPhone: parsed.data.phone,
        password: parsed.data.password,
        fullName: parsed.data.fullName,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en OAuth register-send:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/register-verify', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthRegisterVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const verifyRes = await verifyStorefrontRegisterOtp(prisma, {
        store: clientCheck.store,
        rawPhone: parsed.data.phone,
        code: parsed.data.code,
        req,
      });
      if (verifyRes.status !== 200 || !verifyRes.account) {
        return res.status(verifyRes.status).json(verifyRes.body);
      }

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: clientCheck.store.id,
        customerAccountId: verifyRes.account.id,
        redirectUri: parsed.data.redirect_uri,
        codeChallenge: parsed.data.code_challenge,
        codeChallengeMethod: parsed.data.code_challenge_method,
        scope: parsed.data.scope,
        state: parsed.data.state,
      });

      return res.json({
        success: true,
        code: issued.code,
        state: parsed.data.state || null,
        redirectTo: issued.redirectTo,
      });
    } catch (err) {
      console.error('Error en OAuth register-verify:', err);
      return res.status(500).json({ success: false, error: 'Error completando el registro.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/password-reset-send', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthPasswordResetSendOtpSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const result = await sendStorefrontPasswordResetOtp(prisma, {
        store: clientCheck.store,
        rawPhone: parsed.data.phone,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en OAuth password-reset-send:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/password-reset-verify', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthPasswordResetVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const resetRes = await verifyStorefrontPasswordResetOtp(prisma, {
        store: clientCheck.store,
        rawPhone: parsed.data.phone,
        code: parsed.data.code,
        newPassword: parsed.data.newPassword,
        req,
      });
      if (resetRes.status !== 200 || !resetRes.account) {
        return res.status(resetRes.status).json(resetRes.body);
      }

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: clientCheck.store.id,
        customerAccountId: resetRes.account.id,
        redirectUri: parsed.data.redirect_uri,
        codeChallenge: parsed.data.code_challenge,
        codeChallengeMethod: parsed.data.code_challenge_method,
        scope: parsed.data.scope,
        state: parsed.data.state,
      });

      return res.json({
        success: true,
        code: issued.code,
        state: parsed.data.state || null,
        redirectTo: issued.redirectTo,
      });
    } catch (err) {
      console.error('Error en OAuth password-reset-verify:', err);
      return res.status(500).json({ success: false, error: 'Error restableciendo la contraseña.' });
    }
  });

  router.post('/api/storefront/v1/oauth/token', async (req, res) => {
    try {
      const parsed = oauthTokenExchangeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Payload de token OAuth inválido.',
        });
      }

      const clientCheck = await validateOAuthClientAndRedirectUri(
        prisma,
        parsed.data.client_id,
        parsed.data.redirect_uri
      );
      if (!clientCheck.ok) {
        return res.status(clientCheck.status).json({ success: false, error: clientCheck.error });
      }

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin) {
        const normalizedOrigin = normalizeAllowedOriginUrl(origin);
        const counterpartOrigin = getAiStudioOriginCounterpart(normalizedOrigin);
        if (
          !normalizedOrigin ||
          (!isSelfPlatformOrigin(req, origin) &&
            !clientCheck.allowedOrigins.includes(normalizedOrigin) &&
            !(counterpartOrigin && clientCheck.allowedOrigins.includes(counterpartOrigin)))
        ) {
          return res.status(403).json({
            success: false,
            error: 'Origen no autorizado para intercambiar este código OAuth.',
          });
        }
        applyOAuthCors(res, origin);
      }

      const exchanged = await exchangeCustomerOAuthCode(prisma, {
        clientId: parsed.data.client_id,
        redirectUri: parsed.data.redirect_uri,
        code: parsed.data.code,
        codeVerifier: parsed.data.code_verifier,
        req,
      });
      return res.status(exchanged.status).json(exchanged.body);
    } catch (err) {
      console.error('Error en OAuth token exchange:', err);
      return res.status(500).json({ success: false, error: 'Error intercambiando código OAuth.' });
    }
  });

  // 3) Storefront API v1 protegida con pk_live_ + CORS estricto por llave
  const v1 = express.Router();
  v1.use(createRequirePublishableKeyMiddleware(prisma));

  v1.get('/store', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const store = await getPublicStoreOverviewForStorefront(prisma, req.storefrontStore);
      if (!store) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      return res.json({ success: true, store });
    } catch (err) {
      console.error('Error en GET /storefront/v1/store:', err);
      return res.status(500).json({ success: false, error: 'Error obteniendo configuración de tienda.' });
    }
  });

  v1.get('/products', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const brand = typeof req.query.brand === 'string' ? req.query.brand : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const featuredOnly = req.query.featured === 'true' || req.query.featured === '1';

      const data = await getStorefrontCatalog(prisma, req.storefrontStore.id, {
        category,
        brand,
        search,
        featuredOnly,
      });
      return res.json({ success: true, ...data });
    } catch (err) {
      console.error('Error en GET /storefront/v1/products:', err);
      return res.status(500).json({ success: false, error: 'Error listando productos.' });
    }
  });

  v1.get('/products/:id', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const product = await getStorefrontProductDetail(
        prisma,
        req.storefrontStore.id,
        String(req.params.id || '')
      );
      if (!product) {
        return res.status(404).json({ success: false, error: 'Producto no encontrado.' });
      }
      return res.json({ success: true, product });
    } catch (err) {
      console.error('Error en GET /storefront/v1/products/:id:', err);
      return res.status(500).json({ success: false, error: 'Error obteniendo producto.' });
    }
  });

  v1.post('/auth/login', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontCustomerLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Credenciales inválidas.',
        });
      }
      const result = await loginStorefrontCustomerWithPassword(prisma, {
        store: req.storefrontStore,
        rawPhone: parsed.data.phone,
        password: parsed.data.password,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/login:', err);
      return res.status(500).json({ success: false, error: 'No se pudo iniciar sesión.' });
    }
  });

  v1.post('/auth/register/send-otp', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontRegisterSendOtpSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.',
        });
      }
      const result = await sendStorefrontRegisterOtp(prisma, {
        store: req.storefrontStore,
        rawPhone: parsed.data.phone,
        password: parsed.data.password,
        fullName: parsed.data.fullName,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/register/send-otp:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  v1.post('/auth/register/verify', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontRegisterVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Código o número inválido.',
        });
      }
      const result = await verifyStorefrontRegisterOtp(prisma, {
        store: req.storefrontStore,
        rawPhone: parsed.data.phone,
        code: parsed.data.code,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/register/verify:', err);
      return res.status(500).json({ success: false, error: 'No se pudo verificar el código.' });
    }
  });

  v1.post('/auth/password-reset/send-otp', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontPasswordResetSendOtpSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Número inválido.',
        });
      }
      const result = await sendStorefrontPasswordResetOtp(prisma, {
        store: req.storefrontStore,
        rawPhone: parsed.data.phone,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/password-reset/send-otp:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  v1.post('/auth/password-reset/verify', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontPasswordResetVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos inválidos.',
        });
      }
      const result = await verifyStorefrontPasswordResetOtp(prisma, {
        store: req.storefrontStore,
        rawPhone: parsed.data.phone,
        code: parsed.data.code,
        newPassword: parsed.data.newPassword,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/password-reset/verify:', err);
      return res.status(500).json({ success: false, error: 'No se pudo restablecer la contraseña.' });
    }
  });

  v1.post('/auth/refresh', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontRefreshSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Refresh token requerido.',
        });
      }
      const result = await refreshCustomerSession(prisma, {
        store: req.storefrontStore,
        refreshToken: parsed.data.refreshToken,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/refresh:', err);
      return res.status(500).json({ success: false, error: 'No se pudo renovar la sesión.' });
    }
  });

  v1.post('/auth/logout', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontLogoutSchema.safeParse(req.body || {});
      const refreshToken = parsed.success ? parsed.data.refreshToken : undefined;
      const result = await logoutCustomerSession(prisma, req.storefrontStore.id, refreshToken);
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/logout:', err);
      return res.status(500).json({ success: false, error: 'Error cerrando sesión.' });
    }
  });

  v1.get('/me', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const customer = await getCustomerMe(prisma, req.storefrontCustomer);
      if (!customer) {
        return res.status(404).json({ success: false, error: 'Perfil de comprador no encontrado.' });
      }
      return res.json({ success: true, customer });
    } catch (err) {
      console.error('Error en GET /storefront/v1/me:', err);
      return res.status(500).json({ success: false, error: 'Error obteniendo perfil.' });
    }
  });

  v1.patch('/me', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const parsed = storefrontPatchMeSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de perfil inválidos.',
        });
      }
      const customer = await patchCustomerMe(prisma, req.storefrontCustomer, parsed.data);
      return res.json({ success: true, customer });
    } catch (err) {
      console.error('Error en PATCH /storefront/v1/me:', err);
      return res.status(500).json({ success: false, error: 'Error actualizando perfil.' });
    }
  });

  v1.get('/me/addresses', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const addresses = await listCustomerAddressesInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId
      );
      return res.json({ success: true, addresses });
    } catch (err) {
      console.error('Error en GET /storefront/v1/me/addresses:', err);
      return res.status(500).json({ success: false, error: 'Error listando direcciones.' });
    }
  });

  v1.post('/me/addresses', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const parsed = storefrontAddressCreateSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Dirección inválida.',
        });
      }
      const address = await createCustomerAddressInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId,
        parsed.data
      );
      return res.status(201).json({ success: true, address });
    } catch (err) {
      console.error('Error en POST /storefront/v1/me/addresses:', err);
      return res.status(500).json({ success: false, error: 'Error guardando dirección.' });
    }
  });

  v1.patch('/me/addresses/:id', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const parsed = storefrontAddressPatchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de dirección inválidos.',
        });
      }
      const updated = await updateCustomerAddressInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId,
        String(req.params.id || ''),
        parsed.data
      );
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Dirección no encontrada.' });
      }
      return res.json({ success: true, address: updated });
    } catch (err) {
      console.error('Error en PATCH /storefront/v1/me/addresses/:id:', err);
      return res.status(500).json({ success: false, error: 'Error actualizando dirección.' });
    }
  });

  v1.delete('/me/addresses/:id', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const deleted = await deleteCustomerAddressInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId,
        String(req.params.id || '')
      );
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Dirección no encontrada.' });
      }
      return res.json({ success: true });
    } catch (err) {
      console.error('Error en DELETE /storefront/v1/me/addresses/:id:', err);
      return res.status(500).json({ success: false, error: 'Error eliminando dirección.' });
    }
  });

  v1.get('/my-orders', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const rawLimit = Number(req.query.limit);
      const rawOffset = Number(req.query.offset);
      const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.floor(rawLimit))) : 20;
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;

      const orders = await listMyStoreOrders(prisma, req.storefrontCustomer, limit, offset);
      return res.json({ success: true, orders });
    } catch (err) {
      console.error('Error en GET /storefront/v1/my-orders:', err);
      return res.status(500).json({ success: false, error: 'Error consultando tus pedidos.' });
    }
  });

  v1.get('/my-orders/:orderId', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const order = await getMyStoreOrderDetail(
        prisma,
        req.storefrontCustomer,
        String(req.params.orderId || '')
      );
      if (!order) {
        return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
      }
      return res.json({ success: true, order });
    } catch (err) {
      console.error('Error en GET /storefront/v1/my-orders/:orderId:', err);
      return res.status(500).json({ success: false, error: 'Error obteniendo detalle de pedido.' });
    }
  });

  v1.post('/checkout/preview', optionalCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontCheckoutPreviewSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de carrito inválidos.',
        });
      }
      const result = await previewStorefrontCheckout(prisma, {
        store: req.storefrontStore,
        customerClaims: req.storefrontCustomer,
        body: parsed.data,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      return res.json({
        success: true,
        preview: result.preview,
      });
    } catch (err) {
      console.error('Error en POST /storefront/v1/checkout/preview:', err);
      return res.status(500).json({ success: false, error: 'Error cotizando carrito.' });
    }
  });

  v1.post('/orders', optionalCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontCreateOrderSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de pedido inválidos.',
        });
      }
      const result = await createServerAuthoritativeStorefrontOrder(prisma, {
        store: req.storefrontStore,
        customerClaims: req.storefrontCustomer,
        body: parsed.data,
        req,
      });
      if (!result.ok) {
        return res.status(result.httpStatus).json({ success: false, error: result.error });
      }
      bumpStoreEtagVersion(`orders:${req.storefrontStore.id}`);
      return res.status(201).json({
        success: true,
        order: result.order,
      });
    } catch (err) {
      console.error('Error en POST /storefront/v1/orders:', err);
      return res.status(500).json({ success: false, error: 'Error creando pedido.' });
    }
  });

  v1.post('/visits', async (req: StorefrontRequest, res) => {
    try {
      if (enforceIpRateLimit) {
        if (
          !enforceIpRateLimit(
            fallbackVisitLimiter,
            req,
            res,
            'storefront_visits',
            'Demasiadas solicitudes de visita.'
          )
        ) {
          return;
        }
      } else {
        const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        const clientIp = forwarded || req.socket?.remoteAddress || 'unknown';
        const check = fallbackVisitLimiter.check(`storefront_visits:${clientIp}`);
        if (!check.allowed) {
          res.setHeader('Retry-After', String(check.retryAfterSeconds));
          return res.status(429).json({
            success: false,
            error: 'Demasiadas solicitudes de visita.',
          });
        }
      }

      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }

      let rawBody: any = req.body;
      if (typeof rawBody === 'string') {
        try {
          rawBody = JSON.parse(rawBody);
        } catch {
          rawBody = {};
        }
      }

      const parsed = storefrontVisitSchema.safeParse(rawBody || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de visita inválidos.',
        });
      }

      let sessionKey = parsed.data.sessionKey ? parsed.data.sessionKey.trim().slice(0, 128) : '';
      if (!sessionKey) {
        const existingCookie =
          typeof req.cookies?.lidini_visit_sid === 'string'
            ? req.cookies.lidini_visit_sid.trim()
            : '';
        if (existingCookie) {
          sessionKey = existingCookie.slice(0, 128);
        } else {
          sessionKey = `sid_${globalThis.crypto.randomUUID()}`;
          const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
          res.cookie('lidini_visit_sid', sessionKey, {
            httpOnly: true,
            sameSite: isHttps ? 'none' : 'lax',
            secure: isHttps,
            path: '/',
          });
        }
      }

      const { recorded, id: visitId } = await recordPublicStoreVisit(
        prisma,
        req.storefrontStore.id,
        sessionKey
      );
      if (recorded) {
        invalidateStoreLookupCache?.(req.storefrontStore.id);
        publishStoreInvalidate(req.storefrontStore.id, ['visits']);
      }

      return res.status(visitId ? 201 : 200).json({
        success: true,
        recorded,
        id: visitId,
        sessionKey,
      });
    } catch (err) {
      console.error('Error en POST /storefront/v1/visits:', err);
      return res.status(500).json({ success: false, error: 'Error registrando visita.' });
    }
  });

  router.use('/api/storefront/v1', v1);
  return router;
}
