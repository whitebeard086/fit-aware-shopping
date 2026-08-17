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
  sizes: EvaluateInput['sizes'],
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
      // Always convert to StructuredSizeRow[] before sending on the wire.
      const sizes: StructuredSizeRow[] = isRawSizeRow(params.sizes)
        ? rawToStructured(params.sizes)
        : (params.sizes as StructuredSizeRow[]);

      const body: EvaluateRequest = {
        fitProfileId: params.fitProfileId,
        profile: params.profile,
        product: params.product,
        sizes,
      };

      return request<FitEvaluation>('/v1/fit/evaluate', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
  };
}
