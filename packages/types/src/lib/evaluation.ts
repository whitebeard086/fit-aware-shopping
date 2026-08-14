import type { MeasurementType } from './measurement.js';

/**
 * Per-measurement verdict produced by the fit engine (S03).
 *
 * Transcribed 1:1 from docs/DATA_MODEL.md ("Fit evaluation").
 *
 * `status` is one of:
 * - `match` — the product measurement satisfies the requirement
 * - `close` — within tolerance but not a full match
 * - `miss` — outside the acceptable range
 * - `unavailable` — the product size has no measurement for this dimension
 */
export type MeasurementEvaluation = {
  type: MeasurementType;
  status: 'match' | 'close' | 'miss' | 'unavailable';
  score?: number;
  weight: number;
  explanation?: string;
};

/**
 * The engine version used to produce a fit evaluation.
 *
 * Semver string. Bump the major/minor/patch on ANY change to scoring
 * semantics — weights, tolerances, thresholds, or algorithms — even when the
 * shape of {@link FitEvaluation} is unchanged. It is deliberately independent
 * of the npm package version of `@fit/types` (types can evolve without the
 * engine changing and vice versa). It is persisted with every evaluation so
 * past recommendations can be reproduced or re-scored
 * (docs/DATA_MODEL.md, "Persistence guidance" item 6).
 *
 * This is the fit engine's version and must stay distinct from the
 * extraction/parser version (`parserVersion`), which is owned by
 * packages/measurements (S02) and tracks changes to chart parsing/normalization
 * logic. Keeping the two constants separate is what lets us distinguish "the
 * parser read the chart differently" from "the engine scored differently"
 * when debugging a regression.
 */
export const ENGINE_VERSION = '1.0.0';

/**
 * The result of scoring one product size against a user's fit profile.
 *
 * Transcribed 1:1 from docs/DATA_MODEL.md ("Fit evaluation").
 *
 * `recommendedSize` is the product size label the engine recommends (absent
 * when no size is satisfiable); `score` is the overall fit score; `confidence`
 * rates how trustworthy the recommendation is ("high" | "medium" | "low" |
 * "insufficient" — e.g. insufficient when too few measurements are available);
 * `measurements` holds one {@link MeasurementEvaluation} per dimension;
 * `warnings` lists human-readable caveats; `engineVersion` records the exact
 * engine semantics that produced this evaluation (see {@link ENGINE_VERSION}).
 */
export type FitEvaluation = {
  productId: string;
  recommendedSize?: string;
  score?: number;
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  measurements: MeasurementEvaluation[];
  warnings: string[];
  engineVersion: string;
};
