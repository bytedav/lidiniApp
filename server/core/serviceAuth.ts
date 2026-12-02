import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const EPHEMERAL_DEV_SERVICE_SECRET = crypto.randomBytes(32).toString('hex');

export interface InternalServiceClaims {
  iss: string;
  sub: string;
  aud: string;
  correlationId?: string;
  storeId?: string;
  iat: number;
  exp: number;
}

function getInternalServiceSecret(): string {
  const configured = String(process.env.INTERNAL_SERVICE_SECRET || '').trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    const fallback = String(
      process.env.OIDC_ENCRYPTION_SECRET || process.env.PRIVATE_MEDIA_SECRET || ''
    ).trim();
    if (fallback) return fallback;
  }
  return EPHEMERAL_DEV_SERVICE_SECRET;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

/**
 * Emite un token HMAC-SHA256 de corta duración para llamadas síncronas internas
 * entre microservicios (/internal/v1/*).
 */
export function signInternalServiceToken(params: {
  serviceId: string;
  audience?: string;
  correlationId?: string;
  storeId?: string;
  ttlSeconds?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = Math.min(300, Math.max(10, params.ttlSeconds ?? 60));
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims: InternalServiceClaims = {
    iss: 'lidini-internal',
    sub: params.serviceId,
    aud: params.audience || 'lidini-internal-api',
    ...(params.correlationId ? { correlationId: params.correlationId } : {}),
    ...(params.storeId ? { storeId: params.storeId } : {}),
    iat: nowSec,
    exp: nowSec + ttl,
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', getInternalServiceSecret())
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export function verifyInternalServiceToken(
  token: string,
  expectedAudience = 'lidini-internal-api'
): { ok: true; claims: InternalServiceClaims } | { ok: false; error: string } {
  try {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 3) {
      return { ok: false, error: 'INVALID_SERVICE_TOKEN_FORMAT' };
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getInternalServiceSecret())
      .update(signingInput)
      .digest();
    const providedSig = base64UrlDecode(sigB64);
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return { ok: false, error: 'INVALID_SERVICE_TOKEN_SIGNATURE' };
    }

    const claims = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as InternalServiceClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.iss !== 'lidini-internal' || claims.aud !== expectedAudience) {
      return { ok: false, error: 'INVALID_SERVICE_TOKEN_AUDIENCE' };
    }
    if (!claims.sub || typeof claims.exp !== 'number' || claims.exp < nowSec - 5) {
      return { ok: false, error: 'EXPIRED_SERVICE_TOKEN' };
    }
    return { ok: true, claims };
  } catch {
    return { ok: false, error: 'SERVICE_TOKEN_VERIFICATION_FAILED' };
  }
}

export function buildInternalServiceHeaders(params: {
  serviceId: string;
  correlationId?: string;
  storeId?: string;
}): Record<string, string> {
  const correlationId = params.correlationId || crypto.randomUUID();
  const token = signInternalServiceToken({
    serviceId: params.serviceId,
    correlationId,
    storeId: params.storeId,
  });
  return {
    'Content-Type': 'application/json',
    'X-Internal-Service-Token': token,
    'X-Internal-Service-Id': params.serviceId,
    'X-Correlation-Id': correlationId,
  };
}

export interface InternalAuthenticatedRequest extends Request {
  internalService?: InternalServiceClaims;
  correlationId?: string;
}

export function requireInternalServiceAuth(expectedAudience = 'lidini-internal-api') {
  return (req: InternalAuthenticatedRequest, res: Response, next: NextFunction) => {
    const rawHeader =
      String(req.headers['x-internal-service-token'] || '').trim() ||
      String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();

    if (!rawHeader) {
      return res.status(401).json({
        success: false,
        error: 'Se requiere token de autenticación interna entre servicios.',
      });
    }

    const verified = verifyInternalServiceToken(rawHeader, expectedAudience);
    if (!verified.ok) {
      return res.status(403).json({
        success: false,
        error: `Token interno inválido: ${verified.error}`,
      });
    }

    req.internalService = verified.claims;
    req.correlationId =
      String(req.headers['x-correlation-id'] || '').trim() ||
      verified.claims.correlationId ||
      crypto.randomUUID();
    res.setHeader('X-Correlation-Id', req.correlationId);
    return next();
  };
}
