/**
 * TemuAdapter — deterministic extraction of Temu goods pages (D-01..D-07).
 *
 * Extraction ladder (RESEARCH Pattern 1 + 2):
 *   1. rawData-first (D-01): parse the `window.rawData=` script text from
 *      the shared DOM (isolated-world safe, never eval), compose
 *      `"{specValue}: {sizeDesc}"` lines for the size dimension and feed
 *      the existing `parseChartText` line format unchanged.
 *   2. Visible-DOM fallback (D-02): when rawData is absent or lacks size
 *      text, scan the rendered DOM for a chart structure.
 *   3. Size-guide click reveal (D-02): click the 'Size guide' trigger and
 *      re-scan (extractionMethod 'dom-reveal').
 *   4. Image-only detection (D-04): when `store.sizeGuide.show === 1` and
 *      no text chart exists, expose `sizeChartImageUrl` +
 *      extractionMethod 'image-chart' (no screenshot/LLM work).
 *
 * Graceful chart-hard failure (D-03): a missing chart never throws — the
 * adapter returns RawProductData with an empty rawSizeChart and lets the
 * normalize endpoint (Plan 3) flag `fail: true`.
 *
 * `rawAttributes` carries only the stable store subsets (goods
 * goodsProperty/specs, sku[], skuControl, sizeGuide) — volatile fields
 * like serverTime/marketing text are excluded (Pitfall 4, D-13) so the
 * R010 raw-input hash and ADR-009 audit trail are deterministic.
 *
 * @packageDocumentation
 */

import { EXTRACTOR_VERSION, type MarketplaceExtractor, type RawProductData } from '../types.js';
import type { PageContext } from '../page-context.js';
import { WIRE_CAPS, clampWireString, fitWireUrl } from '../wire-caps.js';
import { EXTRACTION_METHOD_DOM } from '../fixture/fixture.adapter.js';
import { parseRawDataScript, type TemuRawData, type TemuSku } from './raw-data.js';

/** Marketplace identifier for Temu pages. */
export const TEMU_MARKETPLACE = 'temu' as const;

/** Extraction method markers (D-01/D-02/D-04). */
export const EXTRACTION_METHOD_SSR_STATE = 'ssr-state' as const;
export const EXTRACTION_METHOD_DOM_REVEAL = 'dom-reveal' as const;
export const EXTRACTION_METHOD_IMAGE_CHART = 'image-chart' as const;

/** Diagnostic code for a missing price (D-03 — extraction continues). */
export const PRICE_MISSING = 'PRICE_MISSING';

/** Diagnostic code for a missing size chart (D-03 — chart-hard, non-fatal here). */
export const SIZE_CHART_MISSING = 'SIZE_CHART_MISSING';

/**
 * Whether a size-chart image URL is usable on the wire (D-04). Live CDN
 * image URLs can exceed the normalize endpoint's @MaxLength(512); an
 * over-cap URL is treated as "no image chart advertised" so the extraction
 * ladder continues (DOM/reveal fallbacks, then chart-hard fail:true per
 * D-03) instead of emitting a payload the API would hard-reject with 422.
 */
function usableImageUrl(url: string | undefined): string | undefined {
  if (!url || url.length > WIRE_CAPS.url) return undefined;
  return url;
}

/** PageContext selector for the visible-DOM size chart (table or div grid). */
const CHART_SELECTOR = 'table, [class*="sizeGuide"], [class*="size-guide"]';

/**
 * Extract the numeric goods_id from either real-world Temu goods URL
 * shape, or undefined when the URL is not a goods page.
 *
 * Accepted shapes (host must be `temu.com` / `*.temu.com`, D-06):
 *  1. Canonical query form — `/goods.html?...&goods_id=<digits>` (an
 *     optional `.html` suffix on the value is tolerated; Temu share links
 *     carry it, e.g. `goods_id=601098512413021.html`). Locale-prefixed
 *     paths (`/ca/goods.html`) are accepted too.
 *  2. Path form — `<slug>-g-<digits>.html`, optionally behind locale
 *     segments. This is what live Temu navigation lands on (2026
 *     captures: `/ca/tote-bag-g-601101223241730.html`,
 *     `/do/camiseta--g-605923531679265.html`).
 */
