import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { EXTRACTION_QUEUE, ExtractionService, type NormalizeDto } from '@fit/extraction-core';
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
  private readonly logger = new Logger(ExtractionProcessor.name);

  constructor(
    private readonly extraction: ExtractionService,
    private readonly playwright: PlaywrightExtraction,
  ) {
    super();
  }

  async process(job: Job<ExtractionJobData>): Promise<unknown> {
    try {
      // Real Playwright render + TemuAdapter server-side -> RawProductData.
      const raw = await this.playwright.extract(job.data.url, job.data.externalId);
      // Map RawProductData -> NormalizeDto, then run through the shared pipeline.
      const dto: NormalizeDto = buildNormalizeDto(raw);
      const result = await this.extraction.normalize(dto);
      // D-04: fail:true (insufficient data) is a COMPLETED job, not a failure.
      return result;
    } catch (err) {
      this.logger.error(
        `extraction job ${job.id} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      // Real error (Playwright crash, network/429/5xx, unrecoverable adapter error)
      // -> BullMQ retries with exponential backoff (D-04).
      throw err;
    }
  }
}
