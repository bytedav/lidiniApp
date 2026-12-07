import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, Response, NextFunction } from 'express';
import {
  getAiStudioOriginCounterpart,
  normalizePublicIntegrationOrigin,
} from '../../../lib/publicOrigin';
import {
  resolveProductEffectiveImages,
  resolveVariantOptionImages,
} from '../../../lib/variantImages';
import { resolveVariantOptionDisplayPrice } from '../../../lib/variantPricing';
import { SlidingWindowRateLimiter } from '../../privateMediaCrypto';
import { sendEvolutionTextMessage } from '../../chatbot/evolutionClient';
import { createFullOrder, previewPublicStorefrontOrder } from '../orders';
import {
  fetchPublicStorefrontBySlug,
  normalizeAllowedOriginUrl,
} from '../store_settings';
import {
  consumeCustomerOAuthCodeAtomicInRepo,
  createCustomerAddressInRepo,
  createCustomerOAuthCodeInRepo,
  createCustomerSessionInRepo,
  createOtpChallengeInRepo,
  deleteCustomerAddressInRepo,
  ensureStoreCustomerLinkedInRepo,
  findCustomerAccountByPhoneInRepo,
  findCustomerOrderByIdForStoreInRepo,
  findCustomerProfileInRepo,
  findPublishableApiKeyInRepo,
  findStoreChatbotInstanceInRepo,
  findStorefrontProductByIdInRepo,
  invalidateOtpChallengeInRepo,
  listCustomerAddressesInRepo,
  listCustomerOrdersForStoreInRepo,
  listStorefrontProductsInRepo,
  revokeCustomerSessionByHashInRepo,
  rotateCustomerSessionAtomicInRepo,
  touchApiKeyLastUsedInRepo,
  updateCustomerAccountPasswordInRepo,
  updateCustomerAddressInRepo,
  updateCustomerProfileInRepo,
  upsertCustomerAccountWithPasswordInRepo,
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

export function hashCustomerPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyCustomerPassword(password: string, storedHash: string): boolean {
  try {
    const parts = String(storedHash || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(password, salt, expectedBuf.length);
    return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

function hashOtpCode(
  storeId: string,
  purpose: 'register' | 'password_reset',
  destination: string,
  code: string
): string {
  return crypto
    .createHmac('sha256', getOtpPepper())
    .update(`${storeId}:whatsapp:${purpose}:${destination}:${code}`)
    .digest('hex');
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  const computed = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(codeChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function expandAllowedOriginVariants(rawOrigin?: string | null): string[] {
  const normalized = normalizeAllowedOriginUrl(rawOrigin);
  if (!normalized) return [];

  const variants = new Set<string>([normalized]);
  const aiCounterpart = getAiStudioOriginCounterpart(normalized);
  if (aiCounterpart) variants.add(aiCounterpart);

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
    const portSuffix = parsed.port ? `:${parsed.port}` : '';
    if (host !== 'localhost' && !host.endsWith('.localhost') && !isIp && !host.endsWith('.run.app')) {
      if (host.startsWith('www.')) {
        const apex = host.slice(4);
        if (apex.includes('.')) {
          const apexNorm = normalizeAllowedOriginUrl(`${parsed.protocol}//${apex}${portSuffix}`);
          if (apexNorm) variants.add(apexNorm);
        }
      } else {
        const labels = host.split('.');
        const isRootOrSecondLevelCcTld =
          labels.length === 2 ||
          (labels.length === 3 &&
            labels[2].length === 2 &&
            ['com', 'net', 'org', 'edu', 'gob', 'gov', 'co', 'tienda'].includes(labels[1]));
        if (isRootOrSecondLevelCcTld) {
          const wwwNorm = normalizeAllowedOriginUrl(`${parsed.protocol}//www.${host}${portSuffix}`);
          if (wwwNorm) variants.add(wwwNorm);
        }
      }
    }
  } catch {}

  return Array.from(variants);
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
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'https';
  if (host) {
    const selfVariants = expandAllowedOriginVariants(`${proto}://${host}`);
    if (selfVariants.includes(normalized)) {
      return { allowed: true, normalizedOrigin: normalized };
    }
  }
  const appOrigins = [process.env.APP_URL, process.env.PUBLIC_APP_URL].flatMap((u) =>
    expandAllowedOriginVariants(u)
  );
  if (appOrigins.includes(normalized)) {
    return { allowed: true, normalizedOrigin: normalized };
  }

  const normalizedAllowList = allowedOrigins.flatMap((o) => expandAllowedOriginVariants(o));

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

function extractVisitBeaconPublishableKey(req: Request): string {
  const queryKey = req.query?.key ?? req.query?.pk ?? req.query?.publishableKey;
  if (typeof queryKey === 'string' && queryKey.trim()) {
    return queryKey.trim();
  }
  let bodyObj: any = req.body;
  if (typeof bodyObj === 'string') {
    try {
      bodyObj = JSON.parse(bodyObj);
    } catch {
      bodyObj = null;
    }
  }
  if (bodyObj && typeof bodyObj === 'object') {
    const bodyKey = bodyObj.publishableKey ?? bodyObj.pk ?? bodyObj.key ?? bodyObj.lidiniKey;
    if (typeof bodyKey === 'string' && bodyKey.trim()) {
      return bodyKey.trim();
    }
  }
  return '';
}

export function createRequirePublishableKeyMiddleware(prisma: PrismaClient) {
  return async (req: StorefrontRequest, res: Response, next: NextFunction) => {
    // El preflight CORS se evalúa primero si trae key o para evitar cacheo abierto
    let rawKey = String(req.headers['x-lidini-key'] || '').trim();
    if (!rawKey && req.method === 'POST' && req.path === '/visits') {
      rawKey = extractVisitBeaconPublishableKey(req);
    }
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
  code: string,
  purpose: 'register' | 'password_reset'
): Promise<{ ok: boolean; error?: string }> {
  const cfg = await findStoreChatbotInstanceInRepo(prisma, storeId);
  const storeInstance =
    cfg?.evolutionInstanceName && cfg.connectionStatus === 'connected'
      ? cfg.evolutionInstanceName
      : '';
  const systemInstance = String(process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();

  if (!storeInstance && !systemInstance) {
    return {
      ok: false,
      error:
        'Esta tienda aún no tiene WhatsApp conectado para enviar el código de verificación.',
    };
  }

  const msg =
    purpose === 'password_reset'
      ? `Tu código para restablecer tu contraseña en *${storeName}* es: *${code}*\n\nVálido por 10 minutos. No compartas este código con nadie.`
      : `Tu código de verificación para crear tu cuenta en *${storeName}* es: *${code}*\n\nVálido por 10 minutos. No compartas este código con nadie.`;

  let res: { ok: boolean; error?: string } = { ok: false };
  if (storeInstance) {
    res = await sendEvolutionTextMessage(storeInstance, phoneE164, msg);
  }

  // EVOLUTION_SYSTEM_INSTANCE se usa únicamente como respaldo si la tienda no tiene instancia activa o falla
  if (!res.ok && systemInstance && systemInstance !== storeInstance) {
    res = await sendEvolutionTextMessage(systemInstance, phoneE164, msg);
  }

  if (!res.ok) {
    console.warn(
      `[Storefront OTP] No se pudo enviar OTP (${purpose}) para store=${storeId} (storeInstance=${storeInstance || 'none'}): ${res.error || 'Error desconocido'}`
    );
    return {
      ok: false,
      error:
        'No se pudo enviar el código por WhatsApp en este momento. Intenta de nuevo en unos segundos.',
    };
  }
  return { ok: true };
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

export async function loginStorefrontCustomerWithPassword(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    rawPhone: string;
    password: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: {
    id: string;
    phone: string | null;
    emailNormalized: string | null;
    fullName: string;
    avatarUrl: string | null;
  };
}> {
  const ip = getClientIp(params.req);
  const ipCheck = await storefrontAuthLimiter.checkAsync(`login:ip:${ip}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Demasiados intentos. Espera ${ipCheck.retryAfterSeconds}s antes de intentar de nuevo.`,
      },
    };
  }

  const normalizedPhone = normalizePhoneE164(params.rawPhone);
  if (!normalizedPhone) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Ingresa un número de WhatsApp válido con código de país (ej. +51999888777).',
      },
    };
  }

  const account = await findCustomerAccountByPhoneInRepo(prisma, normalizedPhone);
  if (!account) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'Número de WhatsApp o contraseña incorrectos.',
      },
    };
  }

  if (!account.passwordHash) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'PASSWORD_NOT_SET',
        error:
          'Esta cuenta aún no tiene contraseña configurada. Usa "¿Olvidaste tu contraseña?" para crear una.',
      },
    };
  }

  if (!verifyCustomerPassword(params.password, account.passwordHash)) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'Número de WhatsApp o contraseña incorrectos.',
      },
    };
  }

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account,
    storeId: params.store.id,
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

