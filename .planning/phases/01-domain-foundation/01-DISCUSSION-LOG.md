# Phase 1: Domain Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-14
**Phase:** 1-Domain Foundation
**Areas discussed:** Partial-match scoring curve, Weights & thresholds config, Confidence model & insufficient-data, Normalization input contract

---

## Partial-match scoring curve

| Option | Description | Selected |
|--------|-------------|----------|
| Linear falloff | Score 1.0 at exact match, linearly decreasing to 0 at tolerance edge; 0 beyond tolerance | ✓ |
| Discrete tiers | match=1.0, close=0.6, miss=0 — coarse but simple | |
| Linear + miss floor | Linear within tolerance down to a floor (e.g. 0.2), then 0 | |

**User's choice:** Linear falloff (Recommended)
**Notes:** — (agreed with recommendation)

---

## Range overlap

| Option | Description | Selected |
|--------|-------------|----------|
| Use overlap midpoint | Score based on the midpoint of the intersection between seller range and user acceptable range | ✓ |
| Worst-case bound | Score based on the farthest edge — conservative | |
| Best-case bound | Score based on the nearest edge — optimistic | |
| Proportional overlap | Score proportional to fraction of seller range inside user acceptable range | |

**User's choice:** Use overlap midpoint (Recommended)
**Notes:** — (agreed with recommendation)

---

## Acceptable range derivation

| Option | Description | Selected |
|--------|-------------|----------|
| Combined bounds | Acceptable = [max(min, target−tolerance), min(max, target+tolerance)] — stricter wins | ✓ |
| target±tolerance only | Ignore min/max when target present | |
| min/max only | Ignore target/tolerance when min/max present | |

**User's choice:** Combined bounds (Recommended)
**Notes:** — (agreed with recommendation)

---

## Weights & thresholds config

| Option | Description | Selected |
|--------|-------------|----------|
| EngineConfig object | Default EngineConfig exported; callers may pass overrides. Pure-TS, satisfies R002 | ✓ |
| Hard-coded constants | Defaults baked in; change requires code edit + version bump | |
| Per-category defaults | EngineConfig holds per-garment-category default weights; profile overrides win | |

**User's choice:** EngineConfig object (Recommended)
**Notes:** — (agreed with recommendation)

---

## Fit categories

| Option | Description | Selected |
|--------|-------------|----------|
| Validated monotonic array | Config holds sorted cutoffs; engine validates ascending order + boundary, assigns label | ✓ |
| Fixed thresholds only | Categories not configurable in V1 | |
| Score not labeled | No fit-category label at all | |

**User's choice:** Validated monotonic array (Recommended)
**Notes:** — (agreed with recommendation)

---

## Tie-breaking

| Option | Description | Selected |
|--------|-------------|----------|
| Confidence, then label order | Higher extraction confidence wins; if still tied, ascending label | ✓ |
| Score-only, deterministic | Pick first by stable order; no confidence tie-break | |
| Tie reports multiple | Return all tied sizes; caller decides | |

**User's choice:** Confidence, then label order (Recommended)
**Notes:** — (agreed with recommendation)

---

## Confidence model

| Option | Description | Selected |
|--------|-------------|----------|
| Completeness + required floor | Confidence from % measurements available; insufficient when required measurement missing or completeness below floor | ✓ |
| Completeness only | Pure % available → high/medium/low | |
| Include extraction quality | Fold ProductSize.extractionConfidence into calc now | |

**User's choice:** Completeness + required floor (Recommended)
**Notes:** — (agreed with recommendation)

---

## Completeness thresholds

| Option | Description | Selected |
|--------|-------------|----------|
| 90/70/40 | high ≥90%, medium ≥70%, low ≥40%, insufficient <40% | ✓ |
| 80/60/40 | high ≥80%, medium ≥60%, low ≥40% | |
| Only required-based | high if all required present; medium/low/insufficient otherwise | |

**User's choice:** 90/70/40 (Recommended)
**Notes:** — (agreed with recommendation)

---

## Insufficient-data trigger

| Option | Description | Selected |
|--------|-------------|----------|
| Any required missing → insufficient | If any required:true measurement has no product measurement, return insufficient-data for that size | ✓ |
| Completeness <40% → insufficient | Only the completeness floor triggers insufficient-data | |
| Both conditions | Any required missing OR completeness <40% | |

**User's choice:** Any required missing → insufficient (Recommended)
**Notes:** Refined by the follow-up question below.

---

## Insufficient-data scope

| Option | Description | Selected |
|--------|-------------|----------|
| Per-size, exclude that size | Sizes missing a required measurement excluded from ranking; remaining sizes evaluated. Overall insufficient only if NO size viable | ✓ |
| Whole evaluation | Any size missing required → entire FitEvaluation insufficient | |
| Whole evaluation only if all sizes | Only when all sizes lack required measurements | |

**User's choice:** Per-size, exclude that size (Recommended)
**Notes:** — (agreed with recommendation)

---

## Normalization input contract

| Option | Description | Selected |
|--------|-------------|----------|
| Structured rows + string parser | Canonical contract is structured raw rows; a tolerant string parser handles R003-style chart text | ✓ |
| Structured rows only | Canonical contract only; Phase 4 adapter produces rows directly | |
| Raw chart string only | Parser-first; regex handles the R003 example | |

**User's choice:** Structured rows + string parser (Recommended)
**Notes:** — (agreed with recommendation)

---

## Unit ambiguity handling

| Option | Description | Selected |
|--------|-------------|----------|
| Reject ambiguous row | A row with no clear unit, or mixed-unit ranges, rejected with diagnostic; other rows normalize | ✓ |
| Reject whole chart | Any ambiguity rejects the entire chart | |
| Unitless treated as cm | Unitless defaults to cm (assumption explicit in diagnostics) | |

**User's choice:** Reject ambiguous row (Recommended)
**Notes:** — (agreed with recommendation)

---

## Partial output on failures

| Option | Description | Selected |
|--------|-------------|----------|
| Rows + diagnostics + fail flag | Return normalized sizes, per-row diagnostics, and a boolean chart-usability flag | ✓ |
| All-or-nothing | Return only if every row normalizes; else throw | |
| Rows + diagnostics only | Caller decides usability | |

**User's choice:** Rows + diagnostics + fail flag (Recommended)
**Notes:** — (agreed with recommendation)

---

## the agent's Discretion

- Exact regex grammar of the string parser.
- Internal function signatures and file layout inside packages/measurements and packages/fit-engine.
- Confidence weighting detail (plain availability ratio within thresholds).
- Exact warnings[] taxonomy wording.
- M001 demo script format (S05 deliverable).

## Deferred Ideas

- None — discussion stayed within phase scope.
