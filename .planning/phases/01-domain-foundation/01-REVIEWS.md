---
phase: 01-domain-foundation
reviewers: [opencode]
reviewed_at: 2026-08-14T00:00:00Z
plans_reviewed: [01-01-PLAN.md, 01-02-PLAN.md, 01-03-PLAN.md, 01-04-PLAN.md, 01-05-PLAN.md]
---

# Cross-AI Plan Review - Phase 1: Domain Foundation

## OpenCode Review

### Summary

Phase 1's five plans are well-structured, deeply researched, and tightly aligned with the project's locked decisions (ADR-004 isolation, R002/R003/R004 requirements). The research document is exceptionally thorough with verified conversion values, resolved assumptions, and a complete pitfall catalog. The wave-based dependency ordering is correct, and each plan's verification steps are concrete and automatable. Two concerns warrant attention before execution: a type-level duplication risk across waves, and minor completeness gaps in file manifests and verification coverage.

### Strengths

- **Research depth**: Every claim in the plans is backed by [VERIFIED: local computation] or [CITED: ...] references. The conversion values (45in->114.3 etc.) are verified against Node 24. The fast-check package legitimacy audit (30.4M dl/wk, no postinstall) is thorough.
- **Boundary test coverage**: Plans 01-03 and 01-04 pin exact boundary behavior (tolerance edge = 0, plateau edges = 1.0, 90 vs 89.9 fitCategory). This eliminates ambiguity in implementation.
- **ADR-004 isolation proof**: The dual-layer defense (lint gate in 01-01 + fs-walk audit in 01-05) is robust. The audit self-excludes its own file to avoid self-failure, which is a thoughtful detail.
- **Determinism guarantees**: The property-test approach (evaluate twice -> toEqual) plus the byte-identical demo diff provides strong repeatability evidence.
- **T02 precedent reuse**: All plans reference the exact config files from packages/types as scaffolding analogs, reducing generator-related surprises.
- **Threat models**: Each plan includes a focused STRIDE register with concrete mitigations. No critical/high threats identified, which is appropriate for a zero-infra pure-TS phase.

### Concerns

#### HIGH

1. **ConfidenceLevel type duplication across waves (01-03 vs 01-04)** [Plan 01-03 Task 2, Plan 01-04 Task 1]
   - Plan 01-03 Task 2 (Wave 2) creates a local ConfidenceLevel type in ank.ts: "Use a local ConfidenceLevel type (the 4-value union) so rank.ts does not need to import the evaluation shape."
   - Plan 01-04 Task 1 (Wave 3) creates the canonical ConfidenceLevel in confidence.ts: "export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient'"
   - Both are in packages/fit-engine/src/lib/. The rank.ts file imports the local type; confidence.ts exports a different declaration of the same union. This creates type-level duplication where two files define the same string union independently. While TypeScript will treat them as structurally compatible, this is a maintenance risk: if a new confidence level is added (e.g. 'extracted' for Phase 5), one file may be updated while the other is not, causing silent drift.
   - **Resolution needed**: Plan 01-04 should either (a) re-export the ConfidenceLevel from confidence.ts and have rank.ts import it (since both are in the same package and wave), or (b) plan 01-03 should explicitly note that the local type is a placeholder that will be replaced in 01-04. The current approach of two independent definitions is fragile.

#### MEDIUM

1. **Plan 01-01 files_modified missing probe file** [Plan 01-01 Task 1]
   - Task 1 creates packages/types/src/lib/__gate_probe.spec.ts as a temporary verification artifact and deletes it. This file is not listed in iles_modified. While the file is deleted, listing it (even as a transient artifact) improves traceability and prevents confusion during code review.

2. **Plan 01-05 demo dist import paths need verification** [Plan 01-05 Task 1]
   - The demo imports from '../packages/measurements/dist/index.js' and '../packages/fit-engine/dist/index.js'. The plan states 
x build produces these, but the exact dist output path depends on the Nx builder configuration (tsc bundler). The plan should verify the dist structure matches by inspecting an existing package's dist after build (e.g. packages/types/dist/).

3. **Plan 01-01 verify command uses PowerShell syntax** [Plan 01-01 Task 1]
   - The <automated> verify block uses Create-Object (Get-Content ...) which is PowerShell-specific. If this plan is executed in a bash/WSL environment, the verify step will fail. The plan should use a cross-platform verification approach or note the platform assumption.

4. **Plan 01-02 single-character label edge case** [Plan 01-02 Task 3]
   - The parser tests cover the R003 anchor, size header forms, range separators, and unit aliases, but do not explicitly test single-character measurement labels (e.g. "X: 10"). While the tolerant grammar should handle this, an explicit edge case test would pin the behavior.

5. **Plan 01-04 empty sizes array contract** [Plan 01-04 Task 2]
   - Test 8 states "evaluate with an empty sizes array -> identical D-10 outcome to all-sizes-insufficient." The ROADMAP success criteria do not explicitly define empty-sizes behavior. While the plan's choice (treat as no viable sizes) is reasonable, it should note this is an implementation decision extending beyond the ROADMAP spec, and the test pins the chosen behavior.

#### LOW

1. **Plan 01-02 PARSER_VERSION naming collision risk** [Plan 01-02 Task 1]
   - PARSER_VERSION = '1.0.0' in measurements and ENGINE_VERSION = '1.0.0' in types both start at 1.0.0. This is fine for initial release but could cause confusion in debugging if both are logged. Consider distinct initial values (e.g. parser 0.1.0).

2. **Plan 01-04 warnings.ts placement** [Plan 01-04 Task 2]
   - measurementLabel humanizer (chest -> "Chest") in warnings.ts is useful for the demo and future UI. However, if the extension (Phase 3) needs the same humanization, this function will need to move to a shared package. Worth noting as a future consideration.

### Suggestions

1. Add a note in Plan 01-03 Task 2 that the local ConfidenceLevel in rank.ts is intentionally duplicated from the canonical type that will land in confidence.ts (Wave 3), and that the 01-04 plan should reconcile them.

2. In Plan 01-01 Task 1, add __gate_probe.spec.ts to the files list with a note that it is transient (created and deleted within the task).

3. In Plan 01-05 Task 1, add a preliminary step to verify the dist output structure after 
x build before writing the demo imports.

4. Consider adding a itCategory boundary test for exactly 60.0 -> 'poor' and 59.9 -> 'very poor' in Plan 01-03 to pin the lower boundary (the plan tests 90/89.9 but not 60/59.9).

### Risk Assessment

**LOW** - The plans are well-researched with verified claims, concrete verification steps, and correct dependency ordering. The HIGH concern (ConfidenceLevel duplication) is a maintainability issue that can be resolved during execution by having 01-04 re-export the type and 01-03 import it. No blocking risks identified.

---

## Consensus Summary

### Agreed Strengths

- Exceptional research depth with verified conversion values and cited references
- Comprehensive boundary test coverage (tolerance edges, plateau, fitCategory thresholds)
- Robust ADR-004 isolation proof via dual-layer defense (lint gate + fs audit)
- Determinism guarantees through property tests and byte-identical demo

### Agreed Concerns

- ConfidenceLevel type duplication across Waves 2 and 3 in fit-engine (rank.ts vs confidence.ts)
- Plan 01-01 verify command platform specificity (PowerShell syntax)
- Missing transient file in 01-01 files_modified manifest

### Divergent Views

- No divergent views (single reviewer)