export function extractTemuGoodsId(raw: string): string | undefined {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host !== 'temu.com' && !host.endsWith('.temu.com')) return undefined;

    // Canonical query form.
    if (/\/goods\.html$/i.test(u.pathname)) {
      const goodsId = u.searchParams.get('goods_id');
      const m = /^(\d+)(?:\.html)?$/i.exec(goodsId ?? '');
      if (m) return m[1];
    }

    // Path form (live navigation): <slug>-g-<id>[.html].
    const pm = /-g-(\d+)(?:\.html)?$/i.exec(u.pathname);
    if (pm) return pm[1];

    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Strict Temu goods-page URL matcher (D-06). True when the URL carries a
 * Temu goods id in either the canonical query form or the live path form.
 */
export function isTemuGoodsUrl(raw: string): boolean {
  return extractTemuGoodsId(raw) !== undefined;
}

/**
 * Resolve the free-text measurement string for a SKU.
 *
 * Real Temu SKUs (2026 captures) carry measurements in
 * `sizeDescHoverLists[].sizeDescList[].content` rather than a flat
 * `sizeDesc` — probe-verified: 0 of 48 SKUs had `sizeDesc`, all had
 * `sizeDescHoverLists`. Fall back through the older `sizeDesc` /
 * `sizeDescList[].content` shapes so synthetic and legacy fixtures keep
 * working. Returns '' when the SKU has no measurement text.
 */
function skuMeasurementText(sku: TemuSku): string {
  const direct = sku.sizeDesc?.trim();
  if (direct) return direct;

  for (const list of sku.sizeDescHoverLists ?? []) {
    for (const item of list.sizeDescList ?? []) {
      const content = item.content?.trim();
      if (content) return content;
    }
  }

  for (const item of sku.sizeDescList ?? []) {
    const content = item.content?.trim();
    if (content) return content;
  }

  return '';
}

/**
 * Compose `"{specValue}: {sizeDesc}"` chart lines from the SKUs whose
 * specs match the size dimension (RESEARCH Pattern 2, Pitfall 5).
 *
 * Dedupes by size label — a garment with N colors × M sizes produces M
 * unique `{size}: {measurements}` lines, not N×M duplicates (the first
 * color's measurement for a given size wins; identical sizes across
 * colors carry the same measurements on Temu).
 *
 * @returns The composed lines joined by `\n`, or '' when no usable SKUs.
 */
function composeSizeChart(
  rawData: TemuRawData,
): { chartText: string; sizeChartImageUrl?: string } {
  const store = rawData.store;
  const skus = store?.sku ?? [];
  const sizeKey = store?.skuControl?.sizeGuideSpecKey;

  const bySize = new Map<string, string>();
  for (const sku of skus) {
    const sizeSpec = (sku.specs ?? []).find(
      (spec) => sizeKey && spec.specKey === sizeKey,
    );
    const sizeLabel = sizeSpec?.specValue?.trim();
    if (!sizeLabel) continue;
    const measurements = skuMeasurementText(sku);
    if (!measurements) continue;
    if (!bySize.has(sizeLabel)) {
      bySize.set(sizeLabel, measurements);
    }
  }

  const lines = [...bySize.entries()].map(
    ([sizeLabel, measurements]) => `${sizeLabel}: ${measurements}`,
  );

  // Image-only detection (D-04): sizeGuide.show === 1 with no text chart.
  if (lines.length === 0 && store?.sizeGuide?.show === 1) {
    const imageUrl = usableImageUrl(findSizeGuideImageUrl(rawData));
    if (imageUrl) {
      return { chartText: '', sizeChartImageUrl: imageUrl };
    }
  }

  return { chartText: lines.join('\n') };
}

/**
 * Derive a size-chart image URL from the rawData payload (D-04). Temu
 * exposes the image chart under `store.sizeGuide` or the SKU sizeDescList
 * content. Returns undefined when no image is advertised.
 */
function findSizeGuideImageUrl(rawData: TemuRawData): string | undefined {
  const store = rawData.store;
  const sizeGuide = store?.sizeGuide;
  if (typeof sizeGuide?.imageUrl === 'string' && sizeGuide.imageUrl) {
    return sizeGuide.imageUrl;
  }
  // Some snapshots carry the chart image on the first SKU's sizeDescList.
  for (const sku of store?.sku ?? []) {
    const content = sku.sizeDescList?.find(
      (item) => item.content && /\.(png|jpe?g|webp)/i.test(item.content),
    )?.content;
    if (content) return content;
  }
  return undefined;
}

/**
 * Scan the visible DOM for a rendered size chart after a potential
 * size-guide click reveal. Returns composed parseChartText lines, or ''.
 */
