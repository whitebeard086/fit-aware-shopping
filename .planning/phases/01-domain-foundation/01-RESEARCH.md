<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Scoring curve (S03 fit-engine)

- **D-01:** Partial-match scores use **linear falloff within tolerance** — a measurement scores 1.0 at exact match, linearly decreasing to 0 at the tolerance edge, and 0 beyond tolerance. This preserves monotonicity (score drops as a measurement moves farther from target) and keeps the result explainable per FIT_ENGINE.md and the existing `explanation` field.
- **D-02:** When a seller measurement is a **range** (min–max), score using the **overlap midpoint** — the midpoint of the intersection between the seller range and the user's acceptable range — not the lower bound, not the farthest edge. Matches FIT_ENGINE.md "evaluate overlap with the user's acceptable range rather than treating the lower bound as the actual value."
- **D-03:** The user's acceptable range is derived as **combined bounds**: `[max(min, target−tolerance), min(max, target+tolerance)]` when both min/max and target/tolerance are present; whichever bounds are stricter win. A requirement with only one bound form uses just that form.

#### Weights & thresholds config (S03 fit-engine)

- **D-04:** Scoring weights and fit-category thresholds live in an **`EngineConfig` object** with exported defaults; callers may pass overrides. Pure-TS (no infra), satisfies R002 "configurable thresholds" and FIT_ENGINE.md "keep thresholds configurable/testable." Changing defaults = ENGINE_VERSION bump.
- **D-05:** Fit-category thresholds are a **validated monotonic array** in config (e.g. 90/80/70/60 → excellent/good/acceptable/poor/very-poor). The engine validates ascending order and boundary handling (90 vs 89.9), then assigns the label. Defaults come from FIT_ENGINE.md.
- **D-06:** Ties break by **confidence, then stable label order** — when scores are effectively tied, prefer the higher-confidence size; if still tied, choose the lower/ascending size label deterministically. Matches FIT_ENGINE.md "prefer the highest-confidence result when scores are effectively tied."

#### Confidence model & insufficient-data (S04)

- **D-07:** Confidence is driven by **measurement completeness plus a required-measurements floor** (independent of the numerical fit score, per R004/ADR-010). In Phase 1 there is no live extraction-quality variance (fixture data only), so confidence = f(measurement availability).
- **D-08:** Completeness thresholds: **high ≥90%, medium ≥70%, low ≥40%, insufficient <40%** of the profile's measurements available on that size.
- **D-09:** A size missing **any required measurement** (`required: true` in the profile) is treated as **insufficient-data for that size** — it is excluded from ranking, never recommended.
- **D-10:** Insufficient-data is **per-size**. A size missing a required measurement is excluded; other sizes are still evaluated. The overall FitEvaluation returns no `recommendedSize` only when **no size is viable**.

#### Normalization input contract (S02 packages/measurements)

- **D-11:** The canonical input contract is **structured raw rows** (per-size entries with label + measurement rows carrying raw label/value/unit). A **tolerant string parser** accepts R003-style chart text (e.g. `"XL: Bust 45-47\", Length 30.5\", Shoulder 18\""`) as a second input path and converts it to the structured contract. The core is tested against structured rows; the parser proves the R003 example end-to-end. The Phase 4 Temu adapter will emit structured rows directly.
- **D-12:** **Ambiguous rows are rejected individually** — a row with no clear unit, or a range with mixed units, is rejected with an explicit diagnostic; other rows in the chart still normalize. Never infer a unit silently (DATA_MODEL "Units"). Aligns with R003 "invalid or ambiguous measurements are rejected with explicit diagnostics."
- **D-13:** The normalization function returns **normalized sizes + per-row diagnostics + a fail flag** (boolean indicating whether the whole chart was usable). Callers decide how to handle partial normalization; raw source values are always retained (ADR-009).

### the agent's Discretion
- Exact regex grammar of the string parser (unit tokens, separators, edge formatting) — the researcher/planner may choose a robust tolerant grammar and property-test it.
- Internal function signatures, module file layout inside `packages/measurements` and `packages/fit-engine`, and which helper utilities are exported vs internal.
- Whether to weight confidence by number of applicable measurements or plain availability ratio (within the D-08 thresholds).
- The exact warnings taxonomy (wording of `warnings[]` entries) — planner may define consistent strings, e.g. "Chest is 2 cm wider than the preferred target."
- The M001 demo script format (S05 deliverable) — planner chooses the CLI/script shape that prints a FitEvaluation.

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope.

</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R002 | Final fit score and recommendation computed by a deterministic, explainable engine: weighted per-measurement scoring against the profile, size ranking, per-measurement diagnostics, configurable thresholds; LLM never participates | Scoring model (§Pattern 1), EngineConfig (Pattern 4), tie-break/ranking (Pattern 6), determinism rules (§Common Pitfalls 3, 8), module-boundary gate (§T03) proving no infra import |
| R003 | Seller size-chart labels map to 10 canonical measurement types; units convert to cm; seller ranges preserved; invalid/ambiguous rejected with explicit diagnostics; raw source values retained | Normalization pipeline (§Pattern 5), label table + tolerant parser (§Pattern 5, Code Examples), integer-math conversion (§Pattern 5), per-row rejection with diagnostics (D-12/D-13) |
| R004 | Confidence reflects measurement completeness independent of fit score; missing measurements unavailable (never a silent match); explicit insufficient-data outcome with no invented recommendation | Confidence model (Pattern 5 in fit-engine section), per-size insufficient (D-09/D-10), `unavailable` status mapping, demo script (§S05) proving the outcome |

</phase_requirements>

# Phase 1: Domain Foundation — Research

**Researched:** 2026-08-14
**Domain:** Pure-TypeScript measurement normalization + deterministic fit scoring (zero-infra domain core)
**Confidence:** HIGH (stack/tooling verified against the repo + registry; scoring-model synthesis is MEDIUM pending planner confirmation of the plateau refinement)

## Summary

