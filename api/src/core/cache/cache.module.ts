import { createKeyv } from '@keyv/redis';
import { CacheModule } from '@nestjs/cache-manager';
import { Module, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getErrorClass } from '@shared/logging/error-details';

@Module({
  imports: [
    CacheModule.registerAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const redisUrl = config.get<string>('REDIS_URL');
        if (redisUrl) {
          const logger = new Logger(CacheConfigModule.name);
          try {
            const redis = createKeyv(
              {
                url: redisUrl,
                // Reject commands while disconnected instead of queueing API work
                // behind Redis' reconnect loop. The client still reconnects itself.
                disableOfflineQueue: true,
                socket: { connectTimeout: 500 },
              },
              {
                // Redis is an optional acceleration layer. Fail cache operations quickly
                // so an outage cannot hold API requests behind the client's retry loop.
                connectionTimeout: 500,
                throwOnConnectError: true,
                throwOnErrors: true,
              }
            );
            let lastErrorAt = 0;
            redis.on('error', (error) => {
              const now = Date.now();
              if (now - lastErrorAt < 30_000) return;
              lastErrorAt = now;
              const errorName = error instanceof Error ? error.name : 'UnknownError';
              logger.warn(`Redis cache tidak tersedia (${errorName}); request tetap dilayani.`);
            });
            return {
              stores: [redis],
              ttl: 0,
            };
          } catch (error) {
            const code = (error as NodeJS.ErrnoException)?.code;
            if (code === 'ENOTFOUND' || code === 'ECONNREFUSED') {
              logger.warn(`Redis cache tidak dapat dihubungi (${code}); memakai cache in-memory.`);
            } else {
              logger.error(
                `Gagal menginisialisasi Redis cache (${getErrorClass(error)}); memakai cache in-memory.`
              );
            }
          }
        }
        return { ttl: 0 };
      },
    }),
  ],
})
export class CacheConfigModule {}
