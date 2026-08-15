/**
 * Fit evaluation orchestrator.
 *
 * Composes scoring, ranking, confidence, and warnings into a deterministic
 * FitEvaluation. This is the Phase 1 public entry point for the fit engine.
 *
 * Implements:
 * - evaluate(): the public engine entry point (D-10, determinism per Pitfall 3)
 * - Per-size confidence via completenessForSize (D-07/D-08/D-09)
 * - Required-measurement exclusion before ranking (D-09)
 * - Overall insufficient-data when no size is viable (D-10)
 * - Warnings taxonomy (close/miss explanations)
 */

import type {
  FitEvaluation,
  FitProfile,
  MeasurementEvaluation,
  MeasurementType,
  Product,
  ProductSize,
} from '@fit/types';
import { ENGINE_VERSION } from '@fit/types';
import { completenessForSize, type ConfidenceLevel } from './confidence.js';
import { DEFAULT_CONFIG, fitCategory, type EngineConfig, validateConfig } from './config.js';
import { scoreForRequirement, weightedScore } from './scoring.js';
import { compareSizes } from './rank.js';
import { measurementLabel, warningForRangeDistance, warningForTargetDelta } from './warnings.js';

/**
 * The default fit engine configuration.
 */
export { DEFAULT_CONFIG };

/**
 * Evaluates a product's sizes against a user's fit profile.
 *
 * Deterministic: same input → same FitEvaluation (no Math.random/Date.now/network).
 * Round once at output boundary to scorePrecision (Pitfall 3).
 *
 * @param profile - The user's fit profile with measurement requirements
 * @param product - The product being evaluated
 * @param sizes - Array of product sizes (all measurements must be unit 'cm')
 * @param config - Optional engine configuration overrides
 * @returns FitEvaluation with recommended size, score, confidence, measurements, warnings
 * @throws TypeError when sizes is null/non-array (programmer error)
 */
