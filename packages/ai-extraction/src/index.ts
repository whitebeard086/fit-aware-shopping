/**
 * @fit/ai-extraction — Gemini vision chart extraction seam (D-04).
 *
 * Exposes the `VisionChartExtractor` provider interface, the env-gated factory,
 * the real Gemini implementation, the strict JSON-schema contract, the
 * double-validation layer, the vision->chart conversion, the capped image fetch,
 * the vision diagnostics, and an in-memory mock for hermetic tests.
 *
 * @packageDocumentation
 */
export {
  VISION_CHART_EXTRACTOR,
  GEMINI_MODEL,
  createVisionExtractor,
} from './provider.js';
export type {
  VisionChartExtractor,
  FetchedImage,
  VisionExtractionContext,
  VisionExtractionResult,
  VisionFailReason,
} from './provider.js';

export { createGeminiExtractor, extractWithRetry } from './gemini.js';
export { visionChartJsonSchema } from './vision-schema.js';
export type { ChartUnit } from './vision-schema.js';
export {
  validateVisionPayload,
  VisionChartDto,
  SizeRowDto,
  MeasurementRowDto,
} from './validate.js';
export { toChartInput } from './to-chart-input.js';
export {
  fetchImageCapped,
  ImageFetchError,
  DEFAULT_IMAGE_CAP_BYTES,
  DEFAULT_IMAGE_TIMEOUT_MS,
} from './image-fetch.js';
export {
  VISION_DIAGNOSTICS,
  visionDiagnostic,
} from './diagnostics.js';
export { createMockExtractor } from './mock.js';