Phase 1 ships two new zero-runtime-dep libraries on top of the shipped `@fit/types` baseline: `packages/measurements` (S02 — normalize raw seller size-chart rows to canonical cm, with per-row diagnostics and a tolerant string parser for the R003 example) and `packages/fit-engine` (S03/S04 — score a FitProfile against a Product's sizes and return an explainable, deterministic FitEvaluation with confidence and insufficient-data handling). It also finishes S01 (T03 module-boundary gate, T04 smoke spec + isolation audit, T05 baseline verification) and delivers the S05 demo script + isolation proof.

**Primary recommendation:** Hand-roll everything computational (unit conversion, parser, scoring) as pure functions — zero runtime deps is a locked constraint (ADR-004) and no library exists for size-chart parsing anyway; add exactly one dev dependency, `fast-check` (property tests), at the workspace root following the T02 precedent (all tooling at root, `dependencies: {}` per package). The scoring model is the composition of D-01/D-02/D-03: a **full-score plateau over the combined-bounds acceptable range, with linear falloff from the plateau edges to the tolerance edges** (this satisfies FIT_ENGINE.md's "inside acceptable range → full score / outside but within tolerance → partial / beyond → zero" AND D-01's "1.0 at exact match, linear to 0 at the tolerance edge"). The Nx gate (T03) is `depConstraints: [{ sourceTag: 'scope:pure', onlyDependOnLibsWithTags: ['scope:pure'], bannedExternalImports: [infra list] }]` — option names verified in the installed `@nx/eslint-plugin` 23.1.1.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Unit conversion (in↔cm) + rounding | packages/measurements | — | Canonicalization happens at ingestion (DATA_MODEL "Units"); zero-dep pure functions |
| Seller label → canonical MeasurementType mapping | packages/measurements | — | Data-driven table per EXTRACTION.md; marketplace-agnostic (ADR-006) |
| String chart parsing (R003 path) | packages/measurements | — | Second input path to the structured contract (D-11); tolerant, property-tested |
| Range/value normalization + validation | packages/measurements | — | Per-row rejection with diagnostics (D-12); raw values retained (D-13/ADR-009) |
| Acceptable-range derivation (combined bounds) | packages/fit-engine | — | D-03; scoring input computed from profile requirements |
| Per-measurement scoring (falloff, overlap midpoint) | packages/fit-engine | — | D-01/D-02; explainable per-measurement scores + statuses |
| Weighted score + fit categories | packages/fit-engine | — | FIT_ENGINE.md formula; EngineConfig thresholds (D-04/D-05) |
| Confidence + insufficient-data | packages/fit-engine | — | D-07/D-08/D-09/D-10; independent of score (ADR-010) |
| Ranking + tie-breaking | packages/fit-engine | — | D-06; total-order comparator → determinism |
| Module-boundary enforcement | workspace config (eslint.config.mjs) | packages (tags in project.json) | @nx/enforce-module-boundaries; tag source of truth in project.json (T02 precedent) |
| Isolation proof (audit) | workspace test (vitest spec) | — | fs-grep of src for banned imports; T04 deliverable |
| Demo (prints FitEvaluation) | tools/demo.mjs (plain node on dist) | — | No tsx/strip-types needed; proves dist standalone; S05 deliverable |

**Rule:** `measurements` and `fit-engine` each import from `@fit/types` ONLY; neither imports the other; both are `scope:pure`.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| (none — hand-rolled pure TS) | — | unit conversion, parser, scoring, confidence | ADR-004 zero-dep is non-revisable; no library for size-chart parsing exists; 2-unit conversion and linear math are trivially hand-rolled correctly |

### Supporting (dev-only — workspace root, T02 precedent)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| fast-check | 4.9.0 | Property-based tests: determinism, monotonicity, conversion round-trip, parser round-trip | Every `*.properties.spec.ts` in measurements + fit-engine |
| vitest | 4.1.10 (installed) | Unit test runner via @nx/vitest 23.1.1 | Already wired; per-package vitest.config.mts (T02 pattern) |
| @nx/eslint-plugin | 23.1.1 (installed) | @nx/enforce-module-boundaries gate | T03 — extend existing depConstraints |

**Installation (one new package):**
```bash
pnpm add -D fast-check    # workspace root devDependencies — keeps lib package.jsons at dependencies: {}
```

**Version verification (done):** fast-check 4.9.0 published 2026-07-08, 30.4M weekly downloads, repo github.com/dubzzz/fast-check, no postinstall script — `[VERIFIED: npm registry + legitimacy gate + fast-check.dev]`. Runtime stack: Node v24.18.0, pnpm 11.15.1, Nx/@nx 23.1.1, Vitest 4.1.10, TS 6.0.2 API alias + @typescript/native 7.0.2 — all verified against the installed repo.

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled conversion | `convert-units`, `uom`, `decimal.js` | Zero-dep constraint rules them out; 2 units × 1 exact factor is ~6 lines; decimal.js is overkill when integer arithmetic (×254) is exact and deterministic |
| Hand-rolled parser | any chart-parsing npm package | None exists for clothing size charts (`[ASSUMED]` — websearch found no established library); would also violate zero-dep and D-11's controlled contract |
| fast-check | hand-rolled seeded PRNG | fast-check gives shrinking + seed replay + 30M dl/wk battle-tested arbitraries; hand-rolling a shrinker is real work for zero benefit — dev-only, doesn't violate zero-dep |
| `nx run` demo script | tsx / ts-node / node --strip-types | tsx is an extra dep; Node 24 strip-types does NOT rewrite `.js`-extension imports used by nodenext src files — plain node on built dist is zero-dep and doubles as an isolation proof |

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| fast-check | npm | 8 yrs | 30.4M/wk | github.com/dubzzz/fast-check | [OK] | Approved — root devDep |
| @nx/eslint-plugin | npm | installed | — | github.com/nrwl/nx | [OK] | Approved — already present, no install |
| vitest / @nx/vitest | npm | installed | — | github.com/vitest-dev/vitest | [OK] | Approved — already present, no install |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none
**No runtime dependencies are added in this phase.** Every package keeps `dependencies: {}` (T02 discipline). Postinstall check: fast-check has no postinstall script — verified via legitimacy gate.

## Architecture Patterns

### System Architecture Diagram

```
                        Seller chart text (R003 example)
                        "XL: Bust 45-47\", Length 30.5\", Shoulder 18\""
                                      │
                                      ▼
        ┌────────────────── packages/measurements ──────────────────┐
        │  parseChartText(text)  ── tolerant string parser (D-11)   │
        │        │                                                  │
        │        ▼                                                  │
        │  Structured raw rows: { sizeLabel, rows: [{label,        │
        │    value|min|max, unit, rawLabel, rawValue }] }           │
        │        │                                                  │
        │        ▼                                                  │
        │  normalizeChart(rows)  ── unit conversion (×254 int math) │
        │    label table → MeasurementType                          │
        │    per-row validation → reject w/ diagnostic (D-12)       │
        │        │                                                  │
        │        ▼                                                  │
        │  { sizes: NormalizedSize[] (cm),                          │
        │    diagnostics[], fail: boolean, parserVersion } (D-13)   │
        └────────────────────────┬──────────────────────────────────┘
                                 │  canonical cm only (never infra)
                                 ▼
        ┌──────────────────── packages/fit-engine ──────────────────┐
        │  evaluate(profile, product, sizes, config?)               │
        │   per size, per requirement:                              │
        │     acceptable = combinedBounds(min,max,target,tol) (D-03)│
        │     score = plateau+falloff(overlapMidpoint(seller,       │
        │             acceptable)) (D-01,D-02)                      │
        │     status = match|close|miss|unavailable                 │
        │   weighted score = Σ(score·w)/Σ(applicable w)             │
        │   confidence = completeness → high|medium|low (D-07/08)   │
        │   required-missing → per-size insufficient (D-09)         │
        │   rank: score ↓, confidence ↓, size order ↑ (D-06)        │
        │   fit category via monotonic thresholds (D-05)            │
        └────────────────────────┬──────────────────────────────────┘
                                 ▼
        FitEvaluation { recommendedSize?, score?, measurements[],
                        warnings[], confidence, engineVersion }
                                 ▼
        tools/demo.mjs prints it — no browser/API/DB/Redis/LLM (S05)
```

### Recommended Project Structure

```
packages/measurements/
├── project.json            # tags: ["scope:pure"]
├── package.json            # dependencies: {} (zero runtime deps)
├── tsconfig.json / tsconfig.lib.json / tsconfig.spec.json
├── vitest.config.mts       # T02 pattern (cacheDir, node env, include glob)
└── src/
    ├── index.ts            # public exports only
    ├── lib/
    │   ├── types.ts        # RawSizeRow, StructuredSizeRow, NormalizedSize,
    │   │                   #   NormalizedMeasurement (unit:'cm' + sourceUnit/raw),
    │   │                   #   Diagnostic, PARSER_VERSION
    │   ├── convert.ts      # toCm(inches), round2 — integer ×254 math
    │   ├── labels.ts       # label → MeasurementType table (EXTRACTION.md)
    │   ├── diagnostics.ts  # Diagnostic codes + builders
    │   ├── normalize.ts    # normalizeChart(rows) → sizes + diagnostics + fail
    │   └── parse.ts        # parseChartText(text) → structured rows
    └── lib/*.spec.ts       # unit tests + *.properties.spec.ts (fast-check)

packages/fit-engine/
├── project.json            # tags: ["scope:pure"]
├── package.json            # dependencies: {} (imports @fit/types via workspace only)
├── tsconfig.* / vitest.config.mts
└── src/
    ├── index.ts
    ├── lib/
    │   ├── config.ts       # EngineConfig, DEFAULT_CONFIG, validateConfig()
    │   ├── acceptable-range.ts  # combinedBounds() (D-03)
    │   ├── scoring.ts      # measurementScore() plateau+falloff (D-01), overlapMidpoint() (D-02)
    │   ├── confidence.ts   # completeness, level thresholds (D-07/08/09)
    │   ├── rank.ts         # sizeOrder comparator, tie-breaking (D-06)
    │   ├── warnings.ts     # warnings taxonomy
    │   ├── evaluate.ts     # evaluate() orchestrator → FitEvaluation
    │   └── smoke.spec.ts   # T04: end-to-end R003 path, determinism, no-infra proof
    └── lib/*.spec.ts       # FIT_ENGINE.md test matrix

tools/
└── demo.mjs                # S05: imports dist, prints FitEvaluation (plain node)

eslint.config.mjs           # T03: scope:pure depConstraints + bannedExternalImports
```

### Pattern 1: Scoring — plateau + linear falloff (D-01 × D-03, resolves FIT_ENGINE.md)

**What:** The acceptable range `[a,b]` is the combined bounds (D-03). A measurement inside `[a,b]` scores 1.0 (FIT_ENGINE.md "inside the acceptable range → full score"); outside but within `tolerance` of the plateau edge it falls off linearly to 0 at the tolerance edge (D-01 "1.0 at exact match, linearly decreasing to 0 at the tolerance edge" — exact match is inside the plateau); beyond tolerance → 0. When `tolerance` is absent, the falloff width is 0 (step function). When only `target+tolerance` exists, `[a,b] = [target−tol, target+tol]` so the plateau is the whole tolerance span and there is no partial zone.

**Why:** This is the only model satisfying both the FIT_ENGINE.md three-bullet scoring concept AND D-01's monotonic falloff AND D-03's combined bounds. The alternative reading (linear falloff centered on target, no plateau) violates FIT_ENGINE.md "inside acceptable range → full score".

```typescript
// Source: synthesized from docs/FIT_ENGINE.md + D-01/D-03; [VERIFIED: local computation]
export function measurementScore(
  value: number, acceptable: { min: number; max: number },
  tolerance: number | undefined,
): number {
  const { min, max } = acceptable;
  if (value >= min && value <= max) return 1;            // inside plateau → full score
  const tol = tolerance ?? 0;                            // no tolerance → step function
  if (value > max) return Math.max(0, 1 - (value - max) / tol);
  return Math.max(0, 1 - (min - value) / tol);
}
// match: score === 1 | close: 0 < score < 1 | miss: score === 0 | unavailable: no seller data
```

### Pattern 2: Range overlap scoring (D-02)

**What:** For a seller range `[s1,s2]`, compute the overlap with the acceptable range `[a,b]`; the scored value is the midpoint of the overlap. Empty overlap (seller range entirely outside acceptable): score the *closest edge* of the seller range to the acceptable range (this is the fair refinement of "overlap midpoint" — the seller could have extended to that edge; keeps monotonicity and explainability). **Planner must state this empty-overlap rule explicitly in PLAN.md and add a test** — it is unspecified by D-02.

```typescript
// Source: synthesized from D-02; empty-overlap rule is an [ASSUMED] refinement
export function overlapMidpoint(
  s1: number, s2: number,
  a: number, b: number,
): { value: number; overlap: [number, number] | null } {
  const lo = Math.max(s1, a), hi = Math.min(s2, b);
  if (lo <= hi) return { value: (lo + hi) / 2, overlap: [lo, hi] };
  // empty overlap → nearest edge of seller range
  const distLo = Math.abs(s1 - b), distHi = Math.abs(s2 - a);
  return distLo <= distHi ? { value: s1, overlap: null } : { value: s2, overlap: null };
}
```

### Pattern 3: Weighted score + status mapping

**What:** `overall = Σ(score_i · weight_i) / Σ(weight_i)` over **applicable** requirements (seller measurement present AND requirement applicable). Applicability rule (recommended, `[ASSUMED]`): `weight > 0 OR required === true` — a weight-0 requirement neither scores nor counts in the denominator or completeness. Scale to 0–100 (`Math.round(sum * 10000) / 100` for determinism; see Pitfall 1). If the denominator is 0 (no applicable measurements), the size is insufficient-data. Status mapping: `match` (score === 1) / `close` (0 < score < 1) / `miss` (score === 0) / `unavailable` (seller missing) — unavailable never contributes a score and never counts as a match (R004).

```typescript
// Source: docs/FIT_ENGINE.md "Weighted score"; applicability rule [ASSUMED]
const applicable = requirements.filter(r => sellerHas(r.type) && (r.weight > 0 || r.required));
const denom = applicable.reduce((s, r) => s + r.weight, 0);
const score = denom === 0
  ? null                                        // → per-size insufficient
  : round2(100 * applicable.reduce((s, r) => s + perMeasurement[r.type].score! * r.weight, 0) / denom);
```

### Pattern 4: EngineConfig with validation (D-04/D-05)

**What:** `EngineConfig = { fitCategories: { threshold: number; label: string }[]; tieEpsilon: number; scorePrecision: number }` (weights stay on the profile's `MeasurementRequirement` — FIT_ENGINE.md "weights configurable by garment category and user preference" is Phase 2's job; Phase 1 keeps them in the profile). `validateConfig()` throws on non-ascending thresholds, empty array, negative epsilon. Defaults from FIT_ENGINE.md: `[{90,'excellent'},{80,'good'},{70,'acceptable'},{60,'poor'},{0,'very poor'}]` — note the final entry must exist at threshold `0` so every score has a label. Label assignment is `>= threshold` (89.9 → 'good'; 90 → 'excellent'). Changing defaults → `ENGINE_VERSION` bump (D-04; also fits the JSDoc on `ENGINE_VERSION` in @fit/types).

```typescript
// Source: D-04/D-05 + docs/FIT_ENGINE.md "Fit categories"
export function fitCategory(score: number, cfg: EngineConfig): string {
  for (const { threshold, label } of cfg.fitCategories) {
    if (score >= threshold) return label;
  }
  return cfg.fitCategories[cfg.fitCategories.length - 1].label;
}
```

### Pattern 5: Confidence + insufficient-data (D-07..D-10)

**What:** Per-size confidence from completeness — the ratio of the profile's applicable measurements available on that size (`[ASSUMED]` refinement within D-08's discretion: plain availability ratio; per-size). Thresholds: `high ≥ 0.9`, `medium ≥ 0.7`, `low ≥ 0.4`, else `insufficient`. A size missing any `required: true` measurement → per-size insufficient (D-09), excluded from ranking and never recommended. Overall `FitEvaluation.confidence` = the recommended size's level; when no size is viable → `confidence: 'insufficient'`, `recommendedSize` absent, `score` absent (D-10). The demo output must show this case for a profile whose requirements can't be met.

