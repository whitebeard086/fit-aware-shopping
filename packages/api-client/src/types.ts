/**
 * Type re-exports and API-specific type definitions for @fit/api-client.
 *
 * Domain types are re-exported from @fit/types and @fit/measurements so
 * consumers can import everything they need from a single package.
 */

// Re-export domain types from @fit/types
export type { FitProfile, FitEvaluation, MeasurementEvaluation } from '@fit/types';

// Re-export measurement types from @fit/measurements
export type {
  RawSizeRow,
  RawMeasurementRow,
  StructuredSizeRow,
  NormalizedMeasurement,
  NormalizedSize,
  Diagnostic,
} from '@fit/measurements';

/**
 * Raw product data extracted from a marketplace page (docs/EXTRACTION.md) —
 * the wire shape of POST /v1/extraction/normalize. Raw strings/attributes
 * only; normalization happens in the API.
 */
export type RawProductData = {
  marketplace: string;
  externalId?: string;
  url: string;
  title?: string;
  price?: number;
  currency?: string;
  rawSizeChart?: string;
  sizeChartImageUrl?: string;
  rawAttributes?: Record<string, unknown>;
  extractionMethod: string;
  extractorVersion: string;
};

/**
 * NormalizeResult — the response of POST /v1/extraction/normalize (D-14):
 * normalized sizes + diagnostics + fail flag + extraction metadata.
 */
export type NormalizeResult = {
  sizes: import('@fit/measurements').NormalizedSize[];
  diagnostics: import('@fit/measurements').Diagnostic[];
  fail: boolean;
  extraction: {
    marketplace: string;
    externalId?: string;
    url: string;
    extractionMethod: string;
    extractorVersion: string;
    parserVersion: string;
    sizeChartImageUrl?: string;
    /** Model version that produced the result; '' for deterministic rows (D-05). */
    aiModelVersion?: string;
    /** Fraction of measurement cells with a usable value (0..1) (D-17). */
    extractionConfidence?: number;
    /** ISO timestamp set when served from cache (D-12). */
    cachedAt?: string;
  };
};

/**
 * Auth token pair returned by register/login/refresh endpoints.
 */
export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

/**
 * Product metadata in the evaluate request body.
 */
export type ProductMeta = {
  marketplace: string;
  url: string;
  title?: string;
  productId?: string;
};

/**
 * Inline fit profile for anonymous evaluate calls (XOR with fitProfileId).
 */
export type InlineProfile = {
  garmentCategory: string;
  preferredFit?: string;
  displayUnit?: 'cm' | 'in';
  measurements: {
    type: string;
    target?: number;
    min?: number;
    max?: number;
    tolerance?: number;
    weight?: number;
    required?: boolean;
    unit?: 'cm' | 'in';
  }[];
};

/**
 * The evaluate request body shape matching the API's EvaluateDto.
 * Exactly one of sizes / normalizedSizes is sent (XOR, D-12).
 */
export type EvaluateRequest = {
  fitProfileId?: string;
  profile?: InlineProfile;
  product: ProductMeta;
  sizes?: import('@fit/measurements').StructuredSizeRow[];
  normalizedSizes?: import('@fit/measurements').NormalizedSize[];
};

/**
 * Public input for the evaluate method — accepts raw or structured `sizes`,
 * OR pre-normalized `normalizedSizes` from the normalize endpoint (D-12).
 * When normalizedSizes is supplied, the rawToStructured conversion is skipped.
 */
export type EvaluateInput = {
  fitProfileId?: string;
  profile?: InlineProfile;
  product: ProductMeta;
  sizes?: import('@fit/measurements').RawSizeRow[] | import('@fit/measurements').StructuredSizeRow[];
  normalizedSizes?: import('@fit/measurements').NormalizedSize[];
};
