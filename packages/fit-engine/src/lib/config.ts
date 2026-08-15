import { ENGINE_VERSION } from '@fit/types';

/**
 * Configuration for the fit engine's scoring behavior.
 *
 * `fitCategories` defines the thresholds and labels for fit classification.
 * `tieEpsilon` is the tolerance for treating scores as effectively tied.
 * `scorePrecision` is the number of decimal places for the final score.
 */
export type EngineConfig = {
  fitCategories: { threshold: number; label: string }[];
  tieEpsilon: number;
  scorePrecision: number;
};

/**
 * Default fit engine configuration.
 *
 * Thresholds from docs/FIT_ENGINE.md: 90 excellent, 80 good, 70 acceptable,
 * 60 poor, 0 very poor.
 */
export const DEFAULT_CONFIG: EngineConfig = {
  fitCategories: [
    { threshold: 90, label: 'excellent' },
    { threshold: 80, label: 'good' },
    { threshold: 70, label: 'acceptable' },
    { threshold: 60, label: 'poor' },
    { threshold: 0, label: 'very poor' },
  ],
  tieEpsilon: 1e-6,
  scorePrecision: 4,
};

/**
 * Validates an EngineConfig object.
 *
 * Throws TypeError if:
 * - fitCategories is empty
 * - thresholds are not in descending order (each must be strictly greater than the next)
 * - tieEpsilon is negative or NaN
 * - scorePrecision is not a positive integer
 */
export function validateConfig(cfg: EngineConfig): void {
  if (!cfg.fitCategories || cfg.fitCategories.length === 0) {
    throw new TypeError('fitCategories must not be empty');
  }

  for (let i = 0; i < cfg.fitCategories.length - 1; i++) {
    if (cfg.fitCategories[i]!.threshold <= cfg.fitCategories[i + 1]!.threshold) {
      throw new TypeError(
        `fitCategories thresholds must be in descending order: ${cfg.fitCategories[i]!.threshold} <= ${cfg.fitCategories[i + 1]!.threshold}`,
      );
    }
  }

  if (typeof cfg.tieEpsilon !== 'number' || cfg.tieEpsilon < 0 || Number.isNaN(cfg.tieEpsilon)) {
    throw new TypeError('tieEpsilon must be a non-negative number');
  }

  if (
    typeof cfg.scorePrecision !== 'number' ||
    cfg.scorePrecision <= 0 ||
    !Number.isInteger(cfg.scorePrecision)
  ) {
    throw new TypeError('scorePrecision must be a positive integer');
  }
}

/**
 * Returns the fit category label for a given score.
 *
 * The first category whose threshold the score passes (>=) is returned.
 * Falls back to the final entry's label.
 */
export function fitCategory(score: number, cfg: EngineConfig = DEFAULT_CONFIG): string {
  for (const { threshold, label } of cfg.fitCategories) {
    if (score >= threshold) return label;
  }
  return cfg.fitCategories[cfg.fitCategories.length - 1]!.label;
}

export { ENGINE_VERSION };
