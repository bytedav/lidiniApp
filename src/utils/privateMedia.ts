import { useEffect, useState } from 'react';
import { getClientAuthHeader, refreshClientSessionToken } from '../services/storeService';

const MAX_PRIVATE_BLOB_CACHE = 120;
const privateBlobUrlCache = new Map<string, string>();
const inFlightPrivateFetches = new Map<string, Promise<string | null>>();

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

export async function resolvePrivateMediaBlobUrl(rawUrl: string): Promise<string | null> {
  if (!rawUrl) return null;
  if (!isPrivateMediaUrl(rawUrl)) return rawUrl;

  const cached = privateBlobUrlCache.get(rawUrl);
  if (cached) return cached;

  const existingInFlight = inFlightPrivateFetches.get(rawUrl);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<string | null> => {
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

      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;

      const blobUrl = URL.createObjectURL(blob);
      setCachedBlobUrl(rawUrl, blobUrl);
      return blobUrl;
    } catch {
      return null;
    } finally {
      inFlightPrivateFetches.delete(rawUrl);
    }
  })();

  inFlightPrivateFetches.set(rawUrl, task);
  return task;
}

export function usePrivateMediaUrl(rawUrl?: string | null): string | null {
  const [resolved, setResolved] = useState<string | null>(() => {
    if (!rawUrl) return null;
    if (!isPrivateMediaUrl(rawUrl)) return rawUrl;
    return privateBlobUrlCache.get(rawUrl) || null;
  });

  useEffect(() => {
    if (!rawUrl) {
      setResolved(null);
      return;
    }
    if (!isPrivateMediaUrl(rawUrl)) {
      setResolved(rawUrl);
      return;
    }
    const cached = privateBlobUrlCache.get(rawUrl);
    if (cached) {
      setResolved(cached);
      return;
    }

    let cancelled = false;
    setResolved(null);
    void resolvePrivateMediaBlobUrl(rawUrl).then((blobUrl) => {
      if (!cancelled) {
        setResolved(blobUrl);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawUrl]);

  return resolved;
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
