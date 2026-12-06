const SWR_STORAGE_PREFIX = 'lidini:swr:v1:';
const CHATBOT_INBOX_PREFIX = 'lidini:chatbot-inbox:v1:';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_MAX_CHARS = 700_000;
const DEFAULT_MAX_ENTRIES = 8;

interface PersistedSwrEnvelope<T> {
  v: 1;
  buildId: string;
  savedAt: number;
  data: T;
}

export interface SessionSwrStore<T> {
  has: (key: string) => boolean;
  get: (key: string) => T | undefined;
  getSavedAt: (key: string) => number | undefined;
  set: (key: string, value: T) => void;
  delete: (key: string) => void;
  clear: () => void;
}

const memoryStores = new Set<Map<string, unknown>>();

function safeSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function createSessionSwrStore<T>(
  namespace: string,
  options?: {
    ttlMs?: number;
    maxChars?: number;
    maxEntries?: number;
  }
): SessionSwrStore<T> {
  const cleanNamespace = namespace.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'default';
  const prefix = `${SWR_STORAGE_PREFIX}${cleanNamespace}:`;
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const maxChars = options?.maxChars ?? DEFAULT_MAX_CHARS;
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES;

  const mem = new Map<string, T>();
  const memSavedAt = new Map<string, number>();
  memoryStores.add(mem as Map<string, unknown>);

  const readFromStorage = (key: string): T | undefined => {
    const st = safeSessionStorage();
    if (!st) return undefined;
    try {
      const raw = st.getItem(prefix + key);
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as PersistedSwrEnvelope<T>;
      const savedAt = Number(parsed?.savedAt || 0);
      if (
        !parsed ||
        parsed.v !== 1 ||
        parsed.buildId !== CURRENT_BUILD_ID ||
        Date.now() - savedAt > ttlMs ||
        parsed.data === undefined
      ) {
        st.removeItem(prefix + key);
        return undefined;
      }
      mem.set(key, parsed.data);
      memSavedAt.set(key, savedAt);
      return parsed.data;
    } catch {
      try {
        st.removeItem(prefix + key);
      } catch {}
      return undefined;
    }
  };

  return {
    has(key: string): boolean {
      if (!key) return false;
      if (mem.has(key)) return true;
      return readFromStorage(key) !== undefined;
    },
    get(key: string): T | undefined {
      if (!key) return undefined;
      if (mem.has(key)) return mem.get(key);
      return readFromStorage(key);
    },
    getSavedAt(key: string): number | undefined {
      if (!key) return undefined;
      if (!mem.has(key)) {
        readFromStorage(key);
      }
      return memSavedAt.get(key);
    },
    set(key: string, value: T): void {
      if (!key) return;
      if (mem.size >= maxEntries && !mem.has(key)) {
        const oldestKey = mem.keys().next().value;
        if (oldestKey !== undefined) {
          mem.delete(oldestKey);
          memSavedAt.delete(oldestKey);
          try {
            safeSessionStorage()?.removeItem(prefix + oldestKey);
          } catch {}
        }
      }
      const now = Date.now();
      mem.set(key, value);
      memSavedAt.set(key, now);
      const st = safeSessionStorage();
      if (!st) return;
      try {
        const envelope: PersistedSwrEnvelope<T> = {
          v: 1,
          buildId: CURRENT_BUILD_ID,
          savedAt: now,
          data: value,
        };
        const raw = JSON.stringify(envelope);
        if (raw.length > maxChars) return;
        st.setItem(prefix + key, raw);
      } catch {
        // Quota exceeded o sessionStorage bloqueado; mantener caché en memoria
      }
    },
    delete(key: string): void {
      if (!key) return;
      mem.delete(key);
      try {
        safeSessionStorage()?.removeItem(prefix + key);
      } catch {}
    },
    clear(): void {
      mem.clear();
      const st = safeSessionStorage();
      if (!st) return;
      try {
        const keysToDelete: string[] = [];
        for (let i = 0; i < st.length; i++) {
          const k = st.key(i);
          if (k && k.startsWith(prefix)) keysToDelete.push(k);
        }
        keysToDelete.forEach((k) => st.removeItem(k));
      } catch {}
    },
  };
}

export function hasPersistedSwrEntry(namespace: string, key: string): boolean {
  const st = safeSessionStorage();
  if (!st || !key) return false;
  const cleanNamespace = namespace.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'default';
  try {
    const raw = st.getItem(`${SWR_STORAGE_PREFIX}${cleanNamespace}:${key}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<PersistedSwrEnvelope<unknown>>;
    return Boolean(
      parsed &&
        parsed.v === 1 &&
        parsed.buildId === CURRENT_BUILD_ID &&
        Date.now() - Number(parsed.savedAt || 0) < DEFAULT_TTL_MS &&
        parsed.data !== undefined
    );
  } catch {
    return false;
  }
}

export function clearAllSessionSwrStores(): void {
  for (const mem of memoryStores) {
    mem.clear();
  }
  const st = safeSessionStorage();
  if (!st) return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (k && (k.startsWith(SWR_STORAGE_PREFIX) || k.startsWith(CHATBOT_INBOX_PREFIX))) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => st.removeItem(k));
  } catch {}
}
