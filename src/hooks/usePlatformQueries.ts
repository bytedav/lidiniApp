import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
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
    invalidateSaasConfig: () => qc.invalidateQueries({ queryKey: platformQueryKeys.saasConfig }),
    invalidatePublicPlans: () => qc.invalidateQueries({ queryKey: platformQueryKeys.publicPlans }),
  };
}
