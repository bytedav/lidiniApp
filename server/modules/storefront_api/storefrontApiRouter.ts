import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { bumpStoreEtagVersion } from '../../core';
import {
  isDirectGoogleOAuthConfigured,
  startCustomerDirectGoogleOAuth,
} from '../auth/googleOAuthService';
import { normalizeAllowedOriginUrl } from '../store_settings';
import {
  oauthGoogleAuthorizeSchema,
  oauthGoogleStartSchema,
  oauthOtpSendSchema,
  oauthOtpVerifySchema,
  oauthPasskeyLoginOptionsSchema,
  oauthPasskeyLoginVerifySchema,
  oauthPasskeyRegisterOptionsSchema,
  oauthPasskeyRegisterVerifySchema,
  oauthPasswordLoginSchema,
  oauthPasswordRegisterSchema,
  oauthPkceBaseSchema,
  oauthTokenExchangeSchema,
  storefrontAddressCreateSchema,
  storefrontAddressPatchSchema,
  storefrontCreateOrderSchema,
  storefrontGoogleLoginSchema,
  storefrontLogoutSchema,
  storefrontOtpSendSchema,
  storefrontOtpVerifySchema,
  storefrontPasswordLoginSchema,
  storefrontPasswordRegisterSchema,
  storefrontPatchMeSchema,
  storefrontRefreshSchema,
  storefrontSetPasswordSchema,
} from './storefrontApiSchemas';
import {
  authenticateCustomerWithPassword,
  beginPasskeyAuthenticationForOAuth,
  beginPasskeyRegistration,
  countCustomerPasskeysInRepo,
  createCustomerAddressInRepo,
  createRequirePublishableKeyMiddleware,
  createServerAuthoritativeStorefrontOrder,
  deleteCustomerAddressInRepo,
  deleteCustomerPasskeyInRepo,
  exchangeCustomerOAuthCode,
  getCustomerMe,
  getMyStoreOrderDetail,
  getPublicStoreOverviewForStorefront,
  getStorefrontCatalog,
  getStorefrontProductDetail,
  issueCustomerOAuthAuthorizationCode,
  issueCustomerSessionTokens,
  issuePasskeySetupToken,
  listCustomerAddressesInRepo,
  listCustomerPasskeysInRepo,
  listMyStoreOrders,
  loginCustomerWithGoogleIdToken,
  logoutCustomerSession,
  optionalCustomerAuth,
  patchCustomerMe,
  refreshCustomerSession,
  registerCustomerAccountWithPassword,
  requireCustomerAuth,
  sendStorefrontOtp,
  setCustomerAccountPassword,
  type StorefrontRequest,
  updateCustomerAddressInRepo,
  validateOAuthClientAndRedirectUri,
  verifyPasskeyAuthenticationForOAuth,
  verifyPasskeyRegistration,
  verifyPasskeySetupToken,
  verifyStorefrontOtpAndLogin,
} from './storefrontApiService';
import { buildStorefrontSkillMarkdown } from './storefrontSkillTemplate';

export interface StorefrontApiRouterDeps {
  prisma: PrismaClient;
}

