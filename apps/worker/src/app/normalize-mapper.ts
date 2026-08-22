import type { RawProductData } from '@fit/extraction';
import { NormalizeDto } from '@fit/extraction-core';

const ALLOWED_METHODS = ['ssr-state', 'dom', 'dom-reveal', 'image-chart'] as const;
type AllowedMethod = (typeof ALLOWED_METHODS)[number];

/**
 * Map a worker-derived `RawProductData` (from Playwright + TemuAdapter) into the
 * `NormalizeDto` the shared `ExtractionService.normalize` consumes (review
 * finding 3). The client never supplies RawProductData — the worker derives it.
 *
 * `extractionMethod` is coerced to a NormalizeDto-allowed value so the DTO
 * class-validator (`@IsIn`) always passes even if a future adapter emits a value
 * outside the four known methods. Unknown methods fall back to 'dom'.
 */
export function buildNormalizeDto(raw: RawProductData): NormalizeDto {
  const method = (ALLOWED_METHODS as readonly string[]).includes(raw.extractionMethod)
    ? (raw.extractionMethod as AllowedMethod)
    : 'dom';

  const dto = new NormalizeDto();
  dto.marketplace = raw.marketplace;
  dto.externalId = raw.externalId;
  dto.url = raw.url;
  dto.extractionMethod = method;
  dto.extractorVersion = raw.extractorVersion;
  dto.title = raw.title;
  dto.price = raw.price;
  dto.currency = raw.currency;
  dto.rawSizeChart = raw.rawSizeChart;
  dto.sizeChartImageUrl = raw.sizeChartImageUrl;
  dto.rawAttributes = raw.rawAttributes;
  return dto;
}
