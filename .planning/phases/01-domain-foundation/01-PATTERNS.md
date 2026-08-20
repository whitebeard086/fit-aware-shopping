# Phase 1: Domain Foundation - Pattern Map

**Mapped:** 2026-08-14
**Files analyzed:** 43 new/modified files
**Analogs found:** 15 with matches / 43 (28 are config replicas of 6 analog files or pure-logic modules with no existing analog)

## Analog Search Scope

Searched: `packages/types/**` (the only existing lib — full package read), root configs (`eslint.config.mjs`, `tsconfig.base.json`, `tsconfig.json`, `package.json`, `nx.json`, `pnpm-workspace.yaml`, `vitest.config.ts`), `docs/FIT_ENGINE.md`, `docs/DATA_MODEL.md`, `.planning/**` (T01/T02 summaries, PROJECT.md, ROADMAP.md). Verified generator flags against installed `node_modules/@nx/js/dist/src/generators/library/schema.json` and `bannedExternalImports` against installed `@nx/eslint-plugin` 23.1.1.

**Key finding:** The repo contains exactly one library (`packages/types`) with zero test files. Config scaffolding has a **perfect exact analog** (T02-generated `@fit/types`); domain logic modules (`convert`, `normalize`, `parse`, `scoring`, `evaluate`, etc.) have **no existing analog** — their patterns come from RESEARCH.md Patterns 1-7 + Examples 3-5 (synthesized from docs/, already verified). Test files have no analog — patterns come from RESEARCH.md Examples 4-5.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `packages/measurements/package.json` | config | n/a | `packages/types/package.json` | exact |
| `packages/measurements/project.json` | config | n/a | `packages/types/project.json` | exact |
| `packages/measurements/tsconfig.json` | config | n/a | `packages/types/tsconfig.json` | exact |
| `packages/measurements/tsconfig.lib.json` | config | n/a | `packages/types/tsconfig.lib.json` | exact |
| `packages/measurements/tsconfig.spec.json` | config | n/a | `packages/types/tsconfig.spec.json` | exact |
| `packages/measurements/vitest.config.mts` | config | n/a | `packages/types/vitest.config.mts` | exact |
| `packages/measurements/src/index.ts` | utility (barrel) | transform | `packages/types/src/index.ts` | exact |
| `packages/measurements/src/lib/types.ts` | model | transform | `packages/types/src/lib/measurement.ts` | exact (type-def JSDoc style) |
| `packages/measurements/src/lib/convert.ts` | utility | transform | `packages/types/src/lib/evaluation.ts` (const+JSDoc) + RESEARCH Ex3 | role-match |
| `packages/measurements/src/lib/labels.ts` | utility | transform | none (data table) → RESEARCH Pattern 7 | none |
| `packages/measurements/src/lib/diagnostics.ts` | utility | transform | none → RESEARCH Pattern 7 | none |
| `packages/measurements/src/lib/normalize.ts` | service | transform | none (orchestrator) → RESEARCH Pattern 7 | none |
| `packages/measurements/src/lib/parse.ts` | utility | transform | none (parser) → RESEARCH Pattern 7 | none |
| `packages/measurements/src/lib/{convert,labels,normalize,parse}.spec.ts` | test | n/a | none → RESEARCH Ex4 (fast-check+vitest) | none |
| `packages/measurements/src/lib/*.properties.spec.ts` | test | n/a | none → RESEARCH Ex4 | none |
| `packages/fit-engine/package.json` | config | n/a | `packages/types/package.json` | exact |
| `packages/fit-engine/project.json` | config | n/a | `packages/types/project.json` | exact |
| `packages/fit-engine/tsconfig.json` | config | n/a | `packages/types/tsconfig.json` | exact |
| `packages/fit-engine/tsconfig.lib.json` | config | n/a | `packages/types/tsconfig.lib.json` | exact |
| `packages/fit-engine/tsconfig.spec.json` | config | n/a | `packages/types/tsconfig.spec.json` | exact |
| `packages/fit-engine/vitest.config.mts` | config | n/a | `packages/types/vitest.config.mts` | exact |
| `packages/fit-engine/src/index.ts` | utility (barrel) | transform | `packages/types/src/index.ts` | exact |
| `packages/fit-engine/src/lib/config.ts` | config | transform | `packages/types/src/lib/evaluation.ts` (ENGINE_VERSION + JSDoc) | role-match |
| `packages/fit-engine/src/lib/acceptable-range.ts` | utility | transform | none → RESEARCH Pattern 2 | none |
| `packages/fit-engine/src/lib/scoring.ts` | service | transform | none → RESEARCH Patterns 1, 3 | none |
| `packages/fit-engine/src/lib/confidence.ts` | utility | transform | none → RESEARCH Pattern 5 | none |
| `packages/fit-engine/src/lib/rank.ts` | utility | transform | none → RESEARCH Pattern 6 | none |
| `packages/fit-engine/src/lib/warnings.ts` | utility | transform | none → RESEARCH Pattern 7 | none |
| `packages/fit-engine/src/lib/evaluate.ts` | service | request-response | none (orchestrator) → RESEARCH Patterns 1-6 | none |
| `packages/fit-engine/src/lib/smoke.spec.ts` | test | n/a | none → RESEARCH Ex4/5 | none |
| `packages/fit-engine/src/lib/{scoring,config,confidence,rank}.spec.ts` | test | n/a | none → RESEARCH Ex4 + FIT_ENGINE.md test list | none |
| `packages/fit-engine/src/lib/{determinism,monotonicity}.properties.spec.ts` | test | n/a | none → RESEARCH Ex4 | none |
| `eslint.config.mjs` (MODIFIED, T03) | config | n/a | itself (lines 14-30) — replace line 26 | exact (in-place) |
| `package.json` (root, MODIFIED) | config | n/a | itself — add fast-check to devDeps | exact (in-place) |
| `tsconfig.json` (root, MODIFIED) | config | n/a | itself — add 2 project references | exact (in-place) |
| `tools/demo.mjs` (NEW, S05) | utility (script) | file-I/O | none → RESEARCH §Demo + Ex (node on dist) | none |
| `packages/types/src/lib/smoke.spec.ts` (NEW, Wave 0 gap) | test | n/a | none → RESEARCH Ex4 | none |

