import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createSessionSwrStore } from '@/src/lib/swrStorage';
import {
  clearPublicPlansCache,
  clearSaasConfigCache,
  fetchPublicPlans,
  fetchSaasConfig,
  type SaasConfig,
} from '@/src/services/saasPublicService';

const platformPublicSwr = createSessionSwrStore<unknown>('platform-public', {
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

export const platformQueryKeys = {
  saasConfig: ['saas-config'] as const,
  publicPlans: ['public-plans'] as const,
  publicRubros: ['public-rubros'] as const,
  publicNews: ['public-news'] as const,
  publicAnnouncements: ['public-announcements'] as const,
  publicBlog: ['public-blog'] as const,
  publicTutorials: ['public-tutorials'] as const,
};

export function useSaasConfigQuery(enabled = true) {
  return useQuery<SaasConfig | null>({
    queryKey: platformQueryKeys.saasConfig,
    queryFn: async () => {
      const data = await fetchSaasConfig(false);
      if (data) platformPublicSwr.set('saas-config', data);
      return data;
    },
    initialData: () => platformPublicSwr.get('saas-config') as SaasConfig | undefined,
    initialDataUpdatedAt: () => platformPublicSwr.getSavedAt('saas-config'),
    enabled,
    staleTime: 30_000,
  });
}

export function usePublicPlansQuery(enabled = true) {
  return useQuery<any[]>({
    queryKey: platformQueryKeys.publicPlans,
    queryFn: async () => {
      const data = await fetchPublicPlans(false);
      if (Array.isArray(data) && data.length > 0) {
        platformPublicSwr.set('public-plans', data);
      }
      return data;
    },
    initialData: () => platformPublicSwr.get('public-plans') as any[] | undefined,
    initialDataUpdatedAt: () => platformPublicSwr.getSavedAt('public-plans'),
    enabled,
    staleTime: 30_000,
  });
}

export function useInvalidatePlatformQueries() {
  const qc = useQueryClient();
  return {
    invalidateSaasConfig: () => {
      clearSaasConfigCache();
      return qc.invalidateQueries({ queryKey: platformQueryKeys.saasConfig });
    },
    invalidatePublicPlans: () => {
      clearPublicPlansCache();
      return qc.invalidateQueries({ queryKey: platformQueryKeys.publicPlans });
    },
    invalidatePublicRubros: () => qc.invalidateQueries({ queryKey: platformQueryKeys.publicRubros }),
    invalidatePublicNews: () => qc.invalidateQueries({ queryKey: platformQueryKeys.publicNews }),
    invalidatePublicAnnouncements: () =>
      qc.invalidateQueries({ queryKey: platformQueryKeys.publicAnnouncements }),
    invalidatePublicBlog: () => qc.invalidateQueries({ queryKey: platformQueryKeys.publicBlog }),
    invalidatePublicTutorials: () =>
      qc.invalidateQueries({ queryKey: platformQueryKeys.publicTutorials }),
  };
}

export function usePlatformRealtimeInvalidator(enabled = true): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onPlatformInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      const scope = detail?.scope;
      if (!scope) return;
      if (scope === 'plans') {
        clearPublicPlansCache();
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicPlans });
      } else if (scope === 'saas_config') {
        clearSaasConfigCache();
        void qc.invalidateQueries({ queryKey: platformQueryKeys.saasConfig });
      } else if (scope === 'rubros') {
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicRubros });
      } else if (scope === 'news') {
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicNews });
      } else if (scope === 'announcements') {
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicAnnouncements });
      } else if (scope === 'blog') {
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicBlog });
      } else if (scope === 'tutorials') {
        void qc.invalidateQueries({ queryKey: platformQueryKeys.publicTutorials });
      }
    };
    window.addEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onPlatformInvalidate);
  }, [enabled, qc]);
}
