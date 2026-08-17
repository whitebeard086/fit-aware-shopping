/**
 * Core fetch wrapper and client factory for @fit/api-client.
 *
 * The `createApiClient` factory returns an object with typed endpoint methods
 * for all Phase 2 API endpoints. Auth headers are injected automatically when
 * a token is available; omitted for anonymous calls.
 */
import { ApiError } from './errors.js';
import type { AuthTokens, EvaluateInput, EvaluateRequest } from './types.js';
import type { FitProfile, FitEvaluation } from '@fit/types';
import type { StructuredSizeRow } from '@fit/measurements';
import { rawToStructured } from './convert.js';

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
type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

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
        const body = await res.json();
        code = body.code ?? code;
        message = body.message ?? message;
      } catch {
        // Body is not JSON — use defaults
      }
      throw new ApiError(code, message);
    }

    return res.json() as Promise<T>;
  };
}

/**
 * Checks whether a sizes array is RawSizeRow[] (has `rows` with RawMeasurementRow shape)
 * vs StructuredSizeRow[]. RawSizeRow rows have no minUnit/maxUnit fields.
 */
function isRawSizeRow(
  sizes: EvaluateInput['sizes'],
): sizes is import('@fit/measurements').RawSizeRow[] {
  if (sizes.length === 0) return false;
  const firstRow = sizes[0];
  if (!firstRow.rows || firstRow.rows.length === 0) return false;
  // StructuredSizeRow rows have minUnit/maxUnit fields; RawSizeRow rows do not.
  // If the first measurement row has minUnit or maxUnit, it's already structured.
  const firstMeasurement = firstRow.rows[0] as Record<string, unknown>;
  return !('minUnit' in firstMeasurement) && !('maxUnit' in firstMeasurement);
}

/**
 * Creates an API client with typed methods for all Phase 2 endpoints.
 */
export function createApiClient(config: ApiClientConfig) {
  const request = createRequest(config);

  // --- Auth endpoints ---
  const auth = {
    register(email: string, password: string): Promise<AuthTokens> {
      return request<AuthTokens>('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    },

    login(email: string, password: string): Promise<AuthTokens> {
      return request<AuthTokens>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    },

    refresh(refreshToken: string): Promise<AuthTokens> {
      return request<AuthTokens>('/v1/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    },
  };

  // --- Fit profile endpoints ---
  const fitProfiles = {
    listProfiles(): Promise<FitProfile[]> {
      return request<FitProfile[]>('/v1/fit-profiles');
    },

    getProfile(id: string): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`);
    },

    createProfile(data: Omit<FitProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<FitProfile> {
      return request<FitProfile>('/v1/fit-profiles', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },

    updateProfile(id: string, data: Partial<FitProfile>): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    },

    deleteProfile(id: string): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`, {
        method: 'DELETE',
      });
    },
  };

  // --- Fit evaluation endpoints ---
  const fit = {
    evaluate(params: EvaluateInput): Promise<FitEvaluation> {
      // Always convert to StructuredSizeRow[] before sending on the wire.
      // This ensures the wire format always matches StructuredSizeRowDto[]
      // that the API expects.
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

  return {
    ...auth,
    ...fitProfiles,
    ...fit,
  };
}
