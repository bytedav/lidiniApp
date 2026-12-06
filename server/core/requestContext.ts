import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestRealtimeContext {
  originClientId: string | null;
}

const requestContextStorage = new AsyncLocalStorage<RequestRealtimeContext>();

export function runWithRequestContext<T>(
  ctx: RequestRealtimeContext,
  fn: () => T
): T {
  return requestContextStorage.run(ctx, fn);
}

export function getCurrentOriginClientId(): string | null {
  return requestContextStorage.getStore()?.originClientId ?? null;
}