export async function sendStorefrontRegisterOtp(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    rawPhone: string;
    password: string;
    fullName: string;
    req: Request;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const ip = getClientIp(params.req);
  const ipCheck = await otpIpLimiter.checkAsync(`otp:ip:${ip}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Demasiadas solicitudes. Espera ${ipCheck.retryAfterSeconds}s antes de pedir otro código.`,
      },
    };
  }

  const normalizedPhone = normalizePhoneE164(params.rawPhone);
  if (!normalizedPhone) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Ingresa un número de WhatsApp válido con código de país (ej. +51999888777).',
      },
    };
  }

  const cleanFullName = String(params.fullName || '').trim();
  if (cleanFullName.length < 2) {
    return {
      status: 400,
      body: { success: false, error: 'Ingresa tu nombre completo.' },
    };
  }

  const existingAccount = await findCustomerAccountByPhoneInRepo(prisma, normalizedPhone);
  if (existingAccount && existingAccount.passwordHash) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'ACCOUNT_ALREADY_EXISTS',
        error:
          'Ya existe una cuenta registrada con este número de WhatsApp. Inicia sesión o recupera tu contraseña.',
      },
    };
  }

  const destCheck = await otpDestLimiter.checkAsync(
    `otp:dest:${params.store.id}:register:${normalizedPhone}`
  );
  if (!destCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Ya enviamos un código reciente a este WhatsApp. Espera ${destCheck.retryAfterSeconds}s.`,
      },
    };
  }

  const storeCheck = await otpStoreLimiter.checkAsync(`otp:store:${params.store.id}`);
  if (!storeCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Límite temporal de envíos alcanzado en esta tienda.' },
    };
  }

  const code = String(crypto.randomInt(10_000, 100_000));
  const codeHash = hashOtpCode(params.store.id, 'register', normalizedPhone, code);
  const pendingPasswordHash = hashCustomerPassword(params.password);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  const challenge = await createOtpChallengeInRepo(prisma, {
    storeId: params.store.id,
    purpose: 'register',
    destination: normalizedPhone,
    codeHash,
    pendingFullName: cleanFullName,
    pendingPasswordHash,
    expiresAt,
    maxAttempts: 5,
    ipHash: hashIpAddress(ip),
  });

  const sent = await sendOtpViaWhatsApp(
    prisma,
    params.store.id,
    params.store.businessName,
    normalizedPhone,
    code,
    'register'
  );
  if (!sent.ok) {
    await invalidateOtpChallengeInRepo(prisma, challenge.id);
    return {
      status: 503,
      body: { success: false, error: sent.error || 'Error enviando código por WhatsApp.' },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      destination: normalizedPhone,
      codeLength: 5,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    },
  };
}

export async function verifyStorefrontRegisterOtp(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    rawPhone: string;
    code: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: {
    id: string;
    phone: string | null;
    emailNormalized: string | null;
    fullName: string;
    avatarUrl: string | null;
  };
}> {
  const ipCheck = await storefrontAuthLimiter.checkAsync(`verify:ip:${getClientIp(params.req)}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos. Espera unos segundos.' },
    };
  }

  const normalizedPhone = normalizePhoneE164(params.rawPhone);
  if (!normalizedPhone) {
    return { status: 400, body: { success: false, error: 'Número de WhatsApp inválido.' } };
  }

  const codeHash = hashOtpCode(params.store.id, 'register', normalizedPhone, params.code);
  const check = await verifyAndConsumeOtpChallengeAtomicInRepo(prisma, {
    storeId: params.store.id,
    purpose: 'register',
    destination: normalizedPhone,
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

  if (!check.pendingPasswordHash) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'La solicitud de registro ya no es válida. Intenta registrarte nuevamente.',
      },
    };
  }

  const account = await upsertCustomerAccountWithPasswordInRepo(prisma, {
    phone: normalizedPhone,
    fullName: check.pendingFullName,
    passwordHash: check.pendingPasswordHash,
    markPhoneVerified: true,
  });

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account,
    storeId: params.store.id,
    fullNameHint: check.pendingFullName,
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

