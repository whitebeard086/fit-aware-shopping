---
phase: 01-domain-foundation
fixed_at: 2026-08-15T03:42:00Z
review_path: .planning/phases/01-domain-foundation/01-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 1: Code Review Fix Report

**Fixed at:** 2026-08-15T03:42:00Z
**Source review:** .planning/phases/01-domain-foundation/01-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 7 (2 Critical + 5 Warning)
- Fixed: 7
- Skipped: 0

## Fixed Issues

### CR-01: `sizeOrder("2XL")` returns rank 2 (same as "M") — incorrect ranking

**Files modified:** `packages/fit-engine/src/lib/rank.ts`
**Commit:** 0774b7e
**Applied fix:** Added `'2xl': 5` entry to `SIZE_RANK_TABLE` as an alias for XXL. `sizeOrder("2XL")` now correctly returns 5 instead of falling through to the numeric regex which returned 2.

### CR-02: Warning delta uses halved seller value when only `seller.min` is defined

**Files modified:** `packages/fit-engine/src/lib/evaluate.ts`
**Commit:** aa53394
**Applied fix:** Changed the seller value fallback from `((seller.min ?? 0) + (seller.max ?? 0)) / 2` to a conditional that only averages when both min and max are defined, otherwise uses whichever bound is available. When only `seller.min` is defined, the value is now used directly instead of being halved.

### WR-01: `combinedBoundsForWarning` duplicates `combinedBounds` from acceptable-range.ts

**Files modified:** `packages/fit-engine/src/lib/evaluate.ts`
**Commit:** aa53394
**Applied fix:** Removed the 35-line `combinedBoundsForWarning` private function and imported `combinedBounds` from `./acceptable-range.js` instead. The call site now uses `combinedBounds(req)` directly.

### WR-02: Overall-fit warning percentage may display excessive decimal places

**Files modified:** `packages/fit-engine/src/lib/evaluate.ts`
**Commit:** aa53394
**Applied fix:** Added rounding: `const pct = Math.round(winner.score! * 10000) / 100` to produce a 2-decimal-place percentage, preventing IEEE-754 artifacts like `83.33333333333334%`.

### WR-03: Dead diagnostic dedup block in normalizeChart

**Files modified:** `packages/measurements/src/lib/normalize.ts`
**Commit:** 2dab3af
**Applied fix:** Removed the 6-line dead dedup loop at the end of the size-processing iteration. Every diagnostic was already pushed to both `sizeDiagnostics` and `allDiagnostics` earlier in the same iteration, making `allDiagnostics.includes(diag)` always true.

### WR-04: Lexicographic hash collision for unknown size labels

**Files modified:** `packages/fit-engine/src/lib/rank.ts`
**Commit:** 0774b7e
**Applied fix:** Added a lexicographic tiebreaker in `compareSizes` when `sizeDiff === 0` but labels differ. This ensures distinct unknown labels never compare as equal, even when their hashes collide.

### WR-05: Dead code branch in `parseSizeHeader` (noColonMatch)

**Files modified:** `packages/measurements/src/lib/parse.ts`
**Commit:** 0588f7b
**Applied fix:** Removed the 3-line `noColonMatch` regex branch. `parseChartText` always passes `headerPart` that includes a colon, so the standalone-label-without-colon branch was unreachable dead code.

## Skipped Issues

None — all findings were successfully fixed.

---

_Fixed: 2026-08-15T03:42:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
