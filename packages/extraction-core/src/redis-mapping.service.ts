import { Injectable } from '@nestjs/common';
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
export class RedisMappingService {
  private readonly client: Redis;

  constructor() {
    this.client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }

  /** Map a jobId to its productKey; TTL 2 days (longer than the 1-day BullMQ removeOn* age). */
  async setJobProductKey(jobId: string, productKey: string): Promise<void> {
    await this.client.set(`extraction-job:${jobId}:pk`, productKey, 'EX', 172_800);
  }

  async getJobProductKey(jobId: string): Promise<string | null> {
    return this.client.get(`extraction-job:${jobId}:pk`);
  }
}
