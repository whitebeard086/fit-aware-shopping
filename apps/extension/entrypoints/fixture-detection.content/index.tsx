/**
 * Content script for fixture product page detection.
 *
 * Activates on http://localhost:8080/product/* pages.
 * Uses createShadowRootUi for CSS isolation from the page.
 *
 * EXTRACTION TIMING: Extraction runs AUTOMATICALLY when the content script
 * activates (on page load or SPA navigation to a matched URL). It does NOT
 * wait for the floating button click. The flow is:
 * 1. Content script activates on matched page
 * 2. extractProductFromFixture() reads the DOM immediately
 * 3. Extracted data is sent to background via setProductData
 * 4. Floating button is mounted
 * When the user clicks the button, data is already available in background.
 */
import './style.css';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import FloatingButton from './FloatingButton';
import { extractProductFromFixture } from './extract';
import { sendMessage } from '../../lib/messaging';

export default defineContentScript({
  matches: ['http://localhost:8080/product/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    // Extract product data AUTOMATICALLY on page activation (not on button click)
    try {
      const productData = extractProductFromFixture();
      await sendMessage('setProductData', {
        title: productData.title,
        url: productData.url,
        sizes: productData.sizes,
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('No size chart')) {
        // Expected — no size chart on this page, button will still render
      } else {
        console.warn('[fit-extension] Extraction error:', err);
      }
    }

    // Mount the floating button UI in shadow DOM
    const ui = await createShadowRootUi(ctx, {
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
    ui.mount();
  },
});
