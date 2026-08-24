/**
 * @fit/extraction-core — shared async/sync extraction orchestration (Phase 6).
 *
 * Promoted from `apps/api` so the API (synchronous `/v1/extraction/normalize`
 * + async `POST /v1/extraction/jobs`) and the async worker (BullMQ `@Processor`)
 * run the IDENTICAL `ExtractionService.normalize` + `ExtractionCacheService`
 * write path (D-01/D-03). Keeping the pipeline here is the only
 * module-boundary-compliant way to share it — `scope:app` cannot import
 * `apps/api`, and `packages/extraction` (scope:extraction) cannot host a service
 * that depends on `scope:infra` (@fit/db).
 *
 * @packageDocumentation
 */

// Shared module + services
export { ExtractionCoreModule } from './extraction-core.module.js';
export { ExtractionService } from './extraction.service.js';
export { ExtractionCacheService, computeRawInputHash } from './extraction-cache.service.js';
export { RedisMappingService } from './redis-mapping.service.js';
export { ErrorCodes } from './common/errors/error-codes.js';

// Queue constant (shared by API enqueue + worker @Processor, D-06)
export { EXTRACTION_QUEUE } from './extraction-queue.const.js';

// DTOs shared across API + worker
export { CreateJobDto, JobStatusDto } from './jobs.dto.js';
export { NormalizeDto } from './dto/normalize.dto.js';
export { ReprocessDto } from './dto/reprocess.dto.js';
export {
  NormalizedMeasurementDto,
  NormalizedSizeDto,
  DiagnosticDto,
  ExtractionMetaDto,
  ExtractionResultDto,
} from './dto/extraction-result.dto.js';

// Prometheus metrics singleton (D-05) — shared by MetricsController + ExtractionService
export {
  registry,
  httpRequestsTotal,
  httpRequestDurationSeconds,
  extractionTotal,
  extractionCacheHitsTotal,
  extractionCacheMissesTotal,
  extractionJobsTotal,
} from './metrics.js';
