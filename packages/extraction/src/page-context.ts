/**
 * DOM abstraction adapters query against (ADR-006).
 *
 * Adapters never touch `document` or `window` directly — they express
 * their reads through `PageContext` so the same adapter code runs
 * against the live page (content script supplies the real document,
 * Plan 4) and against pruned fixtures replayed in jsdom. This is what
 * makes the fixture regression suite byte-identical to live extraction.
 *
 * @packageDocumentation
 */

/**
 * The minimal page surface an adapter needs.
 *
 * - `url` — the page URL the adapter matched (`canHandle`) and stamps
 *   into `RawProductData.url`.
 * - `querySelector` / `querySelectorAll` — scoped DOM reads. Generic so
 *   adapters get typed elements without framework casts.
 * - `click` — required by the Temu adapter's size-guide reveal ladder
 *   (D-02): the adapter clicks the size-guide trigger, then re-scans. The
 *   contract is `Promise<void>` so the server-side Playwright reveal (which must
 *   `await` a real browser click then re-parse the DOM) satisfies it without
 *   forking the adapter (ADR-006). Synchronous DOM contexts simply resolve
 *   immediately.
 *
 * The package is DOM-framework-agnostic: no `document`, no `window`,
 * no jsdom types leak into the contract.
 */
export type PageContext = {
  url: string;
  querySelector<T extends Element = Element>(selector: string): T | null;
  querySelectorAll<T extends Element = Element>(selector: string): T[];
  click(el: Element): Promise<void>;
};