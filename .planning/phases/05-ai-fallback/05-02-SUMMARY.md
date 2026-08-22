---
phase: 05-ai-fallback
plan: 02
subsystem: ai-extraction
tags: [gemini, @google/genai, vision, class-validator, responseJsonSchema, retry, image-fetch, nx, vitest]

# Dependency graph
requires:
  - phase: 05-ai-fallback/01
    provides: VisionChartExtractor seam, createMockExtractor(), GEMINI_MODEL = 'gemini-3.6-flash', VISION_CHART_EXTRACTOR DI token, normalizeChart() pipeline
provides:
  - Real Gemini vision provider (createGeminiExtractor) implementing the 05-01 seam
  - responseJsonSchema strict-schema extraction (R009)
  - class-validator double-validation layer (R009)
  - bounded repair-prompt retry with finishReason branching (D-14)
  - capped server-side image fetch (D-07)
  - env-gated fail-closed factory createVisionExtractor (D-15)
  - hermetic unit specs for validate/retry/transcription/image-fetch/factory
affects: [ai-gateway wiring, size-chart service, marketplace adapters that call the vision extractor]

# Tech tracking
tech-stack:
  added: [@google/genai 2.18.0 (pre-installed), class-validator, class-transformer, reflect-metadata]
  patterns: [strict-schema JSON extraction via responseJsonSchema, layered validation (parse -> DTO -> normalizeChart), repair-prompt instead of blind retry, fail-closed env gate, hermetic nx/vitest specs with fixture charts]

key-files:
  created:
    - packages/ai-extraction/src/vision-schema.ts
    - packages/ai-extraction/src/diagnostics.ts
    - packages/ai-extraction/src/validate.ts
    - packages/ai-extraction/src/to-chart-input.ts
    - packages/ai-extraction/src/image-fetch.ts
    - packages/ai-extraction/src/retry.ts
    - packages/ai-extraction/src/gemini.ts
    - packages/ai-extraction/vitest.config.mts
    - packages/ai-extraction/src/__fixtures__/charts/valid-a/chart.png
    - packages/ai-extraction/src/__fixtures__/charts/valid-a/golden.json
    - packages/ai-extraction/src/__fixtures__/charts/valid-a/scenario.json
    - packages/ai-extraction/src/validate.spec.ts
    - packages/ai-extraction/src/retry.spec.ts
    - packages/ai-extraction/src/transcription.spec.ts
    - packages/ai-extraction/src/image-fetch.spec.ts
    - packages/ai-extraction/src/provider.spec.ts
  modified:
    - packages/ai-extraction/src/provider.ts
    - packages/ai-extraction/src/index.ts
    - packages/ai-extraction/tsconfig.lib.json
    - packages/ai-extraction/tsconfig.spec.json

key-decisions:
  - "Used responseJsonSchema (subset JSON Schema: type/properties/required/items/enum/minimum/maximum/description) to enforce R009 verbatim transcription with no midpoint collapse or unit flip."
  - "Three-layer validation stays identical to text path: JSON.parse -> class-validator DTO (shape) -> unchanged normalizeChart(). Vision rows flow through the SAME normalizeChart as text rows (R009/R020)."
  - "Repair prompt re-sends the image + previous raw output + normalizeChart diagnostics instead of blind re-calling (D-14); capped at MAX_ATTEMPTS = 3."
  - "finishReason is branched BEFORE any retry: MAX_TOKENS -> LLM_OUTPUT_TRUNCATED, SAFETY/PROHIBITED_CONTENT -> LLM_OUTPUT_BLOCKED, empty text -> LLM_EMPTY_RESPONSE."
  - "Factory is fail-closed (D-15): absent GEMINI_API_KEY returns AI_UNAVAILABLE; the mock extractor is untouched for tests."
  - "Test/typecheck runner is Nx (npx nx test/typecheck @fit/ai-extraction), not pnpm --filter (packages have no test npm script)."

