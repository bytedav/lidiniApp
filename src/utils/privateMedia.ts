import { useEffect, useState } from 'react';
import { getClientAuthHeader, refreshClientSessionToken } from '../services/storeService';

const MAX_PRIVATE_BLOB_CACHE = 120;
const privateBlobUrlCache = new Map<string, string>();
const expiredPrivateUrls = new Set<string>();

export type PrivateMediaStatus = 'idle' | 'loading' | 'ready' | 'expired' | 'error';

export interface PrivateMediaResolution {
  url: string | null;
  status: 'ready' | 'expired' | 'error';
}

const inFlightPrivateFetches = new Map<string, Promise<PrivateMediaResolution>>();

export function isPrivateMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim();
  return clean.startsWith('/api/media/private') || clean.includes('/api/media/private?');
}

function setCachedBlobUrl(rawUrl: string, blobUrl: string): void {
  if (privateBlobUrlCache.size >= MAX_PRIVATE_BLOB_CACHE) {
    const oldestKey = privateBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldBlob = privateBlobUrlCache.get(oldestKey);
      privateBlobUrlCache.delete(oldestKey);
      if (oldBlob) {
        try {
          URL.revokeObjectURL(oldBlob);
        } catch {
          // ignore
        }
      }
    }
  }
  privateBlobUrlCache.set(rawUrl, blobUrl);
}

export async function resolvePrivateMedia(rawUrl: string): Promise<PrivateMediaResolution> {
  if (!rawUrl) return { url: null, status: 'error' };
  if (!isPrivateMediaUrl(rawUrl)) return { url: rawUrl, status: 'ready' };

  const cached = privateBlobUrlCache.get(rawUrl);
  if (cached) return { url: cached, status: 'ready' };

  if (expiredPrivateUrls.has(rawUrl)) {
    return { url: null, status: 'expired' };
  }

  const existingInFlight = inFlightPrivateFetches.get(rawUrl);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<PrivateMediaResolution> => {
    try {
      let authHeader = await getClientAuthHeader();
      let res = await fetch(rawUrl, {
        credentials: 'include',
        headers: authHeader ? { Authorization: authHeader } : undefined,
      });

      if (res.status === 401) {
        const refreshed = await refreshClientSessionToken();
        if (refreshed && refreshed !== authHeader) {
          authHeader = refreshed;
          res = await fetch(rawUrl, {
            credentials: 'include',
            headers: { Authorization: refreshed },
          });
        }
      }

      if (res.status === 404) {
        expiredPrivateUrls.add(rawUrl);
        return { url: null, status: 'expired' };
      }

      if (!res.ok) return { url: null, status: 'error' };
      const blob = await res.blob();
      if (!blob || blob.size === 0) return { url: null, status: 'error' };

      const blobUrl = URL.createObjectURL(blob);
      setCachedBlobUrl(rawUrl, blobUrl);
      return { url: blobUrl, status: 'ready' };
    } catch {
      return { url: null, status: 'error' };
    } finally {
      inFlightPrivateFetches.delete(rawUrl);
    }
  })();

  inFlightPrivateFetches.set(rawUrl, task);
  return task;
}

export async function resolvePrivateMediaBlobUrl(rawUrl: string): Promise<string | null> {
  const res = await resolvePrivateMedia(rawUrl);
  return res.url;
}

export function usePrivateMediaStatus(rawUrl?: string | null): {
  url: string | null;
  status: PrivateMediaStatus;
} {
  const [state, setState] = useState<{ url: string | null; status: PrivateMediaStatus }>(() => {
    if (!rawUrl) return { url: null, status: 'idle' };
    if (!isPrivateMediaUrl(rawUrl)) return { url: rawUrl, status: 'ready' };
    const cached = privateBlobUrlCache.get(rawUrl);
    if (cached) return { url: cached, status: 'ready' };
    if (expiredPrivateUrls.has(rawUrl)) return { url: null, status: 'expired' };
    return { url: null, status: 'loading' };
  });

  useEffect(() => {
    if (!rawUrl) {
      setState({ url: null, status: 'idle' });
      return;
    }
    if (!isPrivateMediaUrl(rawUrl)) {
      setState({ url: rawUrl, status: 'ready' });
      return;
    }
    const cached = privateBlobUrlCache.get(rawUrl);
    if (cached) {
      setState({ url: cached, status: 'ready' });
      return;
    }
    if (expiredPrivateUrls.has(rawUrl)) {
      setState({ url: null, status: 'expired' });
      return;
    }

    let cancelled = false;
    setState({ url: null, status: 'loading' });
    void resolvePrivateMedia(rawUrl).then((res) => {
      if (!cancelled) {
        setState({ url: res.url, status: res.status });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawUrl]);

  return state;
}

export function usePrivateMediaUrl(rawUrl?: string | null): string | null {
  return usePrivateMediaStatus(rawUrl).url;
}

export async function triggerPrivateMediaAction(
  rawUrl: string,
  options?: { downloadFileName?: string }
): Promise<void> {
  if (!rawUrl || typeof document === 'undefined') return;
  const targetUrl = isPrivateMediaUrl(rawUrl)
    ? await resolvePrivateMediaBlobUrl(rawUrl)
    : rawUrl;
  if (!targetUrl) return;

  const anchor = document.createElement('a');
  anchor.href = targetUrl;
  if (options?.downloadFileName) {
    anchor.download = options.downloadFileName;
  } else {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
