import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, Response, NextFunction } from 'express';
import { LRUCache } from 'lru-cache';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { sendEvolutionTextMessage } from '../../chatbot/evolutionClient';
import { createFullOrder } from '../orders/ordersService';
import {
  fetchPublicStorefrontBySlug,
  normalizeAllowedOriginUrl,
} from '../store_settings';
import {
  consumeCustomerOAuthCodeAtomicInRepo,
  countCustomerPasskeysInRepo,
  createCustomerAccountWithPasswordInRepo,
  createCustomerAddressInRepo,
  createCustomerOAuthCodeInRepo,
  createCustomerPasskeyInRepo,
  createCustomerSessionInRepo,
  createOtpChallengeInRepo,
  deleteCustomerAddressInRepo,
  deleteCustomerPasskeyInRepo,
  ensureStoreCustomerLinkedInRepo,
  findCustomerAccountByIdInRepo,
  findCustomerAccountByIdentifierInRepo,
  findCustomerOrderByIdForStoreInRepo,
  findCustomerPasskeyByCredentialIdInRepo,
  findCustomerProfileInRepo,
  findPublishableApiKeyInRepo,
  findStoreChatbotInstanceInRepo,
  findStorefrontProductByIdInRepo,
  invalidateOtpChallengeInRepo,
  listCustomerAddressesInRepo,
  listCustomerOrdersForStoreInRepo,
  listCustomerPasskeysInRepo,
  listStorefrontProductsInRepo,
  revokeCustomerSessionByHashInRepo,
  rotateCustomerSessionAtomicInRepo,
  touchApiKeyLastUsedInRepo,
  updateCustomerAccountPasswordInRepo,
  updateCustomerAddressInRepo,
  updateCustomerPasskeyCounterInRepo,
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
  const appOrigins = [process.env.APP_URL, process.env.PUBLIC_APP_URL]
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

    const originCheck = isOriginAllowedForKey(
      req,
      requestOrigin,
      keyRecord.allowedOrigins || []
    );
    if (!originCheck.allowed) {
      return res.status(403).json({
        success: false,
        error:
          'Origen no autorizado para esta llave pública. Agrégalo en Configuración → Claves API → Orígenes permitidos.',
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

  return createFullOrder(prisma, {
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
          : 'Ya existe una cuenta asociada a ese correo o teléfono. Inicia sesión con Google o Passkey.',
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
          'Correo/teléfono o contraseña incorrectos. Si creaste tu cuenta con Google o Passkey, usa esa opción.',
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

export function issuePasskeySetupToken(customerAccountId: string, storeId: string): string {
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: customerAccountId,
      sid: storeId,
      purpose: 'passkey_setup',
      exp: Math.floor(Date.now() / 1000) + 5 * 60,
    })
  );
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getCustomerJwtSecret()).update(`pksetup:${payload}`).digest()
  );
  return `${payload}.${sig}`;
}

export function verifyPasskeySetupToken(
  token: string
): { customerAccountId: string; storeId: string } | null {
  try {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getCustomerJwtSecret()).update(`pksetup:${payloadB64}`).digest()
    );
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    if (payload?.purpose !== 'passkey_setup') return null;
    if (typeof payload?.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!payload?.sub || !payload?.sid) return null;
    return { customerAccountId: String(payload.sub), storeId: String(payload.sid) };
  } catch {
    return null;
  }
}

interface WebAuthnChallengeEntry {
  challenge: string;
  kind: 'register' | 'login';
  rpID: string;
  expectedOrigin: string;
  storeId: string;
  customerAccountId?: string;
}

const webAuthnChallengeStore = new LRUCache<string, WebAuthnChallengeEntry>({
  max: 5000,
  ttl: 5 * 60 * 1000,
});

