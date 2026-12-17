import { MonitoringCacheService } from '../services/monitoring-cache.service';

import type { Cache } from 'cache-manager';

describe('MonitoringCacheService', () => {
  it('converts the domain TTL in seconds to cache-manager milliseconds', async () => {
    const cache = { set: jest.fn().mockResolvedValue(undefined) };
    const service = new MonitoringCacheService(cache as unknown as Cache);

    await service.set('monitoring:key', { ok: true }, 600);

    expect(cache.set).toHaveBeenCalledWith('monitoring:key', { ok: true }, 600_000);
  });

  it('treats null returned by a Keyv-backed cache as a miss', async () => {
    const cache = { get: jest.fn().mockResolvedValue(null) };
    const service = new MonitoringCacheService(cache as unknown as Cache);

    await expect(service.get('monitoring:missing')).resolves.toBeUndefined();
  });
});
