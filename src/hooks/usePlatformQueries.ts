import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  clearPublicPlansCache,
  clearSaasConfigCache,
  fetchPublicPlans,
  fetchSaasConfig,
  type SaasConfig,
} from '@/src/services/saasPublicService';

export const platformQueryKeys = {
  saasConfig: ['saas-config'] as const,
  publicPlans: ['public-plans'] as const,
  publicRubros: ['public-rubros'] as const,
  publicNews: ['public-news'] as const,
};

export function useSaasConfigQuery(enabled = true) {
  return useQuery<SaasConfig | null>({
    queryKey: platformQueryKeys.saasConfig,
    queryFn: () => fetchSaasConfig(false),
    enabled,
    staleTime: 20_000,
  });
}

export function usePublicPlansQuery(enabled = true) {
  return useQuery<any[]>({
    queryKey: platformQueryKeys.publicPlans,
    queryFn: () => fetchPublicPlans(false),
    enabled,
    staleTime: 20_000,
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
      }
    };
    window.addEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onPlatformInvalidate);
  }, [enabled, qc]);
}
