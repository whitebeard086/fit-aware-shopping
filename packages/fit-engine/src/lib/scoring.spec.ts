import { describe, expect, it } from 'vitest';
import { combinedBounds } from './acceptable-range.js';
import {
  measurementScore,
  overlapMidpoint,
  scoreForRequirement,
  scoreStatus,
  weightedScore,
} from './scoring.js';

describe('acceptable-range', () => {
  describe('combinedBounds', () => {
    it('combines min/max with target/tolerance (D-03)', () => {
      // target=50, tolerance=5 → [45, 55]; min=48, max=52 → combined [48, 52]
      expect(combinedBounds({ min: 48, max: 52, target: 50, tolerance: 5 })).toEqual({
        min: 48,
        max: 52,
      });
    });

    it('uses target/tolerance when only those are present', () => {
      expect(combinedBounds({ target: 50, tolerance: 5 })).toEqual({ min: 45, max: 55 });
    });

    it('uses min/max when only those are present', () => {
      expect(combinedBounds({ min: 48, max: 52 })).toEqual({ min: 48, max: 52 });
    });

    it('uses only min when present', () => {
      expect(combinedBounds({ min: 48 })).toEqual({ min: 48, max: Infinity });
    });

    it('uses only max when present', () => {
      expect(combinedBounds({ max: 52 })).toEqual({ min: -Infinity, max: 52 });
    });

    it('returns null for inverted combined bounds', () => {
      // target=50, tolerance=2 → [48, 52]; min=55, max=60 → combined [55, 52] → inverted
      expect(combinedBounds({ min: 55, max: 60, target: 50, tolerance: 2 })).toBeNull();
    });

    it('returns null when no bounds are present', () => {
      expect(combinedBounds({})).toBeNull();
    });
  });
});

