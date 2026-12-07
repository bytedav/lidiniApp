import crypto from 'node:crypto';
import Redis from 'ioredis';
import { LRUCache } from 'lru-cache';

export const INSTANCE_ID = crypto.randomUUID();
const CACHE_INVALIDATE_CHANNEL = 'lidini:cache:invalidate';

type PubSubHandler = (payload: any) => void;

export interface DistributedCacheOptions {
  namespace: string;
  max: number;
  ttlMs: number;
}

export interface DistributedCacheAdapter<T extends object> {
  getSync(key: string): T | undefined;
  setSync(key: string, value: T): void;
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T, ttlMs?: number): Promise<void>;
  deleteSync(key: string): void;
  delete(key: string): Promise<void>;
  clear(): void;
  entries(): IterableIterator<[string, T]>;
  invalidateAcrossInstances(keys: string[]): void;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export interface RateLimitBackend {
  checkSync(bucketKey: string, now?: number): RateLimitCheckResult;
  checkAsync(bucketKey: string, now?: number): Promise<RateLimitCheckResult>;
}

export interface PubSubBroker {
  isRedisEnabled(): boolean;
  publish(channel: string, payload: unknown): Promise<void>;
  subscribe(channel: string, handler: PubSubHandler): () => void;
}

let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisInitAttempted = false;
let redisErrorLogged = false;
let redisDisabled = false;

const localPubSubListeners = new Map<string, Set<PubSubHandler>>();
const subscribedRedisChannels = new Set<string>();
const cacheRegistry = new Map<string, LRUCache<string, any>>();

function getRedisUrl(): string {
  return String(process.env.REDIS_URL || '').trim();
}

function disableRedisClients() {
  if (redisDisabled) return;
  redisDisabled = true;
  const oldPub = pubClient;
  const oldSub = subClient;
  pubClient = null;
  subClient = null;
  if (oldPub) {
    try {
      oldPub.disconnect(false);
    } catch {}
  }
  if (oldSub) {
    try {
      oldSub.disconnect(false);
    } catch {}
  }
}

function attachRedisErrorHandler(client: Redis, role: string) {
  client.on('error', (err: any) => {
    const code = String(err?.code || '');
    const msg = String(err?.message || err || '');
    if (!redisErrorLogged) {
      redisErrorLogged = true;
      console.warn(
        `[DistributedStore] Redis (${role}) no disponible temporalmente (${msg}); usando respaldo en memoria.`
      );
    }
    if (
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN' ||
      /ENOTFOUND|EAI_AGAIN/i.test(msg)
    ) {
      disableRedisClients();
    }
  });
  client.on('ready', () => {
    redisErrorLogged = false;
    if (role === 'sub' && subscribedRedisChannels.size > 0) {
      void client.subscribe(...Array.from(subscribedRedisChannels)).catch(() => {});
    }
  });
}

function ensureRedisClients(): { pub: Redis | null; sub: Redis | null } {
  if (redisDisabled) return { pub: null, sub: null };
  const url = getRedisUrl();
  if (!url) return { pub: null, sub: null };
  if (redisInitAttempted) {
    return { pub: pubClient, sub: subClient };
  }
  redisInitAttempted = true;
  try {
    const boundedRetry = (times: number) => {
      if (redisDisabled || times > 2) {
        disableRedisClients();
        return null;
      }
      return Math.min(times * 400, 1200);
    };
    pubClient = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2500,
      enableOfflineQueue: false,
      retryStrategy: boundedRetry,
    });
    subClient = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2500,
      enableOfflineQueue: false,
      retryStrategy: boundedRetry,
    });
    attachRedisErrorHandler(pubClient, 'pub');
    attachRedisErrorHandler(subClient, 'sub');

    subClient.on('message', (channel, rawMessage) => {
      try {
        const parsed = JSON.parse(rawMessage);
        if (parsed && parsed.__instanceId === INSTANCE_ID) {
          return;
        }
        const payload = parsed && '__payload' in parsed ? parsed.__payload : parsed;
        dispatchLocalPubSub(channel, payload);
      } catch {
        // ignore malformed message
      }
    });

    void pubClient.connect().catch(() => {});
    void subClient.connect().catch(() => {});
  } catch (err: any) {
    console.warn('[DistributedStore] No se pudo inicializar Redis; usando memoria local:', err?.message || err);
    disableRedisClients();
  }
  return { pub: pubClient, sub: subClient };
}

