---
phase: 04-real-marketplace-adapter
plan: 03
subsystem: api
tags: [nx, api, extraction, normalize, dto, api-client, d-11, d-12, d-13, d-14, r008]

requires:
  - phase: 04-02
    provides: TemuAdapter producing RawProductData, real-fixture oracles, normalizeChart/parseChartText/PARSER_VERSION from @fit/measurements
provides:
  - POST /v1/extraction/normalize endpoint (ExtractionModule) — RawProductData → { sizes, diagnostics, fail, extraction } (D-11/D-13/D-14)
  - RawProductData wire DTO (normalize.dto.ts) with ASVS V5 caps + extractionMethod enum
  - ExtractionResultDto — NormalizedSizeDto[] + DiagnosticDto[] + fail + extraction metadata (parserVersion, sizeChartImageUrl)
  - evaluate normalizedSizes XOR variant (D-12): NormalizedSizeDto[] accepted on /v1/fit/evaluate, mapped to canonical ProductSize[] without re-normalization
  - deterministic equality between normalizedSizes-driven and inline-normalized evaluate (success criterion 4) — non-info sizeDiagnostics surfaced into warnings
  - api-client normalize() + normalizedSizes-aware evaluate() + RawProductData/NormalizeResult types (D-12 message-path wiring)
  - client.test mockResponse headers fix (pre-existing Content-Length crash)
affects: [04-04 extension rewiring, 05 Gemini extraction fallback]

tech-stack:
  added: []
  patterns:
    - "@Controller('extraction') single-segment + global v1 prefix + @HttpCode(200) (Phase 2 convention)"
    - "service composes pure parseChartText → normalizeChart (ADR-006, no marketplace selectors)"
    - "chart-hard failure → 200 fail:true; 422 reserved for DTO-cap/validation violations (D-03)"
    - "normalizedSizes skips stage-1 normalization and feeds mapToProductSizes → engine unchanged (D-12)"
    - "IsXor2 second constraint instance on the always-present product field (class-validator 0.15.1 dedupes validators per property)"

key-files:
  created:
    - apps/api/src/app/extraction/dto/normalize.dto.ts
    - apps/api/src/app/extraction/dto/extraction-result.dto.ts
    - apps/api/src/app/extraction/extraction.service.ts
    - apps/api/src/app/extraction/extraction.controller.ts
    - apps/api/src/app/extraction/extraction.module.ts
    - apps/api/src/app/extraction/extraction.e2e-spec.ts
    - packages/api-client/src/extraction.ts
  modified:
    - apps/api/src/app/app.module.ts (ExtractionModule registered)
    - apps/api/src/app/fit/dto/evaluate.dto.ts (NormalizedMeasurementDto/NormalizedSizeDto + IsXor2)
    - apps/api/src/app/fit/fit.service.ts (normalizedSizes branch + mapNormalizedSizesToProductSizes)
    - apps/api/src/app/fit/fit.e2e-spec.ts (normalizedSizes ≡ inline; both/neither → 422)
    - packages/api-client/src/client.ts (normalize() wiring)
    - packages/api-client/src/fit.ts (normalizedSizes passthrough, skip rawToStructured)
    - packages/api-client/src/types.ts (RawProductData/NormalizeResult/normalizedSizes)
    - packages/api-client/src/index.ts (exports)
    - packages/api-client/src/__tests__/client.test.ts (mock headers fix + normalize/normalizedSizes tests)

key-decisions:
  - "Chart-hard normalize → 200 with fail:true, NOT 422 — UNPARSEABLE_CHART stays on evaluate; 422 is only DTO-cap/validation violations (D-03 edge-probe truth)"
  - "sizeDiagnostics are carried on each NormalizedSizeDto (optional) so the normalizedSizes evaluate path can surface non-info diagnostics into warnings and deep-equal the inline path (success criterion 4)"
  - "XOR via a second constraint instance (IsXor2) on the always-present product property — class-validator 0.15.1 short-circuits validators on undefined properties and dedupes by name per property"
  - "api-client mockResponse lacked headers, crashing res.headers.get('Content-Length') in every client test (pre-existing); fixed the mock so the suite is meaningful"

