/**
 * jsdom tests for the TemuAdapter — the rawData-first ladder, strict URL
 * matcher, composed-line round trip, determinism, and current-state
 * extraction (D-01/D-02/D-03/D-04/D-06/D-07, success criterion 4).
 *
 * Fixtures replay under vitest's jsdom environment configured with
 * `runScripts: 'outside-only'` — page scripts never execute (T-04-02
 * mitigation: rawData is data, never code).
 *
 * @packageDocumentation
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TemuAdapter, isTemuGoodsUrl } from './temu.adapter.js';
import { parseRawDataScript } from './raw-data.js';
import { parseChartText, normalizeChart } from '@fit/measurements';
import type { PageContext } from '../page-context.js';

/** Read a fixture HTML file and replay it in the jsdom document body. */
function loadFixture(name: string): string {
  const here = fileURLToPath(import.meta.url);
  const fixturesDir = here.replace(/[\\/]temu[\\/]temu\.adapter\.test\.ts$/, '');
  return readFileSync(`${fixturesDir}/__fixtures__/${name}.html`, 'utf8');
}

/** Build a PageContext over a fixture, with an optional click spy. */
function makePage(html: string, url: string): { page: PageContext; click: ReturnType<typeof vi.fn> } {
  document.body.innerHTML = html;
  const click = vi.fn();
  return {
    page: {
      url,
      querySelector: <T extends Element>(selector: string) =>
        document.querySelector<T>(selector),
      querySelectorAll: <T extends Element>(selector: string) =>
        Array.from(document.querySelectorAll<T>(selector)),
      click,
    },
    click,
  };
}

describe('isTemuGoodsUrl', () => {
  it('accepts temu.com and *.temu.com goods pages with a numeric goods_id (D-06)', () => {
    expect(isTemuGoodsUrl('https://www.temu.com/goods.html?goods_id=601193517091571')).toBe(true);
    expect(isTemuGoodsUrl('https://temu.com/goods.html?goods_id=601193517091571')).toBe(true);
    expect(isTemuGoodsUrl('http://uk.temu.com/goods.html?goods_id=601193517091571')).toBe(true);
    expect(isTemuGoodsUrl('https://www.temu.com/goods.html?goods_id=601193517091571&x=1')).toBe(true);
  });

  it('rejects hosts, paths, and ids that do not match (D-06)', () => {
    expect(isTemuGoodsUrl('https://evil-temu.com/goods.html?goods_id=601193517091571')).toBe(false);
    expect(isTemuGoodsUrl('https://www.temu.com/search.html?goods_id=601193517091571')).toBe(false);
    expect(isTemuGoodsUrl('https://www.temu.com/goods.html')).toBe(false);
    expect(isTemuGoodsUrl('https://www.temu.com/goods.html?goods_id=abc')).toBe(false);
    expect(isTemuGoodsUrl('https://www.temu.com/')).toBe(false);
    expect(isTemuGoodsUrl('not a url')).toBe(false);
  });
});

describe('TemuAdapter.extractProduct — rawData primary path (D-01)', () => {
  it('extracts title/url/price/currency/externalId from store.goods', async () => {
    const html = loadFixture('synthetic-mixed-units');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091572';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.marketplace).toBe('temu');
    expect(result.title).toBe('Mixed Units Hoodie');
    expect(result.url).toBe(url);
    expect(result.externalId).toBe('601193517091572');
    expect(result.price).toBe(25.99);
    expect(result.currency).toBe('USD');
    expect(result.extractionMethod).toBe('ssr-state');
    expect(result.extractorVersion).toBe('0.1.0');
  });

  it('composes {specValue}: {sizeDesc} lines and normalizes via parseChartText→normalizeChart (Pitfall 5, Pattern 2)', async () => {
    const html = loadFixture('synthetic-mixed-units');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091572';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.rawSizeChart).toBe(
      'S(4): Bust: 41.4 inch, Length: 28.4 inch\n' +
        'M(8): Bust: 102.5 cm, Length: 72 cm\n' +
        'L(10): Bust: 42-44 inch, Length: 29 inch\n' +
        'XL(12): Bust: 110 cm, Length: 74.5 cm',
    );

    const rows = parseChartText(result.rawSizeChart ?? '');
    expect(rows).toHaveLength(4);
    const normalized = normalizeChart(rows);
    expect(normalized.sizes.length).toBeGreaterThan(0);
    expect(normalized.fail).toBe(false);
  });

  it('pins the composed-format round trip so parseChartText returns rows (Pitfall 5)', async () => {
    const lines = 'S(4): Bust: 41.4 inch, Length: 28.4 inch';
    const rows = parseChartText(lines);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sizeLabel).toBe('S(4)');
    expect(rows[0]?.rows.map((r) => r.rawLabel)).toEqual(['Bust', 'Length']);
  });

  it('populates non-empty rawAttributes with the stable store subsets (D-13, ADR-009)', async () => {
    const html = loadFixture('synthetic-mixed-units');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091572';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.rawAttributes).toBeDefined();
    const attrs = result.rawAttributes as Record<string, unknown>;
    expect(attrs).toHaveProperty('goods');
    expect(attrs).toHaveProperty('skus');
    expect(attrs).toHaveProperty('skuControl');
    expect(attrs).toHaveProperty('sizeGuide');
    expect((attrs.skus as unknown[]).length).toBe(4);
    expect((attrs.skuControl as { sizeGuideSpecKey?: string }).sizeGuideSpecKey).toBe('Size');
    // Volatile fields excluded (Pitfall 4): no serverTime anywhere.
    expect(JSON.stringify(attrs)).not.toContain('serverTime');
  });

  it('stamps extractorVersion EXTRACTOR_VERSION (D-13)', async () => {
    const html = loadFixture('synthetic-mixed-units');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091572';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.extractorVersion).toBe('0.1.0');
  });
});

