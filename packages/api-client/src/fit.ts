/**
 * Fit evaluation endpoint methods for the API client.
 *
 * Maps to FitController route:
 * - POST /v1/fit/evaluate → FitEvaluation (returns 200, not 201)
 *
 * The evaluate method accepts RawSizeRow[] or StructuredSizeRow[] via
 * EvaluateInput. Before sending, it always converts to StructuredSizeRow[]
 * via rawToStructured to ensure the wire format matches StructuredSizeRowDto[]
 * that the API expects.
 */
import type { FitEvaluation } from '@fit/types';
import type { StructuredSizeRow } from '@fit/measurements';
import type { EvaluateInput, EvaluateRequest } from './types.js';
import { rawToStructured } from './convert.js';

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

/**
 * Checks whether a sizes array is RawSizeRow[] vs StructuredSizeRow[].
 * RawSizeRow measurement rows lack minUnit/maxUnit fields.
 */
function isRawSizeRow(
  sizes: import('@fit/measurements').RawSizeRow[] | import('@fit/measurements').StructuredSizeRow[],
): sizes is import('@fit/measurements').RawSizeRow[] {
  if (sizes.length === 0) return false;
  const firstRow = sizes[0];
  if (!firstRow.rows || firstRow.rows.length === 0) return false;
  const firstMeasurement = firstRow.rows[0] as Record<string, unknown>;
  return !('minUnit' in firstMeasurement) && !('maxUnit' in firstMeasurement);
}

export function createFitEndpoints(request: RequestFn) {
  return {
    evaluate(params: EvaluateInput): Promise<FitEvaluation> {
      // D-12: when pre-normalized sizes are supplied, skip the raw→structured
      // conversion and pass normalizedSizes straight through.
      const body: EvaluateRequest = {
        fitProfileId: params.fitProfileId,
        profile: params.profile,
        product: params.product,
      };

      if (params.normalizedSizes) {
        body.normalizedSizes = params.normalizedSizes;
      } else {
        const rawSizes = params.sizes!; // D-12 XOR: normalizedSizes absent => sizes present
        const sizes: StructuredSizeRow[] = isRawSizeRow(rawSizes)
          ? rawToStructured(rawSizes)
          : (rawSizes as StructuredSizeRow[]);
        body.sizes = sizes;
      }

      return request<FitEvaluation>('/v1/fit/evaluate', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
  };
}
