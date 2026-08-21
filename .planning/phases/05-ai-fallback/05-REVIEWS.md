---
reviewers: [inline-agent]
cycle: 2
date: 2026-08-21
plans_reviewed: [05-01-PLAN.md, 05-02-PLAN.md, 05-03-PLAN.md, 05-04-PLAN.md]
---

# Phase 5 Review — Cycle 1 (inline source-grounded review)

Reviewer note: external CLIs unavailable in this environment (opencode run deadlocks,
codex 401); review executed inline under the same contract — every plan claim checked
against current source before verdicts. Evidence uses `file:line` from HEAD `6bd70ab`.

## Per-Plan Verdicts

| Plan | Verdict | Summary |
|------|---------|---------|
| 05-01 | PASS (with H-1 exposure) | Interface, DTOs, mock provider, cache table, migration plan are internally consistent and match existing shapes. |
| 05-02 | REVISE (H-1) | Real Gemini path cites `toChartInput(rows)` — a conversion stage that is specified nowhere. |
| 05-03 | PASS | Cache read/write keyed by sha256(imageUrl+model), additive meta fields, await-wiring all verified against source. |
| 05-04 | PASS | Factory env-gating fully specified; module provider registration matches `extraction.module.ts`; logging redaction covered. |

## Consensus Summary

Plans are well-grounded: every pre-existing symbol they touch was VERIFIED in source —
`ExtractionService.normalize` is currently sync (`extraction.service.ts:22`), controller returns
without await (`extraction.controller.ts:20-22`) so the async-migration tasks in 05-01/05-03 are
real and correctly scoped; `NormalizeDto` caps match claims (`normalize.dto.ts`: rawSizeChart
optional ≤10k :41-44, sizeChartImageUrl optional `@IsUrl` :46-49, extractionMethod `@IsIn`
including `'image-chart'` :55-57, extractorVersion required :59-61); `ExtractionMetaDto` exists
and planned fields are additive (`extraction-result.dto.ts:114-137`); `normalizeChart` /
`parseChartText` / `PARSER_VERSION='1.0.0'` / `Diagnostic` all match
(`packages/measurements/src/lib/normalize.ts:53`, `parse.ts:173`, `types.ts:19`, `types.ts:138`);
schema has only User+FitProfile so ExtractionCache+migration are genuinely new;
`deriveStableId` precedent confirmed (`fit.service.ts:154-155`); class-validator
0.15.1 / class-transformer 0.5.1 present in workspace lockfile; `ExtractionModule` providers array
exists for 05-04's edit (`extraction.module.ts:5-8`); api-client `NormalizeResult.extraction`
nested shape confirmed (`packages/api-client/src/types.ts:44`). Env-key handling (GEMINI_API_KEY)
is fully specified in 05-02/05-04 including no-key → AI_UNAVAILABLE behavior — no finding there.

One systemic gap remains (H-1): the stage that turns vision-schema rows into
`StructuredSizeRow[]` is cited but never specified, and it sits exactly where the project's
never-silently-infer-units rule meets `normalizeChart`'s hard unit requirement.

## Current HIGH Concerns

### H-1 — Vision→chart conversion stage (`toChartInput`) is unspecified; unit-less charts will systematically fail or force silent unit inference

- **Plan:** 05-02-PLAN.md (Task 1 step 5: `run normalizeChart(toChartInput(rows))`); also
  referenced in 05-AI-SPEC.md §4 pseudocode line 354.
- **Evidence:**
  - `grep toChartInput .planning/` → only 2 hits: 05-AI-SPEC.md:354 and 05-02-PLAN.md:95.
    It appears in NO task's files/actions and NOT in 05-02's "Artifacts This Phase Produces".
  - The vision schema makes measurement fields optional with verbatim `rawValue`
    ("45-47"), and `unit` is `@IsOptional()` `@IsEnum(['cm','in'])`.
  - `normalizeChart` requires a defined unit per row — undefined unit → `MISSING_UNIT`
    error diagnostic and the row is DROPPED (`packages/measurements/src/lib/normalize.ts:96-105`).
    It also requires numeric `value`/`min`/`max`; it never parses `rawValue` text
    (`types.ts:63-87` — StructuredSizeRow rows carry numbers, raw strings are audit-only).
- **Why HIGH:** Most seller charts print bare numbers (unit only in a header, if anywhere).
    As planned, either (a) rows arrive with `unit: undefined` → every row dropped as
    MISSING_UNIT → `fail:true` after 3 paid LLM attempts — the fallback fails its primary
    use case (R009/R010 goal miss), or (b) the implementer improvises a silent default-to-cm
    inside `toChartInput`, violating the PROJECT "[Persistence] never infer a unit silently
    when ambiguity exists" constraint (D-12). Also unparsed `"45-47"` rawValues yield no
    usable measurement even with unit present.
