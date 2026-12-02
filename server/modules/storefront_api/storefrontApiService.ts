import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, Response, NextFunction } from 'express';
import { resolveStorePlanSnapshot } from '../../core';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { sendEvolutionTextMessage } from '../../chatbot/evolutionClient';
import { createFullOrder } from '../orders/ordersService';
import {
  fetchPublicStorefrontBySlug,
  normalizeAllowedOriginUrl,
} from '../store_settings';
import { evaluatePromotionForOrder } from '../promotions';
import {
  findActiveShippingZonesWithTypesInRepo,
  findPublicAvailableStoreProductsInRepo,
} from '../orders/ordersRepo';
import {
  consumeCustomerOAuthCodeAtomicInRepo,
  createCustomerAccountWithPasswordInRepo,
  createCustomerAddressInRepo,
  createCustomerOAuthCodeInRepo,
  createCustomerSessionInRepo,
  createOtpChallengeInRepo,
  deleteCustomerAddressInRepo,
  ensureStoreCustomerLinkedInRepo,
  findCustomerAccountByIdInRepo,
  findCustomerAccountByIdentifierInRepo,
  findCustomerOrderByIdForStoreInRepo,
  findCustomerProfileInRepo,
  findPublishableApiKeyInRepo,
  findStoreChatbotInstanceInRepo,
  findStorefrontProductByIdInRepo,
  invalidateOtpChallengeInRepo,
  listCustomerAddressesInRepo,
  listCustomerOrdersForStoreInRepo,
  listStorefrontProductsInRepo,
  revokeAllCustomerSessionsInRepo,
  revokeCustomerSessionByHashInRepo,
  rotateCustomerSessionAtomicInRepo,
  touchApiKeyLastUsedInRepo,
  updateCustomerAccountPasswordInRepo,
  updateCustomerAddressInRepo,
  updateCustomerProfileInRepo,
  upsertCustomerAccountFromAuthInRepo,
  verifyAndConsumeOtpChallengeAtomicInRepo,
} from './storefrontApiRepo';

export const CUSTOMER_JWT_AUDIENCE = 'lidini-storefront-customer';
export const CUSTOMER_JWT_ISSUER = 'lidini-storefront';
const CUSTOMER_JWT_TTL_SECONDS = 30 * 60; // 30 minutos
const CUSTOMER_REFRESH_TTL_DAYS = 30;
const OTP_TTL_MS = 10 * 60 * 1000;
const OAUTH_CODE_TTL_MS = 5 * 60 * 1000;

export interface StorefrontStoreContext {
  id: string;
  username: string;
  userId: string;
  businessName: string;
  logoUrl: string | null;
  currency: string;
  country: string;
  isDisabled: boolean;
  moduleMayoristas: boolean;
}

export interface StorefrontKeyContext {
  id: string;
  publicKey: string | null;
  allowedOrigins: string[];
}

export interface StorefrontCustomerClaims {
  customerAccountId: string;
  storeCustomerId: string;
  storeId: string;
}

export interface StorefrontRequest extends Request {
  storefrontStore?: StorefrontStoreContext;
  storefrontKey?: StorefrontKeyContext;
  storefrontCustomer?: StorefrontCustomerClaims;
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getCustomerJwtSecret(): Buffer {
  const explicit = String(process.env.CUSTOMER_JWT_SECRET || '').trim();
  if (explicit.length >= 32) {
    return crypto.createHash('sha256').update(`lidini-cust-jwt-v1:${explicit}`).digest();
  }
  const baseSecret =
    String(process.env.PRIVATE_MEDIA_SECRET || '').trim() ||
    String(process.env.MP_TOKEN_ENCRYPTION_SECRET || '').trim() ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(`lidini-cust-jwt-v1:${baseSecret}`).digest();
}

function getOtpPepper(): string {
  const baseSecret =
    String(process.env.CUSTOMER_JWT_SECRET || '').trim() ||
    String(process.env.PRIVATE_MEDIA_SECRET || '').trim() ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(`lidini-cust-otp-v1:${baseSecret}`).digest('hex');
}

function hashTokenSha256(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function hashIpAddress(ip: string): string {
  return crypto.createHmac('sha256', getOtpPepper()).update(ip).digest('hex').slice(0, 32);
}

function getClientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function signCustomerJwt(claims: StorefrontCustomerClaims): {
  accessToken: string;
  expiresIn: number;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: claims.customerAccountId,
      cid: claims.storeCustomerId,
      sid: claims.storeId,
      aud: CUSTOMER_JWT_AUDIENCE,
      iss: CUSTOMER_JWT_ISSUER,
      iat: nowSec,
      exp: nowSec + CUSTOMER_JWT_TTL_SECONDS,
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getCustomerJwtSecret()).update(signingInput).digest()
  );
  return {
    accessToken: `${signingInput}.${sig}`,
    expiresIn: CUSTOMER_JWT_TTL_SECONDS,
  };
}

export function verifyCustomerJwt(
  token: string,
  expectedStoreId?: string
): StorefrontCustomerClaims | null {
  try {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    if (header?.alg !== 'HS256' || header?.typ !== 'JWT') return null;

    const expectedSig = base64UrlEncode(
      crypto
        .createHmac('sha256', getCustomerJwtSecret())
        .update(`${headerB64}.${payloadB64}`)
        .digest()
    );
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload?.aud !== CUSTOMER_JWT_AUDIENCE) return null;
    if (payload?.iss !== CUSTOMER_JWT_ISSUER) return null;
    if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) return null;
    if (!payload?.sub || !payload?.cid || !payload?.sid) return null;
    if (expectedStoreId && String(payload.sid) !== expectedStoreId) return null;

    return {
      customerAccountId: String(payload.sub),
      storeCustomerId: String(payload.cid),
      storeId: String(payload.sid),
    };
  } catch {
    return null;
  }
}

export function normalizePhoneE164(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  // Auto-prefijo Perú (+51) cuando ingresan celular de 9 dígitos empezando en 9 sin código país
  const normalizedDigits =
    !trimmed.startsWith('+') && digits.length === 9 && digits.startsWith('9')
      ? `51${digits}`
      : digits;
  if (normalizedDigits.length < 8 || normalizedDigits.length > 15) return null;
  return `+${normalizedDigits}`;
}

export function normalizeEmailDestination(raw: string): string | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return null;
  return clean;
}

