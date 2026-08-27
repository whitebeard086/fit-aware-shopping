/**
 * jsdom tests for the formalized FixtureAdapter.
 *
 * Migrated from `apps/extension/entrypoints/fixture-detection.content/extract.test.ts`
 * (7 cases), adapted from the old `{title, url, sizes}` shape to the
 * `RawProductData` contract. Extra coverage proves the tracer must-haves:
 * `canHandle` URL matching and `AdapterRegistry` dispatch resolving to
 * the FixtureAdapter.
 *
 * Runs in vitest's jsdom environment configured with
 * `runScripts: 'outside-only'` (vitest.config.mts) — page scripts never
 * execute (T-04-01 mitigation).
 */
import { describe, it, expect } from 'vitest';
import { FixtureAdapter, NO_SIZE_CHART } from './fixture.adapter.js';
import { createRegistry, AdapterRegistry } from '../registry.js';
import { EXTRACTOR_VERSION } from '../types.js';
import type { PageContext } from '../page-context.js';

/** Fixture URL the vitest jsdom environment is configured with. */
const FIXTURE_URL = 'http://localhost:8080/product/shirt-1.html';

/**
 * No-op click for fixture pages — the size-guide reveal ladder (click
 * + re-scan) is exercised by the Temu adapter tests (Plan 2).
 */
const noopClick = (): Promise<void> => Promise.resolve();

/** Build a PageContext over the jsdom global document. */
function makePage(html: string): PageContext {
  document.body.innerHTML = html;
  return {
    url: window.location.href,
    querySelector: <T extends Element>(selector: string) =>
      document.querySelector<T>(selector),
    querySelectorAll: <T extends Element>(selector: string) =>
      Array.from(document.querySelectorAll<T>(selector)),
    click: noopClick,
  };
}

describe('FixtureAdapter', () => {
  it('extracts title from h1', async () => {
    const page = makePage(`
      <h1>Test Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.title).toBe('Test Shirt');
  });

  it('clamps an over-cap h1 title to exactly 256 chars (wire-cap parity, debug normalize-422-live-temu)', async () => {
    const longTitle = 'Y'.repeat(300);
    const page = makePage(`
      <h1>${longTitle}</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.title).toHaveLength(256); // at cap → passes NormalizeDto @MaxLength
  });

  it('extracts URL from page context', async () => {
    const page = makePage(`
      <h1>Test</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.url).toBe(FIXTURE_URL);
  });

  it('returns RawProductData contract fields (marketplace, extractionMethod, extractorVersion)', async () => {
    const page = makePage(`
      <h1>Test Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.marketplace).toBe('fixture');
    expect(result.extractionMethod).toBe('dom');
    expect(result.extractorVersion).toBe(EXTRACTOR_VERSION);
  });

  it('parses size chart table with single values into composed parseChartText lines', async () => {
    const page = makePage(`
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38"</td><td>28"</td></tr>
          <tr><td>M</td><td>40"</td><td>29"</td></tr>
        </tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.rawSizeChart).toBe('S: Chest 38", Length 28"\nM: Chest 40", Length 29"');
  });

  it('copies the raw size-chart table source into rawAttributes (D-13, ADR-009)', async () => {
    const page = makePage(`
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38"</td><td>28"</td></tr>
          <tr><td>M</td><td>40"</td><td>29"</td></tr>
        </tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.rawAttributes).toEqual({
      sizeChartTable: {
        headers: ['Size', 'Chest', 'Length'],
        rows: [
          ['S', '38"', '28"'],
          ['M', '40"', '29"'],
        ],
      },
    });
  });

  it('composes range values into the chart text', async () => {
    const page = makePage(`
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody>
          <tr><td>M</td><td>40-42"</td></tr>
        </tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.rawSizeChart).toBe('M: Chest 40-42"');
  });

  it('composes cm values (no inch markers) unchanged', async () => {
    const page = makePage(`
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody>
          <tr><td>M</td><td>100</td></tr>
        </tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.rawSizeChart).toBe('M: Chest 100');
  });

  it('throws a NO_SIZE_CHART diagnostic when no size chart table found', async () => {
    const page = makePage('<h1>No Chart</h1>');

    await expect(new FixtureAdapter().extractProduct(page)).rejects.toThrow(
      `No size chart found on page (${NO_SIZE_CHART})`,
    );
  });

  it('parses multiple sizes with multiple measurements', async () => {
    const page = makePage(`
      <h1>Classic Fit Cotton Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th><th>Sleeve</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38-40"</td><td>28"</td><td>17"</td><td>24"</td></tr>
          <tr><td>M</td><td>40-42"</td><td>29"</td><td>18"</td><td>25"</td></tr>
          <tr><td>L</td><td>42-44"</td><td>30"</td><td>19"</td><td>25.5"</td></tr>
          <tr><td>XL</td><td>44-47"</td><td>30.5"</td><td>18"</td><td>25.5"</td></tr>
        </tbody>
      </table>
    `);

    const result = await new FixtureAdapter().extractProduct(page);
    expect(result.title).toBe('Classic Fit Cotton Shirt');
    expect(result.rawSizeChart).toBe(
      'S: Chest 38-40", Length 28", Shoulder 17", Sleeve 24"\n' +
        'M: Chest 40-42", Length 29", Shoulder 18", Sleeve 25"\n' +
        'L: Chest 42-44", Length 30", Shoulder 19", Sleeve 25.5"\n' +
        'XL: Chest 44-47", Length 30.5", Shoulder 18", Sleeve 25.5"',
    );
  });
});

describe('FixtureAdapter.canHandle', () => {
  const adapter = new FixtureAdapter();

  it('matches fixture product URLs on localhost:8080', () => {
    expect(adapter.canHandle('http://localhost:8080/product/shirt-1.html')).toBe(true);
    expect(adapter.canHandle('http://localhost:8080/product/pants-1.html')).toBe(true);
  });

  it('rejects non-fixture URLs', () => {
    expect(adapter.canHandle('https://www.temu.com/goods.html?goods_id=601193517091571')).toBe(false);
    expect(adapter.canHandle('http://localhost:8080/')).toBe(false);
    expect(adapter.canHandle('http://localhost:3000/product/x.html')).toBe(false);
    expect(adapter.canHandle('https://localhost:8080/product/x.html')).toBe(false);
    expect(adapter.canHandle('not a url')).toBe(false);
  });
});

describe('AdapterRegistry', () => {
  it('canHandle returns true for fixture URLs and resolves to the FixtureAdapter', () => {
    const registry = createRegistry();
    expect(registry).toBeInstanceOf(AdapterRegistry);
    registry.register(new FixtureAdapter());

    expect(registry.canHandle(FIXTURE_URL)).toBe(true);
    expect(registry.resolve(FIXTURE_URL)).toBeInstanceOf(FixtureAdapter);
  });

  it('canHandle/resolve return false/null for unhandled URLs', () => {
    const registry = createRegistry();
    registry.register(new FixtureAdapter());

    expect(registry.canHandle('https://www.temu.com/goods.html?goods_id=601193517091571')).toBe(false);
    expect(registry.resolve('https://www.temu.com/goods.html?goods_id=601193517091571')).toBeNull();
  });
});