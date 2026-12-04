import crypto from 'node:crypto';
import type { Request } from 'express';
import { normalizePublicIntegrationOrigin } from '../../../lib/publicOrigin';
import { createDistributedCache } from '../../core';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

const MCP_CLIENT_PREFIX = 'ldn_mcp_cli_';
const MCP_CLIENT_SECRET_PREFIX = 'ldn_mcp_sec_';
const MCP_AUTH_CODE_PREFIX = 'ldn_mcp_ac_';
export const MCP_ACCESS_TOKEN_PREFIX = 'ldn_mcp_at_';
export const MCP_REFRESH_TOKEN_PREFIX = 'ldn_mcp_rt_';

const MCP_ACCESS_TTL_SECONDS = 60 * 60; // 1 hora
const MCP_REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 días
const MCP_AUTH_CODE_TTL_SECONDS = 5 * 60; // 5 minutos

export const MCP_SUPPORTED_SCOPES = ['mcp:read', 'mcp:write'] as const;

const consumedAuthCodesCache = createDistributedCache<{ usedAt: number }>({
  namespace: 'mcp_oauth_used_codes',
  max: 10_000,
  ttlMs: 10 * 60_000,
});

const revokedMcpTokensCache = createDistributedCache<{ revokedAt: number }>({
  namespace: 'mcp_oauth_revoked',
  max: 10_000,
  ttlMs: 31 * 24 * 60 * 60_000,
});

