import crypto from 'node:crypto';
import type express from 'express';
import { distributedPubSub } from './distributedStore';

const DEPLOY_EPOCH =
  String(
    process.env.K_REVISION ||
      process.env.RAILWAY_DEPLOYMENT_ID ||
      process.env.BUILD_ID ||
      process.env.npm_package_version ||
      'v1'
  )
    .slice(0, 12)
    .replace(/[^a-zA-Z0-9_-]/g, '') || 'v1';

const ETAG_BUMP_CHANNEL = 'lidini:etag:bump';
const storeEtagVersions = new Map<string, number>();

function applyLocalStoreEtagBump(scopeKey?: string | null): string {
  if (!scopeKey) {
    for (const [k, v] of storeEtagVersions.entries()) {
      storeEtagVersions.set(k, v + 1);
    }
    return `${DEPLOY_EPOCH}-all`;
  }
  const clean = String(scopeKey).toLowerCase().trim();
  const next = (storeEtagVersions.get(clean) ?? 0) + 1;
  storeEtagVersions.set(clean, next);
  return `${DEPLOY_EPOCH}-${next}`;
}

distributedPubSub.subscribe(ETAG_BUMP_CHANNEL, (msg: { scopeKey?: string | null }) => {
  applyLocalStoreEtagBump(msg?.scopeKey ?? null);
});

export function getStoreEtagVersion(scopeKey: string): string {
  const clean = String(scopeKey || '').toLowerCase().trim();
  const ver = storeEtagVersions.get(clean) ?? 0;
  return `${DEPLOY_EPOCH}-${ver}`;
}

export function bumpStoreEtagVersion(scopeKey?: string): string {
  const clean = scopeKey ? String(scopeKey).toLowerCase().trim() : null;
  if (distributedPubSub.isRedisEnabled()) {
    void distributedPubSub.publish(ETAG_BUMP_CHANNEL, { scopeKey: clean });
    const ver = clean ? (storeEtagVersions.get(clean) ?? 0) : 0;
    return clean ? `${DEPLOY_EPOCH}-${ver}` : `${DEPLOY_EPOCH}-all`;
  }
  return applyLocalStoreEtagBump(clean);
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

