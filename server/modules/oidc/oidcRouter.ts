import crypto from 'node:crypto';
import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { FIRST_PARTY_CLIENTS, getEnvUrls, parseHostHeader } from '../../../lib/hostConfig';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { createExpressSupabaseClient, invalidateUserCache, primeUserCache } from '../auth/authService';
import { confirmAuthUserEmailById, upsertDbUserSafe } from '../auth/authRepo';
import { listManageableStoresForUserInRepo } from '../mcp/mcpRepo';
import {
  generateRandomToken,
  openSignedEnvelope,
  sealSignedEnvelope,
  verifyRs256Jwt,
  verifyTotpCode,
  decryptOidcSecret,
} from './oidcCrypto';
import {
  ADMIN_REAUTH_MAX_AGE_SECONDS,
  ADMIN_SESSION_COOKIE,
  APP_SESSION_COOKIE,
  IDP_SESSION_COOKIE,
  IDP_SESSION_TTL_MS,
  OIDC_TX_COOKIE,
  authenticateOAuthClient,
  buildLocalOidcSessionCookieValue,
  clearHostOnlyCookie,
  createAuthorizeCodeForSession,
  createDynamicOAuthClientInRepo,
  createIdpSessionInRepo,
  ensureFirstPartyClientsInRepo,
  exchangeCodeGrant,
  exchangeRefreshGrant,
  findActiveConsentInRepo,
  findOAuthClientByIdInRepo,
  findUserIdentityByIdInRepo,
  generateMfaEnrollmentBundle,
  getActiveIdpContext,
  getDiscoveryMetadata,
  getJwksDocument,
  getOidcIssuer,
  getProtectedResourceMetadata,
  getRequestClientIp,
  getRequestOrigin,
  hashOidcToken,
  insertOAuthAuditLogInRepo,
  isAdminSessionReauthFresh,
  isScopeRequiringStore,
  listUserConsentsInRepo,
  listUserIdpSessionsInRepo,
  normalizeRequestedScopes,
  openOidcTxCookie,
  parseHostGroupFromReq,
  readLocalOidcSessionFromReq,
  resolveIdpSessionTokenFromReq,
  resolvePlatformUrlsForRequest,
  revokeIdpSessionByIdInRepo,
  revokeIdpSessionByTokenInRepo,
  revokeSingleOAuthTokenInRepo,
  revokeUserConsentInRepo,
  sealOidcTxCookie,
  setHostOnlyCookie,
  updateUserMfaInRepo,
  upsertConsentInRepo,
  validateExactClientRedirectUri,
  validateRedirectToWhitelist,
  verifyAndActivateUserTotp,
  verifyOidcBearerToken,
} from './oidcService';
import { getOrCreateSigningKeysInRepo } from './oidcRepo';

export interface OidcRouterDeps {
  prisma: PrismaClient;
}

const idpAuthRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});

const oauthTokenIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 60,
});

const oauthTokenClientRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 90,
});

const oauthRegisterIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 20,
});

const signinSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(255),
  totpCode: z.string().max(12).optional(),
  redirect_to: z.string().max(2048).optional(),
});

const signinMfaSchema = z.object({
  challengeToken: z.string().min(10).max(2048),
  totpCode: z.string().min(6).max(12),
});

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(255),
  password: z.string().min(8).max(255),
  redirect_to: z.string().max(2048).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email().max(255),
});

const resetPasswordSchema = z.object({
  accessToken: z.string().min(10).max(4096),
  newPassword: z.string().min(8).max(255),
});

const verifyEmailSchema = z.object({
  tokenHash: z.string().min(6).max(512).optional(),
  token: z.string().min(6).max(512).optional(),
  email: z.string().email().max(255).optional(),
  type: z.enum(['signup', 'email', 'magiclink', 'recovery', 'email_change']).optional(),
});

const mfaCodeSchema = z.object({
  code: z.string().min(6).max(12),
});

const authorizeDecisionSchema = z.object({
  action: z.enum(['approve', 'deny']),
  client_id: z.string().min(1).max(512),
  redirect_uri: z.string().url().max(2048),
  code_challenge: z.string().min(43).max(256),
  code_challenge_method: z.literal('S256').default('S256'),
  state: z.string().max(512).optional(),
  nonce: z.string().max(512).optional(),
  scope: z.string().max(1024).optional(),
  resource: z.string().max(1024).optional(),
  acr_values: z.string().max(256).optional(),
  storeId: z.string().max(128).optional(),
});

const registerClientSchema = z.object({
  client_name: z.string().min(1).max(120).optional(),
  logo_uri: z.string().url().max(1024).optional(),
  redirect_uris: z.array(z.string().min(1).max(2048)).min(1).max(20),
  post_logout_redirect_uris: z.array(z.string().min(1).max(2048)).max(20).optional(),
  grant_types: z.array(z.string().max(64)).optional(),
  response_types: z.array(z.string().max(64)).optional(),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_post', 'client_secret_basic']).optional(),
  scope: z.string().max(1024).optional(),
});

const tokenRequestSchema = z.object({
  grant_type: z.enum(['authorization_code', 'refresh_token']),
  code: z.string().max(2048).optional(),
  redirect_uri: z.string().max(2048).optional(),
  code_verifier: z.string().max(256).optional(),
  refresh_token: z.string().max(2048).optional(),
  client_id: z.string().max(512).optional(),
  client_secret: z.string().max(512).optional(),
  resource: z.string().max(1024).optional(),
});

const revokeRequestSchema = z.object({
  token: z.string().min(1).max(4096),
  token_type_hint: z.enum(['access_token', 'refresh_token']).optional(),
});

function parseBasicAuth(req: express.Request): { clientId?: string; clientSecret?: string } {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.toLowerCase().startsWith('basic ')) return {};
  try {
    const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return {};
  }
}

