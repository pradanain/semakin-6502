import { invalidateCache } from '../cache-invalidation';

import type { InvalidatableCache } from '../cache-invalidation';

describe('invalidateCache', () => {
  it('deletes matching legacy keys without clearing unrelated cache', async () => {
    const cache = {
      del: jest.fn().mockResolvedValue(true),
      clear: jest.fn().mockResolvedValue(true),
      store: { keys: jest.fn().mockResolvedValue(['monitoring:a', 'monitoring:b']) },
    } as unknown as InvalidatableCache;

    await invalidateCache(cache, ['monitoring:']);

    expect(cache.del).toHaveBeenCalledTimes(2);
    expect(cache.clear).not.toHaveBeenCalled();
  });

  it('clears a Keyv/cache-manager store when key enumeration is unavailable', async () => {
    const cache = {
      clear: jest.fn().mockResolvedValue(true),
    } as unknown as InvalidatableCache;

    await invalidateCache(cache, ['monitoring:']);

    expect(cache.clear).toHaveBeenCalledTimes(1);
  });

  it('does not fail a completed database mutation when cache invalidation fails', async () => {
    const logger = { warn: jest.fn() };
    const cache = {
      clear: jest.fn().mockRejectedValue(new Error('redis unavailable')),
    } as unknown as InvalidatableCache;

    await expect(invalidateCache(cache, ['monitoring:'], logger)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Cache invalidation gagal'));
  });
});
