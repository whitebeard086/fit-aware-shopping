# Phase 1: Domain Foundation - Context

**Gathered:** 2026-08-14
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers the deterministic core of Fit-Aware Shopping: a `packages/measurements` package that normalizes raw seller size-chart data into canonical cm measurements with explicit diagnostics, and a `packages/fit-engine` package that scores a user FitProfile against a product's sizes and returns an explainable, repeatable FitEvaluation — recommended size, weighted fit score, per-measurement statuses, confidence, warnings, or an explicit insufficient-data outcome.

Pure TypeScript, zero infrastructure dependencies (ADR-004/D004 — non-revisable). No Redis, BullMQ, Playwright, LLM SDK, marketplace scraping, auth provider, or object storage in Milestone 1. The M001/S01 baseline (Nx 23 workspace + `packages/types` @fit/types with 8/8 DATA_MODEL types) is already shipped as prior work; this phase covers the S01 remainder (T03 module-boundary gate, T04 smoke spec + isolation audit, T05 baseline commit) plus S02 normalization, S03 scoring core, S04 confidence/diagnostics/insufficient-data, S05 hardening + isolation proof.

</domain>

<decisions>
## Implementation Decisions

### Scoring curve (S03 fit-engine)

- **D-01:** Partial-match scores use **linear falloff within tolerance** — a measurement scores 1.0 at exact match, linearly decreasing to 0 at the tolerance edge, and 0 beyond tolerance. This preserves monotonicity (score drops as a measurement moves farther from target) and keeps the result explainable per FIT_ENGINE.md and the existing `explanation` field.
- **D-02:** When a seller measurement is a **range** (min–max), score using the **overlap midpoint** — the midpoint of the intersection between the seller range and the user's acceptable range — not the lower bound, not the farthest edge. Matches FIT_ENGINE.md "evaluate overlap with the user's acceptable range rather than treating the lower bound as the actual value."
- **D-03:** The user's acceptable range is derived as **combined bounds**: `[max(min, target−tolerance), min(max, target+tolerance)]` when both min/max and target/tolerance are present; whichever bounds are stricter win. A requirement with only one bound form uses just that form.

### Weights & thresholds config (S03 fit-engine)

- **D-04:** Scoring weights and fit-category thresholds live in an **`EngineConfig` object** with exported defaults; callers may pass overrides. Pure-TS (no infra), satisfies R002 "configurable thresholds" and FIT_ENGINE.md "keep thresholds configurable/testable." Changing defaults = ENGINE_VERSION bump.
- **D-05:** Fit-category thresholds are a **validated monotonic array** in config (e.g. 90/80/70/60 → excellent/good/acceptable/poor/very-poor). The engine validates ascending order and boundary handling (90 vs 89.9), then assigns the label. Defaults come from FIT_ENGINE.md.
- **D-06:** Ties break by **confidence, then stable label order** — when scores are effectively tied, prefer the higher-confidence size; if still tied, choose the lower/ascending size label deterministically. Matches FIT_ENGINE.md "prefer the highest-confidence result when scores are effectively tied."

### Confidence model & insufficient-data (S04)

- **D-07:** Confidence is driven by **measurement completeness plus a required-measurements floor** (independent of the numerical fit score, per R004/ADR-010). In Phase 1 there is no live extraction-quality variance (fixture data only), so confidence = f(measurement availability).
- **D-08:** Completeness thresholds: **high ≥90%, medium ≥70%, low ≥40%, insufficient <40%** of the profile's measurements available on that size.
- **D-09:** A size missing **any required measurement** (`required: true` in the profile) is treated as **insufficient-data for that size** — it is excluded from ranking, never recommended.
- **D-10:** Insufficient-data is **per-size**. A size missing a required measurement is excluded; other sizes are still evaluated. The overall FitEvaluation returns no `recommendedSize` only when **no size is viable**.

### Normalization input contract (S02 packages/measurements)

- **D-11:** The canonical input contract is **structured raw rows** (per-size entries with label + measurement rows carrying raw label/value/unit). A **tolerant string parser** accepts R003-style chart text (e.g. `"XL: Bust 45-47\", Length 30.5\", Shoulder 18\""`) as a second input path and converts it to the structured contract. The core is tested against structured rows; the parser proves the R003 example end-to-end. The Phase 4 Temu adapter will emit structured rows directly.
- **D-12:** **Ambiguous rows are rejected individually** — a row with no clear unit, or a range with mixed units, is rejected with an explicit diagnostic; other rows in the chart still normalize. Never infer a unit silently (DATA_MODEL "Units"). Aligns with R003 "invalid or ambiguous measurements are rejected with explicit diagnostics."
- **D-13:** The normalization function returns **normalized sizes + per-row diagnostics + a fail flag** (boolean indicating whether the whole chart was usable). Callers decide how to handle partial normalization; raw source values are always retained (ADR-009).