describe('TemuAdapter.extractProduct — price ladder (D-01)', () => {
  it('falls back to minOnSalePrice when normalPrice is absent', async () => {
    const html = loadFixture('synthetic-incomplete-chart');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091574';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.price).toBe(12.99);
  });
});

describe('TemuAdapter.extractProduct — DOM ladder (D-02)', () => {
  it('falls back to the visible DOM chart when rawData is malformed (dom method)', async () => {
    const html = loadFixture('synthetic-malformed-chart');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091571';
    const { page, click } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.extractionMethod).toBe('dom');
    expect(result.rawSizeChart).toBe('M: Chest 40"\nL: Chest 42"');
    expect(result.title).toBe('Malformed RawData Shirt');
    // No size-guide reveal needed — the chart was visible already.
    expect(click).not.toHaveBeenCalled();
  });
});

describe('TemuAdapter.extractProduct — size-guide click reveal (D-02, Pitfall 3)', () => {
  it('clicks the Size guide trigger and re-scans the revealed hidden chart (dom-reveal)', async () => {
    const html = loadFixture('synthetic-hidden-chart');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091575';
    const { page, click } = makePage(html, url);

    // The fixture pre-renders the reveal content hidden via CSS. The click
    // spy simulates the page's React reveal by making it visible.
    click.mockImplementation(() => {
      const panel = document.querySelector<HTMLElement>('#size-guide-panel');
      if (panel) panel.style.display = 'block';
    });

    const result = await new TemuAdapter().extractProduct(page);
    expect(click).toHaveBeenCalled();
    expect(result.extractionMethod).toBe('dom-reveal');
    expect(result.rawSizeChart).toBe('S: Chest 38", Length 28"\nM: Chest 40", Length 29"');
  });
});

describe('TemuAdapter.extractProduct — image-only detection (D-04)', () => {
  it('exposes sizeChartImageUrl with extractionMethod image-chart when sizeGuide.show advertises an image', async () => {
    const html = loadFixture('synthetic-image-only-chart');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091573';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.extractionMethod).toBe('image-chart');
    expect(result.sizeChartImageUrl).toBe('https://img.temu.com/size-guide/sweater.png');
    expect(result.rawSizeChart).toBeUndefined();
  });
});

describe('TemuAdapter.extractProduct — graceful chart-hard failure (D-03)', () => {
  it('returns RawProductData with empty chart instead of throwing when no chart exists', async () => {
    const html = `
      <h1>No Chart Tee</h1>
      <script>window.rawData = ${JSON.stringify({
        store: {
          goods: { goodsId: 999, goodsName: 'No Chart Tee' },
          sku: [{ skuId: 's', specs: [{ specKey: 'Size', specValue: 'M(8)' }] }],
          skuControl: { sizeGuideSpecKey: 'Size' },
          sizeGuide: { show: 0 },
        },
      })}</script>
    `;
    const url = 'https://www.temu.com/goods.html?goods_id=999';
    const { page } = makePage(html, url);

    const result = await new TemuAdapter().extractProduct(page);
    expect(result.title).toBe('No Chart Tee');
    expect(result.rawSizeChart).toBeUndefined();
    expect(result.sizeChartImageUrl).toBeUndefined();
    // Extraction continues (D-03) — the normalize endpoint flags fail:true.
    expect(result.url).toBe(url);
  });
});

describe('TemuAdapter.extractProduct — determinism (success criterion 4)', () => {
  it('produces deep-equal RawProductData across two runs over the same fixture', async () => {
    const html = loadFixture('synthetic-mixed-units');
    const url = 'https://www.temu.com/goods.html?goods_id=601193517091572';

    const { page: p1 } = makePage(html, url);
    const { page: p2 } = makePage(html, url);

    const adapter = new TemuAdapter();
    const r1 = await adapter.extractProduct(p1);
    const r2 = await adapter.extractProduct(p2);
    expect(r1).toEqual(r2);
  });
});

