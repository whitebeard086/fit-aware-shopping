---
phase: 01-domain-foundation
reviewed: 2026-08-15T12:00:00Z
depth: standard
files_reviewed: 34
files_reviewed_list:
  - packages/fit-engine/package.json
  - packages/fit-engine/project.json
  - packages/fit-engine/src/index.ts
  - packages/fit-engine/src/lib/acceptable-range.ts
  - packages/fit-engine/src/lib/confidence.spec.ts
  - packages/fit-engine/src/lib/confidence.ts
  - packages/fit-engine/src/lib/config.spec.ts
  - packages/fit-engine/src/lib/config.ts
  - packages/fit-engine/src/lib/determinism.properties.spec.ts
  - packages/fit-engine/src/lib/evaluate.spec.ts
  - packages/fit-engine/src/lib/evaluate.ts
  - packages/fit-engine/src/lib/isolation-audit.spec.ts
  - packages/fit-engine/src/lib/monotonicity.properties.spec.ts
  - packages/fit-engine/src/lib/rank.spec.ts
  - packages/fit-engine/src/lib/rank.ts
  - packages/fit-engine/src/lib/scoring.spec.ts
  - packages/fit-engine/src/lib/scoring.ts
  - packages/fit-engine/src/lib/smoke.spec.ts
  - packages/fit-engine/src/lib/warnings.spec.ts
  - packages/fit-engine/src/lib/warnings.ts
  - packages/fit-engine/tsconfig.json
  - packages/fit-engine/tsconfig.lib.json
  - packages/fit-engine/tsconfig.spec.json
  - packages/fit-engine/vitest.config.mts
  - packages/measurements/src/index.ts
  - packages/measurements/src/lib/convert.ts
  - packages/measurements/src/lib/diagnostics.ts
  - packages/measurements/src/lib/labels.ts
  - packages/measurements/src/lib/normalize.ts
  - packages/measurements/src/lib/parse.ts
  - packages/measurements/src/lib/types.ts
  - packages/measurements/tsconfig.json
  - packages/types/src/lib/smoke.spec.ts
  - tools/demo.mjs
findings:
  critical: 2
  warning: 5
  info: 3
  total: 10
status: issues_found
---

# Phase 1: Domain Foundation — Code Review Report

**Reviewed:** 2026-08-15T12:00:00Z
**Depth:** standard
**Files Reviewed:** 34
**Status:** issues_found

## Summary

Reviewed the `@fit/fit-engine` scoring core, `@fit/measurements` normalization pipeline, `@fit/types` domain model, and `tools/demo.mjs` demo script. The codebase is well-structured with clear separation of concerns, thorough property-based testing, and defense-in-depth isolation auditing. However, two correctness bugs were found: a size label ranking error that causes "2XL" to rank as "M", and an incorrect seller value fallback in warning generation that halves the actual value when only `min` is defined on a measurement. Five additional warnings cover code duplication, dead code, and display quality.

## Critical Issues

### CR-01: `sizeOrder("2XL")` returns rank 2 (same as "M") — incorrect ranking

**File:** `packages/fit-engine/src/lib/rank.ts:54-74`
**Issue:** "2xl" is not present in `SIZE_RANK_TABLE` (which has `xxl: 5` but not `2xl`). The function falls through to the numeric regex (`/^(\d+)/`), which matches "2" and returns rank 2 — the same rank as "M". This means any product with a "2XL" size will be ranked alongside "M" in the comparator, producing incorrect recommendations. "2XL" is a common marketplace label used interchangeably with "XXL".

```typescript
// Current: SIZE_RANK_TABLE only has these entries
const SIZE_RANK_TABLE: Record<string, number> = {
  xs: 0, s: 1, m: 2, l: 3, xl: 4, xxl: 5,
  '3xl': 6, '4xl': 7, '5xl': 8, '6xl': 9,
  // '2xl' is MISSING
};
```

**Fix:**
```typescript
const SIZE_RANK_TABLE: Record<string, number> = {
  xs: 0, s: 1, m: 2, l: 3, xl: 4,
  xxl: 5, '2xl': 5,  // alias: 2XL == XXL
  '3xl': 6, '4xl': 7, '5xl': 8, '6xl': 9,
};
```

---

### CR-02: Warning delta uses halved seller value when only `seller.min` is defined

**File:** `packages/fit-engine/src/lib/evaluate.ts:134`
**Issue:** When computing the explanation for a close/miss warning, the seller value fallback is:
```typescript
const sellerVal = seller.value ?? ((seller.min ?? 0) + (seller.max ?? 0)) / 2;
```
When only `seller.min` is defined (no `seller.max`), this computes `(seller.min + 0) / 2` — halving the actual value. For example, a seller measurement of `min: 45` produces `sellerVal = 22.5`, generating an incorrect warning like "Chest is 27.5 cm narrower than the preferred target" instead of the correct delta. Note that `scoreForRequirement` correctly handles only-min by treating it as a single value (line 146–148), so the score is correct — only the user-facing warning message is wrong.

**Fix:**
```typescript
const sellerVal = seller.value
  ?? (seller.min !== undefined && seller.max !== undefined
    ? (seller.min + seller.max) / 2
    : seller.min ?? seller.max ?? 0);
```

## Warnings

### WR-01: `combinedBoundsForWarning` duplicates `combinedBounds` from acceptable-range.ts

**File:** `packages/fit-engine/src/lib/evaluate.ts:236-267`
**Issue:** The private function `combinedBoundsForWarning` is an exact copy of the logic in `combinedBounds` (packages/fit-engine/src/lib/acceptable-range.ts:17-54). `combinedBounds` is exported from the package but never imported internally. This duplication means a bug fix in one location could be missed in the other.