**No-edit integrations (glob already covers new libs):** `tsconfig.base.json` paths `@fit/*` → `./packages/*/src/index.ts`; `pnpm-workspace.yaml` `packages/*`; `nx.json` (js plugin auto-creates typecheck/build from `tsconfig.lib.json`, vitest plugin auto-creates `test`).

---

## Pattern Assignments

### Package scaffolding — `packages/measurements/` and `packages/fit-engine/` (config × 6 each)

**Analog:** `packages/types/` (all 6 files) — the T02-generated `@fit/types` lib, already relocated to `packages/` with post-generation fixes applied. Copy each file verbatim and substitute `@fit/types` → `@fit/measurements` / `@fit/fit-engine`.

**Generation command** (from RESEARCH Ex1, verified against installed generator schema; positional arg = directory, T02 lesson: generator places lib at `packages/` first → pass `packages/measurements` as positional):

```bash
nx g @nx/js:lib packages/measurements --name=measurements \
  --importPath=@fit/measurements --tags=scope:pure \
  --bundler=tsc --unitTestRunner=vitest --strict \
  --testEnvironment=node --useProjectJson
# fit-engine: same with --name=fit-engine --importPath=@fit/fit-engine
```

**Post-generation fixes required** (T02 deviations recorded in S01-T02-SUMMARY — apply to both new libs):
1. `dependencies: {}` in package.json (generator adds `tslib`)
2. `importHelpers: false` in tsconfig.lib.json (base has `importHelpers: true` — MUST override, Pitfall 5)
3. Tags in `project.json` (generator may put them in package.json `nx.tags`)
4. If relocated: fix tsconfig extends depth + vitest `cacheDir`

**`package.json`** — copy `packages/types/package.json` lines 1-19, substituting name/importPath:

```json
{
  "name": "@fit/measurements",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    "./package.json": "./package.json",
    ".": {
      "@fit/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  },
  "dependencies": {}
}
```
(lines 1-19 of `packages/types/package.json`; the `"@fit/source"` export condition pairs with `customConditions: ["@fit/source"]` in `tsconfig.base.json` line 19 so dev resolves to src, prod to dist)

