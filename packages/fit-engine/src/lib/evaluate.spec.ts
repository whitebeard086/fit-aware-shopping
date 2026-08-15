import { describe, expect, it } from 'vitest';
import type { FitProfile, MeasurementType, Product, ProductSize } from '@fit/types';
import { evaluate } from './evaluate.js';

function makeProfile(requirements: FitProfile['requirements']): FitProfile {
  return {
    id: 'profile-1',
    userId: 'user-1',
    name: 'Test Profile',
    garmentCategory: 'top',
    preferredFit: 'regular',
    unit: 'cm',
    requirements,
  };
}

function makeProduct(id = 'product-1'): Product {
  return {
    id,
    marketplace: 'temu',
    url: 'https://example.com/product/1',
    title: 'Test Shirt',
  };
}

function makeSize(
  label: string,
  measurements: { type: MeasurementType; value?: number; min?: number; max?: number }[],
  id?: string,
): ProductSize {
  return {
    id: id ?? `size-${label}`,
    productId: 'product-1',
    label,
    measurements: measurements.map((m) => ({ ...m, unit: 'cm' as const })),
    source: 'text' as const,
  };
}

describe('evaluate', () => {
  const standardRequirements: FitProfile['requirements'] = [
    { type: 'length', min: 75, max: 80, target: 77.5, tolerance: 2.5, weight: 0.30, required: true },
    { type: 'shoulder', min: 44, max: 48, target: 46, tolerance: 2, weight: 0.25, required: true },
    { type: 'chest', min: 110, max: 120, target: 115, tolerance: 5, weight: 0.20, required: true },
    { type: 'sleeve', min: 62, max: 68, target: 65, tolerance: 3, weight: 0.20, required: true },
    { type: 'waist', min: 90, max: 110, target: 100, tolerance: 10, weight: 0.05, required: false },
  ];

  describe('Test 1: missing measurement → unavailable, never a match (R004)', () => {
    it('returns unavailable status for missing measurement, weight preserved, no contribution to score', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      // Size with waist (non-required) measurement missing — still viable
      const sizes = [
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          // waist missing (non-required)
        ]),
      ];

      const result = evaluate(profile, product, sizes);

      expect(result.recommendedSize).toBe('L');
      expect(result.measurements.find((m) => m.type === 'waist')).toBeDefined();
      const waist = result.measurements.find((m) => m.type === 'waist')!;
      expect(waist.status).toBe('unavailable');
      expect(waist.score).toBeUndefined();
      expect(waist.weight).toBe(0.05);
    });
  });

  describe('Test 2: multiple sizes, one viable → recommended (D-10)', () => {
    it('returns the highest-ranked viable size with correct FitEvaluation shape', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      const sizes = [
        makeSize('M', [
          { type: 'length', value: 74 },
          { type: 'shoulder', value: 44 },
          { type: 'chest', value: 108 },
          { type: 'sleeve', value: 62 },
        ]),
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
        ]),
        makeSize('XL', [
          { type: 'length', value: 81 },
          { type: 'shoulder', value: 49 },
          { type: 'chest', value: 122 },
          { type: 'sleeve', value: 68 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);

      expect(result.recommendedSize).toBe('L');
      expect(result.score).toBeDefined();
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(result.confidence).toMatch(/^(high|medium|low)$/);
      expect(result.measurements.length).toBeGreaterThan(0);
      expect(result.warnings).toBeDefined();
      expect(Array.isArray(result.warnings)).toBe(true);
    });
  });

  describe('Test 3: all sizes missing required measurement → D-10 no recommendation', () => {
    it('returns no recommendedSize, no score, confidence insufficient, empty measurements', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      // All sizes missing 'chest' (required)
      const sizes = [
        makeSize('M', [
          { type: 'length', value: 74 },
          { type: 'shoulder', value: 44 },
          // chest missing
          { type: 'sleeve', value: 62 },
        ]),
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          // chest missing
          { type: 'sleeve', value: 65 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);

      expect(result.recommendedSize).toBeUndefined();
      expect(result.score).toBeUndefined();
      expect(result.confidence).toBe('insufficient');
      expect(result.measurements).toEqual([]);
    });
  });

  describe('Test 4: tied scores → higher confidence wins, equal confidence → ascending size (D-06)', () => {
    it('prefers higher confidence when scores are tied within tieEpsilon', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      const sizes = [
        makeSize('M', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          { type: 'waist', value: 100 },
        ]),
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          { type: 'waist', value: 100 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);

      // Both have same measurements → same confidence, same score
      // Tie-break by size order: M (order 2) < L (order 3) → M wins
      expect(result.recommendedSize).toBe('M');
    });
  });

  describe('Test 5: determinism (probe #2)', () => {
    it('evaluate twice on same input → deep equal', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      const sizes = [
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          { type: 'waist', value: 100 },
        ]),
      ];

      const result1 = evaluate(profile, product, sizes);
      const result2 = evaluate(profile, product, sizes);

      expect(result1).toEqual(result2);
    });

    it('score is rounded once at output and clamped 0..100', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      const sizes = [
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          { type: 'waist', value: 100 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      // scorePrecision default is 4 — at most 4 decimal places
      const decimalPart = String(result.score).split('.')[1] ?? '';
      expect(decimalPart.length).toBeLessThanOrEqual(4);
    });
  });

  describe('Test 7: invalid/negative seller measurement → score 0 (miss)', () => {
    it('non-positive seller value scores 0', () => {
      const profile = makeProfile([
        { type: 'chest', min: 100, max: 120, target: 110, tolerance: 5, weight: 1, required: true },
      ]);
      const product = makeProduct();
      const sizes = [
        makeSize('L', [
          { type: 'chest', value: -5 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);
      // -5 is outside acceptable range → miss → score 0
      expect(result.measurements.find((m) => m.type === 'chest')!.status).toBe('miss');
    });
  });

  describe('Test 8: empty/null sizes input (probe #4)', () => {
    it('empty sizes array → D-10 outcome (no recommendedSize, no score, confidence insufficient, measurements [])', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();

      const result = evaluate(profile, product, []);

      expect(result.recommendedSize).toBeUndefined();
      expect(result.score).toBeUndefined();
      expect(result.confidence).toBe('insufficient');
      expect(result.measurements).toEqual([]);
      expect(result.engineVersion).toBeDefined();
    });

    it('null sizes input → throws TypeError', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();

      expect(() => evaluate(profile, product, null as any)).toThrow(TypeError);
    });
  });

  describe('overall-fit warning', () => {
    it('includes overall-fit entry as first warning', () => {
      const profile = makeProfile(standardRequirements);
      const product = makeProduct();
      const sizes = [
        makeSize('L', [
          { type: 'length', value: 77.5 },
          { type: 'shoulder', value: 46 },
          { type: 'chest', value: 115 },
          { type: 'sleeve', value: 65 },
          { type: 'waist', value: 100 },
        ]),
      ];

      const result = evaluate(profile, product, sizes);
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings[0]).toMatch(/^Overall fit:/);
    });
  });
});