```typescript
// Source: D-07/D-08/D-09/D-10
function sizeConfidence(profileRequirements, sellerMeasurements): 'high'|'medium'|'low'|'insufficient' {
  const applicable = profileRequirements.filter(r => r.weight > 0 || r.required);
  if (applicable.some(r => r.required && !sellerMeasurements.has(r.type))) return 'insufficient';
  const available = applicable.filter(r => sellerMeasurements.has(r.type)).length;
  const ratio = available / applicable.length;
  return ratio >= 0.9 ? 'high' : ratio >= 0.7 ? 'medium' : ratio >= 0.4 ? 'low' : 'insufficient';
}
```

### Pattern 6: Ranking & tie-breaking (D-06)

**What:** Sort viable sizes by a **total-order comparator** — `score desc`, then `confidence desc` (high>medium>low), then size-order asc. "Effectively tied" = `|scoreA − scoreB| ≤ tieEpsilon` (default 1e-6; `[ASSUMED]`). Size-order: a small rank table (`XS=0, S=1, M=2, L=3, XL=4, XXL=5, 3XL=6…`, case-insensitive, optional numeric prefix handling), lexicographic fallback for unknown labels. Including ALL keys in the comparator (never relying on sort stability) is the determinism-critical part (Pitfall 3). Label-prefix "Size"/"SIZE" is stripped during normalization (Pattern 7), so ranks compare clean labels.

