import type { Request } from 'express';
import type { PrismaClient } from '@prisma/client';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import { publishStoreInvalidate, type StoreInvalidateScope } from '../../chatbot/chatbotRealtime';
import { acquireDistributedLock } from '../../core';
import {
  decryptMpToken,
  encryptMpToken,
  generateOAuthStateToken,
  hashOAuthState,
} from './mercadoPagoCrypto';

const MP_AUTH_BASE_URL = 'https://auth.mercadopago.com/authorization';
const MP_OAUTH_TOKEN_URL = 'https://api.mercadopago.com/oauth/token';
const MP_USERS_ME_URL = 'https://api.mercadopago.com/users/me';
const MP_CALLBACK_PATH = '/api/payments/mercadopago/oauth/callback';
const MP_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MP_REFRESH_LEEWAY_MS = 5 * 60 * 1000;
const MP_PROACTIVE_REFRESH_LEEWAY_MS = 14 * 24 * 60 * 60 * 1000;
const MP_DAILY_REFRESH_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const MP_REFRESH_CLAIM_LEASE_MS = 2 * 60 * 1000;
const MP_TOKEN_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

const oauthStartLimiter = new SlidingWindowRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxHits: 15,
});

const oauthCallbackLimiter = new SlidingWindowRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxHits: 30,
});

const inFlightRefreshByStore = new Map<string, Promise<MpAccessTokenResult>>();

export interface RefreshExpiringTokensResult {
  checked: number;
  refreshed: number;
  skippedLocked: number;
  revoked: number;
  failed: number;
}

let dailyRefreshInFlight: Promise<RefreshExpiringTokensResult> | null = null;
let tokenRefreshMonitorStarted = false;
let tokenRefreshStartupTimer: ReturnType<typeof setTimeout> | null = null;
let tokenRefreshDailyInterval: ReturnType<typeof setInterval> | null = null;

export class MercadoPagoAuthError extends Error {
  code: string;
  statusCode: number;
  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'MercadoPagoAuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface MpAccessTokenResult {
  accessToken: string;
  mpUserId: string;
  accountLabel: string;
  siteId: string;
}

export interface MpConnectionStatusDto {
  connected: boolean;
  onlinePaymentEnabled: boolean;
  accountLabel: string;
  connectedAt: string | null;
  siteId: string | null;
  status: 'active' | 'revoked' | 'expired' | 'disconnected';
  needsReconnect: boolean;
  lastError: string | null;
}

