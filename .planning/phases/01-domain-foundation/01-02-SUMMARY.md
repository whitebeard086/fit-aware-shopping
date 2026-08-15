---
phase: 01-domain-foundation
plan: 02
subsystem: measurements
tags: [normalization, unit-conversion, parsing, diagnostics, property-testing]

# Dependency graph
requires:
  - phase: 01-01
    provides: workspace baseline, @fit/types, fast-check, tsconfig references
provides:
  - "@fit/measurements package with normalizeChart, parseChartText, toCm, round2"
  - "canonical cm normalization with per-row diagnostics (D-12/D-13)"
  - "tolerant string parser for R003-style chart text (D-11)"
  - "label whitelist table mapping seller labels to MeasurementType"
  - "diagnostic codes: UNKNOWN_LABEL, MISSING_UNIT, MIXED_UNIT_RANGE, NON_POSITIVE_VALUE, MIN_GT_MAX, UNPARSEABLE_VALUE, EMPTY_CHART"
affects: [01-03, 01-04]

# Tech tracking
tech-stack:
  added: []
  patterns: [integer-x254-conversion, per-row-rejection-with-diagnostics, tolerant-chart-parser]

key-files:
  created:
    - packages/measurements/src/lib/types.ts
    - packages/measurements/src/lib/convert.ts
    - packages/measurements/src/lib/labels.ts
    - packages/measurements/src/lib/diagnostics.ts
    - packages/measurements/src/lib/normalize.ts
    - packages/measurements/src/lib/parse.ts
    - packages/measurements/src/index.ts
  modified: []

key-decisions:
  - "Label normalization: lowercase + hyphen-to-space + strip punctuation, single-space collapse"
  - "Parser uses flat regexes only (no nested quantifiers) for ReDoS safety"
  - "round2 uses Math.round semantics (half up toward +infinity); 1.005 is not exact in IEEE-754 so test documents actual behavior"
  - "fail flag = true when all sizes have zero usable measurements, not just when sizes array is empty"

patterns-established:
  - "Integer x254 conversion: Math.round(inches * 254) / 100 avoids IEEE-754 float drift"
  - "Per-row diagnostic rejection: rejected measurements emit error-severity Diagnostic, sibling rows continue (D-12)"
  - "NormalizedMeasurement.unit is always 'cm' with sourceUnit + raw fields; never overloads SizeMeasurement.unit from @fit/types"

requirements-completed: [R003]

coverage:
  - id: D1
    description: "Integer x254 conversion reproducing DATA_MODEL canonical values (45/47/30.5/18/25.5 inches)"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/convert.spec.ts#toCm canonical values"
        status: pass
    human_judgment: false
  - id: D2
    description: "normalizeChart converts structured rows to canonical cm with diagnostics"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/normalize.spec.ts#happy path"
        status: pass
    human_judgment: false
  - id: D3
    description: "Full rejection matrix: MISSING_UNIT, MIXED_UNIT_RANGE, UNKNOWN_LABEL, NON_POSITIVE_VALUE, MIN_GT_MAX"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/normalize.spec.ts#rejection matrix"
        status: pass
    human_judgment: false
  - id: D4
    description: "Label whitelist mapping seller labels to MeasurementType with normalization"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/labels.spec.ts#whitelist mapping"
        status: pass
    human_judgment: false
  - id: D5
    description: "Tolerant string parser with unit aliases, range separators, and 10k DoS guard"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/parse.spec.ts#R003 anchor test"
        status: pass
    human_judgment: false
  - id: D6
    description: "Property tests: conversion monotonicity, parser round-trip, hostile string no-hang"
    requirement: R003
    verification:
      - kind: unit
        ref: "packages/measurements/src/lib/properties.spec.ts#conversion properties"
        status: pass
    human_judgment: false

duration: 28min
completed: 2026-08-15
status: complete
---

# Phase 1 Plan 2: @fit/measurements Summary

**Canonical measurement normalization with integer x254 conversion, per-row diagnostic rejection, and tolerant R003 chart parser**

## Performance

- **Duration:** 28 min
- **Started:** 2026-08-15T01:21:46Z
- **Completed:** 2026-08-15T01:50:33Z
- **Tasks:** 3
- **Files modified:** 18

## Accomplishments
- Zero-runtime-dep @fit/measurements library scaffolded via Nx generator with dependencies: {} and importHelpers: false
- Integer x254 conversion (toCm, toCmHundredths, round2) reproducing all DATA_MODEL canonical values exactly
- normalizeChart: structured rows to canonical cm with per-row diagnostics and fail flag (D-12/D-13)
- parseChartText: tolerant string parser accepting R003-style chart text with unit aliases, range separators, and 10k DoS guard
- Full rejection matrix: MISSING_UNIT, MIXED_UNIT_RANGE, UNKNOWN_LABEL, NON_POSITIVE_VALUE, MIN_GT_MAX, UNPARSEABLE_VALUE, EMPTY_CHART
- Property-based tests: conversion monotonicity, cm-in-cm round-trip, parser round-trip, hostile string no-hang
- 96 tests passing across convert/normalize/labels/parse/properties

## Task Commits

Each task was committed atomically:

1. **Task 1: Scaffold @fit/measurements with conversion + one-row normalize path** - `2a8e601` (feat)
2. **Task 2: Full rejection matrix + fail-flag semantics (D-12/D-13)** - `d62f977` (feat)
3. **Task 3: Tolerant string parser + R003 end-to-end + property tests** - `bd54996` (feat)

