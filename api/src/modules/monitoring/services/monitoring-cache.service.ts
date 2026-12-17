import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { getErrorClass } from '@shared/logging/error-details';

import type { Cache } from 'cache-manager';

@Injectable()
export class MonitoringCacheService {
  private readonly logger = new Logger(MonitoringCacheService.name);
  private readonly errorTimestamps = new Map<string, number>();
  private static readonly ERROR_SUPPRESS_WINDOW_MS = 30_000;

  constructor(@Inject(CACHE_MANAGER) private readonly cache?: Cache) {}

  private shouldLog(action: string): boolean {
    const now = Date.now();
    const last = this.errorTimestamps.get(action) ?? 0;
    if (now - last < MonitoringCacheService.ERROR_SUPPRESS_WINDOW_MS) {
      return false;
    }
    this.errorTimestamps.set(action, now);
    return true;
  }

  private logCacheFailure(action: 'get' | 'set', error: unknown) {
    if (!this.shouldLog(action)) return;
    this.logger.warn(`Cache ${action} gagal (${getErrorClass(error)}); melanjutkan tanpa cache.`);
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.cache?.get) return undefined;
    try {
      const value = await this.cache.get<T>(key);
      return value === undefined || value === null ? undefined : value;
    } catch (error) {
      this.logCacheFailure('get', error);
      return undefined;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    if (!this.cache?.set) return;

    try {
      if (Number.isFinite(ttlSeconds) && ttlSeconds > 0) {
        await this.cache.set(key, value, ttlSeconds * 1000);
      } else {
        await this.cache.set(key, value);
      }
    } catch (error) {
      this.logCacheFailure('set', error);
    }
  }

  async wrap<T>(key: string, ttlSeconds: number, factory: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) return cached;
    const value = await factory();
    try {
      await this.set(key, value, ttlSeconds);
    } catch (error) {
      this.logCacheFailure('set', error);
    }
    return value;
  }
}
