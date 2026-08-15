/**
 * Chart normalization — converts structured raw rows to canonical cm measurements.
 *
 * The core normalization pipeline per D-11/D-12/D-13:
 * - Per-row: label lookup, unit handling, range/value conversion
 * - Per-size: collect normalized measurements, collect diagnostics
 * - Per-chart: collect all diagnostics, compute fail flag
 *
 * Ambiguous rows are rejected individually (D-12) — other rows in the
 * chart still normalize. Raw source values are always retained (ADR-009).
 *
 * @packageDocumentation
 */

import type {
  StructuredSizeRow,
  NormalizedMeasurement,
  NormalizedSize,
  Diagnostic,
  NormalizeResult,
} from './types.js';
import { toCm, round2 } from './convert.js';
import { resolveLabel } from './labels.js';
import {
  UNKNOWN_LABEL,
  MISSING_UNIT,
  MIXED_UNIT_RANGE,
  NON_POSITIVE_VALUE,
  MIN_GT_MAX,
  UNPARSEABLE_VALUE,
  EMPTY_CHART,
  errorDiagnostic,
} from './diagnostics.js';

/**
 * Normalize a chart of structured rows into canonical cm measurements.
 *
 * Per row, per measurement:
 * 1. Label lookup (null → UNKNOWN_LABEL diagnostic, skip row measurement)
 * 2. Unit handling ('in' → toCm then round2; 'cm' → round2 passthrough)
 * 3. Range rows: convert min and max separately
 * 4. Single-value rows: convert value
 *
 * Ranges with mixed units (min 'in', max 'cm') → MIXED_UNIT_RANGE error.
 * Non-positive values → NON_POSITIVE_VALUE error.
 * Min > max after normalization → MIN_GT_MAX error.
 * Missing unit → MISSING_UNIT error.
 *
 * @param rows - Structured size rows from the parser or adapter.
 * @returns Normalized sizes, diagnostics, and a fail flag (D-13).
 * @throws TypeError if `rows` is not an array (programmer error).
 */
export function normalizeChart(rows: StructuredSizeRow[]): NormalizeResult {
  // Programmer error: non-array/null input throws TypeError
  if (!Array.isArray(rows)) {
    throw new TypeError(
      'normalizeChart: expected an array of StructuredSizeRow, got non-array',
    );
  }

  // Empty chart → fail true + EMPTY_CHART diagnostic
  if (rows.length === 0) {
    return {
      sizes: [],
      diagnostics: [errorDiagnostic(EMPTY_CHART, 'Empty chart input')],
      fail: true,
    };
  }

  const allDiagnostics: Diagnostic[] = [];
  const normalizedSizes: NormalizedSize[] = [];

  for (const row of rows) {
    const measurements: NormalizedMeasurement[] = [];
    const sizeDiagnostics: Diagnostic[] = [];

    for (const measurement of row.rows) {
      const rowRef = `${row.sizeLabel}:${measurement.label}`;
      const rawLabel = measurement.rawLabel ?? measurement.label;
      const rawValue = measurement.rawValue;

      // 1. Label lookup
      const resolvedType = resolveLabel(measurement.label);
      if (resolvedType === null) {
        const diag = errorDiagnostic(
          UNKNOWN_LABEL,
          `Unknown label: "${measurement.label}"`,
          rowRef,
        );
        sizeDiagnostics.push(diag);
        allDiagnostics.push(diag);
        continue; // skip this measurement, continue with others
      }

      // 2. Unit handling
      if (measurement.unit === undefined) {
        const diag = errorDiagnostic(
          MISSING_UNIT,
          `Missing unit for "${measurement.label}"`,
          rowRef,
        );
        sizeDiagnostics.push(diag);
        allDiagnostics.push(diag);
        continue;
      }

      const sourceUnit = measurement.unit;

      // Range row (min/max)
      if (measurement.min !== undefined && measurement.max !== undefined) {
        // Check for mixed units: per-bound units differ (parser detected different units
        // for min and max, e.g. "45 cm - 47 in"). Never infer a unit silently (D-12).
        const minUnit = measurement.minUnit ?? sourceUnit;
        const maxUnit = measurement.maxUnit ?? sourceUnit;
        if (minUnit !== maxUnit) {
          const diag = errorDiagnostic(
            MIXED_UNIT_RANGE,
            `Mixed units in range: min=${minUnit}, max=${maxUnit} for "${measurement.label}"`,
            rowRef,
          );
          sizeDiagnostics.push(diag);
          allDiagnostics.push(diag);
          continue;
        }

        if (measurement.min <= 0 || measurement.max <= 0) {
          const diag = errorDiagnostic(
            NON_POSITIVE_VALUE,
            `Non-positive value in range: min=${measurement.min}, max=${measurement.max}`,
            rowRef,
          );
          sizeDiagnostics.push(diag);
          allDiagnostics.push(diag);
          continue;
        }

        const normalizedMin =
          sourceUnit === 'in' ? round2(toCm(measurement.min)) : round2(measurement.min);
        const normalizedMax =
          sourceUnit === 'in' ? round2(toCm(measurement.max)) : round2(measurement.max);

        if (normalizedMin > normalizedMax) {
          const diag = errorDiagnostic(
            MIN_GT_MAX,
            `Min (${normalizedMin}) > max (${normalizedMax}) after normalization`,
            rowRef,
          );
          sizeDiagnostics.push(diag);
          allDiagnostics.push(diag);
          continue;
        }

        measurements.push({
          type: resolvedType,
          unit: 'cm',
          min: normalizedMin,
          max: normalizedMax,
          sourceUnit,
          rawLabel,
          rawValue,
        });
        continue;
      }

      // Single value row
      if (measurement.value !== undefined) {
        if (measurement.value <= 0) {
          const diag = errorDiagnostic(
            NON_POSITIVE_VALUE,
            `Non-positive value: ${measurement.value}`,
            rowRef,
          );
          sizeDiagnostics.push(diag);
          allDiagnostics.push(diag);
          continue;
        }

        const normalizedValue =
          sourceUnit === 'in'
            ? round2(toCm(measurement.value))
            : round2(measurement.value);

        measurements.push({
          type: resolvedType,
          unit: 'cm',
          value: normalizedValue,
          sourceUnit,
          rawLabel,
          rawValue,
        });
        continue;
      }

      // No value, no min/max — unparseable
      const diag = errorDiagnostic(
        UNPARSEABLE_VALUE,
        `No parseable value for "${measurement.label}"`,
        rowRef,
      );
      sizeDiagnostics.push(diag);
      allDiagnostics.push(diag);
    }

    // Add size-level diagnostics (only those not already in allDiagnostics)
    for (const diag of sizeDiagnostics) {
      if (!allDiagnostics.includes(diag)) {
        allDiagnostics.push(diag);
      }
    }

    normalizedSizes.push({
      label: row.sizeLabel,
      measurements,
      sizeDiagnostics: sizeDiagnostics.length > 0 ? sizeDiagnostics : undefined,
    });
  }

  return {
    sizes: normalizedSizes,
    diagnostics: allDiagnostics,
    fail: normalizedSizes.every((s) => s.measurements.length === 0),
  };
}