**Fix:** Delete `combinedBoundsForWarning` and import `combinedBounds`:
```typescript
import { combinedBounds } from './acceptable-range.js';
// Then use combinedBounds(req) instead of combinedBoundsForWarning(req)
```

---

### WR-02: Overall-fit warning percentage may display excessive decimal places

**File:** `packages/fit-engine/src/lib/evaluate.ts:219`
**Issue:** The percentage in the overall-fit warning is computed as `winner.score! * 100` without rounding. While `weightedScore` rounds the 0–1 score to `scorePrecision` decimal places, the multiplication by 100 can produce values like `83.33333333333334%` due to IEEE-754 floating-point representation.

**Fix:**
```typescript
const pct = Math.round(winner.score! * 10000) / 100; // round to 2dp
const overallFitWarning = `Overall fit: ${fitCategory(winner.score! * 100, config)} (${pct}%).`;
```

---

### WR-03: Dead diagnostic dedup block in normalizeChart

**File:** `packages/measurements/src/lib/normalize.ts:204-209`
**Issue:** The dedup loop at the end of the size-processing iteration:
```typescript
for (const diag of sizeDiagnostics) {
  if (!allDiagnostics.includes(diag)) {
    allDiagnostics.push(diag);
  }
}
```
can never trigger because every diagnostic is already pushed to both `sizeDiagnostics` and `allDiagnostics` earlier in the same iteration (e.g., lines 90–91, 102–103, 121–122). The same object reference is in both arrays, so `allDiagnostics.includes(diag)` is always `true`.

**Fix:** Remove the dead block entirely. The current pattern of dual-pushing to both arrays is sufficient.

---

### WR-04: Lexicographic hash collision for unknown size labels violates total-order guarantee

**File:** `packages/fit-engine/src/lib/rank.ts:70-74`
**Issue:** The fallback hash for unknown size labels uses a simple `(hash * 31 + charCode) | 0` hash modulo 1000. Different labels can collide to the same hash value, causing `compareSizes` to return 0 (tied). The code explicitly states it never relies on sort stability (Pitfall 3), but hash collisions mean two distinct unknown labels may be treated as equal by the comparator, making their relative order depend on sort stability after all.

**Fix:** Use a stronger tiebreaker — fall back to lexicographic string comparison when hashes collide:
```typescript
// In compareSizes, after sizeDiff === 0 for unknown labels:
if (sizeDiff === 0 && a.label !== b.label) {
  return a.label < b.label ? -1 : 1;
}
```

---

### WR-05: Dead code branch in `parseSizeHeader` (noColonMatch)

**File:** `packages/measurements/src/lib/parse.ts:160-161`
**Issue:** `parseChartText` (line 196–199) skips lines without colons entirely (`continue`), so `parseSizeHeader` is only called with `headerPart` that always includes a colon (`line.substring(0, colonIdx + 1)`). The `noColonMatch` regex branch (`/^([A-Za-z0-9]+)\s*$/`) can never be reached from the current call site.

**Fix:** Either remove the dead branch or update `parseChartText` to support standalone label lines (the comment on line 197 says "For now, skip" — indicating this is intended to be implemented later). If removing:
```typescript
export function parseSizeHeader(line: string): string | null {
  const sizeMatch = line.match(/^Size\s+(.+?)\s*:?\s*$/i);
  if (sizeMatch) return sizeMatch[1]!.trim();

  const bareMatch = line.match(/^([^:]+?)\s*:\s*$/);
  if (bareMatch) return bareMatch[1]!.trim();

  return null;
}
```

## Info

### IN-01: `evaluate.ts` re-exports `DEFAULT_CONFIG` redundantly

**File:** `packages/fit-engine/src/lib/evaluate.ts:33`
**Issue:** `DEFAULT_CONFIG` is re-exported from evaluate.ts (`export { DEFAULT_CONFIG }`), duplicating the export from config.ts and the barrel index.ts. This creates noise and could confuse import paths.

**Fix:** Remove the re-export from evaluate.ts. Callers should import from the barrel `index.ts` or directly from `config.ts`.

---

### IN-02: `minUnit`/`maxUnit` fields in `StructuredSizeRow` are never populated by the parser

**File:** `packages/measurements/src/lib/normalize.ts:113-114`
**Issue:** The `StructuredSizeRow` type defines optional `minUnit` and `maxUnit` per-bound unit fields. The mixed-unit range detection code in `normalizeChart` checks these fields. However, `parse.ts` never sets them — they're always `undefined`, so `minUnit` and `maxUnit` always fall back to `sourceUnit`. The mixed-unit detection is dead code when data comes from the parser path (though it could activate from a direct adapter path).

**Fix:** No immediate fix needed — this is defense-in-depth for future parser enhancements. Add a comment noting the parser doesn't currently set these fields.

---

### IN-03: `isolation-audit.spec.ts` temp file cleanup is best-effort

**File:** `packages/fit-engine/src/lib/isolation-audit.spec.ts:187-189`
**Issue:** The negative probe test creates a temp file at `packages/types/src/lib/__audit_negative_probe__.ts` and cleans it up in a `finally` block. If the test runner crashes (e.g., OOM, SIGKILL), the temp file would remain in the source tree. The `catch` in `finally` silently swallows cleanup errors.

**Fix:** Consider using `afterEach` or `afterAll` hooks for cleanup, or using a temp directory outside the source tree. For now, this is acceptable for a test-only concern.

---

_Reviewed: 2026-08-15T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
