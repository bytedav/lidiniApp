import crypto from 'node:crypto';
import type express from 'express';

const PROCESS_EPOCH = Math.random().toString(36).slice(2, 7);
const storeEtagVersions = new Map<string, number>();

export function getStoreEtagVersion(scopeKey: string): string {
  const clean = String(scopeKey || '').toLowerCase().trim();
  const ver = storeEtagVersions.get(clean) ?? 0;
  return `${PROCESS_EPOCH}-${ver}`;
}

export function bumpStoreEtagVersion(scopeKey?: string): string {
  if (!scopeKey) {
    for (const [k, v] of storeEtagVersions.entries()) {
      storeEtagVersions.set(k, v + 1);
    }
    return `${PROCESS_EPOCH}-all`;
  }
  const clean = String(scopeKey).toLowerCase().trim();
  const next = (storeEtagVersions.get(clean) ?? 0) + 1;
  storeEtagVersions.set(clean, next);
  return `${PROCESS_EPOCH}-${next}`;
}

function normalizeEtagValue(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2).trim() : trimmed;
}

export function matchesIfNoneMatch(req: express.Request, etag: string): boolean {
  const rawHeader = req.headers['if-none-match'];
  if (!rawHeader) return false;
  const headerVal = Array.isArray(rawHeader) ? rawHeader.join(',') : String(rawHeader);
  if (headerVal.trim() === '*') return true;
  const target = normalizeEtagValue(etag);
  return headerVal
    .split(',')
    .some((candidate) => normalizeEtagValue(candidate) === target);
}

export function buildWeakPayloadEtag(payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hash = crypto.createHash('sha1').update(serialized).digest('base64url');
  return `W/"${hash}"`;
}

export interface ConditionalEtagOptions {
  etag?: string;
  cacheControl?: string;
  vary?: string;
}

export function trySendNotModifiedByVersion(
  req: express.Request,
  res: express.Response,
  etag: string,
  cacheControl = 'private, no-cache',
  vary = 'Authorization, Cookie'
): boolean {
  res.setHeader('Cache-Control', cacheControl);
  res.vary(vary);
  res.setHeader('ETag', etag);
  if (matchesIfNoneMatch(req, etag)) {
    res.status(304).end();
    return true;
  }
  return false;
}

export function sendWithConditionalEtag(
  req: express.Request,
  res: express.Response,
  payload: unknown,
  options?: ConditionalEtagOptions
): express.Response {
  const etag = options?.etag || buildWeakPayloadEtag(payload);
  res.setHeader('Cache-Control', options?.cacheControl || 'private, no-cache');
  res.vary(options?.vary || 'Authorization, Cookie');
  res.setHeader('ETag', etag);
  if (matchesIfNoneMatch(req, etag)) {
    return res.status(304).end();
  }
  return res.json(payload);
}

type AuthMeStoreInvalidator = (aliases: Set<string> | null) => void;
let registeredAuthMeInvalidator: AuthMeStoreInvalidator | null = null;

export function registerAuthMeStoreInvalidator(fn: AuthMeStoreInvalidator | null): void {
  registeredAuthMeInvalidator = fn;
}

export function notifyAuthMeStoreInvalidator(aliases: Set<string> | null): void {
  try {
    registeredAuthMeInvalidator?.(aliases);
  } catch {}
}

