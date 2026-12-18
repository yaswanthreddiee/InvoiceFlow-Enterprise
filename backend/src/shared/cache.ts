interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const stores = new Map<string, Map<string, CacheEntry<unknown>>>();

export function getOrSetCache<T>(
  namespace: string,
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  let store = stores.get(namespace);
  if (!store) {
    store = new Map();
    stores.set(namespace, store);
  }
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return Promise.resolve(hit.value as T);
  }
  return loader().then((val) => {
    store!.set(key, { value: val, expiresAt: Date.now() + ttlMs });
    return val;
  });
}

export function invalidateCache(namespace: string, key?: string): void {
  const store = stores.get(namespace);
  if (!store) return;
  if (key === undefined) {
    store.clear();
  } else {
    store.delete(key);
  }
}

export function clearAllCaches(): void {
  for (const store of stores.values()) {
    store.clear();
  }
}
