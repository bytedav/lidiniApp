import crypto from 'node:crypto';
import type express from 'express';
import type { PrismaClient } from '@prisma/client';
import { LRUCache } from 'lru-cache';
import { upsertDbUserSafe } from './authRepo';
import {
  createExpressSupabaseClient,
  invalidateUserCache,
  primeUserCache,
} from './authService';
import { upsertCustomerAccountFromAuthInRepo } from '../storefront_api/storefrontApiRepo';
import {
  issueCustomerOAuthAuthorizationCode,
  verifyGoogleIdTokenForCustomer,
} from '../storefront_api/storefrontApiService';

import {
  IDP_SESSION_COOKIE,
  IDP_SESSION_TTL_MS,
  createIdpSessionInRepo,
  getRequestClientIp,
  hashOidcToken,
  insertOAuthAuditLogInRepo,
  resolvePlatformUrlsForRequest,
  setHostOnlyCookie,
  validateRedirectToWhitelist,
} from '../oidc/oidcService';
import {
  generateRandomToken,
  openSignedEnvelope,
  sealSignedEnvelope,
} from '../oidc/oidcCrypto';
import { checkAndSetDistributedDedupKey } from '../../core/distributedStore';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALLBACK_PATH = '/api/auth/google/callback';
const GOOGLE_STATE_TTL_MS = 10 * 60 * 1000;

export interface CustomerOAuthGoogleParams {
  storeId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  state?: string;
}

interface GoogleOAuthStateEntry {
  jti?: string;
  purpose?: 'merchant' | 'customer_oauth' | 'idp_oidc';
  isPopup?: boolean;
  rawNonce: string;
  redirectUri: string;
  returnOrigin: string;
  idpReturnPath?: string;
  customerOAuth?: CustomerOAuthGoogleParams;
  createdAt: number;
}

const GOOGLE_OAUTH_STATE_PURPOSE = 'lidini_google_oauth_state_v1';
export const IDP_GOOGLE_HANDOFF_PURPOSE = 'lidini_idp_google_handoff_v1';

const googleOAuthStateStore = new LRUCache<string, GoogleOAuthStateEntry>({
  max: 2000,
  ttl: GOOGLE_STATE_TTL_MS,
});

function sealGoogleOAuthState(entry: GoogleOAuthStateEntry): string {
  const jti = entry.jti || crypto.randomBytes(18).toString('base64url');
  const payload: GoogleOAuthStateEntry & { jti: string; exp: number } = {
    ...entry,
    jti,
    exp: Math.floor((entry.createdAt + GOOGLE_STATE_TTL_MS) / 1000),
  };
  googleOAuthStateStore.set(hashStateToken(jti), payload);
  return sealSignedEnvelope(GOOGLE_OAUTH_STATE_PURPOSE, payload as unknown as Record<string, unknown>);
}

async function consumeGoogleOAuthState(rawState: string): Promise<GoogleOAuthStateEntry | undefined> {
  if (!rawState) return undefined;
  const legacyHash = hashStateToken(rawState);
  const legacyEntry = googleOAuthStateStore.get(legacyHash);
  if (legacyEntry) {
    googleOAuthStateStore.delete(legacyHash);
    return legacyEntry;
  }

  const sealed = openSignedEnvelope<Record<string, unknown>>(
    GOOGLE_OAUTH_STATE_PURPOSE,
    rawState
  ) as (GoogleOAuthStateEntry & { jti?: string; exp?: number }) | null;
  if (!sealed || !sealed.jti) return undefined;
  if (typeof sealed.exp === 'number' && sealed.exp <= Math.floor(Date.now() / 1000)) {
    return undefined;
  }
  const jtiHash = hashStateToken(sealed.jti);
  googleOAuthStateStore.delete(jtiHash);
  const isDuplicate = await checkAndSetDistributedDedupKey(
    'google_oauth_state',
    sealed.jti,
    GOOGLE_STATE_TTL_MS
  ).catch(() => false);
  if (isDuplicate) {
    return undefined;
  }
  return sealed;
}

