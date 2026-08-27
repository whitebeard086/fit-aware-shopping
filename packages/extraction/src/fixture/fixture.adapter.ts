/**
 * FixtureAdapter — the Phase 3 fixture extraction, formalized as a
 * marketplace adapter (D-05).
 *
 * Reads the `h1` title and the `#size-chart` table from the page DOM
 * and returns `RawProductData` in `parseChartText` line format so the
 * normalize endpoint (Plan 3) parses it unchanged. The raw fixture
 * source (header + cell text, D-13/ADR-009) is copied verbatim into
 * `rawAttributes` for the raw-input hash (R010) and audit trail.
 *
 * `canHandle` keeps the Phase 3 fixture host working — the demo stays
 * intact (D-05 "demo stays intact").
 *
 * @packageDocumentation
 */

import { EXTRACTOR_VERSION, type MarketplaceExtractor, type RawProductData } from '../types.js';
import type { PageContext } from '../page-context.js';
import { WIRE_CAPS, clampWireString } from '../wire-caps.js';

/** Marketplace identifier for local fixture pages. */
export const FIXTURE_MARKETPLACE = 'fixture' as const;

/** Extraction method marker for visible-DOM reads. */
export const EXTRACTION_METHOD_DOM = 'dom' as const;

/**
 * Diagnostic code emitted when the fixture page has no `#size-chart`
 * table — the chart is the hard requirement (D-03).
 */
export const NO_SIZE_CHART = 'NO_SIZE_CHART';

/** Host the fixture adapter matches: the Phase 3 fixture server. */
const FIXTURE_HOST = 'localhost';
const FIXTURE_PORT = '8080';
const FIXTURE_PATH_PREFIX = '/product/';

/**
 * Formalized fixture extraction (D-05: existing fixture extraction
 * becomes a formal adapter).
 */
export class FixtureAdapter implements MarketplaceExtractor {
  /**
   * Matches `http://localhost:8080/product/*` — the Phase 3 fixture
   * host (docker/fixture/html served by nginx on :8080).
   */
  canHandle(url: string): boolean {
    try {
      const parsed = new URL(url);
      return (
        parsed.protocol === 'http:' &&
        parsed.hostname === FIXTURE_HOST &&
        parsed.port === FIXTURE_PORT &&
        parsed.pathname.startsWith(FIXTURE_PATH_PREFIX)
      );
    } catch {
      return false;
    }
  }

  /**
   * Extract product data from a fixture page.
   *
   * Reads the title from `h1`, the URL from `page.url`, and composes
   * the `#size-chart` table into `parseChartText`-format lines
   * (`S: Chest 38", Length 28"`). The table's header + row cells are
   * copied verbatim into `rawAttributes.sizeChartTable` (D-13).
   *
   * @throws Error with the `NO_SIZE_CHART` diagnostic code when the
   *         size-chart table is absent — the chart is a hard
   *         requirement (D-03), never silently empty data.
   */
  async extractProduct(page: PageContext): Promise<RawProductData> {
    const title = page.querySelector<HTMLElement>('h1')?.textContent?.trim() ?? '';
    const url = page.url;

    const table = page.querySelector<HTMLTableElement>('table#size-chart');
    if (!table) {
      throw new Error(`No size chart found on page (${NO_SIZE_CHART})`);
    }

    // Raw source copy (D-13, ADR-009): header + row cells verbatim.
    const headers = Array.from(table.querySelectorAll('thead th')).map(
      (th) => th.textContent?.trim() ?? '',
    );
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((td) => td.textContent?.trim() ?? ''),
    );

    // Composed lines in parseChartText format: `sizeLabel: Label value, ...`
    // e.g. `S: Chest 38-40", Length 28", Shoulder 17", Sleeve 24"`
    const measurementHeaders = headers.slice(1);
    const rawSizeChart = rows
      .map((cells) => {
        const [sizeLabel, ...measurementCells] = cells;
        const entries = measurementCells
          .map((cell, i) => `${measurementHeaders[i] ?? `measurement_${i}`} ${cell}`)
          .join(', ');
        return `${sizeLabel}: ${entries}`;
      })
      .join('\n');

    return {
      marketplace: FIXTURE_MARKETPLACE,
      url,
      // Wire-cap clamping (parity with TemuAdapter, debug
      // normalize-422-live-temu): emitted strings must fit the normalize
      // endpoint's NormalizeDto caps or the API hard-rejects with 422.
      title: clampWireString(title, WIRE_CAPS.title),
      rawSizeChart: clampWireString(rawSizeChart, WIRE_CAPS.rawSizeChart),
      rawAttributes: {
        sizeChartTable: { headers, rows },
      },
      extractionMethod: EXTRACTION_METHOD_DOM,
      extractorVersion: EXTRACTOR_VERSION,
    };
  }
}