**`project.json`** — copy verbatim, substitute name (lines 1-5 of `packages/types/project.json`):
```json
{
  "name": "@fit/measurements",
  "$schema": "../../node_modules/nx/schemas/project-schema.json",
  "tags": ["scope:pure"]
}
```
(The `scope:pure` tag is the source of truth for the T03 gate. Note: no `targets` — nx.json's `@nx/js/typescript` plugin creates `typecheck`/`build` from `tsconfig.lib.json` configName; `@nx/vitest` creates `test`.)

**`tsconfig.json`** — copy verbatim, no substitution needed (lines 1-13 of `packages/types/tsconfig.json`): extends `../../tsconfig.base.json`, `files: []`, `include: []`, references to `./tsconfig.lib.json` and `./tsconfig.spec.json`.

**`tsconfig.lib.json`** — copy lines 1-28 of `packages/types/tsconfig.lib.json`, including the critical line 8:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "dist",
    "tsBuildInfoFile": "dist/tsconfig.lib.tsbuildinfo",
    "emitDeclarationOnly": false,
    "importHelpers": false,
    "forceConsistentCasingInFileNames": true,
    "types": ["node"]
  },
  "include": ["src/**/*.ts"],
  "references": [],
  "exclude": [ /* vite/vitest configs + src/**/*.spec.ts / *.test.ts — lines 14-27 */ ]
}
```
(`importHelpers: false` + `dependencies: {}` = zero-runtime-dep discipline, ADR-004. Verified: `packages/types/dist/index.js` contains no tslib helpers.)

**`tsconfig.spec.json`** — copy lines 1-34 of `packages/types/tsconfig.spec.json`: `outDir: "./out-tsc/vitest"`, `types: ["vitest/globals", "vitest/importMeta", "vite/client", "node", "vitest"]`, includes vitest.config + `src/**/*.spec.ts` + `*.d.ts`, references `./tsconfig.lib.json`.

**`vitest.config.mts`** — copy lines 1-18 of `packages/types/vitest.config.mts`, substituting test `name`; keep the **cacheDir fix** (line 5 — T02 relocation lesson):

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/packages',
  test: {
    name: '@fit/measurements',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
```

---

### `packages/measurements/src/index.ts` and `packages/fit-engine/src/index.ts` (utility, transform — barrel)

**Analog:** `packages/types/src/index.ts` (lines 1-21) — exact. JSDoc header (package purpose, zero-dep + `scope:pure` note) then explicit re-exports with type-only syntax. Copy the export style:

```typescript
/**
 * @fit/measurements — canonical size-chart normalization ...
 * (zero runtime dependencies by design; enforced by the `scope:pure` module boundary)
 */
export type { RawSizeRow, StructuredSizeRow } from './lib/types.js';
export {
  PARSER_VERSION,
  type NormalizedSize,
  type NormalizedMeasurement,
  type Diagnostic,
} from './lib/types.js';
export { toCm, round2 } from './lib/convert.js';
export { normalizeChart } from './lib/normalize.js';
export { parseChartText } from './lib/parse.js';
```
(Analog pattern: `packages/types/src/index.ts` lines 9-21 — note the mixed `export type {...} from` and `export { value, type T } from` forms, and **explicit `.js` extensions** in relative paths.)

---

### `packages/measurements/src/lib/types.ts` (model, transform)

**Analog:** `packages/types/src/lib/measurement.ts` (lines 1-88) — exact JSDoc style. Follow the "Transcribed from docs/ — do not redesign" header convention + per-member JSDoc. This module defines NEW types not in @fit/types: `RawSizeRow`, `StructuredSizeRow`, `NormalizedSize`, `NormalizedMeasurement` (unit `'cm'` + `sourceUnit`/raw fields per RESEARCH Pattern 7 — **do NOT overload `@fit/types` `SizeMeasurement.unit`**), `Diagnostic { code, severity: 'info'|'warning'|'error', message, rowRef? }`, `PARSER_VERSION`.