- **Suggested resolution:** Promote `toChartInput` to an explicit 05-02 deliverable with
    specified rules: (1) range parsing of numeric bounds; (2) an explicit unit policy —
    e.g. accept an optional `chartUnit` context field captured from the chart header in the
    prompt/schema, map rows lacking resolvable units to a deliberate MISSING_UNIT-style
    diagnostic rather than silently defaulting; (3) unit specs covering both paths next to
    transcription.spec.

## Current Actionable Non-HIGH Concerns

None this cycle.

## Resolved This Cycle

N/A (first cycle).

## Verification Appendix

| Claim | Source check | Verdict |
|---|---|---|
| `normalize` is sync today; async migration needed | `extraction.service.ts:22`, `extraction.controller.ts:20-22` | VERIFIED |
| NormalizeDto caps (10k chart, IsUrl image URL, method enum incl image-chart) | `normalize.dto.ts:41-61` | VERIFIED |
| ExtractionMetaDto exists; aiModelVersion/extractionConfidence/cachedAt additive | `extraction-result.dto.ts:114-137` | VERIFIED |
| normalizeChart drops rows with undefined unit (MISSING_UNIT) | `measurements/src/lib/normalize.ts:96-105` | VERIFIED |
| normalizeChart needs numeric bounds; never parses rawValue | `measurements/src/lib/types.ts:63-87` | VERIFIED |
| PARSER_VERSION / Diagnostic shape | `measurements/src/lib/types.ts:19,138` | VERIFIED |
| No ExtractionCache model yet | `packages/db/prisma/schema.prisma` (only User, FitProfile) | VERIFIED |
| deriveStableId = sha256(mp:url).slice(0,12) | `fit/fit.service.ts:154-155` | VERIFIED |
| class-validator 0.15.1 / class-transformer 0.5.1 available | `pnpm-lock.yaml` | VERIFIED |
| ExtractionModule providers array editable; extraction.e2e-spec.ts exists | `extraction.module.ts:5-8`, glob | VERIFIED |
| `toChartInput` specified somewhere | grep `.planning/` → only citations, no spec | MISSING |

---

# Cycle 2 (post-replan verification) — commit d6a7aa2

## Per-Plan Verdicts

| Plan | Verdict | Summary |
|------|---------|---------|
| 05-01 | PASS | Mock rows now required normalize-ready (explicit unit 'cm' + numeric bounds + canonical labels); service's uniform 
ormalizeChart(rows) call stays valid for both providers. |
| 05-02 | PASS | H-1 fully incorporated — 	o-chart-input.ts is a specified Task 1 deliverable. |
| 05-03 | PASS | Unchanged; no interaction with row conversion. |
| 05-04 | PASS | Unchanged; no interaction with row conversion. |

## Consensus Summary

H-1 RESOLVED. The conversion stage is now specified end-to-end: 	oChartInput(rows, chartUnit?)
with rawValue range parsing, unit-evidence precedence (cell token > chart-declared chartUnit >
undefined fail-closed MISSING_UNIT) mirroring parse.ts's tokens-only discipline
(parse.ts:20-31); optional chartUnit added to the vision schema as transcription-only;
gemini.ts converts internally and returns normalize-ready StructuredSizeRow[] so the service's
provider-uniform call needs no change; spec coverage extended (transcription.spec cases e-g);
acceptance criteria + must_haves truth added. Verified present in: files_modified (:11),
must_haves truth (:31), artifacts (:37), task files (:85), conversion rules (:92-95), gemini
wiring (:104), index exports (:108), acceptance criteria (:115), spec cases (:139), spec AC
(:147), artifacts list (:162), incorporation record (:173). No new concerns introduced; no
contradictions with 05-03/05-04.

Non-actionable observation (recorded, no plan change): VisionExtractionResult.rows keeps the
loose SizeRowDto[] naming from cycle 1 while both providers now emit StructuredSizeRow-shaped
rows; behavior is fully pinned by the plans (both emit normalize-ready rows) and 05-02 already
modifies provider.ts, so the executor resolves the type alias trivially during implementation.

## Current HIGH Concerns

None.

## Current Actionable Non-HIGH Concerns

None.

## Resolved This Cycle

- H-1: toChartInput conversion stage specified in 05-02 (+ mock tightening in 05-01). Commit d6a7aa2.