function dispatchLocalPubSub(channel: string, payload: any): void {
  const handlers = localPubSubListeners.get(channel);
  if (!handlers || handlers.size === 0) return;
  for (const handler of handlers) {
    try {
      handler(payload);
    } catch (err: any) {
      console.warn(`[PubSub] Error en suscriptor de "${channel}":`, err?.message || err);
    }
  }
}

export const distributedPubSub: PubSubBroker = {
  isRedisEnabled(): boolean {
    return Boolean(getRedisUrl()) && !redisDisabled && pubClient?.status === 'ready';
  },

  async publish(channel: string, payload: unknown): Promise<void> {
    dispatchLocalPubSub(channel, payload);
    const { pub } = ensureRedisClients();
    if (!pub || pub.status !== 'ready') return;
    try {
      await pub.publish(
        channel,
        JSON.stringify({ __instanceId: INSTANCE_ID, __payload: payload })
      );
    } catch {
      // fail-open to local instance delivery
    }
  },

  subscribe(channel: string, handler: PubSubHandler): () => void {
    let set = localPubSubListeners.get(channel);
    if (!set) {
      set = new Set<PubSubHandler>();
      localPubSubListeners.set(channel, set);
    }
    set.add(handler);

    const { sub } = ensureRedisClients();
    if (!subscribedRedisChannels.has(channel)) {
      subscribedRedisChannels.add(channel);
      if (sub && sub.status === 'ready') {
        void sub.subscribe(channel).catch(() => {});
      }
    }

    return () => {
      const current = localPubSubListeners.get(channel);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        localPubSubListeners.delete(channel);
      }
    };
  },
};

// Cross-instance L1 cache invalidation subscriber
distributedPubSub.subscribe(CACHE_INVALIDATE_CHANNEL, (msg: { namespace?: string; keys?: string[]; clearAll?: boolean }) => {
  if (!msg?.namespace) return;
  const cache = cacheRegistry.get(msg.namespace);
  if (!cache) return;
  if (msg.clearAll) {
    cache.clear();
    return;
  }
  if (Array.isArray(msg.keys)) {
    for (const key of msg.keys) {
      cache.delete(key);
    }
  }
});

