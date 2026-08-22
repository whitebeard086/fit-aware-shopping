/**
 * Vision -> chart conversion (review cycle-1 H-1).
 *
 * Converts validated {@link SizeRowDto}s into `StructuredSizeRow[]` ready for
 * the unchanged `normalizeChart` (`@fit/measurements`). Mirrors the deterministic
 * parser's discipline: units come ONLY from explicit evidence, never inferred
 * (PROJECT "[Persistence]" constraint / R009).
 *
 * Rules:
 * - Range parsing: when `min`/`max` are absent but `rawValue` matches a range,
 *   parse the two numbers into `min`/`max`. Never round or alter digits.
 * - Single numeric `rawValue` fills `value` only when the numeric field is absent.
 * - Unit policy (NO silent inference): per-row unit = row-level `unit` (if
 *   present), else `chartUnit` when provided (chart-stated evidence, not
 *   inferred from marketplace/category), else `undefined`.
 * - A row left unit-undefined flows into `normalizeChart` unchanged, which drops
 *   it with a MISSING_UNIT diagnostic — fail-closed, visible, never defaulted.
 *
 * @packageDocumentation
 */
import type { StructuredSizeRow } from '@fit/measurements';
import type { SizeRowDto } from './validate.js';

/** Matches a range like "45-47", "45 – 47", "45—47" (no midpoint collapse). */
const RANGE_RE = /^(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)$/;
/** Matches a bare single number (the rest of the string is whitespace). */
const SINGLE_RE = /^\s*(\d+(?:\.\d+)?)\s*$/;

/**
 * Convert validated vision rows into {@link StructuredSizeRow}s.
 *
 * @param rows - Validated {@link SizeRowDto}s from {@link validateVisionPayload}.
 * @param chartUnit - Optional chart-declared unit (chart-stated evidence only).
 * @returns Structured rows with verbatim `rawValue`/`rawLabel`, parsed numerics,
 *   and a resolved `unit` (row-level > chart-declared > undefined).
 */
export function toChartInput(
  rows: SizeRowDto[],
  chartUnit?: 'cm' | 'in',
): StructuredSizeRow[] {
  return rows.map((size) => ({
    sizeLabel: size.sizeLabel,
    rows: size.rows.map((m) => {
      let value = m.value;
      let min = m.min;
      let max = m.max;

      // Range/value parsing from rawValue ONLY when the model didn't already
      // supply the numeric fields — we never override a model-supplied value and
      // we never invent one that contradicts the verbatim anchor.
      if (min === undefined && max === undefined) {
        if (m.rawValue !== undefined) {
          const rangeMatch = RANGE_RE.exec(m.rawValue);
          if (rangeMatch) {
            min = Number(rangeMatch[1]);
            max = Number(rangeMatch[2]);
          } else if (value === undefined) {
            const singleMatch = SINGLE_RE.exec(m.rawValue);
            if (singleMatch) {
              value = Number(singleMatch[1]);
            }
          }
        }
      }

      // Unit evidence policy (no silent inference):
      // row-level unit > chart-declared chartUnit > undefined.
      const resolvedUnit = m.unit ?? chartUnit;

      return {
        label: m.label,
        rawLabel: m.label,
        rawValue: m.rawValue,
        value,
        min,
        max,
        unit: resolvedUnit,
      };
    }),
  }));
}
