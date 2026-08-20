/**
 * @fit/api-client — typed HTTP client for the Fit-Aware Shopping API.
 *
 * Both the browser extension and web app call all Phase 2 API endpoints
 * exclusively through this package (D-08). No consumer calls fetch directly.
 */

// Core
export { createApiClient } from './client.js';
export type { ApiClientConfig } from './client.js';

// Errors
export { ApiError, API_ERROR_CODES } from './errors.js';

// Conversion
export { rawToStructured } from './convert.js';

// Types
export type {
  AuthTokens,
  ProductMeta,
  InlineProfile,
  EvaluateRequest,
  EvaluateInput,
  RawProductData,
  NormalizeResult,
} from './types.js';

// Re-export domain types for consumer convenience
export type { FitProfile, FitEvaluation, MeasurementEvaluation } from '@fit/types';
export type {
  RawSizeRow,
  RawMeasurementRow,
  StructuredSizeRow,
  NormalizedMeasurement,
  NormalizedSize,
  Diagnostic,
} from '@fit/measurements';