export async function sendStorefrontPasswordResetOtp(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    rawPhone: string;
    req: Request;
  }
): Promise<{ status: number; body: Record<string, any> }> {
  const ip = getClientIp(params.req);
  const ipCheck = await otpIpLimiter.checkAsync(`otp:ip:${ip}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Demasiadas solicitudes. Espera ${ipCheck.retryAfterSeconds}s antes de pedir otro código.`,
      },
    };
  }

  const normalizedPhone = normalizePhoneE164(params.rawPhone);
  if (!normalizedPhone) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Ingresa un número de WhatsApp válido con código de país (ej. +51999888777).',
      },
    };
  }

  const account = await findCustomerAccountByPhoneInRepo(prisma, normalizedPhone);
  if (!account) {
    return {
      status: 404,
      body: {
        success: false,
        error: 'No encontramos ninguna cuenta registrada con ese número de WhatsApp.',
      },
    };
  }

  const destCheck = await otpDestLimiter.checkAsync(
    `otp:dest:${params.store.id}:reset:${normalizedPhone}`
  );
  if (!destCheck.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: `Ya enviamos un código reciente a este WhatsApp. Espera ${destCheck.retryAfterSeconds}s.`,
      },
    };
  }

  const storeCheck = await otpStoreLimiter.checkAsync(`otp:store:${params.store.id}`);
  if (!storeCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Límite temporal de envíos alcanzado en esta tienda.' },
    };
  }

  const code = String(crypto.randomInt(10_000, 100_000));
  const codeHash = hashOtpCode(params.store.id, 'password_reset', normalizedPhone, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  const challenge = await createOtpChallengeInRepo(prisma, {
    storeId: params.store.id,
    purpose: 'password_reset',
    destination: normalizedPhone,
    codeHash,
    expiresAt,
    maxAttempts: 5,
    ipHash: hashIpAddress(ip),
  });

  const sent = await sendOtpViaWhatsApp(
    prisma,
    params.store.id,
    params.store.businessName,
    normalizedPhone,
    code,
    'password_reset'
  );
  if (!sent.ok) {
    await invalidateOtpChallengeInRepo(prisma, challenge.id);
    return {
      status: 503,
      body: { success: false, error: sent.error || 'Error enviando código por WhatsApp.' },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      destination: normalizedPhone,
      codeLength: 5,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    },
  };
}

