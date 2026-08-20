import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { parseChartText, normalizeChart, PARSER_VERSION } from '@fit/measurements';
import { ErrorCodes } from '../common/errors/error-codes';
import { NormalizeDto } from './dto/normalize.dto';
import type { ExtractionResultDto } from './dto/extraction-result.dto';

/**
 * POST /v1/extraction/normalize orchestration (D-11/D-13/D-14).
 *
 * Composes the existing pure functions from @fit/measurements — parseChartText
 * then normalizeChart — with zero marketplace selectors (ADR-006). The content
 * script's RawProductData crosses here as untrusted input; the DTO caps it
 * (T-04-05/T-04-06) and the service never evals or touches anything but the
 * chart text.
 *
 * Chart-hard (zero usable sizes) returns 200 with `fail: true` (D-03,
 * RESEARCH Open Question 3) — NOT 422. 422 is reserved for DTO/validation
 * failures (T-04-05 oversized chart, T-04-06 malformed payload).
 */
@Injectable()
export class ExtractionService {
  normalize(dto: NormalizeDto): ExtractionResultDto {
    // D-11: tolerant chart-text parser -> structured rows -> canonical normalize.
    // The DTO already caps rawSizeChart <= 10_000 (T-04-05); the RangeError
    // guard below keeps the boundary safe if that ever changes.
    let rows;
    try {
      rows = parseChartText(dto.rawSizeChart ?? '');
    } catch (err) {
      if (err instanceof RangeError) {
        throw new UnprocessableEntityException({
          code: ErrorCodes.VALIDATION_FAILED,
          message: 'rawSizeChart exceeds the parseable length limit',
        });
      }
      throw err;
    }

    const result = normalizeChart(rows);

    return {
      sizes: result.sizes,
      diagnostics: result.diagnostics,
      fail: result.fail,
      extraction: {
        marketplace: dto.marketplace,
        externalId: dto.externalId,
        url: dto.url,
        extractionMethod: dto.extractionMethod,
        extractorVersion: dto.extractorVersion,
        parserVersion: PARSER_VERSION,
        sizeChartImageUrl: dto.sizeChartImageUrl,
      },
    };
  }
}