export function evaluate(
  profile: FitProfile,
  product: Product,
  sizes: ProductSize[],
  config: EngineConfig = DEFAULT_CONFIG,
): FitEvaluation {
  // Validate config on entry (programmer error)
  validateConfig(config);

  // Non-array/null sizes → TypeError (programmer error, probe #4)
  if (!Array.isArray(sizes)) {
    throw new TypeError('sizes must be an array');
  }

  // Empty sizes array → no viable sizes → D-10 outcome (probe #4)
  if (sizes.length === 0) {
    return {
      productId: product.id,
      confidence: 'insufficient',
      measurements: [],
      warnings: [],
      engineVersion: ENGINE_VERSION,
    };
  }

  const requirements = profile.requirements;

  // Per-size evaluation: compute scores, confidence, and collect viable sizes
  type SizeEval = {
    size: ProductSize;
    score: number | null;
    level: ConfidenceLevel;
    measurements: MeasurementEvaluation[];
    warnings: string[];
    viable: boolean;
  };

  const evaluations: SizeEval[] = [];

  for (const size of sizes) {
    const sizeMeasurements = new Map<MeasurementType, (typeof size.measurements)[number]>();
    for (const sm of size.measurements) {
      sizeMeasurements.set(sm.type, sm);
    }

    // Per-requirement scoring
    const measurementEvals: MeasurementEvaluation[] = [];
    const scoreEntries: { score: number | undefined; weight: number }[] = [];
    const requiredFlags: boolean[] = [];
    const closeMissWarnings: string[] = [];

    for (const req of requirements) {
      const seller = sizeMeasurements.get(req.type);

      if (!seller) {
        // Missing measurement → unavailable (R004: never a match)
        measurementEvals.push({
          type: req.type,
          status: 'unavailable',
          weight: req.weight,
        });
        // unavailable → score undefined, not counted in weighted score (A4)
        scoreEntries.push({ score: undefined, weight: req.weight });
        requiredFlags.push(req.required);
        continue;
      }

      const result = scoreForRequirement(
        {
          min: req.min,
          max: req.max,
          target: req.target,
          tolerance: req.tolerance,
        },
        {
          value: seller.value,
          min: seller.min,
          max: seller.max,
        },
      );

      // Generate explanation for close/miss states
      let explanation: string | undefined;
      if (result.status === 'close' || result.status === 'miss') {
        const label = measurementLabel(req.type);
        // Compute delta for explanation
        const sellerVal = seller.value ?? ((seller.min ?? 0) + (seller.max ?? 0)) / 2;
        const targetVal = req.target;
        if (targetVal !== undefined) {
          const delta = Math.abs(sellerVal - targetVal);
          const wider = sellerVal > targetVal;
          explanation = warningForTargetDelta(label, delta, wider);
        } else {
          // Use range-based warning
          const combined = combinedBoundsForWarning(req);
          if (combined) {
            const outsideAbove = sellerVal > combined.max;
            const distance = outsideAbove
              ? sellerVal - combined.max
              : combined.min - sellerVal;
            explanation = warningForRangeDistance(label, Math.abs(distance), outsideAbove);
          }
        }
        if (explanation) closeMissWarnings.push(explanation);
      }

      measurementEvals.push({
        type: req.type,
        status: result.status,
        score: result.score,
        weight: req.weight,
        explanation,
      });

      scoreEntries.push({ score: result.score, weight: req.weight });
      requiredFlags.push(req.required);
    }

    // Compute weighted score (null if no applicable measurements)
    const score = weightedScore(scoreEntries, requiredFlags, config.scorePrecision);

    // Compute confidence (per-size)
    const applicableItems = requirements.map((r) => ({
      type: r.type,
      weight: r.weight,
      required: r.required,
    }));
    const availableTypes = new Set(
      size.measurements.map((sm) => sm.type),
    );
    const completeness = completenessForSize(applicableItems, availableTypes);

    // Check if size is viable (D-09: required-missing → excluded from ranking)
    const viable = completeness.missingRequired.length === 0 && score !== null;

    evaluations.push({
      size,
      score,
      level: completeness.level,
      measurements: measurementEvals,
      warnings: closeMissWarnings,
      viable,
    });
  }

  // Filter to viable sizes and rank (D-06)
  const viableSizes = evaluations.filter((e) => e.viable);

  if (viableSizes.length === 0) {
    // D-10: no viable size → insufficient-data outcome
    return {
      productId: product.id,
      confidence: 'insufficient',
      measurements: [],
      warnings: [],
      engineVersion: ENGINE_VERSION,
    };
  }

  // Rank viable sizes by total-order comparator (score desc, confidence desc, size order asc)
  const ranked = [...viableSizes].sort((a, b) =>
    compareSizes(
      { score: a.score!, confidence: a.level, label: a.size.label },
      { score: b.score!, confidence: b.level, label: b.size.label },
      config.tieEpsilon,
    ),
  );

  const winner = ranked[0]!;

  // Build overall-fit warning as first entry
  const overallFitWarning = `Overall fit: ${fitCategory(winner.score! * 100, config)} (${winner.score! * 100}%).`;

  return {
    productId: product.id,
    recommendedSize: winner.size.label,
    score: winner.score ?? undefined,
    confidence: winner.level,
    measurements: winner.measurements,
    warnings: [overallFitWarning, ...winner.warnings],
    engineVersion: ENGINE_VERSION,
  };
}

/**
 * Helper to compute combined bounds for warning generation.
 * Internal — not exported.
 */
function combinedBoundsForWarning(req: {
  min?: number;
  max?: number;
  target?: number;
  tolerance?: number;
}): { min: number; max: number } | null {
  const { min, max, target, tolerance } = req;

  if (target !== undefined && tolerance !== undefined) {
    if (min !== undefined && max !== undefined) {
      const lower = Math.max(min, target - tolerance);
      const upper = Math.min(max, target + tolerance);
      if (lower > upper) return null;
      return { min: lower, max: upper };
    }
    return { min: target - tolerance, max: target + tolerance };
  }

  if (min !== undefined && max !== undefined) {
    return { min, max };
  }

  if (min !== undefined) {
    return { min, max: Infinity };
  }

  if (max !== undefined) {
    return { min: -Infinity, max };
  }

  return null;
}