function getConfiguredOAuthCreds(): { clientId: string; clientSecret: string } | null {
  const clientId = String(process.env.MP_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.MP_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function isAllowedAppOrigin(rawOrigin: string | undefined | null): string | null {
  const clean = String(rawOrigin || '').trim();
  if (!clean) return null;
  try {
    const u = new URL(clean);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();

    const envOrigins = [
      process.env.APP_URL,
      process.env.PUBLIC_APP_URL,
      process.env.WEBHOOK_BASE_URL,
    ]
      .map((val) => {
        try {
          return val ? new URL(val.trim()).origin : null;
        } catch {
          return null;
        }
      })
      .filter((x): x is string => Boolean(x));

    if (envOrigins.includes(u.origin)) {
      return u.origin;
    }

    const isLocal =
      (host === 'localhost' || host === '127.0.0.1') &&
      (u.protocol === 'http:' || u.protocol === 'https:');
    if (isLocal) {
      return u.origin;
    }

    const isAllowedProdHost =
      u.protocol === 'https:' &&
      (host === 'lidini.com' ||
        host.endsWith('.lidini.com') ||
        host.endsWith('.run.app'));

    return isAllowedProdHost ? u.origin : null;
  } catch {
    return null;
  }
}

function resolveRequestOrigin(req: Request): string | null {
  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || String(req.headers.host || '').trim();
  if (!host) return null;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = forwardedProto === 'http' || forwardedProto === 'https'
    ? forwardedProto
    : req.secure
      ? 'https'
      : 'http';
  return isAllowedAppOrigin(`${proto}://${host}`);
}

export function resolveMercadoPagoRedirectUri(
  req: Request,
  clientOrigin?: string | null
): { redirectUri: string; returnOrigin: string | null } {
  const validatedClientOrigin = isAllowedAppOrigin(clientOrigin);
  const envAppOrigin = isAllowedAppOrigin(process.env.APP_URL);
  const envPublicOrigin = isAllowedAppOrigin(process.env.PUBLIC_APP_URL);
  const envWebhookOrigin = isAllowedAppOrigin(process.env.WEBHOOK_BASE_URL);
  const reqOrigin = resolveRequestOrigin(req);

  const returnOrigin =
    validatedClientOrigin || envAppOrigin || reqOrigin || envPublicOrigin || envWebhookOrigin || null;

  const explicitRedirect = String(process.env.MP_REDIRECT_URI || '').trim();
  if (explicitRedirect) {
    try {
      const parsed = new URL(explicitRedirect);
      const isHttpsOrLocal =
        parsed.protocol === 'https:' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1';
      if (isHttpsOrLocal) {
        return {
          redirectUri: parsed.toString(),
          returnOrigin,
        };
      }
    } catch {
      // Fall through to origin-based redirectUri
    }
  }

  const baseOrigin =
    envAppOrigin || validatedClientOrigin || envWebhookOrigin || envPublicOrigin || reqOrigin;
  if (!baseOrigin) {
    throw new MercadoPagoAuthError(
      'MP_REDIRECT_URI_MISSING',
      'No se pudo determinar una URL de retorno válida para Mercado Pago OAuth.',
      500
    );
  }

  return {
    redirectUri: `${baseOrigin.replace(/\/+$/, '')}${MP_CALLBACK_PATH}`,
    returnOrigin: returnOrigin || baseOrigin,
  };
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOAuthCallbackHtml(params: {
  ok: boolean;
  code?: string;
  message: string;
  accountLabel?: string;
  connectedAt?: string;
  returnOrigin?: string | null;
}): string {
  const safeTargetOrigin = isAllowedAppOrigin(params.returnOrigin) || '*';
  const payload = params.ok
    ? {
        type: 'MP_OAUTH_SUCCESS',
        accountLabel: params.accountLabel || 'Mercado Pago',
        connectedAt: params.connectedAt || new Date().toISOString(),
      }
    : {
        type: 'MP_OAUTH_ERROR',
        code: params.code || 'MP_OAUTH_ERROR',
        message: params.message,
      };

  const serializedPayload = JSON.stringify(payload).replace(/</g, '\\u003c');
  const serializedOrigin = JSON.stringify(safeTargetOrigin).replace(/</g, '\\u003c');
  const title = params.ok ? 'Mercado Pago conectado' : 'No se pudo conectar Mercado Pago';
  const subtitle = escapeHtml(params.message);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      padding: 20px;
    }
    .card {
      max-width: 420px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      padding: 24px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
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
      margin-bottom: 12px;
      background: ${params.ok ? '#ecfdf5' : '#fef2f2'};
      color: ${params.ok ? '#15803d' : '#dc2626'};
    }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13.5px; color: #475569; margin: 0 0 16px; line-height: 1.45; }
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
    <h1>${escapeHtml(title)}</h1>
    <p>${subtitle}</p>
    <button type="button" onclick="window.close()">Cerrar ventana</button>
  </div>
  <script>
    (function () {
      var payload = ${serializedPayload};
      var targetOrigin = ${serializedOrigin};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          window.setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 250);
          return;
        }
      } catch (e) {}
      if (targetOrigin && targetOrigin !== '*') {
        window.setTimeout(function () {
          try {
            window.location.replace(targetOrigin);
          } catch (e) {}
        }, 2500);
      }
    })();
  </script>
