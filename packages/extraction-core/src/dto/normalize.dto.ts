import { IsIn, IsNumber, IsObject, IsOptional, IsString, IsUrl, MaxLength, Min } from 'class-validator';

/**
 * POST /v1/extraction/normalize payload (D-11) — the `RawProductData` wire
 * shape from docs/EXTRACTION.md (lines 52-66), with ASVS V5 payload caps so
 * untrusted content-script output is validated before touching parseChartText
 * (T-04-06). `marketplace`, `url`, `extractionMethod`, `extractorVersion` are
 * required; price is optional/advisory (T-04-07: the engine never reads it).
 */
export class NormalizeDto {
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

  @IsOptional()
  @IsString()
  @MaxLength(256)
  title?: string;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  // Mirrors parseChartText's oversized-chart RangeError guard (T-04-05 DoS).
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  rawSizeChart?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(512)
  sizeChartImageUrl?: string;

  @IsOptional()
  @IsObject()
  rawAttributes?: Record<string, unknown>;

  @IsString()
  @IsIn(['ssr-state', 'dom', 'dom-reveal', 'image-chart'])
  extractionMethod!: string;

  @IsString()
  @MaxLength(32)
  extractorVersion!: string;
}
