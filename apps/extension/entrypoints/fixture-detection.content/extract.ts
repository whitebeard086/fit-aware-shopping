/**
 * DOM PageContext wrapper for the content script (ADR-006).
 *
 * The actual extraction logic lives in `packages/extraction` (the
 * FixtureAdapter / TemuAdapter). This module only builds the `PageContext`
 * abstraction over the live page's `document` so adapters run against the
 * real DOM exactly as they run against jsdom-replayed fixtures.
 *
 * Never reads page JS globals: the Temu adapter reads the `window.rawData=`
 * script tag's `textContent` from the shared DOM (isolated-world safe) and
 * never evals page scripts.
 */
import type { PageContext } from '@fit/extraction';

/**
 * Build a PageContext backed by the live page's document.
 */
export function createPageContext(): PageContext {
  return {
    url: window.location.href,
    querySelector: <T extends Element = Element>(selector: string): T | null =>
      document.querySelector(selector) as T | null,
    querySelectorAll: <T extends Element = Element>(selector: string): T[] =>
      Array.from(document.querySelectorAll(selector)) as T[],
    click: async (el) => {
      // Reveal the size-guide trigger before clicking (D-02): scroll into
      // view then dispatch the click, mirroring a real user gesture.
      // Optional call — jsdom test environments lack scrollIntoView.
      // `Promise<void>` matches the PageContext contract so the server-side
      // Playwright reveal path can `await` a real browser click (ADR-006).
      el.scrollIntoView?.({ block: 'center' });
      (el as HTMLElement).click();
    },
  };
}