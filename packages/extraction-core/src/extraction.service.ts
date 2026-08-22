import { Injectable, UnprocessableEntityException, Inject, Logger } from '@nestjs/common';
import { parseChartText, normalizeChart, PARSER_VERSION, warningDiagnostic } from '@fit/measurements';
import type { NormalizeResult } from '@fit/measurements';
import { ErrorCodes } from './common/errors/error-codes.js';
import { NormalizeDto } from './dto/normalize.dto.js';
import type { ExtractionResultDto } from './dto/extraction-result.dto.js';
import { ExtractionCacheService, computeRawInputHash } from './extraction-cache.service.js';
import { VISION_CHART_EXTRACTOR, GEMINI_MODEL, visionDiagnostic, fetchImageCapped, ImageFetchError, type VisionChartExtractor, type VisionFailReason } from '@fit/ai-extraction';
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
 *
 * Promoted into @fit/extraction-core (Phase 6) so BOTH the API and the worker
 * consume the identical normalize + cache-write path (D-01/D-03) — the worker
 * reuses this exact method for async jobs.
 */
@Injectable()
export class ExtractionService {
  private readonly logger = new Logger(ExtractionService.name);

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
      // Safe-degradation contract (R009 / D-09/D-14/D-15/D-16/D-17).
      //
      // Every outcome of the vision branch is 200 + fail:true with an explicit
      // diagnostic. A thrown provider error (network / 429 / 5xx / unexpected)
      // or a non-healing reason MUST NOT escape to the AllExceptionsFilter —
      // that would surface a 5xx, violating D-16. The branch is also bounded:
      // the provider returns immediately on no key (D-15) and the Gemini loop
      // is capped at 3 attempts with bounded backoff (D-14), so the auto-
      // normalize-on-open panel never hangs.
      let visionReason: VisionFailReason | null = null;
      try {
        // D-06 (CR-1): fetch the user-supplied chart image server-side. The
        // fetch is SSRF-guarded and capped inside fetchImageCapped (CR-2), and
        // the real provider now receives the actual image bytes instead of the
        // previously-hardcoded empty image.
        const image = await fetchImageCapped(dto.sizeChartImageUrl ?? '');
        const providerResult = await this.provider.extract(image, {
          marketplace: dto.marketplace,
          productTitle: dto.title ?? '',
          categoryHint: undefined,
        });
        if (providerResult.ok && providerResult.rows) {
          const visionNormalized = normalizeChart(providerResult.rows);
          if (!visionNormalized.fail) {
            // Vision recovered a clean chart — adopt it (R020 still holds: the
            // deterministic engine, not the LLM, produced the normalized rows).
            finalResult = visionNormalized;
            modelVersion = providerResult.modelVersion ?? '';
            visionReason = null;
          } else {
            // Rows returned but did not normalize cleanly -> treat as exhaustion.
            visionReason = 'VALIDATION_EXHAUSTED';
          }
        } else if (!providerResult.ok && providerResult.reason) {
          visionReason = providerResult.reason;
        } else {
          // ok:true without rows, or an unexpected shape -> degrade safely.
          visionReason = 'VALIDATION_EXHAUSTED';
        }
      } catch (err) {
        // Fail closed with an image-side diagnostic (D-09/D-16): never a 5xx,
        // never a silently corrupted chart. Both image-fetch failures and
        // provider throws land here. Log fixed fields only — never the key or
        // image bytes (T-05-04b/T-05-04d / WR-1).
        // Preserve the specific ImageFetchError code (e.g. IMAGE_TOO_LARGE)
        // instead of collapsing every failure to IMAGE_UNREADABLE, so the
        // user-facing diagnostic keeps its fidelity (WR-01).
        const code = err instanceof ImageFetchError ? err.code : 'IMAGE_UNREADABLE';
        visionReason = code;
        this.logger.warn(
          this.aiFallbackErrorLine(
            dto.extractionMethod,
            err instanceof Error ? err.message : String(err),
          ),
        );
      }

      // Any non-success vision outcome degrades to 200 + fail:true with the
      // matching diagnostic code (every VisionFailReason maps 1:1, D-09/D-16).
      if (visionReason) {
        finalResult = this.applyVisionFailure(finalResult, visionReason);
      } else {
        // Success path: surface ambiguous/omitted cells as warnings (D-17) so
        // they flow into the existing amber banner rather than a silent partial.
        const confidence = this.computeConfidence(finalResult);
        if (confidence < 1) {
          finalResult = {
            ...finalResult,
            diagnostics: [
              ...finalResult.diagnostics,
              warningDiagnostic(
                'VISION_PARTIAL_CONFIDENCE',
                `Vision extraction recovered ${Math.round(confidence * 100)}% of ` +
                  `measurement cells; missing cells may be unreadable or ambiguous.`,
              ),
            ],
          };
        }
      }

      // Minimal structured observability line (ARCHITECTURE §10 / D-17). Only
      // fixed fields — never the API key or raw image bytes (T-05-04b/T-05-04d).
      this.logger.log(
        this.aiFallbackLogLine(
          dto.extractionMethod,
          modelVersion,
          visionReason === null,
          visionReason ?? undefined,
        ),
      );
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

  /**
   * Fail-closed degradation (D-09/D-16): fold a vision fail reason into the
   * result as an explicit diagnostic and force `fail: true`, so the response
   * never carries a fabricated or partial chart. The code matches the
   * {@link VisionFailReason} 1:1 (R009 boundary).
   */
  private applyVisionFailure(
    result: NormalizeResult,
    reason: VisionFailReason,
  ): NormalizeResult {
    return {
      ...result,
      fail: true,
      diagnostics: [...result.diagnostics, visionDiagnostic(reason)],
    };
  }

  /**
   * Structured log line for the AI fallback (ARCHITECTURE §10 / D-17). Fixed
   * fields only — no key, no image bytes, no interpolated chart text (the
   * T-05-04d log-injection guard: chart text is never placed in the message).
   */
  private aiFallbackLogLine(
    method: string,
    model: string,
    success: boolean,
    reason?: VisionFailReason,
  ): string {
    return JSON.stringify({
      event: 'ai_fallback_used',
      method,
      model: model || null,
      success,
      ...(reason ? { reason } : {}),
    });
  }

  /**
   * Structured error log line for the AI fallback (WR-1 / D-17). Fixed fields
   * only — never the key, the image bytes, or full chart text. The `message`
   * is a safe, server-side error string (no secret/image content).
   */
  private aiFallbackErrorLine(method: string, message: string): string {
    return JSON.stringify({
      event: 'ai_fallback_error',
      method,
      message,
    });
  }
}