function getMcpSigningSecret(): string {
  return (
    String(process.env.MCP_OAUTH_SECRET || '').trim() ||
    String(process.env.PRIVATE_MEDIA_SECRET || '').trim() ||
    String(process.env.MP_TOKEN_ENCRYPTION_SECRET || '').trim() ||
    String(process.env.CUSTOMER_JWT_SECRET || '').trim() ||
    EPHEMERAL_FALLBACK_SECRET
  );
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signEnvelope(purpose: string, payload: Record<string, unknown>): string {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getMcpSigningSecret())
    .update(`${purpose}:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyEnvelope<T extends Record<string, unknown>>(
  purpose: string,
  prefix: string,
  rawToken: string
): T | null {
  if (!rawToken || !rawToken.startsWith(prefix)) return null;
  const body = rawToken.slice(prefix.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= body.length - 1) return null;

  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getMcpSigningSecret())
    .update(`${purpose}:${encoded}`)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as T;
  } catch {
    return null;
  }
}

function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(codeChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isPrivateOrReservedNonLoopbackIp(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === '0.0.0.0' || h === '169.254.169.254') return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validateMcpRedirectUri(rawUri: string): {
  ok: boolean;
  normalized?: string;
  origin?: string;
  error?: string;
} {
  try {
    const url = new URL(rawUri.trim());
    if (url.hash) {
      return { ok: false, error: 'redirect_uri no puede contener fragmentos (#).' };
    }
    if (url.username || url.password) {
      return { ok: false, error: 'redirect_uri no puede incluir credenciales embebidas.' };
    }
    const host = url.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

    if (url.protocol === 'https:') {
      if (isPrivateOrReservedNonLoopbackIp(host)) {
        return { ok: false, error: 'redirect_uri apunta a una dirección privada no permitida.' };
      }
      return { ok: true, normalized: url.toString(), origin: url.origin };
    }

    if (url.protocol === 'http:' && isLoopback) {
      return { ok: true, normalized: url.toString(), origin: url.origin };
    }

    return {
      ok: false,
      error: 'redirect_uri debe usar HTTPS (o http://localhost / http://127.0.0.1 para clientes locales).',
    };
  } catch {
    return { ok: false, error: 'redirect_uri no es una URL válida.' };
  }
}

export function resolveMcpOrigin(req: Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  const isValidHost = /^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)(:\d{1,5})?$/.test(rawHost);
  if (rawHost && isValidHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) {
    const rawProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'http' || rawProto === 'https'
      ? rawProto
      : req.protocol === 'http' || req.protocol === 'https'
        ? req.protocol
        : 'https';
    return normalizePublicIntegrationOrigin(`${proto}://${rawHost}`);
  }
  const envUrl = String(process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim();
  if (envUrl) return normalizePublicIntegrationOrigin(envUrl);
  if (rawHost && isValidHost) {
    return `http://${rawHost}`.replace(/\/+$/, '');
  }
  return 'https://app.lidini.com';
}

export function normalizeMcpScopes(rawScope: string | undefined): string {
  const requested = String(rawScope || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = requested.filter((s) =>
    (MCP_SUPPORTED_SCOPES as readonly string[]).includes(s)
  );
  if (allowed.length === 0) {
    return 'mcp:read mcp:write';
  }
  return Array.from(new Set(allowed)).join(' ');
}

export interface RegisteredMcpClientPayload {
  v: 1;
  jti: string;
  name: string;
  uris: string[];
  authMethod: 'none' | 'client_secret_post' | 'client_secret_basic';
  scope: string;
  iat: number;
}

function deriveClientSecret(clientId: string): string {
  const mac = crypto
    .createHmac('sha256', getMcpSigningSecret())
    .update(`mcp_client_secret:${clientId}`)
    .digest('base64url');
  return `${MCP_CLIENT_SECRET_PREFIX}${mac}`;
}

export function registerMcpOAuthClient(input: {
  client_name?: string;
  redirect_uris: string[];
  grant_types?: string[];
  response_types?: string[];
  token_endpoint_auth_method?: 'none' | 'client_secret_post' | 'client_secret_basic';
  scope?: string;
}):
  | { ok: true; registration: Record<string, any> }
  | { ok: false; error: string; errorCode: string } {
  const normalizedUris: string[] = [];
  for (const rawUri of input.redirect_uris) {
    const check = validateMcpRedirectUri(rawUri);
    if (!check.ok || !check.normalized) {
      return {
        ok: false,
        errorCode: 'invalid_redirect_uri',
        error: check.error || 'redirect_uri inválida.',
      };
    }
    normalizedUris.push(check.normalized);
  }

  const uniqueUris = Array.from(new Set(normalizedUris));
  const grantTypes = input.grant_types?.length
    ? input.grant_types
    : ['authorization_code', 'refresh_token'];
  if (!grantTypes.includes('authorization_code')) {
    return {
      ok: false,
      errorCode: 'invalid_client_metadata',
      error: 'grant_types debe incluir authorization_code.',
    };
  }

  const responseTypes = input.response_types?.length ? input.response_types : ['code'];
  if (!responseTypes.includes('code')) {
    return {
      ok: false,
      errorCode: 'invalid_client_metadata',
      error: 'response_types debe incluir code.',
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const authMethod = input.token_endpoint_auth_method || 'none';
  const clientName = (input.client_name || 'Cliente MCP').trim().slice(0, 120);
  const scope = normalizeMcpScopes(input.scope);

  const payload: RegisteredMcpClientPayload = {
    v: 1,
    jti: crypto.randomBytes(12).toString('base64url'),
    name: clientName,
    uris: uniqueUris,
    authMethod,
    scope,
    iat: nowSec,
  };

  const clientId = `${MCP_CLIENT_PREFIX}${signEnvelope('mcp_client', payload as any)}`;
  const registration: Record<string, any> = {
    client_id: clientId,
    client_id_issued_at: nowSec,
    client_name: clientName,
    redirect_uris: uniqueUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: authMethod,
    scope,
  };

  if (authMethod !== 'none') {
    registration.client_secret = deriveClientSecret(clientId);
    registration.client_secret_expires_at = 0;
  }

  return { ok: true, registration };
}

export function verifyRegisteredMcpClient(
  clientId: string,
  redirectUri?: string
):
  | {
      ok: true;
      client: RegisteredMcpClientPayload & { clientId: string; redirectOrigin?: string };
    }
  | { ok: false; error: string } {
  const payload = verifyEnvelope<RegisteredMcpClientPayload & Record<string, unknown>>(
    'mcp_client',
    MCP_CLIENT_PREFIX,
    clientId.trim()
  );
  if (!payload || payload.v !== 1 || !Array.isArray(payload.uris) || payload.uris.length === 0) {
    return { ok: false, error: 'client_id MCP inválido o no reconocido.' };
  }

  let redirectOrigin: string | undefined;
  if (redirectUri !== undefined) {
    const check = validateMcpRedirectUri(redirectUri);
    if (!check.ok || !check.normalized) {
      return { ok: false, error: check.error || 'redirect_uri inválida.' };
    }
    const matched = payload.uris.includes(check.normalized);
    if (!matched) {
      return {
        ok: false,
        error: 'redirect_uri no coincide con las URLs registradas para este cliente.',
      };
    }
    redirectOrigin = check.origin;
  }

  return {
    ok: true,
    client: {
      ...payload,
      clientId: clientId.trim(),
      redirectOrigin,
    },
  };
}

export function parseClientBasicAuthHeader(
  req: Request
): { clientId?: string; clientSecret?: string } {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.toLowerCase().startsWith('basic ')) return {};
  try {
    const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep === -1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, sep)),
      clientSecret: decodeURIComponent(decoded.slice(sep + 1)),
    };
  } catch {
    return {};
  }
}

