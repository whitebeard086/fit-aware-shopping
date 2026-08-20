/**
 * Content script for marketplace product page detection (D-05/D-06).
 *
 * Activates on fixture pages (http://localhost:8080/product/*) and Temu
 * goods pages (*://*.temu.com/*). Uses createShadowRootUi for CSS
 * isolation from the page.
 *
 * EXTRACTION TIMING: Extraction runs AUTOMATICALLY when the content script
 * activates (on page load or SPA navigation to a matched URL) and on every
 * `wxt:locationchange`. It does NOT wait for the floating button click.
 * The flow is:
 * 1. Content script activates on matched page
 * 2. `registry.canHandle(location.href)` resolves the FixtureAdapter or
 *    TemuAdapter (ADR-006; selectors stay inside the adapters)
 * 3. The adapter's `extractProduct(pageContext)` runs against the real DOM
 * 4. The resulting RawProductData is sent to background via setProductData
 * 5. Floating button is mounted (presence gated only by canHandle, Q2)
 * When the user clicks the button, data is already available in background.
 *
 * The side panel's "Re-check page" action reaches this script via the
 * background's `fit:reextract` message, forcing a fresh re-extraction.
 */
import './style.css';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import FloatingButton from './FloatingButton';
import { createPageContext } from './extract';
import { sendMessage } from '../../lib/messaging';
import {
  createRegistry,
  FixtureAdapter,
  TemuAdapter,
  type RawProductData,
} from '@fit/extraction';

const registry = createRegistry();
registry.register(new FixtureAdapter());
registry.register(new TemuAdapter());

export default defineContentScript({
  matches: ['http://localhost:8080/product/*', '*://*.temu.com/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    /**
     * Extract from the current page and send the RawProductData to the
     * background. Returns the extracted data, or null when the page is not
     * handled or extraction produced no data (fixture with no size chart).
     */
    const extractAndSend = async (): Promise<RawProductData | null> => {
      const url = location.href;
      if (!registry.canHandle(url)) return null;
      const adapter = registry.resolve(url);
      if (!adapter) return null;
      try {
        const rawProductData = await adapter.extractProduct(createPageContext());
        await sendMessage('setProductData', rawProductData);
        return rawProductData;
      } catch (err) {
        if (!(err instanceof Error && err.message.includes('No size chart'))) {
          // Expected on fixture pages without a size-chart table; the button
          // still renders (Q2: presence gated only by canHandle).
          console.warn('[fit-extension] Extraction error:', err);
        }
        return null;
      }
    };

    // Keep the floating button in sync with registry.canHandle so it never
    // appears on unsupported Temu pages (homepage, search, etc.).
    let ui: Awaited<ReturnType<typeof createShadowRootUi>> | null = null;
    const ensureButton = async () => {
      const handled = registry.canHandle(location.href);
      if (handled && !ui) {
        const instance = await createShadowRootUi(ctx, {
          name: 'fit-check-button',
          position: 'overlay',
          anchor: 'body',
          onMount: (container) => {
            const wrapper = document.createElement('div');
            container.append(wrapper);
            const root = ReactDOM.createRoot(wrapper);
            root.render(<FloatingButton />);
            return root;
          },
          onRemove: (root) => {
            root?.unmount();
          },
        });
        instance.mount();
        ui = instance;
      } else if (!handled && ui) {
        ui.remove();
        ui = null;
      }
    };

    const run = async () => {
      await extractAndSend();
      await ensureButton();
    };

    // Extract on activation.
    await run();

    // Re-extract on SPA navigation (Temu is an SPA — client-side navigation
    // between products changes rawData without a reload).
    ctx.addEventListener(window, 'wxt:locationchange', () => {
      void run();
    });

    // Re-extract on demand (side panel "Re-check page" action).
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'fit:reextract') {
        extractAndSend().then((data) => sendResponse(data));
        return true; // async sendResponse
      }
    });
  },
});