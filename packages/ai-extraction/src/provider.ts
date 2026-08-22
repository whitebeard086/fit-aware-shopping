/**
 * Vision chart extraction provider seam (D-04/D-15).
 *
 * `VisionChartExtractor` is the boundary the rest of the app codes against.
 * The real Gemini implementation (05-02) and the in-memory mock (this
 * package) both satisfy it, which keeps pure packages
 * (types/measurements/fit-engine) free of any LLM SDK import.
 *
 * @packageDocumentation
 */
import type { StructuredSizeRow } from '@fit/measurements';
import { createGeminiExtractor } from './gemini.js';

/** A fetched chart image, ready for the vision model (D-06). */
export interface FetchedImage {
  base64: string;
  mimeType: string;
}

/** Minimal context the model needs to interpret the chart (D-08). */
export interface VisionExtractionContext {
  marketplace: string;
  productTitle: string;
  categoryHint?: string;
}

/** Why a vision extraction attempt failed (D-09/D-16). */
export type VisionFailReason =
  | 'AI_UNAVAILABLE'
  | 'IMAGE_UNREADABLE'
  | 'IMAGE_TOO_LARGE'
  | 'LLM_OUTPUT_TRUNCATED'
  | 'LLM_OUTPUT_BLOCKED'
  | 'LLM_EMPTY_RESPONSE'
  | 'VALIDATION_EXHAUSTED';

/** Result of a single vision extraction attempt (05-AI-SPEC §4). */
export interface VisionExtractionResult {
  ok: boolean;
  /** Layer-validated rows, already StructuredSizeRow-compatible (R020). */
  rows?: StructuredSizeRow[];
  /** Pinned model string -> aiModelVersion metadata (D-05). */
  modelVersion?: string;
  reason?: VisionFailReason;
}

/** The provider seam every vision fallback implementation satisfies. */
export interface VisionChartExtractor {
  extract(
    image: FetchedImage,
    ctx: VisionExtractionContext,
  ): Promise<VisionExtractionResult>;
}

/** DI token for the VisionChartExtractor implementation (env-gated in 05-02). */
export const VISION_CHART_EXTRACTOR = 'VISION_CHART_EXTRACTOR';

/** Pinned Gemini flash model — part of the R010 cache key (D-13). */
export const GEMINI_MODEL = 'gemini-3.6-flash';

/**
 * Env-gated factory (D-15).
 *
 * - A present `apiKey` returns the real Gemini provider.
 * - An absent key returns a provider that fails closed with `AI_UNAVAILABLE`
 *   (never a hang, never a 5xx — D-16). The key is read only here, in server
 *   env, and never returned or logged (R006 / T-05-02b).
 * - The mock provider (`createMockExtractor`) remains available for tests and is
 *   unaffected by this factory.
 *
 * Note: the SDK only *warns* on a missing key and does not throw, so the gate is
 * explicit here rather than relying on the constructor.
 *
 * @param apiKey - The `GEMINI_API_KEY`, if present.
 * @returns A {@link VisionChartExtractor} (Gemini or fail-closed unavailable).
 */
export function createVisionExtractor(
  apiKey?: string,
): VisionChartExtractor {
  if (apiKey && apiKey.length > 0) {
    return createGeminiExtractor(apiKey);
  }
  return {
    extract(
      _image: FetchedImage,
      _ctx: VisionExtractionContext,
    ): Promise<VisionExtractionResult> {
      return Promise.resolve({ ok: false, reason: 'AI_UNAVAILABLE' });
    },
  };
}