function hashOtpCode(storeId: string, channel: string, destination: string, code: string): string {
  return crypto
    .createHmac('sha256', getOtpPepper())
    .update(`${storeId}:${channel}:${destination}:${code}`)
    .digest('hex');
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  const computed = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(codeChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isOriginAllowedForKey(
  req: Request,
  requestOrigin: string | undefined,
  allowedOrigins: string[]
): { allowed: boolean; normalizedOrigin: string | null } {
  if (!requestOrigin) {
    return { allowed: true, normalizedOrigin: null };
  }
  const normalized = normalizeAllowedOriginUrl(requestOrigin);
  if (!normalized) {
    return { allowed: false, normalizedOrigin: null };
  }

  // Permitir llamadas desde la misma plataforma Lidini (ej. /oauth/authorize)
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  if (host) {
    const selfOrigin = normalizeAllowedOriginUrl(`${proto}://${host}`);
    if (selfOrigin && selfOrigin === normalized) {
      return { allowed: true, normalizedOrigin: normalized };
    }
  }
  const appOrigins = [
    process.env.APP_URL,
    process.env.PUBLIC_APP_URL,
    process.env.ACCOUNTS_URL,
    process.env.API_URL,
    process.env.ADMIN_URL,
  ]
    .map((u) => normalizeAllowedOriginUrl(u))
    .filter((v): v is string => Boolean(v));
  if (appOrigins.includes(normalized)) {
    return { allowed: true, normalizedOrigin: normalized };
  }

  const normalizedAllowList = allowedOrigins
    .map((o) => normalizeAllowedOriginUrl(o))
    .filter((v): v is string => Boolean(v));

  if (normalizedAllowList.includes(normalized)) {
    return { allowed: true, normalizedOrigin: normalized };
  }

  return { allowed: false, normalizedOrigin: normalized };
}

function applyDynamicCorsHeaders(res: Response, origin: string) {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-lidini-key, Accept'
  );
  res.setHeader('Access-Control-Max-Age', '600');
}

const lastUsedTouchCache = new Map<string, number>();

export function createRequirePublishableKeyMiddleware(prisma: PrismaClient) {
  return async (req: StorefrontRequest, res: Response, next: NextFunction) => {
    // El preflight CORS se evalúa primero si trae key o para evitar cacheo abierto
    const rawKey = String(req.headers['x-lidini-key'] || '').trim();
    const requestOrigin =
      typeof req.headers.origin === 'string' ? req.headers.origin.trim() : undefined;

    if (req.method === 'OPTIONS' && !rawKey) {
      // Preflight estándar antes de enviar x-lidini-key en navegador
      const reqHeaders = String(req.headers['access-control-request-headers'] || '').toLowerCase();
      if (requestOrigin && normalizeAllowedOriginUrl(requestOrigin) && reqHeaders.includes('x-lidini-key')) {
        applyDynamicCorsHeaders(res, requestOrigin);
        return res.status(204).end();
      }
      return res.status(403).json({ success: false, error: 'Origen o headers no autorizados.' });
    }

    if (!rawKey) {
      return res.status(401).json({
        success: false,
        error: 'Falta header x-lidini-key con tu llave pública pk_live_...',
      });
    }
    if (!rawKey.startsWith('pk_live_')) {
      return res.status(403).json({
        success: false,
        error: 'Este endpoint solo acepta llaves públicas (pk_live_...). No expongas llaves secretas en el navegador.',
      });
    }

    const keyHash = hashTokenSha256(rawKey);
    const keyRecord = await findPublishableApiKeyInRepo(prisma, rawKey, keyHash);
    if (!keyRecord || !keyRecord.store || keyRecord.store.deletedAt) {
      return res.status(401).json({
        success: false,
        error: 'Llave pública inválida o revocada.',
      });
    }
    if (keyRecord.store.isDisabled) {
      return res.status(403).json({
        success: false,
        error: 'Esta tienda se encuentra deshabilitada temporalmente.',
      });
    }

    const planSnap = await resolveStorePlanSnapshot(prisma, keyRecord.store.id);
    if (planSnap.planKey !== 'premium') {
      return res.status(403).json({
        success: false,
        code: 'PREMIUM_REQUIRED',
        error: 'Las integraciones con clave API están disponibles solo en el Plan Premium.',
      });
    }

    const originCheck = isOriginAllowedForKey(
      req,
      requestOrigin,
      keyRecord.allowedOrigins || []
    );
    if (!originCheck.allowed) {
      return res.status(403).json({
        success: false,
        error:
          'Origen no autorizado para esta llave pública. Agrégalo en Integraciones → Storefront Headless → Orígenes permitidos.',
      });
    }
    if (originCheck.normalizedOrigin && requestOrigin) {
      applyDynamicCorsHeaders(res, requestOrigin);
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }

    req.storefrontKey = {
      id: keyRecord.id,
      publicKey: keyRecord.publicKey,
      allowedOrigins: keyRecord.allowedOrigins || [],
    };
    req.storefrontStore = {
      id: keyRecord.store.id,
      username: keyRecord.store.username,
      userId: keyRecord.store.userId,
      businessName: keyRecord.store.businessName,
      logoUrl: keyRecord.store.logoUrl,
      currency: keyRecord.store.currency,
      country: keyRecord.store.country,
      isDisabled: keyRecord.store.isDisabled,
      moduleMayoristas: Boolean(keyRecord.store.moduleMayoristas),
    };

    const nowMs = Date.now();
    const prevTouched = lastUsedTouchCache.get(keyRecord.id) || 0;
    if (nowMs - prevTouched > 60_000) {
      lastUsedTouchCache.set(keyRecord.id, nowMs);
      void touchApiKeyLastUsedInRepo(prisma, keyRecord.id);
    }

    next();
  };
}

export function extractCustomerBearerToken(req: Request): string | null {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim() || null;
}

export function requireCustomerAuth(req: StorefrontRequest, res: Response, next: NextFunction) {
  const token = extractCustomerBearerToken(req);
  if (!token || !req.storefrontStore) {
    return res.status(401).json({
      success: false,
      error: 'Debes iniciar sesión como comprador para acceder a este recurso.',
    });
  }
  const claims = verifyCustomerJwt(token, req.storefrontStore.id);
  if (!claims) {
    return res.status(401).json({
      success: false,
      error: 'Sesión de comprador inválida o expirada. Usa auth/refresh o inicia sesión nuevamente.',
    });
  }
  req.storefrontCustomer = claims;
  next();
}

export function optionalCustomerAuth(req: StorefrontRequest, _res: Response, next: NextFunction) {
  const token = extractCustomerBearerToken(req);
  if (token && req.storefrontStore) {
    const claims = verifyCustomerJwt(token, req.storefrontStore.id);
    if (claims) req.storefrontCustomer = claims;
  }
  next();
}

const otpIpLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 8 });
const otpDestLimiter = new SlidingWindowRateLimiter({ windowMs: 5 * 60_000, maxHits: 3 });
const otpStoreLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 60 });
const storefrontAuthLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 30 });

