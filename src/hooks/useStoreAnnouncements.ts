import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSessionSwrStore } from '../lib/swrStorage';
import {
  fetchAnnouncementsFromSupabase,
  fetchNewsFromSupabase,
  markStoreNewsSeenInBackend,
} from '../services/storeService';
import { useLiveSync } from './useLiveSync';

export interface StoreAnnouncementItem {
  id?: string;
  badge?: string;
  version?: string | null;
  category?: string | null;
  title?: string;
  description?: string;
  desc?: string;
  dateStr?: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  expiresAt?: string | null;
  createdAt?: string;
  storeId?: string | null;
  kind?: 'announcement' | 'software';
}

interface AnnouncementsDualSnapshot {
  storeAnnouncements: StoreAnnouncementItem[];
  softwareUpdates: StoreAnnouncementItem[];
}

const dualSwrCache = createSessionSwrStore<AnnouncementsDualSnapshot>('announcements-dual', {
  ttlMs: 6 * 60 * 60 * 1000,
  maxEntries: 6,
});

interface UseStoreAnnouncementsOptions {
  storeId?: string;
  storeSlug?: string;
  lastSeenNewsAt?: string | null;
  enabled?: boolean;
  isOpen?: boolean;
  onNewsSeen?: (seenAt: string) => void;
}

function readStoredSeenTime(storeSlug?: string, dbSeenAt?: string | null): string {
  if (dbSeenAt) return String(dbSeenAt);
  if (typeof window !== 'undefined' && storeSlug) {
    try {
      return localStorage.getItem(`lidini_news_seen_${storeSlug}`) || '';
    } catch {
      return '';
    }
  }
  return '';
}

function isItemUnread(item: StoreAnnouncementItem, lastSeenTime: string): boolean {
  if (!lastSeenTime) return true;
  const itemDate = new Date(item.createdAt || item.dateStr || '').getTime();
  const seenDate = new Date(lastSeenTime).getTime();
  if (Number.isNaN(itemDate)) return false;
  if (Number.isNaN(seenDate)) return true;
  return itemDate > seenDate;
}

