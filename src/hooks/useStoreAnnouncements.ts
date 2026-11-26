import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSessionSwrStore } from '../lib/swrStorage';
import { fetchNewsFromSupabase, markStoreNewsSeenInBackend } from '../services/storeService';
import { useLiveSync } from './useLiveSync';

const announcementsSwrCache = createSessionSwrStore<StoreAnnouncementItem[]>('announcements', {
  ttlMs: 6 * 60 * 60 * 1000,
  maxEntries: 6,
});

export interface StoreAnnouncementItem {
  id?: string;
  badge?: string;
  title?: string;
  description?: string;
  desc?: string;
  dateStr?: string;
  createdAt?: string;
  storeId?: string | null;
}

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

export function useStoreAnnouncements({
  storeId,
  storeSlug,
  lastSeenNewsAt,
  enabled = true,
  isOpen = false,
  onNewsSeen,
}: UseStoreAnnouncementsOptions) {
  const cacheKey = enabled ? storeId || storeSlug || '' : '';
  const [announcements, setAnnouncements] = useState<StoreAnnouncementItem[]>(() =>
    cacheKey ? announcementsSwrCache.get(cacheKey) ?? [] : []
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
        const data = await fetchNewsFromSupabase(storeId, storeSlug, forceFresh, controller.signal);
        if (seq !== reqSeqRef.current) return;
        const next = Array.isArray(data) ? data : [];
        if (cacheKey) announcementsSwrCache.set(cacheKey, next);
        setAnnouncements((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch (err: any) {
        if (err?.name === 'AbortError' || seq !== reqSeqRef.current) return;
        if (!silent && !(cacheKey && announcementsSwrCache.has(cacheKey))) {
          setAnnouncements([]);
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
      setAnnouncements([]);
      return;
    }
    const cached = cacheKey ? announcementsSwrCache.get(cacheKey) : undefined;
    if (cached) {
      setAnnouncements((prev) => (JSON.stringify(prev) === JSON.stringify(cached) ? prev : cached));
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
      if (detail?.scope === 'news') {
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
    void loadAnnouncements(announcements.length > 0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isOpen, storeId, storeSlug]);

  const unreadAnnouncements = useMemo(() => {
    if (!enabled) return [];
    return announcements.filter((item) => {
      if (!lastSeenTime) return true;
      const itemDate = new Date(item.createdAt || item.dateStr || '').getTime();
      const seenDate = new Date(lastSeenTime).getTime();
      if (Number.isNaN(itemDate)) return false;
      if (Number.isNaN(seenDate)) return true;
      return itemDate > seenDate;
    });
  }, [enabled, announcements, lastSeenTime]);

  const hasStoreSpecificUnread = useMemo(
    () => unreadAnnouncements.some((item) => Boolean(item.storeId)),
    [unreadAnnouncements]
  );

  const markAnnouncementsSeen = useCallback(() => {
    if (!enabled || announcements.length === 0) return;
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
  }, [enabled, announcements.length, storeSlug]);

  useEffect(() => {
    if (!enabled || !isOpen || unreadAnnouncements.length === 0) return;
    markAnnouncementsSeen();
  }, [enabled, isOpen, unreadAnnouncements.length, markAnnouncementsSeen]);

  return {
    announcements,
    isLoadingAnnouncements,
    isRefreshingAnnouncements,
    unreadAnnouncements,
    unreadAnnouncementsCount: unreadAnnouncements.length,
    hasStoreSpecificUnread,
    loadAnnouncements,
    markAnnouncementsSeen,
  };
}
