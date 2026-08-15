/**
 * Monotonicity property tests (FIT_ENGINE / R002 / R003).
 *
 * fast-check generates random acceptable ranges, tolerances, and values.
 * Properties pin the engine's mathematical guarantees:
 * - Score is monotonically non-increasing as a measurement moves farther from the plateau
 * - Conversion round-trip (inches → cm → inches) is within 0.01
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { measurementScore } from './scoring.js';

/**
 * Inline toCm for property testing — avoids cross-package import resolution issues.
 * Uses the same integer ×254 form as packages/measurements/src/lib/convert.ts.
 */
function toCm(inches: number): number {
  return Math.round(inches * 254) / 100;
}

describe('Monotonicity properties', () => {
  /**
   * Property 2: measurementScore is monotonically non-increasing in distance
   * from the acceptable range.
   *
   * For any acceptable range [a, b] with tolerance t, and any base value v
   * already beyond the plateau, adding delta (moving farther away) never
   * increases the score.
   */
  it('score is non-increasing as measurement moves farther from acceptable range', () => {
    fc.assert(
      fc.property(
        // Acceptable range
        fc.float({ min: 50, max: 150, noNaN: true }),
        fc.float({ min: 50, max: 150, noNaN: true }),
        // Tolerance (must be positive for falloff to exist)
        fc.float({ min: 1, max: 30, noNaN: true }),
        // Base value beyond the plateau (above max)
        fc.float({ min: 0, max: 50, noNaN: true }),
        // Delta to move farther away (positive, use Math.fround for 32-bit safety)
        fc.float({ min: Math.fround(0.1), max: 20, noNaN: true }),
        (a: number, b: number, tol: number, baseOffset: number, delta: number) => {
          // Ensure a <= b
          const min = Math.min(a, b);
          const max = Math.max(a, b);

          // Base value is beyond the plateau (above max)
          const baseValue = max + baseOffset;
          // Moved value is farther away
          const movedValue = baseValue + delta;

          const scoreBase = measurementScore(baseValue, { min, max }, tol);
          const scoreMoved = measurementScore(movedValue, { min, max }, tol);

          // Moving farther away never increases the score
          expect(scoreMoved).toBeLessThanOrEqual(scoreBase);
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * Property 2b: same monotonicity for below-min direction.
   */
  it('score is non-increasing as measurement moves farther below acceptable range', () => {
    fc.assert(
      fc.property(
        fc.float({ min: 50, max: 150, noNaN: true }),
        fc.float({ min: 50, max: 150, noNaN: true }),
        fc.float({ min: 1, max: 30, noNaN: true }),
        fc.float({ min: 0, max: 50, noNaN: true }),
        fc.float({ min: Math.fround(0.1), max: 20, noNaN: true }),
        (a: number, b: number, tol: number, baseOffset: number, delta: number) => {
          const min = Math.min(a, b);
          const max = Math.max(a, b);

          // Base value is below the plateau
          const baseValue = min - baseOffset;
          // Moved value is farther below
          const movedValue = baseValue - delta;

          const scoreBase = measurementScore(baseValue, { min, max }, tol);
          const scoreMoved = measurementScore(movedValue, { min, max }, tol);

          expect(scoreMoved).toBeLessThanOrEqual(scoreBase);
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * Property 4: conversion round-trip — toCm(inches) converted back to inches
   * is within 0.01 of the original.
   *
   * Uses the integer ×254 form which is exact, so the round-trip error
   * is at most 0.005 (half of 0.01 rounding granularity).
   */
  it('inches → cm → inches round-trip within 0.01', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0.1), max: 100, noNaN: true }),
        (inches: number) => {
          const cm = toCm(inches);
          // Convert back: inches = cm / 2.54
          const reconstructed = Math.round(cm * 100 / 2.54) / 100;
          expect(Math.abs(reconstructed - inches)).toBeLessThanOrEqual(0.01);
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * Property 5: measurementScore inside the plateau always returns 1.0.
   */
  it('score is 1.0 for any value inside the acceptable range', () => {
    fc.assert(
      fc.property(
        fc.float({ min: 50, max: 150, noNaN: true }),
        fc.float({ min: 50, max: 150, noNaN: true }),
        fc.float({ min: 0, max: 100, noNaN: true }),
        (a: number, b: number, offset: number) => {
          const min = Math.min(a, b);
          const max = Math.max(a, b);
          // Value inside the range
          const value = min + (offset / 100) * (max - min);
          const score = measurementScore(value, { min, max });
          expect(score).toBe(1);
        },
      ),
      { numRuns: 200 },
    );
  });
});