export function verifyMcpClientAuthentication(
  client: RegisteredMcpClientPayload & { clientId: string },
  providedSecret?: string
): boolean {
  if (client.authMethod === 'none') {
    return !providedSecret;
  }
  if (!providedSecret) return false;
  const expected = deriveClientSecret(client.clientId);
  const a = Buffer.from(providedSecret, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface McpAuthCodePayload {
  v: 1;
  jti: string;
  uid: string;
  sid: string;
  cid: string;
  ru: string;
  cc: string;
  ccm: 'S256';
  sc: string;
  res?: string;
  iat: number;
  exp: number;
}

export function issueMcpAuthorizationCode(params: {
  userId: string;
  storeId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource?: string;
}): { code: string; redirectTo: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: McpAuthCodePayload = {
    v: 1,
    jti: crypto.randomBytes(16).toString('base64url'),
    uid: params.userId,
    sid: params.storeId,
    cid: params.clientId,
    ru: params.redirectUri,
    cc: params.codeChallenge,
    ccm: 'S256',
    sc: normalizeMcpScopes(params.scope),
    ...(params.resource ? { res: params.resource } : {}),
    iat: nowSec,
    exp: nowSec + MCP_AUTH_CODE_TTL_SECONDS,
  };

  const code = `${MCP_AUTH_CODE_PREFIX}${signEnvelope('mcp_code', payload as any)}`;
  return { code, redirectTo: '' };
}

export async function consumeAndVerifyMcpAuthorizationCode(params: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<
  | {
      ok: true;
      userId: string;
      storeId: string;
      clientId: string;
      scope: string;
      resource?: string;
    }
  | { ok: false; errorCode: string; error: string }
> {
  const payload = verifyEnvelope<McpAuthCodePayload & Record<string, unknown>>(
    'mcp_code',
    MCP_AUTH_CODE_PREFIX,
    params.code.trim()
  );
  if (!payload || payload.v !== 1) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'Código de autorización inválido.',
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'El código de autorización ha expirado.',
    };
  }

  if (payload.cid !== params.clientId.trim()) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'client_id no coincide con el código emitido.',
    };
  }

  const ruCheck = validateMcpRedirectUri(params.redirectUri);
  if (!ruCheck.ok || ruCheck.normalized !== payload.ru) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'redirect_uri no coincide con la solicitud de autorización.',
    };
  }

  if (payload.ccm !== 'S256' || !verifyPkceS256(params.codeVerifier.trim(), payload.cc)) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'Verificación PKCE (code_verifier) fallida.',
    };
  }

  const alreadyUsed = await consumedAuthCodesCache.get(payload.jti);
  if (alreadyUsed) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'El código de autorización ya fue utilizado.',
    };
  }
  await consumedAuthCodesCache.set(payload.jti, { usedAt: Date.now() });

  return {
    ok: true,
    userId: payload.uid,
    storeId: payload.sid,
    clientId: payload.cid,
    scope: payload.sc,
    resource: payload.res,
  };
}

export interface McpTokenPayload {
  v: 1;
  typ: 'access' | 'refresh';
  aud: 'lidini-mcp';
  jti: string;
  fam: string;
  uid: string;
  sid: string;
  cid: string;
  sc: string;
  res?: string;
  iat: number;
  exp: number;
}

export function issueMcpTokens(params: {
  userId: string;
  storeId: string;
  clientId: string;
  scope: string;
  resource?: string;
  familyId?: string;
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const scope = normalizeMcpScopes(params.scope);
  const familyId = params.familyId || crypto.randomBytes(12).toString('base64url');

  const accessPayload: McpTokenPayload = {
    v: 1,
    typ: 'access',
    aud: 'lidini-mcp',
    jti: crypto.randomBytes(16).toString('base64url'),
    fam: familyId,
    uid: params.userId,
    sid: params.storeId,
    cid: params.clientId,
    sc: scope,
    ...(params.resource ? { res: params.resource } : {}),
    iat: nowSec,
    exp: nowSec + MCP_ACCESS_TTL_SECONDS,
  };

  const refreshPayload: McpTokenPayload = {
    v: 1,
    typ: 'refresh',
    aud: 'lidini-mcp',
    jti: crypto.randomBytes(16).toString('base64url'),
    fam: familyId,
    uid: params.userId,
    sid: params.storeId,
    cid: params.clientId,
    sc: scope,
    ...(params.resource ? { res: params.resource } : {}),
    iat: nowSec,
    exp: nowSec + MCP_REFRESH_TTL_SECONDS,
  };

  const accessToken = `${MCP_ACCESS_TOKEN_PREFIX}${signEnvelope('mcp_at', accessPayload as any)}`;
  const refreshToken = `${MCP_REFRESH_TOKEN_PREFIX}${signEnvelope('mcp_rt', refreshPayload as any)}`;

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: MCP_ACCESS_TTL_SECONDS,
    refresh_token: refreshToken,
    scope,
  };
}

