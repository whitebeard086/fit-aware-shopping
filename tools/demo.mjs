#!/usr/bin/env node
/**
 * tools/demo.mjs — Phase 1 S05 deliverable.
 *
 * Plain Node ESM on built dist — no tsx, no --strip-types, no new dependencies.
 * Proves the full R003 journey: chart text → parseChartText → normalizeChart → evaluate.
 * Prints a complete FitEvaluation twice (byte-identical determinism proof).
 * Also prints an insufficient-data scenario (required measurement missing from all sizes).
 *
 * PREREQUISITE: `nx build measurements fit-engine` must have been run first.
 * The script fails loudly with a clear message if the dist builds are missing.
 */

import { readFileSync } from 'node:fs';

// ---------------------------------------------------------------------------
// Dist import guard — fail loudly if builds are missing
// ---------------------------------------------------------------------------
let parseChartText, normalizeChart;
try {
  const measurementsMod = await import(
    '../packages/measurements/dist/index.js'
  );
  parseChartText = measurementsMod.parseChartText;
  normalizeChart = measurementsMod.normalizeChart;
} catch {
  console.error(
    'ERROR: Could not load measurements dist. Run: pnpm exec nx build measurements',
  );
  process.exit(1);
}

let evaluate, fitCategory, DEFAULT_CONFIG, ENGINE_VERSION;
try {
  const fitEngineMod = await import(
    '../packages/fit-engine/dist/index.js'
  );
  evaluate = fitEngineMod.evaluate;
  fitCategory = fitEngineMod.fitCategory;
  DEFAULT_CONFIG = fitEngineMod.DEFAULT_CONFIG;
  ENGINE_VERSION = fitEngineMod.ENGINE_VERSION;
} catch {
  console.error(
    'ERROR: Could not load fit-engine dist. Run: pnpm exec nx build fit-engine',
  );
  process.exit(1);
}

// ---------------------------------------------------------------------------
// R003 chart text — the canonical example from docs/DATA_MODEL.md
// ---------------------------------------------------------------------------
const R003_CHART_TEXT = 'XL: Bust 45-47", Length 30.5", Shoulder 18", Sleeve 25.5"';

// ---------------------------------------------------------------------------
// Scenario A — full R003 journey with a top-category profile
// ---------------------------------------------------------------------------

/**
 * Top-category profile matching FIT_ENGINE measurement importance weights:
 * length 0.30, shoulder 0.25, chest 0.20, sleeve 0.20, waist 0.05
 */
const TOP_PROFILE = {
  id: 'profile-demo',
  userId: 'user-demo',
  name: 'Demo Profile',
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

const DEMO_PRODUCT = {
  id: 'product-demo',
  marketplace: 'temu',
  url: 'https://example.com/product/demo',
  title: 'Demo Shirt',
};

/**
 * Converts NormalizedSize[] (from measurements) to ProductSize[] (for fit-engine).
 * The evaluate() function expects ProductSize with SizeMeasurement entries.
 */
function toProductSizes(normalizedSizes, productId) {
  let sizeIdx = 0;
  return normalizedSizes.map((ns) => ({
    id: `size-${sizeIdx++}`,
    productId,
    label: ns.label,
    measurements: ns.measurements.map((m) => ({
      type: m.type,
      value: m.value,
      min: m.min,
      max: m.max,
      unit: m.unit,
      rawLabel: m.rawLabel,
      rawValue: m.rawValue,
    })),
    source: 'text',
  }));
}

function runScenarioA() {
  // Step 1: Parse the R003 chart text
  const structured = parseChartText(R003_CHART_TEXT);

  // Step 2: Normalize to canonical cm
  const normalized = normalizeChart(structured);

  // Step 3: Convert NormalizedSize[] → ProductSize[]
  const productSizes = toProductSizes(normalized.sizes, DEMO_PRODUCT.id);

  // Step 4: Evaluate
  const result = evaluate(TOP_PROFILE, DEMO_PRODUCT, productSizes);

  // Step 5: Print the complete FitEvaluation
  console.log('=== Scenario A: Full R003 Journey ===');
  console.log(`Chart text:  ${R003_CHART_TEXT}`);
  console.log(`Engine:      ${ENGINE_VERSION}`);
  console.log(`Category:    ${fitCategory((result.score ?? 0) * 100, DEFAULT_CONFIG)}`);
  console.log();
  console.log(JSON.stringify(result, null, 2));
  console.log();

  return result;
}

// ---------------------------------------------------------------------------
// Scenario B — insufficient data (required measurement missing from all sizes)
// ---------------------------------------------------------------------------

function runScenarioB() {
  const REQUIRED_ONLY_PROFILE = {
    id: 'profile-required',
    userId: 'user-demo',
    name: 'Required-Only Profile',
    garmentCategory: 'top',
    preferredFit: 'regular',
    unit: 'cm',
    requirements: [
      { type: 'chest', min: 110, max: 120, target: 115, tolerance: 5, weight: 1, required: true },
    ],
  };

  const NO_CHEST_SIZE = [
    {
      id: 'size-no-chest',
      productId: 'product-demo',
      label: 'M',
      measurements: [{ type: 'length', value: 74, unit: 'cm' }],
      source: 'text',
    },
  ];

  const result = evaluate(REQUIRED_ONLY_PROFILE, DEMO_PRODUCT, NO_CHEST_SIZE);

  console.log('=== Scenario B: Insufficient Data ===');
  console.log('Profile requires chest, but no size has it.');
  console.log();
  console.log(JSON.stringify(result, null, 2));
  console.log();

  return result;
}

// ---------------------------------------------------------------------------
// Main — run both scenarios, print determinism proof
// ---------------------------------------------------------------------------

console.log(`Fit-Aware Shopping — Phase 1 Demo`);
console.log(`Engine version: ${ENGINE_VERSION}`);
console.log();

// Run scenario A twice for determinism proof
const result1 = runScenarioA();
const result2 = runScenarioA();

// Byte-identical check
const json1 = JSON.stringify(result1);
const json2 = JSON.stringify(result2);
if (json1 === json2) {
  console.log('=== Determinism Proof ===');
  console.log('Two consecutive runs produced byte-identical output: PASS');
} else {
  console.error('=== Determinism Proof FAILED ===');
  console.error('Outputs differ — this should never happen with a deterministic engine.');
  process.exit(1);
}

console.log();

// Scenario B
runScenarioB();

console.log('=== All scenarios passed ===');
process.exit(0);