patterns-established:
  - "Normalize-or-consume evaluate: inline raw rows → normalizeChart; normalizedSizes → canonical ProductSize[] directly; both paths merge non-info diagnostics into warnings"
  - "Endpoint tracer boundary truth: insufficient-data is a 200 with fail:true, malformed input is a 422"

requirements-completed: [R008]

coverage:
  - id: D1
    description: "POST /v1/extraction/normalize accepts RawProductData and returns { sizes, diagnostics, fail, extraction } with metadata (D-11/D-14)"
    requirement: R008
    verification:
      - kind: unit
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts#valid payload -> 200 with non-empty sizes + diagnostics + extraction metadata"
        status: pass
      - kind: other
        ref: "nx test api"
        status: pass
    human_judgment: false
  - id: D2
    description: "Chart-hard / empty rawSizeChart -> 200 with fail:true + diagnostics (D-03), never 422; malformed or oversized payload -> 422 VALIDATION_FAILED"
    requirement: R008
    verification:
      - kind: unit
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts#chart-hard + malformed + oversized cases"
        status: pass
    human_judgment: false
  - id: D3
    description: "evaluate normalizedSizes XOR variant — exactly one of sizes/normalizedSizes; both or neither -> 422 (A6)"
    requirement: R008
    verification:
      - kind: unit
        ref: "apps/api/src/app/fit/fit.e2e-spec.ts#both sizes AND normalizedSizes -> 422; neither -> 422"
        status: pass
    human_judgment: false
  - id: D4
    description: "Determinism (success criterion 4) — normalizedSizes-driven evaluate deep-equals the same chart evaluated inline"
    requirement: R008
    verification:
      - kind: unit
        ref: "apps/api/src/app/fit/fit.e2e-spec.ts#normalizedSizes evaluate == inline-normalized evaluate (warnings from sizeDiagnostics)"
        status: pass
    human_judgment: false
  - id: D5
    description: "api-client normalize() posts to /v1/extraction/normalize; evaluate() accepts normalizedSizes and skips rawToStructured conversion (D-12 wiring)"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/api-client/src/__tests__/client.test.ts#normalize + normalizedSizes evaluate tests"
        status: pass
    human_judgment: false

duration: 60min
completed: 2026-08-20
status: complete
---

# Phase 04 Plan 03: Normalize Endpoint + Evaluate NormalizedSizes Variant Summary

**`POST /v1/extraction/normalize` owns the daily loop (RawProductData → normalized sizes + diagnostics + metadata, 200 fail:true on chart-hard, 422 on malformed), and `/v1/fit/evaluate` consumes normalized sizes via the XOR variant with deterministic equality to inline normalization (80 api + api-client tests green)**

## Performance

- **Duration:** 60 min
- **Tasks:** 2
- **Files modified:** 7 created, 9 modified

## Accomplishments

- `ExtractionModule` with `@Controller('extraction')` + `POST normalize` + `@HttpCode(200)` — the phase's API tracer
- `RawProductData` wire DTO with ASVS V5 caps (`rawSizeChart ≤ 10,000`, `url ≤ 512`, `extractionMethod` enum `ssr-state/dom/dom-reveal/image-chart`)
- `ExtractionResultDto` — `NormalizedSizeDto[]` + `DiagnosticDto[]` + `fail` + `extraction` metadata (`parserVersion`, `sizeChartImageUrl`) (D-14)
- Service composes the pure `parseChartText → normalizeChart` pipeline (ADR-006, no marketplace selectors); catches the `RangeError` guard; chart-hard/empty → `200 fail:true` (D-03), DTO-cap violations → 422
- evaluate `normalizedSizes` XOR variant (D-12): canonical cm consumed without re-normalization; non-info per-size `sizeDiagnostics` surfaced into warnings so the response deep-equals the inline path (success criterion 4)
- XOR implemented via a second constraint instance `IsXor2` on the always-present `product` property (class-validator 0.15.1 dedupes validators per property and short-circuits on undefined)
- api-client: typed `normalize()`, `RawProductData`/`NormalizeResult` types, `evaluate()` skips `rawToStructured` when `normalizedSizes` supplied
- Fixed pre-existing `mockResponse` missing-`headers` crash that failed all 11 client tests

