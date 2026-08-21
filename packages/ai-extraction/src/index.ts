/**
 * @fit/ai-extraction — Gemini vision chart extraction seam (D-04).
 *
 * Exposes the `VisionChartExtractor` provider interface, its supporting
 * types, the pinned `GEMINI_MODEL` constant, and an in-memory mock for
 * hermetic tests. The real Gemini implementation lands in 05-02.
 *
 * @packageDocumentation
 */
export { VISION_CHART_EXTRACTOR, GEMINI_MODEL } from './provider.js';
export type {
  VisionChartExtractor,
  FetchedImage,
  VisionExtractionContext,
  VisionExtractionResult,
  VisionFailReason,
} from './provider.js';
export { createMockExtractor } from './mock.js';
