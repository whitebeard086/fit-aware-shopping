/**
 * Combined bounds computation for the acceptable range.
 *
 * Implements D-03: the user's acceptable range is derived as combined bounds:
 * - When both min/max and target/tolerance are present:
 *   [max(min, target - tolerance), min(max, target + tolerance)]
 * - When only min/max: use that range
 * - When only target/tolerance: use [target - tolerance, target + tolerance]
 * - When inverted (max of lower > min of upper): null (unscorable)
 */

/**
 * Computes the combined acceptable range from a requirement's bounds.
 *
 * Returns null when the combined bounds are inverted (unscorable).
 */
export function combinedBounds(requirement: {
  min?: number;
  max?: number;
  target?: number;
  tolerance?: number;
}): { min: number; max: number } | null {
  const { min, max, target, tolerance } = requirement;

  if (target !== undefined && tolerance !== undefined) {
    if (min !== undefined && max !== undefined) {
      // Combined bounds: stricter bounds win
      const lower = Math.max(min, target - tolerance);
      const upper = Math.min(max, target + tolerance);
      if (lower > upper) return null;
      return { min: lower, max: upper };
    }
    // Only target/tolerance
    return { min: target - tolerance, max: target + tolerance };
  }

  if (min !== undefined && max !== undefined) {
    // Only min/max
    return { min, max };
  }

  if (min !== undefined) {
    // Only min — single bound, no upper limit
    return { min, max: Infinity };
  }

  if (max !== undefined) {
    // Only max — single bound, no lower limit
    return { min: -Infinity, max };
  }

  // No bounds at all — unscorable
  return null;
}