function scanVisibleDomChart(page: PageContext): string {
  const container = page.querySelector<HTMLElement>(CHART_SELECTOR);
  if (!container || !isVisible(container)) return '';

  // Table path: header cells + row cells, mirroring the fixture adapter.
  const table = container.closest('table') ?? container.querySelector('table');
  if (table && isVisible(table)) {
    const headers = Array.from(table.querySelectorAll('thead th')).map(
      (th) => th.textContent?.trim() ?? '',
    );
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((td) => td.textContent?.trim() ?? ''),
    );
    const measurementHeaders = headers.slice(1);
    const lines = rows
      .map((cells) => {
        const [sizeLabel, ...measurementCells] = cells;
        if (!sizeLabel) return '';
        const entries = measurementCells
          .map((cell, i) => `${measurementHeaders[i] ?? `measurement_${i}`} ${cell}`)
          .join(', ');
        return `${sizeLabel}: ${entries}`;
      })
      .filter((line) => line.length > 0);
    return lines.join('\n');
  }

  // Div-grid path: rows of cells like `[class*="row"] > [class*="cell"]`.
  const cells = Array.from(container.querySelectorAll('[class*="row"] > [class*="cell"]'));
  if (cells.length > 0) {
    const lines = cells
      .map((cell) => cell.textContent?.trim() ?? '')
      .filter((text) => text.length > 0);
    return lines.join('\n');
  }

  return '';
}

/**
 * Whether an element is rendered (not `hidden` and not `display: none`).
 * Walks ancestors so a chart inside a hidden reveal panel counts as
 * not-yet-visible — the initial DOM ladder pass stays honest (D-02).
 *
 * In live DOM (browser), uses `window.getComputedStyle` to detect CSS-class-based
 * hiding (`display: none`, `visibility: hidden`). Falls back to inline style
 * checks for jsdom/fixture environments.
 */
function isVisible(el: Element): boolean {
  let current: Element | null = el;
  while (current) {
    if (current.hasAttribute('hidden')) return false;
    const htmlEl = current as HTMLElement;
    if (htmlEl.style?.display === 'none') return false;
    // Live DOM: check computed style when available
    if (typeof window !== 'undefined' && window.getComputedStyle) {
      const computed = window.getComputedStyle(htmlEl);
      if (computed.display === 'none' || computed.visibility === 'hidden') return false;
    }
    current = current.parentElement;
  }
  return true;
}

/**
 * Temu marketplace adapter.
 */
export class TemuAdapter implements MarketplaceExtractor {
  /**
   * Match Temu goods pages only (D-06).
   */
  canHandle(url: string): boolean {
    return isTemuGoodsUrl(url);
  }

