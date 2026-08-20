/**
 * Temu embedded-state parser (isolated-world safe).
 *
 * Temu goods pages embed their product state in an inline `<script>` that
 * assigns `window.rawData = {…}`. Chrome MV3 content scripts run in an
 * isolated world — they share the DOM but cannot read page JS globals — so
 * the adapter reads the script tag's `textContent` and JSON-parses the
 * sliced payload. That same code path is byte-identical in jsdom fixture
 * replay, which is the determinism guarantee for the regression suite
 * (RESEARCH Pattern 1, Pitfall 1).
 *
 * The store-owned types live here (never leak into packages/measurements
 * or packages/fit-engine, ADR-006).
 *
 * @packageDocumentation
 */

import type { PageContext } from '../page-context.js';

/** A single spec (dimension) on a SKU, e.g. { specKey: 'Size', specValue: 'S(4)' }. */
export type TemuSpec = {
  specKey?: string;
  specValue?: string;
  specKeyId?: number;
  specValueId?: number;
};

/** A variant SKU from `store.sku[]`. */
export type TemuSku = {
  skuId?: string;
  normalPrice?: number;
  normalPriceStr?: string;
  priceStr?: string;
  isOnsale?: boolean;
  specs?: TemuSpec[];
  /** Free-text garment measurements, e.g. "Bust: 41.4 inch, Length: 28.4 inch". */
  sizeDesc?: string;
  sizeDescList?: Array<{ name?: string; content?: string }>;
  /**
   * Real Temu SKUs carry measurements here rather than a flat `sizeDesc`
   * (observed in 2026 captures): `sizeDescHoverLists[].sizeDescList[].content`
   * e.g. "Chest: 100 cm, Length: 65 cm". Kept raw for ADR-009 fidelity.
   */
  sizeDescHoverLists?: Array<{
    title?: string;
    foldShow?: boolean;
    sizeDescList?: Array<{ name?: string; content?: string }>;
  }>;
};

/** `store.goods` — the product-level record. */
export type TemuGoods = {
  goodsId?: string | number;
  goodsName?: string;
  normalPrice?: number;
  minOnSalePrice?: number;
  maxOnSalePrice?: number;
  minToMaxPriceStr?: string;
  minOnSalePriceStr?: string;
  salePriceRich?: unknown;
  goodsProperty?: unknown;
  specs?: unknown;
};

/** `store.skuControl` — declares the size dimension. */
export type TemuSkuControl = {
  sizeGuideSpecKey?: string;
  sizeGuideSpecKeyId?: number;
  defaultSelectSpec?: Array<{ specKey?: string; specValue?: string }>;
  feedbackSize?: string[];
};

/** `store.sizeGuide` — chart presence flags. */
export type TemuSizeGuide = {
  show?: number;
  jumpUrl?: string;
  /** Image-only chart URL, when the chart is a picture rather than text (D-04). */
  imageUrl?: string;
};

/**
 * The parsed `window.rawData` payload (verified key names are stable
 * across 2022→2025→2026 archived snapshots, RESEARCH).
 */
export type TemuRawData = {
  store?: {
    goods?: TemuGoods;
    sku?: TemuSku[];
    skuControl?: TemuSkuControl;
    sizeGuide?: TemuSizeGuide;
  };
};

/**
 * Locate the `window.rawData=` script in the DOM and JSON.parse its
 * sliced payload. Never evals; never touches `window.rawData`.
 *
 * @param doc - A surface exposing `querySelectorAll` (a real Document or
 *              a PageContext-shaped view over the shared DOM).
 * @returns The parsed TemuRawData, or null when no parseable script exists.
 */
export function parseRawDataScript(
  doc: Pick<PageContext, 'querySelectorAll'>,
): TemuRawData | null {
  const scripts = doc.querySelectorAll<HTMLElement>('script');
  for (const script of scripts) {
    const text = script.textContent ?? '';
    // Whitespace-tolerant marker match: `window.rawData={...}` or
    // `window.rawData = { ... }` both appear in real snapshots.
    const markerIdx = findRawDataMarker(text);
    if (markerIdx === -1) continue;
    const jsonEnd = findJsonEnd(text, markerIdx);
    if (jsonEnd === -1) continue;
    const json = text.slice(markerIdx, jsonEnd + 1);
    try {
      return JSON.parse(json) as TemuRawData;
    } catch {
      continue; // malformed script — try the next one
    }
  }
  return null;
}

/**
 * Locate the start of the rawData JSON payload after the marker, tolerating
 * optional whitespace around the `=`. Returns -1 when no marker exists.
 */
function findRawDataMarker(text: string): number {
  const match = /window\.rawData\s*=\s*/.exec(text);
  if (!match || match.index === undefined) return -1;
  return match.index + match[0].length;
}

/**
 * Track brace depth from the first `{` at `start` to find the matching `}`,
 * handling string escapes so embedded braces don't confuse the matcher.
 * Returns the index of the matching `}` or -1 if unbalanced.
 */
function findJsonEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\') { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}