/**
 * Worker mapping spec (Wave 0, Plan 06-01).
 *
 * Proves the server-side extraction mapping end-to-end WITHOUT a live browser:
 * the production `PlaywrightExtraction` builds a `PageContext` from a real
 * Playwright `Page`'s `page.content()`; this spec builds the identical
 * `PageContext` contract from a JSDOM document parsed from the saved Temu
 * fixture (`docker/fixture/html/product/temu-goods.html`). Same adapter code,
 * same selectors (ADR-006), so the TemuAdapter→RawProductData→NormalizeDto
 * mapping is fully exercised. The only difference is the DOM source (jsdom vs
 * Chromium) — the `click(el)` contract (`Promise<void>`) is honored identically,
 * with the click simulating the reveal the real Playwright click triggers.
 *
 * The real-Chromium execution path (`pnpm exec playwright install chromium`
 * + `PlaywrightExtraction.extract`) is covered by the 06-03 4-service compose
 * e2e; it is intentionally not run here (no browser binary / network in the
 * unit environment).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { TemuAdapter, type PageContext } from '@fit/extraction';
import { buildNormalizeDto } from './normalize-mapper';
import { NormalizeDto } from '@fit/extraction-core';
import { validate } from 'class-validator';

const FIXTURE = fileURLToPath(
  new URL('../../../../docker/fixture/html/product/temu-goods.html', import.meta.url),
);

const TEMU_URL = 'https://www.temu.com/goods.html?goods_id=601193517091575';

describe('Worker PlaywrightPageContext mapping (06-01)', () => {
  let html: string;

  beforeAll(() => {
    html = readFileSync(FIXTURE, 'utf8');
  });

  /** Build a jsdom-backed PageContext mirroring PlaywrightExtraction's contract. */
  function makePageContext(): { page: PageContext; click: () => Promise<void> } {
    const dom = new JSDOM(html);
    const doc = dom.window.document;
    const click = async (): Promise<void> => {
      // Simulate the real Playwright click revealing the hidden chart panel.
      const panel = doc.querySelector<HTMLElement>('#size-guide-panel');
      if (panel) panel.style.display = 'block';
    };
    const page: PageContext = {
      url: TEMU_URL,
      querySelector: <T extends Element>(selector: string): T | null =>
        doc.querySelector<T>(selector),
      querySelectorAll: <T extends Element>(selector: string): T[] =>
        Array.from(doc.querySelectorAll<T>(selector)),
      click,
    };
    return { page, click };
  }

  it('TemuAdapter over the saved fixture yields a RawProductData whose extractionMethod is NormalizeDto-allowed (D-02b / ADR-006)', async () => {
    const { page } = makePageContext();
    const raw = await new TemuAdapter().extractProduct(page);

    expect(raw.marketplace).toBe('temu');
    expect(raw.url).toBe(TEMU_URL);
    expect(raw.externalId).toBe('601193517091575');
    // The click-reveal ladder should have produced a chart.
    expect(raw.rawSizeChart).toBeDefined();
    expect(['ssr-state', 'dom', 'dom-reveal', 'image-chart']).toContain(
      raw.extractionMethod,
    );
  });

  it('buildNormalizeDto(raw) yields a NormalizeDto that passes class-validator (review finding 3)', async () => {
    const { page } = makePageContext();
    const raw = await new TemuAdapter().extractProduct(page);
    const dto: NormalizeDto = buildNormalizeDto(raw);

    // extractionMethod coerced to a NormalizeDto-allowed value.
    expect(dto.extractionMethod).toBe(raw.extractionMethod);
    expect(['ssr-state', 'dom', 'dom-reveal', 'image-chart']).toContain(
      dto.extractionMethod,
    );

    const errors = await validate(dto, { forbidUnknownValues: false });
    expect(errors).toHaveLength(0);
  });
});