async function sendOtpViaWhatsApp(
  prisma: PrismaClient,
  storeId: string,
  storeName: string,
  phoneE164: string,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const systemInstance = String(process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
  let instanceName = systemInstance;

  if (!instanceName) {
    const cfg = await findStoreChatbotInstanceInRepo(prisma, storeId);
    if (cfg?.evolutionInstanceName && cfg.channelStatus === 'open') {
      instanceName = cfg.evolutionInstanceName;
    }
  }
  if (!instanceName) {
    return {
      ok: false,
      error: 'No hay una instancia de WhatsApp activa para enviar el código de verificación.',
    };
  }

  const msg = `Tu código de verificación para *${storeName}* es: *${code}*\n\nVálido por 10 minutos. No compartas este código con nadie.`;
  let res = await sendEvolutionTextMessage(instanceName, phoneE164, msg);

  if (!res.ok && systemInstance && instanceName === systemInstance) {
    const cfg = await findStoreChatbotInstanceInRepo(prisma, storeId);
    if (cfg?.evolutionInstanceName && cfg.channelStatus === 'open' && cfg.evolutionInstanceName !== systemInstance) {
      res = await sendEvolutionTextMessage(cfg.evolutionInstanceName, phoneE164, msg);
    }
  }

  if (!res.ok) {
    return {
      ok: false,
      error: 'No se pudo enviar el código por WhatsApp en este momento. Intenta de nuevo en unos segundos.',
    };
  }
  return { ok: true };
}

async function sendOtpViaEmail(
  storeName: string,
  email: string,
  code: string
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 501,
      error: 'El acceso por correo electrónico no está habilitado en este servidor.',
    };
  }
  const fromEmail =
    String(process.env.RESEND_FROM_EMAIL || '').trim() || 'Lidini <no-reply@lidini.com>';
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: `Tu código de acceso para ${storeName}: ${code}`,
        text: `Tu código de verificación para ${storeName} es ${code}. Válido por 10 minutos.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      return { ok: false, status: 502, error: 'No se pudo enviar el correo de verificación.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 502, error: 'Error conectando con el proveedor de correo.' };
  }
}

export async function issueCustomerSessionTokens(
  prisma: PrismaClient,
  params: {
    account: {
      id: string;
      phone: string | null;
      emailNormalized: string | null;
      fullName: string;
      avatarUrl: string | null;
    };
    storeId: string;
    fullNameHint?: string | null;
    req: Request;
  }
) {
  const effectiveName = String(params.account.fullName || params.fullNameHint || '').trim();
  const storeCustomer = await ensureStoreCustomerLinkedInRepo(prisma, {
    storeId: params.storeId,
    customerAccountId: params.account.id,
    name: effectiveName || undefined,
    phone: params.account.phone || undefined,
    email: params.account.emailNormalized || undefined,
  });

  const refreshToken = `rt_ldn_${crypto.randomBytes(32).toString('base64url')}`;
  const refreshExpiresAt = new Date(Date.now() + CUSTOMER_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  await createCustomerSessionInRepo(prisma, {
    tokenHash: hashTokenSha256(refreshToken),
    customerAccountId: params.account.id,
    storeId: params.storeId,
    expiresAt: refreshExpiresAt,
    userAgent: String(params.req.headers['user-agent'] || '').slice(0, 240) || null,
    ipHash: hashIpAddress(getClientIp(params.req)),
  });

  const { accessToken, expiresIn } = signCustomerJwt({
    customerAccountId: params.account.id,
    storeCustomerId: storeCustomer.id,
    storeId: params.storeId,
  });

  return {
    accessToken,
    refreshToken,
    expiresIn,
    tokenType: 'Bearer' as const,
    customer: {
      id: storeCustomer.id,
      customerAccountId: params.account.id,
      fullName: effectiveName || storeCustomer.name || 'Cliente',
      phone: params.account.phone || storeCustomer.phone || null,
      email: params.account.emailNormalized || storeCustomer.email || null,
      avatarUrl: params.account.avatarUrl || null,
    },
  };
}

export async function sendStorefrontOtp(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    channel: 'whatsapp' | 'email';
    rawDestination: string;
    req: Request;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const ip = getClientIp(params.req);
  const ipCheck = otpIpLimiter.check(`otp:ip:${ip}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Demasiadas solicitudes. Espera ${ipCheck.retryAfterSeconds}s antes de pedir otro código.`,
      },
    };
  }

  const normalizedDest =
    params.channel === 'whatsapp'
      ? normalizePhoneE164(params.rawDestination)
      : normalizeEmailDestination(params.rawDestination);

  if (!normalizedDest) {
    return {
      status: 400,
      body: {
        success: false,
        error:
          params.channel === 'whatsapp'
            ? 'Ingresa un número de WhatsApp válido con código de país (ej. +51999888777).'
            : 'Ingresa un correo electrónico válido.',
      },
    };
  }

  const destCheck = otpDestLimiter.check(
    `otp:dest:${params.store.id}:${params.channel}:${normalizedDest}`
  );
  if (!destCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Ya enviamos códigos recientes a este destino. Espera ${destCheck.retryAfterSeconds}s.`,
      },
    };
  }

  const storeCheck = otpStoreLimiter.check(`otp:store:${params.store.id}`);
  if (!storeCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Límite temporal de envíos alcanzado en esta tienda.' },
    };
  }

  const code = String(crypto.randomInt(100_000, 1_000_000));
  const codeHash = hashOtpCode(params.store.id, params.channel, normalizedDest, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  const challenge = await createOtpChallengeInRepo(prisma, {
    storeId: params.store.id,
    channel: params.channel,
    destination: normalizedDest,
    codeHash,
    expiresAt,
    maxAttempts: 5,
    ipHash: hashIpAddress(ip),
  });

  if (params.channel === 'whatsapp') {
    const sent = await sendOtpViaWhatsApp(
      prisma,
      params.store.id,
      params.store.businessName,
      normalizedDest,
      code
    );
    if (!sent.ok) {
      await invalidateOtpChallengeInRepo(prisma, challenge.id);
      return {
        status: 503,
        body: { success: false, error: sent.error || 'Error enviando código por WhatsApp.' },
      };
    }
  } else {
    const sent = await sendOtpViaEmail(params.store.businessName, normalizedDest, code);
    if (!sent.ok) {
      await invalidateOtpChallengeInRepo(prisma, challenge.id);
      return {
        status: sent.status || 502,
        body: { success: false, error: sent.error || 'Error enviando código por email.' },
      };
    }
  }

  return {
    status: 200,
    body: {
      success: true,
      channel: params.channel,
      destination: normalizedDest,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    },
  };
}

