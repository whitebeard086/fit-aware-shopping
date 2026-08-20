/**
 * Core fetch wrapper and client factory for @fit/api-client.
 *
 * The `createApiClient` factory returns an object with typed endpoint methods
 * for all Phase 2 API endpoints. Auth headers are injected automatically when
 * a token is available; omitted for anonymous calls.
 *
 * Endpoint methods are composed from separate modules (auth, fit-profiles, fit)
 * — each receives the internal `request` function.
 */
import { ApiError } from './errors.js';
import { createAuthEndpoints } from './auth.js';
import { createFitProfileEndpoints } from './fit-profiles.js';
import { createFitEndpoints } from './fit.js';
import { createExtractionEndpoints } from './extraction.js';

/**
 * Configuration for the API client.
 */
export type ApiClientConfig = {
  /** Base URL of the API (e.g. 'http://localhost:3000'). */
  baseUrl: string;
  /** Returns the current access token, or null for anonymous calls. */
  getAccessToken: () => Promise<string | null>;
  /** Called when a 401 response is received — typically triggers token refresh or logout. */
  onUnauthorized?: () => void;
};

/**
 * Internal request function type passed to endpoint modules.
 */
export type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

/**
 * Creates the core request wrapper that handles auth headers, error parsing,
 * and 401 detection.
 */
function createRequest(config: ApiClientConfig): RequestFn {
  return async <T>(path: string, init?: RequestInit): Promise<T> => {
    const token = await config.getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (res.status === 401) {
      config.onUnauthorized?.();
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }

    if (!res.ok) {
      let code = 'UNKNOWN';
      let message = res.statusText;
      try {
        const body = (await res.json()) as Record<string, string | undefined>;
        code = body.code ?? code;
        message = body.message ?? message;
      } catch {
        // Body is not JSON — use defaults
      }
      throw new ApiError(code, message);
    }

    // Handle empty response bodies (e.g., 204 No Content)
    if (res.status === 204 || res.headers.get('Content-Length') === '0') {
      return undefined as T;
    }
    return res.json() as Promise<T>;
  };
}

/**
 * Creates an API client with typed methods for all Phase 2 endpoints.
 * Composed from auth, fit-profiles, and fit endpoint modules.
 */
export function createApiClient(config: ApiClientConfig) {
  const request = createRequest(config);

  return {
    ...createAuthEndpoints(request),
    ...createFitProfileEndpoints(request),
    ...createFitEndpoints(request),
    ...createExtractionEndpoints(request),
  };
}