**Header convention** (`packages/types/src/lib/measurement.ts` lines 1-7):
```typescript
/**
 * Canonical measurement vocabulary.
 *
 * Transcribed 1:1 from `docs/DATA_MODEL.md` (...). Do not redesign these shapes — ...
 */
```

**Versioning const** — copy `ENGINE_VERSION` pattern from `packages/types/src/lib/evaluation.ts` line 40 (`export const ENGINE_VERSION = '1.0.0';`). measurements owns `PARSER_VERSION` (distinct from ENGINE_VERSION — see JSDoc lines 22-39 of evaluation.ts explaining the separation).

---

### `packages/measurements/src/lib/convert.ts` (utility, transform)

**No codebase analog** (repo has no pure-function module yet). Use RESEARCH.md Example 3 (verified in Node 24 against DATA_MODEL.md canonical values) + Example 4 import style:

```typescript
// RESEARCH Ex3: integer-math conversion — exact and deterministic
export const IN_TO_CM_HUNDREDTHS = 254; // 2.54 × 100 — exact integer factor
export function toCmHundredths(inches: number): number {
  return Math.round(inches * IN_TO_CM_HUNDREDTHS); // integer arithmetic → no float drift
}
export function toCm(inches: number): number {
  return toCmHundredths(inches) / 100; // 45 → 114.3 | 47 → 119.38 | 30.5 → 77.47 | 18 → 45.72
}
```
Const-export + JSDoc style follows `packages/types/src/lib/evaluation.ts` (ENGINE_VERSION, lines 22-40). Rounding helper `round2` uses the same ×254 integer form — **never** `Math.round(x*100)/100` (Pitfall 1: `Math.round(1.005*100)/100 === 1`).

---

### `packages/measurements/src/lib/labels.ts`, `diagnostics.ts`, `normalize.ts`, `parse.ts`

**No codebase analog.** Patterns from RESEARCH Pattern 7 (all synthesized from docs/EXTRACTION.md + DATA_MODEL.md, `[VERIFIED]`):
- **labels.ts** — data-driven table: normalize label to lowercase, strip punctuation/whitespace, lookup (`bust|chest|chest width → chest`, `across shoulder|shoulder width → shoulder`, `body length|shirt length → length`, `arm length|sleeve length → sleeve`, plus waist|hip|inseam|rise|thigh|leg opening). Unknown label → row rejected with diagnostic (never infer).
- **diagnostics.ts** — `Diagnostic` type (from types.ts) + code builders. Severity `'info'|'warning'|'error'`.
- **normalize.ts** — `normalizeChart(rows) → { sizes: NormalizedSize[], diagnostics[], fail: boolean }` (D-13). Per-row rejection (D-12): missing unit, mixed-unit range, unknown label, non-positive value, min>max, unparseable → diagnostic, other rows continue. Raw source always retained (ADR-009).
- **parse.ts** — tolerant grammar per RESEARCH Pattern 7 (unit aliases `"`|in|inch(es) → in, cm|centimeter(s) → cm; separators `-`/`–`/`—`/` to `; optional `Size` prefix; **10_000 char cap** + flat regexes for ReDoS safety). Structured `StructuredSizeRow` output feeds `normalizeChart`.

**Error-handling convention:** no exceptions for expected bad input — return diagnostics (D-12/D-13). Exceptions only for programmer error (e.g., `validateConfig()` in fit-engine).

---

### `packages/fit-engine/src/lib/config.ts` (config, transform)

**Analog:** `packages/types/src/lib/evaluation.ts` lines 22-40 — role-match for const-with-semver-JSDoc. RESEARCH Pattern 4:

```typescript
// RESEARCH Pattern 4 — defaults from FIT_ENGINE.md; validate throws on bad config
export type EngineConfig = {
  fitCategories: { threshold: number; label: string }[];
  tieEpsilon: number;
  scorePrecision: number;
};
export const DEFAULT_CONFIG: EngineConfig = {
  fitCategories: [
    { threshold: 90, label: 'excellent' },
    { threshold: 80, label: 'good' },
    { threshold: 70, label: 'acceptable' },
    { threshold: 60, label: 'poor' },
    { threshold: 0, label: 'very poor' },  // final entry must exist at 0 so every score has a label
  ],
  tieEpsilon: 1e-6,
  scorePrecision: 4,
};
export function validateConfig(cfg: EngineConfig): void {
  // throws on non-ascending thresholds, empty array, negative epsilon
}
```
**D-04 linkage:** changing defaults = `ENGINE_VERSION` bump — import `ENGINE_VERSION` from `@fit/types` (`import { ENGINE_VERSION } from '@fit/types';`) and export it from fit-engine's index.

