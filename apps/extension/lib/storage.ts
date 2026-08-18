/**
 * JWT session storage and API configuration helpers.
 *
 * Uses wxt/storage defineItem API:
 * - 'session:' prefix → chrome.storage.session (in-memory, cleared on browser close per D-09)
 * - 'local:' prefix → chrome.storage.local (persistent across browser restarts)
 *
 * Tokens are NEVER written to disk — only to in-memory session storage.
 */
import { storage } from 'wxt/utils/storage';

/** Access token stored in chrome.storage.session (in-memory). */
const accessTokenItem = storage.defineItem<string>('session:accessToken');

/** Refresh token stored in chrome.storage.session (in-memory). */
const refreshTokenItem = storage.defineItem<string>('session:refreshToken');

/** API base URL stored in chrome.storage.local (persistent, configurable via options page). */
const apiBaseUrlItem = storage.defineItem<string>('local:apiBaseUrl', {
  fallback: 'http://localhost:3000',
});

/**
 * Store both JWT tokens in session storage after login/register/refresh.
 */
export async function setTokens(access: string, refresh: string): Promise<void> {
  await accessTokenItem.setValue(access);
  await refreshTokenItem.setValue(refresh);
}

/**
 * Read the current access token, or null if not signed in.
 */
export async function getAccessToken(): Promise<string | null> {
  return (await accessTokenItem.getValue()) ?? null;
}

/**
 * Read the current refresh token, or null if not signed in.
 */
export async function getRefreshToken(): Promise<string | null> {
  return (await refreshTokenItem.getValue()) ?? null;
}

/**
 * Remove both tokens from session storage (sign out).
 */
export async function clearTokens(): Promise<void> {
  await accessTokenItem.removeValue();
  await refreshTokenItem.removeValue();
}

/**
 * Read the API base URL from local storage. Defaults to http://localhost:3000.
 */
export async function getApiBaseUrl(): Promise<string> {
  return (await apiBaseUrlItem.getValue()) ?? 'http://localhost:3000';
}

/**
 * Set the API base URL in local storage (persistent).
 */
export async function setApiBaseUrl(url: string): Promise<void> {
  await apiBaseUrlItem.setValue(url);
}
