---
phase: 01-domain-foundation
reviewed: 2026-08-15T14:30:00Z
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
  critical: 0
  warning: 0
  info: 3
  total: 3
status: clean
---

# Phase 1: Domain Foundation — Code Review Report (Iteration 2)

**Reviewed:** 2026-08-15T14:30:00Z
**Depth:** standard
**Files Reviewed:** 34
**Status:** clean

## Summary

Re-reviewed all 34 files after fixes were applied to CR-01, CR-02, and WR-01 through WR-05. All seven fixes verified as correctly applied:

- **CR-01** (`rank.ts:34`): `'2xl': 5` alias added to `SIZE_RANK_TABLE` — "2XL" now correctly ranks alongside "XXL". ✓
- **CR-02** (`evaluate.ts:135-138`): Seller value fallback now correctly handles only-min/only-max cases with a proper ternary guard. ✓
- **WR-01** (`evaluate.ts:27,146`): `combinedBoundsForWarning` deleted; `combinedBounds` imported from `acceptable-range.js` and used directly. ✓
- **WR-02** (`evaluate.ts:223`): Percentage in overall-fit warning now rounded to 2dp via `Math.round(winner.score! * 10000) / 100`. ✓
- **WR-03** (`normalize.ts`): Dead diagnostic dedup loop removed; dual-push pattern is sufficient. ✓
- **WR-04** (`rank.ts:106-108`): Lexicographic tiebreaker added in `compareSizes` when `sizeDiff === 0` and labels differ, restoring total-order guarantee. ✓
- **WR-05** (`parse.ts`): `parseSizeHeader` dead branch removed; only `"Size XL:"` and `"XL:"` patterns remain. ✓

No new critical or warning issues found. Three info-level items remain (two carried over from iteration 1, one new).

All reviewed files meet quality standards. No blocking issues found.

## Info

### IN-01: `evaluate.ts` re-exports `DEFAULT_CONFIG` redundantly (carried from iteration 1)

**File:** `packages/fit-engine/src/lib/evaluate.ts:34`
**Issue:** `DEFAULT_CONFIG` is re-exported from `evaluate.ts` (`export { DEFAULT_CONFIG }`), duplicating the export from `config.ts` and the barrel `index.ts`. This creates noise in the export surface.
**Fix:** Remove the re-export from `evaluate.ts`. Callers should import from the barrel `index.ts` or directly from `config.ts`.

---

### IN-02: `minUnit`/`maxUnit` fields in `StructuredSizeRow` are never populated by the parser (carried from iteration 1)

**File:** `packages/measurements/src/lib/normalize.ts:113-114`
**Issue:** The `StructuredSizeRow` type defines optional `minUnit` and `maxUnit` per-bound unit fields. The mixed-unit range detection code in `normalizeChart` checks these fields. However, `parse.ts` never sets them — they're always `undefined`, so `minUnit` and `maxUnit` always fall back to `sourceUnit`. The mixed-unit detection is dead code when data comes from the parser path (though it could activate from a direct adapter path).
**Fix:** No immediate fix needed — this is defense-in-depth for future parser enhancements. Add a comment noting the parser doesn't currently set these fields.

---

### IN-03: `scoreStatus` uses strict `=== 1` comparison for "match" status

**File:** `packages/fit-engine/src/lib/scoring.ts:83`
**Issue:** `scoreStatus` returns `'match'` only when `score === 1` (strict equality). The `measurementScore` function returns `1` (integer) for values inside the plateau. However, if a caller ever passes a score that went through floating-point arithmetic before reaching `scoreStatus`, a value like `0.9999999999999999` would classify as `'close'` instead of `'match'`. Currently this doesn't cause issues because `measurementScore` returns the literal `1` and `scoreForRequirement` passes it through directly. But the strict equality is fragile — a `score >= 1 - epsilon` check would be more defensive.
**Fix:** No immediate action required. The current code is correct for the existing call paths. Consider documenting the contract that `scoreStatus` expects exact `1` from `measurementScore`'s plateau return.

---

_Iteration 2 reviewed: 2026-08-15T14:30:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
