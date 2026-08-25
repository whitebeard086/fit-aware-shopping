import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

/**
 * JobId -> productKey mapping (R011 SC3 / Pitfall 5 / D-03).
 *
 * BullMQ jobs are evicted after their `removeOnComplete`/`removeOnFail` age, but
 * the Phase 5 cache row (keyed by productKey) lives on. When GET /jobs/:id can't
 * find the BullMQ job, this mapping lets the controller recover the completed
 * ExtractionResultDto from the cache so a finished result is NEVER lost.
 */
@Injectable()
export class RedisMappingService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    this.client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
      enableReadyCheck: false,
      lazyConnect: true,
      connectTimeout: 2000,
      enableOfflineQueue: false,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 250, 500)),
    });
    this.client.on('error', (err) => {
      // Prevent unhandled error from crashing the process.
      // Mapping failures are non-fatal: GET /jobs/:id falls back to 404.
      console.warn('[RedisMappingService] redis connection error:', err.message);
    });
  }

  onModuleDestroy() {
    this.client.disconnect();
  }

  /**
   * Race p against a hard timer. Loser-promise handling prevents unhandled
   * rejections when the timeout wins the race (same pattern as AuthSecurityService).
   */
  private withTimeout<T>(p: Promise<T>, ms = 2000): Promise<T> {
    void p.catch(() => {});
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        const timer = setTimeout(() => reject(new Error('redis-mapping timeout')), ms);
        timer.unref();
      }),
    ]);
  }

  /** Map a jobId to its productKey; TTL 2 days (longer than the 1-day BullMQ removeOn* age). */
  async setJobProductKey(jobId: string, productKey: string): Promise<void> {
    try {
      await this.withTimeout(this.client.set(`extraction-job:${jobId}:pk`, productKey, 'EX', 172_800));
    } catch {
      // Non-fatal: cache fallback in GET /jobs/:id will miss, returning 404
    }
  }

  async getJobProductKey(jobId: string): Promise<string | null> {
    try {
      return await this.withTimeout(this.client.get(`extraction-job:${jobId}:pk`));
    } catch {
      return null;
    }
  }
}
