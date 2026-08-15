/**
 * Label-to-MeasurementType whitelist mapping.
 *
 * Data-driven per `docs/EXTRACTION.md` — marketplace-agnostic (ADR-006).
 * Raw seller labels are normalized (lowercased, punctuation/whitespace stripped)
 * before lookup. Unknown labels resolve to `null` (callers reject with
 * UNKNOWN_LABEL diagnostic per D-12).
 *
 * @packageDocumentation
 */

import type { MeasurementType } from '@fit/types';

/**
 * Whitelist table mapping normalized label keys to canonical MeasurementType.
 *
 * Keys are lowercase with punctuation and whitespace stripped.
 * Multiple seller labels can map to the same canonical type
 * (e.g. "bust" and "chest width" both map to "chest").
 */
const LABEL_TABLE: Record<string, MeasurementType> = {
  bust: 'chest',
  chest: 'chest',
  'chest width': 'chest',
  'across shoulder': 'shoulder',
  shoulder: 'shoulder',
  'shoulder width': 'shoulder',
  'body length': 'length',
  'shirt length': 'length',
  length: 'length',
  'arm length': 'sleeve',
  'sleeve length': 'sleeve',
  sleeve: 'sleeve',
  waist: 'waist',
  hip: 'hip',
  inseam: 'inseam',
  rise: 'rise',
  thigh: 'thigh',
  'leg opening': 'leg_opening',
};

/**
 * Normalize a label string for lookup: lowercase and strip punctuation/whitespace.
 *
 * @param label - The raw label string.
 * @returns The normalized key for LABEL_TABLE lookup.
 */
function normalizeLabelKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/-/g, ' ')           // hyphens → spaces
    .replace(/[^a-z0-9\s]/g, '') // strip remaining punctuation
    .replace(/\s+/g, ' ')        // normalize whitespace to single space
    .trim();
}

/**
 * Resolve a raw seller label to a canonical MeasurementType.
 *
 * @param label - The raw label string from the seller chart.
 * @returns The canonical MeasurementType, or `null` if the label is unknown.
 */
export function resolveLabel(label: string): MeasurementType | null {
  const key = normalizeLabelKey(label);
  return LABEL_TABLE[key] ?? null;
}

/**
 * The set of all known label keys (normalized form) for external validation.
 */
export const KNOWN_LABEL_KEYS: ReadonlySet<string> = new Set(
  Object.keys(LABEL_TABLE),
);