function getConfiguredGoogleCredentials(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isDirectGoogleOAuthConfigured(): boolean {
  return Boolean(getConfiguredGoogleCredentials());
}

export function isSupabaseClientAuthConfigured(): boolean {
  const url = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = String(
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
  ).trim();
  return Boolean(url && key && !url.includes('placeholder'));
}

export function shouldUseDirectGoogleOAuth(req: express.Request): boolean {
  if (!getConfiguredGoogleCredentials()) return false;
  const reqOrigin = resolveOriginFromRequest(req);
  const reqParsed = parseSafeHttpOrigin(reqOrigin);
  const configuredRedirect = parseSafeHttpOrigin(process.env.GOOGLE_REDIRECT_URI);
  const isPreviewOrLocal =
    !reqParsed || /ais-dev-|ais-pre-|localhost|127\.0\.0\.1/i.test(reqParsed.host);

  if (isPreviewOrLocal) {
    if (
      configuredRedirect &&
      reqParsed &&
      configuredRedirect.host.toLowerCase() === reqParsed.host.toLowerCase()
    ) {
      return true;
    }
    return process.env.GOOGLE_OAUTH_ALLOW_PREVIEW_DIRECT === 'true';
  }

  return true;
}

export function getCustomerGoogleOAuthMode(
  req: express.Request
): 'direct_google' | 'supabase_fallback' | null {
  if (shouldUseDirectGoogleOAuth(req)) return 'direct_google';
  if (isSupabaseClientAuthConfigured()) return 'supabase_fallback';
  return null;
}

function hashStateToken(rawState: string): string {
  return crypto.createHash('sha256').update(rawState).digest('hex');
}

function parseSafeHttpOrigin(raw?: string | null): URL | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolveOriginFromRequest(req: express.Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';

  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();

  if (rawHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(rawHost)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(?::\d+)?$/i.test(rawHost);
    return `${isLocal ? proto : forwardedProto || 'https'}://${rawHost}`;
  }

  const appUrl = parseSafeHttpOrigin(process.env.APP_URL);
  return appUrl ? appUrl.origin : `http://localhost:${process.env.PORT || 3000}`;
}

function resolveGoogleRedirectAndReturnOrigin(
  req: express.Request,
  clientOrigin?: string | null,
  preferAccountsHost?: boolean
): { redirectUri: string; returnOrigin: string } {
  const reqOrigin = resolveOriginFromRequest(req);
  const reqParsed = parseSafeHttpOrigin(reqOrigin);
  const urls = resolvePlatformUrlsForRequest(req);
  const accountsParsed = parseSafeHttpOrigin(urls.accountsUrl);
  const appUrlParsed = parseSafeHttpOrigin(process.env.APP_URL || urls.appUrl);
  const clientParsed = parseSafeHttpOrigin(clientOrigin);

  let returnOrigin = preferAccountsHost && accountsParsed ? accountsParsed.origin : reqOrigin;
  if (clientParsed) {
    const allowedHosts = new Set(
      [reqParsed?.host, accountsParsed?.host, appUrlParsed?.host]
        .filter(Boolean)
        .map((h) => String(h).toLowerCase())
    );
    if (allowedHosts.has(clientParsed.host.toLowerCase())) {
      returnOrigin = clientParsed.origin;
    }
  }

  const configuredRedirect = parseSafeHttpOrigin(process.env.GOOGLE_REDIRECT_URI);
  const isPreviewOrLocal =
    !reqParsed || /ais-dev-|ais-pre-|localhost|127\.0\.0\.1/i.test(reqParsed.host);

  if (
    configuredRedirect &&
    (!isPreviewOrLocal ||
      (reqParsed && configuredRedirect.host.toLowerCase() === reqParsed.host.toLowerCase()))
  ) {
    return {
      redirectUri: configuredRedirect.toString().replace(/\/+$/, ''),
      returnOrigin,
    };
  }

  const callbackBase =
    preferAccountsHost && accountsParsed ? accountsParsed.origin : returnOrigin;
  return {
    redirectUri: `${callbackBase.replace(/\/+$/, '')}${GOOGLE_CALLBACK_PATH}`,
    returnOrigin,
  };
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildDirectGoogleCallbackHtml(params: {
  ok: boolean;
  isPopup?: boolean;
  title: string;
  subtitle: string;
  returnOrigin: string;
  payload: Record<string, any>;
}): string {
  const serializedPayload = serializeForScript(params.payload);
  const serializedOrigin = serializeForScript(params.returnOrigin);
  const isPopupJson = params.isPopup ? 'true' : 'false';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)} · Lidini</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #062019;
      color: #0f172a;
      padding: 20px;
    }
    .card {
      max-width: 400px;
      width: 100%;
      background: #ffffff;
      border-radius: 18px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 14px;
      background: ${params.ok ? '#ecfdf5' : '#fef2f2'};
      color: ${params.ok ? '#164e43' : '#dc2626'};
    }
    h1 { font-size: 18px; margin: 0 0 8px; color: #0f172a; }
    p { font-size: 13.5px; color: #475569; margin: 0 0 18px; line-height: 1.45; }
    button {
      border: 0;
      border-radius: 10px;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      background: #164e43;
      color: #ffffff;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${params.ok ? '✓' : '!'}</div>
    <h1>${escapeHtml(params.title)}</h1>
    <p>${escapeHtml(params.subtitle)}</p>
    <button type="button" onclick="window.close()">Cerrar ventana</button>
  </div>
  <script>
    (function () {
      var payload = ${serializedPayload};
      var targetOrigin = ${serializedOrigin} || window.location.origin;
      var isPopup = ${isPopupJson};
      try {
        if (isPopup && window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          window.setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 200);
          return;
        }
      } catch (e) {}
      try {
        var baseReturn = targetOrigin || window.location.origin;
        if (payload && payload.error) {
          var errQs = new URLSearchParams({
            error: String(payload.error || 'oauth_error'),
            error_description: String(payload.errorDescription || '')
          });
          window.location.replace(baseReturn.replace(/\/+$/, '') + '/auth/callback?' + errQs.toString());
        } else {
          window.location.replace(baseReturn.replace(/\/+$/, '') + '/auth/callback');
        }
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

function buildCustomerOAuthCallbackResponseHtml(params: {
  ok: boolean;
  isPopup?: boolean;
  title: string;
  subtitle: string;
  redirectTo: string;
  returnOrigin: string;
  error?: string;
}): string {
  const safeHref = escapeHtml(params.redirectTo);
  const serializedTarget = serializeForScript(params.redirectTo);
  const serializedOrigin = serializeForScript(params.returnOrigin);
  const serializedPayload = serializeForScript({
    type: 'LIDINI_CUSTOMER_GOOGLE_OAUTH_CALLBACK',
    ok: params.ok,
    redirectTo: params.ok ? params.redirectTo : undefined,
    error: params.error || (!params.ok ? params.subtitle : undefined),
  });
  const isPopupJson = params.isPopup ? 'true' : 'false';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)} · Lidini</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f5f6f3;
      color: #0f172a;
      padding: 20px;
    }
    .card {
      max-width: 400px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 18px 45px rgba(15, 23, 42, 0.08);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 14px;
      background: ${params.ok ? '#ecfdf5' : '#fef2f2'};
      color: ${params.ok ? '#164e43' : '#dc2626'};
    }
    h1 { font-size: 18px; margin: 0 0 8px; color: #0f172a; }
    p { font-size: 13.5px; color: #475569; margin: 0 0 18px; line-height: 1.45; }
    a.btn {
      display: inline-block;
      text-decoration: none;
      border-radius: 10px;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      background: #164e43;
      color: #ffffff;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${params.ok ? '✓' : '!'}</div>
    <h1>${escapeHtml(params.title)}</h1>
    <p>${escapeHtml(params.subtitle)}</p>
    <a class="btn" href="${safeHref}">Continuar</a>
  </div>
  <script>
    (function () {
      var payload = ${serializedPayload};
      var targetOrigin = ${serializedOrigin} || window.location.origin;
      var isPopup = ${isPopupJson};
      try {
        if (isPopup && window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          window.setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 200);
          return;
        }
      } catch (e) {}
      var target = ${serializedTarget};
      try {
        var parsed = new URL(target);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          window.location.replace(parsed.toString());
        }
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

function buildCustomerAuthorizeReturnUrl(
  returnOrigin: string,
  customerOAuth: CustomerOAuthGoogleParams,
  googleErrorMessage?: string
): string {
  const url = new URL('/oauth/authorize', returnOrigin);
  url.searchParams.set('client_id', customerOAuth.clientId);
  url.searchParams.set('redirect_uri', customerOAuth.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('code_challenge', customerOAuth.codeChallenge);
  url.searchParams.set('code_challenge_method', customerOAuth.codeChallengeMethod || 'S256');
  if (customerOAuth.state) url.searchParams.set('state', customerOAuth.state);
  if (customerOAuth.scope) url.searchParams.set('scope', customerOAuth.scope);
  if (googleErrorMessage) url.searchParams.set('google_error', googleErrorMessage);
  return url.toString();
}

function verifyGoogleIdTokenNonce(idToken: string, rawNonce: string): boolean {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return false;
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((parts[1].length + 3) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    const tokenNonce = typeof payload?.nonce === 'string' ? payload.nonce : '';
    const expectedNonce = crypto.createHash('sha256').update(rawNonce).digest('hex');
    const a = Buffer.from(tokenNonce, 'utf8');
    const b = Buffer.from(expectedNonce, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function startDirectGoogleOAuth(params: {
  req: express.Request;
  clientOrigin?: string | null;
  isPopup?: boolean;
  purpose?: 'merchant' | 'idp_oidc';
  idpReturnPath?: string | null;
}): { status: number; body: Record<string, any> } {
  const creds = getConfiguredGoogleCredentials();
  if (!creds || !shouldUseDirectGoogleOAuth(params.req)) {
    return {
      status: 200,
      body: {
        success: true,
        mode: 'supabase_fallback',
      },
    };
  }

  const isIdp = params.purpose === 'idp_oidc';
  const { redirectUri, returnOrigin } = resolveGoogleRedirectAndReturnOrigin(
    params.req,
    params.clientOrigin,
    isIdp
  );

  const rawNonce = crypto.randomBytes(32).toString('base64url');
  const hashedNonce = crypto.createHash('sha256').update(rawNonce).digest('hex');
  const safeIdpReturn = isIdp
    ? validateRedirectToWhitelist(params.idpReturnPath, params.req) || '/settings'
    : undefined;

  const rawState = sealGoogleOAuthState({
    purpose: isIdp ? 'idp_oidc' : 'merchant',
    isPopup: Boolean(params.isPopup),
    rawNonce,
    redirectUri,
    returnOrigin,
    idpReturnPath: safeIdpReturn,
    createdAt: Date.now(),
  });

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', creds.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', rawState);
  authUrl.searchParams.set('nonce', hashedNonce);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'select_account');

  return {
    status: 200,
    body: {
      success: true,
      mode: 'direct_google',
      authUrl: authUrl.toString(),
      redirectUri,
    },
  };
}

export function startCustomerDirectGoogleOAuth(params: {
  req: express.Request;
  customerOAuth: CustomerOAuthGoogleParams;
  clientOrigin?: string | null;
  isPopup?: boolean;
}):
  | { ok: true; mode: 'direct_google'; authUrl: string }
  | { ok: true; mode: 'supabase_fallback' }
  | { ok: false; status: number; error: string } {
  const creds = getConfiguredGoogleCredentials();
  if (!creds || !shouldUseDirectGoogleOAuth(params.req)) {
    if (isSupabaseClientAuthConfigured()) {
      return { ok: true, mode: 'supabase_fallback' };
    }
    return {
      ok: false,
      status: 503,
      error:
        'El acceso con Google no está disponible en este momento. Usa tu correo o teléfono con contraseña.',
    };
  }

  const { redirectUri, returnOrigin } = resolveGoogleRedirectAndReturnOrigin(
    params.req,
    params.clientOrigin,
    true
  );

  const rawNonce = crypto.randomBytes(32).toString('base64url');
  const hashedNonce = crypto.createHash('sha256').update(rawNonce).digest('hex');

  const rawState = sealGoogleOAuthState({
    purpose: 'customer_oauth',
    isPopup: Boolean(params.isPopup),
    rawNonce,
    redirectUri,
    returnOrigin,
    customerOAuth: params.customerOAuth,
    createdAt: Date.now(),
  });

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', creds.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', rawState);
  authUrl.searchParams.set('nonce', hashedNonce);
  authUrl.searchParams.set('prompt', 'select_account');

  return { ok: true, mode: 'direct_google', authUrl: authUrl.toString() };
}

export async function handleDirectGoogleOAuthCallback(params: {
  prisma: PrismaClient;
  req: express.Request;
  res: express.Response;
}): Promise<{ status: number; html: string }> {
  const { prisma, req, res } = params;
  const fallbackOrigin = resolveOriginFromRequest(req);

  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const error = typeof req.query.error === 'string' ? req.query.error.trim() : '';
  const errorDescription =
    typeof req.query.error_description === 'string'
      ? req.query.error_description.trim()
      : '';

  const stateEntry = await consumeGoogleOAuthState(state);

  const returnOrigin = stateEntry?.returnOrigin || fallbackOrigin;

  if (stateEntry?.purpose === 'customer_oauth' && stateEntry.customerOAuth) {
    const custCtx = stateEntry.customerOAuth;
    const isCustPopup = Boolean(stateEntry.isPopup);
    if (error) {
      const msg =
        error === 'access_denied'
          ? 'Cancelaste el inicio de sesión con Google.'
          : 'No se pudo completar el inicio de sesión con Google.';
      return {
        status: 200,
        html: buildCustomerOAuthCallbackResponseHtml({
          ok: false,
          isPopup: isCustPopup,
          title: 'Volviendo a Lidini',
          subtitle: msg,
          redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, msg),
          returnOrigin,
          error: msg,
        }),
      };
    }

    const creds = getConfiguredGoogleCredentials();
    if (!code || !creds) {
      const msg = 'La autorización con Google expiró. Inténtalo nuevamente.';
      return {
        status: 400,
        html: buildCustomerOAuthCallbackResponseHtml({
          ok: false,
          isPopup: isCustPopup,
          title: 'Sesión expirada',
          subtitle: msg,
          redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, msg),
          returnOrigin,
          error: msg,
        }),
      };
    }

    try {
      const tokenBody = new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: stateEntry.redirectUri,
        grant_type: 'authorization_code',
      });
      const googleTokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const tokenJson: any = await googleTokenRes.json().catch(() => null);
      const idToken = typeof tokenJson?.id_token === 'string' ? tokenJson.id_token.trim() : '';

      if (!googleTokenRes.ok || !idToken) {
        const msg = 'No se pudo validar la respuesta de Google. Inténtalo nuevamente.';
        return {
          status: 400,
          html: buildCustomerOAuthCallbackResponseHtml({
            ok: false,
            isPopup: isCustPopup,
            title: 'Error validando Google',
            subtitle: msg,
            redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, msg),
            returnOrigin,
            error: msg,
          }),
        };
      }

      if (!verifyGoogleIdTokenNonce(idToken, stateEntry.rawNonce)) {
        const msg = 'La verificación de seguridad de Google falló. Intenta nuevamente.';
        return {
          status: 401,
          html: buildCustomerOAuthCallbackResponseHtml({
            ok: false,
            isPopup: isCustPopup,
            title: 'Verificación fallida',
            subtitle: msg,
            redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, msg),
            returnOrigin,
            error: msg,
          }),
        };
      }

      const verified = await verifyGoogleIdTokenForCustomer(idToken);
      if (!verified.ok) {
        return {
          status: verified.status,
          html: buildCustomerOAuthCallbackResponseHtml({
            ok: false,
            isPopup: isCustPopup,
            title: 'Cuenta de Google no válida',
            subtitle: verified.error,
            redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, verified.error),
            returnOrigin,
            error: verified.error,
          }),
        };
      }

      const account = await upsertCustomerAccountFromAuthInRepo(prisma, {
        googleSub: verified.sub,
        emailNormalized: verified.emailNormalized,
        markEmailVerified: true,
        fullName: verified.fullName,
        avatarUrl: verified.avatarUrl,
      });

      const issued = await issueCustomerOAuthAuthorizationCode(prisma, {
        storeId: custCtx.storeId,
        customerAccountId: account.id,
        redirectUri: custCtx.redirectUri,
        codeChallenge: custCtx.codeChallenge,
        codeChallengeMethod: custCtx.codeChallengeMethod,
        scope: custCtx.scope,
        state: custCtx.state,
      });

      return {
        status: 200,
        html: buildCustomerOAuthCallbackResponseHtml({
          ok: true,
          isPopup: isCustPopup,
          title: 'Acceso autorizado',
          subtitle: 'Tu cuenta de Google fue verificada. Volviendo a la tienda...',
          redirectTo: issued.redirectTo,
          returnOrigin,
        }),
      };
    } catch (err: any) {
      console.error('[Customer Google OAuth] Callback error:', err?.message || err);
      const msg = 'Ocurrió un error al conectar con Google. Inténtalo nuevamente.';
      return {
        status: 500,
        html: buildCustomerOAuthCallbackResponseHtml({
          ok: false,
          isPopup: isCustPopup,
          title: 'Error de conexión',
          subtitle: msg,
          redirectTo: buildCustomerAuthorizeReturnUrl(returnOrigin, custCtx, msg),
          returnOrigin,
          error: msg,
        }),
      };
    }
  }

  if (error) {
    const isCancelled = error === 'access_denied';
    return {
      status: 200,
      html: buildDirectGoogleCallbackHtml({
        ok: false,
        isPopup: Boolean(stateEntry?.isPopup),
        title: isCancelled ? 'Acceso cancelado' : 'No se pudo completar el acceso',
        subtitle: isCancelled
          ? 'Cancelaste el inicio de sesión con Google.'
          : 'Puedes cerrar esta ventana e intentarlo nuevamente.',
        returnOrigin,
        payload: {
          type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
          error,
          errorCode: error,
          errorDescription:
            errorDescription ||
            (isCancelled
              ? 'Se canceló el inicio de sesión con Google.'
              : 'No se pudo completar el inicio de sesión con Google.'),
        },
      }),
    };
  }

  if (!code || !stateEntry) {
    return {
      status: 400,
      html: buildDirectGoogleCallbackHtml({
        ok: false,
        title: 'Sesión de acceso inválida o expirada',
        subtitle: 'Cierra esta ventana e intenta iniciar sesión con Google nuevamente.',
        returnOrigin,
        payload: {
          type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
          error: 'invalid_state',
          errorCode: 'invalid_state',
          errorDescription: 'La solicitud de Google expiró o no es válida. Inténtalo nuevamente.',
        },
      }),
    };
  }

  const creds = getConfiguredGoogleCredentials();
  if (!creds) {
    return {
      status: 503,
      html: buildDirectGoogleCallbackHtml({
        ok: false,
        isPopup: Boolean(stateEntry?.isPopup),
        title: 'Inicio con Google no disponible',
        subtitle: 'Intenta iniciar sesión con tu correo y contraseña.',
        returnOrigin,
        payload: {
          type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
          error: 'oauth_not_configured',
          errorCode: 'oauth_not_configured',
          errorDescription: 'El inicio de sesión con Google no está disponible en este momento.',
        },
      }),
    };
  }

  try {
    const tokenBody = new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: stateEntry.redirectUri,
      grant_type: 'authorization_code',
    });

    const googleTokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    const tokenJson: any = await googleTokenRes.json().catch(() => null);
    const idToken = typeof tokenJson?.id_token === 'string' ? tokenJson.id_token.trim() : '';

    if (!googleTokenRes.ok || !idToken) {
      const googleErr = String(tokenJson?.error_description || tokenJson?.error || '').trim();
      console.warn('[Google OAuth Direct] Token exchange failed:', googleTokenRes.status, googleErr);
      return {
        status: 400,
        html: buildDirectGoogleCallbackHtml({
          ok: false,
          isPopup: Boolean(stateEntry?.isPopup),
          title: 'No se pudo validar con Google',
          subtitle: 'Cierra esta ventana e intenta nuevamente.',
          returnOrigin,
          payload: {
            type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
            error: 'token_exchange_failed',
            errorCode: 'token_exchange_failed',
            errorDescription:
              'No se pudo intercambiar la autorización con Google. Inténtalo nuevamente.',
          },
        }),
      };
    }

    const supabaseClient = createExpressSupabaseClient(req, res, {
      ignoreRequestCookies: true,
      skipCodeVerifierCookies: true,
    });

    const { data: authData, error: authErr } = await supabaseClient.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
      nonce: stateEntry.rawNonce,
    });

    if (authErr || !authData?.session?.access_token || !authData?.user) {
      console.warn('[Google OAuth Direct] Supabase signInWithIdToken failed:', authErr?.message);
      return {
        status: 400,
        html: buildDirectGoogleCallbackHtml({
          ok: false,
          isPopup: Boolean(stateEntry?.isPopup),
          title: 'No se pudo iniciar sesión en Lidini',
          subtitle: 'Cierra esta ventana e intenta nuevamente.',
          returnOrigin,
          payload: {
            type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
            error: 'supabase_id_token_error',
            errorCode: 'supabase_id_token_error',
            errorDescription:
              'No se pudo vincular tu cuenta de Google. Inténtalo nuevamente.',
          },
        }),
      };
    }

    const user = authData.user;
    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const googleName = String(
      (user.user_metadata as any)?.full_name || (user.user_metadata as any)?.name || ''
    ).trim();

    if (user.id && cleanEmail) {
      const dbUser = await upsertDbUserSafe(prisma, user.id, cleanEmail, googleName).catch(
        () => null
      );
      if (dbUser) {
        invalidateUserCache(user.id);
        primeUserCache(dbUser, user.id);
      }

      if (stateEntry.purpose === 'idp_oidc') {
        const actorId = dbUser?.id || user.id;
        const urls = resolvePlatformUrlsForRequest(req);
        const accountsOrigin = new URL(urls.accountsUrl).origin.replace(/\/+$/, '');
        const currentOrigin = resolveOriginFromRequest(req).replace(/\/+$/, '');
        const nextHref = stateEntry.idpReturnPath || '/settings';
        const resolvedRedirect = nextHref.startsWith('http')
          ? nextHref
          : `${accountsOrigin}${nextHref.startsWith('/') ? nextHref : `/${nextHref}`}`;

        // Si el callback corrió en el host configurado (ej. app.lidini.com) y el IdP vive en accounts.*,
        // emitimos un ticket firmado de un solo uso (60s) para fijar la cookie host-only en accounts.*.
        if (currentOrigin.toLowerCase() !== accountsOrigin.toLowerCase()) {
          const handoffTicket = sealSignedEnvelope(IDP_GOOGLE_HANDOFF_PURPOSE, {
            jti: crypto.randomBytes(18).toString('base64url'),
            userId: actorId,
            next: resolvedRedirect,
            exp: Math.floor(Date.now() / 1000) + 60,
          });
          const completeUrl = `${accountsOrigin}/api/idp/google/complete?ticket=${encodeURIComponent(
            handoffTicket
          )}`;
          return {
            status: 200,
            html: buildCustomerOAuthCallbackResponseHtml({
              ok: true,
              isPopup: Boolean(stateEntry.isPopup),
              title: 'Sesión iniciada con Google',
              subtitle: 'Redirigiendo a tu cuenta de Lidini...',
              redirectTo: completeUrl,
              returnOrigin: accountsOrigin,
            }),
          };
        }

        const rawSessionToken = generateRandomToken('ldn_idp_', 36);
        await createIdpSessionInRepo(prisma, {
          rawToken: rawSessionToken,
          userId: actorId,
          amr: ['pwd', 'google'],
          userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
          ipHash: hashOidcToken(getRequestClientIp(req)),
          expiresAt: new Date(Date.now() + IDP_SESSION_TTL_MS),
        });
        setHostOnlyCookie(req, res, IDP_SESSION_COOKIE, rawSessionToken, IDP_SESSION_TTL_MS);
        await insertOAuthAuditLogInRepo(prisma, {
          actorUserId: actorId,
          action: 'IDP_GOOGLE_SIGNIN',
          ip: getRequestClientIp(req),
          userAgent: req.headers['user-agent'] || null,
        });
        return {
          status: 200,
          html: buildCustomerOAuthCallbackResponseHtml({
            ok: true,
            isPopup: Boolean(stateEntry.isPopup),
            title: 'Sesión iniciada con Google',
            subtitle: 'Redirigiendo de vuelta a Lidini...',
            redirectTo: resolvedRedirect,
            returnOrigin: accountsOrigin,
          }),
        };
      }
    }

    return {
      status: 200,
      html: buildDirectGoogleCallbackHtml({
        ok: true,
        isPopup: Boolean(stateEntry?.isPopup),
        title: 'Conectando con Lidini',
        subtitle: 'Tu cuenta de Google fue verificada. Volviendo a Lidini...',
        returnOrigin,
        payload: {
          type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
          accessToken: authData.session.access_token,
          refreshToken: authData.session.refresh_token,
          expiresAt: authData.session.expires_at,
        },
      }),
    };
  } catch (err: any) {
    console.error('[Google OAuth Direct] Unexpected callback error:', err?.message || err);
    return {
      status: 500,
      html: buildDirectGoogleCallbackHtml({
        ok: false,
        isPopup: Boolean(stateEntry?.isPopup),
        title: 'Error de conexión con Google',
        subtitle: 'Ocurrió un error temporal. Cierra esta ventana e intenta nuevamente.',
        returnOrigin,
        payload: {
          type: 'LIDINI_GOOGLE_OAUTH_CALLBACK',
          error: 'internal_error',
          errorCode: 'internal_error',
          errorDescription: 'Ocurrió un error al conectar con Google. Inténtalo nuevamente.',
        },
      }),
    };
  }
}
