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
  };

  const checkLocal = (bucketKey: string, now: number): RateLimitCheckResult => {
    if (localHits.size > 5000) pruneLocal(now);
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
        void pub
          .multi()
          .incr(rk)
          .pexpire(rk, windowMs)
          .exec()
          .catch(() => {});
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
        const results = await pub.multi().incr(rk).pttl(rk).exec();
        const count = Number(results?.[0]?.[1] || 1);
        let pttl = Number(results?.[1]?.[1] || -1);
        if (pttl < 0) {
          await pub.pexpire(rk, windowMs);
          pttl = windowMs;
        }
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
  await Promise.all(clients.map((c) => c.quit().catch(() => {})));
}