function resolveRequestBaseUrl(req: express.Request): string {
  const envUrl = String(process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  const host = req.get('host') || 'app.lidini.com';
  return `${proto}://${host}`;
}

function isSelfPlatformOrigin(req: express.Request, requestOrigin: string): boolean {
  const normalized = normalizeAllowedOriginUrl(requestOrigin);
  if (!normalized) return false;
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  if (host) {
    const selfOrigin = normalizeAllowedOriginUrl(`${proto}://${host}`);
    if (selfOrigin && selfOrigin === normalized) return true;
  }
  const appOrigins = [process.env.APP_URL, process.env.PUBLIC_APP_URL]
    .map((u) => normalizeAllowedOriginUrl(u))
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
  const { prisma } = deps;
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
        googleEnabled: isDirectGoogleOAuthConfigured(),
      });
    } catch (err) {
      console.error('Error en OAuth client-info:', err);
      return res.status(500).json({ success: false, error: 'Error validando aplicación OAuth.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/otp-send', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthOtpSendSchema.safeParse(req.body || {});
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

      const result = await sendStorefrontOtp(prisma, {
        store: clientCheck.store,
        channel: parsed.data.channel,
        rawDestination: parsed.data.destination,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en OAuth otp-send:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/otp-verify', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthOtpVerifySchema.safeParse(req.body || {});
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

      const verifyRes = await verifyStorefrontOtpAndLogin(prisma, {
        store: clientCheck.store,
        channel: parsed.data.channel,
        rawDestination: parsed.data.destination,
        code: parsed.data.code,
        fullName: parsed.data.fullName,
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
      console.error('Error en OAuth otp-verify:', err);
      return res.status(500).json({ success: false, error: 'Error autorizando la sesión.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/google', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthGoogleAuthorizeSchema.safeParse(req.body || {});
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

      const loginRes = await loginCustomerWithGoogleIdToken(prisma, {
        store: clientCheck.store,
        idToken: parsed.data.idToken,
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
      console.error('Error en OAuth google authorize:', err);
      return res.status(500).json({ success: false, error: 'Error autorizando con Google.' });
    }
  });

  // 2b) Reutilizar Google OAuth directo de Lidini desde /oauth/authorize (sin registrar dominios externos en Google)
  router.post('/api/storefront/v1/oauth/authorize/google/start', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthGoogleStartSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros OAuth inválidos.',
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

      const started = startCustomerDirectGoogleOAuth({
        req,
        customerOAuth: {
          storeId: clientCheck.store.id,
          clientId: parsed.data.client_id,
          redirectUri: parsed.data.redirect_uri,
          codeChallenge: parsed.data.code_challenge,
          codeChallengeMethod: parsed.data.code_challenge_method,
          scope: parsed.data.scope,
          state: parsed.data.state,
        },
      });
      if (!started.ok) {
        return res.status(started.status).json({ success: false, error: started.error });
      }
      return res.json({ success: true, authUrl: started.authUrl });
    } catch (err) {
      console.error('Error en OAuth google/start:', err);
      return res.status(500).json({ success: false, error: 'No se pudo iniciar sesión con Google.' });
    }
  });

  // 2c) Correo o teléfono + contraseña propia en /oauth/authorize
  router.post('/api/storefront/v1/oauth/authorize/password/register', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthPasswordRegisterSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.',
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

      const regRes = await registerCustomerAccountWithPassword(prisma, {
        store: clientCheck.store,
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        fullName: parsed.data.fullName,
        req,
      });
      if (regRes.status !== 201 || !regRes.account) {
        return res.status(regRes.status).json(regRes.body);
      }

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: clientCheck.store.id,
        customerAccountId: regRes.account.id,
        redirectUri: parsed.data.redirect_uri,
        codeChallenge: parsed.data.code_challenge,
        codeChallengeMethod: parsed.data.code_challenge_method,
        scope: parsed.data.scope,
        state: parsed.data.state,
      });

      const passkeySetupToken = issuePasskeySetupToken(regRes.account.id, clientCheck.store.id);
      return res.status(201).json({
        success: true,
        code: issued.code,
        state: parsed.data.state || null,
        redirectTo: issued.redirectTo,
        hasPasskey: false,
        passkeySetupToken,
      });
    } catch (err) {
      console.error('Error en OAuth password/register:', err);
      return res.status(500).json({ success: false, error: 'No se pudo crear la cuenta.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/password/login', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para autorización.' });
      }
      const parsed = oauthPasswordLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Credenciales inválidas.',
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

      const authRes = await authenticateCustomerWithPassword(prisma, {
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        req,
      });
      if (authRes.status !== 200 || !authRes.account) {
        return res.status(authRes.status).json(authRes.body);
      }

      const [issued, passkeyCount] = await Promise.all([
        issueCustomerOAuthAuthorizationCode(prisma, {
          storeId: clientCheck.store.id,
          customerAccountId: authRes.account.id,
          redirectUri: parsed.data.redirect_uri,
          codeChallenge: parsed.data.code_challenge,
          codeChallengeMethod: parsed.data.code_challenge_method,
          scope: parsed.data.scope,
          state: parsed.data.state,
        }),
        countCustomerPasskeysInRepo(prisma, authRes.account.id),
      ]);

      return res.json({
        success: true,
        code: issued.code,
        state: parsed.data.state || null,
        redirectTo: issued.redirectTo,
        hasPasskey: passkeyCount > 0,
        passkeySetupToken:
          passkeyCount === 0
            ? issuePasskeySetupToken(authRes.account.id, clientCheck.store.id)
            : undefined,
      });
    } catch (err) {
      console.error('Error en OAuth password/login:', err);
      return res.status(500).json({ success: false, error: 'No se pudo iniciar sesión.' });
    }
  });

  // 2d) Passkeys (WebAuthn / Face ID / Huella del dispositivo) en /oauth/authorize
  router.post('/api/storefront/v1/oauth/authorize/passkey/login-options', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para Passkey.' });
      }
      const parsed = oauthPasskeyLoginOptionsSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros OAuth inválidos.',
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

      const data = await beginPasskeyAuthenticationForOAuth(prisma, {
        storeId: clientCheck.store.id,
        identifier: parsed.data.identifier,
        req,
      });
      return res.json({ success: true, ...data });
    } catch (err) {
      console.error('Error en OAuth passkey/login-options:', err);
      return res.status(500).json({ success: false, error: 'No se pudo preparar el acceso con Passkey.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/passkey/login-verify', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para Passkey.' });
      }
      const parsed = oauthPasskeyLoginVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Respuesta Passkey inválida.',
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

      const verified = await verifyPasskeyAuthenticationForOAuth(prisma, {
        storeId: clientCheck.store.id,
        challengeId: parsed.data.challengeId,
        credential: parsed.data.credential,
        req,
      });
      if (!verified.ok) {
        return res.status(verified.status).json({ success: false, error: verified.error });
      }

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: clientCheck.store.id,
        customerAccountId: verified.account.id,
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
      console.error('Error en OAuth passkey/login-verify:', err);
      return res.status(500).json({ success: false, error: 'No se pudo verificar el Passkey.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/passkey/register-options', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para Passkey.' });
      }
      const parsed = oauthPasskeyRegisterOptionsSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Token de configuración requerido.' });
      }
      const setup = verifyPasskeySetupToken(parsed.data.passkeySetupToken);
      if (!setup) {
        return res.status(401).json({
          success: false,
          error: 'La sesión para activar Passkey expiró. Continúa a la tienda.',
        });
      }

      const data = await beginPasskeyRegistration(prisma, {
        customerAccountId: setup.customerAccountId,
        storeId: setup.storeId,
        req,
      });
      if (!data) {
        return res.status(404).json({ success: false, error: 'Cuenta no encontrada.' });
      }
      return res.json({ success: true, ...data });
    } catch (err) {
      console.error('Error en OAuth passkey/register-options:', err);
      return res.status(500).json({ success: false, error: 'No se pudo iniciar el registro de Passkey.' });
    }
  });

  router.post('/api/storefront/v1/oauth/authorize/passkey/register-verify', async (req, res) => {
    try {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && !isSelfPlatformOrigin(req, origin)) {
        return res.status(403).json({ success: false, error: 'Origen no permitido para Passkey.' });
      }
      const parsed = oauthPasskeyRegisterVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos de Passkey inválidos.' });
      }
      const setup = verifyPasskeySetupToken(parsed.data.passkeySetupToken);
      if (!setup) {
        return res.status(401).json({
          success: false,
          error: 'La sesión para activar Passkey expiró.',
        });
      }

      const result = await verifyPasskeyRegistration(prisma, {
        customerAccountId: setup.customerAccountId,
        storeId: setup.storeId,
        challengeId: parsed.data.challengeId,
        credential: parsed.data.credential,
        friendlyName: parsed.data.friendlyName,
      });
      if (!result.ok) {
        return res.status(result.status).json({ success: false, error: result.error });
      }
      return res.status(201).json({ success: true, passkey: result.passkey });
    } catch (err) {
      console.error('Error en OAuth passkey/register-verify:', err);
      return res.status(500).json({ success: false, error: 'No se pudo guardar el Passkey.' });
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
        if (
          !normalizedOrigin ||
          (!isSelfPlatformOrigin(req, origin) &&
            !clientCheck.allowedOrigins.includes(normalizedOrigin))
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
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const featuredOnly = req.query.featured === 'true' || req.query.featured === '1';

      const data = await getStorefrontCatalog(prisma, req.storefrontStore.id, {
        category,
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

  v1.post('/auth/otp/send', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontOtpSendSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Solicitud OTP inválida.',
        });
      }
      const result = await sendStorefrontOtp(prisma, {
        store: req.storefrontStore,
        channel: parsed.data.channel,
        rawDestination: parsed.data.destination,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/otp/send:', err);
      return res.status(500).json({ success: false, error: 'No se pudo enviar el código.' });
    }
  });

  v1.post('/auth/otp/verify', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontOtpVerifySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Código o destino inválido.',
        });
      }
      const result = await verifyStorefrontOtpAndLogin(prisma, {
        store: req.storefrontStore,
        channel: parsed.data.channel,
        rawDestination: parsed.data.destination,
        code: parsed.data.code,
        fullName: parsed.data.fullName,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/otp/verify:', err);
      return res.status(500).json({ success: false, error: 'No se pudo verificar el código.' });
    }
  });

  v1.post('/auth/password/register', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontPasswordRegisterSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.',
        });
      }
      const regRes = await registerCustomerAccountWithPassword(prisma, {
        store: req.storefrontStore,
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        fullName: parsed.data.fullName,
        req,
      });
      if (regRes.status !== 201 || !regRes.account) {
        return res.status(regRes.status).json(regRes.body);
      }
      const sessionPayload = await issueCustomerSessionTokens(prisma, {
        account: regRes.account,
        storeId: req.storefrontStore.id,
        fullNameHint: parsed.data.fullName,
        req,
      });
      return res.status(201).json({ success: true, ...sessionPayload });
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/password/register:', err);
      return res.status(500).json({ success: false, error: 'No se pudo crear la cuenta.' });
    }
  });

  v1.post('/auth/password/login', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontPasswordLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Credenciales inválidas.',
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
      const sessionPayload = await issueCustomerSessionTokens(prisma, {
        account: authRes.account,
        storeId: req.storefrontStore.id,
        req,
      });
      return res.json({ success: true, ...sessionPayload });
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/password/login:', err);
      return res.status(500).json({ success: false, error: 'No se pudo iniciar sesión.' });
    }
  });

  v1.post('/auth/password/set', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const parsed = storefrontSetPasswordSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Contraseña inválida.',
        });
      }
      const result = await setCustomerAccountPassword(prisma, {
        customerAccountId: req.storefrontCustomer.customerAccountId,
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/password/set:', err);
      return res.status(500).json({ success: false, error: 'No se pudo actualizar la contraseña.' });
    }
  });

  v1.post('/auth/google', async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontStore) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada.' });
      }
      const parsed = storefrontGoogleLoginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Token de Google inválido.',
        });
      }
      const result = await loginCustomerWithGoogleIdToken(prisma, {
        store: req.storefrontStore,
        idToken: parsed.data.idToken,
        req,
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Error en POST /storefront/v1/auth/google:', err);
      return res.status(500).json({ success: false, error: 'Error autenticando con Google.' });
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

  v1.get('/me/passkeys', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const passkeys = await listCustomerPasskeysInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId
      );
      return res.json({ success: true, passkeys });
    } catch (err) {
      console.error('Error en GET /storefront/v1/me/passkeys:', err);
      return res.status(500).json({ success: false, error: 'Error listando Passkeys.' });
    }
  });

  v1.delete('/me/passkeys/:id', requireCustomerAuth, async (req: StorefrontRequest, res) => {
    try {
      if (!req.storefrontCustomer) {
        return res.status(401).json({ success: false, error: 'No autenticado.' });
      }
      const deleted = await deleteCustomerPasskeyInRepo(
        prisma,
        req.storefrontCustomer.customerAccountId,
        String(req.params.id || '')
      );
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Passkey no encontrado.' });
      }
      return res.json({ success: true });
    } catch (err) {
      console.error('Error en DELETE /storefront/v1/me/passkeys/:id:', err);
      return res.status(500).json({ success: false, error: 'Error eliminando Passkey.' });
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

  router.use('/api/storefront/v1', v1);
  return router;
}