```typescript
// Source: D-06; rank table [ASSUMED] within discretion
function compareSizes(a: SizeRank, b: SizeRank): number {
  if (a.score !== b.score) return b.score - a.score;            // higher score first
  if (a.confidence !== b.confidence) return confRank[b.confidence] - confRank[a.confidence];
  return sizeOrder(a.label) - sizeOrder(b.label);               // smaller size first
}
```

### Pattern 7: Normalization pipeline (D-11/D-12/D-13) — unit conversion & parsing

**What:** `normalizeChart(rows)` is the tested core; `parseChartText(text)` is the tolerant string path. Conversion is **integer math**: `cm = Math.round(inches × 254) / 100` — verified to reproduce every DATA_MODEL canonical example exactly (45″→114.3, 47″→119.38, 30.5″→77.47, 18″→45.72, 25.5″→64.77; `[VERIFIED: local computation]`). The ×254 form avoids the classic float tie drift of `Math.round(v×2.54×100)` (e.g. `Math.round(1.005*100)/100 === 1` — wrong; ×254 form gives 2.55 correctly). Round output cm to 2 decimals via the same integer form.

**Label mapping** (data-driven per EXTRACTION.md): normalize to lowercase, strip punctuation/whitespace, then lookup — `bust|chest|chest width → chest`, `across shoulder|shoulder width → shoulder`, `body length|shirt length → length`, `arm length|sleeve length → sleeve`, plus `waist|hip|inseam|rise|thigh|leg opening`. Unknown label → row rejected with diagnostic.

**Tolerant parser grammar** (recommended; discretion granted): per size `^Size\s+(.+?):\s*(.+)$` (case-insensitive, "Size" optional), entries split on `,`/`;`, each `label: (\d+(?:\.\d+)?)\s*(?:\s*[–—-]\s*(\d+(?:\.\d+)?))?\s*(unit)?` where the range separator accepts `-`, `–` (en-dash), `—` (em-dash), or ` to `; units: `"`|`in`|`inch`|`inches` → `in`, `cm`|`centimeter`|`centimeters` → `cm`. Reject (per-row, D-12) with a structured diagnostic: missing unit, mixed-unit range (`45 cm - 47"`), unknown label, non-positive value, `min > max`, unparseable number. **Never infer a unit silently.** Cap input length (e.g. 10_000 chars) and use bounded regexes — chart text is untrusted input (Security Domain).

**Output type note (important):** `SizeMeasurement.unit` in @fit/types is documented as "the source unit as ingested" — do NOT overload it. Define `NormalizedMeasurement` in packages/measurements (`unit: 'cm'`, `value?|min?|max?`, `sourceUnit: 'cm'|'in'`, `rawLabel?`, `rawValue?`) plus `NormalizedSize { label, measurements, sizeDiagnostics? }` and `Diagnostic { code, severity: 'info'|'warning'|'error', message, rowRef? }`. The engine consumes `NormalizedSize[]`; the Phase 4 adapter emits structured rows (D-11).

### Anti-Patterns to Avoid

