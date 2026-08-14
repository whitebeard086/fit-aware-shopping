/**
 * @fit/types — canonical domain model for the fit-aware shopping workspace.
 *
 * Transcribed 1:1 from `docs/DATA_MODEL.md`. This package is the single source
 * of truth for the domain vocabulary (measurement types, profiles, products,
 * size measurements, fit evaluations) and carries zero runtime dependencies by
 * design (ADR-004 isolation; enforced by the `scope:pure` module boundary).
 */
export type { MeasurementType, CanonicalUnit } from './lib/measurement.js';
export {
  CANONICAL_UNIT,
  type MeasurementRequirement,
  type SizeMeasurement,
} from './lib/measurement.js';
export type { FitProfile } from './lib/profile.js';
export type { Product, ProductSize } from './lib/product.js';
export {
  ENGINE_VERSION,
  type FitEvaluation,
  type MeasurementEvaluation,
} from './lib/evaluation.js';
