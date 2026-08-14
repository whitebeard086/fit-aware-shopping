/**
 * Canonical measurement vocabulary.
 *
 * Transcribed 1:1 from `docs/DATA_MODEL.md` ("Canonical measurement types" and
 * "Product size" sections). Do not redesign these shapes — packages/measurements
 * (S02), the fit engine (S03), and the API (M002) all compile against them.
 */

/**
 * The canonical set of body/garment measurement dimensions.
 *
 * V1 clothing categories focus on tops, especially shirts and T-shirts
 * (see docs/DATA_MODEL.md). Extending the union is a breaking change for any
 * consumer that switches on the discriminant.
 */
export type MeasurementType =
  | 'chest'
  | 'shoulder'
  | 'length'
  | 'sleeve'
  | 'waist'
  | 'hip'
  | 'inseam'
  | 'rise'
  | 'thigh'
  | 'leg_opening';

/**
 * Canonical unit system for all measurement values in the workspace.
 *
 * docs/DATA_MODEL.md ("Units") directs us to pick one internal canonical unit
 * and convert at ingestion time, always preserving the source unit and raw
 * representation. `cm` is the chosen canonical unit.
 */
export type CanonicalUnit = 'cm';

/**
 * The internal canonical unit for all normalized measurement values.
 *
 * Per docs/DATA_MODEL.md ("Units"): pick one internal canonical unit,
 * preferably centimeters; convert at ingestion time; always preserve source
 * unit and raw representation for audit/debugging; never infer a unit silently
 * when ambiguity exists. packages/measurements (S02) performs that conversion
 * and must emit values in this unit.
 */
export const CANONICAL_UNIT: CanonicalUnit = 'cm';

/**
 * A per-dimension constraint on a user's preferred garment fit.
 *
 * Do not assume every body measurement maps directly to garment measurement;
 * the profile should represent the user's preferred garment dimensions or
 * derived garment targets (docs/DATA_MODEL.md, "User fit profile").
 *
 * `min`/`max`/`target` are optional because a requirement may express only a
 * bound (e.g. `min`), only a point target, or a target with `tolerance`.
 * `weight` is the relative importance of this dimension in fit scoring and
 * `required` marks dimensions that must be satisfiable for a recommendation.
 */
export type MeasurementRequirement = {
  type: MeasurementType;
  min?: number;
  max?: number;
  target?: number;
  tolerance?: number;
  weight: number;
  required: boolean;
};

/**
 * One normalized measurement of a product size.
 *
 * `value` is a single point (e.g. a waist circumference); `min`/`max` capture
 * range charts (e.g. "Bust 45-47"", converted to cm). `unit` is always the
 * source unit as ingested — conversion to {@link CANONICAL_UNIT} happens in
 * packages/measurements (S02). `rawLabel`/`rawValue` preserve the original
 * chart text for audit and reprocessing (docs/DATA_MODEL.md, "Persistence
 * guidance").
 */
export type SizeMeasurement = {
  type: MeasurementType;
  value?: number;
  min?: number;
  max?: number;
  unit: 'cm' | 'in';
  rawLabel?: string;
  rawValue?: string;
};
