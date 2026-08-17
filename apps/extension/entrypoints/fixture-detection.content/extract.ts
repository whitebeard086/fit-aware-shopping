/**
 * DOM extraction for fixture product pages.
 *
 * Reads the #size-chart table from the page DOM and returns
 * structured product data (title, URL, size rows with measurements).
 *
 * This runs in the content script context on matched fixture pages.
 */
import type { RawSizeRow, RawMeasurementRow } from '@fit/measurements';

/**
 * Extracts product data from a fixture product page.
 *
 * Reads the page title from h1, the URL from window.location,
 * and parses the #size-chart table into RawSizeRow[].
 *
 * @returns Product title, URL, and parsed size chart data.
 * @throws If no size chart table is found on the page.
 */
export function extractProductFromFixture(): {
  title: string;
  url: string;
  sizes: RawSizeRow[];
} {
  const title = document.querySelector('h1')?.textContent?.trim() ?? '';
  const url = window.location.href;

  const table = document.querySelector('table#size-chart');
  if (!table) {
    throw new Error('No size chart found on page');
  }

  // Parse headers from thead, skip first "Size" column
  const headers = Array.from(table.querySelectorAll('thead th'))
    .slice(1)
    .map((th) => th.textContent?.trim() ?? '');

  // Parse each tbody row into a RawSizeRow
  const sizes: RawSizeRow[] = Array.from(table.querySelectorAll('tbody tr')).map(
    (row) => {
      const cells = Array.from(row.querySelectorAll('td'));
      const sizeLabel = cells[0]?.textContent?.trim() ?? '';

      const rows: RawMeasurementRow[] = cells.slice(1).map((cell, i) => {
        const raw = cell.textContent?.trim() ?? '';
        const rangeMatch = raw.match(/^([\d.]+)-([\d.]+)/);
        const valueMatch = raw.match(/^([\d.]+)/);
        const hasInches = raw.includes('"') || raw.includes('\u2033');

        return {
          label: headers[i] ?? `measurement_${i}`,
          rawLabel: headers[i],
          rawValue: raw,
          ...(rangeMatch
            ? { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]) }
            : valueMatch
              ? { value: parseFloat(valueMatch[1]) }
              : {}),
          unit: hasInches ? 'in' : 'cm',
        };
      });

      return { sizeLabel, rows };
    },
  );

  return { title, url, sizes };
}