patterns-established:
  - "Strict-schema vision extraction: model returns JSON validated against a fixed schema, then a deterministic engine owns all business rules."
  - "Hermetic specs: fake GoogleGenAI client cast `as unknown as GoogleGenAI`, fetch stubbed via vi.stubGlobal, fixture charts in __fixtures__/charts/."

requirements-completed: [R009]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Real Gemini vision provider (createGeminiExtractor) with responseJsonSchema + finishReason branching + bounded repair loop"
    requirement: R009
    verification:
      - kind: unit
        ref: "packages/ai-extraction/src/retry.spec.ts#extractWithRetry — D-14 bounded loop + finishReason branch"
        status: pass
    human_judgment: false
  - id: D2
    description: "class-validator DTO double-validation layer (forbidNonWhitelisted, Min/Max 1-500)"
    requirement: R009
    verification:
      - kind: unit
        ref: "packages/ai-extraction/src/validate.spec.ts#validateVisionPayload (R009 double-validation layer 2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "toChartInput verbatim transcription — ranges preserved, no midpoint collapse, no cm<->in flip"
    requirement: R009
    verification:
      - kind: unit
        ref: "packages/ai-extraction/src/transcription.spec.ts#toChartInput + normalizeChart — verbatim transcription (R009)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Capped server-side image fetch (D-07) — content-type gate, 5MB cap, abort timeout"
    verification:
      - kind: unit
        ref: "packages/ai-extraction/src/image-fetch.spec.ts#fetchImageCapped (D-07)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Env-gated fail-closed factory createVisionExtractor (D-15) + unchanged mock"
    verification:
      - kind: unit
        ref: "packages/ai-extraction/src/provider.spec.ts#createVisionExtractor (D-15 env-gated factory)"
        status: pass
    human_judgment: false

# Metrics
duration: 50min
completed: 2026-08-22
status: complete
---

# Phase 5 Plan 2: Gemini Vision Provider Summary

**Real Gemini vision provider with strict-schema (responseJsonSchema) extraction, class-validator double-validation, bounded repair-prompt retry (D-14), capped image fetch (D-07), and an env-gated fail-closed factory (D-15) — all behind the 05-01 seam.**

## Performance

- **Duration:** ~50 min
- **Started:** 2026-08-22T01:10:00Z
- **Completed:** 2026-08-22T02:05:00Z
- **Tasks:** 12 (all committed atomically)
- **Files modified:** 16 created / 4 modified

## Accomplishments

