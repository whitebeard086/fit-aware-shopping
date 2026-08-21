import type { StructuredSizeRow } from '@fit/measurements';
import {
  GEMINI_MODEL,
  type FetchedImage,
  type VisionChartExtractor,
  type VisionExtractionContext,
  type VisionExtractionResult,
} from './provider.js';

/**
 * In-memory `VisionChartExtractor` for fixture regression + hermetic e2e.
 *
 * The rows are already `StructuredSizeRow`-compatible — canonical-resolvable
 * labels ('chest'/'length'), explicit `unit: 'cm'`, and a numeric `value` on
 * every row — so `normalizeChart` yields zero MISSING_UNIT diagnostics with no
 * conversion stage. Wave 1 has no `toChartInput`; the real Gemini provider
 * pre-converts its rows internally in 05-02, so the service's uniform
 * `normalizeChart(rows)` call stays valid across every provider (H-1).
 */
export function createMockExtractor(): VisionChartExtractor {
  return {
    extract(
      _image: FetchedImage,
      _ctx: VisionExtractionContext,
    ): Promise<VisionExtractionResult> {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [
            { label: 'chest', value: 100, unit: 'cm' },
            { label: 'length', value: 65, unit: 'cm' },
          ],
        },
        {
          sizeLabel: 'L',
          rows: [
            { label: 'chest', value: 104, unit: 'cm' },
            { label: 'length', value: 68, unit: 'cm' },
          ],
        },
      ];
      return Promise.resolve({ ok: true, rows, modelVersion: GEMINI_MODEL });
    },
  };
}