### the agent's Discretion
- Exact regex grammar of the string parser (unit tokens, separators, edge formatting) — the researcher/planner may choose a robust tolerant grammar and property-test it.
- Internal function signatures, module file layout inside `packages/measurements` and `packages/fit-engine`, and which helper utilities are exported vs internal.
- Whether to weight confidence by number of applicable measurements or plain availability ratio (within the D-08 thresholds).
- The exact warnings taxonomy (wording of `warnings[]` entries) — planner may define consistent strings, e.g. "Chest is 2 cm wider than the preferred target."
- The M001 demo script format (S05 deliverable) — planner chooses the CLI/script shape that prints a FitEvaluation.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Fit engine specification
- `docs/FIT_ENGINE.md` — scoring concept, weighted-score formula, fit categories, recommendation rules, measurement importance defaults, testing requirements. The primary behavioral spec for `packages/fit-engine`.

### Data model
- `docs/DATA_MODEL.md` — canonical measurement types, FitProfile, Product, ProductSize, SizeMeasurement, FitEvaluation, MeasurementEvaluation shapes, unit conversion rules, persistence guidance. Source of truth for the domain shapes (already transcribed into `packages/types`).

### Architecture & decisions
- `docs/ARCHITECTURE.md` — monorepo layout (apps + packages), package dependency rules, ADR-002/004 isolation boundaries.
- `docs/DECISIONS.md — ADR register — ADR-004 (deterministic engine, non-revisable), ADR-006 (marketplace adapter isolation), ADR-009 (raw + normalized persistence), ADR-010 (confidence separate from score).
- `docs/EXTRACTION.md` — extraction pipeline context; S02 normalization feeds the extraction path (read for boundary awareness even though extraction is Phase 4).

### Project planning
- `.planning/PROJECT.md` — constraints (M001 scope, V1 scope guard), Key Decisions table (all locked).
- `.planning/REQUIREMENTS.md` — R002 (deterministic engine), R003 (canonical normalization), R004 (confidence/insufficient-data).
- `.planning/ROADMAP.md` §Phase 1 — goal, success criteria (5 items), dependency notes.

### Existing code (prior-work baseline)
- `packages/types/src/**` — @fit/types: already-shipped domain types (MeasurementType, FitProfile, Product, ProductSize, SizeMeasurement, FitEvaluation, MeasurementEvaluation), `CANONICAL_UNIT`, `ENGINE_VERSION`. `packages/measurements` and `packages/fit-engine` compile against these — do not redesign them.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/types` (@fit/types): all domain types shipped, zero runtime deps, `scope:pure` tag — the types both new packages consume.
- Nx 23 + pnpm monorepo baseline (root configs, tsconfig paths `@fit/*`, Vitest via `@nx/vitest`, ESLint 10 flat config): new libs should be generated with `nx g @nx/js:lib` following the T02 precedent.
- `docs/FIT_ENGINE.md` test list: exact match, range match, just-inside/outside tolerance, missing measurement, multiple sizes, weights, unit conversion, seller ranges, tied scores, insufficient required data, invalid/negative, confidence degradation — a ready-made test matrix for the planner.

### Established Patterns
- Library generation: `@nx/js:lib` with `--importPath=@fit/*` and `--tags=scope:pure`, bundler tsc, vitest runner (per S01-T02-SUMMARY).
- Pure-package discipline: zero runtime deps (`dependencies: {}`), `importHelpers: false`, no DOM lib in tsconfigs, nodenext relative imports with explicit `.js` extensions.
- Module boundaries: `@nx/enforce-module-boundaries` with `scope:pure`/`scope:app` tags + banned infra imports — gate to be wired in T03.

### Integration Points
- New libs: `packages/measurements` and `packages/fit-engine` (must appear in `tsconfig.base.json` paths and `pnpm-workspace.yaml`).
- `fit-engine` imports from `@fit/types` only; `measurements` imports from `@fit/types` only; neither imports the other.
- T03 wires the module-boundary gate at the Nx level; T04 adds a smoke spec proving the engine runs with no browser/API/DB/Redis/Playwright/LLM; T05 baseline commit.

</code_context>

<specifics>
## Specific Ideas

- "XL: Bust 45-47\", Length 30.5\", Shoulder 18\"" → canonical cm ranges with diagnostics — the R003 example is the concrete acceptance anchor for normalization.
- Success criterion #1: a demo script prints a complete FitEvaluation with no infra running — the planner should include this as a concrete deliverable in S05.
- The docs/ directory is the authoritative source; do not redesign the architecture unless a concrete implementation problem is discovered.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope.

</deferred>

---

*Phase: 1-Domain Foundation*
*Context gathered: 2026-08-14*