- **Silent unit inference:** a row without a unit or with mixed-unit range is rejected with a diagnostic — never default to cm/in (D-12, DATA_MODEL "never infer a unit silently"). The R003 example works only because every token carries `"`.
- **Overloading `SizeMeasurement.unit` with 'cm' in normalized output:** @fit/types documents `unit` as the source unit; emit a new `NormalizedMeasurement` type instead.
- **Baking weights into the engine config:** weights live on the profile's `MeasurementRequirement`; EngineConfig holds categories + epsilon + precision (D-04). Per-garment-category defaults are Phase 2 (R001).
- **Sort-stability reliance:** an incomplete comparator (score only) yields engine-dependent output — include confidence + size order in the comparator (Pitfall 3).
- **Demo via tsx / node --strip-types:** Node 24's strip-types cannot resolve the `.js`-extension relative imports the nodenext src files use — run the built dist with plain node (zero new deps, also proves dist output).
- **Regex catastrophic backtracking:** untrusted chart text + nested quantifiers = ReDoS risk; keep the grammar flat and cap input size (Security Domain).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Property-based testing (shrinking, seed replay, arbitraries) | hand-rolled seeded PRNG + shrinker | `fast-check` (devDep, root) | Shrinking a counterexample to the minimal failing input is genuinely hard; fast-check is the JS/TS standard (30M dl/wk, legitimacy OK); dev-only so ADR-004 is untouched |
| Module-boundary enforcement | custom import lint script | `@nx/enforce-module-boundaries` (already installed) | Checks TS imports AND package.json deps; tag-based; already partially wired in eslint.config.mjs (T03 extends it) |
| Decimal rounding robustness | ad-hoc `Math.round(x*100)/100` | integer math `Math.round(x*254)/100` + documented rounding helper | Float tie drift (`1.005*100 → 1`); integer form is exact and deterministic (verified) |

**Key insight:** this phase is the *opposite* of a typical "don't hand-roll" situation for the domain logic — the zero-dep constraint (ADR-004, non-revisable) and the absence of any chart-parsing library make hand-rolled pure functions the *only* correct choice. The hand-roll budget is tiny and fully specified: one conversion constant (2.54), one label table (~10 entries), one regex grammar, and ~30 lines of linear math. What you must NOT hand-roll is the *testing machinery* (fast-check) and the *boundary enforcement* (Nx rule).

## Common Pitfalls

### Pitfall 1: Float noise in scores and rounded outputs
**What goes wrong:** `Math.max(0, 1 - (m - max)/tol)` yields `0.05000000000000071` at the edge (verified in Node 24); `Math.round(1.005*100)/100` yields `1` instead of `1.01`.
**Why it happens:** IEEE-754 binary fractions; 2.54 and 0.1 are not exactly representable.
**How to avoid:** integer math for conversion (×254); round the weighted score to fixed precision (`scorePrecision`, default 4 dp) at the single output boundary; clamp with `Math.max(0, Math.min(100, x))`.
**Warning signs:** snapshot diffs with long float tails; tie-break epsilon never triggering.

### Pitfall 2: "Inside acceptable range → full score" vs D-01 linear falloff confusion
**What goes wrong:** implementing linear falloff centered on the *target* with no plateau contradicts FIT_ENGINE.md bullet 1 ("inside the acceptable range → full score"); implementing a plateau but scoring seller *lower bounds* instead of the range loses D-02.
**Why it happens:** the two docs describe the same curve from different granularity.
**How to avoid:** adopt the plateau+falloff model (Pattern 1) and state it in PLAN.md; test all four quadrants (inside plateau, in falloff above, in falloff below, beyond tolerance).
**Warning signs:** a measurement at the acceptable max scoring 0.5 instead of 1.0.

### Pitfall 3: Non-deterministic ranking
**What goes wrong:** same input → different recommended size across runs/engines.
**Why it happens:** comparator missing tie-break keys (relying on `Array.prototype.sort` stability); object key iteration order affecting accumulation; `Math.random`/`Date.now` anywhere; float results differing after reordering operations.
**How to avoid:** total-order comparator (score → confidence → size order); explicit index-ordered accumulation; ban `Math.random`/`Date.now` in src (eslint or audit); property-test determinism by calling `evaluate()` twice and deep-equaling.
**Warning signs:** T04 determinism test failing intermittently; demo output differing between `node` runs.

### Pitfall 4: Confidence denominator gaming
**What goes wrong:** a profile with many `weight: 0` requirements — or garment-inapplicable requirements — inflates/deflates completeness arbitrarily; a required-but-unavailable measurement silently ignored.
**Why it happens:** the denominator ("the profile's measurements", D-08) is under-specified.
**How to avoid:** applicability = `weight > 0 OR required` (Pattern 5); a required measurement missing always → per-size insufficient (D-09), never a lowered confidence.
**Warning signs:** a size with all required measurements missing still ranking with "low" confidence.

### Pitfall 5: Generator adds runtime deps / wrong placement
**What goes wrong:** `@nx/js:lib` adds `tslib` (and possibly other deps) to the lib's package.json; the generator's `--directory` behavior placed @fit/types at `packages/` in T02 (requiring relocation).
**Why it happens:** generator defaults; T02 recorded the deviation.
**How to avoid:** generate with `nx g @nx/js:lib packages/measurements --name=measurements --importPath=@fit/measurements --tags=scope:pure --bundler=tsc --unitTestRunner=vitest --strict --testEnvironment=node --useProjectJson` and inspect with `--dry-run` first; enforce `dependencies: {}` + `importHelpers: false` in tsconfig.lib.json (base has `importHelpers: true` — must override); if relocated, fix tsconfig extends depth + vitest cacheDir (T02 lesson).
**Warning signs:** `dependencies` non-empty in the new package.json; dist JS containing `tslib` helpers.

### Pitfall 6: Boundary gate too weak or too strong
**What goes wrong:** the existing gate is `{ sourceTag: '*', onlyDependOnLibsWithTags: ['*'] }` — allows pure→app deps; conversely, banning only NestJS misses Prisma/Redis/LLM SDKs.
**Why it happens:** the scaffold default gate; incomplete banned list.
**How to avoid:** per T03: `{ sourceTag: 'scope:pure', onlyDependOnLibsWithTags: ['scope:pure'], bannedExternalImports: ['@nestjs/*', 'prisma', '@prisma/*', 'ioredis', 'redis', 'bullmq', 'playwright', '@playwright/*', 'wxt', '@wxt-dev/*', 'react', '@google/genai', '@google/generative-ai'] }` + keep `{ sourceTag: 'scope:app', onlyDependOnLibsWithTags: ['scope:pure','scope:app'] }` for future apps; keep the `*`→`*` catch-all only if untagged root files need it (check with `nx lint` after change). The T04 isolation audit (fs grep of src) is defense-in-depth, not a replacement.
**Warning signs:** `nx lint fit-engine` passes despite an `import 'ioredis'`.

