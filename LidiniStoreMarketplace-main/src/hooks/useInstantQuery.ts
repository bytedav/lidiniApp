import { useEffect, useMemo } from 'react';
import {
  useQuery,
  keepPreviousData,
  type QueryKey,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { readPersistedData, writePersistedData } from '../lib/persistedCache';

export interface InstantQuerySeed<TData> {
  data: TData;
  updatedAt: number;
  source: 'ssr' | 'storage';
  forceRevalidate: boolean;
}

export interface UseInstantQueryOptions<TData, TError = Error>
  extends Omit<
    UseQueryOptions<TData, TError, TData, QueryKey>,
    'queryKey' | 'queryFn' | 'initialData' | 'initialDataUpdatedAt'
  > {
  queryKey: QueryKey;
  queryFn: () => Promise<TData>;
  persistKey: string;
  schemaVersion?: number;
  maxAgeMs?: number;
  ssrInitialData?: TData;
  ssrUpdatedAt?: number;
  dehydrateForStorage?: (data: TData) => TData;
}

export function resolveInstantSeed<TData>(
  persistKey: string,
  schemaVersion = 1,
  maxAgeMs?: number,
  ssrInitialData?: TData,
  ssrUpdatedAt?: number
): InstantQuerySeed<TData> | undefined {
  if (ssrInitialData !== undefined) {
    return {
      data: ssrInitialData,
      updatedAt: ssrUpdatedAt ?? Date.now(),
      source: 'ssr',
      forceRevalidate: false,
    };
  }
  if (!persistKey) return undefined;
  const cached = readPersistedData<TData>(persistKey, schemaVersion, maxAgeMs, {
    allowStaleFallback: true,
  });
  if (!cached) return undefined;

  const forceRevalidate = cached.isExpired || cached.isSchemaMismatch;
  return {
    data: cached.data,
    updatedAt: forceRevalidate ? 0 : cached.updatedAt,
    source: 'storage',
    forceRevalidate,
  };
}

export function useInstantQuery<TData, TError = Error>({
  queryKey,
  queryFn,
  persistKey,
  schemaVersion = 1,
  maxAgeMs,
  ssrInitialData,
  ssrUpdatedAt,
  dehydrateForStorage,
  enabled = true,
  refetchOnMount,
  ...rest
}: UseInstantQueryOptions<TData, TError>) {
  const seed = useMemo(() => {
    if (!enabled) return undefined;
    return resolveInstantSeed<TData>(
      persistKey,
      schemaVersion,
      maxAgeMs,
      ssrInitialData,
      ssrUpdatedAt
    );
  }, [enabled, persistKey, schemaVersion, maxAgeMs, ssrInitialData, ssrUpdatedAt]);

  const query = useQuery<TData, TError, TData, QueryKey>({
    queryKey,
    queryFn,
    enabled,
    initialData: seed?.data,
    initialDataUpdatedAt: seed?.updatedAt,
    placeholderData: keepPreviousData,
    refetchOnMount:
      refetchOnMount ??
      (seed?.forceRevalidate || seed?.source === 'storage' ? 'always' : true),
    ...rest,
  });

  useEffect(() => {
    if (query.data !== undefined && persistKey && (query.isSuccess || seed?.source === 'ssr')) {
      const toPersist = dehydrateForStorage ? dehydrateForStorage(query.data) : query.data;
      writePersistedData(persistKey, toPersist, schemaVersion);
    }
  }, [
    query.data,
    query.dataUpdatedAt,
    query.isSuccess,
    persistKey,
    schemaVersion,
    seed?.source,
    dehydrateForStorage,
  ]);

  return {
    ...query,
    initialSeed: seed?.data,
    showInitialSkeleton: query.isLoading && query.data === undefined,
    isRevalidatingInBackground: query.isFetching && query.data !== undefined,
  };
}
