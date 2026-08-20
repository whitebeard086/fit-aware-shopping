/**
 * Background service worker for the Check My Fit extension.
 *
 * Handles:
 * - openSidePanel: opens the Chrome side panel for the active tab
 * - setProductData: stores product data extracted by the content script
 * - getProductData: returns stored product data to the side panel
 * - recheckPage: asks the active tab's content script to re-extract,
 *   stores the fresh data, and returns it to the side panel
 * - refreshToken: refreshes JWT tokens via the API and stores new tokens
 * - logout: clears JWT tokens from session storage
 */
import { onMessage, type ExtractedProductData } from '../lib/messaging';
import { setTokens, clearTokens, getApiBaseUrl } from '../lib/storage';
import { createApiClient } from '@fit/api-client';
import { storage } from 'wxt/utils/storage';

/**
 * Product data persisted to chrome.storage.session so it survives
 * service worker restarts (Chrome kills inactive SWs after ~30s).
 */
const productDataItem = storage.defineItem<ExtractedProductData | null>('session:productData', {
  fallback: null,
});

export default defineBackground(() => {
  // Listen for openSidePanel messages from content script
  onMessage('openSidePanel', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });

  // Listen for setProductData messages from content script
  onMessage('setProductData', async ({ data }) => {
    await productDataItem.setValue(data);
  });

  // Listen for getProductData messages from side panel
  onMessage('getProductData', async () => {
    return await productDataItem.getValue();
  });

  // Listen for recheckPage messages from side panel (Re-check page action).
  // Forwards to the active tab's content script to force a fresh
  // re-extraction, stores the fresh data, and returns it to the panel.
  onMessage('recheckPage', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return await productDataItem.getValue();

    try {
      const fresh = await chrome.tabs.sendMessage(tab.id, { type: 'fit:reextract' });
      if (fresh && typeof fresh === 'object') {
        await productDataItem.setValue(fresh as ExtractedProductData);
        return fresh as ExtractedProductData;
      }
    } catch {
      // Content script not ready/responded — fall back to stored data.
    }
    return await productDataItem.getValue();
  });

  // Listen for refreshToken messages from side panel.
  // Creates a temporary api-client to call the refresh endpoint,
  // stores new tokens in chrome.storage.session, and returns them.
  onMessage('refreshToken', async ({ data }) => {
    const baseUrl = await getApiBaseUrl();

    const client = createApiClient({
      baseUrl,
      // No-op getAccessToken — refresh endpoint is @Public()
      getAccessToken: async () => null,
    });

    try {
      const tokens = await client.refresh(data.refreshToken);
      await setTokens(tokens.accessToken, tokens.refreshToken);
      return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
    } catch {
      // Refresh failed — clear tokens so the side panel logs the user out
      await clearTokens();
      throw new Error('Token refresh failed');
    }
  });

  // Listen for logout messages from side panel.
  // Clears tokens from chrome.storage.session.
  onMessage('logout', async () => {
    await clearTokens();
  });

  // Allow opening side panel from toolbar icon click
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