  /**
   * Extract raw product data from a Temu goods page.
   *
   * Never throws for missing chart/title/price (D-03) — extraction
   * continues with diagnostics, and the normalize endpoint (Plan 3)
   * flags the chart-hard outcome. Reads only the shared DOM via
   * PageContext (isolated-world safe, fixture/live parity).
   */
  async extractProduct(page: PageContext): Promise<RawProductData> {
    const url = page.url;
    const rawData = parseRawDataScript(page);

    // Title (D-01): rawData goodsName first, h1 fallback.
    const title =
      rawData?.store?.goods?.goodsName?.trim() || page.querySelector<HTMLElement>('h1')?.textContent?.trim();

    // Price (D-01): normalPrice cents → dollars, minOnSalePrice fallback, priceStr last resort.
    const goods = rawData?.store?.goods;
    let price: number | undefined;
    let currency: string | undefined;
    const normalPrice = goods?.normalPrice;
    const minOnSalePrice = goods?.minOnSalePrice;
    if (typeof normalPrice === 'number' && normalPrice > 0) {
      price = normalPrice / 100;
      currency = 'USD';
    } else if (typeof minOnSalePrice === 'number' && minOnSalePrice > 0) {
      price = minOnSalePrice / 100;
      currency = 'USD';
    } else if (typeof goods?.minOnSalePriceStr === 'string') {
      const parsed = Number.parseFloat(goods.minOnSalePriceStr.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) {
        price = parsed;
        currency = 'USD';
      }
    }
    if (price === undefined) {
      // PRICE_MISSING: price field omitted from result — normalize endpoint treats as advisory (D-03).
    }

    // Size chart ladder (D-02): rawData composed lines → DOM → click reveal → image.
    const composed = rawData ? composeSizeChart(rawData) : { chartText: '' };
    let chartText = composed.chartText;
    let sizeChartImageUrl = composed.sizeChartImageUrl;
    // D-04: image-only charts detected in the rawData pass keep the
    // 'image-chart' marker (no screenshot/LLM work in Phase 4).
    let extractionMethod: RawProductData['extractionMethod'] = sizeChartImageUrl
      ? EXTRACTION_METHOD_IMAGE_CHART
      : EXTRACTION_METHOD_SSR_STATE;

    if (!chartText && !sizeChartImageUrl) {
      // rawData absent or no chart info — visible DOM first (D-02).
      const domChart = scanVisibleDomChart(page);
      if (domChart) {
        chartText = domChart;
        extractionMethod = EXTRACTION_METHOD_DOM;
      }
    }

    if (!chartText && !sizeChartImageUrl) {
      // Size-guide click reveal (D-02): find the 'Size guide' trigger and
      // re-scan. The hidden-chart fixture pre-renders the revealed content
      // (RESEARCH Pitfall 3) so the post-click re-scan finds it.
      const sizeGuideTrigger = findSizeGuideTrigger(page);
      if (sizeGuideTrigger) {
        // `click` is `Promise<void>` (ADR-006): await the reveal so the
        // post-click re-scan sees the revealed chart even when the click is a
        // real async Playwright click (server-side path).
        await page.click(sizeGuideTrigger);
        const revealed = scanVisibleDomChart(page);
        if (revealed) {
          chartText = revealed;
          extractionMethod = EXTRACTION_METHOD_DOM_REVEAL;
        }
      }
    }

    if (!chartText && !sizeChartImageUrl && rawData?.store?.sizeGuide?.show === 1) {
      // Image-only detection (D-04) — no screenshot/LLM work in Phase 4.
      const imageUrl = usableImageUrl(findSizeGuideImageUrl(rawData));
      if (imageUrl) {
        sizeChartImageUrl = imageUrl;
        extractionMethod = EXTRACTION_METHOD_IMAGE_CHART;
      }
    }

    if (!chartText && !sizeChartImageUrl) {
      // SIZE_CHART_MISSING: chart field omitted — normalize endpoint flags fail:true (D-03).
    }

    // rawAttributes (D-13, ADR-009): stable store subsets only, volatile
    // fields excluded (Pitfall 4) so the R010 raw-input hash is deterministic.
    const rawAttributes = rawData
      ? {
          goods: {
            goodsProperty: goods?.goodsProperty,
            specs: goods?.specs,
          },
          skus: rawData.store?.sku ?? [],
          skuControl: {
            sizeGuideSpecKey: rawData.store?.skuControl?.sizeGuideSpecKey,
            defaultSelectSpec: rawData.store?.skuControl?.defaultSelectSpec,
          },
          sizeGuide: {
            show: rawData.store?.sizeGuide?.show,
          },
        }
      : undefined;

    // Wire-cap clamping (debug normalize-422-live-temu): live page strings
    // are untrusted and can exceed the normalize endpoint's ASVS V5 payload
    // caps (T-04-05..07). Over-cap title/url/rawSizeChart previously reached
    // the API's ValidationPipe and hard-failed with 422 VALIDATION_FAILED
    // before the engine ran. Clamp here so every emitted payload fits.
    const externalId = clampWireString(extractTemuGoodsId(url) ?? '', WIRE_CAPS.externalId);
    const wireUrl = fitWireUrl(url, WIRE_CAPS.url, () =>
      // Identity-preserving canonical form when tracking-heavy hrefs exceed
      // the url cap (matches the captured-fixture URL shape).
      externalId ? `https://www.temu.com/goods.html?goods_id=${externalId}` : undefined,
    );

    const result: RawProductData = {
      marketplace: TEMU_MARKETPLACE,
      externalId: externalId || undefined,
      url: wireUrl,
      extractionMethod,
      extractorVersion: EXTRACTOR_VERSION,
    };
    if (title) result.title = clampWireString(title, WIRE_CAPS.title);
    if (price !== undefined) {
      result.price = price;
      result.currency = currency ? clampWireString(currency, WIRE_CAPS.currency) : currency;
    }
    if (chartText) result.rawSizeChart = clampWireString(chartText, WIRE_CAPS.rawSizeChart);
    if (sizeChartImageUrl) result.sizeChartImageUrl = sizeChartImageUrl;
    if (rawAttributes) result.rawAttributes = rawAttributes;

    return result;
  }
}

/**
 * Locate the 'Size guide' trigger element — a div whose textContent is
 * 'Size guide' (RESEARCH Temu Page-Structure Findings).
 */
function findSizeGuideTrigger(page: PageContext): HTMLElement | null {
  const candidates = page.querySelectorAll<HTMLElement>('div');
  for (const el of candidates) {
    const text = el.textContent?.trim() ?? '';
    if (text === 'Size guide' || text === 'Size Guide') return el;
  }
  return null;
}