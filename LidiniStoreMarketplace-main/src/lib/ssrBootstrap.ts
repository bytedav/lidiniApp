import type { Store } from '../types/store';

interface SsrStoreBootstrapPayload {
  slug: string;
  host?: string;
  store: Store;
  generatedAt?: number;
}

let cachedBootstrap: SsrStoreBootstrapPayload | null | undefined;

export function readSsrInitialStore(
  expectedSlug?: string,
  expectedHost?: string
): {
  store: Store;
  generatedAt: number;
} | undefined {
  if (typeof document === 'undefined' || (!expectedSlug && !expectedHost)) return undefined;

  if (cachedBootstrap === undefined) {
    try {
      const el = document.getElementById('__LIDINI_INITIAL__');
      cachedBootstrap = el?.textContent
        ? (JSON.parse(el.textContent) as SsrStoreBootstrapPayload)
        : null;
    } catch {
      cachedBootstrap = null;
    }
  }

  if (!cachedBootstrap || !cachedBootstrap.store) return undefined;

  const cleanSlug = (expectedSlug || '').trim().toLowerCase();
  const cleanHost = (expectedHost || '').trim().toLowerCase();
  const matchesSlug = Boolean(cleanSlug && cachedBootstrap.slug?.toLowerCase() === cleanSlug);
  const matchesHost = Boolean(cleanHost && cachedBootstrap.host?.toLowerCase() === cleanHost);

  if (!matchesSlug && !matchesHost) {
    return undefined;
  }

  return {
    store: cachedBootstrap.store,
    generatedAt:
      typeof cachedBootstrap.generatedAt === 'number'
        ? cachedBootstrap.generatedAt
        : Date.now(),
  };
}
