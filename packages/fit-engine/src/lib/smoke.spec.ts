/**
 * T04 Smoke Spec — End-to-end evaluate() proof with zero infrastructure.
 *
 * Proves a complete FitEvaluation from R003-shaped normalized fixture data
 * using plain node via vitest. No browser/API/DB/Redis/Playwright/LLM.
 * This IS the no-infra proof (ADR-004), complementary to the fs-grep
 * isolation audit in plan 01-05.
 *
 * Fixture data from docs/DATA_MODEL.md "Example normalized data":
 * XL: Bust 45-47", Length 30.5", Shoulder 18", Sleeve 25.5"
 * → chest: { min: 114.3, max: 119.38 }, length: 77.47,
 *   shoulder: 45.72, sleeve: 64.77 (all unit 'cm')
 */

import { describe, expect, it } from 'vitest';
import type { FitProfile, Product, ProductSize } from '@fit/types';
import { ENGINE_VERSION } from '@fit/types';
import { evaluate } from './evaluate.js';

/**
 * R003-shaped normalized fixture (DATA_MODEL.md canonical example).
 * All measurements in cm — the normalized contract.
 */
const R003_FIXTURE: ProductSize[] = [
  {
    id: 'size-xl',
    productId: 'product-fixture',
    label: 'XL',
    measurements: [
      { type: 'chest', min: 114.3, max: 119.38, unit: 'cm' },
      { type: 'length', value: 77.47, unit: 'cm' },
      { type: 'shoulder', value: 45.72, unit: 'cm' },
      { type: 'sleeve', value: 64.77, unit: 'cm' },
    ],
    source: 'text',
  },
];

/**
 * Top-category profile with FIT_ENGINE measurement importance weights.
 * length 0.30, shoulder 0.25, chest 0.20, sleeve 0.20, waist 0.05
 */
const TOP_PROFILE: FitProfile = {
  id: 'profile-smoke',
  userId: 'user-smoke',
  name: 'Smoke Test Profile',
  garmentCategory: 'top',
  preferredFit: 'regular',
  unit: 'cm',
  requirements: [
    { type: 'length', min: 75, max: 80, target: 77.5, tolerance: 2.5, weight: 0.30, required: true },
    { type: 'shoulder', min: 44, max: 48, target: 46, tolerance: 2, weight: 0.25, required: true },
    { type: 'chest', min: 110, max: 120, target: 115, tolerance: 5, weight: 0.20, required: true },
    { type: 'sleeve', min: 62, max: 68, target: 65, tolerance: 3, weight: 0.20, required: true },
    { type: 'waist', min: 90, max: 110, target: 100, tolerance: 10, weight: 0.05, required: false },
  ],
};

const FIXTURE_PRODUCT: Product = {
  id: 'product-fixture',
  marketplace: 'temu',
  url: 'https://example.com/product/smoke',
  title: 'Smoke Test Shirt',
};

describe('T04 smoke spec', () => {
  it('Test 1: complete FitEvaluation from R003-shaped fixture data', () => {
    const result = evaluate(TOP_PROFILE, FIXTURE_PRODUCT, R003_FIXTURE);

    // Recommended size present
    expect(result.recommendedSize).toBe('XL');

    // Score present in 0..100
    expect(result.score).toBeDefined();
    expect(result.score!).toBeGreaterThanOrEqual(0);
    expect(result.score!).toBeLessThanOrEqual(100);

    // Measurements non-empty with per-measurement statuses
    expect(result.measurements.length).toBeGreaterThan(0);
    for (const m of result.measurements) {
      expect(['match', 'close', 'miss', 'unavailable']).toContain(m.status);
      expect(typeof m.weight).toBe('number');
    }

    // Warnings present (at least overall-fit entry)
    expect(result.warnings.length).toBeGreaterThan(0);

    // Confidence one of high/medium/low
    expect(['high', 'medium', 'low']).toContain(result.confidence);

    // Engine version matches
    expect(result.engineVersion).toBe(ENGINE_VERSION);
  });

  it('Test 2: determinism — evaluate twice on identical inputs produces deep-equal results', () => {
    const result1 = evaluate(TOP_PROFILE, FIXTURE_PRODUCT, R003_FIXTURE);
    const result2 = evaluate(TOP_PROFILE, FIXTURE_PRODUCT, R003_FIXTURE);

    expect(result1).toEqual(result2);
  });

  it('Test 3: insufficient-data — required measurement absent from only size → no recommendation', () => {
    const requiredOnlyProfile: FitProfile = {
      ...TOP_PROFILE,
      requirements: [
        { type: 'chest', min: 110, max: 120, target: 115, tolerance: 5, weight: 1, required: true },
      ],
    };

    // Size without chest measurement
    const noChestSize: ProductSize[] = [
      {
        id: 'size-no-chest',
        productId: 'product-fixture',
        label: 'M',
        measurements: [
          { type: 'length', value: 74, unit: 'cm' },
        ],
        source: 'text',
      },
    ];

    const result = evaluate(requiredOnlyProfile, FIXTURE_PRODUCT, noChestSize);

    expect(result.recommendedSize).toBeUndefined();
    expect(result.score).toBeUndefined();
    expect(result.confidence).toBe('insufficient');
    expect(result.measurements).toEqual([]);
  });

  it('Test 4: unavailable — non-required measurement absent → status unavailable in measurements', () => {
    const result = evaluate(TOP_PROFILE, FIXTURE_PRODUCT, R003_FIXTURE);

    // waist is in the profile but not in the fixture → unavailable
    const waist = result.measurements.find((m) => m.type === 'waist');
    expect(waist).toBeDefined();
    expect(waist!.status).toBe('unavailable');
    expect(waist!.score).toBeUndefined();
  });
});
