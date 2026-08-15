/**
 * @fit/fit-engine — deterministic scoring core for fit-aware shopping.
 *
 * Zero runtime dependencies. Imports ONLY from @fit/types.
 * Implements D-01 (plateau + falloff), D-02 (overlap midpoint),
 * D-03 (combined bounds), D-04/D-05 (config + validation),
 * D-06 (total-order comparator), D-07/D-08/D-09/D-10 (confidence/insufficient-data).
 */
export { ENGINE_VERSION } from './lib/config.js';
export {
  DEFAULT_CONFIG,
  fitCategory,
  validateConfig,
  type EngineConfig,
} from './lib/config.js';
export { combinedBounds } from './lib/acceptable-range.js';
export {
  measurementScore,
  overlapMidpoint,
  scoreForRequirement,
  scoreStatus,
  weightedScore,
} from './lib/scoring.js';
export { compareSizes, sizeOrder } from './lib/rank.js';
export { completenessForSize, type ConfidenceLevel } from './lib/confidence.js';
export {
  measurementLabel,
  warningForRangeDistance,
  warningForTargetDelta,
} from './lib/warnings.js';
export { evaluate } from './lib/evaluate.js';
