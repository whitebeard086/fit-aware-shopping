import { Injectable } from '@nestjs/common';
import { chromium, type Browser, type Page } from 'playwright';
import { JSDOM } from 'jsdom';
import { TemuAdapter, type PageContext, type RawProductData } from '@fit/extraction';

/**
 * Server-side Playwright extraction entrypoint (D-02b / ADR-006).
 *
 * The TemuAdapter already consumes a framework-agnostic `PageContext`
 * (it runs against jsdom in tests), so we wrap a Playwright `Page` in a
 * `PlaywrightPageContext`:
 *   - `url`            -> `page.url()`
 *   - `querySelector` -> jsdom Document parsed from `page.content()`
 *   - `querySelectorAll` -> same jsdom Document
 *   - `click(el)`      -> real Playwright click (mapped by tag + text), then
 *                         re-parse `page.content()` so the post-click re-scan
 *                         sees the revealed chart
 *
 * Selectors stay inside `packages/extraction` (ADR-006) — this file only adapts
 * the DOM source to the adapter's contract.
 */
@Injectable()
export class PlaywrightExtraction {
  /**
   * Render `url` in headless Chromium and extract via the shared TemuAdapter.
   *
   * FINDING 4: the worker container (copied from docker/api/Dockerfile) runs as
   * root with NO non-root USER directive, so Chromium requires `--no-sandbox`;
   * `--disable-dev-shm-usage` avoids `/dev/shm` crashes on larger pages in the
   * small default Docker `/dev/shm`.
   */
  async extract(url: string, externalId?: string): Promise<RawProductData> {
    const browser: Browser = await chromium.launch({
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const page: Page = await browser.newPage();
      await page.goto(url, { waitUntil: 'networkidle' });

      // Mutable DOM snapshot: `click` re-parses after the Playwright reveal so
      // the adapter's post-click re-scan (scanVisibleDomChart) observes the
      // revealed chart. querySelector/All always read the latest snapshot.
      const ctx = {
        url: page.url(),
        doc: new JSDOM(await page.content()).window.document,
        async refresh(): Promise<void> {
          ctx.doc = new JSDOM(await page.content()).window.document;
        },
      };

      const pageContext = {
        url: ctx.url,
        querySelector: <T extends Element = Element>(selector: string): T | null =>
          ctx.doc.querySelector<T>(selector),
        querySelectorAll: <T extends Element = Element>(selector: string): T[] =>
          Array.from(ctx.doc.querySelectorAll<T>(selector)),
        click: async (el: Element): Promise<void> => {
          const text = el.textContent?.trim();
          if (text) {
            // Map the jsdom element to a Playwright text locator and perform a
            // real click; then re-read the DOM for the reveal.
            await page.click(`text=${JSON.stringify(text)}`);
          }
          await ctx.refresh();
        },
      } as PageContext;

      const adapter = new TemuAdapter();
      return adapter.extractProduct(pageContext);
    } finally {
      await browser.close();
    }
  }
}
