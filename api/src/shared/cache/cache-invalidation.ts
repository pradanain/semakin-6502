import type { Cache } from 'cache-manager';

type LegacyCacheStore = {
  clear?: () => Promise<unknown>;
  keys?: (pattern?: string) => Promise<string[]>;
  reset?: () => Promise<unknown>;
};

export type InvalidatableCache = Cache & {
  reset?: () => Promise<unknown>;
  store?: LegacyCacheStore;
};

type CacheLogger = {
  warn(message: string): void;
};

export async function invalidateCache(
  cache: InvalidatableCache | undefined,
  prefixes: readonly string[],
  logger?: CacheLogger
): Promise<void> {
  if (!cache) return;

  try {
    const store = cache.store;
    if (typeof store?.keys === 'function') {
      const patterns = prefixes.map((prefix) => (prefix.endsWith('*') ? prefix : `${prefix}*`));
      const matches = await Promise.all(patterns.map((pattern) => store.keys?.(pattern) ?? []));
      const keys = [...new Set(matches.flat().filter(Boolean))];
      if (keys.length > 0) {
        await Promise.all(keys.map((key) => cache.del(key)));
        return;
      }
    }

    if (typeof cache.clear === 'function') {
      await cache.clear();
      return;
    }
    if (typeof store?.clear === 'function') {
      await store.clear();
      return;
    }
    if (typeof store?.reset === 'function') {
      await store.reset();
      return;
    }
    if (typeof cache.reset === 'function') {
      await cache.reset();
      return;
    }

    await Promise.all(prefixes.map((prefix) => cache.del(prefix)));
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    logger?.warn(`Cache invalidation gagal (${errorName}); mutasi database tetap berhasil.`);
  }
}
