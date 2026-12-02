import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { requireHostGroups } from '../../middleware/hostRouter';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { generateRandomToken } from './oidcCrypto';
import {
  authenticateOAuthClient,
  createDynamicOAuthClientInRepo,
  exchangeCodeGrant,
  exchangeRefreshGrant,
  findOAuthClientByIdInRepo,
  findUserIdentityByIdInRepo,
  getJwksDocument,
  getRequestClientIp,
  insertOAuthAuditLogInRepo,
  resolvePlatformUrlsForRequest,
  revokeSingleOAuthTokenInRepo,
  verifyOidcBearerToken,
} from './oidcService';
import {
  applyApiOAuthCors,
  isSafeRedirectUriForDcr,
  parseBasicAuth,
  type OidcRouterDeps,
} from './oidcShared';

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

export function createApiOAuthRouter(deps: OidcRouterDeps): express.Router {
  const { prisma } = deps;
  const router = express.Router();
  const apiOnly = requireHostGroups(['api', 'preview']);

  const oauthTechCorsPaths = [
    '/api/oauth/jwks',
    '/api/oauth/token',
    '/api/oauth/userinfo',
    '/api/oauth/register',
    '/api/oauth/revoke',
  ];

  router.options(oauthTechCorsPaths, apiOnly, (req, res) => {
    if (!applyApiOAuthCors(req, res)) {
      return res.status(403).json({ error: 'origin_not_allowed' });
    }
    return res.status(204).end();
  });

  router.get('/api/oauth/jwks', apiOnly, async (req, res) => {
    applyApiOAuthCors(req, res);
    res.setHeader('Cache-Control', 'public, max-age=300');
    const jwks = await getJwksDocument(prisma);
    return res.json(jwks);
  });

  router.post('/api/oauth/register', apiOnly, async (req, res) => {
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

  router.post('/api/oauth/token', apiOnly, async (req, res) => {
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

  const handleUserInfo: express.RequestHandler = async (req, res) => {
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

  router.get('/api/oauth/userinfo', apiOnly, handleUserInfo);
  router.post('/api/oauth/userinfo', apiOnly, handleUserInfo);

  router.post('/api/oauth/revoke', apiOnly, async (req, res) => {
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

  return router;
}
