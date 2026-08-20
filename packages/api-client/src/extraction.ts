/**
 * Extraction endpoint methods for the API client.
 *
 * Maps to ExtractionController route:
 * - POST /v1/extraction/normalize → NormalizeResult (200, D-11/D-14)
 *
 * The extension calls this with RawProductData from a marketplace adapter to
 * get normalized sizes + diagnostics + extraction metadata before evaluating.
 */
import type { NormalizeResult, RawProductData } from './types.js';

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

export function createExtractionEndpoints(request: RequestFn) {
  return {
    normalize(rawProductData: RawProductData): Promise<NormalizeResult> {
      return request<NormalizeResult>('/v1/extraction/normalize', {
        method: 'POST',
        body: JSON.stringify(rawProductData),
      });
    },
  };
}