### Pitfall 7: String parser brittle or unsafe
**What goes wrong:** regex rejects the real R003 line (apostrophe-quotes, en-dashes, trailing commas) or accepts garbage; ReDoS on long input.
**Why it happens:** over-tight grammar; unbounded input.
**How to avoid:** tolerant tokens (unit aliases, `-`/`–`/`—`/`to` separators, optional "Size" prefix), property-test generated variants (arbitrary labels/ranges/units/separators round-trip), cap input length, keep regexes flat.
**Warning signs:** the R003 acceptance example fails; a 100 KB chart string hangs the test.

## Code Examples

Verified patterns from official sources and this repo:

### Example 1: Zero-dep library generation (T02 precedent — verified in this repo)
```bash
# @nx/js:lib takes the directory as the POSITIONAL argument [CITED: nx.dev/nx-api/js/generators/library]
nx g @nx/js:lib packages/measurements --name=measurements \
  --importPath=@fit/measurements --tags=scope:pure \
  --bundler=tsc --unitTestRunner=vitest --strict \
  --testEnvironment=node --useProjectJson
# then: ensure dependencies: {} in package.json, importHelpers: false in tsconfig.lib.json,
#       tags in project.json (T02 lesson: generator placed lib at packages/ first)
```

### Example 2: Module-boundary gate (T03) — options verified in installed @nx/eslint-plugin 23.1.1 source + [CITED: nx.dev/features/enforce-module-boundaries]
```javascript
// eslint.config.mjs — replace the current depConstraints (line 26) with:
depConstraints: [
  {
    sourceTag: 'scope:pure',
    onlyDependOnLibsWithTags: ['scope:pure'],
    bannedExternalImports: [
      '@nestjs/*', 'prisma', '@prisma/*', 'ioredis', 'redis', 'bullmq',
      'playwright', '@playwright/*', 'wxt', '@wxt-dev/*', 'react',
      '@google/genai', '@google/generative-ai',
    ],
  },
  { sourceTag: 'scope:app', onlyDependOnLibsWithTags: ['scope:pure', 'scope:app'] },
  { sourceTag: '*', onlyDependOnLibsWithTags: ['*'] }, // keep only if untagged files need it
]
```

### Example 3: Deterministic conversion (verified against DATA_MODEL canonical values)
```typescript
// Source: DATA_MODEL.md examples reproduced exactly in Node 24 [VERIFIED: local computation]
export const IN_TO_CM_HUNDREDTHS = 254; // 2.54 × 100 — exact integer factor
export function toCmHundredths(inches: number): number {
  return Math.round(inches * IN_TO_CM_HUNDREDTHS); // integer arithmetic → no float drift
}
export function toCm(inches: number): number {
  return toCmHundredths(inches) / 100; // 45 → 114.3 | 47 → 119.38 | 30.5 → 77.47 | 18 → 45.72
}
```

### Example 4: fast-check property with Vitest (test-runner agnostic [CITED: fast-check.dev/docs/introduction/getting-started])
```typescript
// Source: fast-check.dev Getting Started; v4 record option for typed objects [CITED: 3.x→4.x migration]
import fc from 'fast-check';
import { toCm } from './convert.js';

describe('conversion properties', () => {
  it('is monotonic: larger inches → larger cm', () => {
    fc.assert(fc.property(fc.float({ min: 0, max: 100 }), fc.float({ min: 0, max: 100 }), (a, b) => {
      if (a < b) expect(toCm(a)).toBeLessThanOrEqual(toCm(b));
    }));
  });
});
```

