import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, UnprocessableEntityException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { OptionalAuth } from '../auth/auth.guard';
import { StructuredThrottlerGuard } from '../common/guards/structured-throttler.guard';
import { ErrorCodes } from '../common/errors/error-codes';
import {
  ExtractionResultDto,
  NormalizeDto,
  CreateJobDto,
  EXTRACTION_QUEUE,
  ExtractionService,
  ExtractionCacheService,
  RedisMappingService,
  extractionJobsTotal,
} from '@fit/extraction-core';
import type { ReprocessDto } from '@fit/extraction-core';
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

  // Rate limiting (D-02/D-03): method-level guard so the global AuthGuard
  // (APP_GUARD) runs FIRST and populates req.user.sub for hybrid keying.
  @Post('normalize')
  @OptionalAuth()
  @HttpCode(200)
  @UseGuards(StructuredThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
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
  // Rate limiting (D-02/D-03): throttles the enqueue rate of expensive
  // Playwright worker jobs; same ordering rationale as normalize above.
  @Post('jobs')
  @OptionalAuth()
  @HttpCode(200)
  @UseGuards(StructuredThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async createJob(@Body() dto: CreateJobDto) {
    // productKey (cache-fallback key) is the same sha256(marketplace:url)
    // formula used by ExtractionService.normalize and fit.service deriveStableId.
    const productKey = createHash('sha256')
      .update(`${dto.marketplace}:${dto.url}`)
      .digest('hex')
      .slice(0, 16);

    const job = await this.queue.add('extract', {
      marketplace: dto.marketplace,
      url: dto.url,
      externalId: dto.externalId,
      productKey,
    });

    // Persist jobId -> productKey so a completed result is recoverable from the
    // Phase 5 cache after the BullMQ job is evicted (R011 SC3 / D-03).
    // BullMQ always auto-assigns an id when none is provided; fail loud rather
    // than persisting an undefined mapping if that invariant ever breaks.
    const jobId = job.id;
    if (!jobId) {
      throw new Error(`extraction job enqueued without an id (productKey=${productKey})`);
    }
    await this.redisMapping.setJobProductKey(jobId, productKey);

    // Async job enqueue counter (D-05) — incremented at the API controller so
    // the scrape endpoint sees it. Worker-process terminal-state increments
    // land in the worker registry, which is intentionally NOT scraped here.
    extractionJobsTotal.inc({ status: 'queued' });

    return { jobId, status: 'queued' as const };
  }

  /**
   * POST /v1/extraction/reprocess — cache invalidation escape hatch (D-06/D-07).
   *
   * Invalidates the cached row by productKey and, when a URL is provided,
   * re-enqueues a BullMQ 'extract' job through the identical worker +
   * cache-write path so re-extraction never diverges. productKey-only
   * invalidates the cache but does NOT enqueue (the worker needs a URL
   * for Playwright).
   *
   * Throttled (H3) — triggers an expensive worker job.
   */
  @Post('reprocess')
  @OptionalAuth()
  @HttpCode(200)
  @UseGuards(StructuredThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async reprocess(@Body() dto: ReprocessDto) {
    // OR validation: at least one of (marketplace + url) or productKey is required.
    // When both are provided, productKey is used for cache invalidation and
    // marketplace+url for re-extraction (intentional — not a bug).
    // Validated here because class-validator 0.15.1 skips validators on
    // undefined properties, making property-level XOR unreachable on empty bodies.
    const hasMarketplaceUrl = !!dto.marketplace && !!dto.url;
    const hasProductKey = !!dto.productKey;
    if (!hasMarketplaceUrl && !hasProductKey) {
      throw new UnprocessableEntityException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: 'either (marketplace + url) or productKey is required',
      });
    }

    const productKey =
      dto.productKey ??
      createHash('sha256')
        .update(`${dto.marketplace}:${dto.url}`)
        .digest('hex')
        .slice(0, 16);

    await this.extractionCache.invalidateByProductKey(productKey);

    if (dto.url) {
      const job = await this.queue.add('extract', {
        marketplace: dto.marketplace,
        url: dto.url,
        externalId: dto.externalId,
        productKey,
      });
      const jobId = job.id;
      if (!jobId) {
        throw new Error(`reprocess job enqueued without an id (productKey=${productKey})`);
      }
      await this.redisMapping.setJobProductKey(jobId, productKey);
      extractionJobsTotal.inc({ status: 'queued' });
      return { jobId, status: 'queued' as const, invalidated: true };
    }

    return { invalidated: true, enqueued: false, reason: 'url required to re-extract' };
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
      code: ErrorCodes.JOB_NOT_FOUND,
      message: 'job id unknown or fully evicted',
    });
  }
}