export function createDistributedCache<T extends object>(
  options: DistributedCacheOptions
): DistributedCacheAdapter<T> {
  const { namespace, max, ttlMs } = options;
  const l1 = new LRUCache<string, T>({ max, ttl: ttlMs });
  cacheRegistry.set(namespace, l1);

  const fullRedisKey = (key: string) => `lidini:cache:${namespace}:${key}`;

  return {
    getSync(key: string): T | undefined {
      return l1.get(key);
    },

    setSync(key: string, value: T): void {
      l1.set(key, value);
      const { pub } = ensureRedisClients();
      if (pub && pub.status === 'ready') {
        void pub.set(fullRedisKey(key), JSON.stringify(value), 'PX', ttlMs).catch(() => {});
      }
    },

    async get(key: string): Promise<T | undefined> {
      const hit = l1.get(key);
      if (hit !== undefined) return hit;
      const { pub } = ensureRedisClients();
      if (!pub || pub.status !== 'ready') return undefined;
      try {
        const raw = await pub.get(fullRedisKey(key));
        if (!raw) return undefined;
        const parsed = JSON.parse(raw) as T;
        l1.set(key, parsed);
        return parsed;
      } catch {
        return undefined;
      }
    },

    async set(key: string, value: T, customTtlMs = ttlMs): Promise<void> {
      l1.set(key, value, { ttl: customTtlMs });
      const { pub } = ensureRedisClients();
      if (!pub || pub.status !== 'ready') return;
      try {
        await pub.set(fullRedisKey(key), JSON.stringify(value), 'PX', customTtlMs);
      } catch {
        // ignore transient Redis errors
      }
    },

    deleteSync(key: string): void {
      l1.delete(key);
      const { pub } = ensureRedisClients();
      if (pub && pub.status === 'ready') {
        void pub.del(fullRedisKey(key)).catch(() => {});
      }
    },

    async delete(key: string): Promise<void> {
      l1.delete(key);
      const { pub } = ensureRedisClients();
      if (!pub || pub.status !== 'ready') return;
      try {
        await pub.del(fullRedisKey(key));
      } catch {
        // ignore
      }
    },

    clear(): void {
      l1.clear();
      if (distributedPubSub.isRedisEnabled()) {
        void distributedPubSub.publish(CACHE_INVALIDATE_CHANNEL, {
          namespace,
          clearAll: true,
        });
      }
    },

    entries(): IterableIterator<[string, T]> {
      return l1.entries();
    },

    invalidateAcrossInstances(keys: string[]): void {
      if (keys.length === 0) return;
      for (const k of keys) {
        l1.delete(k);
      }
      const { pub } = ensureRedisClients();
      if (pub && pub.status === 'ready') {
        void pub.del(...keys.map(fullRedisKey)).catch(() => {});
        void distributedPubSub.publish(CACHE_INVALIDATE_CHANNEL, {
          namespace,
          keys,
        });
      }
    },
  };
}

const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

const PACE_WINDOW_LUA = `
local last = tonumber(redis.call("GET", KEYS[1]) or "0")
local now = tonumber(ARGV[1])
local interval = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])
local nextAt = now
local waitMs = 0
if last > 0 and (last + interval) > now then
  waitMs = (last + interval) - now
  nextAt = last + interval
end
redis.call("SET", KEYS[1], tostring(nextAt), "PX", ttl)
return waitMs
`;

const MAX_LOCAL_ENTRIES = 5000;
const inProcessLocks = new Set<string>();
const localIdempotencyMap = new Map<string, number>();

function pruneLocalTimestamps(map: Map<string, number>, now: number): void {
  for (const [k, exp] of map.entries()) {
    if (exp <= now) {
      map.delete(k);
    }
  }
  while (map.size > MAX_LOCAL_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey === undefined) break;
    map.delete(firstKey);
  }
}

export interface DistributedLockHandle {
  acquired: boolean;
  release: () => Promise<void>;
}

/**
 * Adquiere un lock distribuido (Redis NX + local) con TTL y liberación segura por token.
 */
export async function acquireDistributedLock(
  lockKey: string,
  ttlMs = 30_000
): Promise<DistributedLockHandle> {
  const cleanKey = String(lockKey || '').trim();
  if (!cleanKey) {
    return { acquired: false, release: async () => {} };
  }
  if (inProcessLocks.has(cleanKey)) {
    return { acquired: false, release: async () => {} };
  }
  inProcessLocks.add(cleanKey);

  const token = `${INSTANCE_ID}:${crypto.randomUUID()}`;
  const redisKey = `lidini:lock:${cleanKey}`;
  const { pub } = ensureRedisClients();
  let acquiredInRedis = false;

  if (pub && pub.status === 'ready') {
    try {
      const res = await pub.set(redisKey, token, 'PX', Math.max(1000, ttlMs), 'NX');
      if (res !== 'OK') {
        inProcessLocks.delete(cleanKey);
        return { acquired: false, release: async () => {} };
      }
      acquiredInRedis = true;
    } catch {
      // Fail-open to local lock if Redis temporarily fails
    }
  }

  let released = false;
  return {
    acquired: true,
    release: async () => {
      if (released) return;
      released = true;
      inProcessLocks.delete(cleanKey);
      if (acquiredInRedis && pub && pub.status === 'ready') {
        try {
          await pub.eval(RELEASE_LOCK_LUA, 1, redisKey, token);
        } catch {
          // Will naturally expire via TTL
        }
      }
    },
  };
}