## Files Created/Modified
- `packages/measurements/package.json` - Package config with zero runtime deps
- `packages/measurements/project.json` - Nx project config with scope:pure tag
- `packages/measurements/tsconfig.json` - TypeScript project references
- `packages/measurements/tsconfig.lib.json` - Library build config with importHelpers: false
- `packages/measurements/tsconfig.spec.json` - Test build config
- `packages/measurements/vitest.config.mts` - Vitest test runner config
- `packages/measurements/src/index.ts` - Barrel exports for all public APIs
- `packages/measurements/src/lib/types.ts` - RawMeasurementRow, StructuredSizeRow, NormalizedMeasurement, NormalizedSize, Diagnostic, PARSER_VERSION
- `packages/measurements/src/lib/convert.ts` - IN_TO_CM_HUNDREDTHS, toCmHundredths, toCm, round2
- `packages/measurements/src/lib/labels.ts` - Label whitelist table with normalization
- `packages/measurements/src/lib/diagnostics.ts` - Diagnostic code constants and builders
- `packages/measurements/src/lib/normalize.ts` - normalizeChart with full rejection matrix
- `packages/measurements/src/lib/parse.ts` - parseChartText with tolerant grammar
- `packages/measurements/src/lib/convert.spec.ts` - 20 conversion tests
- `packages/measurements/src/lib/normalize.spec.ts` - 18 normalization tests
- `packages/measurements/src/lib/labels.spec.ts` - 28 label mapping tests
- `packages/measurements/src/lib/parse.spec.ts` - 25 parser tests
- `packages/measurements/src/lib/properties.spec.ts` - 5 property-based tests

## Decisions Made
- Label normalization: lowercase + hyphen-to-space + strip punctuation, single-space collapse (supports "chest-width" and "across shoulder")
- Parser uses flat regexes only (no nested quantifiers) for ReDoS safety per Security Domain V5
- round2 uses Math.round semantics (half up toward +infinity); IEEE-754 means 1.005 is not an exact midpoint so test documents actual behavior
- fail flag = true when all sizes have zero usable measurements (not just when sizes array is empty)
- Per-bound unit fields (minUnit/maxUnit) on StructuredSizeRow enable MIXED_UNIT_RANGE detection by the parser

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed label normalization to preserve spaces between words**
- **Found during:** Task 2 (labels.spec.ts failing)
- **Issue:** normalizeLabelKey stripped ALL whitespace, making "across shoulder" become "acrossshoulder" which didn't match the LABEL_TABLE key "across shoulder"
- **Fix:** Changed regex to normalize whitespace to single space instead of stripping; also added hyphen-to-space conversion
- **Files modified:** packages/measurements/src/lib/labels.ts
- **Verification:** 28 label tests pass including multi-word labels
- **Committed in:** d62f977 (Task 2 commit)

**2. [Rule 1 - Bug] Fixed fail flag to check measurement counts, not just size count**
- **Found during:** Task 2 (normalize.spec.ts Test 5b failing)
- **Issue:** fail = sizes.length === 0 didn't catch sizes with zero measurements (all rejected)
- **Fix:** Changed to fail = normalizedSizes.every(s => s.measurements.length === 0)
- **Files modified:** packages/measurements/src/lib/normalize.ts
- **Verification:** fail flag tests pass for empty, partial, and full rejection cases
- **Committed in:** d62f977 (Task 2 commit)

**3. [Rule 1 - Bug] Fixed diagnostics double-counting in normalizeChart**
- **Found during:** Task 2 (normalize.spec.ts partial normalization test failing)
- **Issue:** allDiagnostics.push(...sizeDiagnostics) duplicated diagnostics already added during row processing
- **Fix:** Changed to only push diagnostics not already in allDiagnostics (reference check)
- **Files modified:** packages/measurements/src/lib/normalize.ts
- **Verification:** Partial normalization test passes with correct diagnostic count
- **Committed in:** d62f977 (Task 2 commit)

**4. [Rule 3 - Blocking] Parser regex did not handle actual input formats**
- **Found during:** Task 3 (16 parse tests failing)
- **Issue:** Parser regex expected "label: value" but R003 format uses "label value" (no colon between label and number)
- **Fix:** Rewrote parseEntry to handle "label number [range] [unit]" format with separate range and single-value patterns
- **Files modified:** packages/measurements/src/lib/parse.ts
- **Verification:** 25 parse tests pass including R003 anchor
- **Committed in:** bd54996 (Task 3 commit)

---

**Total deviations:** 4 auto-fixed (2 bugs, 1 blocking, 1 duplicate-count)
**Impact on plan:** All auto-fixes necessary for correctness. No scope creep.

## Issues Encountered
- IEEE-754 float representation means 1.005 is not an exact midpoint; test documents actual Math.round behavior
- Property test round-trip tolerance needed to account for toFixed precision loss in stringify step (settled on 0.1 cm tolerance)
- Generator created duplicate tsconfig reference in root tsconfig.json; manually removed

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- @fit/measurements package ready for consumption by packages/fit-engine (plans 01-03/04)
- normalizeChart + parseChartText provide the full normalization pipeline
- 96 tests covering unit conversion, rejection matrix, label mapping, parsing, and property-based guarantees

## Self-Check: PASSED

---
*Phase: 01-domain-foundation*
*Completed: 2026-08-15*
