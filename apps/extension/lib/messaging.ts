/**
 * Typed message protocols for extension communication.
 *
 * Uses @webext-core/messaging defineExtensionMessaging for type-safe messaging
 * between content scripts, background service worker, and side panel.
 */
import { defineExtensionMessaging } from '@webext-core/messaging';
import type { RawSizeRow } from '@fit/measurements';

/**
 * Product data extracted from a fixture page by the content script.
 */
export interface ExtractedProductData {
  title: string;
  url: string;
  sizes: RawSizeRow[];
}

/**
 * Payload for AUTH_STATE_CHANGED messages.
 * Emitted by background when auth state changes (login/logout/refresh).
 */
export interface AuthStateChangedPayload {
  /** Whether the user is currently signed in (has tokens). */
  isAuthenticated: boolean;
  /** The user's email if signed in, null otherwise. */
  email: string | null;
}

/**
 * Protocol map defining all extension messages.
 *
 * - openSidePanel: content script → background (opens Chrome side panel)
 * - setProductData: content script → background (stores extracted product data)
 * - getProductData: side panel → background (retrieves stored product data)
 * - refreshToken: side panel → background (refreshes JWT via API, returns new tokens)
 * - logout: side panel → background (clears tokens from session storage)
 * - authStateChanged: background → side panel (notifies auth state change)
 */
interface ProtocolMap {
  openSidePanel: () => void;
  setProductData: (data: ExtractedProductData) => void;
  getProductData: () => ExtractedProductData | null;
  refreshToken: (data: { refreshToken: string }) => {
    accessToken: string;
    refreshToken: string;
  };
  logout: () => void;
  authStateChanged: (data: AuthStateChangedPayload) => void;
}

const { sendMessage, onMessage } = defineExtensionMessaging<ProtocolMap>();

export { sendMessage, onMessage };