export function resolveWebAuthnRpAndOrigin(req: Request): {
  rpID: string;
  expectedOrigin: string;
} {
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
    const effectiveProto = isLocal ? proto : forwardedProto || 'https';
    const parsed = new URL(`${effectiveProto}://${rawHost}`);
    return {
      rpID: parsed.hostname,
      expectedOrigin: parsed.origin,
    };
  }

  const appUrlRaw = String(process.env.APP_URL || '').trim();
  if (appUrlRaw) {
    try {
      const parsed = new URL(appUrlRaw);
      return { rpID: parsed.hostname, expectedOrigin: parsed.origin };
    } catch {
      // fallback
    }
  }

  return {
    rpID: 'localhost',
    expectedOrigin: `http://localhost:${process.env.PORT || 3000}`,
  };
}

export async function beginPasskeyAuthenticationForOAuth(
  prisma: PrismaClient,
  params: {
    storeId: string;
    identifier?: string;
    req: Request;
  }
) {
  const { rpID, expectedOrigin } = resolveWebAuthnRpAndOrigin(params.req);
  let allowCredentials: { id: string; transports?: AuthenticatorTransport[] }[] | undefined;

  if (params.identifier && params.identifier.trim()) {
    const parsedId = parseCustomerIdentifier(params.identifier);
    if (parsedId.ok) {
      const acc = await findCustomerAccountByIdentifierInRepo(
        prisma,
        parsedId.kind === 'email'
          ? { emailNormalized: parsedId.emailNormalized }
          : { phone: parsedId.phone }
      );
      if (acc) {
        const keys = await listCustomerPasskeysInRepo(prisma, acc.id);
        const matching = keys.filter((k) => k.rpId === rpID);
        if (matching.length > 0) {
          allowCredentials = matching.map((k) => ({
            id: k.credentialId,
            transports: (k.transports || []) as AuthenticatorTransport[],
          }));
        }
      }
    }
  }

  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials,
    userVerification: 'preferred',
    timeout: 60_000,
  });

  const challengeId = crypto.randomBytes(24).toString('base64url');
  webAuthnChallengeStore.set(challengeId, {
    challenge: options.challenge,
    kind: 'login',
    rpID,
    expectedOrigin,
    storeId: params.storeId,
  });

  return { challengeId, options };
}

export async function verifyPasskeyAuthenticationForOAuth(
  prisma: PrismaClient,
  params: {
    storeId: string;
    challengeId: string;
    credential: Record<string, any>;
    req: Request;
  }
): Promise<
  | {
      ok: true;
      account: {
        id: string;
        phone: string | null;
        emailNormalized: string | null;
        fullName: string;
        avatarUrl: string | null;
      };
    }
  | { ok: false; status: number; error: string }
> {
  const entry = webAuthnChallengeStore.get(params.challengeId);
  webAuthnChallengeStore.delete(params.challengeId);

  if (!entry || entry.kind !== 'login' || entry.storeId !== params.storeId) {
    return {
      ok: false,
      status: 400,
      error: 'El desafío de Passkey expiró o no es válido. Inténtalo nuevamente.',
    };
  }

  const credentialId = String(params.credential?.id || '').trim();
  if (!credentialId) {
    return { ok: false, status: 400, error: 'Credencial Passkey inválida.' };
  }

  const passkeyRow = await findCustomerPasskeyByCredentialIdInRepo(prisma, credentialId);
  if (!passkeyRow || !passkeyRow.customerAccount) {
    return {
      ok: false,
      status: 401,
      error: 'No encontramos una cuenta asociada a este Passkey en este dominio.',
    };
  }

  try {
    const verification = await verifyAuthenticationResponse({
      response: params.credential as AuthenticationResponseJSON,
      expectedChallenge: entry.challenge,
      expectedOrigin: entry.expectedOrigin,
      expectedRPID: entry.rpID,
      credential: {
        id: passkeyRow.credentialId,
        publicKey: new Uint8Array(passkeyRow.publicKey),
        counter: Number(passkeyRow.counter),
        transports: (passkeyRow.transports || []) as AuthenticatorTransport[],
      },
      requireUserVerification: false,
    });

    if (!verification.verified) {
      return { ok: false, status: 401, error: 'No se pudo verificar tu Passkey.' };
    }

    await updateCustomerPasskeyCounterInRepo(
      prisma,
      passkeyRow.id,
      verification.authenticationInfo.newCounter
    );

    return { ok: true, account: passkeyRow.customerAccount };
  } catch (err: any) {
    return {
      ok: false,
      status: 401,
      error: err?.message ? 'No se pudo verificar el Passkey del dispositivo.' : 'Verificación Passkey fallida.',
    };
  }
}

