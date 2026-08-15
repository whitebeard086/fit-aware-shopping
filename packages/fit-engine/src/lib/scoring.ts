/**
 * Per-measurement scoring functions.
 *
 * Implements:
 * - measurementScore: plateau + linear falloff (D-01)
 * - overlapMidpoint: range overlap scoring (D-02)
 * - scoreForRequirement: combines the above for a single requirement
 */

/**
 * Scores a single measurement value against an acceptable range.
 *
 * Implements D-01 plateau + linear falloff:
 * - Inside the acceptable range [min, max]: score 1.0 (plateau)
 * - Outside but within tolerance of the plateau edge: linear falloff to 0
 * - Beyond tolerance: score 0
 * - No tolerance (undefined): step function (1 inside, 0 outside)
 *
 * @param value - The measurement value to score
 * @param acceptable - The acceptable range {min, max}
 * @param tolerance - Optional tolerance for falloff zone
 * @returns Score between 0 and 1
 */
export function measurementScore(
  value: number,
  acceptable: { min: number; max: number },
  tolerance?: number,
): number {
  const { min, max } = acceptable;

  // Inside plateau → full score
  if (value >= min && value <= max) return 1;

  const tol = tolerance ?? 0;

  // No tolerance → step function
  if (tol === 0) return 0;

  // Outside plateau, linear falloff
  if (value > max) {
    return Math.max(0, 1 - (value - max) / tol);
  }
  return Math.max(0, 1 - (min - value) / tol);
}

/**
 * Computes the midpoint of the overlap between a seller range and acceptable range.
 *
 * Implements D-02:
 * - When ranges overlap: return the midpoint of the overlap
 * - When no overlap (empty overlap rule A2): return the nearest seller edge
 *
 * @param s1 - Lower bound of seller range
 * @param s2 - Upper bound of seller range
 * @param a - Lower bound of acceptable range
 * @param b - Upper bound of acceptable range
 * @returns The scored value and overlap info
 */
export function overlapMidpoint(
  s1: number,
  s2: number,
  a: number,
  b: number,
): { value: number; overlap: [number, number] | null } {
  const lo = Math.max(s1, a);
  const hi = Math.min(s2, b);

  if (lo <= hi) {
    return { value: (lo + hi) / 2, overlap: [lo, hi] };
  }

  // Empty overlap → nearest edge of seller range (A2)
  const distLo = Math.abs(s1 - b);
  const distHi = Math.abs(s2 - a);
  return distLo <= distHi ? { value: s1, overlap: null } : { value: s2, overlap: null };
}

/**
 * Returns the status string for a given score.
 */
export function scoreStatus(score: number | undefined): 'match' | 'close' | 'miss' | 'unavailable' {
  if (score === undefined) return 'unavailable';
  if (score === 1) return 'match';
  if (score > 0) return 'close';
  return 'miss';
}

/**
 * Scores a requirement against a seller's measurement.
 *
 * @param requirement - The user's fit requirement
 * @param seller - The seller's measurement (single value or range)
 * @returns The score and status
 */
export function scoreForRequirement(
  requirement: {
    min?: number;
    max?: number;
    target?: number;
    tolerance?: number;
  },
  seller: { value?: number; min?: number; max?: number },
): { score: number | undefined; status: 'match' | 'close' | 'miss' | 'unavailable' } {
  // No seller data → unavailable
  if (seller.value === undefined && seller.min === undefined && seller.max === undefined) {
    return { score: undefined, status: 'unavailable' };
  }

  // Compute acceptable range from requirement
  const { min, max, target, tolerance } = requirement;

  let acceptable: { min: number; max: number } | null;

  if (target !== undefined && tolerance !== undefined) {
    if (min !== undefined && max !== undefined) {
      const lower = Math.max(min, target - tolerance);
      const upper = Math.min(max, target + tolerance);
      if (lower > upper) {
        // Inverted bounds → unscorable → score 0
        return { score: 0, status: 'miss' };
      }
      acceptable = { min: lower, max: upper };
    } else {
      acceptable = { min: target - tolerance, max: target + tolerance };
    }
  } else if (min !== undefined && max !== undefined) {
    acceptable = { min, max };
  } else if (min !== undefined) {
    acceptable = { min, max: Infinity };
  } else if (max !== undefined) {
    acceptable = { min: -Infinity, max };
  } else {
    return { score: 0, status: 'miss' };
  }

  // Score the seller measurement
  let score: number;

  if (seller.value !== undefined) {
    // Single value
    score = measurementScore(seller.value, acceptable, tolerance);
  } else if (seller.min !== undefined && seller.max !== undefined) {
    // Seller range
    const midpoint = overlapMidpoint(seller.min, seller.max, acceptable.min, acceptable.max);
    score = measurementScore(midpoint.value, acceptable, tolerance);
  } else if (seller.min !== undefined) {
    // Only seller min — treat as single value
    score = measurementScore(seller.min, acceptable, tolerance);
  } else {
    // Only seller max — treat as single value
    score = measurementScore(seller.max!, acceptable, tolerance);
  }

  return { score, status: scoreStatus(score) };
}

/**
 * Computes the weighted score for a size across multiple requirements.
 *
 * Implements the FIT_ENGINE formula: sum(score * weight) / sum(applicable weights)
 * Applicability rule (A4): weight > 0 OR required flag true
 *
 * @param entries - Parallel array of { score, weight } per requirement
 * @param requiredFlags - Parallel array of required flags per requirement
 * @param scorePrecision - Number of decimal places for rounding
 * @returns The weighted score, or null when no measurements are applicable
 */
export function weightedScore(
  entries: { score: number | undefined; weight: number }[],
  requiredFlags: boolean[],
  scorePrecision: number,
): number | null {
  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const required = requiredFlags[i]!;

    // Applicability rule (A4): weight > 0 OR required
    if (entry.score === undefined || (entry.weight <= 0 && !required)) {
      continue;
    }

    numerator += entry.score * entry.weight;
    denominator += entry.weight;
  }

  if (denominator === 0) return null;

  const raw = numerator / denominator;
  // Round once at output boundary (Pitfall 1)
  const factor = 10 ** scorePrecision;
  const rounded = Math.round(raw * factor) / factor;
  // Clamp to 0..100
  return Math.max(0, Math.min(100, rounded));
}
