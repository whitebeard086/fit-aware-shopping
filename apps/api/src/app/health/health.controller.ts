import { Controller, Get, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '@fit/db';
import { ENGINE_VERSION } from '@fit/types';
import { Redis } from 'ioredis';
import { Public } from '../auth/auth.guard';

/** Bounded Redis health-probe timeout — must resolve within this budget. */
const HEALTH_REDIS_TIMEOUT_MS = 1500;

/**
 * /v1/health (H2). Reports Postgres + Redis connectivity.
 *
 * The Redis client is a DEDICATED BOUNDED instance — NOT the RedisMappingService
 * mirror. That service's maxRetriesPerRequest:null exists for BullMQ blocking
 * commands and would make ping() pend INDEFINITELY while Redis is down, making
 * the redis:'down' criterion unachievable. This client REJECTS fast (offline
 * queue disabled) and the ping is wrapped in a timeout race.
 */
@Controller('health')
export class HealthController implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(private readonly prisma: PrismaService) {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
      enableReadyCheck: false,
      lazyConnect: true,
      connectTimeout: 1000,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    this.redis.on('error', () => {
      // silent by design — ECONNREFUSED must not become an unhandled error event
    });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }

  @Public()
  @Get()
  async check() {
    let db: 'up' | 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      db = 'up';
    } catch {
      db = 'down';
    }

    let redis: 'up' | 'down';
    try {
      const pingPromise = this.redis.ping();
      void pingPromise.catch(() => {
        // loser-promise no-op catch — prevents unhandled rejection if timeout wins
      });
      await Promise.race([
        pingPromise,
        new Promise<never>((_, reject) => {
          const timer = setTimeout(
            () => reject(new Error('health-redis-timeout')),
            HEALTH_REDIS_TIMEOUT_MS,
          );
          timer.unref();
        }),
      ]);
      redis = 'up';
    } catch {
      redis = 'down';
    }

    return {
      status: db === 'up' && redis === 'up' ? 'ok' : 'degraded',
      db,
      redis,
      engineVersion: ENGINE_VERSION,
    };
  }
}