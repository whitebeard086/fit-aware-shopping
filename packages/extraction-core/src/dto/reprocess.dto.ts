import {
  IsString,
  IsUrl,
  MaxLength,
  Validate,
  ValidateIf,
} from 'class-validator';
import { IsAllowedMarketplaceUrlConstraint } from '../jobs.dto.js';

/**
 * POST /v1/extraction/reprocess payload (D-06 / Area E).
 *
 * XOR: (marketplace + url) enqueues a re-extraction job; productKey-only
 * invalidates the cache but does NOT enqueue (the worker needs a URL for
 * Playwright). The SSRF guard on url reuses the existing
 * IsAllowedMarketplaceUrlConstraint from jobs.dto.ts.
 *
 * The XOR itself is validated at the controller level (class-validator 0.15.1
 * skips validators on undefined properties, making property-level XOR
 * unreachable on empty bodies). Per-field validators fire only when the field
 * is present.
 */
export class ReprocessDto {
  @ValidateIf((o: ReprocessDto) => o.marketplace !== undefined)
  @IsString()
  @MaxLength(32)
  marketplace?: string;

  @ValidateIf((o: ReprocessDto) => o.url !== undefined)
  @IsString()
  @IsUrl({ require_tld: false })
  @MaxLength(512)
  @Validate(IsAllowedMarketplaceUrlConstraint)
  url?: string;

  @ValidateIf((o: ReprocessDto) => o.externalId !== undefined)
  @IsString()
  @MaxLength(64)
  externalId?: string;

  @ValidateIf((o: ReprocessDto) => o.productKey !== undefined)
  @IsString()
  @MaxLength(64)
  productKey?: string;
}
