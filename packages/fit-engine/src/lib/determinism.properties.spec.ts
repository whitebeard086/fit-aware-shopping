/**
 * Determinism property tests (R002).
 *
 * fast-check generates random FitProfile, Product, and ProductSize[] inputs.
 * evaluate() is called twice on identical inputs — results must be deep-equal.
 * This pins the engine's repeatability guarantee (Pitfall 3).
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { FitProfile, Product, ProductSize, MeasurementType } from '@fit/types';
import { evaluate } from './evaluate.js';

/** Measurement types the engine supports. */
const MEASUREMENT_TYPES: MeasurementType[] = [
  'chest', 'shoulder', 'length', 'sleeve', 'waist',
  'hip', 'inseam', 'rise', 'thigh', 'leg_opening',
];

/**
 * fast-check arbitrary for a single measurement requirement.
 * Generates valid min/max/target/tolerance/weight/required combinations.
 */
const measurementRequirementArb = fc.record({
  type: fc.constantFrom(...MEASUREMENT_TYPES),
  min: fc.float({ min: 10, max: 200, noNaN: true }),
  max: fc.float({ min: 10, max: 200, noNaN: true }),
  target: fc.float({ min: 10, max: 200, noNaN: true }),
  tolerance: fc.float({ min: 0.5, max: 20, noNaN: true }),
  weight: fc.float({ min: 0, max: 1, noNaN: true }),
  required: fc.boolean(),
}, {
  requiredKeys: ['type', 'weight', 'required'],
});

/**
 * fast-check arbitrary for a FitProfile.
 */
const fitProfileArb: fc.Arbitrary<FitProfile> = fc.record({
  id: fc.constant('test-profile'),
  userId: fc.constant('test-user'),
  name: fc.constant('Property Test Profile'),
  garmentCategory: fc.constantFrom('top' as const, 'bottom' as const),
  preferredFit: fc.constantFrom('slim' as const, 'regular' as const, 'relaxed' as const),
  unit: fc.constant('cm' as const),
  requirements: fc.array(measurementRequirementArb, { minLength: 1, maxLength: 6 }),
});

/**
 * fast-check arbitrary for a single SizeMeasurement.
 */
const sizeMeasurementArb = fc.oneof(
  // Single value
  fc.record({
    type: fc.constantFrom(...MEASUREMENT_TYPES),
    value: fc.float({ min: 10, max: 200, noNaN: true }),
    unit: fc.constant('cm' as const),
  }),
  // Range
  fc.record({
    type: fc.constantFrom(...MEASUREMENT_TYPES),
    min: fc.float({ min: 10, max: 190, noNaN: true }),
    max: fc.float({ min: 20, max: 200, noNaN: true }),
    unit: fc.constant('cm' as const),
  }),
);

/**
 * fast-check arbitrary for a ProductSize.
 */
const productSizeArb: fc.Arbitrary<ProductSize> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 10 }),
  productId: fc.constant('test-product'),
  label: fc.constantFrom('XS', 'S', 'M', 'L', 'XL', 'XXL'),
  measurements: fc.array(sizeMeasurementArb, { minLength: 1, maxLength: 5 }),
  source: fc.constant('text' as const),
});

/**
 * fast-check arbitrary for a Product.
 */
const productArb: fc.Arbitrary<Product> = fc.record({
  id: fc.constant('test-product'),
  marketplace: fc.constant('temu'),
  url: fc.constant('https://example.com/test'),
  title: fc.constant('Test Product'),
});

describe('Determinism properties (R002)', () => {
  it('evaluate twice on identical inputs produces deep-equal results', () => {
    fc.assert(
      fc.property(
        fitProfileArb,
        productArb,
        fc.array(productSizeArb, { minLength: 1, maxLength: 4 }),
        (profile: FitProfile, product: Product, sizes: ProductSize[]) => {
          const result1 = evaluate(profile, product, sizes);
          const result2 = evaluate(profile, product, sizes);
          expect(result1).toEqual(result2);
        },
      ),
      { numRuns: 100 },
    );
  });
});
