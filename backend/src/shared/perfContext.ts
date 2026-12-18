import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestPerfState {
  requestId?: string;
  startedAt: number;
  dbQueries: number;
  dbDurationMs: number;
}

export const perfStorage = new AsyncLocalStorage<RequestPerfState>();

export function recordDbQueryTiming(durationMs: number): void {
  const store = perfStorage.getStore();
  if (!store) return;
  store.dbQueries += 1;
  store.dbDurationMs += durationMs;
}
