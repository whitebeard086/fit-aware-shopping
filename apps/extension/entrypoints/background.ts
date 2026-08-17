/**
 * Background service worker for the Check My Fit extension.
 *
 * Handles:
 * - openSidePanel: opens the Chrome side panel for the active tab
 * - setProductData: stores product data extracted by the content script
 * - getProductData: returns stored product data to the side panel
 */
import { onMessage, type ExtractedProductData } from '../lib/messaging';

let storedProductData: ExtractedProductData | null = null;

export default defineBackground(() => {
  // Listen for openSidePanel messages from content script
  onMessage('openSidePanel', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });

  // Listen for setProductData messages from content script
  onMessage('setProductData', ({ data }) => {
    storedProductData = data;
  });

  // Listen for getProductData messages from side panel
  onMessage('getProductData', () => {
    return storedProductData;
  });

  // Allow opening side panel from toolbar icon click
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