</body>
</html>`;
}

async function syncPaymentConfigDisconnectedInTx(tx: any, storeId: string): Promise<void> {
  await tx.$executeRawUnsafe(`SELECT set_config('app.allow_mp_payment_sync', 'true', true)`);
  await tx.storePaymentConfig.upsert({
    where: { storeId },
    update: {
      onlinePaymentEnabled: false,
      mercadoPagoConnected: false,
      mercadoPagoAccountLabel: '',
      mercadoPagoConnectedAt: null,
    },
    create: {
      id: `paycfg_${storeId}`,
      storeId,
      onlinePaymentEnabled: false,
      mercadoPagoConnected: false,
      mercadoPagoAccountLabel: '',
      mercadoPagoConnectedAt: null,
    },
  });
}

async function revokeCredentialAndSyncStore(params: {
  prisma: PrismaClient;
  storeId: string;
  nextStatus: 'revoked' | 'expired';
  reason: string;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
}): Promise<void> {
  const { prisma, storeId, nextStatus, reason, invalidateStoreLookupCache } = params;
  await prisma.$transaction(async (tx) => {
    await tx.storeMercadoPagoCredential.updateMany({
      where: { storeId },
      data: {
        status: nextStatus,
        accessTokenEnc: '',
        refreshTokenEnc: null,
        mpPublicKey: null,
        lastError: reason.slice(0, 300),
      },
    });
    await syncPaymentConfigDisconnectedInTx(tx, storeId);
  });
  invalidateStoreLookupCache?.(storeId, ['payment', 'core']);
  invalidateStoreContextCache(storeId);
  publishStoreInvalidate(storeId, ['payment', 'core']);
}

export async function startMercadoPagoOAuth(params: {
  prisma: PrismaClient;
  req: Request;
  storeId: string;
  userId: string;
  clientOrigin?: string | null;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, req, storeId, userId, clientOrigin } = params;

  const creds = getConfiguredOAuthCreds();
  if (!creds) {
    return {
      status: 503,
      body: {
        success: false,
        code: 'MP_OAUTH_NOT_CONFIGURED',
        error:
          'Mercado Pago OAuth no está configurado en el servidor (faltan MP_CLIENT_ID / MP_CLIENT_SECRET).',
      },
    };
  }

  const rate = oauthStartLimiter.check(`mp-oauth-start:${storeId}:${userId}`);
  if (!rate.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        code: 'RATE_LIMITED',
        error: `Demasiados intentos de conexión. Intenta nuevamente en ${rate.retryAfterSeconds}s.`,
      },
    };
  }

  const { redirectUri, returnOrigin } = resolveMercadoPagoRedirectUri(req, clientOrigin);
  const rawState = generateOAuthStateToken();
  const stateHash = hashOAuthState(rawState);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + MP_OAUTH_STATE_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.mercadoPagoOAuthState.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { usedAt: { not: null }, createdAt: { lt: new Date(now.getTime() - 60 * 60 * 1000) } },
        ],
      },
    });

    await tx.mercadoPagoOAuthState.create({
      data: {
        stateHash,
        storeId,
        initiatedByUserId: userId,
        redirectUri,
        returnOrigin,
        expiresAt,
      },
    });
  });

  const authUrl = new URL(MP_AUTH_BASE_URL);
  authUrl.searchParams.set('client_id', creds.clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('platform_id', 'mp');
  authUrl.searchParams.set('state', rawState);
  authUrl.searchParams.set('redirect_uri', redirectUri);

  return {
    status: 200,
    body: {
      success: true,
      authUrl: authUrl.toString(),
      redirectUri,
      expiresAt: expiresAt.toISOString(),
    },
  };
}

export async function handleMercadoPagoOAuthCallback(params: {
  prisma: PrismaClient;
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
  clientIp?: string;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
}): Promise<{ status: number; html: string }> {
  const { prisma, invalidateStoreLookupCache } = params;

  const ipKey = `mp-oauth-cb:${String(params.clientIp || 'unknown')}`;
  const rate = oauthCallbackLimiter.check(ipKey);
  if (!rate.allowed) {
    return {
      status: 429,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Demasiados intentos en el callback de Mercado Pago. Intenta nuevamente en unos minutos.',
      }),
    };
  }

  const rawState = String(params.state || '').trim();
  if (!rawState || rawState.length < 24 || rawState.length > 256) {
    return {
      status: 400,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_STATE_INVALID',
        message: 'Solicitud de autorización inválida o incompleta. Inicia la conexión desde Lidini.',
      }),
    };
  }

  const stateHash = hashOAuthState(rawState);

  const consumedRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      storeId: string;
      initiatedByUserId: string;
      redirectUri: string;
      returnOrigin: string | null;
    }>
  >(
    `UPDATE public.mercadopago_oauth_states
     SET "usedAt" = NOW()
     WHERE "stateHash" = $1
       AND "usedAt" IS NULL
       AND "expiresAt" > NOW()
     RETURNING "id", "storeId", "initiatedByUserId", "redirectUri", "returnOrigin"`,
    stateHash
  );

  const stateRow = consumedRows?.[0] || null;
  if (!stateRow) {
    const meta = await prisma.mercadoPagoOAuthState.findUnique({
      where: { stateHash },
      select: { usedAt: true, expiresAt: true, returnOrigin: true },
    });

    const msg = !meta
      ? 'El enlace de autorización es inválido. Vuelve a intentar desde Lidini.'
      : meta.usedAt
        ? 'Esta autorización ya fue utilizada (posible doble clic). Verifica el estado en Métodos de pago.'
        : 'La autorización expiró por demora. Cierra esta ventana e inicia la conexión nuevamente.';

    return {
      status: 400,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: meta?.usedAt ? 'MP_STATE_REPLAYED' : meta ? 'MP_STATE_EXPIRED' : 'MP_STATE_INVALID',
        message: msg,
        returnOrigin: meta?.returnOrigin || null,
      }),
    };
  }

  const mpError = String(params.error || '').trim();
  if (mpError) {
    const normalizedMsg =
      mpError === 'access_denied'
        ? 'Cancelaste la autorización en Mercado Pago.'
        : 'Mercado Pago rechazó la autorización de la cuenta.';
    return {
      status: 400,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_OAUTH_CANCELLED',
        message: normalizedMsg,
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const code = String(params.code || '').trim();
  if (!code || code.length > 1024) {
    return {
      status: 400,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_CODE_MISSING',
        message: 'Mercado Pago no devolvió el código de autorización.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const creds = getConfiguredOAuthCreds();
  if (!creds) {
    return {
      status: 503,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_OAUTH_NOT_CONFIGURED',
        message: 'El servidor no tiene configuradas las credenciales de aplicación de Mercado Pago.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const store = await prisma.store.findUnique({
    where: { id: stateRow.storeId },
    select: {
      id: true,
      username: true,
      userId: true,
      deletedAt: true,
      isDisabled: true,
      suspensionReason: true,
    },
  });

  if (
    !store ||
    store.deletedAt ||
    (store.isDisabled &&
      (store.suspensionReason === 'admin_suspension' || store.suspensionReason === 'admin_deleted'))
  ) {
    return {
      status: 403,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'STORE_UNAVAILABLE',
        message: 'La tienda ya no está disponible para vincular pagos en línea.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  let tokenJson: any = null;
  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      code,
      redirect_uri: stateRow.redirectUri,
    });

    const tokenResp = await fetch(MP_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(12000),
    });

    tokenJson = await tokenResp.json().catch(() => null);
    if (!tokenResp.ok || !tokenJson?.access_token) {
      return {
        status: 502,
        html: buildOAuthCallbackHtml({
          ok: false,
          code: 'MP_TOKEN_EXCHANGE_FAILED',
          message:
            'No se pudo completar el canje de autorización con Mercado Pago. Intenta conectar nuevamente.',
          returnOrigin: stateRow.returnOrigin,
        }),
      };
    }
  } catch {
    return {
      status: 504,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_NETWORK_ERROR',
        message:
          'Error de red o tiempo de espera agotado al comunicar con Mercado Pago. Intenta de nuevo.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const rawAccessToken = String(tokenJson.access_token || '').trim();
  const rawRefreshToken = String(tokenJson.refresh_token || '').trim();
  const tokenUserId = tokenJson.user_id != null ? String(tokenJson.user_id).trim() : '';

  let meJson: any = null;
  try {
    const meResp = await fetch(MP_USERS_ME_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${rawAccessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!meResp.ok) {
      return {
        status: 502,
        html: buildOAuthCallbackHtml({
          ok: false,
          code: 'MP_PROFILE_FETCH_FAILED',
          message: 'No se pudo validar el perfil y país de tu cuenta de Mercado Pago.',
          returnOrigin: stateRow.returnOrigin,
        }),
      };
    }
    meJson = await meResp.json().catch(() => null);
  } catch {
    return {
      status: 504,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_PROFILE_TIMEOUT',
        message: 'Tiempo de espera agotado al validar tu cuenta en Mercado Pago.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const siteId = String(meJson?.site_id || '').trim().toUpperCase();
  const countryId = String(meJson?.country_id || '').trim().toUpperCase();
  const isPeruAccount = siteId === 'MPE' || countryId === 'PE';

  if (!isPeruAccount) {
    return {
      status: 400,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_UNSUPPORTED_COUNTRY',
        message:
          'Solo se permiten cuentas de Mercado Pago de Perú (MPE). Tu cuenta pertenece a otro país.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const mpUserId = String(meJson?.id || tokenUserId || '').trim();
  if (!mpUserId) {
    return {
      status: 502,
      html: buildOAuthCallbackHtml({
        ok: false,
        code: 'MP_USER_ID_MISSING',
        message: 'Mercado Pago no devolvió el identificador de la cuenta.',
        returnOrigin: stateRow.returnOrigin,
      }),
    };
  }

  const accountEmail = meJson?.email ? String(meJson.email).trim().slice(0, 160) : null;
  const nickname = meJson?.nickname ? String(meJson.nickname).trim() : '';
  const accountLabel = (accountEmail || nickname || `Mercado Pago #${mpUserId}`).slice(0, 120);
  const mpPublicKey = tokenJson?.public_key ? String(tokenJson.public_key).trim().slice(0, 120) : null;
  const scope = tokenJson?.scope ? String(tokenJson.scope).trim().slice(0, 250) : null;
  const tokenType = tokenJson?.token_type ? String(tokenJson.token_type).trim().slice(0, 40) : 'bearer';
  const expiresInSec = Number(tokenJson?.expires_in);
  const expiresAt =
    Number.isFinite(expiresInSec) && expiresInSec > 0
      ? new Date(Date.now() + expiresInSec * 1000)
      : null;

  const encryptedAccess = encryptMpToken({
    storeId: store.id,
    tokenKind: 'access',
    plaintext: rawAccessToken,
  });
  const encryptedRefresh = rawRefreshToken
    ? encryptMpToken({
        storeId: store.id,
        tokenKind: 'refresh',
        plaintext: rawRefreshToken,
      })
    : null;

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.allow_mp_payment_sync', 'true', true)`);

    await tx.storeMercadoPagoCredential.upsert({
      where: { storeId: store.id },
      update: {
        mpUserId,
        mpPublicKey,
        siteId: siteId || 'MPE',
        accountEmail,
        accountLabel,
        scope,
        tokenType,
        accessTokenEnc: encryptedAccess.ciphertext,
        refreshTokenEnc: encryptedRefresh ? encryptedRefresh.ciphertext : null,
        keyVersion: encryptedAccess.keyVersion,
        expiresAt,
        lastRefreshedAt: now,
        status: 'active',
        lastError: null,
        connectedAt: now,
      },
      create: {
        storeId: store.id,
        mpUserId,
        mpPublicKey,
        siteId: siteId || 'MPE',
        accountEmail,
        accountLabel,
        scope,
        tokenType,
        accessTokenEnc: encryptedAccess.ciphertext,
        refreshTokenEnc: encryptedRefresh ? encryptedRefresh.ciphertext : null,
        keyVersion: encryptedAccess.keyVersion,
        expiresAt,
        lastRefreshedAt: now,
        status: 'active',
        lastError: null,
        connectedAt: now,
      },
    });

    await tx.storePaymentConfig.upsert({
      where: { storeId: store.id },
      update: {
        onlinePaymentEnabled: true,
        mercadoPagoConnected: true,
        mercadoPagoAccountLabel: accountLabel,
        mercadoPagoConnectedAt: now,
      },
      create: {
        id: `paycfg_${store.id}`,
        storeId: store.id,
        onlinePaymentEnabled: true,
        mercadoPagoConnected: true,
        mercadoPagoAccountLabel: accountLabel,
        mercadoPagoConnectedAt: now,
      },
    });

    await tx.storeIntegration.deleteMany({
      where: {
        storeId: store.id,
        providerKey: { equals: 'mercadopago', mode: 'insensitive' },
      },
    });
  });

  invalidateStoreLookupCache?.(store.id, ['payment', 'core'], [store.username]);
  invalidateStoreContextCache(store.id);
  publishStoreInvalidate(store.id, ['payment', 'core']);

  return {
    status: 200,
    html: buildOAuthCallbackHtml({
      ok: true,
      message: `La cuenta ${accountLabel} quedó conectada correctamente. Ya puedes cerrar esta ventana.`,
      accountLabel,
      connectedAt: now.toISOString(),
      returnOrigin: stateRow.returnOrigin,
    }),
  };
}

