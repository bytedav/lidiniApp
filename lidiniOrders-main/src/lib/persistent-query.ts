import { useCallback, useEffect, useRef, useState } from 'react';

interface CacheEnvelope<T> {
  v: number;
  updatedAt: number;
  signature: string;
  data: T;
}

const CACHE_VERSION = 1;
const STORAGE_PREFIX = 'lidini:cache:';

// Caché L1 en memoria (instantánea entre cambios de ruta SPA)
const memoryCache = new Map<string, CacheEnvelope<unknown>>();
// Deduplicación de requests concurrentes para la misma clave
const inflightRequests = new Map<string, Promise<unknown>>();

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}v${CACHE_VERSION}:${key}`;
}

export function readCachedData<T>(key: string, maxAgeMs?: number): T | null {
  if (!key) return null;

  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem) {
    if (maxAgeMs && Date.now() - mem.updatedAt > maxAgeMs) return null;
    return mem.data;
  }

  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (parsed?.v !== CACHE_VERSION || parsed.data === undefined) return null;
    if (maxAgeMs && Date.now() - parsed.updatedAt > maxAgeMs) return null;
    memoryCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeCachedData<T>(key: string, data: T): boolean {
  if (!key) return false;
  const signature = JSON.stringify(data);
  const prev = memoryCache.get(key);
  const changed = !prev || prev.signature !== signature;

  const envelope: CacheEnvelope<T> = {
    v: CACHE_VERSION,
    updatedAt: Date.now(),
    signature,
    data,
  };

  memoryCache.set(key, envelope);

  if (changed && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(key), JSON.stringify(envelope));
    } catch {
      // Si localStorage está lleno o bloqueado, conservamos la caché en memoria
    }
  }
  return changed;
}

export function seedCachedData<T>(key: string, data: T): void {
  writeCachedData(key, data);
}

export function removeCachedData(key: string): void {
  if (!key) return;
  memoryCache.delete(key);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey(key));
  } catch {
    // ignore
  }
}

interface UsePersistentQueryOptions<T> {
  key: string | null;
  fetcher: (signal: AbortSignal) => Promise<T | null>;
  maxAgeMs?: number;
  pollMs?: number | null;
  enabled?: boolean;
}

export interface PersistentQueryState<T> {
  data: T | null;
  /** True solo cuando NO hay datos previos que mostrar (primera visita sin caché) */
  isInitialLoading: boolean;
  /** True mientras actualiza en segundo plano teniendo datos visibles */
  isRevalidating: boolean;
  error: unknown;
  refresh: () => Promise<void>;
}

interface InternalState<T> {
  key: string | null;
  data: T | null;
  error: unknown;
  isInitialLoading: boolean;
}

export function usePersistentQuery<T>({
  key,
  fetcher,
  maxAgeMs,
  pollMs = null,
  enabled = true,
}: UsePersistentQueryOptions<T>): PersistentQueryState<T> {
  const effectiveKey = enabled ? key : null;

  const [state, setState] = useState<InternalState<T>>(() => {
    const initial = effectiveKey ? readCachedData<T>(effectiveKey, maxAgeMs) : null;
    return {
      key: effectiveKey,
      data: initial,
      error: null,
      isInitialLoading: Boolean(effectiveKey && initial === null),
    };
  });
  const [isRevalidating, setIsRevalidating] = useState(false);

  // Hidratación síncrona inmediata cuando cambia la clave (evita parpadeos entre rutas/IDs)
  const isStaleKey = state.key !== effectiveKey;
  const resolvedData = isStaleKey
    ? effectiveKey
      ? readCachedData<T>(effectiveKey, maxAgeMs)
      : null
    : state.data;
  const resolvedInitialLoading = isStaleKey
    ? Boolean(effectiveKey && resolvedData === null)
    : state.isInitialLoading;
  const resolvedError = isStaleKey ? null : state.error;

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const dataRef = useRef(resolvedData);
  dataRef.current = resolvedData;

  const activeKeyRef = useRef(effectiveKey);
  activeKeyRef.current = effectiveKey;

  useEffect(() => {
    if (!effectiveKey) {
      setState({ key: null, data: null, error: null, isInitialLoading: false });
      setIsRevalidating(false);
      return;
    }
    const cached = readCachedData<T>(effectiveKey, maxAgeMs);
    setState({
      key: effectiveKey,
      data: cached,
      error: null,
      isInitialLoading: cached === null,
    });
  }, [effectiveKey, maxAgeMs]);

  const revalidate = useCallback(
    async (signal?: AbortSignal) => {
      if (!effectiveKey) return;

      const hasVisibleData = dataRef.current !== null;
      if (hasVisibleData) {
        setIsRevalidating(true);
      } else {
        setState((prev) =>
          prev.key === effectiveKey
            ? { ...prev, isInitialLoading: true }
            : { key: effectiveKey, data: null, error: null, isInitialLoading: true },
        );
      }

      try {
        let pending = inflightRequests.get(effectiveKey) as Promise<T | null> | undefined;
        if (!pending) {
          const controller = new AbortController();
          if (signal) {
            signal.addEventListener('abort', () => controller.abort(), { once: true });
          }
          pending = fetcherRef.current(controller.signal).finally(() => {
            inflightRequests.delete(effectiveKey);
          });
          inflightRequests.set(effectiveKey, pending);
        }

        const fresh = await pending;
        if (signal?.aborted || activeKeyRef.current !== effectiveKey) return;

        if (fresh === null) {
          removeCachedData(effectiveKey);
          setState({
            key: effectiveKey,
            data: null,
            error: new Error('NOT_FOUND'),
            isInitialLoading: false,
          });
        } else {
          const changed = writeCachedData(effectiveKey, fresh);
          setState((prev) => {
            if (!changed && prev.key === effectiveKey && prev.data !== null && !prev.isInitialLoading) {
              return prev;
            }
            return {
              key: effectiveKey,
              data: fresh,
              error: null,
              isInitialLoading: false,
            };
          });
        }
      } catch (err) {
        if (signal?.aborted || activeKeyRef.current !== effectiveKey) return;
        // Si ya tenemos datos visibles, conservamos la interfaz ante fallos transitorios
        if (dataRef.current === null) {
          setState({
            key: effectiveKey,
            data: null,
            error: err,
            isInitialLoading: false,
          });
        }
      } finally {
        if (!signal?.aborted && activeKeyRef.current === effectiveKey) {
          setIsRevalidating(false);
        }
      }
    },
    [effectiveKey],
  );

  // Revalidación inicial silenciosa
  useEffect(() => {
    if (!effectiveKey) return;
    const controller = new AbortController();
    void revalidate(controller.signal);
    return () => controller.abort();
  }, [effectiveKey, revalidate]);

  // Polling estable + sincronización entre pestañas + revalidación al volver al foco
  useEffect(() => {
    if (!effectiveKey) return;

    const timer =
      pollMs && pollMs > 0
        ? window.setInterval(() => {
            if (!document.hidden) void revalidate();
          }, pollMs)
        : null;

    const onVisible = () => {
      if (!document.hidden) void revalidate();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey(effectiveKey)) {
        const synced = readCachedData<T>(effectiveKey, maxAgeMs);
        if (synced !== null) {
          setState({
            key: effectiveKey,
            data: synced,
            error: null,
            isInitialLoading: false,
          });
        }
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, [effectiveKey, pollMs, maxAgeMs, revalidate]);

  return {
    data: resolvedData,
    isInitialLoading: resolvedInitialLoading,
    isRevalidating,
    error: resolvedError,
    refresh: () => revalidate(),
  };
}
