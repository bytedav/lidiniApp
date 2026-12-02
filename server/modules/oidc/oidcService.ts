import crypto from 'node:crypto';
import type express from 'express';
import type { PrismaClient } from '@prisma/client';
import QRCode from 'qrcode';
import { getEnvUrls, parseHostHeader } from '../../../lib/hostConfig';
import {
  buildTotpOtpAuthUri,
  decryptOidcSecret,
  encryptOidcSecret,
  generateRandomToken,
  generateTotpSecret,
  hashOidcToken,
  signRs256Jwt,
  verifyClientSecretHash,
  verifyPkceS256,
  verifyRs256Jwt,
  verifyTotpCode,
  sealSignedEnvelope,
  openSignedEnvelope,
} from './oidcCrypto';
import {
  type AccountRoleType,
  type IdpSessionRecord,
  type OAuthClientRecord,
  type UserIdentityRecord,
  consumeAuthorizationCodeInRepo,
  createAuthorizationCodeInRepo,
  createDynamicOAuthClientInRepo,
  createIdpSessionInRepo,
  ensureFirstPartyClientsInRepo,
  findActiveConsentInRepo,
  findOAuthClientByIdInRepo,
  findOAuthTokenByRawInRepo,
  findUserIdentityByIdInRepo,
  findValidIdpSessionInRepo,
  getOrCreateSigningKeysInRepo,
  insertOAuthAuditLogInRepo,
  listUserConsentsInRepo,
  listUserIdpSessionsInRepo,
  persistOAuthTokenInRepo,
  revokeIdpSessionByIdInRepo,
  revokeIdpSessionByTokenInRepo,
  revokeSingleOAuthTokenInRepo,
  revokeTokenFamilyInRepo,
  revokeUserConsentInRepo,
  updateUserMfaInRepo,
  upgradeIdpSessionMfaInRepo,
  upsertConsentInRepo,
} from './oidcRepo';

export const IDP_SESSION_COOKIE = 'lidini_idp_session';
export const APP_SESSION_COOKIE = 'lidini_app_session';
export const ADMIN_SESSION_COOKIE = 'lidini_admin_session';
export const OIDC_TX_COOKIE = 'lidini_oidc_tx';
export const ADMIN_OIDC_TX_COOKIE = 'lidini_admin_oidc_tx';

export const AUTH_CODE_TTL_MS = 60_000; // 60 segundos exactos (un solo uso)
export const ACCESS_TOKEN_TTL_SECONDS = 3600; // 1 hora
export const ID_TOKEN_TTL_SECONDS = 3600; // 1 hora
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 3600; // 30 días
export const IDP_SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 días
export const ADMIN_REAUTH_MAX_AGE_SECONDS = 15 * 60; // 15 minutos para super_admin

export const OIDC_SUPPORTED_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'store:read',
  'store:write',
  'mcp:read',
  'mcp:write',
  'admin:super',
] as const;

export interface LocalOidcSessionPayload {
  sid: string;
  sub: string;
  email: string;
  name: string;
  role: AccountRoleType;
  clientId: string;
  amr: string[];
  mfaVerified: boolean;
  authTime: number; // unix seconds
  idToken?: string;
  exp: number; // unix seconds
}

export interface OidcTxCookiePayload {
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  state: string;
  nonce: string;
  nextPath: string;
  exp: number;
}

export function getOidcIssuer(): string {
  const configured = String(process.env.OAUTH_ISSUER || '').trim().replace(/\/+$/, '');
  return configured || 'https://accounts.lidini.com';
}

export function getRequestOrigin(req: express.Request): string {
  const rawProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'https' || req.secure ? 'https' : 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (rawHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(rawHost)) {
    const isLocal = /localhost|127\.0\.0\.1/i.test(rawHost);
    return `${isLocal ? proto : rawProto || 'https'}://${rawHost}`;
  }
  return getOidcIssuer();
}