## Task Commits

Each task was committed atomically:

1. **Task 1: POST /v1/extraction/normalize endpoint (tracer)** - `9050d1f`
2. **Task 2: evaluate normalizedSizes variant + api-client normalize/evaluate updates** - `9050d1f`

**Plan commit:** `9050d1f` — `feat(04-03): normalize endpoint + api-client normalize() + fit normalizedSizes variant` (16 files, 770 insertions)

## Files Created/Modified

- `apps/api/src/app/extraction/` - normalize.dto.ts, extraction-result.dto.ts, extraction.service.ts, extraction.controller.ts, extraction.module.ts, extraction.e2e-spec.ts
- `apps/api/src/app/app.module.ts` - ExtractionModule registered
- `apps/api/src/app/fit/dto/evaluate.dto.ts` - NormalizedMeasurementDto/NormalizedSizeDto + IsXor2 constraint
- `apps/api/src/app/fit/fit.service.ts` - normalizedSizes branch + `mapNormalizedSizesToProductSizes` helper
- `apps/api/src/app/fit/fit.e2e-spec.ts` - Task 3 normalizedSizes variant block (D-12 determinism, both/neither 422)
- `packages/api-client/src/extraction.ts` - `normalize()` endpoint
- `packages/api-client/src/client.ts`, `types.ts`, `fit.ts`, `index.ts` - wiring + types
- `packages/api-client/src/__tests__/client.test.ts` - mock headers fix + 2 new tests

## Decisions Made

- Chart-hard / empty chart on normalize → `200 fail:true` (insufficient data), never 422; `UNPARSEABLE_CHART` remains the evaluate 422 for zero usable sizes
- `sizeDiagnostics` optional on each `NormalizedSizeDto` so the evaluate normalizedSizes path can reconstruct the inline path's warnings and satisfy determinism
- Second XOR constraint instance (`IsXor2`) on `product` for the sizes/normalizedSizes pair (A6 fallback)

## Deviations from Plan

### Auto-fixed Issues

**1. [Test infra — pre-existing] api-client mockResponse missing headers**
- **Found during:** `nx test api-client` after wiring extraction endpoints
- **Issue:** `mockResponse` in client.test.ts never provided a `headers` property, so `res.headers.get('Content-Length')` (client.ts request) threw `Cannot read properties of undefined` in 11 of 13 tests — pre-existing, masked by the handoff's "api-client pre-existing failures" note.
- **Fix:** Added `headers: { get: () => null }` to `mockResponse`.
- **Files modified:** packages/api-client/src/__tests__/client.test.ts
- **Verification:** `nx test api-client` 21/21 green.
- **Committed in:** 9050d1f

**2. [Test isolation — flake] fit statelessness count**
- **Found during:** parallel `nx run-many` gate
- **Issue:** `authenticated fitProfileId evaluate writes nothing to Postgres` asserted `fitProfile.count() === 7` expected 6 — a DB-count race when api + api-client test targets run in parallel against the shared Postgres test DB.
- **Fix:** none (no source change); both `nx test api` (59) and `nx test api-client` (21) pass standalone; run-many rerun green.
- **Committed in:** n/a

---

**Total deviations:** 2 (1 pre-existing test-infra fix, 1 parallel-DB flake, no source regressions)
**Impact on plan:** No scope creep; the mock fix makes the api-client suite meaningful.

## Issues Encountered

- `no-useless-assignment` lint on the `diagnosticWarnings` initializer — resolved by declaring without an initializer (both branches assign before the return reads it)
- TS widened the inline `normalizedSizes` literal to `string` — resolved by inlining into the call for contextual typing
- The `api` `nx run-many` failure was a one-off parallel-DB-count race, not a regression (reproduced green standalone)

## Next Phase Readiness

- Normalize endpoint + evaluate normalizedSizes variant proven end-to-end (80 api + api-client tests green; typecheck/build/lint green)
- Ready for Plan 4 (04-04): extension rewiring — content-script adapter → `normalize()` → `evaluate(normalizedSizes)`
- No blockers

---
*Phase: 04-real-marketplace-adapter*
*Completed: 2026-08-20*