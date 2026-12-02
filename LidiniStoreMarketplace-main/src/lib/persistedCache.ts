const CACHE_PREFIX = 'lidini_swr_v1:';
const MAX_ENTRY_BYTES = 2_500_000;
const DEFAULT_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface PersistedEnvelope<T> {
  v: number;
  updatedAt: number;
  etag?: string;
  data: T;
}

export interface ReadPersistedResult<T> {
  data: T;
  updatedAt: number;
  etag?: string;
  isExpired: boolean;
  isSchemaMismatch: boolean;
}

const memoryMirror = new Map<string, PersistedEnvelope<unknown>>();

export function readPersistedData<T>(
  key: string,
  schemaVersion = 1,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  options?: { allowStaleFallback?: boolean }
): ReadPersistedResult<T> | undefined {
  if (!key) return undefined;
  const fullKey = `${CACHE_PREFIX}${key}`;

  try {
    let parsed = memoryMirror.get(fullKey) as PersistedEnvelope<T> | undefined;

    if (!parsed && typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(fullKey);
      if (!raw) return undefined;
      parsed = JSON.parse(raw) as PersistedEnvelope<T>;
      if (parsed && parsed.data !== undefined && typeof parsed.updatedAt === 'number') {
        memoryMirror.set(fullKey, parsed);
      }
    }

    if (!parsed || parsed.data === undefined || typeof parsed.updatedAt !== 'number') {
      return undefined;
    }

    const isSchemaMismatch = parsed.v !== schemaVersion;
    const isExpired = Date.now() - parsed.updatedAt > maxAgeMs;

    if ((isSchemaMismatch || isExpired) && !options?.allowStaleFallback) {
      if (isExpired && typeof window !== 'undefined') {
        window.localStorage.removeItem(fullKey);
        memoryMirror.delete(fullKey);
      }
      return undefined;
    }

    return {
      data: parsed.data,
      updatedAt: parsed.updatedAt,
      etag: parsed.etag,
      isExpired,
      isSchemaMismatch,
    };
  } catch {
    return undefined;
  }
}

export function writePersistedData<T>(
  key: string,
  data: T,
  schemaVersion = 1,
  etag?: string
): void {
  if (!key || data === undefined) return;
  const fullKey = `${CACHE_PREFIX}${key}`;
  const envelope: PersistedEnvelope<T> = {
    v: schemaVersion,
    updatedAt: Date.now(),
    ...(etag ? { etag } : {}),
    data,
  };

  memoryMirror.set(fullKey, envelope);

  if (typeof window === 'undefined') return;

  const persistTask = () => {
    try {
      const payload = JSON.stringify(envelope);
      if (payload.length > MAX_ENTRY_BYTES) return;
      window.localStorage.setItem(fullKey, payload);
    } catch {
      try {
        evictOldestCacheEntries(3);
        const payload = JSON.stringify(envelope);
        if (payload.length <= MAX_ENTRY_BYTES) {
          window.localStorage.setItem(fullKey, payload);
        }
      } catch {
        // Ignore if storage is disabled or strictly full
      }
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(persistTask, { timeout: 500 });
  } else {
    globalThis.setTimeout(persistTask, 0);
  }
}

export function removePersistedData(key: string): void {
  if (!key) return;
  const fullKey = `${CACHE_PREFIX}${key}`;
  memoryMirror.delete(fullKey);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(fullKey);
  } catch {
    // ignore
  }
}

export function clearPersistedByPrefix(prefix: string): void {
  const fullPrefix = `${CACHE_PREFIX}${prefix}`;
  for (const key of Array.from(memoryMirror.keys())) {
    if (key.startsWith(fullPrefix)) {
      memoryMirror.delete(key);
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

function evictOldestCacheEntries(count: number): void {
  if (typeof window === 'undefined') return;
  const entries: Array<{ key: string; updatedAt: number }> = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (!k || !k.startsWith(CACHE_PREFIX)) continue;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(k) || '{}');
      entries.push({ key: k, updatedAt: Number(parsed.updatedAt) || 0 });
    } catch {
      entries.push({ key: k, updatedAt: 0 });
    }
  }
  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  for (let i = 0; i < Math.min(count, entries.length); i++) {
    window.localStorage.removeItem(entries[i].key);
    memoryMirror.delete(entries[i].key);
  }
}
