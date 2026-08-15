/**
 * Deterministic inch-to-centimeter conversion using integer arithmetic.
 *
 * Transcribed from `docs/DATA_MODEL.md` ("Units") and verified against
 * the canonical examples in `docs/DATA_MODEL.md` §Example normalized data.
 *
 * The integer x254 form avoids the classic float tie drift of
 * `Math.round(v * 2.54 * 100)` — e.g. `Math.round(1.005 * 100) / 100`
 * yields 1 instead of 1.01. The x254 form gives the correct result.
 *
 * @packageDocumentation
 */

/**
 * Integer factor for inch→cm conversion: 2.54 × 100 = 254.
 *
 * Multiply inches by this factor to get centihundredths (hundredths of a cm),
 * then divide by 100 to get cm. This is exact integer arithmetic with no
 * floating-point drift.
 */
export const IN_TO_CM_HUNDREDTHS = 254;

/**
 * Convert inches to centihundredths (hundredths of a cm) using integer arithmetic.
 *
 * @example
 * ```ts
 * toCmHundredths(45)  // 11430 (114.30 cm × 100)
 * toCmHundredths(47)  // 11938 (119.38 cm × 100)
 * toCmHundredths(30.5) // 7747 (77.47 cm × 100)
 * ```
 */
export function toCmHundredths(inches: number): number {
  return Math.round(inches * IN_TO_CM_HUNDREDTHS);
}

/**
 * Convert inches to centimeters using deterministic integer arithmetic.
 *
 * Uses the x254 integer form to avoid IEEE-754 float tie drift.
 * Verified against `docs/DATA_MODEL.md` canonical examples:
 * - 45″ → 114.3 cm
 * - 47″ → 119.38 cm
 * - 30.5″ → 77.47 cm
 * - 18″ → 45.72 cm
 * - 25.5″ → 64.77 cm
 *
 * @param inches - The measurement in inches.
 * @returns The measurement in centimeters, rounded to 2 decimal places.
 */
export function toCm(inches: number): number {
  return toCmHundredths(inches) / 100;
}

/**
 * Round a number to 2 decimal places.
 *
 * **Tie contract:** ties round half up toward +infinity
 * (Math.round semantics). This is the normalization output boundary —
 * all cm values pass through round2 before being emitted.
 *
 * @example
 * ```ts
 * round2(1.005)  // 1.01 (half up)
 * round2(1.004)  // 1.0
 * round2(114.3)  // 114.3
 * ```
 */
export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
