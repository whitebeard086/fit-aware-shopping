/**
 * Unit tests for the Temu rawData script parser (isolated-world safe).
 *
 * Covers the JSON.parse-of-sliced-payload path (never eval, never
 * window.rawData), malformed-script skipping, and store subset
 * extraction — the foundation the TemuAdapter ladder builds on (D-01).
 *
 * @packageDocumentation
 */
import { describe, it, expect } from 'vitest';
import { parseRawDataScript, type TemuRawData } from './raw-data.js';
import type { PageContext } from '../page-context.js';

/** Build a PageContext whose document body carries the given scripts. */
function pageWithScripts(scripts: string[]): PageContext {
  document.body.innerHTML = scripts.join('\n');
  return {
    url: 'https://www.temu.com/goods.html?goods_id=601193517091571',
    querySelector: <T extends Element>(selector: string) =>
      document.querySelector<T>(selector),
    querySelectorAll: <T extends Element>(selector: string) =>
      Array.from(document.querySelectorAll<T>(selector)),
    click: () => Promise.resolve(),
  };
}

/** A minimal valid rawData payload for parser assertions. */
const VALID_RAW_DATA: TemuRawData = {
  store: {
    goods: { goodsId: 601193517091571, goodsName: 'Hoodie Shirt' },
    sku: [
      {
        skuId: 'sku-1',
        specs: [
          { specKey: 'Color', specValue: 'Light Grey' },
          { specKey: 'Size', specValue: 'S(4)' },
        ],
        sizeDesc: 'Bust: 41.4 inch, Length: 28.4 inch',
      },
    ],
    skuControl: { sizeGuideSpecKey: 'Size', defaultSelectSpec: [] },
    sizeGuide: { show: 1 },
  },
};

describe('parseRawDataScript', () => {
  it('parses window.rawData from a script tag textContent (never window global)', () => {
    const json = JSON.stringify(VALID_RAW_DATA);
    const page = pageWithScripts([`<script>window.__SSR__=1;</script>`, `<script>window.rawData=${json}</script>`]);

    const parsed = parseRawDataScript(page);
    expect(parsed).not.toBeNull();
    expect(parsed?.store?.goods?.goodsId).toBe(601193517091571);
    expect(parsed?.store?.goods?.goodsName).toBe('Hoodie Shirt');
    expect(parsed?.store?.sku?.[0]?.sizeDesc).toBe('Bust: 41.4 inch, Length: 28.4 inch');
  });

  it('returns null when no window.rawData script exists', () => {
    const page = pageWithScripts([
      `<script>window.__SSR__=1;</script>`,
      `<script>window.foo={a:1};</script>`,
    ]);
    expect(parseRawDataScript(page)).toBeNull();
  });

  it('skips a malformed rawData script and tries the next', () => {
    const json = JSON.stringify(VALID_RAW_DATA);
    const page = pageWithScripts([
      `<script>window.rawData={ store: { goods: { goodsName: "broken</script>`,
      `<script>window.rawData=${json}</script>`,
    ]);

    const parsed = parseRawDataScript(page);
    expect(parsed?.store?.goods?.goodsName).toBe('Hoodie Shirt');
  });

  it('returns null when every rawData script is malformed', () => {
    const page = pageWithScripts([
      `<script>window.rawData={ store: { goods: { goodsName: "broken</script>`,
    ]);
    expect(parseRawDataScript(page)).toBeNull();
  });

  it('extracts the stable store subsets the adapter reads (goods/sku/skuControl/sizeGuide)', () => {
    const json = JSON.stringify(VALID_RAW_DATA);
    const page = pageWithScripts([`<script>window.rawData=${json}</script>`]);

    const parsed = parseRawDataScript(page);
    expect(parsed?.store?.sku).toHaveLength(1);
    expect(parsed?.store?.skuControl?.sizeGuideSpecKey).toBe('Size');
    expect(parsed?.store?.sizeGuide?.show).toBe(1);
  });
});