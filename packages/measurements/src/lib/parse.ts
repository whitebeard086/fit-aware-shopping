/**
 * Tolerant string parser for seller size-chart text.
 *
 * Converts R003-style chart text (e.g. "XL: Bust 45-47\", Length 30.5\"")
 * into StructuredSizeRow[] that feeds into normalizeChart (D-11 second path).
 *
 * The grammar is intentionally tolerant — it accepts multiple unit aliases,
 * range separators, and optional "Size" prefix. Input length is capped at
 * 10,000 UTF-16 code units (DoS guard, Security Domain V5).
 *
 * @packageDocumentation
 */

import type { StructuredSizeRow } from './types.js';

/** Maximum input length in UTF-16 code units (DoS guard). */
const MAX_INPUT_LENGTH = 10_000;

/** Unit aliases mapping to 'in'. */
const IN_ALIASES = new Set(['"', 'in', 'inch', 'inches']);

/** Unit aliases mapping to 'cm'. */
const CM_ALIASES = new Set(['cm', 'centimeter', 'centimeters']);

/**
 * Parse a unit token string into 'cm' or 'in', or undefined if unrecognized.
 */
function parseUnit(token: string): 'cm' | 'in' | undefined {
  const lower = token.toLowerCase().trim();
  if (IN_ALIASES.has(lower)) return 'in';
  if (CM_ALIASES.has(lower)) return 'cm';
  return undefined;
}

/**
 * Parse a number string, returning the numeric value or undefined if unparseable.
 */
function parseNumber(s: string): number | undefined {
  const trimmed = s.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parse a single measurement entry from chart text.
 *
 * Handles formats like:
 * - "Bust 45-47\""
 * - "Length 30.5\""
 * - "Shoulder 18 inches"
 * - "Chest: 100cm"
 * - "Waist 80 cm"
 */
function parseEntry(
  entry: string,
): {
  label: string;
  value?: number;
  min?: number;
  max?: number;
  unit?: 'cm' | 'in';
  rawLabel: string;
  rawValue: string;
} | null {
  const trimmed = entry.trim();
  if (trimmed === '') return null;

  // Try range pattern: label <separator> number <range-sep> number [unit]
  // Range separators: hyphen, en-dash, em-dash, or " to "
  const rangeMatch = trimmed.match(
    /^([^0-9]+?)\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*("|in|inch|inches|cm|centimeter|centimeters)?\s*$/i,
  );

  if (rangeMatch) {
    const [, rawLabel, minStr, maxStr, unitStr] = rangeMatch;
    const min = parseNumber(minStr!);
    const max = parseNumber(maxStr!);
    const unit = unitStr ? parseUnit(unitStr) : undefined;

    if (min !== undefined && max !== undefined) {
      return {
        label: rawLabel!.trim().replace(/:\s*$/, ''),
        min,
        max,
        unit,
        rawLabel: rawLabel!.trim().replace(/:\s*$/, ''),
        rawValue: trimmed,
      };
    }
  }

  // Try "to" range pattern: label number to number [unit]
  const toRangeMatch = trimmed.match(
    /^([^0-9]+?)\s*(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\s*("|in|inch|inches|cm|centimeter|centimeters)?\s*$/i,
  );

  if (toRangeMatch) {
    const [, rawLabel, minStr, maxStr, unitStr] = toRangeMatch;
    const min = parseNumber(minStr!);
    const max = parseNumber(maxStr!);
    const unit = unitStr ? parseUnit(unitStr) : undefined;

    if (min !== undefined && max !== undefined) {
      return {
        label: rawLabel!.trim().replace(/:\s*$/, ''),
        min,
        max,
        unit,
        rawLabel: rawLabel!.trim().replace(/:\s*$/, ''),
        rawValue: trimmed,
      };
    }
  }

  // Try single value pattern: label number [unit]
  const singleMatch = trimmed.match(
    /^([^0-9]+?)\s*(\d+(?:\.\d+)?)\s*("|in|inch|inches|cm|centimeter|centimeters)?\s*$/i,
  );

  if (singleMatch) {
    const [, rawLabel, valueStr, unitStr] = singleMatch;
    const value = parseNumber(valueStr!);
    const unit = unitStr ? parseUnit(unitStr) : undefined;

    if (value !== undefined) {
      return {
        label: rawLabel!.trim().replace(/:\s*$/, ''),
        value,
        unit,
        rawLabel: rawLabel!.trim().replace(/:\s*$/, ''),
        rawValue: trimmed,
      };
    }
  }

  // Unparseable entry — preserve raw text with no numeric values
  return {
    label: trimmed.split(/[:\s]/)[0]?.trim() ?? trimmed,
    rawLabel: trimmed.split(/[:\s]/)[0]?.trim() ?? trimmed,
    rawValue: trimmed,
  };
}

/**
 * Parse a size header line like "XL:" or "Size XL:".
 *
 * Returns the size label, or null if the line doesn't match.
 */
function parseSizeHeader(line: string): string | null {
  // "Size XL:" pattern
  const sizeMatch = line.match(/^Size\s+(.+?)\s*:?\s*$/i);
  if (sizeMatch) return sizeMatch[1]!.trim();

  // Bare label with colon: "XL:"
  const bareMatch = line.match(/^([^:]+?)\s*:\s*$/);
  if (bareMatch) return bareMatch[1]!.trim();

  // Bare label without colon: "XL" (standalone line)
  const noColonMatch = line.match(/^([A-Za-z0-9]+)\s*$/);
  if (noColonMatch) return noColonMatch[1]!.trim();

  return null;
}

/**
 * Parse free-form size-chart text into structured rows.
 *
 * Accepts R003-style chart text with multiple sizes and measurements.
 * Each size starts with an optional "Size" prefix and label, followed by
 * a colon and comma/semicolon-separated measurement entries.
 *
 * @param text - The chart text to parse.
 * @returns Array of StructuredSizeRow, one per size.
 * @throws RangeError if input exceeds 10,000 UTF-16 code units.
 */
export function parseChartText(text: string): StructuredSizeRow[] {
  // DoS guard: cap input length
  if (text.length > MAX_INPUT_LENGTH) {
    throw new RangeError(
      `parseChartText: input exceeds maximum length of ${MAX_INPUT_LENGTH} characters`,
    );
  }

  const result: StructuredSizeRow[] = [];

  // Split into lines and process
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  for (const line of lines) {
    // Try to find the colon that separates header from entries
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      // No colon — try to parse as a standalone size label with entries on next line
      // For now, skip lines without colons
      continue;
    }

    const headerPart = line.substring(0, colonIdx + 1);
    const entriesPart = line.substring(colonIdx + 1);

    const sizeLabel = parseSizeHeader(headerPart);
    if (sizeLabel === null) continue;

    // Split entries on comma or semicolon
    const entries = entriesPart
      .split(/[,;]/)
      .map((e) => e.trim())
      .filter((e) => e.length > 0);

    const rows: StructuredSizeRow['rows'] = [];
    for (const entry of entries) {
      const parsed = parseEntry(entry);
      if (parsed) {
        rows.push(parsed);
      }
    }

    if (rows.length > 0) {
      result.push({ sizeLabel, rows });
    }
  }

  return result;
}
