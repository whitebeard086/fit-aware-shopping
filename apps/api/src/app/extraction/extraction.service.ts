import { Injectable, UnprocessableEntityException, Inject } from '@nestjs/common';
import { parseChartText, normalizeChart, PARSER_VERSION } from '@fit/measurements';
import type { NormalizeResult } from '@fit/measurements';
import { ErrorCodes } from '../common/errors/error-codes';
import { NormalizeDto } from './dto/normalize.dto';
import type { ExtractionResultDto } from './dto/extraction-result.dto';
import { ExtractionCacheService, computeRawInputHash } from './extraction-cache.service';
import { VISION_CHART_EXTRACTOR, GEMINI_MODEL, type VisionChartExtractor } from '@fit/ai-extraction';
import { createHash } from 'node:crypto';

/**
 * POST /v1/extraction/normalize orchestration (D-01/D-02/D-03/D-10/D-11/D-12).
 *
 * Pipeline (Phase 5 tracer): cache read (before parse) -> deterministic ladder
 * -> D-03 vision branch (inline, image-chart OR fail:true + sizeChartImageUrl)
 * -> normalizeChart -> cache write on success. The vision branch feeds its
 * rows through the unchanged deterministic `normalizeChart` so R020 holds.
 *
 * The deterministic text path is unchanged and never calls the vision
 * provider when `rawSizeChart` is supplied.
 */
@Injectable()
export class ExtractionService {
  constructor(
    private readonly cache: ExtractionCacheService,
    @Inject(VISION_CHART_EXTRACTOR) private readonly provider: VisionChartExtractor,
  ) {}

  async normalize(dto: NormalizeDto): Promise<ExtractionResultDto> {
    // D-10 productKey: sha256(`${marketplace}:${url}`).slice(0,12) (deriveStableId).
    const productKey = createHash('sha256')
      .update(`${dto.marketplace}:${dto.url}`)
      .digest('hex')
      .slice(0, 12);

    // Cache read must precede parse (D-10). Vision requests are keyed by the
    // model version; deterministic rows use the '' sentinel. A cache hit
    // replays the full result with a cachedAt marker (D-12). The rawInputHash
    // is computed from chart-relevant inputs only and verified on hit (D-10) —
    // a mismatch becomes a miss-and-replace, never a stale replay.
    const cacheModelVersion =
      dto.extractionMethod === 'image-chart' || !!dto.sizeChartImageUrl
        ? GEMINI_MODEL
        : '';
    const rawInputHash = computeRawInputHash(dto.rawSizeChart, dto.sizeChartImageUrl);
    const cached = await this.cache.read(
      productKey,
      dto.extractorVersion,
      PARSER_VERSION,
      cacheModelVersion,
      rawInputHash,
    );
    if (cached) {
      return {
        ...cached,
        extraction: { ...cached.extraction, cachedAt: new Date().toISOString() },
      };
    }

    // Deterministic ladder (D-11): tolerant chart-text parser -> normalize.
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
    let modelVersion = '';
    let finalResult: NormalizeResult = result;

    // D-03 trigger: image-chart OR (text failed AND an image URL is present).
    const triggerVision =
      dto.extractionMethod === 'image-chart' ||
      (result.fail && !!dto.sizeChartImageUrl);
    if (triggerVision) {
      // Tracer: image fetch (D-06) + real Gemini call (05-02) land later. Pass
      // a placeholder image; the mock provider ignores it and returns rows
      // that flow straight through normalizeChart (no conversion stage, H-1).
      const providerResult = await this.provider.extract(
        { base64: '', mimeType: 'image/png' },
        {
          marketplace: dto.marketplace,
          productTitle: dto.title ?? '',
          categoryHint: undefined,
        },
      );
      if (providerResult.ok && providerResult.rows) {
        const visionNormalized = normalizeChart(providerResult.rows);
        // Only adopt the vision result when it normalizes cleanly (fail:false).
        // Otherwise fall through to the deterministic (fail:true) result —
        // fail-closed (D-16; full retry in 05-04).
        if (!visionNormalized.fail) {
          finalResult = visionNormalized;
          modelVersion = providerResult.modelVersion ?? '';
        }
      }
    }

    const extraction: ExtractionResultDto = {
      sizes: finalResult.sizes,
      diagnostics: finalResult.diagnostics,
      fail: finalResult.fail,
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

    // Additive metadata (D-05/D-12/D-17). Set BEFORE the cache write so a
    // replayed hit carries the same aiModelVersion / extractionConfidence as the
    // original response (otherwise a cached replay would lose this metadata).
    extraction.extraction.aiModelVersion = modelVersion;
    extraction.extraction.extractionConfidence = this.computeConfidence(finalResult);

    // D-11: only successful results are cached.
    if (!finalResult.fail) {
      await this.cache.write(
        productKey,
        dto.extractorVersion,
        PARSER_VERSION,
        modelVersion,
        rawInputHash,
        extraction,
      );
    }

    return extraction;
  }

  /**
   * extractionConfidence (D-17): fraction of measurement cells that carried a
   * usable value — deterministic and explainable, consistent with ADR-004.
   */
  private computeConfidence(result: NormalizeResult): number {
    let total = 0;
    let usable = 0;
    for (const size of result.sizes) {
      for (const m of size.measurements) {
        total++;
        if (m.value !== undefined || m.min !== undefined || m.max !== undefined) {
          usable++;
        }
      }
    }
    if (total === 0) return result.fail ? 0 : 1;
    return usable / total;
  }
}