describe('TemuAdapter registry dispatch', () => {
  it('dispatches to the TemuAdapter via the AdapterRegistry by canHandle(url)', async () => {
    const { createRegistry } = await import('../registry.js');
    const registry = createRegistry();
    registry.register(new TemuAdapter());

    const url = 'https://www.temu.com/goods.html?goods_id=601193517091571';
    expect(registry.canHandle(url)).toBe(true);
    expect(registry.resolve(url)).toBeInstanceOf(TemuAdapter);
    expect(registry.resolve('http://localhost:8080/product/shirt-1.html')).toBeNull();
  });
});

describe('parseRawDataScript integration', () => {
  it('parses the fixture rawData script directly', async () => {
    const html = loadFixture('synthetic-mixed-units');
    document.body.innerHTML = html;
    const parsed = parseRawDataScript({
      querySelectorAll: <T extends Element>(selector: string) =>
        Array.from(document.querySelectorAll<T>(selector)),
    } as PageContext);
    expect(parsed?.store?.goods?.goodsName).toBe('Mixed Units Hoodie');
    expect(parsed?.store?.sku).toHaveLength(4);
  });
});

describe('TemuAdapter real-fixture regression (D-08/D-09/D-10)', () => {
  /** Read a committed oracle JSON and its source HTML fixture. */
  function loadRealFixture(name: string): { html: string; oracle: Record<string, unknown> } {
    const here = fileURLToPath(import.meta.url);
    const fixturesDir = here.replace(/[\\/]temu[\\/]temu\.adapter\.test\.ts$/, '');
    const html = readFileSync(`${fixturesDir}/__fixtures__/${name}.html`, 'utf8');
    const oracle = JSON.parse(
      readFileSync(`${fixturesDir}/__fixtures__/${name}.expected.json`, 'utf8'),
    ) as Record<string, unknown>;
    return { html, oracle };
  }

  const realFixtures: Array<[string, string]> = [
    ['temu-hoodie-shirt-1', 'https://www.temu.com/goods.html?goods_id=605728379136156'],
    ['temu-polo-longsleeve-1', 'https://www.temu.com/goods.html?goods_id=601104788143414'],
    ['temu-jeans-1', 'https://www.temu.com/goods.html?goods_id=605556714661306'],
    ['temu-dress-pants-1', 'https://www.temu.com/goods.html?goods_id=601099736170778'],
  ];

  it.each(realFixtures)(
    'extracts RawProductData matching the %s oracle without touching a live Temu page (success criterion 2)',
    async (name, url) => {
      const { html, oracle } = loadRealFixture(name);
      const { page } = makePage(html, url);
      const result = await new TemuAdapter().extractProduct(page);
      expect(JSON.parse(JSON.stringify(result))).toEqual(oracle);
    },
  );

  it.each(realFixtures)(
    '%s: composed rawSizeChart normalizes to non-empty sizes (Pattern 2, Pitfall 5)',
    async (name, url) => {
      const { html, oracle } = loadRealFixture(name);
      const { page } = makePage(html, url);
      const result = await new TemuAdapter().extractProduct(page);
      const oracleChart = oracle.rawSizeChart as string | undefined;
      expect(result.rawSizeChart).toBe(oracleChart);
      if (result.rawSizeChart) {
        const rows = parseChartText(result.rawSizeChart);
        expect(rows.length).toBeGreaterThan(0);
        const normalized = normalizeChart(rows);
        expect(normalized.fail).toBe(false);
        expect(normalized.sizes.length).toBeGreaterThan(0);
      }
    },
  );

  it.each(realFixtures)(
    '%s: rawAttributes carry non-empty stable store subsets with no volatile fields (D-13, Pitfall 4)',
    async (name, url) => {
      const { html } = loadRealFixture(name);
      const { page } = makePage(html, url);
      const result = await new TemuAdapter().extractProduct(page);
      expect(result.rawAttributes).toBeDefined();
      const attrs = result.rawAttributes as {
        skus?: unknown[];
        skuControl?: { sizeGuideSpecKey?: string };
        sizeGuide?: { show?: number };
      };
      expect(attrs.skus?.length).toBeGreaterThan(0);
      expect(attrs.skuControl?.sizeGuideSpecKey).toBe('Size');
      expect(JSON.stringify(attrs)).not.toContain('serverTime');
      expect(JSON.stringify(attrs)).not.toMatch(/countdown/i);
    },
  );

  it.each(realFixtures)(
    '%s: extraction is deterministic across two runs (success criterion 4)',
    async (name, url) => {
      const { html } = loadRealFixture(name);
      const { page: p1 } = makePage(html, url);
      const { page: p2 } = makePage(html, url);
      const adapter = new TemuAdapter();
      const r1 = await adapter.extractProduct(p1);
      const r2 = await adapter.extractProduct(p2);
      expect(r1).toEqual(r2);
    },
  );
});