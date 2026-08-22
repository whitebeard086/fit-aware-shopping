import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { InjectQueue, Queue } from '@nestjs/bullmq';
import { OptionalAuth } from '../auth/auth.guard';
import {
  ExtractionResultDto,
  NormalizeDto,
  CreateJobDto,
  EXTRACTION_QUEUE,
  ExtractionService,
  ExtractionCacheService,
  RedisMappingService,
} from '@fit/extraction-core';
import { createHash } from 'node:crypto';

/**
 * /v1/extraction/normalize (D-11/D-14) + async jobs (Phase 6, R011).
 *
 * @OptionalAuth() — anonymous calls are admitted (the extension evaluates
 * before a user logs in), but a present Bearer token is still verified (same
 * convention as fit/evaluate). @HttpCode(200): stateless read/compute.
 *
 * The synchronous /normalize route is byte-for-byte unchanged (SC4 seed) — only
 * the two async job routes are added.
 */
@Controller('extraction')
export class ExtractionController {
  constructor(
    private readonly extractionService: ExtractionService,
    private readonly extractionCache: ExtractionCacheService,
    private readonly redisMapping: RedisMappingService,
    @InjectQueue(EXTRACTION_QUEUE) private readonly queue: Queue,
  ) {}

  @Post('normalize')
  @OptionalAuth()
  @HttpCode(200)
  async normalize(@Body() dto: NormalizeDto): Promise<ExtractionResultDto> {
    return this.extractionService.normalize(dto);
  }

  /**
   * POST /v1/extraction/jobs — enqueue an async extraction job and return
   * immediately with a jobId and NO result (SC1). The worker runs REAL
   * Playwright + TemuAdapter + normalize + Phase 5 cache; the result is read
   * later via GET /v1/extraction/jobs/:id.
   *
   * Job name is the literal 'extract' (NOT the queue-name constant) so jobs are
   * identifiable in the dashboard/Redis (review finding 5).
   */
  @Post('jobs')
  @OptionalAuth()
  @HttpCode(200)
  async createJob(@Body() dto: CreateJobDto) {
    // productKey (cache-fallback key) is the same sha256(marketplace:url)
    // formula used by ExtractionService.normalize and fit.service deriveStableId.
    const productKey = createHash('sha256')
      .update(`${dto.marketplace}:${dto.url}`)
      .digest('hex')
      .slice(0, 12);

    const job = await this.queue.add('extract', {
      marketplace: dto.marketplace,
      url: dto.url,
      externalId: dto.externalId,
      productKey,
    });

    // Persist jobId -> productKey so a completed result is recoverable from the
    // Phase 5 cache after the BullMQ job is evicted (R011 SC3 / D-03).
    await this.redisMapping.setJobProductKey(job.id, productKey);

    return { jobId: job.id, status: 'queued' as const };
  }

  /**
   * GET /v1/extraction/jobs/:id — read BullMQ job state and result (SC2).
   * Returns queued/active/completed/failed and the full ExtractionResultDto on
   * completion. Cache fallback by productKey is added in 06-02 (Pitfall 5).
   */
  @Get('jobs/:id')
  @OptionalAuth()
  async getJob(@Param('id') id: string) {
    const job = await this.queue.getJob(id);
    if (job) {
      const state = await job.getState();
      const result =
        state === 'completed' ? ((job.returnvalue as ExtractionResultDto) ?? undefined) : undefined;
      return { jobId: id, status: state, result };
    }

    // Cache fallback (Pitfall 5 / D-03): the BullMQ job has been evicted, but a
    // completed result may still be recoverable from the Phase 5 cache via the
    // jobId -> productKey mapping. A finished result is NEVER lost.
    const productKey = await this.redisMapping.getJobProductKey(id);
    if (productKey) {
      const cached = await this.extractionCache.readLatestByProductKey(productKey);
      if (cached) {
        return { jobId: id, status: 'completed', result: cached, fromCache: true };
      }
    }

    throw new NotFoundException({
      code: 'JOB_NOT_FOUND',
      message: 'job id unknown or fully evicted',
    });
  }
}
