import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { createHash } from 'node:crypto';
import { Logger } from 'nestjs-pino';
import {
  EXTRACTION_QUEUE,
  ExtractionService,
  RedisMappingService,
  type NormalizeDto,
} from '@fit/extraction-core';
import { TemuAdapter } from '@fit/extraction';
import { PlaywrightExtraction } from './playwright-extraction';
import { buildNormalizeDto } from './normalize-mapper';

/**
 * Job payload enqueued by the API controller (D-06). The worker DERIVES the raw
 * product data itself via Playwright + TemuAdapter — it never receives
 * RawProductData from the client (T-6-01: prevents cache-poisoning).
 */
export interface ExtractionJobData {
  marketplace: string;
  url: string;
  externalId?: string;
  productKey: string;
}

/**
 * BullMQ processor for the extraction queue (D-01/D-04).
 *
 * D-04 split: a `fail:true` *insufficient-data* result is returned (COMPLETED
 * job, recoverable); only infra/extraction ERRORS throw so BullMQ retries. The
 * shared `ExtractionService.normalize` already returns 200 `fail:true` for
 * insufficient data, so returning it satisfies the contract unchanged.
 */
@Processor(EXTRACTION_QUEUE)
export class ExtractionProcessor extends WorkerHost {
  constructor(
    private readonly extraction: ExtractionService,
    private readonly playwright: PlaywrightExtraction,
    private readonly redisMapping: RedisMappingService,
    // Pino-backed structured logger (D-04) — injected, never `new Logger`.
    private readonly logger: Logger,
    // Inject TemuAdapter as a singleton instead of new-ing per job.
    private readonly adapter: TemuAdapter,
  ) {
    super();
  }

  async process(job: Job<ExtractionJobData>): Promise<unknown> {
    try {
      // CR-1 (SSRF defense-in-depth): never launch a browser against a URL the
      // marketplace adapter cannot handle. The DTO already restricts the host to
      // the marketplace allow-list, but TemuAdapter.canHandle additionally
      // enforces the goods-page shape (path + goods_id). Fail closed with a
      // completed (non-retried) result instead of navigating.
      if (!this.adapter.canHandle(job.data.url)) {
        return {
          fail: true,
          diagnostics: [
            {
              code: 'UNSUPPORTED_URL',
              severity: 'error',
              message: 'URL is not a supported marketplace goods page (SSRF guard)',
            },
          ],
          sizes: [],
          extraction: {
            marketplace: job.data.marketplace,
            url: job.data.url,
            extractionMethod: 'ssr-state',
            extractorVersion: '',
            parserVersion: '',
          },
        };
      }

      // Real Playwright render + TemuAdapter server-side -> RawProductData.
      const raw = await this.playwright.extract(job.data.url, job.data.externalId);
      // Map RawProductData -> NormalizeDto, then run through the shared pipeline.
      const dto: NormalizeDto = buildNormalizeDto(raw);
      const result = await this.extraction.normalize(dto);

      // WR-1: the Phase-5 cache row is keyed by the WORKER-derived URL
      // (page.url(), post-redirect), which can differ from the client-submitted
      // URL the controller used when it persisted the jobId->productKey mapping.
      // Overwrite the mapping with the real key so the cache-fallback in
      // GET /jobs/:id can actually locate the cached result (R011/D-03).
      const realProductKey = createHash('sha256')
        .update(`${raw.marketplace}:${raw.url}`)
        .digest('hex')
        .slice(0, 12);
      // `job.id` is `string | undefined` in the BullMQ typings; it is always
      // present for an executing job, but guard to satisfy the strict signature.
      if (job.id) {
        await this.redisMapping.setJobProductKey(job.id, realProductKey);
      }

      // D-04: fail:true (insufficient data) is a COMPLETED job, not a failure.
      return result;
    } catch (err) {
      this.logger.error(
        { event: 'extraction_job_failed', jobId: job.id, message: err instanceof Error ? err.message : String(err) },
        'extraction job failed',
      );
      // Real error (Playwright crash, network/429/5xx, unrecoverable adapter error)
      // -> BullMQ retries with exponential backoff (D-04).
      throw err;
    }
  }
}