export async function getMercadoPagoConnectionStatus(params: {
  prisma: PrismaClient;
  storeId: string;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
}): Promise<MpConnectionStatusDto> {
  const { prisma, storeId, invalidateStoreLookupCache } = params;
  const [cred, payCfg] = await Promise.all([
    prisma.storeMercadoPagoCredential.findUnique({
      where: { storeId },
      select: {
        status: true,
        accountLabel: true,
        connectedAt: true,
        siteId: true,
        expiresAt: true,
        lastError: true,
        accessTokenEnc: true,
      },
    }),
    prisma.storePaymentConfig.findUnique({
      where: { storeId },
      select: {
        onlinePaymentEnabled: true,
        mercadoPagoConnected: true,
        mercadoPagoAccountLabel: true,
        mercadoPagoConnectedAt: true,
      },
    }),
  ]);

  const hasActiveCred = Boolean(cred && cred.status === 'active' && cred.accessTokenEnc);

  // Auto-reparación si store_payment_configs quedó desincronizado respecto a la credencial real
  if (
    !hasActiveCred &&
    (payCfg?.mercadoPagoConnected ||
      payCfg?.onlinePaymentEnabled ||
      Boolean(payCfg?.mercadoPagoAccountLabel) ||
      payCfg?.mercadoPagoConnectedAt != null)
  ) {
    await prisma.$transaction(async (tx) => {
      await syncPaymentConfigDisconnectedInTx(tx, storeId);
    });
    invalidateStoreLookupCache?.(storeId, ['payment', 'core']);
    invalidateStoreContextCache(storeId);
    publishStoreInvalidate(storeId, ['payment', 'core']);
  } else if (
    hasActiveCred &&
    cred &&
    (!payCfg?.mercadoPagoConnected || payCfg.mercadoPagoAccountLabel !== cred.accountLabel)
  ) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('app.allow_mp_payment_sync', 'true', true)`);
      await tx.storePaymentConfig.upsert({
        where: { storeId },
        update: {
          mercadoPagoConnected: true,
          mercadoPagoAccountLabel: cred.accountLabel,
          mercadoPagoConnectedAt: cred.connectedAt,
        },
        create: {
          id: `paycfg_${storeId}`,
          storeId,
          onlinePaymentEnabled: false,
          mercadoPagoConnected: true,
          mercadoPagoAccountLabel: cred.accountLabel,
          mercadoPagoConnectedAt: cred.connectedAt,
        },
      });
    });
    invalidateStoreLookupCache?.(storeId, ['payment', 'core']);
    publishStoreInvalidate(storeId, ['payment', 'core']);
  }

  if (!hasActiveCred) {
    const isVoluntaryDisconnect = cred?.status === 'revoked' && !cred?.lastError;
    return {
      connected: false,
      onlinePaymentEnabled: false,
      accountLabel: '',
      connectedAt: null,
      siteId: cred?.siteId || null,
      status: isVoluntaryDisconnect
        ? 'disconnected'
        : cred?.status === 'revoked'
          ? 'revoked'
          : cred?.status === 'expired'
            ? 'expired'
            : 'disconnected',
      needsReconnect:
        cred?.status === 'expired' ||
        (cred?.status === 'revoked' && Boolean(cred?.lastError)),
      lastError: cred?.lastError || null,
    };
  }

  return {
    connected: true,
    onlinePaymentEnabled: Boolean(payCfg?.onlinePaymentEnabled),
    accountLabel: cred!.accountLabel,
    connectedAt: cred!.connectedAt.toISOString(),
    siteId: cred!.siteId,
    status: 'active',
    needsReconnect: false,
    lastError: null,
  };
}

export async function disconnectMercadoPago(params: {
  prisma: PrismaClient;
  storeId: string;
  storeUsername?: string | null;
  originClientId?: string | null;
  invalidateStoreLookupCache?: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
}): Promise<MpConnectionStatusDto> {
  const { prisma, storeId, storeUsername, originClientId, invalidateStoreLookupCache } = params;

  await prisma.$transaction(async (tx) => {
    await tx.storeMercadoPagoCredential.updateMany({
      where: { storeId },
      data: {
        status: 'revoked',
        accessTokenEnc: '',
        refreshTokenEnc: null,
        mpPublicKey: null,
        accountEmail: null,
        accountLabel: '',
        scope: null,
        tokenType: null,
        expiresAt: null,
        lastRefreshedAt: null,
        lastError: null,
      },
    });
    await syncPaymentConfigDisconnectedInTx(tx, storeId);
    await tx.mercadoPagoOAuthState.deleteMany({ where: { storeId } });
    await tx.storeIntegration.deleteMany({
      where: {
        storeId,
        providerKey: { equals: 'mercadopago', mode: 'insensitive' },
      },
    });
  });

  invalidateStoreLookupCache?.(
    storeId,
    ['payment', 'core'],
    storeUsername ? [storeUsername] : undefined
  );
  invalidateStoreContextCache(storeId);
  publishStoreInvalidate(storeId, ['payment', 'core'], null, originClientId || null);

  return {
    connected: false,
    onlinePaymentEnabled: false,
    accountLabel: '',
    connectedAt: null,
    siteId: null,
    status: 'disconnected',
    needsReconnect: false,
    lastError: null,
  };
}

async function performTokenRefreshLocked(params: {
  prisma: PrismaClient;
  storeId: string;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
  refreshLeewayMs?: number;
}): Promise<MpAccessTokenResult> {
  const { prisma, storeId, invalidateStoreLookupCache } = params;
  const leewayMs = params.refreshLeewayMs ?? MP_REFRESH_LEEWAY_MS;
  const cred = await prisma.storeMercadoPagoCredential.findUnique({
    where: { storeId },
  });

  if (!cred || cred.status !== 'active' || !cred.accessTokenEnc) {
    throw new MercadoPagoAuthError(
      'MP_NOT_CONNECTED',
      'La tienda no tiene una cuenta activa de Mercado Pago conectada.',
      400
    );
  }

  const stillValid =
    !cred.expiresAt || cred.expiresAt.getTime() - Date.now() > leewayMs;
  if (stillValid) {
    const dec = decryptMpToken({
      storeId,
      tokenKind: 'access',
      encrypted: cred.accessTokenEnc,
    });
    return {
      accessToken: dec.plaintext,
      mpUserId: cred.mpUserId,
      accountLabel: cred.accountLabel,
      siteId: cred.siteId,
    };
  }

  if (!cred.refreshTokenEnc) {
    await revokeCredentialAndSyncStore({
      prisma,
      storeId,
      nextStatus: 'expired',
      reason: 'Token expirado sin refresh_token disponible. Reconecta Mercado Pago.',
      invalidateStoreLookupCache,
    });
    throw new MercadoPagoAuthError(
      'MP_TOKEN_EXPIRED',
      'La sesión de Mercado Pago expiró. Vuelve a conectar la cuenta.',
      401
    );
  }

  const creds = getConfiguredOAuthCreds();
  if (!creds) {
    throw new MercadoPagoAuthError(
      'MP_OAUTH_NOT_CONFIGURED',
      'Mercado Pago OAuth no está configurado en el servidor.',
      503
    );
  }

  let refreshPlaintext = '';
  try {
    refreshPlaintext = decryptMpToken({
      storeId,
      tokenKind: 'refresh',
      encrypted: cred.refreshTokenEnc,
    }).plaintext;
  } catch {
    await revokeCredentialAndSyncStore({
      prisma,
      storeId,
      nextStatus: 'revoked',
      reason: 'No se pudo descifrar el refresh token. Reconecta Mercado Pago.',
      invalidateStoreLookupCache,
    });
    throw new MercadoPagoAuthError(
      'MP_CREDENTIAL_CORRUPT',
      'La credencial de Mercado Pago requiere reconexión.',
      401
    );
  }

  let tokenResp: globalThis.Response;
  let tokenJson: any = null;
  try {
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: refreshPlaintext,
    });

    tokenResp = await fetch(MP_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(12000),
    });
    tokenJson = await tokenResp.json().catch(() => null);
  } catch {
    throw new MercadoPagoAuthError(
      'MP_REFRESH_NETWORK_ERROR',
      'Error de red temporal al renovar el token de Mercado Pago.',
      504
    );
  }

  if (!tokenResp.ok || !tokenJson?.access_token) {
    const isPermanent =
      tokenResp.status === 400 ||
      tokenResp.status === 401 ||
      tokenJson?.error === 'invalid_grant' ||
      tokenJson?.error === 'invalid_client';

    if (isPermanent) {
      await revokeCredentialAndSyncStore({
        prisma,
        storeId,
        nextStatus: 'revoked',
        reason: 'La autorización de Mercado Pago fue revocada o venció. Reconecta la cuenta.',
        invalidateStoreLookupCache,
      });
      throw new MercadoPagoAuthError(
        'MP_AUTH_REVOKED',
        'La autorización de Mercado Pago fue revocada o venció. Vuelve a conectar la cuenta.',
        401
      );
    }

    throw new MercadoPagoAuthError(
      'MP_REFRESH_FAILED',
      'Error temporal al renovar la sesión con Mercado Pago.',
      502
    );
  }

  const nextAccess = String(tokenJson.access_token || '').trim();
  const nextRefresh = String(tokenJson.refresh_token || '').trim() || refreshPlaintext;
  const expiresInSec = Number(tokenJson.expires_in);
  const nextExpiresAt =
    Number.isFinite(expiresInSec) && expiresInSec > 0
      ? new Date(Date.now() + expiresInSec * 1000)
      : cred.expiresAt;

  const encAccess = encryptMpToken({
    storeId,
    tokenKind: 'access',
    plaintext: nextAccess,
  });
  const encRefresh = encryptMpToken({
    storeId,
    tokenKind: 'refresh',
    plaintext: nextRefresh,
  });

  await prisma.storeMercadoPagoCredential.update({
    where: { storeId },
    data: {
      accessTokenEnc: encAccess.ciphertext,
      refreshTokenEnc: encRefresh.ciphertext,
      keyVersion: encAccess.keyVersion,
      expiresAt: nextExpiresAt,
      lastRefreshedAt: new Date(),
      status: 'active',
      lastError: null,
    },
  });

  return {
    accessToken: nextAccess,
    mpUserId: cred.mpUserId,
    accountLabel: cred.accountLabel,
    siteId: cred.siteId,
  };
}

export interface PrefetchedMpCredentialRow {
  status: string;
  accessTokenEnc: string | null;
  expiresAt: Date | null;
  mpUserId: string;
  accountLabel: string;
  siteId: string;
}

export async function resolveStoreAccessTokenFromRow(
  prisma: PrismaClient,
  storeId: string,
  cred: PrefetchedMpCredentialRow | null | undefined,
  invalidateStoreLookupCache?: (keyOrId?: string) => void
): Promise<MpAccessTokenResult> {
  if (!cred || cred.status !== 'active' || !cred.accessTokenEnc) {
    throw new MercadoPagoAuthError(
      'MP_NOT_CONNECTED',
      'La tienda no tiene una cuenta activa de Mercado Pago conectada.',
      400
    );
  }

  const needsRefresh =
    Boolean(cred.expiresAt) && cred.expiresAt!.getTime() - Date.now() <= MP_REFRESH_LEEWAY_MS;

  if (!needsRefresh) {
    const dec = decryptMpToken({
      storeId,
      tokenKind: 'access',
      encrypted: cred.accessTokenEnc,
    });
    return {
      accessToken: dec.plaintext,
      mpUserId: cred.mpUserId,
      accountLabel: cred.accountLabel,
      siteId: cred.siteId,
    };
  }

  return getStoreAccessToken(prisma, storeId, invalidateStoreLookupCache);
}

export async function getStoreAccessToken(
  prisma: PrismaClient,
  storeId: string,
  invalidateStoreLookupCache?: (keyOrId?: string) => void
): Promise<MpAccessTokenResult> {
  const existing = inFlightRefreshByStore.get(storeId);
  if (existing) {
    return existing;
  }

  const cred = await prisma.storeMercadoPagoCredential.findUnique({
    where: { storeId },
    select: {
      status: true,
      accessTokenEnc: true,
      expiresAt: true,
      mpUserId: true,
      accountLabel: true,
      siteId: true,
    },
  });

  if (!cred || cred.status !== 'active' || !cred.accessTokenEnc) {
    throw new MercadoPagoAuthError(
      'MP_NOT_CONNECTED',
      'La tienda no tiene una cuenta activa de Mercado Pago conectada.',
      400
    );
  }

  const needsRefresh =
    Boolean(cred.expiresAt) && cred.expiresAt!.getTime() - Date.now() <= MP_REFRESH_LEEWAY_MS;

  if (!needsRefresh) {
    const dec = decryptMpToken({
      storeId,
      tokenKind: 'access',
      encrypted: cred.accessTokenEnc,
    });
    return {
      accessToken: dec.plaintext,
      mpUserId: cred.mpUserId,
      accountLabel: cred.accountLabel,
      siteId: cred.siteId,
    };
  }

  const promise = performTokenRefreshLocked({
    prisma,
    storeId,
    invalidateStoreLookupCache,
  }).finally(() => {
    inFlightRefreshByStore.delete(storeId);
  });

  inFlightRefreshByStore.set(storeId, promise);
  return promise;
}

async function executeRefreshExpiringTokens(
  prisma: PrismaClient,
  invalidateStoreLookupCache?: (keyOrId?: string) => void
): Promise<RefreshExpiringTokensResult> {
  const nowMs = Date.now();
  const cutoff = new Date(nowMs + MP_PROACTIVE_REFRESH_LEEWAY_MS);
  const cooldownBefore = new Date(nowMs - MP_DAILY_REFRESH_COOLDOWN_MS);
  const leaseStaleBefore = new Date(nowMs - MP_REFRESH_CLAIM_LEASE_MS);

  let checked = 0;
  let refreshed = 0;
  let skippedLocked = 0;
  let revoked = 0;
  let failed = 0;
  let lastId: string | undefined;

  while (true) {
    const batch = await prisma.storeMercadoPagoCredential.findMany({
      where: {
        ...(lastId ? { id: { gt: lastId } } : {}),
        status: 'active',
        refreshTokenEnc: { not: null },
        expiresAt: { lte: cutoff },
        OR: [{ lastRefreshedAt: null }, { lastRefreshedAt: { lte: cooldownBefore } }],
      },
      select: { id: true, storeId: true },
      orderBy: { id: 'asc' },
      take: 100,
    });

    if (batch.length === 0) {
      break;
    }

    lastId = batch[batch.length - 1].id;

    for (const row of batch) {
      checked += 1;

      if (inFlightRefreshByStore.has(row.storeId)) {
        skippedLocked += 1;
        continue;
      }

      // Protección atómica multi-instancia (compatible con PgBouncer transaction pooling):
      // solo la instancia que gane este UPDATE obtiene count === 1 y llama a Mercado Pago.
      const claim = await prisma.storeMercadoPagoCredential.updateMany({
        where: {
          storeId: row.storeId,
          status: 'active',
          refreshTokenEnc: { not: null },
          expiresAt: { lte: cutoff },
          AND: [
            {
              OR: [{ lastRefreshedAt: null }, { lastRefreshedAt: { lte: cooldownBefore } }],
            },
            { updatedAt: { lte: leaseStaleBefore } },
          ],
        },
        data: { updatedAt: new Date() },
      });

      if (claim.count === 0) {
        skippedLocked += 1;
        continue;
      }

      try {
        const promise = performTokenRefreshLocked({
          prisma,
          storeId: row.storeId,
          invalidateStoreLookupCache,
          refreshLeewayMs: MP_PROACTIVE_REFRESH_LEEWAY_MS,
        });
        inFlightRefreshByStore.set(row.storeId, promise);
        try {
          await promise;
          refreshed += 1;
        } finally {
          inFlightRefreshByStore.delete(row.storeId);
        }
      } catch (err: any) {
        if (err?.code === 'MP_AUTH_REVOKED' || err?.code === 'MP_TOKEN_EXPIRED') {
          revoked += 1;
        } else {
          failed += 1;
        }
      }
    }

    if (batch.length < 100) {
      break;
    }
  }

  return {
    checked,
    refreshed,
    skippedLocked,
    revoked,
    failed,
  };
}

export async function refreshExpiringTokens(
  prisma: PrismaClient,
  invalidateStoreLookupCache?: (keyOrId?: string) => void
): Promise<RefreshExpiringTokensResult> {
  if (dailyRefreshInFlight) {
    return dailyRefreshInFlight;
  }

  dailyRefreshInFlight = executeRefreshExpiringTokens(
    prisma,
    invalidateStoreLookupCache
  ).finally(() => {
    dailyRefreshInFlight = null;
  });

  return dailyRefreshInFlight;
}

export function startMercadoPagoTokenRefreshMonitor(
  prisma: PrismaClient,
  invalidateStoreLookupCache?: (keyOrId?: string) => void
): () => void {
  const stop = () => {
    if (tokenRefreshStartupTimer) {
      clearTimeout(tokenRefreshStartupTimer);
      tokenRefreshStartupTimer = null;
    }
    if (tokenRefreshDailyInterval) {
      clearInterval(tokenRefreshDailyInterval);
      tokenRefreshDailyInterval = null;
    }
    tokenRefreshMonitorStarted = false;
  };

  if (tokenRefreshMonitorStarted) {
    return stop;
  }
  tokenRefreshMonitorStarted = true;

  const runDailyCycle = async () => {
    if (!process.env.DATABASE_URL || !getConfiguredOAuthCreds()) {
      return;
    }
    const lock = await acquireDistributedLock('mp:token-refresh', 55_000);
    if (!lock.acquired) return;
    try {
      const stats = await refreshExpiringTokens(prisma, invalidateStoreLookupCache);
      if (stats.checked > 0 || stats.failed > 0 || stats.revoked > 0) {
        console.log(
          `[MercadoPago TokenRefresh] checked=${stats.checked} refreshed=${stats.refreshed} skippedLocked=${stats.skippedLocked} revoked=${stats.revoked} failed=${stats.failed}`
        );
      }
    } catch (err: any) {
      console.warn(
        '[MercadoPago TokenRefresh] Error en ciclo diario de renovación:',
        err?.message || 'Error desconocido'
      );
    } finally {
      await lock.release();
    }
  };

  const initialJitterMs = 30_000 + Math.floor(Math.random() * 30_000);
  tokenRefreshStartupTimer = setTimeout(() => {
    tokenRefreshStartupTimer = null;
    void runDailyCycle();
  }, initialJitterMs);
  tokenRefreshStartupTimer.unref?.();

  tokenRefreshDailyInterval = setInterval(() => {
    void runDailyCycle();
  }, MP_TOKEN_REFRESH_INTERVAL_MS);
  tokenRefreshDailyInterval.unref?.();

  return stop;
}
