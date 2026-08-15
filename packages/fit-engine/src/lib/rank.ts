/**
 * Total-order size comparator for deterministic ranking.
 *
 * Implements D-06: score desc, then confidence desc, then size order asc.
 * Never relies on Array.prototype.sort stability (Pitfall 3).
 */

import type { ConfidenceLevel } from './confidence.js';

export type { ConfidenceLevel } from './confidence.js';

/**
 * Rank mapping for confidence levels.
 * Higher number = higher confidence.
 */
const CONFIDENCE_RANK: Record<ConfidenceLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
  insufficient: 0,
};

/**
 * Fixed rank table for standard size labels (A7).
 * Case-insensitive, prefix-stripped.
 */
const SIZE_RANK_TABLE: Record<string, number> = {
  xs: 0,
  s: 1,
  m: 2,
  l: 3,
  xl: 4,
  xxl: 5,
  '2xl': 5, // alias: 2XL == XXL
  '3xl': 6,
  '4xl': 7,
  '5xl': 8,
  '6xl': 9,
};

/**
 * Strips a leading "Size" or "SIZE" prefix and whitespace from a label.
 */
function stripPrefix(label: string): string {
  return label.replace(/^\s*(?:Size|SIZE)\s+/i, '').trim();
}

/**
 * Converts a size label to a numeric order for sorting.
 *
 * - Standard sizes (XS..6XL) via the rank table
 * - Numeric labels (10, 12, 14) sort numerically
 * - Unknown labels fall back to lexicographic order (A7)
 */
export function sizeOrder(label: string): number {
  const cleaned = stripPrefix(label).toLowerCase();

  // Check the fixed rank table
  if (cleaned in SIZE_RANK_TABLE) {
    return SIZE_RANK_TABLE[cleaned]!;
  }

  // Numeric labels — parse leading integer and sort numerically
  const numericMatch = cleaned.match(/^(\d+)/);
  if (numericMatch) {
    return parseInt(numericMatch[1]!, 10);
  }

  // Lexicographic fallback for unknown labels
  // Use a high base to ensure unknowns sort after known sizes
  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) {
    hash = (hash * 31 + cleaned.charCodeAt(i)) | 0;
  }
  return 1000 + (hash >>> 0) % 1000;
}

/**
 * Total-order comparator for size ranking.
 *
 * Implements D-06: score desc, then confidence desc, then size order asc.
 * All three keys are compared so ordering never depends on sort stability.
 *
 * @returns Negative if a ranks first, positive if b ranks first, 0 if equal
 */
export function compareSizes(
  a: { score: number; confidence: ConfidenceLevel; label: string },
  b: { score: number; confidence: ConfidenceLevel; label: string },
  tieEpsilon: number,
): number {
  // Score descending (higher score first)
  const scoreDiff = b.score - a.score;
  if (Math.abs(scoreDiff) > tieEpsilon) {
    return scoreDiff > 0 ? 1 : -1;
  }

  // Confidence descending (higher confidence first)
  const confDiff = CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence];
  if (confDiff !== 0) {
    return confDiff > 0 ? 1 : -1;
  }

  // Size order ascending (smaller size first)
  const sizeDiff = sizeOrder(a.label) - sizeOrder(b.label);
  // WR-04: break hash collisions for unknown labels with lexicographic tiebreaker
  if (sizeDiff === 0 && a.label !== b.label) {
    return a.label < b.label ? -1 : 1;
  }
  return sizeDiff;
}
