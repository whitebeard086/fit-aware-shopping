/**
 * Web-specific API client factory.
 *
 * Re-exports createApiClient from @fit/api-client and provides a
 * createWebApiClient() helper pre-configured with web-specific auth
 * (localStorage tokens) and base URL.
 */
import { createApiClient } from '@fit/api-client';
import type { ApiClientConfig } from '@fit/api-client';
import { getAccessToken, clearTokens } from './auth';

export { createApiClient };
export type { ApiClientConfig };

/**
 * Creates an API client configured for the web app.
 *
 * - baseUrl: http://localhost:3000 (API server)
 * - getAccessToken: reads JWT from localStorage
 * - onUnauthorized: clears tokens and redirects to /auth
 */
export function createWebApiClient() {
  return createApiClient({
    baseUrl: 'http://localhost:3000',
    getAccessToken: async () => getAccessToken(),
    onUnauthorized: () => {
      clearTokens();
      window.location.href = '/auth';
    },
  });
}