export function useStoreAnnouncements({
  storeId,
  storeSlug,
  lastSeenNewsAt,
  enabled = true,
  isOpen = false,
  onNewsSeen,
}: UseStoreAnnouncementsOptions) {
  const cacheKey = enabled ? storeId || storeSlug || '' : '';
  const initialSnapshot = cacheKey ? dualSwrCache.get(cacheKey) : undefined;

  const [storeAnnouncements, setStoreAnnouncements] = useState<StoreAnnouncementItem[]>(
    () => initialSnapshot?.storeAnnouncements ?? []
  );
  const [softwareUpdates, setSoftwareUpdates] = useState<StoreAnnouncementItem[]>(
    () => initialSnapshot?.softwareUpdates ?? []
  );
  const [isLoadingAnnouncements, setIsLoadingAnnouncements] = useState<boolean>(false);
  const [isRefreshingAnnouncements, setIsRefreshingAnnouncements] = useState<boolean>(false);
  const [lastSeenTime, setLastSeenTime] = useState<string>(() =>
    readStoredSeenTime(storeSlug, lastSeenNewsAt)
  );

  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const onNewsSeenRef = useRef(onNewsSeen);
  onNewsSeenRef.current = onNewsSeen;

  useEffect(() => {
    setLastSeenTime(readStoredSeenTime(storeSlug, lastSeenNewsAt));
  }, [storeSlug]);

  useEffect(() => {
    if (!lastSeenNewsAt) return;
    const dbIso = String(lastSeenNewsAt);
    setLastSeenTime((prev) => {
      const prevTs = prev ? new Date(prev).getTime() : 0;
      const dbTs = new Date(dbIso).getTime();
      return !Number.isNaN(dbTs) && dbTs > prevTs ? dbIso : prev;
    });
  }, [lastSeenNewsAt]);

  const loadAnnouncements = useCallback(
    async (silent = false, forceFresh = false) => {
      if (!enabled || (!storeId && !storeSlug)) return;
      const seq = ++reqSeqRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!silent) {
        setIsLoadingAnnouncements(true);
      } else {
        setIsRefreshingAnnouncements(true);
      }

      try {
        const [rawAnnouncements, rawSoftwareNews] = await Promise.all([
          fetchAnnouncementsFromSupabase(storeId, storeSlug, forceFresh, controller.signal),
          fetchNewsFromSupabase(storeId, storeSlug, forceFresh, controller.signal),
        ]);
        if (seq !== reqSeqRef.current) return;

        const nextAnnouncements: StoreAnnouncementItem[] = (
          Array.isArray(rawAnnouncements) ? rawAnnouncements : []
        ).map((item: any) => ({ ...item, kind: 'announcement' as const }));

        const nextSoftware: StoreAnnouncementItem[] = (
          Array.isArray(rawSoftwareNews) ? rawSoftwareNews : []
        ).map((item: any) => ({ ...item, kind: 'software' as const }));

        if (cacheKey) {
          dualSwrCache.set(cacheKey, {
            storeAnnouncements: nextAnnouncements,
            softwareUpdates: nextSoftware,
          });
        }
        setStoreAnnouncements((prev) =>
          JSON.stringify(prev) === JSON.stringify(nextAnnouncements) ? prev : nextAnnouncements
        );
        setSoftwareUpdates((prev) =>
          JSON.stringify(prev) === JSON.stringify(nextSoftware) ? prev : nextSoftware
        );
      } catch (err: any) {
        if (err?.name === 'AbortError' || seq !== reqSeqRef.current) return;
        if (!silent && !(cacheKey && dualSwrCache.has(cacheKey))) {
          setStoreAnnouncements([]);
          setSoftwareUpdates([]);
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setIsLoadingAnnouncements(false);
          setIsRefreshingAnnouncements(false);
        }
      }
    },
    [enabled, storeId, storeSlug, cacheKey]
  );

  useEffect(() => {
    if (!enabled || (!storeId && !storeSlug)) {
      setStoreAnnouncements([]);
      setSoftwareUpdates([]);
      return;
    }
    const cached = cacheKey ? dualSwrCache.get(cacheKey) : undefined;
    if (cached) {
      setStoreAnnouncements((prev) =>
        JSON.stringify(prev) === JSON.stringify(cached.storeAnnouncements)
          ? prev
          : cached.storeAnnouncements
      );
      setSoftwareUpdates((prev) =>
        JSON.stringify(prev) === JSON.stringify(cached.softwareUpdates)
          ? prev
          : cached.softwareUpdates
      );
      void loadAnnouncements(true, false);
    } else {
      void loadAnnouncements(false, false);
    }
  }, [enabled, storeId, storeSlug, cacheKey, loadAnnouncements]);

  useEffect(() => {
    return () => {
      reqSeqRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onSseStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{ connected?: boolean }>)?.detail;
      if (typeof detail?.connected === 'boolean') {
        setSseConnected(detail.connected);
      }
    };
    const onPlatformInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      if (detail?.scope === 'news' || detail?.scope === 'announcements') {
        void loadAnnouncements(true, true);
      }
    };
    window.addEventListener('lidini:sse-status', onSseStatus);
    window.addEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    return () => {
      window.removeEventListener('lidini:sse-status', onSseStatus);
      window.removeEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    };
  }, [enabled, loadAnnouncements]);

  useLiveSync({
    enabled: enabled && Boolean(storeId || storeSlug),
    channelName: `news-live-${storeId || storeSlug || 'none'}`,
    tables: [],
    onSync: () => {
      void loadAnnouncements(true, true);
    },
    syncOnMount: false,
    paused: sseConnected,
    pollMs: 45000,
    safetyPollMs: 120000,
  });

  useEffect(() => {
    if (!enabled || !isOpen) return;
    void loadAnnouncements(storeAnnouncements.length + softwareUpdates.length > 0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isOpen, storeId, storeSlug]);

  const announcements = useMemo(() => {
    return [...storeAnnouncements, ...softwareUpdates].sort(
      (a, b) =>
        new Date(b.createdAt || b.dateStr || 0).getTime() -
        new Date(a.createdAt || a.dateStr || 0).getTime()
    );
  }, [storeAnnouncements, softwareUpdates]);

  const unreadStoreAnnouncements = useMemo(() => {
    if (!enabled) return [];
    return storeAnnouncements.filter((item) => isItemUnread(item, lastSeenTime));
  }, [enabled, storeAnnouncements, lastSeenTime]);

  const unreadSoftwareUpdates = useMemo(() => {
    if (!enabled) return [];
    return softwareUpdates.filter((item) => isItemUnread(item, lastSeenTime));
  }, [enabled, softwareUpdates, lastSeenTime]);

  const unreadAnnouncements = useMemo(
    () => [...unreadStoreAnnouncements, ...unreadSoftwareUpdates],
    [unreadStoreAnnouncements, unreadSoftwareUpdates]
  );

  const hasStoreSpecificUnread = useMemo(
    () => unreadStoreAnnouncements.some((item) => Boolean(item.storeId)),
    [unreadStoreAnnouncements]
  );

  const markAnnouncementsSeen = useCallback(() => {
    if (!enabled || (storeAnnouncements.length === 0 && softwareUpdates.length === 0)) return;
    const now = new Date().toISOString();
    setLastSeenTime(now);
    if (storeSlug) {
      try {
        localStorage.setItem(`lidini_news_seen_${storeSlug}`, now);
      } catch {
        // ignore storage errors
      }
      void markStoreNewsSeenInBackend(storeSlug, now);
    }
    onNewsSeenRef.current?.(now);
  }, [enabled, storeAnnouncements.length, softwareUpdates.length, storeSlug]);

  useEffect(() => {
    if (!enabled || !isOpen || unreadAnnouncements.length === 0) return;
    markAnnouncementsSeen();
  }, [enabled, isOpen, unreadAnnouncements.length, markAnnouncementsSeen]);

  return {
    announcements,
    storeAnnouncements,
    softwareUpdates,
    isLoadingAnnouncements,
    isRefreshingAnnouncements,
    unreadAnnouncements,
    unreadAnnouncementsCount: unreadAnnouncements.length,
    unreadStoreAnnouncementsCount: unreadStoreAnnouncements.length,
    unreadSoftwareUpdatesCount: unreadSoftwareUpdates.length,
    hasStoreSpecificUnread,
    loadAnnouncements,
    markAnnouncementsSeen,
  };
}