export async function beginPasskeyRegistration(
  prisma: PrismaClient,
  params: {
    customerAccountId: string;
    storeId: string;
    req: Request;
  }
) {
  const account = await findCustomerAccountByIdInRepo(prisma, params.customerAccountId);
  if (!account) return null;

  const { rpID, expectedOrigin } = resolveWebAuthnRpAndOrigin(params.req);
  const existingKeys = await listCustomerPasskeysInRepo(prisma, account.id);
  const userName = account.emailNormalized || account.phone || `comprador-${account.id.slice(0, 8)}`;
  const userDisplayName = account.fullName?.trim() || userName;

  const options = await generateRegistrationOptions({
    rpName: 'Lidini',
    rpID,
    userID: new TextEncoder().encode(account.id),
    userName,
    userDisplayName,
    timeout: 60_000,
    attestationType: 'none',
    excludeCredentials: existingKeys
      .filter((k) => k.rpId === rpID)
      .map((k) => ({
        id: k.credentialId,
        transports: (k.transports || []) as AuthenticatorTransport[],
      })),
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'preferred',
    },
  });

  const challengeId = crypto.randomBytes(24).toString('base64url');
  webAuthnChallengeStore.set(challengeId, {
    challenge: options.challenge,
    kind: 'register',
    rpID,
    expectedOrigin,
    storeId: params.storeId,
    customerAccountId: account.id,
  });

  return { challengeId, options };
}

export async function verifyPasskeyRegistration(
  prisma: PrismaClient,
  params: {
    customerAccountId: string;
    storeId: string;
    challengeId: string;
    credential: Record<string, any>;
    friendlyName?: string;
  }
): Promise<
  | { ok: true; passkey: any }
  | { ok: false; status: number; error: string }
> {
  const entry = webAuthnChallengeStore.get(params.challengeId);
  webAuthnChallengeStore.delete(params.challengeId);

  if (
    !entry ||
    entry.kind !== 'register' ||
    entry.customerAccountId !== params.customerAccountId ||
    entry.storeId !== params.storeId
  ) {
    return {
      ok: false,
      status: 400,
      error: 'El registro de Passkey expiró o no es válido. Intenta nuevamente.',
    };
  }

  try {
    const verification = await verifyRegistrationResponse({
      response: params.credential as RegistrationResponseJSON,
      expectedChallenge: entry.challenge,
      expectedOrigin: entry.expectedOrigin,
      expectedRPID: entry.rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return { ok: false, status: 400, error: 'No se pudo validar el Passkey.' };
    }

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const saved = await createCustomerPasskeyInRepo(prisma, {
      customerAccountId: params.customerAccountId,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey),
      counter: credential.counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: (credential.transports || []) as string[],
      rpId: entry.rpID,
      friendlyName: params.friendlyName || 'Este dispositivo',
    });

    return { ok: true, passkey: saved };
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'No se pudo registrar el Passkey en este dispositivo.',
    };
  }
}

export {
  countCustomerPasskeysInRepo,
  createCustomerAddressInRepo,
  deleteCustomerAddressInRepo,
  deleteCustomerPasskeyInRepo,
  listCustomerAddressesInRepo,
  listCustomerPasskeysInRepo,
  updateCustomerAddressInRepo,
};
