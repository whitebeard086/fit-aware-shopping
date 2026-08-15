/**
 * Core types for measurement normalization.
 *
 * Transcribed from `docs/DATA_MODEL.md` and `docs/EXTRACTION.md`.
 * These shapes define the structured raw input contract (D-11),
 * the normalized output contract, and diagnostics for ambiguous rows (D-12/D-13).
 *
 * @packageDocumentation
 */

import type { MeasurementType } from '@fit/types';

/**
 * Version identifier for the chart parser.
 *
 * Distinct from `ENGINE_VERSION` in @fit/types — separate versioning
 * prevents confusion when debugging parser-vs-engine regressions.
 */
export const PARSER_VERSION = '1.0.0' as const;

/**
 * A single raw measurement row from seller chart data.
 *
 * This is the per-measurement entry within a size — one dimension
 * (e.g. "Bust", "Length") with its raw value and optional unit.
 */
export type RawMeasurementRow = {
  /** Canonical or raw label for this measurement dimension. */
  label: string;
  /** Single value (when not a range). */
  value?: number;
  /** Minimum of a range (e.g. "45-47" → min=45). */
  min?: number;
  /** Maximum of a range (e.g. "45-47" → max=47). */
  max?: number;
  /** Source unit as ingested: 'cm' or 'in', or undefined if absent. */
  unit?: 'cm' | 'in';
  /** Original label text from the seller chart, for audit/debugging. */
  rawLabel?: string;
  /** Original value text from the seller chart, for audit/debugging. */
  rawValue?: string;
};

/**
 * A raw size entry from seller chart data.
 *
 * Groups multiple measurement rows under a single size label
 * (e.g. "XL" with bust, length, shoulder measurements).
 */
export type RawSizeRow = {
  /** Size label as written by the seller (e.g. "XL", "L", "10"). */
  sizeLabel: string;
  /** Measurement rows for this size. */
  rows: RawMeasurementRow[];
};

/**
 * A structured size row output from the parser.
 *
 * The parser (D-11 second path) converts free-form chart text into
 * this structured format, which then feeds into `normalizeChart`.
 */
export type StructuredSizeRow = {
  /** Size label parsed from the chart text. */
  sizeLabel: string;
  /** Measurement rows for this size, with parsed label/value/unit. */
  rows: {
    /** Measurement label as written by the seller. */
    label: string;
    /** Single value (when not a range). */
    value?: number;
    /** Minimum of a range. */
    min?: number;
    /** Maximum of a range. */
    max?: number;
    /** Source unit as parsed: 'cm', 'in', or undefined if absent. */
    unit?: 'cm' | 'in';
    /** Per-bound unit for min (when different from max — mixed-unit range). */
    minUnit?: 'cm' | 'in';
    /** Per-bound unit for max (when different from min — mixed-unit range). */
    maxUnit?: 'cm' | 'in';
    /** Original label text from the chart. */
    rawLabel?: string;
    /** Original value text from the chart. */
    rawValue?: string;
  }[];
};

/**
 * A single normalized measurement in canonical cm.
 *
 * `unit` is always `'cm'` — conversion to the canonical unit happens
 * at ingestion (docs/DATA_MODEL.md "Units"). `sourceUnit` and `raw*`
 * fields preserve the original seller data for audit and reprocessing
 * (ADR-009).
 *
 * **Do NOT overload `SizeMeasurement.unit` from @fit/types.**
 * That type's `unit` field is documented as the source unit as ingested;
 * this type's `unit` is always the canonical unit.
 */
export type NormalizedMeasurement = {
  /** The canonical measurement dimension (chest, shoulder, etc.). */
  type: MeasurementType;
  /** Always 'cm' — the canonical unit. */
  unit: 'cm';
  /** Single normalized value in cm. */
  value?: number;
  /** Minimum of a range, normalized to cm. */
  min?: number;
  /** Maximum of a range, normalized to cm. */
  max?: number;
  /** The source unit before conversion ('cm' or 'in'). */
  sourceUnit: 'cm' | 'in';
  /** Original label from the seller chart. */
  rawLabel?: string;
  /** Original value from the seller chart. */
  rawValue?: string;
};

/**
 * A normalized size with its measurements and any per-row diagnostics.
 */
export type NormalizedSize = {
  /** Size label as written by the seller. */
  label: string;
  /** Normalized measurements for this size. */
  measurements: NormalizedMeasurement[];
  /** Diagnostics specific to rows within this size that were rejected. */
  sizeDiagnostics?: Diagnostic[];
};

/**
 * A diagnostic entry describing a problem with a specific row or value.
 *
 * Callers decide how to handle diagnostics — rejected rows are excluded
 * from normalization output while sibling rows continue (D-12/D-13).
 */
export type Diagnostic = {
  /** Machine-readable diagnostic code (e.g. 'UNKNOWN_LABEL'). */
  code: string;
  /** Severity level: 'info', 'warning', or 'error'. */
  severity: 'info' | 'warning' | 'error';
  /** Human-readable description of the diagnostic. */
  message: string;
  /** Optional reference to the row that triggered this diagnostic. */
  rowRef?: string;
};

/**
 * Result of `normalizeChart` — normalized sizes plus diagnostics
 * and a fail flag indicating whether any sizes were usable (D-13).
 */
export type NormalizeResult = {
  /** Successfully normalized sizes. Empty when fail is true. */
  sizes: NormalizedSize[];
  /** All diagnostics collected during normalization. */
  diagnostics: Diagnostic[];
  /** True when zero sizes could be normalized (nothing usable). */
  fail: boolean;
};
