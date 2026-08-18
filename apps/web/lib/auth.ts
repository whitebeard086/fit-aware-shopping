/**
 * JWT storage helpers for the web app.
 *
 * Uses browser localStorage (synchronous reads, unlike the extension's
 * async chrome.storage.session). Tokens are stored under well-known keys
 * and cleared on sign-out or 401 response.
 *
 * Threat model T-03-11: V1 localhost-only — no remote attackers can access
 * localStorage. Phase 7 hardening evaluates httpOnly cookies.
 */

const ACCESS_TOKEN_KEY = 'fit_access_token';
const REFRESH_TOKEN_KEY = 'fit_refresh_token';

export function setTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function isAuthenticated(): boolean {
  const token = getAccessToken();
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const CLOCK_SKEW_SECONDS = 30;
    return payload.exp * 1000 > Date.now() - CLOCK_SKEW_SECONDS * 1000;
  } catch {
    return false;
  }
}
