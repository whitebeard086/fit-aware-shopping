/**
 * Auth endpoint methods for the API client.
 *
 * Maps to AuthController routes:
 * - POST /v1/auth/register → {email, password} → AuthTokens
 * - POST /v1/auth/login → {email, password} → AuthTokens
 * - POST /v1/auth/refresh → {refreshToken} → AuthTokens
 */
import type { AuthTokens } from './types.js';

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

export function createAuthEndpoints(request: RequestFn) {
  return {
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
}