export async function verifyStorefrontOtpAndLogin(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    channel: 'whatsapp' | 'email';
    rawDestination: string;
    code: string;
    fullName?: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: { id: string; phone: string | null; emailNormalized: string | null; fullName: string; avatarUrl: string | null };
}> {
  const ipCheck = storefrontAuthLimiter.check(`verify:ip:${getClientIp(params.req)}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos. Espera unos segundos.' },
    };
  }

  const normalizedDest =
    params.channel === 'whatsapp'
      ? normalizePhoneE164(params.rawDestination)
      : normalizeEmailDestination(params.rawDestination);
  if (!normalizedDest) {
    return { status: 400, body: { success: false, error: 'Destino inválido.' } };
  }

  const codeHash = hashOtpCode(params.store.id, params.channel, normalizedDest, params.code);
  const check = await verifyAndConsumeOtpChallengeAtomicInRepo(prisma, {
    storeId: params.store.id,
    channel: params.channel,
    destination: normalizedDest,
    codeHash,
  });

  if (check.status !== 'verified') {
    const message =
      check.status === 'expired'
        ? 'El código expiró. Solicita uno nuevo.'
        : check.status === 'exhausted'
          ? 'Superaste el máximo de intentos. Solicita un nuevo código.'
          : 'Código incorrecto o inválido.';
    return { status: 401, body: { success: false, error: message } };
  }

  const account = await upsertCustomerAccountFromAuthInRepo(prisma, {
    ...(params.channel === 'whatsapp'
      ? { phone: normalizedDest, markPhoneVerified: true }
      : { emailNormalized: normalizedDest, markEmailVerified: true }),
    fullName: params.fullName,
  });

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account,
    storeId: params.store.id,
    fullNameHint: params.fullName,
    req: params.req,
  });

  return {
    status: 200,
    account,
    body: {
      success: true,
      ...sessionPayload,
    },
  };
}

export async function verifyGoogleIdTokenForCustomer(
  idToken: string
): Promise<
  | {
      ok: true;
      sub: string;
      emailNormalized: string;
      fullName: string;
      avatarUrl: string | null;
    }
  | { ok: false; status: number; error: string }
> {
  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!resp.ok) {
      return { ok: false, status: 401, error: 'ID token de Google inválido o expirado.' };
    }
    const info: any = await resp.json();
    const expectedAud = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    if (expectedAud && String(info?.aud || '').trim() !== expectedAud) {
      return { ok: false, status: 401, error: 'El token de Google no corresponde a esta aplicación.' };
    }
    const emailVerified = info?.email_verified === true || info?.email_verified === 'true';
    const cleanEmail = normalizeEmailDestination(info?.email || '');
    const sub = String(info?.sub || '').trim();
    if (!sub || !cleanEmail || !emailVerified) {
      return {
        ok: false,
        status: 401,
        error: 'Tu cuenta de Google debe tener un correo verificado.',
      };
    }
    return {
      ok: true,
      sub,
      emailNormalized: cleanEmail,
      fullName: String(info?.name || '').trim(),
      avatarUrl: typeof info?.picture === 'string' ? info.picture : null,
    };
  } catch {
    return { ok: false, status: 502, error: 'No se pudo verificar el token con Google.' };
  }
}

export async function loginCustomerWithGoogleIdToken(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    idToken: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: { id: string; phone: string | null; emailNormalized: string | null; fullName: string; avatarUrl: string | null };
}> {
  const verified = await verifyGoogleIdTokenForCustomer(params.idToken);
  if (!verified.ok) {
    return { status: verified.status, body: { success: false, error: verified.error } };
  }

  const account = await upsertCustomerAccountFromAuthInRepo(prisma, {
    googleSub: verified.sub,
    emailNormalized: verified.emailNormalized,
    markEmailVerified: true,
    fullName: verified.fullName,
    avatarUrl: verified.avatarUrl,
  });

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account,
    storeId: params.store.id,
    fullNameHint: verified.fullName,
    req: params.req,
  });

  return {
    status: 200,
    account,
    body: {
      success: true,
      ...sessionPayload,
    },
  };
}

export async function verifySupabaseGoogleAccessTokenForCustomer(
  accessToken: string
): Promise<
  | {
      ok: true;
      sub: string;
      emailNormalized: string;
      fullName: string;
      avatarUrl: string | null;
    }
  | { ok: false; status: number; error: string }
> {
  const supabaseUrl = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseKey = String(
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
  ).trim();
  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('placeholder')) {
    return { ok: false, status: 503, error: 'Autenticación con Google no configurada.' };
  }

  try {
    const resp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { ok: false, status: 401, error: 'Sesión de Google inválida o expirada.' };
    }

    const user: any = await resp.json().catch(() => null);
    const identities = Array.isArray(user?.identities) ? user.identities : [];
    const googleIdentity = identities.find(
      (i: any) => String(i?.provider || '').toLowerCase() === 'google'
    );
    const appProvider = String(user?.app_metadata?.provider || '').toLowerCase();
    const appProviders = Array.isArray(user?.app_metadata?.providers)
      ? user.app_metadata.providers.map((p: any) => String(p).toLowerCase())
      : [];

    if (!googleIdentity && appProvider !== 'google' && !appProviders.includes('google')) {
      return {
        ok: false,
        status: 401,
        error: 'La sesión verificada no corresponde a una cuenta de Google.',
      };
    }

    const cleanEmail = normalizeEmailDestination(user?.email || '');
    const emailVerified = Boolean(
      user?.email_confirmed_at ||
        user?.confirmed_at ||
        user?.user_metadata?.email_verified === true ||
        googleIdentity?.identity_data?.email_verified === true
    );
    const sub = String(
      googleIdentity?.id ||
        googleIdentity?.identity_data?.sub ||
        user?.user_metadata?.sub ||
        user?.id ||
        ''
    ).trim();

    if (!sub || !cleanEmail || !emailVerified) {
      return {
        ok: false,
        status: 401,
        error: 'Tu cuenta de Google debe tener un correo verificado.',
      };
    }

    const fullName = String(
      user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        googleIdentity?.identity_data?.full_name ||
        googleIdentity?.identity_data?.name ||
        ''
    ).trim();
    const avatarUrl =
      typeof user?.user_metadata?.avatar_url === 'string'
        ? user.user_metadata.avatar_url
        : typeof user?.user_metadata?.picture === 'string'
          ? user.user_metadata.picture
          : null;

    return {
      ok: true,
      sub,
      emailNormalized: cleanEmail,
      fullName,
      avatarUrl,
    };
  } catch {
    return { ok: false, status: 502, error: 'No se pudo verificar la sesión con Google.' };
  }
}

export async function loginCustomerWithSupabaseGoogleToken(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    supabaseAccessToken: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: { id: string; phone: string | null; emailNormalized: string | null; fullName: string; avatarUrl: string | null };
}> {
  const verified = await verifySupabaseGoogleAccessTokenForCustomer(params.supabaseAccessToken);
  if (!verified.ok) {
    return { status: verified.status, body: { success: false, error: verified.error } };
  }

  const account = await upsertCustomerAccountFromAuthInRepo(prisma, {
    googleSub: verified.sub,
    emailNormalized: verified.emailNormalized,
    markEmailVerified: true,
    fullName: verified.fullName,
    avatarUrl: verified.avatarUrl,
  });

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account,
    storeId: params.store.id,
    fullNameHint: verified.fullName,
    req: params.req,
  });

  return {
    status: 200,
    account,
    body: {
      success: true,
      ...sessionPayload,
    },
  };
}

export async function refreshCustomerSession(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    refreshToken: string;
    req: Request;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const newRefreshToken = `rt_ldn_${crypto.randomBytes(32).toString('base64url')}`;
  const newExpiresAt = new Date(Date.now() + CUSTOMER_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  const account = await rotateCustomerSessionAtomicInRepo(prisma, {
    oldTokenHash: hashTokenSha256(params.refreshToken),
    storeId: params.store.id,
    newTokenHash: hashTokenSha256(newRefreshToken),
    newExpiresAt,
    userAgent: String(params.req.headers['user-agent'] || '').slice(0, 240) || null,
    ipHash: hashIpAddress(getClientIp(params.req)),
  });

  if (!account) {
    return {
      status: 401,
      body: { success: false, error: 'Refresh token inválido, revocado o expirado.' },
    };
  }

  const storeCustomer = await ensureStoreCustomerLinkedInRepo(prisma, {
    storeId: params.store.id,
    customerAccountId: account.id,
    name: account.fullName || undefined,
    phone: account.phone || undefined,
    email: account.emailNormalized || undefined,
  });

  const { accessToken, expiresIn } = signCustomerJwt({
    customerAccountId: account.id,
    storeCustomerId: storeCustomer.id,
    storeId: params.store.id,
  });

  return {
    status: 200,
    body: {
      success: true,
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn,
      tokenType: 'Bearer',
      customer: {
        id: storeCustomer.id,
        customerAccountId: account.id,
        fullName: account.fullName || storeCustomer.name || 'Cliente',
        phone: account.phone || storeCustomer.phone || null,
        email: account.emailNormalized || storeCustomer.email || null,
        avatarUrl: account.avatarUrl || null,
      },
    },
  };
}

export async function logoutCustomerSession(
  prisma: PrismaClient,
  storeId: string,
  refreshToken?: string
) {
  if (refreshToken) {
    await revokeCustomerSessionByHashInRepo(prisma, hashTokenSha256(refreshToken), storeId);
  }
  return { status: 200, body: { success: true } };
}

export async function logoutAllCustomerSessions(
  prisma: PrismaClient,
  claims: StorefrontCustomerClaims
) {
  const revokedCount = await revokeAllCustomerSessionsInRepo(
    prisma,
    claims.customerAccountId,
    claims.storeId
  );
  return { status: 200, body: { success: true, revokedCount } };
}

export async function getPublicStoreOverviewForStorefront(
  prisma: PrismaClient,
  store: StorefrontStoreContext
) {
  const pub = await fetchPublicStorefrontBySlug(prisma, store.username || store.id);
  if (!pub) {
    return null;
  }
  return {
    id: pub.id,
    username: pub.username,
    businessName: pub.businessName,
    description: pub.description || '',
    category: pub.category || '',
    logoUrl: pub.logoUrl || null,
    bannerUrl: pub.bannerUrl || null,
    primaryColor: pub.primaryColor || '#164e43',
    currency: pub.currency || 'PEN',
    country: pub.country || 'Perú',
    hideDecimals: Boolean(pub.hideDecimals),
    whatsappNumber: pub.whatsappNumber || null,
    address: pub.address || null,
    hasBusinessHours: Boolean(pub.hasBusinessHours),
    businessHoursTimezone: pub.businessHoursTimezone || 'America/Lima',
    schedules: pub.schedules || [],
    shippingZones: pub.shippingZones || [],
    paymentConfig: pub.paymentConfig || null,
    promotions: pub.promotions || [],
    minOrder: {
      general: Number(pub.minOrderGeneral || 0),
      pickup: Boolean(pub.minOrderPickup),
      delivery: Boolean(pub.minOrderDelivery),
    },
    moduleMayoristas: Boolean(pub.moduleMayoristas),
  };
}

export async function getStorefrontCatalog(
  prisma: PrismaClient,
  storeId: string,
  opts: { category?: string; search?: string; featuredOnly?: boolean }
) {
  const { products, categories } = await listStorefrontProductsInRepo(prisma, storeId, opts);
  return {
    categories,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: Number(p.price),
      previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
      categoryId: p.categoryId,
      categoryName: p.category?.name || 'General',
      images: p.images || [],
      productType: p.productType,
      isAvailable: p.isAvailable,
      hasStock: p.hasStock,
      stockQuantity: p.stockQuantity,
      manageStock: p.manageStock,
      isFeatured: p.isFeatured,
      badges: p.badges || [],
      sku: p.sku,
      wholesaleMinQuantity: p.wholesaleMinQuantity,
      wholesaleMinMessage: p.wholesaleMinMessage,
      wholesaleSumVariants: p.wholesaleSumVariants,
      wholesaleTiers: (p.wholesaleTiers || []).map((t) => ({
        id: t.id,
        minQuantity: t.minQuantity,
        unitPrice: Number(t.unitPrice),
      })),
      variants: (p.variants || []).map((v) => ({
        id: v.id,
        title: v.title,
        isRequired: v.isRequired,
        selectionType: v.selectionType,
        minSelections: v.minSelections,
        maxSelections: v.maxSelections,
        options: (v.options || []).map((o) => ({
          id: o.id,
          name: o.name,
          priceDelta: Number(o.price),
          hasStock: o.hasStock,
          stockQuantity: o.stockQuantity,
          imageUrl: o.imageUrl,
        })),
      })),
    })),
  };
}

export async function getStorefrontProductDetail(
  prisma: PrismaClient,
  storeId: string,
  productId: string
) {
  const p = await findStorefrontProductByIdInRepo(prisma, storeId, productId);
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: Number(p.price),
    previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
    categoryId: p.categoryId,
    categoryName: p.category?.name || 'General',
    images: p.images || [],
    productType: p.productType,
    isAvailable: p.isAvailable,
    hasStock: p.hasStock,
    stockQuantity: p.stockQuantity,
    manageStock: p.manageStock,
    isFeatured: p.isFeatured,
    badges: p.badges || [],
    sku: p.sku,
    wholesaleMinQuantity: p.wholesaleMinQuantity,
    wholesaleMinMessage: p.wholesaleMinMessage,
    wholesaleSumVariants: p.wholesaleSumVariants,
    wholesaleTiers: (p.wholesaleTiers || []).map((t) => ({
      id: t.id,
      minQuantity: t.minQuantity,
      unitPrice: Number(t.unitPrice),
    })),
    variants: (p.variants || []).map((v) => ({
      id: v.id,
      title: v.title,
      isRequired: v.isRequired,
      selectionType: v.selectionType,
      minSelections: v.minSelections,
      maxSelections: v.maxSelections,
      options: (v.options || []).map((o) => ({
        id: o.id,
        name: o.name,
        priceDelta: Number(o.price),
        hasStock: o.hasStock,
        stockQuantity: o.stockQuantity,
        imageUrl: o.imageUrl,
      })),
    })),
  };
}

export async function getCustomerMe(
  prisma: PrismaClient,
  claims: StorefrontCustomerClaims
) {
  const { account, storeCustomer } = await findCustomerProfileInRepo(
    prisma,
    claims.customerAccountId,
    claims.storeId
  );
  if (!account || !storeCustomer) return null;
  return {
    id: storeCustomer.id,
    customerAccountId: account.id,
    fullName: account.fullName || storeCustomer.name || '',
    phone: account.phone || storeCustomer.phone || null,
    phoneVerifiedAt: account.phoneVerifiedAt,
    email: account.emailNormalized || storeCustomer.email || null,
    emailVerifiedAt: account.emailVerifiedAt,
    avatarUrl: account.avatarUrl,
    docType: storeCustomer.docType || null,
    docNumber: storeCustomer.docNumber || null,
    marketingEmailOptIn: storeCustomer.optInStatus === 'confirmado',
    ordersCount: storeCustomer.ordersCount,
    totalSpent: Number(storeCustomer.totalSpent || 0),
    lastOrderAt: storeCustomer.lastOrderAt,
  };
}

export async function patchCustomerMe(
  prisma: PrismaClient,
  claims: StorefrontCustomerClaims,
  patch: {
    fullName?: string;
    email?: string;
    phone?: string;
    docType?: string;
    docNumber?: string;
    marketingEmailOptIn?: boolean;
  }
) {
  await updateCustomerProfileInRepo(prisma, {
    customerAccountId: claims.customerAccountId,
    storeId: claims.storeId,
    storeCustomerId: claims.storeCustomerId,
    ...patch,
  });
  return getCustomerMe(prisma, claims);
}

export async function listMyStoreOrders(
  prisma: PrismaClient,
  claims: StorefrontCustomerClaims,
  limit: number,
  offset: number
) {
  const orders = await listCustomerOrdersForStoreInRepo(
    prisma,
    claims.storeId,
    claims.storeCustomerId,
    limit,
    offset
  );
  return orders.map((o) => ({
    ...o,
    amount: Number(o.amount || 0),
    shippingCost: Number(o.shippingCost || 0),
    discountAmount: Number(o.discountAmount || 0),
    paidAmount: o.paidAmount != null ? Number(o.paidAmount) : null,
    pendingPaymentAmount: o.pendingPaymentAmount != null ? Number(o.pendingPaymentAmount) : null,
    items: (o.items || []).map((it) => ({ ...it, price: Number(it.price || 0) })),
    onlinePayments: (o.onlinePayments || []).map((op) => ({
      ...op,
      amount: Number(op.amount || 0),
    })),
  }));
}

export async function getMyStoreOrderDetail(
  prisma: PrismaClient,
  claims: StorefrontCustomerClaims,
  orderId: string
) {
  const o = await findCustomerOrderByIdForStoreInRepo(
    prisma,
    claims.storeId,
    claims.storeCustomerId,
    orderId
  );
  if (!o) return null;
  return {
    ...o,
    amount: Number(o.amount || 0),
    shippingCost: Number(o.shippingCost || 0),
    discountAmount: Number(o.discountAmount || 0),
    paidAmount: o.paidAmount != null ? Number(o.paidAmount) : null,
    pendingPaymentAmount: o.pendingPaymentAmount != null ? Number(o.pendingPaymentAmount) : null,
    items: (o.items || []).map((it) => ({ ...it, price: Number(it.price || 0) })),
    onlinePayments: (o.onlinePayments || []).map((op) => ({
      ...op,
      amount: Number(op.amount || 0),
    })),
  };
}

export async function createServerAuthoritativeStorefrontOrder(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    customerClaims?: StorefrontCustomerClaims;
    body: Record<string, any>;
    req: Request;
  }
) {
  let customerName = params.body.customerName;
  let customerPhone = params.body.customerPhone;
  let customerEmail = params.body.customerEmail;

  if (params.customerClaims) {
    const profile = await getCustomerMe(prisma, params.customerClaims);
    if (profile) {
      if (!customerName) customerName = profile.fullName || 'Cliente';
      if (!customerPhone && profile.phone) customerPhone = profile.phone;
      if (!customerEmail && profile.email) customerEmail = profile.email;
    }
  }

  if (!customerName || !String(customerName).trim()) {
    return {
      ok: false as const,
      httpStatus: 400,
      error: 'Ingresa el nombre del comprador para registrar el pedido.',
    };
  }

  // Bloquea cualquier intento del cliente de inyectar precios, totales, descuentos o estados
  const sanitizedBody = {
    items: params.body.items,
    customerId: params.customerClaims?.storeCustomerId || undefined,
    customerName: String(customerName).trim(),
    customerPhone: customerPhone ? String(customerPhone).trim() : undefined,
    customerEmail: customerEmail ? String(customerEmail).trim() : undefined,
    customerDocType: params.body.customerDocType,
    customerDocNumber: params.body.customerDocNumber,
    paymentMethod: params.body.paymentMethod,
    deliveryMethod: params.body.deliveryMethod,
    shippingCarrier: params.body.shippingCarrier,
    shippingAddress: params.body.shippingAddress,
    shippingDistrict: params.body.shippingDistrict,
    shippingCity: params.body.shippingCity,
    shippingRegion: params.body.shippingRegion,
    deliveryInstructions: params.body.deliveryInstructions,
    billingType: params.body.billingType,
    billingCountry: params.body.billingCountry,
    billingName: params.body.billingName,
    billingDocType: params.body.billingDocType,
    billingDocNumber: params.body.billingDocNumber,
    couponCode: params.body.couponCode,
    promotionId: params.body.promotionId,
    notes: params.body.notes,
    additionalFieldValues: params.body.additionalFieldValues,
  };

  const baseUrl =
    process.env.APP_URL ||
    process.env.PUBLIC_APP_URL ||
    `${params.req.protocol}://${params.req.get('host')}`;

  const res = await createFullOrder(prisma, {
    targetStore: {
      id: params.store.id,
      userId: params.store.userId,
      isDisabled: params.store.isDisabled,
      username: params.store.username,
      businessName: params.store.businessName,
      currency: params.store.currency,
      moduleMayoristas: params.store.moduleMayoristas,
    } as any,
    isOwnerOrAdminCaller: false,
    body: sanitizedBody,
    req: params.req,
    baseUrl,
  });

  if (
    res.ok &&
    typeof params.body.marketingEmailOptIn === 'boolean' &&
    params.customerClaims?.storeCustomerId
  ) {
    await prisma.storeCustomer
      .updateMany({
        where: {
          id: params.customerClaims.storeCustomerId,
          storeId: params.store.id,
        },
        data: {
          optInStatus: params.body.marketingEmailOptIn ? 'confirmado' : 'de_baja',
          optInSource: 'storefront_checkout',
          optInAt: new Date(),
        },
      })
      .catch(() => {});
  }

  return res;
}

const PROMO_REASON_LABELS: Record<string, string> = {
  PROMOTION_NOT_FOUND: 'El código promocional no existe o ya no está activo.',
  PROMOTION_NOT_STARTED: 'Esta promoción aún no ha iniciado.',
  PROMOTION_EXPIRED: 'Este código promocional ha expirado.',
  FIRST_PURCHASE_ONLY: 'Este código solo aplica para tu primera compra.',
  MAX_TOTAL_USES_REACHED: 'Este código alcanzó el límite máximo de usos.',
  MAX_CUSTOMER_USES_REACHED: 'Ya utilizaste este código el máximo de veces permitido.',
  NO_ELIGIBLE_ITEMS: 'Ningún producto de tu carrito aplica para este código.',
  MIN_PURCHASE_NOT_MET: 'Tu compra aún no alcanza el monto mínimo requerido para este cupón.',
};

export async function quoteStorefrontCheckout(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    customerClaims?: StorefrontCustomerClaims;
    body: {
      items: Array<{ productId: string; quantity: number; variantOptionIds?: string[] }>;
      couponCode?: string;
      promotionId?: string;
      deliveryMethod?: string;
      shippingCarrier?: string;
      customerPhone?: string;
    };
  }
) {
  const productIds = Array.from(new Set(params.body.items.map((it) => String(it.productId).trim())));
  const [dbProducts, activeZones] = await Promise.all([
    findPublicAvailableStoreProductsInRepo(prisma, params.store.id, productIds),
    findActiveShippingZonesWithTypesInRepo(prisma, params.store.id),
  ]);

  const productMap = new Map<string, (typeof dbProducts)[number]>();
  for (const p of dbProducts) productMap.set(p.id, p);

  const totalQtyByProduct = new Map<string, number>();
  for (const it of params.body.items) {
    const pid = String(it.productId).trim();
    const qty = Math.min(1000, Math.max(1, parseInt(String(it.quantity), 10) || 1));
    totalQtyByProduct.set(pid, (totalQtyByProduct.get(pid) || 0) + qty);
  }

  const isWholesaleEnabled = Boolean(params.store.moduleMayoristas);
  let subtotal = 0;
  const lineItems: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    lineTotal: number;
    quantity: number;
    imageUrl: string | null;
    variantLabels: string[];
  }> = [];
  const evaluableItems: Array<{
    productId: string | null;
    categoryId: string | null;
    price: number;
    quantity: number;
  }> = [];

  for (const it of params.body.items) {
    const pid = String(it.productId).trim();
    const dbProduct = productMap.get(pid);
    if (
      !dbProduct ||
      dbProduct.productType === 'Oculto:' ||
      dbProduct.productType === 'Sin stock:' ||
      dbProduct.productType === 'A consultar:' ||
      (!dbProduct.isAvailable && dbProduct.productType !== 'Variante:')
    ) {
      return {
        ok: false as const,
        status: 400,
        error: `Uno de los productos de tu carrito ya no está disponible.`,
      };
    }

    const qty = Math.min(1000, Math.max(1, parseInt(String(it.quantity), 10) || 1));
    const effectiveWholesaleQty =
      (dbProduct as any).wholesaleSumVariants !== false ? totalQtyByProduct.get(pid) || qty : qty;
    const minWholesaleQty = Math.max(1, Number((dbProduct as any).wholesaleMinQuantity) || 1);
    if (isWholesaleEnabled && minWholesaleQty > 1 && effectiveWholesaleQty < minWholesaleQty) {
      const customMsg = String((dbProduct as any).wholesaleMinMessage || '').trim();
      return {
        ok: false as const,
        status: 400,
        error: customMsg || `El pedido mínimo para "${dbProduct.name}" es de ${minWholesaleQty} unidades.`,
      };
    }

    const optionMap = new Map<string, { price: number; name: string; imageUrl: string | null }>();
    for (const v of dbProduct.variants || []) {
      for (const opt of v.options || []) {
        if (opt.visible !== false) {
          optionMap.set(opt.id, {
            price: Number(opt.price) || 0,
            name: opt.name,
            imageUrl: (opt as any).imageUrl || null,
          });
        }
      }
    }

    const requestedOptionIds = Array.isArray(it.variantOptionIds)
      ? Array.from(new Set(it.variantOptionIds.map((id) => String(id).trim()).filter((id) => optionMap.has(id))))
      : [];

    const optionsDelta = requestedOptionIds.reduce((s, id) => s + (optionMap.get(id)?.price || 0), 0);
    let baseProductPrice = Number(dbProduct.price) || 0;
    const rawTiers = Array.isArray((dbProduct as any).wholesaleTiers)
      ? (dbProduct as any).wholesaleTiers
      : [];
    if (isWholesaleEnabled && rawTiers.length > 0) {
      let bestTierQty = 0;
      for (const t of rawTiers) {
        const tMin = Number(t?.minQuantity) || 0;
        if (tMin >= 2 && tMin <= effectiveWholesaleQty && tMin > bestTierQty) {
          bestTierQty = tMin;
          baseProductPrice = Math.max(0, Number(t.unitPrice) || 0);
        }
      }
    }

    const unitPrice = Math.max(0, baseProductPrice + optionsDelta);
    const lineTotal = Number((unitPrice * qty).toFixed(2));
    subtotal += lineTotal;

    const optionImage = requestedOptionIds.map((id) => optionMap.get(id)?.imageUrl).find(Boolean) || null;
    lineItems.push({
      productId: dbProduct.id,
      name: dbProduct.name,
      unitPrice,
      lineTotal,
      quantity: qty,
      imageUrl: optionImage || (Array.isArray(dbProduct.images) && dbProduct.images[0]) || null,
      variantLabels: requestedOptionIds.map((id) => optionMap.get(id)?.name || '').filter(Boolean),
    });
    evaluableItems.push({
      productId: dbProduct.id,
      categoryId: dbProduct.categoryId ?? null,
      price: unitPrice,
      quantity: qty,
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  let discountAmount = 0;
  let freeShippingFromPromo = false;
  let promotionId: string | null = null;
  let promotionName: string | null = null;
  let couponError: string | null = null;
  let giftDescription: string | null = null;

  const cleanCode = String(params.body.couponCode || '').trim();
  const cleanPromoId = String(params.body.promotionId || '').trim();
  if (cleanCode || cleanPromoId) {
    const promoEval = await evaluatePromotionForOrder(prisma, {
      storeId: params.store.id,
      couponCode: cleanCode || null,
      promotionId: cleanPromoId || null,
      items: evaluableItems,
      itemsSubtotal: subtotal,
      customerId: params.customerClaims?.storeCustomerId || null,
      customerPhone: params.body.customerPhone ? String(params.body.customerPhone).trim() : null,
    });
    if (promoEval.applied) {
      discountAmount = Number(promoEval.discountAmount.toFixed(2));
      freeShippingFromPromo = promoEval.freeShipping;
      promotionId = promoEval.promotionId;
      promotionName = promoEval.promotionName;
      giftDescription = promoEval.giftDescription;
    } else if (promoEval.reason) {
      couponError = PROMO_REASON_LABELS[promoEval.reason] || 'No se pudo aplicar el código promocional.';
    }
  }

  const discountedSubtotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
  const normalizeStr = (v: unknown) =>
    String(v || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const normalizedDelivery = normalizeStr(params.body.deliveryMethod);
  const normalizedCarrier = normalizeStr(params.body.shippingCarrier);

  let shippingCost = 0;
  if (!freeShippingFromPromo && normalizedDelivery !== 'retiro en tienda') {
    const allTypes = activeZones.flatMap((z) => z.deliveryTypes || []);
    const matched = allTypes.find((dt) => {
      const tpl = normalizeStr(dt.template);
      const custom = normalizeStr(dt.customName);
      return (
        (normalizedCarrier &&
          (tpl === normalizedCarrier || custom === normalizedCarrier || normalizedCarrier.includes(tpl))) ||
        (normalizedDelivery &&
          (tpl === normalizedDelivery || (custom && (normalizedDelivery === custom || normalizedDelivery.includes(custom)))))
      );
    });
    if (matched) {
      if (matched.costMode === 'gratis') {
        shippingCost = 0;
      } else if (matched.costMode === 'fijo') {
        const freeFrom = Number(matched.freeShippingFrom || 0);
        shippingCost =
          freeFrom > 0 && discountedSubtotal >= freeFrom
            ? 0
            : Math.max(0, Number(matched.fixedCost) || 0);
      }
    }
  }

  const total = Math.max(0, Number((discountedSubtotal + shippingCost).toFixed(2)));

  return {
    ok: true as const,
    quote: {
      currency: params.store.currency || 'PEN',
      items: lineItems,
      subtotal,
      discountAmount,
      promotionId,
      promotionName,
      freeShipping: freeShippingFromPromo,
      giftDescription,
      couponError,
      shippingCost,
      total,
    },
  };
}

export async function validateOAuthClientAndRedirectUri(
  prisma: PrismaClient,
  clientId: string,
  redirectUri: string
): Promise<
  | {
      ok: true;
      store: StorefrontStoreContext;
      allowedOrigins: string[];
      redirectOrigin: string;
    }
  | { ok: false; status: number; error: string }
> {
  if (!clientId.startsWith('pk_live_')) {
    return { ok: false, status: 400, error: 'client_id debe ser una llave pública pk_live_ válido.' };
  }
  const keyRecord = await findPublishableApiKeyInRepo(prisma, clientId, hashTokenSha256(clientId));
  if (!keyRecord || !keyRecord.store || keyRecord.store.deletedAt || keyRecord.store.isDisabled) {
    return { ok: false, status: 404, error: 'Tienda o client_id no encontrado o deshabilitado.' };
  }
  const planSnap = await resolveStorePlanSnapshot(prisma, keyRecord.store.id);
  if (planSnap.planKey !== 'premium') {
    return {
      ok: false,
      status: 403,
      error: 'Storefront Headless y sus claves API están disponibles solo en el Plan Premium.',
    };
  }
  const normalizedRedirectOrigin = normalizeAllowedOriginUrl(redirectUri);
  if (!normalizedRedirectOrigin) {
    return { ok: false, status: 400, error: 'redirect_uri debe usar https:// (o http://localhost en desarrollo).' };
  }
  const allowedList = (keyRecord.allowedOrigins || [])
    .map((o) => normalizeAllowedOriginUrl(o))
    .filter((v): v is string => Boolean(v));
  if (!allowedList.includes(normalizedRedirectOrigin)) {
    return {
      ok: false,
      status: 403,
      error: `El origen ${normalizedRedirectOrigin} no está autorizado en la llave pública pk_live_ de esta tienda.`,
    };
  }
  return {
    ok: true,
    store: {
      id: keyRecord.store.id,
      username: keyRecord.store.username,
      userId: keyRecord.store.userId,
      businessName: keyRecord.store.businessName,
      logoUrl: keyRecord.store.logoUrl,
      currency: keyRecord.store.currency,
      country: keyRecord.store.country,
      isDisabled: keyRecord.store.isDisabled,
      moduleMayoristas: Boolean(keyRecord.store.moduleMayoristas),
    },
    allowedOrigins: allowedList,
    redirectOrigin: normalizedRedirectOrigin,
  };
}

export async function issueCustomerOAuthAuthorizationCode(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerAccountId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    scope: string;
    state?: string;
  }
) {
  const rawCode = `ldn_ac_${crypto.randomBytes(28).toString('base64url')}`;
  await createCustomerOAuthCodeInRepo(prisma, {
    codeHash: hashTokenSha256(rawCode),
    storeId: params.storeId,
    customerAccountId: params.customerAccountId,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: params.codeChallengeMethod || 'S256',
    scope: params.scope || 'profile addresses orders',
    expiresAt: new Date(Date.now() + OAUTH_CODE_TTL_MS),
  });

  const target = new URL(params.redirectUri);
  target.searchParams.set('code', rawCode);
  if (params.state) {
    target.searchParams.set('state', params.state);
  }
  return { code: rawCode, redirectTo: target.toString() };
}

export async function exchangeCustomerOAuthCode(
  prisma: PrismaClient,
  params: {
    clientId: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
    req: Request;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const clientRes = await validateOAuthClientAndRedirectUri(
    prisma,
    params.clientId,
    params.redirectUri
  );
  if (!clientRes.ok) {
    return { status: clientRes.status, body: { success: false, error: clientRes.error } };
  }

  const codeRow = await consumeCustomerOAuthCodeAtomicInRepo(prisma, {
    codeHash: hashTokenSha256(params.code),
    storeId: clientRes.store.id,
    redirectUri: params.redirectUri,
  });

  if (!codeRow) {
    return {
      status: 400,
      body: { success: false, error: 'Código de autorización inválido, expirado o ya utilizado.' },
    };
  }

  if (
    codeRow.codeChallengeMethod !== 'S256' ||
    !verifyPkceS256(params.codeVerifier, codeRow.codeChallenge)
  ) {
    return {
      status: 401,
      body: { success: false, error: 'Verificación PKCE (code_verifier) fallida.' },
    };
  }

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account: codeRow.customerAccount,
    storeId: clientRes.store.id,
    req: params.req,
  });

  return {
    status: 200,
    body: {
      success: true,
      ...sessionPayload,
      scope: codeRow.scope,
    },
  };
}

export function hashCustomerPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

const DUMMY_CUSTOMER_PASSWORD_HASH = hashCustomerPassword('lidini-timing-guard-placeholder');

export function verifyCustomerPassword(password: string, storedHash: string | null | undefined): boolean {
  try {
    if (!storedHash || !storedHash.startsWith('scrypt$')) {
      // Ejecutar scrypt dummy para igualar tiempo de respuesta
      const [, nStr, rStr, pStr, saltStr, hashStr] = DUMMY_CUSTOMER_PASSWORD_HASH.split('$');
      const salt = Buffer.from(saltStr, 'base64url');
      const expected = Buffer.from(hashStr, 'base64url');
      crypto.scryptSync(password, salt, expected.length, {
        N: Number(nStr),
        r: Number(rStr),
        p: Number(pStr),
      });
      return false;
    }
    const parts = storedHash.split('$');
    if (parts.length !== 6) return false;
    const [, nStr, rStr, pStr, saltStr, hashStr] = parts;
    const N = Number(nStr);
    const r = Number(rStr);
    const p = Number(pStr);
    if (!N || !r || !p) return false;
    const salt = Buffer.from(saltStr, 'base64url');
    const expected = Buffer.from(hashStr, 'base64url');
    const actual = crypto.scryptSync(password, salt, expected.length, { N, r, p });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function parseCustomerIdentifier(raw: string):
  | { ok: true; kind: 'email'; emailNormalized: string }
  | { ok: true; kind: 'phone'; phone: string }
  | { ok: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Ingresa tu correo electrónico o número de WhatsApp.' };
  }
  if (trimmed.includes('@')) {
    const emailNormalized = normalizeEmailDestination(trimmed);
    if (!emailNormalized) {
      return { ok: false, error: 'Ingresa un correo electrónico válido.' };
    }
    return { ok: true, kind: 'email', emailNormalized };
  }
  const phone = normalizePhoneE164(trimmed);
  if (!phone) {
    return {
      ok: false,
      error: 'Ingresa un correo electrónico válido o un número de WhatsApp con código de país (ej. +51999888777).',
    };
  }
  return { ok: true, kind: 'phone', phone };
}

export async function registerCustomerAccountWithPassword(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    identifier: string;
    password: string;
    fullName?: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: { id: string; phone: string | null; emailNormalized: string | null; fullName: string; avatarUrl: string | null };
}> {
  const ipCheck = storefrontAuthLimiter.check(`pwd:reg:ip:${getClientIp(params.req)}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos. Espera unos segundos.' },
    };
  }

  const parsedId = parseCustomerIdentifier(params.identifier);
  if (!parsedId.ok) {
    return { status: 400, body: { success: false, error: parsedId.error } };
  }

  const passwordHash = hashCustomerPassword(params.password);
  const created = await createCustomerAccountWithPasswordInRepo(prisma, {
    ...(parsedId.kind === 'email'
      ? { emailNormalized: parsedId.emailNormalized }
      : { phone: parsedId.phone }),
    passwordHash,
    fullName: params.fullName,
  });

  if (created.conflict) {
    return {
      status: 409,
      body: {
        success: false,
        error: created.hasPassword
          ? 'Ya existe una cuenta con ese correo o teléfono. Inicia sesión con tu contraseña.'
          : 'Ya existe una cuenta asociada a ese correo o teléfono. Inicia sesión con Google.',
      },
    };
  }

  return {
    status: 201,
    account: created.account,
    body: { success: true },
  };
}

export async function authenticateCustomerWithPassword(
  prisma: PrismaClient,
  params: {
    identifier: string;
    password: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: { id: string; phone: string | null; emailNormalized: string | null; fullName: string; avatarUrl: string | null };
}> {
  const ip = getClientIp(params.req);
  const ipCheck = storefrontAuthLimiter.check(`pwd:login:ip:${ip}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos. Espera unos segundos.' },
    };
  }

  const parsedId = parseCustomerIdentifier(params.identifier);
  if (!parsedId.ok) {
    return { status: 400, body: { success: false, error: parsedId.error } };
  }

  const destKey = parsedId.kind === 'email' ? parsedId.emailNormalized : parsedId.phone;
  const destCheck = storefrontAuthLimiter.check(`pwd:login:dest:${destKey}`);
  if (!destCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos para esta cuenta. Espera un minuto.' },
    };
  }

  const account = await findCustomerAccountByIdentifierInRepo(
    prisma,
    parsedId.kind === 'email'
      ? { emailNormalized: parsedId.emailNormalized }
      : { phone: parsedId.phone }
  );

  const valid = verifyCustomerPassword(params.password, account?.passwordHash);
  if (!account || !valid) {
    return {
      status: 401,
      body: {
        success: false,
        error:
          'Correo/teléfono o contraseña incorrectos. Si creaste tu cuenta con Google, usa esa opción.',
      },
    };
  }

  return {
    status: 200,
    account,
    body: { success: true },
  };
}

export async function setCustomerAccountPassword(
  prisma: PrismaClient,
  params: {
    customerAccountId: string;
    currentPassword?: string;
    newPassword: string;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const account = await findCustomerAccountByIdInRepo(prisma, params.customerAccountId);
  if (!account) {
    return { status: 404, body: { success: false, error: 'Cuenta de comprador no encontrada.' } };
  }
  if (account.passwordHash) {
    if (!params.currentPassword || !verifyCustomerPassword(params.currentPassword, account.passwordHash)) {
      return { status: 401, body: { success: false, error: 'La contraseña actual es incorrecta.' } };
    }
  }
  const newHash = hashCustomerPassword(params.newPassword);
  await updateCustomerAccountPasswordInRepo(prisma, account.id, newHash);
  return { status: 200, body: { success: true } };
}

export {
  createCustomerAddressInRepo,
  deleteCustomerAddressInRepo,
  listCustomerAddressesInRepo,
  updateCustomerAddressInRepo,
};