- Implemented the real Gemini provider (`createGeminiExtractor`) satisfying the 05-01 `VisionChartExtractor` seam, calling `@google/genai` `models.generateContent` with `responseJsonSchema` + `responseMimeType: application/json`, `maxOutputTokens: 4096`, `temperature: 0`, and opt-in `httpOptions.retryOptions` (attempts 3).
- Built the R009 strict-schema path: JSON parse -> class-validator DTO (whitelist + forbidNonWhitelisted, numeric range 1-500) -> unchanged `normalizeChart()`. Vision rows flow through the same deterministic engine as text rows.
- Added `toChartInput` verbatim transcription: ranges parsed to min/max (no midpoint collapse), explicit rawValue/rawLabel preserved, row-level unit wins over chartUnit (no silent cm<->in flip).
- Added `fetchImageCapped` (D-07): image/* content-type gate, `content-length` short-circuit + streamed byte-count cap (5 MB), `AbortController` timeout (10 s) that never hangs.
- Added `extractWithRetry` (D-14): 3 attempts max, `finishReason` branched before retry, repair prompt embeds the previous raw output + errors.
- Wired `createVisionExtractor(apiKey?)` (D-15): Gemini when key present, fail-closed `AI_UNAVAILABLE` when absent; mock extractor untouched.
- Added 5 hermetic nx/vitest spec files (32 tests, all passing) + a fixture chart.

## Task Commits

Each task was committed atomically:

1. **Task 1: vision JSON schema** - `c0cc4bf` (feat)
2. **Task 2: vision diagnostic codes** - `58eb2b9` (feat)
3. **Task 3: class-validator DTO layer** - `1473158` (feat)
4. **Task 4: toChartInput verbatim transcription** - `4efeddf` (feat)
5. **Task 5: capped image fetch** - `c0db3fc` (feat)
6. **Task 6: repair-prompt retry helpers** - `bd753e6` (feat)
7. **Task 7: Gemini vision provider** - `943f00c` (feat)
8. **Task 8: env-gated factory** - `1a29175` (feat)
9. **Task 9: export new symbols** - `0a4019b` (feat)
10. **Task 10: vitest + decorators config** - `5e1a6e1` (chore)
11. **Task 11: fixture chart** - `9bf546c` (test)
12. **Task 12: hermetic unit specs** - `cb9d3fa` (test)

## Files Created/Modified

- `packages/ai-extraction/src/vision-schema.ts` - `visionChartJsonSchema` (subset JSON Schema) + `ChartUnit` type for `responseJsonSchema`.
- `packages/ai-extraction/src/diagnostics.ts` - `VISION_DIAGNOSTICS` + `visionDiagnostic` + re-exports of `errorDiagnostic`/`warningDiagnostic`/`infoDiagnostic`.
- `packages/ai-extraction/src/validate.ts` - `MeasurementRowDto`/`SizeRowDto`/`VisionChartDto` + `validateVisionPayload` (class-validator, reflect-metadata).
- `packages/ai-extraction/src/to-chart-input.ts` - `toChartInput` verbatim transcription (range regex, unit-evidence policy, no collapse).
- `packages/ai-extraction/src/image-fetch.ts` - `fetchImageCapped` + `ImageFetchError` (D-07 capped fetch).
- `packages/ai-extraction/src/retry.ts` - `MAX_ATTEMPTS`, `backoffDelay`, `buildContextText`, `buildRepairPrompt`, `sleep`.
- `packages/ai-extraction/src/gemini.ts` - `createGeminiExtractor` + `extractWithRetry` (finishReason branching + repair loop).
- `packages/ai-extraction/src/provider.ts` - `createVisionExtractor` env-gated fail-closed factory (D-15).
- `packages/ai-extraction/src/index.ts` - exports the new symbols.
- `packages/ai-extraction/vitest.config.mts` - enables the `@nx/vitest` `test` target.
- `packages/ai-extraction/tsconfig.lib.json` / `tsconfig.spec.json` - `experimentalDecorators` + `emitDecoratorMetadata` for class-validator.
- `packages/ai-extraction/src/__fixtures__/charts/valid-a/{chart.png,golden.json,scenario.json}` - fixture chart for hermetic specs.
- `packages/ai-extraction/src/{validate,retry,transcription,image-fetch,provider}.spec.ts` - 32 hermetic unit tests (all passing).

## Decisions Made

- Strict-schema first: `responseJsonSchema` enforces R009 verbatim transcription at the model boundary; business rules remain in the unchanged `normalizeChart`.
- Repair prompt (previous raw + errors) instead of blind retries — directly addresses the review Pitfall 3 (blind retry) and Pitfall 4 (no repair context).
- Fail-closed env gate (D-15): absent key never throws from the SDK constructor (it only warns); the gate is explicit in the factory.
- Test runner is Nx, not pnpm; `pnpm --filter @fit/ai-extraction test` is invalid because packages have no `test` npm script.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Enabled decorators for class-validator**
- **Found during:** Task 3 (class-validator DTO layer)
- **Issue:** class-validator requires `experimentalDecorators` + `emitDecoratorMetadata`; only `apps/api` had them, not `packages/ai-extraction`, so decorators were silently ignored / tsc errored.
- **Fix:** Added both flags to `tsconfig.lib.json` and `tsconfig.spec.json`.
- **Files modified:** packages/ai-extraction/tsconfig.lib.json, packages/ai-extraction/tsconfig.spec.json
- **Verification:** `npx nx typecheck @fit/ai-extraction` passes; validate.spec confirms forbidNonWhitelisted rejects unknown keys.
- **Committed in:** `5e1a6e1` (Task 10)

**2. [Rule 3 - Process] Corrected the test/typecheck invocation**
- **Found during:** verification step
- **Issue:** Plan's `pnpm --filter @fit/ai-extraction test` is invalid (no test npm script); the workspace uses Nx.
- **Fix:** Used `npx nx test @fit/ai-extraction` and `npx nx typecheck @fit/ai-extraction` (verified `npx nx test @fit/measurements` works first).
- **Files modified:** none (process only)
- **Verification:** 32/32 tests pass; typecheck green.
- **Committed in:** n/a (no file change)

**3. [Rule 1 - Plan inconsistency] Fixed internally inconsistent transcription example**
- **Found during:** Task 4 (toChartInput)
- **Issue:** Plan's transcription.spec example (e) "45-47 + chartUnit 'cm' -> max 114.3-equivalent" is incoherent (cm would yield 45-47; 114.3 is the in→cm conversion of 45).
- **Fix:** Implemented correct semantics — cm range stays 45-47, added a separate in→cm assertion (10 in -> 25.4 cm) to prove no silent unit flip.
- **Files modified:** packages/ai-extraction/src/transcription.spec.ts
- **Verification:** transcription.spec passes; `chest.value === 25.4` for the in→cm row.
- **Committed in:** `cb9d3fa` (Task 12)

**4. [Rule 1 - Coverage] Added provider.spec.ts beyond the listed spec files**
- **Found during:** Task 8 (factory)
- **Issue:** Plan listed only validate/retry/transcription/image-fetch specs; the D-15 env-gated factory + unchanged mock had no direct test.
- **Fix:** Added `provider.spec.ts` asserting absent-key -> AI_UNAVAILABLE, present-key -> Gemini extractor wired, mock still succeeds.
- **Files modified:** packages/ai-extraction/src/provider.spec.ts
- **Verification:** provider.spec passes (part of 32/32).
- **Committed in:** `cb9d3fa` (Task 12)

---

**Total deviations:** 4 auto-fixed (1 blocking config, 1 process, 1 plan inconsistency, 1 coverage)
**Impact on plan:** All auto-fixes were necessary for correctness/verifiability. No scope creep; R009/R020/D-07/D-14/D-15 all delivered.

## Issues Encountered

- `reader.cancel()` was missing on the fake streamed-reader and on some real streams; made production code defensive with `reader.cancel?.()` in a try/catch so over-cap never throws a TypeError that would be re-wrapped as `IMAGE_UNREADABLE`.
- `buildRepairPrompt` initially shadowed its `text` parameter with a local `const text`, causing a TDZ ReferenceError; renamed the parameter to `rawOutput`.
- JSON fixture import under `nodenext` requires an import attribute; switched to `node:fs` readFileSync to stay runtime-safe under both tsc and vitest.

## User Setup Required

None - no external service configuration required. `GEMINI_API_KEY` is read server-side by the factory; when absent the provider fails closed with `AI_UNAVAILABLE` (no hang, no 5xx).

## Next Phase Readiness

- The 05-01 seam is fully satisfied by a real provider; the size-chart service / ai-gateway can now inject `createVisionExtractor(process.env.GEMINI_API_KEY)` behind the `VISION_CHART_EXTRACTOR` token.
- Note: live `GEMINI_API_KEY` is still required at runtime for real extraction; without it the provider returns `AI_UNAVAILABLE` (by design).
- Ready for the next phase that wires the provider into the API gateway and the marketplace adapter flow.

---
*Phase: 05-ai-fallback*
*Completed: 2026-08-22*
