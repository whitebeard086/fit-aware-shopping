/**
 * Warning taxonomy for fit evaluation results.
 *
 * Produces human-readable warning strings for close/miss measurements.
 * Two builder patterns:
 * - warningForTargetDelta: "Chest is 2 cm wider than the preferred target."
 * - warningForRangeDistance: "Chest is 4.6 cm above the acceptable range."
 *
 * Also exports measurementLabel for humanizing MeasurementType values.
 */

import type { MeasurementType } from '@fit/types';

/**
 * Human-readable label for a measurement type.
 *
 * Converts snake_case canonical names to Title Case:
 * chest → "Chest", leg_opening → "Leg opening"
 */
export function measurementLabel(type: MeasurementType): string {
  return type
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Rounds a number to 2 decimal places using integer arithmetic.
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Produces a warning string for a close measurement relative to the target.
 *
 * Example: "Chest is 2 cm wider than the preferred target."
 *
 * @param label - Human-readable measurement name
 * @param deltaCm - Absolute delta in cm (positive)
 * @param wider - true if the seller measurement is wider/larger than target
 */
export function warningForTargetDelta(
  label: string,
  deltaCm: number,
  wider: boolean,
): string {
  const rounded = round2(deltaCm);
  const direction = wider ? 'wider' : 'narrower';
  return `${label} is ${rounded} cm ${direction} than the preferred target.`;
}

/**
 * Produces a warning string for a measurement outside the acceptable range.
 *
 * Example: "Chest is 4.6 cm above the acceptable range."
 *
 * @param label - Human-readable measurement name
 * @param distanceCm - Absolute distance from the range edge in cm (positive)
 * @param outsideAbove - true if above the range, false if below
 */
export function warningForRangeDistance(
  label: string,
  distanceCm: number,
  outsideAbove: boolean,
): string {
  const rounded = round2(distanceCm);
  const direction = outsideAbove ? 'above' : 'below';
  return `${label} is ${rounded} cm ${direction} the acceptable range.`;
}