---

### `packages/fit-engine/src/lib/acceptable-range.ts`, `scoring.ts`, `confidence.ts`, `rank.ts`, `warnings.ts`

**No codebase analog** — all from RESEARCH Patterns (synthesized from FIT_ENGINE.md + D-01..D-10, `[VERIFIED: local computation]`):
- **acceptable-range.ts** — `combinedBounds(min, max, target, tolerance)` (D-03, Pattern 1 note): `[max(min, target−tol), min(max, target+tol)]`, stricter wins; single bound form uses just that form.
- **scoring.ts** — `measurementScore(value, acceptable, tolerance)` (Pattern 1: plateau 1.0 inside, linear falloff to 0 at tolerance edge) + `overlapMidpoint(s1, s2, a, b)` (Pattern 2: midpoint of overlap; empty-overlap → nearest seller edge — **ASSUMED rule A2, planner must state + test**). Status mapping: `match` (1) | `close` (0<score<1) | `miss` (0) | `unavailable` (no seller data — never a match, R004).
- **confidence.ts** — completeness ratio per-size, thresholds high ≥0.9 / medium ≥0.7 / low ≥0.4 / else insufficient (D-08); applicability = `weight > 0 OR required`; any required missing → per-size `insufficient` (D-09). **Never** count a missing measurement as a match.
- **rank.ts** — total-order comparator `score desc → confidence desc (high>medium>low) → size order asc` (Pattern 6; D-06; Pitfall 3 — never rely on sort stability; tie = `|a−b| ≤ tieEpsilon`). Size rank table XS=0…3XL=6, lexicographic fallback (A7).
- **warnings.ts** — warnings taxonomy strings (discretion item; e.g. "Chest is 2 cm wider than the preferred target." per FIT_ENGINE.md example).

---

### `packages/fit-engine/src/lib/evaluate.ts` (service, request-response)

**No codebase analog.** Orchestrator per RESEARCH Architecture Diagram: `evaluate(profile, product, sizes, config?) → FitEvaluation` composing Patterns 1-6 in order: per-size → per-requirement scoring → weighted score (`Σ(score·w)/Σ(applicable w)`, round to `scorePrecision` at output boundary only) → confidence → required-missing exclusion → rank → fit category (label via `>= threshold`) → `FitEvaluation { productId, recommendedSize?, score?, confidence, measurements[], warnings[], engineVersion }` matching `packages/types/src/lib/evaluation.ts` lines 55-63. Determinism rules: no `Math.random`/`Date.now`, index-ordered accumulation, round once at output (Pitfall 3).

---

### Test files (`*.spec.ts`, `*.properties.spec.ts` — both packages + types smoke spec)

