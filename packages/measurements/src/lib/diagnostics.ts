/**
 * Diagnostic code constants and builder functions for measurement normalization.
 *
 * Each diagnostic describes a specific problem with a row or value,
 * enabling callers to understand why a measurement was rejected (D-12).
 * Severity 'error' indicates the measurement was excluded from output.
 *
 * @packageDocumentation
 */

import type { Diagnostic } from './types.js';

/** Label not found in the whitelist table. */
export const UNKNOWN_LABEL = 'UNKNOWN_LABEL';

/** Row has no unit token (neither 'cm' nor 'in'). */
export const MISSING_UNIT = 'MISSING_UNIT';

/** Range has mixed units (min in one unit, max in another). */
export const MIXED_UNIT_RANGE = 'MIXED_UNIT_RANGE';

/** Value (or min/max) is zero or negative. */
export const NON_POSITIVE_VALUE = 'NON_POSITIVE_VALUE';

/** Range min is greater than max after unit normalization. */
export const MIN_GT_MAX = 'MIN_GT_MAX';

/** Number token could not be parsed as a valid number. */
export const UNPARSEABLE_VALUE = 'UNPARSEABLE_VALUE';

/** Empty chart input (no sizes to normalize). */
export const EMPTY_CHART = 'EMPTY_CHART';

/**
 * Create a diagnostic with error severity.
 *
 * @param code - The diagnostic code constant.
 * @param message - Human-readable description.
 * @param rowRef - Optional reference to the affected row.
 * @returns A Diagnostic object with severity 'error'.
 */
export function errorDiagnostic(
  code: string,
  message: string,
  rowRef?: string,
): Diagnostic {
  return { code, severity: 'error', message, rowRef };
}

/**
 * Create a diagnostic with warning severity.
 *
 * @param code - The diagnostic code constant.
 * @param message - Human-readable description.
 * @param rowRef - Optional reference to the affected row.
 * @returns A Diagnostic object with severity 'warning'.
 */
export function warningDiagnostic(
  code: string,
  message: string,
  rowRef?: string,
): Diagnostic {
  return { code, severity: 'warning', message, rowRef };
}

/**
 * Create a diagnostic with info severity.
 *
 * @param code - The diagnostic code constant.
 * @param message - Human-readable description.
 * @param rowRef - Optional reference to the affected row.
 * @returns A Diagnostic object with severity 'info'.
 */
export function infoDiagnostic(
  code: string,
  message: string,
  rowRef?: string,
): Diagnostic {
  return { code, severity: 'info', message, rowRef };
}