export async function verifyStorefrontPasswordResetOtp(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    rawPhone: string;
    code: string;
    newPassword: string;
    req: Request;
  }
): Promise<{
  status: number;
  body: Record<string, any>;
  account?: {
    id: string;
    phone: string | null;
    emailNormalized: string | null;
    fullName: string;
    avatarUrl: string | null;
  };
}> {
  const ipCheck = await storefrontAuthLimiter.checkAsync(`verify:ip:${getClientIp(params.req)}`);
  if (!ipCheck.allowed) {
    return {
      status: 429,
      body: { success: false, error: 'Demasiados intentos. Espera unos segundos.' },
    };
  }

  const normalizedPhone = normalizePhoneE164(params.rawPhone);
  if (!normalizedPhone) {
    return { status: 400, body: { success: false, error: 'Número de WhatsApp inválido.' } };
  }

  const codeHash = hashOtpCode(params.store.id, 'password_reset', normalizedPhone, params.code);
  const check = await verifyAndConsumeOtpChallengeAtomicInRepo(prisma, {
    storeId: params.store.id,
    purpose: 'password_reset',
    destination: normalizedPhone,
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

  const account = await findCustomerAccountByPhoneInRepo(prisma, normalizedPhone);
  if (!account) {
    return { status: 404, body: { success: false, error: 'Cuenta no encontrada.' } };
  }

  const updated = await updateCustomerAccountPasswordInRepo(prisma, {
    customerAccountId: account.id,
    passwordHash: hashCustomerPassword(params.newPassword),
    revokeSessions: true,
  });
  if (!updated) {
    return { status: 404, body: { success: false, error: 'Cuenta no encontrada.' } };
  }

  const sessionPayload = await issueCustomerSessionTokens(prisma, {
    account: updated,
    storeId: params.store.id,
    req: params.req,
  });

  return {
    status: 200,
    account: updated,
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
  opts: { category?: string; brand?: string; search?: string; featuredOnly?: boolean }
) {
  const { products, categories, brands } = await listStorefrontProductsInRepo(prisma, storeId, opts);
  return {
    categories,
    brands,
    products: products.map((p: any) => {
      const pcLinks = Array.isArray(p.productCategories) ? p.productCategories : [];
      const catObjs = new Map<string, { id: string; name: string; parentId: string | null }>();
      if (p.category?.id && p.category?.name) {
        catObjs.set(p.category.id, {
          id: p.category.id,
          name: p.category.name,
          parentId: p.category.parentId ?? null,
        });
      }
      for (const link of pcLinks) {
        if (link?.category?.id && link?.category?.name && !catObjs.has(link.category.id)) {
          catObjs.set(link.category.id, {
            id: link.category.id,
            name: link.category.name,
            parentId: link.category.parentId ?? null,
          });
        }
      }
      const categoryIds = Array.from(catObjs.keys());
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        price: Number(p.price),
        previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
        categoryId: p.categoryId,
        categoryName: p.category?.name || 'General',
        categoryIds,
        categories: Array.from(catObjs.values()),
        brandId: p.brandId ?? null,
        brandName: p.brand?.name || null,
        brand: p.brand
          ? { id: p.brand.id, name: p.brand.name, imageUrl: p.brand.imageUrl ?? null }
          : null,
        images: resolveProductEffectiveImages(p),
        productType: p.productType,
        isAvailable: p.isAvailable,
        hasStock: p.hasStock,
        stockQuantity: p.stockQuantity,
        manageStock: p.manageStock,
        isFeatured: p.isFeatured,
        badges: p.badges || [],
        sku: p.sku,
        wholesaleMinQuantity: p.wholesaleMinQuantity,
        wholesaleStepQuantity: Number(p.wholesaleStepQuantity) || 1,
        wholesaleMinMessage: p.wholesaleMinMessage,
        wholesaleSumVariants: p.wholesaleSumVariants,
        wholesaleTiers: (p.wholesaleTiers || []).map((t: any) => ({
          id: t.id,
          minQuantity: t.minQuantity,
          discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
          unitPrice: Number(t.unitPrice),
          discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
        })),
        variants: (p.variants || []).map((v: any) => ({
          id: v.id,
          title: v.title,
          isRequired: v.isRequired,
          isCombinable: Boolean(v.isCombinable) && (v.selectionType || 'una') === 'una',
          selectionType: v.selectionType,
          minSelections: v.minSelections,
          maxSelections: v.maxSelections,
          options: (v.options || []).map((o: any) => {
            const optImages = resolveVariantOptionImages(o);
            return {
              id: o.id,
              name: o.name,
              price: resolveVariantOptionDisplayPrice(Number(p.price), Number(o.price)),
              hasCustomPrice: Number(o.price) > 0,
              priceDelta: 0,
              hasStock: o.hasStock,
              stockQuantity: o.stockQuantity,
              imageUrl: optImages[0] ?? null,
              images: optImages,
            };
          }),
        })),
        skus: (p.skus || []).map((s: any) => {
          const skuImages = resolveVariantOptionImages(s);
          const skuPriceNum = Number(s.price) || 0;
          return {
            id: s.id,
            combinationKey: s.combinationKey,
            optionIds: Array.isArray(s.optionIds) ? s.optionIds : [],
            label: s.label || '',
            price: resolveVariantOptionDisplayPrice(Number(p.price), skuPriceNum),
            hasCustomPrice: skuPriceNum > 0,
            hasStock: s.hasStock !== false,
            manageStock: Boolean(s.manageStock),
            stockQuantity: s.stockQuantity ?? null,
            sku: s.sku || null,
            barcode: s.barcode || null,
            imageUrl: skuImages[0] ?? null,
            images: skuImages,
            wholesaleTiers: (s.wholesaleTiers || []).map((t: any) => ({
              id: t.id,
              minQuantity: t.minQuantity,
              discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
              unitPrice: Number(t.unitPrice),
              discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
            })),
          };
        }),
      };
    }),
  };
}

export async function getStorefrontProductDetail(
  prisma: PrismaClient,
  storeId: string,
  productId: string
) {
  const p: any = await findStorefrontProductByIdInRepo(prisma, storeId, productId);
  if (!p) return null;
  const pcLinks = Array.isArray(p.productCategories) ? p.productCategories : [];
  const catObjs = new Map<string, { id: string; name: string; parentId: string | null }>();
  if (p.category?.id && p.category?.name) {
    catObjs.set(p.category.id, {
      id: p.category.id,
      name: p.category.name,
      parentId: p.category.parentId ?? null,
    });
  }
  for (const link of pcLinks) {
    if (link?.category?.id && link?.category?.name && !catObjs.has(link.category.id)) {
      catObjs.set(link.category.id, {
        id: link.category.id,
        name: link.category.name,
        parentId: link.category.parentId ?? null,
      });
    }
  }
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: Number(p.price),
    previousPrice: p.previousPrice != null ? Number(p.previousPrice) : null,
    categoryId: p.categoryId,
    categoryName: p.category?.name || 'General',
    categoryIds: Array.from(catObjs.keys()),
    categories: Array.from(catObjs.values()),
    brandId: p.brandId ?? null,
    brandName: p.brand?.name || null,
    brand: p.brand
      ? { id: p.brand.id, name: p.brand.name, imageUrl: p.brand.imageUrl ?? null }
      : null,
    images: resolveProductEffectiveImages(p),
    productType: p.productType,
    isAvailable: p.isAvailable,
    hasStock: p.hasStock,
    stockQuantity: p.stockQuantity,
    manageStock: p.manageStock,
    isFeatured: p.isFeatured,
    badges: p.badges || [],
    sku: p.sku,
    wholesaleMinQuantity: p.wholesaleMinQuantity,
    wholesaleStepQuantity: Number(p.wholesaleStepQuantity) || 1,
    wholesaleMinMessage: p.wholesaleMinMessage,
    wholesaleSumVariants: p.wholesaleSumVariants,
    wholesaleTiers: (p.wholesaleTiers || []).map((t: any) => ({
      id: t.id,
      minQuantity: t.minQuantity,
      discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
      unitPrice: Number(t.unitPrice),
      discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
    })),
    variants: (p.variants || []).map((v: any) => ({
      id: v.id,
      title: v.title,
      isRequired: v.isRequired,
      isCombinable: Boolean(v.isCombinable) && (v.selectionType || 'una') === 'una',
      selectionType: v.selectionType,
      minSelections: v.minSelections,
      maxSelections: v.maxSelections,
      options: (v.options || []).map((o: any) => {
        const optImages = resolveVariantOptionImages(o);
        return {
          id: o.id,
          name: o.name,
          price: resolveVariantOptionDisplayPrice(Number(p.price), Number(o.price)),
          hasCustomPrice: Number(o.price) > 0,
          priceDelta: 0,
          hasStock: o.hasStock,
          stockQuantity: o.stockQuantity,
          imageUrl: optImages[0] ?? null,
          images: optImages,
        };
      }),
    })),
    skus: (p.skus || []).map((s: any) => {
      const skuImages = resolveVariantOptionImages(s);
      const skuPriceNum = Number(s.price) || 0;
      return {
        id: s.id,
        combinationKey: s.combinationKey,
        optionIds: Array.isArray(s.optionIds) ? s.optionIds : [],
        label: s.label || '',
        price: resolveVariantOptionDisplayPrice(Number(p.price), skuPriceNum),
        hasCustomPrice: skuPriceNum > 0,
        hasStock: s.hasStock !== false,
        manageStock: Boolean(s.manageStock),
        stockQuantity: s.stockQuantity ?? null,
        sku: s.sku || null,
        barcode: s.barcode || null,
        imageUrl: skuImages[0] ?? null,
        images: skuImages,
        wholesaleTiers: (s.wholesaleTiers || []).map((t: any) => ({
          id: t.id,
          minQuantity: t.minQuantity,
          discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
          unitPrice: Number(t.unitPrice),
          discountPercent: t.discountPercent != null ? Number(t.discountPercent) : null,
        })),
      };
    }),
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

  const rawHost = String(params.req.headers['x-forwarded-host'] || params.req.get('host') || '')
    .split(',')[0]
    .trim();
  const proto = params.req.headers['x-forwarded-proto']
    ? String(params.req.headers['x-forwarded-proto']).split(',')[0].trim()
    : params.req.protocol || 'https';
  const baseUrl = normalizePublicIntegrationOrigin(
    rawHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)
      ? `${proto}://${rawHost}`
      : process.env.APP_URL || process.env.PUBLIC_APP_URL || `${proto}://${rawHost || 'app.lidini.com'}`
  );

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

export async function previewStorefrontCheckout(
  prisma: PrismaClient,
  params: {
    store: StorefrontStoreContext;
    customerClaims?: StorefrontCustomerClaims;
    body: {
      items: Array<{ productId: string; quantity: number; variantOptionIds?: string[] }>;
      deliveryMethod?: string;
      shippingCarrier?: string;
      couponCode?: string;
      promotionId?: string;
      customerPhone?: string;
    };
  }
) {
  let customerPhone = params.body.customerPhone;
  if (params.customerClaims && !customerPhone) {
    const profile = await getCustomerMe(prisma, params.customerClaims).catch(() => null);
    if (profile?.phone) {
      customerPhone = profile.phone;
    }
  }

  return previewPublicStorefrontOrder(prisma, {
    targetStore: {
      id: params.store.id,
      currency: params.store.currency,
      moduleMayoristas: params.store.moduleMayoristas,
    },
    body: {
      items: params.body.items,
      deliveryMethod: params.body.deliveryMethod,
      shippingCarrier: params.body.shippingCarrier,
      couponCode: params.body.couponCode,
      promotionId: params.body.promotionId,
      customerId: params.customerClaims?.storeCustomerId || undefined,
      customerPhone: customerPhone ? String(customerPhone).trim() : undefined,
    },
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
  const allowedList = (keyRecord.allowedOrigins || []).flatMap((o) =>
    expandAllowedOriginVariants(o)
  );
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

export {
  createCustomerAddressInRepo,
  deleteCustomerAddressInRepo,
  listCustomerAddressesInRepo,
  updateCustomerAddressInRepo,
};
