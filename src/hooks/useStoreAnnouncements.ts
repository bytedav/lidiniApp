import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchNewsFromSupabase, markStoreNewsSeenInBackend } from '../services/storeService';
import { useLiveSync } from './useLiveSync';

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
  const [announcements, setAnnouncements] = useState<StoreAnnouncementItem[]>([]);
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
        setAnnouncements((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch (err: any) {
        if (err?.name === 'AbortError' || seq !== reqSeqRef.current) return;
        if (!silent) setAnnouncements([]);
      } finally {
        if (seq === reqSeqRef.current) {
          setIsLoadingAnnouncements(false);
          setIsRefreshingAnnouncements(false);
        }
      }
    },
    [enabled, storeId, storeSlug]
  );

  useEffect(() => {
    if (!enabled || (!storeId && !storeSlug)) {
      setAnnouncements([]);
      return;
    }
    void loadAnnouncements(false, false);
  }, [enabled, storeId, storeSlug, loadAnnouncements]);

  useEffect(() => {
    return () => {
      reqSeqRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  useLiveSync({
    enabled: enabled && Boolean(storeId || storeSlug),
    channelName: `news-live-${storeId || storeSlug || 'none'}`,
    tables: [{ table: 'news' }],
    onSync: () => {
      void loadAnnouncements(true, true);
    },
    pollMs: 12000,
    safetyPollMs: 30000,
  });

  useEffect(() => {
    if (!enabled || !isOpen) return;
    void loadAnnouncements(announcements.length > 0, true);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAnnouncements(true, true);
      }
    }, 4000);
    return () => window.clearInterval(interval);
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