/**
 * Ejecuta una tarea crítica solo si esta réplica adquiere el lock distribuido (cron/boot/runners).
 */
export async function withDistributedLock<T>(
  lockKey: string,
  ttlMs: number,
  task: () => Promise<T>
): Promise<{ acquired: boolean; result?: T }> {
  const handle = await acquireDistributedLock(lockKey, ttlMs);
  if (!handle.acquired) {
    return { acquired: false };
  }
  try {
    const result = await task();
    return { acquired: true, result };
  } finally {
    await handle.release();
  }
}

/**
 * Deduplicación distribuida (atomic Redis SET NX PX + fallback local acotado).
 * Retorna `true` si la clave YA existía (duplicado), o `false` si se registró por primera vez.
 */
export async function markIfNotSeenDistributed(
  namespace: string,
  key: string,
  ttlMs: number
): Promise<boolean> {
  const cleanNs = String(namespace || 'default').trim();
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;

  const now = Date.now();
  const localKey = `${cleanNs}:${cleanKey}`;
  if (localIdempotencyMap.size > MAX_LOCAL_ENTRIES) {
    pruneLocalTimestamps(localIdempotencyMap, now);
  }
  const existingLocalExp = localIdempotencyMap.get(localKey);
  if (existingLocalExp && existingLocalExp > now) {
    return true;
  }

  const { pub } = ensureRedisClients();
  if (pub && pub.status === 'ready') {
    try {
      const redisKey = `lidini:idem:${cleanNs}:${cleanKey}`;
      const res = await pub.set(redisKey, '1', 'PX', Math.max(500, ttlMs), 'NX');
      localIdempotencyMap.set(localKey, now + ttlMs);
      return res !== 'OK';
    } catch {
      // Fallback to local map
    }
  }

  localIdempotencyMap.set(localKey, now + ttlMs);
  return false;
}

/**
 * Marca una presencia efímera distribuida (p. ej. IDs de mensajes enviados por el bot) sin exigir condición NX.
 */
export async function markDistributedPresence(
  namespace: string,
  key: string,
  ttlMs: number
): Promise<void> {
  const cleanNs = String(namespace || 'default').trim();
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return;

  const now = Date.now();
  const localKey = `pres:${cleanNs}:${cleanKey}`;
  if (localIdempotencyMap.size > MAX_LOCAL_ENTRIES) {
    pruneLocalTimestamps(localIdempotencyMap, now);
  }
  localIdempotencyMap.set(localKey, now + Math.max(500, ttlMs));

  const { pub } = ensureRedisClients();
  if (pub && pub.status === 'ready') {
    try {
      const redisKey = `lidini:pres:${cleanNs}:${cleanKey}`;
      await pub.set(redisKey, '1', 'PX', Math.max(500, ttlMs));
    } catch {
      // ignore transient Redis errors
    }
  }
}

/**
 * Consulta si una clave de presencia fue marcada recientemente en cualquier réplica.
 */
