import { isRequestCanceled, makeHttpCacheKey } from './apiClient';

describe('apiClient cache isolation', () => {
  it('normalizes parameter order but separates pages, teams, and sessions', () => {
    const first = makeHttpCacheKey(
      { method: 'get', baseURL: '/api', url: '/penugasan', params: { page: 1, teamId: 'a' } },
      'user-1:admin'
    );
    const reordered = makeHttpCacheKey(
      { method: 'get', baseURL: '/api', url: '/penugasan', params: { teamId: 'a', page: 1 } },
      'user-1:admin'
    );

    expect(first).toBe(reordered);
    expect(first).not.toBe(
      makeHttpCacheKey(
        { method: 'get', baseURL: '/api', url: '/penugasan', params: { page: 2, teamId: 'a' } },
        'user-1:admin'
      )
    );
    expect(first).not.toBe(
      makeHttpCacheKey(
        { method: 'get', baseURL: '/api', url: '/penugasan', params: { page: 1, teamId: 'b' } },
        'user-1:admin'
      )
    );
    expect(first).not.toBe(
      makeHttpCacheKey(
        { method: 'get', baseURL: '/api', url: '/penugasan', params: { page: 1, teamId: 'a' } },
        'user-2:anggota'
      )
    );
  });

  it('recognizes AbortController cancellation errors', () => {
    expect(isRequestCanceled({ code: 'ERR_CANCELED' })).toBe(true);
    expect(isRequestCanceled(new Error('network'))).toBe(false);
  });
});