**No analog exists in repo** (zero test files — T02 known issue). Patterns from RESEARCH Examples 4-5 + FIT_ENGINE.md test list (lines 121-139):
- Vitest globals style (enabled via `globals: true` in vitest.config.mts) — `describe`/`it`/`expect` without imports.
- **fast-check property style** (RESEARCH Ex4; fast-check v4 notes: `fc.string({ unit })` not `fc.asciiString`; `fc.record` may yield null-prototype objects — use `requiredKeys` or `noNullPrototype: true` when deep-equaling domain objects):
```typescript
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
- **T04 isolation audit** (RESEARCH Ex5) — `fs` walk of `packages/{types,measurements,fit-engine}/src`, assert no banned infra strings (`@nestjs`, `prisma`, `ioredis`, `redis`, `bullmq`, `playwright`, `wxt`, `react`, `@google`) — this spec lives in `packages/fit-engine/src/lib/smoke.spec.ts`.
- **Test matrix source:** docs/FIT_ENGINE.md lines 121-139 (13 areas) + RESEARCH §Phase Requirements → Test Map table + property-test matrix (line 554).

---

### `eslint.config.mjs` (MODIFIED — T03 module-boundary gate)

**Analog:** itself, lines 14-30 (in-place). Replace line 26's catch-all with the verified gate (RESEARCH Ex2; `bannedExternalImports` confirmed in installed `@nx/eslint-plugin` 23.1.1):

```javascript
// eslint.config.mjs — replace line 26 depConstraints with:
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
  { sourceTag: '*', onlyDependOnLibsWithTags: ['*'] }, // keep only if untagged root files need it
]
```
Preserve the existing rule wrapper (lines 15-29: `files: ['*.ts', ...]`, `'@nx/enforce-module-boundaries': ['error', {...}]`). Keep the existing `allow` regex (line 24) for eslint config files. Note the file currently uses double-quoted keys in the ignores block but single-quoted JS strings in rules — follow the rules-block style.

---

### Root `package.json` (MODIFIED) and root `tsconfig.json` (MODIFIED)

**`package.json`** — add to `devDependencies` (lines 10-31) after `"eslint-config-prettier"`:
```json
"fast-check": "4.9.0"
```
(Version pinned from RESEARCH — published 2026-07-08, legitimacy OK, no postinstall.)

**`tsconfig.json`** — add two entries to `references` (lines 5-8), mirroring the existing `packages/types` entry:
```json
{ "path": "./packages/measurements/tsconfig.json" },
{ "path": "./packages/fit-engine/tsconfig.json" }
```

---

### `tools/demo.mjs` (NEW — S05 demo script)

**No analog** (`tools/` does not exist). Pattern from RESEARCH §Demo + Architecture Diagram: plain node ESM importing **built dist** (never `tsx`/`node --strip-types` — Node 24 strip-types cannot resolve the nodenext `.js`-extension relative imports, RESEARCH Anti-Patterns):

```javascript
// tools/demo.mjs — plain node on dist; doubles as isolation proof
import { normalizeChart, parseChartText } from '../packages/measurements/dist/index.js';
import { evaluate } from '../packages/fit-engine/dist/index.js';
// build fixture profile + product from @fit/types shapes, print FitEvaluation
// run twice → byte-identical output (determinism proof, Pitfall 3)
```
Requires `nx build measurements fit-engine` first (targetDefaults `test` already `dependsOn: ["^build"]`).

---

### `packages/types/src/lib/smoke.spec.ts` (NEW — Wave 0 gap)

**No analog.** Minimal vitest spec so `nx test types` stops failing with "No test files found" (T02 known issue; RESEARCH Wave 0 Gap line 562). Pattern: simple `describe`/`it` asserting `ENGINE_VERSION` and `CANONICAL_UNIT` from `../index.js` import (satisfies the vitest include glob).

---

## Shared Patterns

### Zero runtime dependencies (ADR-004 — applies to BOTH new packages)
**Source:** `packages/types/package.json` line 18 + `packages/types/tsconfig.lib.json` line 8 + verified dist output
**Apply to:** `packages/measurements/**`, `packages/fit-engine/**`
```json
"dependencies": {}
```
```json
"importHelpers": false   // overrides base tsconfig importHelpers: true (tsconfig.base.json line 6)
```
Check: `dist/index.js` must contain no `tslib` helpers.

### nodenext relative imports with explicit `.js` extensions
**Source:** `packages/types/src/lib/evaluation.ts` line 1, `product.ts` line 1, `profile.ts` line 1, `index.ts` lines 9-21
**Apply to:** all src files in both new packages
```typescript
import type { MeasurementType } from './measurement.js';   // note .js extension — MEM009, mandatory
```

### Importing the shared types package
**Source:** `tsconfig.base.json` lines 19, 22-24 (`customConditions: ["@fit/source"]` + `paths: { "@fit/*": ["./packages/*/src/index.ts"] }`)
**Apply to:** both new packages (measurements imports `@fit/types` only; fit-engine imports `@fit/types` only; **neither imports the other**)
```typescript
import { CANONICAL_UNIT, type MeasurementRequirement } from '@fit/types';
import { ENGINE_VERSION } from '@fit/types';
```

