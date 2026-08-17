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
 * Protocol map defining all extension messages.
 *
 * - openSidePanel: content script → background (opens Chrome side panel)
 * - setProductData: content script → background (stores extracted product data)
 * - getProductData: side panel → background (retrieves stored product data)
 */
interface ProtocolMap {
  openSidePanel: () => void;
  setProductData: (data: ExtractedProductData) => void;
  getProductData: () => ExtractedProductData | null;
}

const { sendMessage, onMessage } = defineExtensionMessaging<ProtocolMap>();

export { sendMessage, onMessage };