describe('scoring', () => {
  describe('measurementScore', () => {
    it('returns 1.0 inside the acceptable range (plateau)', () => {
      expect(measurementScore(50, { min: 45, max: 55 })).toBe(1);
      expect(measurementScore(45, { min: 45, max: 55 })).toBe(1);
      expect(measurementScore(55, { min: 45, max: 55 })).toBe(1);
    });

    it('returns linear falloff above the plateau', () => {
      // max=50, tolerance=10, value=55 → 1 - (55-50)/10 = 0.5
      expect(measurementScore(55, { min: 40, max: 50 }, 10)).toBeCloseTo(0.5);
    });

    it('returns linear falloff below the plateau', () => {
      // min=50, tolerance=10, value=45 → 1 - (50-45)/10 = 0.5
      expect(measurementScore(45, { min: 50, max: 60 }, 10)).toBeCloseTo(0.5);
    });

    it('returns 0 at the tolerance edge', () => {
      // max=50, tolerance=10, value=60 → 1 - (60-50)/10 = 0
      expect(measurementScore(60, { min: 40, max: 50 }, 10)).toBe(0);
      // min=50, tolerance=10, value=40 → 1 - (50-40)/10 = 0
      expect(measurementScore(40, { min: 50, max: 60 }, 10)).toBe(0);
    });

    it('returns 0 beyond tolerance', () => {
      expect(measurementScore(70, { min: 40, max: 50 }, 10)).toBe(0);
      expect(measurementScore(30, { min: 50, max: 60 }, 10)).toBe(0);
    });

    it('no tolerance → step function (A3)', () => {
      expect(measurementScore(50, { min: 45, max: 55 })).toBe(1);
      expect(measurementScore(56, { min: 45, max: 55 })).toBe(0);
      expect(measurementScore(44, { min: 45, max: 55 })).toBe(0);
    });

    it('negative value without tolerance returns 0 (step)', () => {
      // No tolerance → step function: -1 is outside [0,10] → 0
      expect(measurementScore(-1, { min: 0, max: 10 })).toBe(0);
    });

    it('negative value within tolerance returns partial score', () => {
      // min=10, tolerance=5, value=-1 → 1 - (10-(-1))/5 = 1 - 11/5 = -1.2 → clamped to 0
      expect(measurementScore(-1, { min: 10, max: 20 }, 5)).toBe(0);
      // min=5, tolerance=10, value=-1 → 1 - (5-(-1))/10 = 1 - 6/10 = 0.4
      expect(measurementScore(-1, { min: 5, max: 15 }, 10)).toBeCloseTo(0.4);
    });
  });

  describe('overlapMidpoint', () => {
    it('returns midpoint of overlapping ranges', () => {
      // seller [40,50] vs acceptable [45,55] → overlap [45,50], midpoint 47.5
      const result = overlapMidpoint(40, 50, 45, 55);
      expect(result.value).toBe(47.5);
      expect(result.overlap).toEqual([45, 50]);
    });

    it('returns nearest seller edge when no overlap (below)', () => {
      // seller [10,20] vs acceptable [45,55] → no overlap, nearest edge is 20
      const result = overlapMidpoint(10, 20, 45, 55);
      expect(result.value).toBe(20);
      expect(result.overlap).toBeNull();
    });

    it('returns nearest seller edge when no overlap (above)', () => {
      // seller [60,70] vs acceptable [45,55] → no overlap, nearest edge is 60
      const result = overlapMidpoint(60, 70, 45, 55);
      expect(result.value).toBe(60);
      expect(result.overlap).toBeNull();
    });

    it('handles touching ranges (0-width overlap)', () => {
      // seller [50,55] vs acceptable [55,60] → lo=55, hi=55 → overlap [55,55]
      const result = overlapMidpoint(50, 55, 55, 60);
      expect(result.value).toBe(55);
      expect(result.overlap).toEqual([55, 55]);
    });
  });

  describe('scoreStatus', () => {
    it('returns "match" for score === 1', () => {
      expect(scoreStatus(1)).toBe('match');
    });

    it('returns "close" for 0 < score < 1', () => {
      expect(scoreStatus(0.5)).toBe('close');
      expect(scoreStatus(0.001)).toBe('close');
    });

    it('returns "miss" for score === 0', () => {
      expect(scoreStatus(0)).toBe('miss');
    });

    it('returns "unavailable" for undefined', () => {
      expect(scoreStatus(undefined)).toBe('unavailable');
    });
  });

  describe('scoreForRequirement', () => {
    it('returns unavailable when no seller data', () => {
      const result = scoreForRequirement(
        { min: 45, max: 55 },
        {},
      );
      expect(result.status).toBe('unavailable');
      expect(result.score).toBeUndefined();
    });

    it('scores a single seller value', () => {
      const result = scoreForRequirement(
        { min: 45, max: 55, target: 50, tolerance: 5 },
        { value: 50 },
      );
      expect(result.score).toBe(1);
      expect(result.status).toBe('match');
    });

    it('scores a seller range', () => {
      const result = scoreForRequirement(
        { min: 45, max: 55, target: 50, tolerance: 5 },
        { min: 40, max: 50 },
      );
      // overlap midpoint: (max(40,45) + min(50,55)) / 2 = (45+50)/2 = 47.5
      // measurementScore(47.5, {min:45, max:55}, 5) = 1 (inside plateau)
      expect(result.score).toBe(1);
      expect(result.status).toBe('match');
    });
  });

  describe('weightedScore', () => {
    it('computes weighted score = sum(score*weight)/sum(weights)', () => {
      const entries = [
        { score: 1, weight: 0.3 },
        { score: 0.5, weight: 0.2 },
        { score: 0.8, weight: 0.5 },
      ];
      const requiredFlags = [false, false, false];
      // (1*0.3 + 0.5*0.2 + 0.8*0.5) / (0.3+0.2+0.5) = (0.3+0.1+0.4)/1.0 = 0.8
      expect(weightedScore(entries, requiredFlags, 4)).toBeCloseTo(0.8, 4);
    });

    it('applicability: weight-0 non-required excluded (A4)', () => {
      const entries = [
        { score: 1, weight: 0 },
        { score: 0.5, weight: 1 },
      ];
      const requiredFlags = [false, false];
      // First entry excluded (weight=0, not required), second scores
      // score = 0.5 * 1 / 1 = 0.5
      expect(weightedScore(entries, requiredFlags, 4)).toBeCloseTo(0.5, 4);
    });

    it('applicability: weight-0 required still counts (A4)', () => {
      const entries = [
        { score: 1, weight: 0 },
        { score: 0.5, weight: 1 },
      ];
      const requiredFlags = [true, false];
      // Both applicable: (1*0 + 0.5*1) / (0+1) = 0.5
      expect(weightedScore(entries, requiredFlags, 4)).toBeCloseTo(0.5, 4);
    });

    it('zero applicable measurements → null (denominator 0)', () => {
      const entries = [
        { score: undefined, weight: 1 },
        { score: undefined, weight: 2 },
      ];
      const requiredFlags = [false, false];
      expect(weightedScore(entries, requiredFlags, 4)).toBeNull();
    });

    it('rounds once at output boundary to scorePrecision', () => {
      const entries = [{ score: 0.33333, weight: 1 }];
      const requiredFlags = [false];
      // 0.33333 rounded to 4dp = 0.3333
      expect(weightedScore(entries, requiredFlags, 4)).toBe(0.3333);
    });

    it('clamps to 0..100', () => {
      const entries = [{ score: 1, weight: 1 }];
      const requiredFlags = [false];
      expect(weightedScore(entries, requiredFlags, 4)).toBe(1);
    });

    it('score = 100 when all measurements are exact matches', () => {
      const entries = [
        { score: 1, weight: 0.3 },
        { score: 1, weight: 0.7 },
      ];
      const requiredFlags = [false, false];
      expect(weightedScore(entries, requiredFlags, 4)).toBe(1);
    });
  });
});
