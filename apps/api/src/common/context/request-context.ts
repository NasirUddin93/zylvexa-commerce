import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextData {
  correlationId: string;
  ip?: string;
  userAgent?: string;
  userId?: string;
  tenantId?: string;
}

const storage = new AsyncLocalStorage<RequestContextData>();

/**
 * Per-request context (correlation id, actor, tenant) propagated through async calls,
 * so logging and auditing do not need the request object threaded through every service.
 */
export const RequestContext = {
  run<T>(data: RequestContextData, fn: () => T): T {
    return storage.run(data, fn);
  },
  get(): RequestContextData | undefined {
    return storage.getStore();
  },
  set(patch: Partial<RequestContextData>): void {
    const store = storage.getStore();
    if (store) Object.assign(store, patch);
  },
};