function isOriginInCorsWhitelist(req: express.Request, originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  const normalizedOrigin = parsedOrigin.origin.toLowerCase();
  const urls = getEnvUrls(getRequestOrigin(req));
  const builtinAllowed = new Set(
    [urls.accountsUrl, urls.appUrl, urls.adminUrl, urls.apiUrl]
      .map((u) => {
        try {
          return new URL(u).origin.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  if (builtinAllowed.has(normalizedOrigin)) return true;

  const envList = String(process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);
  if (envList.includes(normalizedOrigin)) return true;

  const host = parsedOrigin.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.localhost') ||
    host === 'lidini.com' ||
    host.endsWith('.lidini.com') ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio.dev')
  ) {
    return true;
  }
  return false;
}

function applyApiOAuthCors(req: express.Request, res: express.Response): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return true;
  if (!isOriginInCorsWhitelist(req, origin)) {
    return false;
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, X-Requested-With'
  );
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

function isSafeRedirectUriForDcr(rawUri: string): string | null {
  try {
    const u = new URL(rawUri.trim());
    if (u.hash || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    const isLoopback = h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && isLoopback)) {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function createOidcRouter(deps: OidcRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();

  // Garantiza clientes de primera parte sembrados en repo/memoria al iniciar
  void ensureFirstPartyClientsInRepo(prisma).catch(() => {});

  // ---------------------------------------------------------------------------
  // 1. OIDC Discovery (accounts.lidini.com/.well-known/openid-configuration)
  // ---------------------------------------------------------------------------
  router.options('/.well-known/openid-configuration', (req, res) => {
    applyApiOAuthCors(req, res);
    return res.status(204).end();
  });

  router.get('/.well-known/openid-configuration', (req, res) => {
    const hostCtx = parseHostGroupFromReq(req);
    if (hostCtx.group !== 'accounts' && hostCtx.group !== 'api' && hostCtx.group !== 'preview') {
      return res.status(404).json({ error: 'not_found' });
    }
    applyApiOAuthCors(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.json(getDiscoveryMetadata(req));
  });

  // ---------------------------------------------------------------------------
  // 2. OAuth 2.1 Technical Endpoints (api.lidini.com/oauth/* -> /api/oauth/*)
  // ---------------------------------------------------------------------------
  const oauthTechCorsPaths = [
    '/api/oauth/jwks',
    '/api/oauth/token',
    '/api/oauth/userinfo',
    '/api/oauth/register',
    '/api/oauth/revoke',
  ];

  router.options(oauthTechCorsPaths, (req, res) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    return res.status(204).end();
  });

  router.get('/api/oauth/jwks', async (req, res) => {
    applyApiOAuthCors(req, res);
    res.setHeader('Cache-Control', 'public, max-age=300');
    const jwks = await getJwksDocument(prisma);
    return res.json(jwks);
  });

  router.post('/api/oauth/register', async (req, res) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');

    const ip = getRequestClientIp(req);
    const rl = oauthRegisterIpRateLimiter.check(`oidc-dcr:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ error: 'too_many_requests' });
    }

    const parsed = registerClientSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_client_metadata',
        error_description: parsed.error.issues[0]?.message || 'Metadatos de cliente inválidos.',
      });
    }

    const normalizedUris: string[] = [];
    for (const raw of parsed.data.redirect_uris) {
      const safe = isSafeRedirectUriForDcr(raw);
      if (!safe) {
        return res.status(400).json({
          error: 'invalid_redirect_uri',
          error_description: 'Las redirect_uris deben usar HTTPS (o loopback localhost/127.0.0.1).',
        });
      }
      normalizedUris.push(safe);
    }

    const normalizedPostLogout: string[] = [];
    for (const raw of parsed.data.post_logout_redirect_uris || []) {
      const safe = isSafeRedirectUriForDcr(raw);
      if (safe) normalizedPostLogout.push(safe);
    }

    const grantTypes = parsed.data.grant_types?.length
      ? parsed.data.grant_types
      : ['authorization_code', 'refresh_token'];
    if (!grantTypes.includes('authorization_code')) {
      return res.status(400).json({
        error: 'invalid_client_metadata',
        error_description: 'grant_types debe incluir authorization_code.',
      });
    }

    const authMethod = parsed.data.token_endpoint_auth_method || 'none';
    const clientId = `ldn_cli_${crypto.randomBytes(12).toString('base64url')}`;
    const plainSecret = authMethod === 'none' ? null : generateRandomToken('ldn_sec_', 24);
    const requestedScopes = String(parsed.data.scope || 'openid profile email mcp:read mcp:write')
      .split(/\s+/)
      .filter((s) => s !== 'admin:super');

    const created = await createDynamicOAuthClientInRepo(prisma, {
      clientId,
      plainClientSecret: plainSecret,
      name: (parsed.data.client_name || 'Aplicación OAuth').trim(),
      logoUrl: parsed.data.logo_uri || null,
      redirectUris: Array.from(new Set(normalizedUris)),
      postLogoutRedirectUris: Array.from(new Set(normalizedPostLogout)),
      allowedScopes: Array.from(new Set(requestedScopes)),
    });

    await insertOAuthAuditLogInRepo(prisma, {
      clientId: created.clientId,
      action: 'OAUTH_CLIENT_REGISTERED',
      targetType: 'oauth_client',
      targetId: created.clientId,
      ip,
      userAgent: req.headers['user-agent'] || null,
      metadata: { name: created.name, redirectUris: created.redirectUris },
    });

    const issuedAt = Math.floor(Date.now() / 1000);
    return res.status(201).json({
      client_id: created.clientId,
      client_id_issued_at: issuedAt,
      ...(plainSecret ? { client_secret: plainSecret, client_secret_expires_at: 0 } : {}),
      client_name: created.name,
      ...(created.logoUrl ? { logo_uri: created.logoUrl } : {}),
      redirect_uris: created.redirectUris,
      post_logout_redirect_uris: created.postLogoutRedirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethod,
      scope: created.allowedScopes.join(' '),
    });
  });

  router.post('/api/oauth/token', async (req, res) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    const ip = getRequestClientIp(req);
    const ipRl = oauthTokenIpRateLimiter.check(`oidc-tok-ip:${ip}`);
    if (!ipRl.allowed) {
      res.setHeader('Retry-After', String(ipRl.retryAfterSeconds));
      return res.status(429).json({ error: 'too_many_requests' });
    }

    const basic = parseBasicAuth(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const parsed = tokenRequestSchema.safeParse({
      ...body,
      client_id: body.client_id || basic.clientId,
      client_secret: body.client_secret || basic.clientSecret,
    });
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_request',
        error_description: parsed.error.issues[0]?.message || 'Parámetros de token inválidos.',
      });
    }

    const data = parsed.data;
    if (!data.client_id) {
      return res.status(400).json({ error: 'invalid_client', error_description: 'Falta client_id.' });
    }

    const cliRl = oauthTokenClientRateLimiter.check(`oidc-tok-cli:${data.client_id}`);
    if (!cliRl.allowed) {
      res.setHeader('Retry-After', String(cliRl.retryAfterSeconds));
      return res.status(429).json({ error: 'too_many_requests' });
    }

    const client = await findOAuthClientByIdInRepo(prisma, data.client_id);
    if (!client || !client.isActive) {
      return res.status(401).json({ error: 'invalid_client', error_description: 'Cliente OAuth no válido.' });
    }
    if (!authenticateOAuthClient(client, data.client_secret)) {
      return res.status(401).json({ error: 'invalid_client', error_description: 'Credenciales de cliente inválidas.' });
    }

    if (data.grant_type === 'authorization_code') {
      if (!data.code || !data.redirect_uri || !data.code_verifier) {
        return res.status(400).json({
          error: 'invalid_request',
          error_description: 'authorization_code requiere code, redirect_uri y code_verifier.',
        });
      }
      const exchanged = await exchangeCodeGrant({
        prisma,
        req,
        client,
        code: data.code,
        redirectUri: data.redirect_uri,
        codeVerifier: data.code_verifier,
        resource: data.resource,
      });
      if (!exchanged.ok) {
        return res.status(400).json({
          error: exchanged.error,
          error_description: exchanged.description,
        });
      }
      return res.status(200).json(exchanged.tokens);
    }

    if (!data.refresh_token) {
      return res.status(400).json({
        error: 'invalid_request',
        error_description: 'Falta refresh_token.',
      });
    }
    const refreshed = await exchangeRefreshGrant({
      prisma,
      req,
      client,
      refreshToken: data.refresh_token,
      resource: data.resource,
    });
    if (!refreshed.ok) {
      return res.status(400).json({
        error: refreshed.error,
        error_description: refreshed.description,
      });
    }
    return res.status(200).json(refreshed.tokens);
  });

  const handleUserInfo = async (req: express.Request, res: express.Response) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = String(req.headers.authorization || '').trim();
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      const urls = resolvePlatformUrlsForRequest(req);
      res.setHeader(
        'WWW-Authenticate',
        `Bearer realm="lidini", resource_metadata="${urls.apiUrl}/.well-known/oauth-protected-resource"`
      );
      return res.status(401).json({ error: 'invalid_token', error_description: 'Falta Bearer token.' });
    }
    const verified = await verifyOidcBearerToken(prisma, token);
    if (!verified.ok) {
      return res.status(401).json({ error: 'invalid_token', error_description: verified.error });
    }
    const user = await findUserIdentityByIdInRepo(prisma, verified.claims.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'invalid_token', error_description: 'Usuario no encontrado.' });
    }
    const scopes = String(verified.claims.scope || '').split(/\s+/);
    return res.json({
      sub: user.id,
      ...(scopes.includes('email')
        ? { email: user.email, email_verified: Boolean(user.emailVerifiedAt) }
        : {}),
      ...(scopes.includes('profile')
        ? {
            name: user.fullName || user.email,
            role: user.accountRole,
            mfa_enabled: user.mfaEnabled,
          }
        : {}),
    });
  };

  router.get('/api/oauth/userinfo', handleUserInfo);
  router.post('/api/oauth/userinfo', handleUserInfo);

  router.post('/api/oauth/revoke', async (req, res) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const parsed = revokeRequestSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request' });
    }
    const revoked = await revokeSingleOAuthTokenInRepo(prisma, parsed.data.token);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: revoked?.userId || null,
      clientId: revoked?.clientId || null,
      action: 'TOKEN_REVOKED',
      targetType: 'oauth_token',
      targetId: revoked?.id || null,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.status(200).json({ success: true });
  });

  // ---------------------------------------------------------------------------
  // 3. Identity Provider APIs (accounts.lidini.com /api/idp/* & end_session)
  // ---------------------------------------------------------------------------
  router.get('/api/idp/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.json({ authenticated: false, user: null, session: null });
    }
    return res.json({
      authenticated: true,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        fullName: ctx.user.fullName,
        accountRole: ctx.user.accountRole,
        mfaEnabled: ctx.user.mfaEnabled,
        emailVerifiedAt: ctx.user.emailVerifiedAt,
      },
      session: {
        id: ctx.session.id,
        authTime: ctx.session.authTime.toISOString(),
        mfaVerified: Boolean(ctx.session.mfaVerifiedAt),
        amr: ctx.session.amr,
      },
    });
  });

  router.post('/api/idp/signin', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-signin:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Espera un minuto.' });
    }

    const parsed = signinSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa un correo y contraseña válidos.' });
    }

    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    const { data: authData, error: authErr } = await supabaseClient.auth.signInWithPassword({
      email: cleanEmail,
      password: parsed.data.password,
    });

    if (authErr || !authData?.user) {
      return res.status(401).json({
        success: false,
        error: 'Credenciales inválidas. Verifica tu correo y contraseña.',
      });
    }

    const fullName = String(
      (authData.user.user_metadata as any)?.full_name ||
        (authData.user.user_metadata as any)?.name ||
        ''
    ).trim();
    const dbUser = await upsertDbUserSafe(prisma, authData.user.id, cleanEmail, fullName).catch(() => null);
    if (dbUser) {
      invalidateUserCache(authData.user.id);
      primeUserCache(dbUser, authData.user.id);
    }

    const identity =
      (await findUserIdentityByIdInRepo(prisma, dbUser?.id || authData.user.id)) ||
      ({
        id: dbUser?.id || authData.user.id,
        email: cleanEmail,
        fullName: fullName || cleanEmail,
        phone: '',
        phoneCountryCode: '+51',
        isActive: true,
        role: dbUser?.role || 'user',
        accountRole:
          dbUser?.role === 'superadmin' || dbUser?.role === 'admin' ? 'super_admin' : 'owner',
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaVerifiedAt: null,
        emailVerifiedAt: authData.user.email_confirmed_at ? new Date(authData.user.email_confirmed_at) : null,
      } as const);

    await updateUserMfaInRepo(prisma, identity.id, {
      email: identity.email,
      fullName: identity.fullName,
      role: identity.role,
      accountRole: identity.accountRole,
    });

    if (!identity.isActive) {
      return res.status(403).json({ success: false, error: 'Tu cuenta se encuentra deshabilitada.' });
    }

    let amr: string[] = ['pwd'];
    let mfaVerifiedAt: Date | null = null;

    if (identity.mfaEnabled && identity.mfaSecretEncrypted) {
      if (!parsed.data.totpCode) {
        const challengeToken = sealSignedEnvelope('lidini_mfa_challenge_v1', {
          userId: identity.id,
          exp: Math.floor(Date.now() / 1000) + 300,
        });
        return res.json({
          success: true,
          mfaRequired: true,
          challengeToken,
        });
      }
      let secret = '';
      try {
        secret = decryptOidcSecret(identity.mfaSecretEncrypted);
      } catch {}
      if (!secret || !verifyTotpCode(secret, parsed.data.totpCode)) {
        await insertOAuthAuditLogInRepo(prisma, {
          actorUserId: identity.id,
          action: 'IDP_SIGNIN_MFA_FAILED',
          ip,
          userAgent: req.headers['user-agent'] || null,
        });
        return res.status(401).json({ success: false, error: 'El código de verificación no es válido.' });
      }
      amr = ['pwd', 'otp'];
      mfaVerifiedAt = new Date();
    }

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr,
      mfaVerifiedAt,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_SIGNIN',
      ip,
      userAgent: req.headers['user-agent'] || null,
      metadata: { amr },
    });

    const safeRedirect = validateRedirectToWhitelist(parsed.data.redirect_to, req);
    return res.json({
      success: true,
      mfaRequired: false,
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.fullName,
        accountRole: identity.accountRole,
        mfaEnabled: identity.mfaEnabled,
      },
      redirectTo: safeRedirect || '/',
    });
  });

  router.post('/api/idp/signin/mfa', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const parsed = signinMfaSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Código de 6 dígitos requerido.' });
    }
    const challenge = openSignedEnvelope<{ userId: string; exp: number }>(
      'lidini_mfa_challenge_v1',
      parsed.data.challengeToken
    );
    if (!challenge || challenge.exp <= Math.floor(Date.now() / 1000)) {
      return res.status(401).json({ success: false, error: 'La verificación expiró. Vuelve a iniciar sesión.' });
    }
    const identity = await findUserIdentityByIdInRepo(prisma, challenge.userId);
    if (!identity || !identity.isActive || !identity.mfaSecretEncrypted) {
      return res.status(401).json({ success: false, error: 'Usuario no válido.' });
    }
    let secret = '';
    try {
      secret = decryptOidcSecret(identity.mfaSecretEncrypted);
    } catch {}
    if (!secret || !verifyTotpCode(secret, parsed.data.totpCode)) {
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: identity.id,
        action: 'IDP_SIGNIN_MFA_FAILED',
        ip,
        userAgent: req.headers['user-agent'] || null,
      });
      return res.status(401).json({ success: false, error: 'El código de verificación no es válido o expiró.' });
    }

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId: identity.id,
      amr: ['pwd', 'otp'],
      mfaVerifiedAt: new Date(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: identity.id,
      action: 'IDP_SIGNIN_MFA',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    return res.json({
      success: true,
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.fullName,
        accountRole: identity.accountRole,
        mfaEnabled: identity.mfaEnabled,
      },
    });
  });

  router.post('/api/idp/register', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-reg:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Demasiados intentos de registro.' });
    }
    const parsed = registerSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Completa nombre, correo válido y contraseña de al menos 8 caracteres.',
      });
    }

    const cleanName = parsed.data.fullName.trim();
    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const urls = resolvePlatformUrlsForRequest(req);
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    const { data: authData, error: authErr } = await supabaseClient.auth.signUp({
      email: cleanEmail,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${urls.accountsUrl}/verify-email`,
        data: {
          full_name: cleanName,
          name: cleanName,
        },
      },
    });

    if (authErr || !authData?.user) {
      return res.status(400).json({
        success: false,
        error: authErr?.message || 'No se pudo registrar la cuenta.',
      });
    }

    if (!authData.session) {
      await confirmAuthUserEmailById(prisma, authData.user.id).catch(() => {});
    }

    const dbUser = await upsertDbUserSafe(prisma, authData.user.id, cleanEmail, cleanName).catch(() => null);
    const userId = dbUser?.id || authData.user.id;
    await updateUserMfaInRepo(prisma, userId, {
      email: cleanEmail,
      fullName: cleanName,
      accountRole: 'owner',
    });

    const rawSessionToken = generateRandomToken('ldn_idp_', 36);
    await createIdpSessionInRepo(prisma, {
      rawToken: rawSessionToken,
      userId,
      amr: ['pwd'],
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
      ipHash: hashOidcToken(ip),
      expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
    });

    setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: userId,
      action: 'IDP_REGISTER',
      ip,
      userAgent: req.headers['user-agent'] || null,
    });

    const safeRedirect = validateRedirectToWhitelist(parsed.data.redirect_to, req);
    return res.status(201).json({
      success: true,
      needsEmailConfirmation: !authData.session && !authData.user.email_confirmed_at,
      redirectTo: safeRedirect || '/',
    });
  });

  router.post('/api/idp/forgot-password', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getRequestClientIp(req);
    const rl = idpAuthRateLimiter.check(`idp-forgot:${ip}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      return res.status(429).json({ success: false, error: 'Espera un minuto antes de reintentar.' });
    }
    const parsed = forgotPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa un correo válido.' });
    }
    const urls = resolvePlatformUrlsForRequest(req);
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });
    await supabaseClient.auth
      .resetPasswordForEmail(parsed.data.email.trim().toLowerCase(), {
        redirectTo: `${urls.accountsUrl}/reset-password`,
      })
      .catch(() => {});

    return res.json({
      success: true,
      message: 'Si el correo está registrado, enviaremos instrucciones para restablecer tu contraseña.',
    });
  });

  router.post('/api/idp/reset-password', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = resetPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'La nueva contraseña debe tener al menos 8 caracteres.',
      });
    }
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });
    const { data: userData, error: userErr } = await supabaseClient.auth.getUser(parsed.data.accessToken);
    if (userErr || !userData?.user) {
      return res.status(401).json({
        success: false,
        error: 'El enlace de recuperación expiró o no es válido.',
      });
    }
    if (typeof supabaseClient.auth.setSession === 'function') {
      await supabaseClient.auth
        .setSession({ access_token: parsed.data.accessToken, refresh_token: parsed.data.accessToken })
        .catch(() => {});
    }
    const { error: updErr } = await supabaseClient.auth.updateUser({
      password: parsed.data.newPassword,
    });
    if (updErr) {
      return res.status(400).json({
        success: false,
        error: updErr.message || 'No se pudo actualizar la contraseña.',
      });
    }
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: userData.user.id,
      action: 'IDP_PASSWORD_RESET',
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  router.post('/api/idp/verify-email', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = verifyEmailSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Parámetros de verificación inválidos.' });
    }
    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    if (parsed.data.tokenHash) {
      const { data, error } = await supabaseClient.auth.verifyOtp({
        token_hash: parsed.data.tokenHash,
        type: parsed.data.type || 'email',
      });
      if (error || !data?.user) {
        return res.status(400).json({
          success: false,
          error: error?.message || 'No se pudo verificar el correo electrónico.',
        });
      }
      await prisma.user
        .updateMany({
          where: { id: data.user.id },
          data: { emailVerifiedAt: new Date() } as any,
        })
        .catch(() => {});
      return res.json({ success: true, email: data.user.email });
    }

    if (parsed.data.token && parsed.data.email) {
      const { data, error } = await supabaseClient.auth.verifyOtp({
        email: parsed.data.email.trim().toLowerCase(),
        token: parsed.data.token,
        type: parsed.data.type || 'email',
      });
      if (error || !data?.user) {
        return res.status(400).json({
          success: false,
          error: error?.message || 'Código de verificación inválido.',
        });
      }
      await prisma.user
        .updateMany({
          where: { id: data.user.id },
          data: { emailVerifiedAt: new Date() } as any,
        })
        .catch(() => {});
      return res.json({ success: true, email: data.user.email });
    }

    return res.status(400).json({ success: false, error: 'Falta token_hash o código de verificación.' });
  });

  // Account Settings & MFA
  router.get('/api/idp/settings', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Inicia sesión para continuar.' });
    }
    const [sessions, consents] = await Promise.all([
      listUserIdpSessionsInRepo(prisma, ctx.user.id),
      listUserConsentsInRepo(prisma, ctx.user.id),
    ]);
    return res.json({
      success: true,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        fullName: ctx.user.fullName,
        accountRole: ctx.user.accountRole,
        mfaEnabled: ctx.user.mfaEnabled,
        mfaVerifiedAt: ctx.user.mfaVerifiedAt,
        emailVerifiedAt: ctx.user.emailVerifiedAt,
      },
      sessions: sessions.map((s) => ({
        id: s.id,
        current: s.id === ctx.session.id,
        userAgent: s.userAgent,
        authTime: s.authTime,
        mfaVerifiedAt: s.mfaVerifiedAt,
        expiresAt: s.expiresAt,
      })),
      consents,
    });
  });

  router.post('/api/idp/mfa/enroll', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const bundle = await generateMfaEnrollmentBundle(prisma, ctx.user);
    return res.json({
      success: true,
      secret: bundle.secret,
      otpauthUri: bundle.otpauthUri,
      qrDataUrl: bundle.qrDataUrl,
    });
  });

  router.post('/api/idp/mfa/verify', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const parsed = mfaCodeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Ingresa el código de 6 dígitos.' });
    }
    const verified = await verifyAndActivateUserTotp({
      prisma,
      user: ctx.user,
      code: parsed.data.code,
      idpSessionToken: ctx.token,
      req,
    });
    if (!verified.ok) {
      return res.status(400).json({ success: false, error: verified.error });
    }
    return res.json({ success: true, mfaEnabled: true });
  });

  router.post('/api/idp/mfa/disable', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    if (ctx.user.accountRole === 'super_admin') {
      return res.status(403).json({
        success: false,
        error: 'Las cuentas de administración requieren verificación en dos pasos activa.',
      });
    }
    const parsed = mfaCodeSchema.safeParse(req.body || {});
    if (!parsed.success || !ctx.user.mfaSecretEncrypted) {
      return res.status(400).json({ success: false, error: 'Confirma con tu código de verificación actual.' });
    }
    let secret = '';
    try {
      secret = decryptOidcSecret(ctx.user.mfaSecretEncrypted);
    } catch {}
    if (!secret || !verifyTotpCode(secret, parsed.data.code)) {
      return res.status(401).json({ success: false, error: 'Código de verificación inválido.' });
    }
    await updateUserMfaInRepo(prisma, ctx.user.id, {
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      mfaVerifiedAt: null,
    });
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      action: 'MFA_DISABLED',
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true, mfaEnabled: false });
  });

  router.post('/api/idp/sessions/:sessionId/revoke', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'Falta sessionId.' });
    }
    await revokeIdpSessionByIdInRepo(prisma, sessionId, ctx.user.id);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      action: 'IDP_SESSION_REVOKED',
      targetType: 'idp_session',
      targetId: sessionId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  router.post('/api/idp/consents/:clientId/revoke', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Sesión requerida.' });
    }
    const clientId = String(req.params.clientId || '').trim();
    if (!clientId) {
      return res.status(400).json({ success: false, error: 'Falta clientId.' });
    }
    await revokeUserConsentInRepo(prisma, ctx.user.id, clientId);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      clientId,
      action: 'OAUTH_CONSENT_REVOKED',
      targetType: 'oauth_client',
      targetId: clientId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return res.json({ success: true });
  });

  // ---------------------------------------------------------------------------
  // 4. OIDC /authorize Context & Decision (accounts.lidini.com)
  // ---------------------------------------------------------------------------
  router.get('/api/idp/authorize/context', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientId = String(req.query.client_id || '').trim();
    const redirectUri = String(req.query.redirect_uri || '').trim();
    const responseType = String(req.query.response_type || 'code').trim();
    const codeChallenge = String(req.query.code_challenge || '').trim();
    const codeChallengeMethod = String(req.query.code_challenge_method || 'S256').trim();
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const nonce = typeof req.query.nonce === 'string' ? req.query.nonce : '';
    const rawScope = typeof req.query.scope === 'string' ? req.query.scope : 'openid profile email';
    const resource = typeof req.query.resource === 'string' ? req.query.resource : '';
    const acrValues = typeof req.query.acr_values === 'string' ? req.query.acr_values : '';
    const prompt = typeof req.query.prompt === 'string' ? req.query.prompt.trim() : '';

    if (!clientId || !redirectUri || responseType !== 'code') {
      return res.status(400).json({
        success: false,
        error: 'La solicitud de acceso está incompleta o no es válida.',
      });
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      return res.status(400).json({
        success: false,
        error: 'La solicitud de acceso no es válida.',
      });
    }

    const client = await findOAuthClientByIdInRepo(prisma, clientId);
    if (!client || !client.isActive) {
      return res.status(400).json({ success: false, error: 'La aplicación solicitante no está disponible.' });
    }
    if (!validateExactClientRedirectUri(client, redirectUri, req)) {
      return res.status(400).json({
        success: false,
        error: 'La dirección de retorno no está autorizada para esta aplicación.',
      });
    }

    const requestedScopes = normalizeRequestedScopes(rawScope, client);
    const scopeStr = requestedScopes.join(' ');
    const clientSummary = {
      clientId: client.clientId,
      name: client.name,
      logoUrl: client.logoUrl,
      firstParty: client.firstParty,
      redirectOrigin: new URL(redirectUri).origin,
    };

    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx || prompt === 'login') {
      return res.json({
        success: true,
        authenticated: false,
        requiresLogin: true,
        client: clientSummary,
        requestedScopes,
      });
    }

    const isAdminFlow =
      client.clientId === FIRST_PARTY_CLIENTS.ADMIN ||
      requestedScopes.includes('admin:super') ||
      acrValues.includes('urn:lidini:mfa');

    if (
      (client.clientId === FIRST_PARTY_CLIENTS.ADMIN || requestedScopes.includes('admin:super')) &&
      ctx.user.accountRole !== 'super_admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'No tienes permisos de administrador para acceder a esta sección.',
        user: { email: ctx.user.email, accountRole: ctx.user.accountRole },
      });
    }

    if (isAdminFlow) {
      if (!ctx.user.mfaEnabled) {
        return res.json({
          success: true,
          authenticated: true,
          requiresMfaSetup: true,
          client: clientSummary,
          requestedScopes,
          user: {
            id: ctx.user.id,
            email: ctx.user.email,
            fullName: ctx.user.fullName,
            accountRole: ctx.user.accountRole,
            mfaEnabled: false,
          },
        });
      }
      const ageSec = Math.floor((Date.now() - ctx.session.authTime.getTime()) / 1000);
      const hasMfaInSession = Boolean(ctx.session.mfaVerifiedAt && ctx.session.amr.includes('otp'));
      if (!hasMfaInSession || ageSec > ADMIN_REAUTH_MAX_AGE_SECONDS) {
        return res.json({
          success: true,
          authenticated: true,
          requiresReauth: true,
          client: clientSummary,
          requestedScopes,
          user: {
            id: ctx.user.id,
            email: ctx.user.email,
            fullName: ctx.user.fullName,
            accountRole: ctx.user.accountRole,
            mfaEnabled: true,
          },
        });
      }
    }

    // Clientes de primera parte (app y admin): sin pantalla de consentimiento
    if (client.firstParty && prompt !== 'select_account') {
      const issued = await createAuthorizeCodeForSession({
        prisma,
        client,
        user: ctx.user,
        idpSession: ctx.session,
        redirectUri,
        codeChallenge,
        state: state || null,
        nonce: nonce || null,
        scope: scopeStr,
        resource: resource || null,
        acrValues: acrValues || null,
      });
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: ctx.user.id,
        clientId: client.clientId,
        action: 'AUTHORIZATION_CODE_ISSUED',
        targetType: 'oauth_client',
        targetId: client.clientId,
        ip: getRequestClientIp(req),
        userAgent: req.headers['user-agent'] || null,
        metadata: { firstParty: true, scope: scopeStr },
      });
      return res.json({
        success: true,
        authenticated: true,
        autoApprove: true,
        redirectTo: issued.redirectTo,
        client: clientSummary,
        requestedScopes,
      });
    }

    const needsStore = isScopeRequiringStore(requestedScopes);
    const stores = needsStore
      ? await listManageableStoresForUserInRepo(prisma, {
          userId: ctx.user.id,
          dbUserId: ctx.user.id,
          cleanEmail: ctx.user.email,
          isAdmin: ctx.user.accountRole === 'super_admin',
        })
      : [];

    if (!client.firstParty && prompt !== 'consent' && !needsStore) {
      const existingConsent = await findActiveConsentInRepo(prisma, ctx.user.id, client.clientId);
      if (
        existingConsent &&
        requestedScopes.every((s) => existingConsent.scopes.includes(s))
      ) {
        const issued = await createAuthorizeCodeForSession({
          prisma,
          client,
          user: ctx.user,
          idpSession: ctx.session,
          redirectUri,
          codeChallenge,
          state: state || null,
          nonce: nonce || null,
          scope: scopeStr,
          storeId: existingConsent.storeId || null,
          resource: resource || null,
          acrValues: acrValues || null,
        });
        return res.json({
          success: true,
          authenticated: true,
          autoApprove: true,
          redirectTo: issued.redirectTo,
          client: clientSummary,
          requestedScopes,
        });
      }
    }

    return res.json({
      success: true,
      authenticated: true,
      requiresConsent: !client.firstParty,
      selectAccountOnly: client.firstParty && prompt === 'select_account',
      client: clientSummary,
      requestedScopes,
      needsStore,
      stores,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        fullName: ctx.user.fullName,
        accountRole: ctx.user.accountRole,
        mfaEnabled: ctx.user.mfaEnabled,
      },
    });
  });

  router.post('/api/idp/authorize/decision', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await getActiveIdpContext(prisma, req);
    if (!ctx) {
      return res.status(401).json({ success: false, error: 'Inicia sesión para autorizar.' });
    }
    const parsed = authorizeDecisionSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || 'Parámetros de autorización inválidos.',
      });
    }

    const client = await findOAuthClientByIdInRepo(prisma, parsed.data.client_id);
    if (!client || !client.isActive) {
      return res.status(400).json({ success: false, error: 'La aplicación solicitante no es válida.' });
    }
    if (!validateExactClientRedirectUri(client, parsed.data.redirect_uri, req)) {
      return res.status(400).json({ success: false, error: 'La dirección de retorno no está autorizada.' });
    }

    if (parsed.data.action === 'deny') {
      const denyUrl = new URL(parsed.data.redirect_uri);
      denyUrl.searchParams.set('error', 'access_denied');
      denyUrl.searchParams.set('error_description', 'El usuario rechazó la solicitud.');
      if (parsed.data.state) denyUrl.searchParams.set('state', parsed.data.state);
      return res.json({ success: true, redirectTo: denyUrl.toString() });
    }

    const requestedScopes = normalizeRequestedScopes(parsed.data.scope, client);
    const scopeStr = requestedScopes.join(' ');
    let selectedStoreId: string | null = null;
    if (isScopeRequiringStore(requestedScopes)) {
      const stores = await listManageableStoresForUserInRepo(prisma, {
        userId: ctx.user.id,
        dbUserId: ctx.user.id,
        cleanEmail: ctx.user.email,
        isAdmin: ctx.user.accountRole === 'super_admin',
      });
      if (stores.length === 0) {
        return res.status(403).json({
          success: false,
          error: 'No tienes una tienda activa para conceder permisos.',
        });
      }
      const chosen = parsed.data.storeId
        ? stores.find((s) => s.id === parsed.data.storeId)
        : stores.length === 1
          ? stores[0]
          : undefined;
      if (!chosen) {
        return res.status(400).json({
          success: false,
          error: 'Selecciona una tienda válida para autorizar este acceso.',
        });
      }
      selectedStoreId = chosen.id;
    }

    if (!client.firstParty) {
      await upsertConsentInRepo(prisma, {
        userId: ctx.user.id,
        clientId: client.clientId,
        storeId: selectedStoreId,
        scopes: requestedScopes,
      });
    }

    const issued = await createAuthorizeCodeForSession({
      prisma,
      client,
      user: ctx.user,
      idpSession: ctx.session,
      redirectUri: parsed.data.redirect_uri,
      codeChallenge: parsed.data.code_challenge,
      state: parsed.data.state || null,
      nonce: parsed.data.nonce || null,
      scope: scopeStr,
      storeId: selectedStoreId,
      resource: parsed.data.resource || null,
      acrValues: parsed.data.acr_values || null,
    });

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: ctx.user.id,
      clientId: client.clientId,
      action: 'AUTHORIZATION_CODE_ISSUED',
      targetType: 'oauth_client',
      targetId: client.clientId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
      metadata: { firstParty: client.firstParty, scope: scopeStr, storeId: selectedStoreId },
    });

    return res.json({ success: true, redirectTo: issued.redirectTo });
  });

  // ---------------------------------------------------------------------------
  // 5. IdP End Session (Logout único en accounts.lidini.com)
  // ---------------------------------------------------------------------------
  const handleEndSession = async (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawToken = resolveIdpSessionTokenFromReq(req);
    const ctx = await getActiveIdpContext(prisma, req).catch(() => null);
    if (rawToken) {
      await revokeIdpSessionByTokenInRepo(prisma, rawToken);
    }
    clearHostOnlyCookie(req, res, IDP_SESSION_COOKIE);
    if (ctx) {
      await insertOAuthAuditLogInRepo(prisma, {
        actorUserId: ctx.user.id,
        action: 'IDP_END_SESSION',
        ip: getRequestClientIp(req),
        userAgent: req.headers['user-agent'] || null,
      });
    }

    const postLogout = String(
      req.query.post_logout_redirect_uri || req.body?.post_logout_redirect_uri || ''
    ).trim();
    const safeWhitelisted = validateRedirectToWhitelist(postLogout, req);
    const urls = resolvePlatformUrlsForRequest(req);
    const target = safeWhitelisted || `${urls.accountsUrl}/signin`;

    if (req.method === 'POST' && req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, redirectTo: target });
    }
    return res.redirect(302, target);
  };

  router.get('/oauth/end_session', handleEndSession);
  router.post('/oauth/end_session', handleEndSession);
  router.post('/api/idp/signout', handleEndSession);

  // ---------------------------------------------------------------------------
  // 6. Clientes OIDC de Primera Parte en app.lidini.com y admin.lidini.com
  // ---------------------------------------------------------------------------
  router.get('/api/auth/oidc/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const hostCtx = parseHostGroupFromReq(req);
    const requestedTarget = String(req.query.target || '').trim();
    const group: 'app' | 'admin' =
      hostCtx.group === 'admin' || requestedTarget === 'admin' ? 'admin' : 'app';

    const urls = resolvePlatformUrlsForRequest(req);
    const currentOrigin = getRequestOrigin(req);
    const clientId = group === 'admin' ? FIRST_PARTY_CLIENTS.ADMIN : FIRST_PARTY_CLIENTS.APP;
    const redirectUri = `${currentOrigin.replace(/\/+$/, '')}/api/auth/oidc/callback`;

    const rawNext = typeof req.query.next === 'string' ? req.query.next.trim() : '';
    const defaultNext = group === 'admin' ? '/admin' : '/dashboard/inicio';
    const nextPath =
      rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : defaultNext;

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');

    const txSealed = sealOidcTxCookie({
      clientId,
      redirectUri,
      codeVerifier,
      state,
      nonce,
      nextPath,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    setHostOnlyCookie(req, res, OIDC_TX_COOKIE, txSealed, 600_000);

    const authorizeUrl = new URL(`${urls.accountsUrl}/authorize`);
    authorizeUrl.searchParams.set('client_id', clientId);
    authorizeUrl.searchParams.set('redirect_uri', redirectUri);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set(
      'scope',
      group === 'admin'
        ? 'openid profile email offline_access admin:super'
        : 'openid profile email offline_access store:read store:write'
    );
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('nonce', nonce);
    if (group === 'admin') {
      authorizeUrl.searchParams.set('acr_values', 'urn:lidini:mfa');
      if (req.query.reauth === '1') {
        authorizeUrl.searchParams.set('prompt', 'login');
      }
    }

    return res.redirect(302, authorizeUrl.toString());
  });

  router.get('/api/auth/oidc/callback', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const error = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    const tx = openOidcTxCookie(req);
    clearHostOnlyCookie(req, res, OIDC_TX_COOKIE);

    if (error) {
      return res.status(403).send(`No se pudo completar el inicio de sesión (${error}).`);
    }
    if (!tx || !code || !state) {
      return res.status(400).send('Tu solicitud de inicio de sesión venció. Inténtalo nuevamente.');
    }

    const a = Buffer.from(state, 'utf8');
    const b = Buffer.from(tx.state, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).send('La sesión de acceso no coincide. Intenta iniciar sesión otra vez.');
    }

    const client = await findOAuthClientByIdInRepo(prisma, tx.clientId);
    if (!client) {
      return res.status(400).send('Aplicación no registrada.');
    }

    const exchanged = await exchangeCodeGrant({
      prisma,
      req,
      client,
      code,
      redirectUri: tx.redirectUri,
      codeVerifier: tx.codeVerifier,
    });

    if (!exchanged.ok || !exchanged.tokens.id_token) {
      return res.status(401).send(exchanged.ok ? 'No se pudo completar la verificación.' : exchanged.description);
    }

    const keys = await getOrCreateSigningKeysInRepo(prisma);
    const byKid = new Map<string, Record<string, unknown>>(keys.map((k) => [k.kid, k.publicJwk]));
    const idClaims = verifyRs256Jwt<{
      sub: string;
      iss: string;
      nonce?: string;
      email: string;
      name: string;
      role: 'owner' | 'staff' | 'customer' | 'super_admin';
      amr?: string[];
      auth_time?: number;
      mfa_enabled?: boolean;
    }>(exchanged.tokens.id_token, byKid);

    if (!idClaims || idClaims.iss !== getOidcIssuer() || idClaims.nonce !== tx.nonce) {
      return res.status(401).send('La verificación de sesión no es válida.');
    }

    const group: 'app' | 'admin' = tx.clientId === FIRST_PARTY_CLIENTS.ADMIN ? 'admin' : 'app';
    const amr = Array.isArray(idClaims.amr) ? idClaims.amr : ['pwd'];
    const mfaVerified = amr.includes('otp');
    const authTime = typeof idClaims.auth_time === 'number' ? idClaims.auth_time : Math.floor(Date.now() / 1000);

    const sessionPayload = {
      sid: crypto.randomBytes(12).toString('hex'),
      sub: idClaims.sub,
      email: idClaims.email,
      name: idClaims.name || idClaims.email,
      role: idClaims.role,
      clientId: tx.clientId,
      amr,
      mfaVerified,
      authTime,
      idToken: exchanged.tokens.id_token,
      exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    };

    if (group === 'admin') {
      if (idClaims.role !== 'super_admin') {
        return res.status(403).send('Acceso denegado: no tienes permisos de administrador.');
      }
      if (!isAdminSessionReauthFresh(sessionPayload)) {
        return res.status(403).send('Acceso denegado: requiere verificación en dos pasos reciente.');
      }
    }

    const cookieName = group === 'admin' ? ADMIN_SESSION_COOKIE : APP_SESSION_COOKIE;
    const sealed = buildLocalOidcSessionCookieValue(group, sessionPayload);
    setHostOnlyCookie(req, res, cookieName, sealed, 12 * 3600 * 1000);

    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: idClaims.sub,
      clientId: tx.clientId,
      action: group === 'admin' ? 'ADMIN_OIDC_SESSION_CREATED' : 'APP_OIDC_SESSION_CREATED',
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
      metadata: { role: idClaims.role, amr },
    });

    const target = tx.nextPath.startsWith('/') && !tx.nextPath.startsWith('//') ? tx.nextPath : '/';
    return res.redirect(302, target);
  });

  router.get('/api/auth/oidc/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const hostCtx = parseHostGroupFromReq(req);
    const group: 'app' | 'admin' = hostCtx.group === 'admin' ? 'admin' : 'app';
    const session = readLocalOidcSessionFromReq(req, group);
    if (!session) {
      return res.json({ authenticated: false, user: null, group });
    }
    const reauthRequired = group === 'admin' ? !isAdminSessionReauthFresh(session) : false;
    return res.json({
      authenticated: true,
      group,
      user: {
        id: session.sub,
        email: session.email,
        fullName: session.name,
        accountRole: session.role,
      },
      mfaVerified: session.mfaVerified,
      amr: session.amr,
      authTime: session.authTime,
      reauthRequired,
    });
  });

  router.post('/api/auth/oidc/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const hostCtx = parseHostGroupFromReq(req);
    clearHostOnlyCookie(req, res, APP_SESSION_COOKIE);
    clearHostOnlyCookie(req, res, ADMIN_SESSION_COOKIE);
    const urls = resolvePlatformUrlsForRequest(req);
    const postLogout =
      hostCtx.group === 'admin'
        ? urls.adminUrl
        : hostCtx.group === 'preview'
          ? `${urls.accountsUrl}/signin`
          : urls.appUrl;
    const endSessionUrl = `${urls.accountsUrl}/oauth/end_session?post_logout_redirect_uri=${encodeURIComponent(postLogout)}`;
    return res.json({ success: true, endSessionUrl });
  });

  return router;
}
