import { IsIn, IsNumber, IsObject, IsOptional, IsString, IsUrl, MaxLength, Min } from 'class-validator';

/**
 * POST /v1/extraction/jobs payload (D-11) — the async-job analogue of
 * NormalizeDto. Only `{ marketplace, url, externalId }` is accepted from the
 * client (T-6-01 / D-02): the worker DERIVES the raw product data itself via
 * Playwright + TemuAdapter, so the client never supplies untrusted
 * RawProductData (cache-poisoning prevention). Caps mirror NormalizeDto.
 */
export class CreateJobDto {
  @IsString()
  @MaxLength(32)
  marketplace!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  externalId?: string;

  @IsString()
  @IsUrl({ require_tld: false })
  @MaxLength(512)
  url!: string;
}

/**
 * GET /v1/extraction/jobs/:id response envelope (D-03 / RESEARCH Pattern 2).
 *
 * `status` carries the BullMQ job state (waiting|active|completed|failed|
 * delayed|...) and `result` carries the full ExtractionResultDto on completion.
 */
export class JobStatusDto {
  @IsString()
  jobId!: string;

  @IsString()
  status!: string;

  @IsOptional()
  // Lazy import avoided: ExtractionResultDto lives in the sibling dto file.
  result?: import('./extraction-result.dto').ExtractionResultDto;
}