export async function hasDistributedPresence(
  namespace: string,
  key: string
): Promise<boolean> {
  const cleanNs = String(namespace || 'default').trim();
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;

  const now = Date.now();
  const localKey = `pres:${cleanNs}:${cleanKey}`;
  const localExp = localIdempotencyMap.get(localKey);
  if (localExp && localExp > now) {
    return true;
  }

  const { pub } = ensureRedisClients();
  if (!pub || pub.status !== 'ready') return false;
  try {
    const redisKey = `lidini:pres:${cleanNs}:${cleanKey}`;
    const pttl = await pub.pttl(redisKey);
    if (pttl > 0) {
      localIdempotencyMap.set(localKey, now + pttl);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Sincroniza intervalos mínimos entre múltiples réplicas usando Redis Lua (p. ej. pacing de envíos WhatsApp).
 * Retorna la cantidad de milisegundos que el llamador debe esperar antes de ejecutar.
 */
export async function reserveDistributedCooldownSlot(
  namespace: string,
  key: string,
  minIntervalMs: number
): Promise<number> {
  if (minIntervalMs <= 0) return 0;
  const { pub } = ensureRedisClients();
  if (!pub || pub.status !== 'ready') return 0;
  try {
    const redisKey = `lidini:pace:${namespace}:${key}`;
    const now = Date.now();
    const ttl = Math.max(minIntervalMs * 4, 60_000);
    const waitMs = await pub.eval(
      PACE_WINDOW_LUA,
      1,
      redisKey,
      String(now),
      String(minIntervalMs),
      String(ttl)
    );
    const numWait = Number(waitMs);
    return Number.isFinite(numWait) && numWait > 0 ? Math.min(numWait, minIntervalMs * 5) : 0;
  } catch {
    return 0;
  }
}

export function createDistributedRateLimiter(options: {
  namespace: string;
  windowMs: number;
  maxHits: number;
}): RateLimitBackend {
  const { namespace, windowMs, maxHits } = options;
  const localHits = new Map<string, number[]>();

  const pruneLocal = (now: number) => {
    const windowStart = now - windowMs;
    for (const [key, timestamps] of localHits.entries()) {
      const kept = timestamps.filter((ts) => ts > windowStart);
      if (kept.length === 0) localHits.delete(key);
      else localHits.set(key, kept);
    }
    while (localHits.size > MAX_LOCAL_ENTRIES) {
      const oldestKey = localHits.keys().next().value;
      if (oldestKey === undefined) break;
      localHits.delete(oldestKey);
    }
  };

  const checkLocal = (bucketKey: string, now: number): RateLimitCheckResult => {
    if (localHits.size >= MAX_LOCAL_ENTRIES) pruneLocal(now);
    const windowStart = now - windowMs;
    const existing = localHits.get(bucketKey) || [];
    const recent = existing.filter((ts) => ts > windowStart);

    if (recent.length >= maxHits) {
      localHits.set(bucketKey, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds, remaining: 0 };
    }

    recent.push(now);
    localHits.set(bucketKey, recent);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, maxHits - recent.length),
    };
  };

  const redisBucketKey = (bucketKey: string, windowSlot: number) =>
    `lidini:rl:${namespace}:${bucketKey}:${windowSlot}`;

  return {
    checkSync(bucketKey: string, now = Date.now()): RateLimitCheckResult {
      const res = checkLocal(bucketKey, now);
      const { pub } = ensureRedisClients();
      if (pub && pub.status === 'ready') {
        const slot = Math.floor(now / windowMs);
        const rk = redisBucketKey(bucketKey, slot);
        void pub.eval(RATE_LIMIT_LUA, 1, rk, String(windowMs)).catch(() => {});
      }
      return res;
    },

    async checkAsync(bucketKey: string, now = Date.now()): Promise<RateLimitCheckResult> {
      const { pub } = ensureRedisClients();
      if (!pub || pub.status !== 'ready') {
        return checkLocal(bucketKey, now);
      }
      try {
        const slot = Math.floor(now / windowMs);
        const rk = redisBucketKey(bucketKey, slot);
        const raw = (await pub.eval(RATE_LIMIT_LUA, 1, rk, String(windowMs))) as [number, number];
        const count = Number(raw?.[0] || 1);
        const pttl = Math.max(1, Number(raw?.[1] || windowMs));
        if (count > maxHits) {
          return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
            remaining: 0,
          };
        }
        return {
          allowed: true,
          retryAfterSeconds: 0,
          remaining: Math.max(0, maxHits - count),
        };
      } catch {
        return checkLocal(bucketKey, now);
      }
    },
  };
}

export async function shutdownDistributedStore(): Promise<void> {
  const clients = [pubClient, subClient].filter((c): c is Redis => Boolean(c));
  pubClient = null;
  subClient = null;
  redisInitAttempted = false;
  inProcessLocks.clear();
  localIdempotencyMap.clear();
  await Promise.all(clients.map((c) => c.quit().catch(() => {})));
}