export async function verifyMcpAccessToken(rawToken: string): Promise<
  | { ok: true; payload: McpTokenPayload }
  | { ok: false; error: string }
> {
  const payload = verifyEnvelope<McpTokenPayload & Record<string, unknown>>(
    'mcp_at',
    MCP_ACCESS_TOKEN_PREFIX,
    rawToken.trim()
  );
  if (!payload || payload.v !== 1 || payload.typ !== 'access' || payload.aud !== 'lidini-mcp') {
    return { ok: false, error: 'Token OAuth MCP inválido.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
    return { ok: false, error: 'Token OAuth MCP expirado.' };
  }
  const [jtiRevoked, famRevoked] = await Promise.all([
    revokedMcpTokensCache.get(payload.jti),
    revokedMcpTokensCache.get(`fam:${payload.fam}`),
  ]);
  if (jtiRevoked || famRevoked) {
    return { ok: false, error: 'Token OAuth MCP revocado.' };
  }
  return { ok: true, payload };
}

export async function verifyAndRotateMcpRefreshToken(
  rawToken: string,
  expectedClientId?: string
): Promise<
  | { ok: true; payload: McpTokenPayload }
  | { ok: false; errorCode: string; error: string }
> {
  const payload = verifyEnvelope<McpTokenPayload & Record<string, unknown>>(
    'mcp_rt',
    MCP_REFRESH_TOKEN_PREFIX,
    rawToken.trim()
  );
  if (!payload || payload.v !== 1 || payload.typ !== 'refresh' || payload.aud !== 'lidini-mcp') {
    return { ok: false, errorCode: 'invalid_grant', error: 'refresh_token inválido.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
    return { ok: false, errorCode: 'invalid_grant', error: 'refresh_token expirado.' };
  }
  if (expectedClientId && payload.cid !== expectedClientId.trim()) {
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'refresh_token no pertenece a este client_id.',
    };
  }
  const [jtiRevoked, famRevoked, alreadyRotated] = await Promise.all([
    revokedMcpTokensCache.get(payload.jti),
    revokedMcpTokensCache.get(`fam:${payload.fam}`),
    revokedMcpTokensCache.get(`rot:${payload.jti}`),
  ]);
  if (alreadyRotated) {
    // Reuso de un refresh_token ya rotado: revocar toda la familia por seguridad
    if (payload.fam) {
      await revokedMcpTokensCache.set(`fam:${payload.fam}`, { revokedAt: Date.now() });
    }
    return {
      ok: false,
      errorCode: 'invalid_grant',
      error: 'refresh_token reutilizado; sesión revocada por seguridad.',
    };
  }
  if (jtiRevoked || famRevoked) {
    return { ok: false, errorCode: 'invalid_grant', error: 'refresh_token revocado.' };
  }
  await revokedMcpTokensCache.set(`rot:${payload.jti}`, { revokedAt: Date.now() });
  return { ok: true, payload };
}

export async function revokeMcpToken(rawToken: string): Promise<void> {
  const clean = rawToken.trim();
  const accessPayload = verifyEnvelope<McpTokenPayload & Record<string, unknown>>(
    'mcp_at',
    MCP_ACCESS_TOKEN_PREFIX,
    clean
  );
  if (accessPayload?.jti) {
    await revokedMcpTokensCache.set(accessPayload.jti, { revokedAt: Date.now() });
    return;
  }
  const refreshPayload = verifyEnvelope<McpTokenPayload & Record<string, unknown>>(
    'mcp_rt',
    MCP_REFRESH_TOKEN_PREFIX,
    clean
  );
  if (refreshPayload?.jti) {
    await revokedMcpTokensCache.set(refreshPayload.jti, { revokedAt: Date.now() });
    if (refreshPayload.fam) {
      await revokedMcpTokensCache.set(`fam:${refreshPayload.fam}`, { revokedAt: Date.now() });
    }
  }
}
