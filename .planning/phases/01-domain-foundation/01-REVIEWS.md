---
phase: 01-domain-foundation
reviewers: [opencode]
reviewed_at: 2026-08-14T10:15:00Z
plans_reviewed: [01-01-PLAN.md, 01-02-PLAN.md, 01-03-PLAN.md, 01-04-PLAN.md, 01-05-PLAN.md]
---

# Cross-AI Plan Review — Phase 1: Domain Foundation

## OpenCode Review

### Summary

Phase 1's five plans are well-structured, deeply researched, and tightly aligned with the project's locked decisions (ADR-004 isolation, R002/R003/R004 requirements). Source-grounded verification against the actual repo confirms: the eslint.config.mjs gate at `eslint.config.mjs:26` is correctly targeted for replacement, the `@fit/types` package.json and project.json patterns are accurately referenced as scaffolding analogs, the FitEvaluation shape in `packages/types/src/lib/evaluation.ts:55-63` matches what the plans consume, and the DATA_MODEL canonical values (45″→114.3, 47″→119.38, 30.5″→77.47, 18″→45.72) are correctly pinned in test fixtures. The FIT_ENGINE.md scoring concept at lines 39-42 ("inside acceptable range → full score; outside but within tolerance → partial; beyond → zero; unavailable → unavailable") is correctly implemented as the plateau+falloff model in plan 01-03. The weighted score formula at `docs/FIT_ENGINE.md:51-54` matches plan 01-03 Task 3's implementation. No blocking HIGH concerns remain.

### Strengths