### Example 5: Isolation audit spec (T04) — reads src, asserts no banned imports
```typescript
// Source: this research; pattern = fs.readFile over pure-package src
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PURE_PACKAGES = ['packages/types', 'packages/measurements', 'packages/fit-engine'];
const BANNED = ['@nestjs', 'prisma', 'ioredis', 'redis', 'bullmq', 'playwright', 'wxt', 'react', '@google'];

it.each(PURE_PACKAGES)('%s imports no infrastructure code', (pkg) => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : f.endsWith('.ts') ? [p] : [];
    });
  for (const file of walk(join(process.cwd(), pkg, 'src'))) {
    const src = readFileSync(file, 'utf8');
    for (const banned of BANNED) expect(src, `${file} imports banned "${banned}"`).not.toContain(banned);
  }
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Nx test executor `@nx/vite:test` | `@nx/vitest:test` (Vitest 4 via nx plugin) | Nx 23 (2026) | New libs use the vitest plugin already wired in nx.json; `nx test <lib>` works out of the box |
| ESLint `.eslintrc.json` | ESLint 10 flat config (`eslint.config.mjs`) | Nx 23 / ESLint 10 | The gate lives in the flat config; `--print-config` to validate |
| TypeScript 5.x single install | TS6 API alias + TS7 native binary side-by-side | 2026 (D007) | Nx typecheck/build invoke TS 6.0.2 via `tsc --build`; do not touch the alias |
| fast-check v3 | fast-check v4 (unified `fc.string`, literal-type inference, Error-cause reporting, `requiredKeys`) | v4.0 (2025), 4.9.0 current | `fc.record` may produce null-prototype objects — set `noNullPrototype: true` or use `requiredKeys` when deep-equaling generated domain objects |
| `node --experimental-strip-types` demo | plain node on built dist | Node 24 | Strip-types cannot resolve nodenext `.js`-extension imports; dist-run is zero-dep and doubles as isolation proof |

**Deprecated/outdated:**
- `fc.asciiString`/`fc.unicodeString`/`fc.stringOf`: removed/unified in fast-check v4 — use `fc.string({ unit: ... })`.
- `@nx/vite:test` executor: superseded by `@nx/vitest` (already configured in this repo's nx.json).

## Assumptions Log

> All `[ASSUMED]` claims needing user confirmation before they become locked plan decisions.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Plateau+falloff model is the correct composition of FIT_ENGINE.md bullet 1 with D-01/D-03 | Pattern 1 | If the user intended pure linear falloff from target, scores inside the acceptable range would differ (plateau → 1.0 everywhere inside) — planner must confirm and encode in PLAN + tests |
| A2 | Empty-overlap rule: score the nearest edge of the seller range to the acceptable range | Pattern 2 | Different rule (e.g., midpoint of seller range) changes close/miss classification at boundaries — needs an explicit test |
| A3 | No tolerance (`tolerance` undefined) → step function (1 inside, 0 outside) | Pattern 1 | A default tolerance assumption would change all min/max-only profile scores |
| A4 | Applicability = `weight > 0 OR required` for denominator/completeness | Patterns 3, 5 | Weight-0 or required-only requirement handling affects every score/confidence value |
| A5 | Tie epsilon default 1e-6; scores rounded to `scorePrecision` (4 dp) | Patterns 4, 6 | Coarser epsilon changes tie outcomes; fine-tuning is a config default change → ENGINE_VERSION bump |
| A6 | Confidence = plain availability ratio (per-size), not weighted by applicable-measurement count | Pattern 5 | The discretion item in CONTEXT.md; weighting would alter medium/low boundaries in edge cases |
| A7 | Size-order rank table (XS→3XL) with lexicographic fallback for "lower/ascending size label" | Pattern 6 | D-06 locks the tie-break *order* but not the comparator; for labels like "10/12/14" the rank table needs numeric parsing |
| A8 | Parser grammar (unit aliases, `-`/`–`/`—`/`to` separators, optional "Size" prefix, 10k char cap) | Pattern 7 | Grammar is explicitly within the agent's discretion, but its exact tokens are a user-visible behavior — property tests + the R003 anchor pin it |
| A9 | No established npm library parses free-form clothing size charts (websearch, LOW confidence) | Summary / Don't Hand-Roll | If one exists and is better, the hand-roll choice stands anyway because of zero-dep (ADR-004) |
| A10 | `Array.prototype.sort` stability should not be relied on; total-order comparator required (ES2019 mandates stable sort, but cross-engine determinism demands full ordering) | Pitfall 3 | Minor — total-order comparator is correct regardless |
| A11 | Demo runs as `tools/demo.mjs` on built dist with plain node | Pattern structure / S05 | If the user prefers a TS script, tsx (a devDep) or a dedicated tsconfig is needed |

## Open Questions (RESOLVED)

> All five questions were resolved during planning; the adopted resolution is inline on each. Each resolution is pinned by the plan tasks cited.

1. **Plateau semantics (A1) — highest-impact. (RESOLVED → plateau model adopted.)** The locked decisions don't explicitly resolve "full score across the whole acceptable range" vs "linear from target". Recommendation: adopt the plateau model (Pattern 1); it matches FIT_ENGINE.md verbatim. The planner should state it in PLAN.md and add a boundary test (measurement exactly at acceptable max → 1.0). **Adopted:** full score 1.0 across the acceptable plateau with linear falloff to 0 at the tolerance edge (D-01 + FIT_ENGINE.md). Pinned by 01-03 Task 1 Tests 1-2.
2. **Empty-overlap scoring (A2). (RESOLVED → nearest-edge scoring.)** D-02 defines overlap midpoint but not the no-overlap case. Recommendation: nearest-edge scoring (Pattern 2) — deterministic, monotonic, explainable. **Adopted:** empty overlap scores the nearest seller-range edge (A2). Pinned by 01-03 Task 1 Test 4.
3. **Confidence weighting (A6) — the agent's discretion item. (RESOLVED → plain availability ratio per size.)** Recommendation: plain availability ratio per size; revisit weighting in Phase 5 when extraction-quality variance exists (D-07 notes Phase 1 has fixture data only). **Adopted:** plain availability ratio (A6) within the D-08 thresholds. Pinned by 01-04 Task 1 Tests 3-4.
4. **Demo script placement. (RESOLVED → `tools/demo.mjs` on built dist.)** Recommendation: `tools/demo.mjs` importing built dist (zero-dep, isolation-proof, run twice to demonstrate determinism). Alternative if the user wants TS: add tsx as a root devDep. **Adopted:** `tools/demo.mjs` importing built dist (A11). Pinned by 01-05 Task 1 (byte-identical double-run determinism proof).
5. **T05 scope. (RESOLVED → verification + workspace wiring only, no redundant scaffold commit.)** The git log shows the S01 baseline (types + workspace) is already committed (`375c5aa`); T05 likely reduces to "verify green baseline + commit phase artifacts" — planner should not plan a redundant scaffold commit. **Adopted:** T05 = verify green baseline + pre-register Wave 2 tsconfig references, per 01-01 Task 3.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | all builds/tests/demo | ✓ | v24.18.0 (verified) | — |
| pnpm | installs, workspace | ✓ | 11.15.1 (verified) | — |
| Nx + @nx/* plugins | run-many, generators, lint gate | ✓ | 23.1.1 (installed) | — |
| Vitest + @nx/vitest | unit + property tests | ✓ | 4.1.10 (installed) | — |
| TypeScript (API alias + native binary) | typecheck/build | ✓ | 6.0.2 / 7.0.2 (installed) | — |
| fast-check | property tests | ✗ (needs install) | 4.9.0 on registry | hand-rolled seeded PRNG (not recommended) |
| Redis / Postgres / browser / LLM SDK | — | n/a | — | — (phase is zero-infra by design; availability is irrelevant — that is the point) |

**Missing dependencies with no fallback:** none (fast-check is optional dev tooling with a documented but inferior fallback).
**Missing dependencies with fallback:** fast-check → hand-rolled seeded PRNG, flagged for human confirmation if avoided.

## Validation Architecture

> `.planning/config.json` absent → `workflow.nyquist_validation` defaults to **enabled**.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 (via @nx/vitest 23.1.1, `nx test <lib>` targets) + fast-check 4.9.0 (property tests) |
| Config file | per-package `vitest.config.mts` (T02 pattern: `environment: 'node'`, include `{src,tests}/**/*.{test,spec}.*`) |
| Quick run command | `pnpm exec nx test fit-engine` / `pnpm exec nx test measurements` |
| Full suite command | `pnpm exec nx run-many -t typecheck build test lint` (root `pnpm check` script exists) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| R002 | deterministic: same input → same output | property | `pnpm exec nx test fit-engine` (determinism.properties.spec.ts) | ❌ Wave 0 |
| R002 | weighted score formula + configurable thresholds | unit | `pnpm exec nx test fit-engine` (scoring.spec.ts, config.spec.ts) | ❌ Wave 0 |
| R002 | per-measurement statuses match/close/miss/unavailable | unit | `pnpm exec nx test fit-engine` (scoring.spec.ts) | ❌ Wave 0 |
| R002 | tied scores break by confidence then size order | unit | `pnpm exec nx test fit-engine` (rank.spec.ts) | ❌ Wave 0 |
| R002 | no infra imports (ADR-004) | integration | `pnpm exec nx lint fit-engine measurements` + `pnpm exec nx test fit-engine` (isolation audit spec) | ❌ Wave 0 (gate is T03) |
| R003 | R003 example normalizes to canonical cm ranges | unit | `pnpm exec nx test measurements` (normalize.spec.ts) | ❌ Wave 0 |
| R003 | unit conversion exactness (45″→114.3 etc.) | unit + property | `pnpm exec nx test measurements` (convert.spec.ts) | ❌ Wave 0 |
| R003 | ambiguous rows rejected individually w/ diagnostics | unit | `pnpm exec nx test measurements` (normalize.spec.ts) | ❌ Wave 0 |
| R003 | raw values retained | unit | `pnpm exec nx test measurements` (normalize.spec.ts) | ❌ Wave 0 |
| R004 | unavailable never a silent match | unit | `pnpm exec nx test fit-engine` (scoring.spec.ts) | ❌ Wave 0 |
| R004 | insufficient-data per size + overall | unit | `pnpm exec nx test fit-engine` (confidence.spec.ts) | ❌ Wave 0 |
| R004 | confidence independent of score (90/70/40 thresholds) | unit | `pnpm exec nx test fit-engine` (confidence.spec.ts) | ❌ Wave 0 |

**Property-test matrix** (fast-check): conversion monotonicity + round-trip (cm→in→cm within epsilon); score monotonicity (moving a measurement farther from target never raises score — explicit FIT_ENGINE.md requirement); determinism (evaluate twice → `toEqual`); combined bounds ⊆ each input bound; confidence threshold ordering; parser round-trip (generate structured rows → stringify → parse → equal); rejection (missing unit, mixed units, unknown label → diagnostic).

### Sampling Rate
- **Per task commit:** `pnpm exec nx test <changed-pkg>` (quick; property tests run ~100–1000 cases each — keep default `numRuns` unless slow)
- **Per wave merge:** `pnpm exec nx run-many -t typecheck build test lint`
- **Phase gate:** full suite green before `/gsd-verify-work`; demo script run twice with byte-identical output

### Wave 0 Gaps
- [ ] `packages/types/src/lib/smoke.spec.ts` — tiny spec so `nx test types` stops failing with "No test files found" (T02 known issue; the phase-1 smoke spec per CONTEXT T04 belongs to fit-engine, but types needs at least one test file)
- [ ] `packages/fit-engine/src/lib/*.spec.ts` — FIT_ENGINE.md 13-area matrix (exact match, range match, just-inside/outside tolerance, missing measurement, multiple sizes, weights, unit conversion, seller ranges, tied scores, insufficient required data, invalid/negative, confidence degradation) + determinism/monotonicity properties + smoke spec (R003 end-to-end)
- [ ] `packages/measurements/src/lib/*.spec.ts` — convert/labels/normalize/parse unit + property tests
- [ ] `eslint.config.mjs` — T03 gate (blocks nothing until libs exist; add specs verify gate fails on a planted banned import)
- [ ] Root devDep install: `pnpm add -D fast-check`

## Security Domain

> `security_enforcement` default enabled (no config.json). This is a pure-computation phase with no network, auth, storage, or secrets — the applicable surface is input validation of untrusted marketplace chart text.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — (no identity surface in Phase 1; R006 is Phase 2) |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | **yes** | Chart text is untrusted input: bounded length cap (10k chars), flat/bounded regexes (no nested quantifiers → ReDoS guard), strict per-row rejection with diagnostics instead of silent coercion (D-12); never `eval`; labels resolve only through the whitelist table |
| V6 Cryptography | no | — (no keys, no hashes in Phase 1; R010 caching hashes are Phase 5) |

### Known Threat Patterns for {zero-dep TS engine}

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| ReDoS via crafted chart text (e.g. `"Bust "+"45".repeat(100000)+"-47"`) | DoS | Input length cap + flat alternation regexes (no `(a+)+` shapes); property tests generate hostile strings |
| Prototype pollution via label keys | Tampering | Labels go through the fixed whitelist table (`labels.ts`) — unknown labels are rejected, never used as object keys |
| Engine determinism subversion (LLM/randomness injection) | Tampering | No `Math.random`/`Date.now`/network in `packages/fit-engine` src; enforced by T03 banned list + T04 audit grep + determinism property test |
| Dependency confusion | Tampering | Zero runtime deps (only fast-check as devDep, legitimacy-verified); module-boundary gate bans infra external imports |

## Sources

### Primary (HIGH confidence)
- `docs/DATA_MODEL.md`, `docs/FIT_ENGINE.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/EXTRACTION.md` — read in full; the authoritative behavioral contract (types, scoring concept, isolation, ADR-004/006/009/010)
- `packages/types/src/**` (index, measurement, profile, product, evaluation) + package.json/project.json/tsconfig.lib.json/vitest.config.mts — verified existing shapes, `scope:pure` tag, `dependencies: {}`, `importHelpers: false`, nodenext `.js`-extension imports
- Repo toolchain (package.json, nx.json, eslint.config.mjs, tsconfig.base.json, pnpm-workspace.yaml, git log) — verified Nx 23.1.1 plugin config, TS alias pair, existing module-boundary rule
- Installed `@nx/eslint-plugin` 23.1.1 source (`dist/src/rules/enforce-module-boundaries.js`) — `bannedExternalImports`, `onlyDependOnLibsWithTags`, `depConstraints` options verified present
- Local Node 24 computation — DATA_MODEL canonical conversions reproduced exactly; float tie-drift demonstrated
- npm registry + gsd package-legitimacy — fast-check 4.9.0 (30.4M/wk, dubzzz/fast-check, no postinstall, verdict OK)
- Environment probes — Node v24.18.0, pnpm 11.15.1

### Secondary (MEDIUM confidence)
- [CITED: nx.dev/features/enforce-module-boundaries] — depConstraints/tags semantics, untagged projects can't depend, glob/regex tag formats
- [CITED: nx.dev/nx-api/js/generators/library] — positional directory arg; `--bundler`, `--importPath`, `--tags`, `--unitTestRunner`, `--skipPackageJson`, `--useProjectJson` options
- [CITED: fast-check.dev/docs/introduction/getting-started] — test-runner agnostic, `fc.assert`/`fc.property`/`fc.asyncProperty`, devDep install
- [CITED: fast-check.dev/docs/migration-guide/from-3.x-to-4.x] — v4: Node/ES/TS minimums, `fc.string` unification, `noNullPrototype`/`requiredKeys`, literal inference, Error-cause reporting
- `.planning/intel/context.md` — S01 research findings + T01/T02 execution summaries (tooling churn, generator deviations, MEM009 .js-extension rule)

### Tertiary (LOW confidence)
- Websearch digests (unit-conversion best practice; chart-parsing landscape) — no authoritative library found; claims re-verified locally where computable

## Metadata

**Confidence breakdown:**
- Standard stack: **HIGH** — zero runtime deps is locked; the single new devDep (fast-check) is registry+legitimacy+docs verified; toolchain versions verified in-repo
- Architecture: **MEDIUM** — the plateau+falloff synthesis (A1) and empty-overlap rule (A2) are reasoned refinements of locked decisions; the planner must encode them explicitly in PLAN.md and tests
- Pitfalls: **HIGH** — float drift, comparator incompleteness, and generator deps are verified locally or by the installed tooling; parser grammar details (A8) are discretion-graded

**Research date:** 2026-08-14
**Valid until:** 2026-09-13 (stable toolchain; fast-moving risk is limited to Nx/fast-check minors — pinned per D007)

---

## RESEARCH COMPLETE

Research complete. The planner can now create PLAN.md files for Phase 1 (S01 T03–T05 + S02 normalization + S03 scoring + S04 confidence + S05 hardening/isolation proof). Locked decisions D-01..D-13 are honored; refinements A1–A11 are flagged for explicit statement in the plan.
