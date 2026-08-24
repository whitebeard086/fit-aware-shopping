import {
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

/**
 * POST /v1/extraction/jobs payload (D-11) — the async-job analogue of
 * NormalizeDto. Only `{ marketplace, url, externalId }` is accepted from the
 * client (T-6-01 / D-02): the worker DERIVES the raw product data itself via
 * Playwright + TemuAdapter, so the client never supplies untrusted
 * RawProductData (cache-poisoning prevention). Caps mirror NormalizeDto.
 */

/**
 * SSRF guard (CR-1): the worker drives a REAL headless browser to the
 * client-supplied URL, so it must be restricted to known marketplace hosts.
 * Map each supported `marketplace` to the set of host suffixes it may target.
 * Only HTTPS URLs whose host matches the marketplace's allow-list are accepted;
 * everything else is rejected with 422 at the API boundary (fail-closed).
 */
const MARKETPLACE_URL_ALLOWLIST: Record<string, string[]> = {
  temu: ['.temu.com'],
};

@ValidatorConstraint({ name: 'isAllowedMarketplaceUrl', async: false })
export class IsAllowedMarketplaceUrlConstraint implements ValidatorConstraintInterface {
  validate(url: string, args: ValidationArguments): boolean {
    const dto = args.object as CreateJobDto;
    const suffixes = MARKETPLACE_URL_ALLOWLIST[dto.marketplace];
    if (!suffixes || typeof url !== 'string') return false;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    // Only encrypted transports to vetted marketplace hosts (no loopback,
    // cloud-metadata 169.254.169.254, or internal hostnames).
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return suffixes.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
  }

  defaultMessage(): string {
    return 'url host is not an allowed marketplace domain (SSRF guard)';
  }
}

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
  @Validate(IsAllowedMarketplaceUrlConstraint)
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
  result?: import('./dto/extraction-result.dto.js').ExtractionResultDto;

  /** Present and true when the result was recovered from the Phase 5 cache (D-03). */
  @IsOptional()
  fromCache?: boolean;
}