export function resolvePlatformUrlsForRequest(req: express.Request) {
  const reqOrigin = getRequestOrigin(req);
  const urls = getEnvUrls(reqOrigin);
  return {
    ...urls,
    issuer: getOidcIssuer(),
  };
}

export function isHttpsRequest(req: express.Request): boolean {
  const rawProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (rawProto === 'https' || req.secure) return true;
  if (rawProto === 'http') return false;
  const hostCtx = parseHostGroupFromReq(req);
  if (hostCtx.isLocalhost) return false;
  return process.env.NODE_ENV === 'production';
}

function resolveHostOnlySameSite(req: express.Request): 'lax' | 'none' {
  const isHttps = isHttpsRequest(req);
  const hostCtx = parseHostGroupFromReq(req);
  return isHttps && hostCtx.isPreview ? 'none' : 'lax';
}

export function setHostOnlyCookie(
  req: express.Request,
  res: express.Response,
  name: string,
  value: string,
  maxAgeMs: number
) {
  // Sin atributo Domain explícito: cookie host-only estricta al subdominio emisor
  res.cookie(name, value, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: resolveHostOnlySameSite(req),
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearHostOnlyCookie(
  req: express.Request,
  res: express.Response,
  name: string
) {
  res.clearCookie(name, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: resolveHostOnlySameSite(req),
    path: '/',
  });
}

export function getRequestClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

export function getDiscoveryMetadata(req: express.Request) {
  const urls = resolvePlatformUrlsForRequest(req);
  return {
    issuer: urls.issuer,
    authorization_endpoint: `${urls.accountsUrl}/authorize`,
    token_endpoint: `${urls.apiUrl}/oauth/token`,
    userinfo_endpoint: `${urls.apiUrl}/oauth/userinfo`,
    jwks_uri: `${urls.apiUrl}/oauth/jwks`,
    registration_endpoint: `${urls.apiUrl}/oauth/register`,
    revocation_endpoint: `${urls.apiUrl}/oauth/revoke`,
    end_session_endpoint: `${urls.accountsUrl}/oauth/end_session`,
    scopes_supported: [...OIDC_SUPPORTED_SCOPES],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    claims_supported: [
      'sub',
      'iss',
      'aud',
      'exp',
      'iat',
      'auth_time',
      'nonce',
      'acr',
      'amr',
      'email',
      'email_verified',
      'name',
      'role',
      'mfa_enabled',
    ],
    acr_values_supported: ['urn:lidini:pwd', 'urn:lidini:mfa'],
  };
}

export function getProtectedResourceMetadata(req: express.Request) {
  const urls = resolvePlatformUrlsForRequest(req);
  return {
    resource: `${urls.apiUrl}/mcp`,
    authorization_servers: [urls.issuer],
    scopes_supported: ['mcp:read', 'mcp:write'],
    bearer_methods_supported: ['header'],
    resource_name: 'Lidini MCP Server',
    resource_documentation: `${urls.apiUrl}/mcp`,
  };
}

/**
 * Valida estrictamente redirect_to para evitar Open Redirect:
 * Solo permite rutas relativas seguras ('/...') o orígenes de primera parte (accounts/app/admin).
 */
export function validateRedirectToWhitelist(
  rawRedirectTo: string | undefined | null,
  req: express.Request
): string | null {
  const clean = String(rawRedirectTo || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/') && !clean.startsWith('//')) {
    try {
      const u = new URL(clean, 'https://lidini.local');
      if (u.origin === 'https://lidini.local') {
        return `${u.pathname}${u.search}${u.hash}`;
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const urls = resolvePlatformUrlsForRequest(req);
    const allowedOrigins = new Set(
      [urls.accountsUrl, urls.appUrl, urls.adminUrl, getRequestOrigin(req)]
        .map((u) => {
          try {
            return new URL(u).origin.toLowerCase();
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    );
    if (allowedOrigins.has(parsed.origin.toLowerCase())) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function validateExactClientRedirectUri(
  client: OAuthClientRecord,
  redirectUri: string,
  req?: express.Request
): boolean {
  const clean = String(redirectUri || '').trim();
  if (!clean) return false;
  if (client.redirectUris.includes(clean)) return true;

  if (client.firstParty) {
    const expectedPath =
      client.clientId === 'lidini-admin'
        ? '/api/admin/oidc/callback'
        : '/api/auth/oidc/callback';

    if (req) {
      const origin = getRequestOrigin(req).replace(/\/+$/, '');
      const urls = resolvePlatformUrlsForRequest(req);
      const expectedOrigin =
        client.clientId === 'lidini-admin'
          ? urls.adminUrl.replace(/\/+$/, '')
          : urls.appUrl.replace(/\/+$/, '');
      if (clean === `${origin}${expectedPath}` || clean === `${expectedOrigin}${expectedPath}`) {
        return true;
      }
    }

    try {
      const parsed = new URL(clean);
      if (parsed.pathname !== expectedPath || parsed.search || parsed.hash) {
        return false;
      }
      const host = parsed.hostname.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === 'app.localhost' ||
        host === 'admin.localhost';
      if (parsed.protocol === 'http:' && isLocal) {
        return true;
      }
      if (parsed.protocol === 'https:') {
        if (
          isLocal ||
          host === 'lidini.com' ||
          host.endsWith('.lidini.com') ||
          host.endsWith('.run.app') ||
          host.endsWith('.aistudio.dev') ||
          host.endsWith('.web.app') ||
          host.endsWith('.firebaseapp.com')
        ) {
          return true;
        }
      }
    } catch {
      return false;
    }
  }

  return false;
}

export function normalizeRequestedScopes(
  rawScope: string | undefined,
  client: OAuthClientRecord
): string[] {
  const requested = String(rawScope || 'openid profile email')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedSet = new Set(client.allowedScopes);
  const filtered = requested.filter((s) => allowedSet.has(s));
  if (filtered.length === 0) {
    return client.allowedScopes.includes('openid') ? ['openid', 'profile', 'email'] : [...client.allowedScopes];
  }
  return Array.from(new Set(filtered));
}

export function isScopeRequiringStore(scopes: string[]): boolean {
  return scopes.some((s) => s === 'mcp:read' || s === 'mcp:write' || s.startsWith('store:'));
}

export async function getJwksDocument(prisma: PrismaClient) {
  const keys = await getOrCreateSigningKeysInRepo(prisma);
  return {
    keys: keys.map((k) => k.publicJwk),
  };
}

export async function issueOidcIdTokenAndAccessToken(params: {
  prisma: PrismaClient;
  user: UserIdentityRecord;
  client: OAuthClientRecord;
  scope: string;
  storeId?: string | null;
  resource?: string | null;
  nonce?: string | null;
  acr?: string | null;
  amr: string[];
  authTime: Date;
  familyId?: string;
  rotatedFromId?: string | null;
}): Promise<{
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  scope: string;
}> {
  const { prisma, user, client, scope, storeId, resource, nonce, acr, amr, authTime } = params;
  await ensureFirstPartyClientsInRepo(prisma);
  const keys = await getOrCreateSigningKeysInRepo(prisma);
  const signingKey = keys[0];
  const issuer = getOidcIssuer();
  const nowSec = Math.floor(Date.now() / 1000);
  const authTimeSec = Math.floor(authTime.getTime() / 1000);
  const familyId = params.familyId || `fam_${crypto.randomBytes(12).toString('hex')}`;
  const jti = `jti_${crypto.randomBytes(12).toString('hex')}`;

  const accessToken = signRs256Jwt(
    {
      iss: issuer,
      sub: user.id,
      aud: resource || client.clientId,
      client_id: client.clientId,
      scope,
      role: user.accountRole,
      sid: storeId || undefined,
      amr,
      acr: acr || (amr.includes('otp') ? 'urn:lidini:mfa' : 'urn:lidini:pwd'),
      auth_time: authTimeSec,
      jti,
      iat: nowSec,
      exp: nowSec + ACCESS_TOKEN_TTL_SECONDS,
    },
    signingKey.kid,
    signingKey.privatePem
  );

  await persistOAuthTokenInRepo(prisma, {
    rawToken: accessToken,
    tokenType: 'access',
    familyId,
    clientId: client.clientId,
    userId: user.id,
    storeId: storeId || null,
    scope,
    resource: resource || null,
    expiresAt: new Date((nowSec + ACCESS_TOKEN_TTL_SECONDS) * 1000),
  });

  const scopes = scope.split(/\s+/).filter(Boolean);
  let idToken: string | undefined;
  if (scopes.includes('openid')) {
    idToken = signRs256Jwt(
      {
        iss: issuer,
        sub: user.id,
        aud: client.clientId,
        exp: nowSec + ID_TOKEN_TTL_SECONDS,
        iat: nowSec,
        auth_time: authTimeSec,
        ...(nonce ? { nonce } : {}),
        acr: acr || (amr.includes('otp') ? 'urn:lidini:mfa' : 'urn:lidini:pwd'),
        amr,
        role: user.accountRole,
        mfa_enabled: user.mfaEnabled,
        email: user.email,
        email_verified: Boolean(user.emailVerifiedAt),
        name: user.fullName || user.email,
      },
      signingKey.kid,
      signingKey.privatePem
    );
  }

  let refreshToken: string | undefined;
  if (scopes.includes('offline_access') || scopes.includes('mcp:read') || scopes.includes('mcp:write')) {
    refreshToken = generateRandomToken('ldn_rt_', 36);
    await persistOAuthTokenInRepo(prisma, {
      rawToken: refreshToken,
      tokenType: 'refresh',
      familyId,
      clientId: client.clientId,
      userId: user.id,
      storeId: storeId || null,
      scope,
      resource: resource || null,
      rotatedFromId: params.rotatedFromId || null,
      expiresAt: new Date((nowSec + REFRESH_TOKEN_TTL_SECONDS) * 1000),
    });
  }

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    ...(idToken ? { id_token: idToken } : {}),
    scope,
  };
}

export interface VerifiedOidcAccessClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  client_id: string;
  scope: string;
  role: AccountRoleType;
  sid?: string;
  amr?: string[];
  auth_time?: number;
  exp: number;
}

export async function verifyOidcBearerToken(
  prisma: PrismaClient,
  rawToken: string
): Promise<{ ok: true; claims: VerifiedOidcAccessClaims } | { ok: false; error: string }> {
  const keys = await getOrCreateSigningKeysInRepo(prisma);
  const byKid = new Map<string, Record<string, unknown>>(keys.map((k) => [k.kid, k.publicJwk]));
  const claims = verifyRs256Jwt<VerifiedOidcAccessClaims & Record<string, unknown>>(
    rawToken,
    byKid
  );
  if (!claims || claims.iss !== getOidcIssuer()) {
    return { ok: false, error: 'Token OAuth inválido o expirado.' };
  }
  const stored = await findOAuthTokenByRawInRepo(prisma, rawToken);
  if (stored && (stored.revokedAt || stored.expiresAt <= new Date())) {
    return { ok: false, error: 'El token OAuth fue revocado o expiró.' };
  }
  return { ok: true, claims };
}

export function authenticateOAuthClient(
  client: OAuthClientRecord,
  providedSecret: string | undefined
): boolean {
  if (!client.clientSecretHash) {
    // Cliente público PKCE
    return true;
  }
  return verifyClientSecretHash(String(providedSecret || ''), client.clientSecretHash);
}

export async function createAuthorizeCodeForSession(params: {
  prisma: PrismaClient;
  client: OAuthClientRecord;
  user: UserIdentityRecord;
  idpSession: IdpSessionRecord;
  redirectUri: string;
  codeChallenge: string;
  state?: string | null;
  nonce?: string | null;
  scope: string;
  storeId?: string | null;
  resource?: string | null;
  acrValues?: string | null;
}): Promise<{ code: string; redirectTo: string }> {
  const rawCode = generateRandomToken('ldn_ac_', 32);
  const expiresAt = new Date(Date.now() + AUTH_CODE_TTL_MS);

  await createAuthorizationCodeInRepo(params.prisma, {
    rawCode,
    clientId: params.client.clientId,
    userId: params.user.id,
    storeId: params.storeId || null,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: 'S256',
    state: params.state || null,
    nonce: params.nonce || null,
    scope: params.scope,
    resource: params.resource || null,
    acr: params.acrValues || (params.idpSession.amr.includes('otp') ? 'urn:lidini:mfa' : 'urn:lidini:pwd'),
    amr: params.idpSession.amr,
    authTime: params.idpSession.authTime,
    expiresAt,
  });

  const target = new URL(params.redirectUri);
  target.searchParams.set('code', rawCode);
  if (params.state) {
    target.searchParams.set('state', params.state);
  }
  return { code: rawCode, redirectTo: target.toString() };
}

export async function exchangeCodeGrant(params: {
  prisma: PrismaClient;
  req: express.Request;
  client: OAuthClientRecord;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  resource?: string;
}) {
  const { prisma, req, client, code, redirectUri, codeVerifier, resource } = params;
  const authCode = await consumeAuthorizationCodeInRepo(prisma, code);
  if (!authCode) {
    return { ok: false as const, error: 'invalid_grant', description: 'Código expirado, inválido o ya utilizado.' };
  }
  if (authCode.clientId !== client.clientId) {
    return { ok: false as const, error: 'invalid_grant', description: 'El código no pertenece a este client_id.' };
  }
  if (authCode.redirectUri !== redirectUri) {
    return { ok: false as const, error: 'invalid_grant', description: 'redirect_uri no coincide exactamente.' };
  }
  if (!verifyPkceS256(codeVerifier, authCode.codeChallenge)) {
    return { ok: false as const, error: 'invalid_grant', description: 'code_verifier PKCE S256 inválido.' };
  }

  const user = await findUserIdentityByIdInRepo(prisma, authCode.userId);
  if (!user || !user.isActive) {
    return { ok: false as const, error: 'invalid_grant', description: 'Usuario inactivo o no encontrado.' };
  }

  const tokens = await issueOidcIdTokenAndAccessToken({
    prisma,
    user,
    client,
    scope: authCode.scope,
    storeId: authCode.storeId,
    resource: resource || authCode.resource,
    nonce: authCode.nonce,
    acr: authCode.acr,
    amr: authCode.amr,
    authTime: authCode.authTime,
  });

  await insertOAuthAuditLogInRepo(prisma, {
    actorUserId: user.id,
    clientId: client.clientId,
    action: 'TOKEN_ISSUED',
    targetType: 'oauth_client',
    targetId: client.clientId,
    ip: getRequestClientIp(req),
    userAgent: req.headers['user-agent'] || null,
    metadata: { grantType: 'authorization_code', scope: authCode.scope, amr: authCode.amr },
  });

  return { ok: true as const, tokens };
}

export async function exchangeRefreshGrant(params: {
  prisma: PrismaClient;
  req: express.Request;
  client: OAuthClientRecord;
  refreshToken: string;
  resource?: string;
}) {
  const { prisma, req, client, refreshToken, resource } = params;
  const stored = await findOAuthTokenByRawInRepo(prisma, refreshToken);
  if (!stored || stored.tokenType !== 'refresh') {
    return { ok: false as const, error: 'invalid_grant', description: 'refresh_token inválido.' };
  }
  if (stored.clientId !== client.clientId) {
    return { ok: false as const, error: 'invalid_grant', description: 'refresh_token no pertenece al cliente.' };
  }
  if (stored.revokedAt) {
    // Reuso detectado: revocar toda la familia por seguridad
    await revokeTokenFamilyInRepo(prisma, stored.familyId);
    await insertOAuthAuditLogInRepo(prisma, {
      actorUserId: stored.userId,
      clientId: client.clientId,
      action: 'REFRESH_TOKEN_REUSE_DETECTED',
      targetType: 'token_family',
      targetId: stored.familyId,
      ip: getRequestClientIp(req),
      userAgent: req.headers['user-agent'] || null,
    });
    return { ok: false as const, error: 'invalid_grant', description: 'refresh_token reutilizado o revocado.' };
  }
  if (stored.expiresAt <= new Date()) {
    return { ok: false as const, error: 'invalid_grant', description: 'refresh_token expirado.' };
  }

  await revokeSingleOAuthTokenInRepo(prisma, refreshToken);

  const user = await findUserIdentityByIdInRepo(prisma, stored.userId);
  if (!user || !user.isActive) {
    return { ok: false as const, error: 'invalid_grant', description: 'Usuario inactivo o no encontrado.' };
  }

  const tokens = await issueOidcIdTokenAndAccessToken({
    prisma,
    user,
    client,
    scope: stored.scope,
    storeId: stored.storeId,
    resource: resource || stored.resource,
    amr: user.mfaEnabled ? ['pwd', 'otp'] : ['pwd'],
    authTime: new Date(),
    familyId: stored.familyId,
    rotatedFromId: stored.id,
  });

  await insertOAuthAuditLogInRepo(prisma, {
    actorUserId: user.id,
    clientId: client.clientId,
    action: 'TOKEN_REFRESHED',
    targetType: 'token_family',
    targetId: stored.familyId,
    ip: getRequestClientIp(req),
    userAgent: req.headers['user-agent'] || null,
  });

  return { ok: true as const, tokens };
}

export async function generateMfaEnrollmentBundle(
  prisma: PrismaClient,
  user: UserIdentityRecord
): Promise<{ secret: string; otpauthUri: string; qrDataUrl: string }> {
  const secret = generateTotpSecret();
  const otpauthUri = buildTotpOtpAuthUri({
    email: user.email,
    secret,
    issuerLabel: 'Lidini',
  });
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 2 });
  await updateUserMfaInRepo(prisma, user.id, {
    mfaSecretEncrypted: encryptOidcSecret(secret),
    mfaEnabled: user.mfaEnabled,
  });
  return { secret, otpauthUri, qrDataUrl };
}

export async function verifyAndActivateUserTotp(params: {
  prisma: PrismaClient;
  user: UserIdentityRecord;
  code: string;
  idpSessionToken?: string | null;
  req: express.Request;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.user.mfaSecretEncrypted) {
    return { ok: false, error: 'Primero genera un código QR en configuración de seguridad.' };
  }
  let plainSecret = '';
  try {
    plainSecret = decryptOidcSecret(params.user.mfaSecretEncrypted);
  } catch {
    return { ok: false, error: 'No se pudo validar tu configuración de seguridad.' };
  }

  if (!verifyTotpCode(plainSecret, params.code)) {
    await insertOAuthAuditLogInRepo(params.prisma, {
      actorUserId: params.user.id,
      action: 'MFA_VERIFICATION_FAILED',
      ip: getRequestClientIp(params.req),
      userAgent: params.req.headers['user-agent'] || null,
    });
    return { ok: false, error: 'El código de 6 dígitos no es válido o expiró.' };
  }

  const now = new Date();
  await updateUserMfaInRepo(params.prisma, params.user.id, {
    mfaEnabled: true,
    mfaVerifiedAt: now,
  });

  if (params.idpSessionToken) {
    await upgradeIdpSessionMfaInRepo(params.prisma, params.idpSessionToken);
  }

  await insertOAuthAuditLogInRepo(params.prisma, {
    actorUserId: params.user.id,
    action: 'MFA_VERIFIED',
    ip: getRequestClientIp(params.req),
    userAgent: params.req.headers['user-agent'] || null,
  });

  return { ok: true };
}

export function buildLocalOidcSessionCookieValue(
  hostGroup: 'app' | 'admin',
  payload: LocalOidcSessionPayload
): string {
  const purpose = hostGroup === 'admin' ? 'lidini_admin_session_v1' : 'lidini_app_session_v1';
  return sealSignedEnvelope(purpose, payload as unknown as Record<string, unknown>);
}

export function readLocalOidcSessionFromReq(
  req: express.Request,
  hostGroup: 'app' | 'admin'
): LocalOidcSessionPayload | null {
  const cookieName = hostGroup === 'admin' ? ADMIN_SESSION_COOKIE : APP_SESSION_COOKIE;
  const purpose = hostGroup === 'admin' ? 'lidini_admin_session_v1' : 'lidini_app_session_v1';
  const raw = (req.cookies as Record<string, string> | undefined)?.[cookieName];
  const parsed = openSignedEnvelope<LocalOidcSessionPayload & Record<string, unknown>>(purpose, raw);
  if (!parsed) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof parsed.exp !== 'number' || parsed.exp <= nowSec) return null;
  return parsed;
}

export function isAdminSessionReauthFresh(session: LocalOidcSessionPayload | null): boolean {
  if (!session) return false;
  if (session.role !== 'super_admin') return false;
  if (!session.mfaVerified || !Array.isArray(session.amr) || !session.amr.includes('otp')) {
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  return nowSec - session.authTime <= ADMIN_REAUTH_MAX_AGE_SECONDS;
}

export function sealOidcTxCookie(payload: OidcTxCookiePayload): string {
  return sealSignedEnvelope('lidini_oidc_tx_v1', payload as unknown as Record<string, unknown>);
}

export function openOidcTxCookie(
  req: express.Request,
  cookieName: string = OIDC_TX_COOKIE
): OidcTxCookiePayload | null {
  const raw = (req.cookies as Record<string, string> | undefined)?.[cookieName];
  const parsed = openSignedEnvelope<OidcTxCookiePayload & Record<string, unknown>>(
    'lidini_oidc_tx_v1',
    raw
  );
  if (!parsed) return null;
  if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return parsed;
}

export function resolveIdpSessionTokenFromReq(req: express.Request): string {
  return String((req.cookies as Record<string, string> | undefined)?.[IDP_SESSION_COOKIE] || '').trim();
}

export async function getActiveIdpContext(prisma: PrismaClient, req: express.Request) {
  const token = resolveIdpSessionTokenFromReq(req);
  if (!token) return null;
  const session = await findValidIdpSessionInRepo(prisma, token);
  if (!session) return null;
  const user = await findUserIdentityByIdInRepo(prisma, session.userId);
  if (!user || !user.isActive) return null;
  return { token, session, user };
}

export function parseHostGroupFromReq(req: express.Request) {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  return parseHostHeader(rawHost);
}

export {
  ensureFirstPartyClientsInRepo,
  findOAuthClientByIdInRepo,
  createDynamicOAuthClientInRepo,
  createIdpSessionInRepo,
  revokeIdpSessionByTokenInRepo,
  revokeIdpSessionByIdInRepo,
  listUserIdpSessionsInRepo,
  findActiveConsentInRepo,
  upsertConsentInRepo,
  listUserConsentsInRepo,
  revokeUserConsentInRepo,
  revokeSingleOAuthTokenInRepo,
  insertOAuthAuditLogInRepo,
  findUserIdentityByIdInRepo,
  updateUserMfaInRepo,
  hashOidcToken,
};