- **Gate architecture is correctly identified**: Plan 01-01 Task 1 targets the exact depConstraints at `eslint.config.mjs:26` (single catch-all `{ sourceTag: '*', onlyDependOnLibsWithTags: ['*'] }`) and replaces it with three entries. The allow regex at line 24 and the rule wrapper at lines 17-28 are preserved. Source-grounded: verified against the file.
- **Scaffolding analog is precise**: Plans 01-02 and 01-03 reference `packages/types/package.json`, `project.json`, `tsconfig.json`, `tsconfig.lib.json`, `tsconfig.spec.json`, and `vitest.config.mts` as exact analogs. Verified: `packages/types/package.json:18` has `"dependencies": {}`, and `packages/types/project.json` has `"tags": ["scope:pure"]`.
- **FitEvaluation consumption is correct**: Plan 01-04 references the exact shape from `packages/types/src/lib/evaluation.ts:55-63`: optional `recommendedSize`, optional `score`, `confidence` as the 4-value union, `measurements: MeasurementEvaluation[]`, `warnings: string[]`, `engineVersion: string`. The plans correctly do NOT add fields to this locked shape.
- **FIT_ENGINE.md scoring concept alignment**: The plateau+falloff model (Pattern 1) correctly implements `docs/FIT_ENGINE.md:39-42` — inside acceptable range → full score (plateau at 1.0), outside but within tolerance → partial (linear falloff), beyond tolerance → zero. This is the only model satisfying both the spec verbatim and D-01's monotonic falloff requirement.
- **Weighted score formula matches FIT_ENGINE.md**: Plan 01-03 Task 3 implements `sum(score*weight)/sum(applicable weights)` per `docs/FIT_ENGINE.md:51-54`. The A4 applicability rule (`weight > 0 OR required`) is correctly documented as an assumption with explicit test coverage.
- **Boundary test coverage**: Plans pin exact boundary behavior — tolerance edge = 0, plateau edges = 1.0, 90 vs 89.9 fitCategory, 9/10 vs 8/10 confidence thresholds via integer cross-multiplication (probe #8). This eliminates ambiguity.
- **ADR-004 isolation proof is dual-layer**: The lint gate (01-01) plus the fs-walk audit (01-05) provide defense-in-depth. The audit self-excludes its own file to avoid self-failure, which is a thoughtful detail.
- **Determinism guarantees**: The property-test approach (evaluate twice → toEqual) plus the byte-identical demo diff provides strong repeatability evidence. The total-order comparator (score → confidence → size) in plan 01-03 Task 2 explicitly avoids sort-stability reliance.
- **Wave 0 gap correctly identified**: The root `tsconfig.json:5-8` currently has only `packages/types` in references; plan 01-01 Task 3 adds measurements + fit-engine, which is correct since `nx run-many` never builds the root project so inert references are safe.
- **ConfidenceLevel type reconciliation**: Plan 01-04 Task 1 correctly resolves the Wave 2 local definition in rank.ts by importing ConfidenceLevel from `./confidence.js` — the canonical type lives in confidence.ts and rank.ts is updated to use it. This eliminates the type duplication risk across Waves 2-3.
- **Platform-aware verify**: Plan 01-01 Task 1's verify block now says "Cross-platform: use node -e or shell-native commands (not PowerShell-specific syntax)" — addressing the PowerShell concern.
- **Engine/parser version distinction**: The evaluation.ts JSDoc at lines 30-38 explicitly documents that ENGINE_VERSION is "deliberately independent of the npm package version" and "must stay distinct from the extraction/parser version (parserVersion)". Plan 01-02 artifact documentation mirrors this with PARSER_VERSION distinct from ENGINE_VERSION.

### Concerns

#### HIGH

None identified. All previously raised HIGH concerns (ConfidenceLevel type duplication across Waves 2-3) are resolved by the explicit reconciliation mechanism in plan 01-04 Task 1: rank.ts will import ConfidenceLevel from `./confidence.js` instead of defining a local copy, and 01-03 Task 2 documents the local definition as a Wave 2 placeholder.

#### MEDIUM

1. **fitCategory lower boundary at 60 vs 59.9 not pinned by a test** [Plan 01-03 Task 1 Test 6]
   - Plan 01-03 tests `fitCategory(90) → 'excellent'` and `fitCategory(89.9) → 'good'` (the upper boundary), but does not test the lower boundary at 60/59.9. FIT_ENGINE.md defines `<60 → very poor` and `60-69 → poor`, so 60.0 should be 'poor' and 59.9 should be 'very poor'. While the config defaults and `>= threshold` logic make this deterministically correct, a missing lower-boundary test means a future threshold change could silently break the boundary.
   - **Resolution available**: Plan 01-03 Task 1 Test 6 can add `fitCategory(60) → 'poor'` and `fitCategory(59.9) → 'very poor'` as two additional assertions. No plan structural change needed.

2. **Empty-sizes-array behavior extends beyond ROADMAP spec without explicit scope guard** [Plan 01-04 Task 2 Test 8]
   - Test 8 states "evaluate with an empty sizes array → identical D-10 outcome to all-sizes-insufficient." The plan correctly notes this is "an implementation decision extending beyond the ROADMAP spec." However, the note is buried in the behavior block rather than in a dedicated scope-guard section. If the behavior changes in a future phase, a reader may not realize it was an intentional Phase 1 decision.
   - **Resolution available**: Add a one-line comment in evaluate.ts or a section header in the plan's acceptance_criteria: "Empty-sizes behavior is a Phase 1 implementation decision — document in ADR or CONTEXT if it becomes a contract."

3. **Single-character label edge case test exists but label-table interaction is implicit** [Plan 01-02 Task 3 Test 8]
   - Test 8 covers `"X: 10"` parsing correctly, but the plan says "verify the label maps through the whitelist if it matches or produces UNKNOWN_LABEL if it does not." The label table in `labels.ts` maps `bust|chest|chest width → chest`, etc. A single-character label like "X" will not match any whitelist entry → UNKNOWN_LABEL. The test should explicitly assert UNKNOWN_LABEL for "X" to pin the rejection behavior, not just state "produces UNKNOWN_LABEL if it does not."
   - **Resolution available**: In 01-02 Task 3 Test 8, change the vague "produces UNKNOWN_LABEL if it does not" to a concrete assertion: `"X: 10" → parseChartText → normalizeChart → diagnostic code UNKNOWN_LABEL`.

4. **PARSER_VERSION and ENGINE_VERSION both start at 1.0.0 — collision risk in debugging logs** [Plans 01-02, 01-03]
   - Both `PARSER_VERSION = '1.0.0'` (01-02) and `ENGINE_VERSION = '1.0.0'` (01-03 via @fit/types) start at 1.0.0. This is correct for initial release but could cause confusion in debugging logs if both are printed. The evaluation.ts JSDoc at `packages/types/src/lib/evaluation.ts:30-38` explicitly distinguishes them ("parserVersion" vs "engineVersion"), but the plan's artifact documentation does not highlight this distinction prominently enough.
   - **Resolution available**: Add a note in 01-02 artifact documentation: "PARSER_VERSION is distinct from ENGINE_VERSION — they version independent subsystems (parsing vs scoring)."

#### LOW

1. **warnings.ts humanizer relocation note is future-looking but untracked** [Plan 01-04 Task 2]
   - The plan notes that `measurementLabel` (chest → "Chest") may need relocation to a shared package in Phase 3. This is correctly flagged as a future consideration, but it is not tracked in any backlog or deferred list. If Phase 3 forgets this note, the extension will need to duplicate the humanizer.
   - **Resolution available**: Add a brief comment in the plan or CONTEXT.md's deferred section: "Phase 3 must relocate measurementLabel to a shared package if the extension UI needs it."

2. **Plan 01-05 demo verify command uses `/tmp/` paths** [Plan 01-05 Task 1]
   - The verify block uses `> /tmp/demo-1.txt` and `diff /tmp/demo-1.txt /tmp/demo-2.txt`. On Windows (this workspace's platform), `/tmp/` may not resolve as expected in PowerShell. The acceptance criteria are platform-agnostic ("node tools/demo.mjs exits 0"), but the automated verify block may fail on Windows.
   - **Resolution available**: Change `/tmp/` to `$env:TEMP` or use a platform-agnostic temp path, or note the platform assumption in the verify block.

3. **Isolation audit path resolution depends on vitest working directory** [Plan 01-05 Task 3]
   - The isolation audit walks `packages/{types,measurements,fit-engine}/src` using relative paths. The plan notes "the task must confirm the walk covers all three packages by asserting the file count > 0 per package." This is correct, but the relative path from the spec file (inside `packages/fit-engine/src/lib/`) to the other packages' src directories depends on vitest's working directory, which is configured per-package via `vitest.config.mts`. If vitest runs from the package root (the expected behavior via nx), the relative path `../../..` resolves to the workspace root. This should be verified during execution.
   - **Resolution available**: In the isolation audit task action, add a note: "Verify the walk path resolves correctly by asserting file count > 0 per package on first run."

### Suggestions

1. Add `fitCategory(60) → 'poor'` and `fitCategory(59.9) → 'very poor'` to 01-03 Task 1 Test 6 to pin the lower boundary (addresses MEDIUM concern #1).
2. In 01-02 Task 3 Test 8, change the vague label-table assertion to a concrete `UNKNOWN_LABEL` assertion for the "X" label (addresses MEDIUM concern #3).
3. In 01-04 Task 2, add a one-line scope-guard comment about the empty-sizes decision (addresses MEDIUM concern #2).
4. In 01-05 Task 1 verify block, replace `/tmp/` with a platform-agnostic temp path or note the platform assumption (addresses LOW concern #2).

### Risk Assessment

**LOW** — The plans are well-researched with verified claims, concrete verification steps, and correct dependency ordering. No blocking HIGH concerns. The MEDIUM concerns are minor test-coverage gaps and documentation improvements that can be addressed during execution without plan restructuring. The ConfidenceLevel type duplication (previous cycle's HIGH) is fully resolved by the explicit reconciliation mechanism in 01-04.

---

## Consensus Summary

### Agreed Strengths

- Exceptional research depth with verified conversion values and cited references
- Comprehensive boundary test coverage (tolerance edges, plateau, fitCategory thresholds, confidence thresholds via integer cross-multiplication)
- Robust ADR-004 isolation proof via dual-layer defense (lint gate + fs audit)
- Determinism guarantees through property tests and byte-identical demo
- Correct Wave 0 gap identification (types test, fast-check install, tsconfig references)
- ConfidenceLevel type duplication fully resolved by explicit reconciliation in 01-04
- FIT_ENGINE.md scoring concept correctly implemented as plateau+falloff model

### Agreed Concerns

- fitCategory lower boundary (60/59.9) not pinned by a test — minor but should be added
- Empty-sizes-array behavior extends beyond ROADMAP spec without a dedicated scope guard
- Single-character label test assertion is vague ("produces UNKNOWN_LABEL if it does not")
- PARSER_VERSION/ENGINE_VERSION collision risk in debugging logs (minor documentation gap)

### Divergent Views

- No divergent views (single reviewer — cross-AI review requires multiple CLIs for divergent view detection)
