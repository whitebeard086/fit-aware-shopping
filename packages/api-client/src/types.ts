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
} from '@fit/measurements';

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
 * Sizes are always StructuredSizeRow[] on the wire.
 */
export type EvaluateRequest = {
  fitProfileId?: string;
  profile?: InlineProfile;
  product: ProductMeta;
  sizes: import('@fit/measurements').StructuredSizeRow[];
};

/**
 * Public input for the evaluate method — accepts either RawSizeRow[] or
 * StructuredSizeRow[]. The conversion to StructuredSizeRow[] happens internally.
 */
export type EvaluateInput = {
  fitProfileId?: string;
  profile?: InlineProfile;
  product: ProductMeta;
  sizes: import('@fit/measurements').RawSizeRow[] | import('@fit/measurements').StructuredSizeRow[];
};