### Module-boundary enforcement
**Source:** `eslint.config.mjs` line 26 (to be replaced in T03) + `packages/types/project.json` line 4
**Apply to:** T03 gate + both new project.json files
- Every pure package carries `"tags": ["scope:pure"]` in `project.json` (single source of truth).
- Gate = `{ sourceTag: 'scope:pure', onlyDependOnLibsWithTags: ['scope:pure'], bannedExternalImports: [...] }`.

### Test wiring
**Source:** `packages/types/vitest.config.mts` lines 1-18 + `tsconfig.spec.json` lines 4-11 + RESEARCH Ex4/Ex5
**Apply to:** all spec files
- vitest globals on (`globals: true`), `environment: 'node'`, include glob `{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}`.
- spec tsconfig types: `["vitest/globals", "vitest/importMeta", "vite/client", "node", "vitest"]`.
- Property tests via `fast-check` (`fc.assert(fc.property(...))`), v4 API (`fc.string({ unit })`, `fc.record` null-prototype caveat).

### Determinism discipline (R002, applies to all fit-engine logic)
**Source:** RESEARCH Pitfalls 1 & 3, Examples 3
**Apply to:** convert.ts, scoring.ts, rank.ts, evaluate.ts, confidence.ts
- Integer ×254 math for in↔cm conversion (exact).
- Round the weighted score once at the output boundary to `scorePrecision`; clamp `Math.max(0, Math.min(100, x))`.
- Total-order comparator (score → confidence → size order); no reliance on sort stability; no `Math.random`/`Date.now` in src.
- Property-test determinism: call `evaluate()` twice, deep-equal.

### Error-handling convention (applies to all domain logic)
**Source:** RESEARCH Pattern 7 + D-12/D-13
**Apply to:** measurements normalization + parser; fit-engine config validation
- Expected bad input → **structured diagnostics, never exceptions** (`Diagnostic { code, severity, message, rowRef? }`; `fail` flag on the chart).
- Exceptions reserved for programmer error: `validateConfig()` throwing on non-ascending thresholds / empty array / negative epsilon.
- Never infer a unit silently (D-12).

## No Analog Found

Files with no close match in the codebase (planner should use RESEARCH.md patterns + docs/ specs instead — all synthesized patterns are `[VERIFIED: local computation]` or `[CITED]` in RESEARCH):

| File(s) | Role | Data Flow | Reason / Pattern Source |
|---------|------|-----------|-------------------------|
| `measurements/src/lib/{labels,diagnostics,parse}.ts`, `normalize.ts` | utility/service | transform | No pure-function modules exist yet; RESEARCH Pattern 7 + EXTRACTION.md label table |
| `measurements/src/lib/convert.ts` | utility | transform | RESEARCH Example 3 (integer ×254 math) |
| `fit-engine/src/lib/{acceptable-range,confidence,rank,warnings}.ts` | utility | transform | RESEARCH Patterns 2, 5, 6; FIT_ENGINE.md |
| `fit-engine/src/lib/{scoring,evaluate}.ts` | service | transform / request-response | RESEARCH Patterns 1, 3; FIT_ENGINE.md scoring concept |
| `fit-engine/src/lib/config.ts` | config | transform | RESEARCH Pattern 4 (consts + validate) |
| All `*.spec.ts` / `*.properties.spec.ts` | test | n/a | Repo has zero test files; RESEARCH Ex4 (fast-check) + Ex5 (isolation audit) + FIT_ENGINE.md lines 121-139 test matrix |
| `tools/demo.mjs` | script | file-I/O | `tools/` dir does not exist; RESEARCH §Demo (plain node on dist) |
| `packages/types/src/lib/smoke.spec.ts` | test | n/a | Wave 0 gap fix; RESEARCH Ex4 |

## Metadata

**Analog search scope:** `packages/types/**` (full read), root configs (full read), `docs/FIT_ENGINE.md`, `docs/DATA_MODEL.md`, `.planning/intel/**` (T01/T02 summaries), installed `@nx/js` generator schema, installed `@nx/eslint-plugin` rule source
**Files scanned:** 33 code files + 4 planning docs + 2 node_modules schemas
**Pattern extraction date:** 2026-08-14
