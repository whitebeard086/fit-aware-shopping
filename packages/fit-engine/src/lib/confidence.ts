/**
 * Per-size confidence computation based on measurement completeness.
 *
 * Implements D-07/D-08/D-09:
 * - Confidence is independent of the numerical fit score (ADR-010)
 * - Driven by per-size completeness ratio of the profile's applicable measurements
 * - Integer cross-multiplication comparisons for exact boundary behavior (probe #8)
 * - A size missing ANY required measurement is insufficient-data for that size (D-09)
 */

import type { MeasurementType } from '@fit/types';

/**
 * Confidence levels for fit evaluation.
 *
 * Canonical type exported from confidence.ts and imported by rank.ts,
 * resolving the HIGH review concern about type duplication across Waves 2-3.
 */
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient';

/**
 * An applicable measurement item for confidence computation.
 *
 * Applicability is determined by the caller (weight > 0 OR required),
 * per Pattern 5 / A4. This type represents the already-filtered set.
 */
type ApplicableItem = {
  type: MeasurementType;
  weight: number;
  required: boolean;
};

/**
 * Result of the per-size confidence computation.
 */
export type CompletenessResult = {
  /** The confidence level based on completeness thresholds (D-08). */
  level: ConfidenceLevel;
  /**
   * The completeness ratio (available / applicable), or null when the
   * applicable set is empty or a required measurement is missing.
   */
  ratio: number | null;
  /** List of required measurement types that are missing from the size. */
  missingRequired: MeasurementType[];
};

/**
 * Computes per-size confidence from measurement completeness.
 *
 * Applicability has already been applied by the caller (A4: weight > 0 OR required).
 * This function operates on the filtered set of applicable measurements.
 *
 * Thresholds (D-08, integer cross-multiplication for exact boundaries):
 * - high:   available * 10 >= total * 9  (ratio >= 0.9)
 * - medium: available * 10 >= total * 7  (ratio >= 0.7)
 * - low:    available *  5 >= total * 2  (ratio >= 0.4)
 * - insufficient: otherwise (ratio < 0.4)
 *
 * Required-missing floor (D-09):
 * If ANY required measurement is missing → 'insufficient' regardless of ratio.
 * Missing measurements are status 'unavailable' and never count as a match (R004).
 *
 * @param applicable - The profile's applicable measurements (already filtered by A4)
 * @param available - Set of MeasurementTypes present on this size
 * @returns CompletenessResult with level, ratio, and missingRequired
 */
export function completenessForSize(
  applicable: readonly ApplicableItem[],
  available: ReadonlySet<MeasurementType>,
): CompletenessResult {
  if (applicable.length === 0) {
    return { level: 'insufficient', ratio: null, missingRequired: [] };
  }

  // Filter to actually-applicable items (A4: weight > 0 OR required)
  const trulyApplicable = applicable.filter(
    (item) => item.weight > 0 || item.required,
  );

  if (trulyApplicable.length === 0) {
    return { level: 'insufficient', ratio: null, missingRequired: [] };
  }

  // D-09: Check required-measurement floor first
  const missingRequired: MeasurementType[] = [];
  for (const item of trulyApplicable) {
    if (item.required && !available.has(item.type)) {
      missingRequired.push(item.type);
    }
  }

  if (missingRequired.length > 0) {
    return { level: 'insufficient', ratio: null, missingRequired };
  }

  // Count available measurements (A6: plain availability ratio per size)
  let availableCount = 0;
  for (const item of trulyApplicable) {
    if (available.has(item.type)) {
      availableCount++;
    }
  }

  const total = trulyApplicable.length;

  // Integer cross-multiplication comparisons (probe #8)
  // Avoids float boundary drift by never computing the ratio for comparison
  if (availableCount * 10 >= total * 9) {
    return { level: 'high', ratio: availableCount / total, missingRequired: [] };
  }
  if (availableCount * 10 >= total * 7) {
    return { level: 'medium', ratio: availableCount / total, missingRequired: [] };
  }
  if (availableCount * 5 >= total * 2) {
    return { level: 'low', ratio: availableCount / total, missingRequired: [] };
  }

  return { level: 'insufficient', ratio: availableCount / total, missingRequired: [] };
}
