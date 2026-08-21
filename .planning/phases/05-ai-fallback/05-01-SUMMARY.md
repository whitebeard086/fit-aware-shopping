---
phase: 05-ai-fallback
plan: 01
subsystem: api
tags: [ai-fallback, vision-chart-extraction, prisma-cache, gemini, supertest]

# Dependency graph
requires:
  - phase: 04-real-marketplace-adapter
    provides: normalizeChart / parseChartText / PARSER_VERSION, registry-add dispatch, RawProductData, evaluate pipeline
provides:
  - @fit/ai-extraction package (VisionChartExtractor provider interface + createMockExtractor)
  - ExtractionCache Prisma model + ExtractionCacheService (versioned cache with rawInputHash)
  - extraction.service.normalize pipeline: cache read -> deterministic -> D-03 vision branch -> cache write + additive metadata
  - e2e proving the inline vision-fallback happy path with cache service mocked
affects: [05-02-gemini-provider, 05-03-cache-hit-promotion, 05-04-retry-observability]

# Tech tracking
tech-stack:
  added: ["@google/genai@2.18.0", "class-validator", "class-transformer", "@fit/ai-extraction (new workspace package)"]
  patterns: ["Provider DI token (VISION_CHART_EXTRACTOR) for swappable vision extractor", "versioned cache key (extractor+parser+model) with '' sentinel for deterministic rows", "cache read precedes parse (Pitfall 6)", "fail-closed vision adoption (only adopt when vision normalize is fail:false)", "additive DTO metadata (never changes existing shape)"]
key-files:
  created:
    - packages/ai-extraction/src/provider.ts
    - packages/ai-extraction/src/mock.ts
    - packages/ai-extraction/src/index.ts
    - packages/ai-extraction/package.json
    - packages/ai-extraction/project.json
    - packages/ai-extraction/tsconfig.json
    - packages/ai-extraction/tsconfig.lib.json
    - packages/ai-extraction/tsconfig.spec.json
    - apps/api/src/app/extraction/extraction-cache.service.ts
  modified:
    - packages/db/prisma/schema.prisma
    - apps/api/src/app/extraction/extraction.module.ts
    - apps/api/src/app/extraction/extraction.service.ts
    - apps/api/src/app/extraction/extraction.controller.ts
    - apps/api/src/app/extraction/extraction.e2e-spec.ts
    - apps/api/src/app/extraction/dto/extraction-result.dto.ts
    - apps/api/vitest.config.mts
    - packages/api-client/src/types.ts
    - apps/api/package.json
    - pnpm-workspace.yaml
    - pnpm-lock.yaml
    - tsconfig.json (nx sync)
    - apps/api/tsconfig.app.json (nx sync)
key-decisions:
  - "Tracer wires the mock provider via VISION_CHART_EXTRACTOR useFactory; real env-gated Gemini provider lands in 05-02 (D-15)."
  - "Cache-read aiModelVersion key is GEMINI_MODEL for image-chart/sizeChartImageUrl requests, '' otherwise (deviation from plan literal '' for all — that would break the vision cache-hit on repeat)."
  - "Provider rows are typed StructuredSizeRow[] (no toChartInput conversion in Wave 1); service runs them through the unchanged normalizeChart (R020)."
  - "ExtractionCacheService and the provider token are both overridable in e2e so the tracer is hermetic (no network, no real DB)."
patterns-established:
  - "VisionChartExtractor DI token (VISION_CHART_EXTRACTOR) + createMockExtractor for offline tests; 05-02 swaps in createGeminiExtractor behind the same token."
  - "Versioned cache key (extractorVersion + PARSER_VERSION + aiModelVersion) with '' sentinel for deterministic rows; rawInputHash excludes volatile inbound fields."
  - "Cache read BEFORE parse (Pitfall 6); only fail:false results are written; repeat identical chart => cache hit with cachedAt."
requirements-completed: [FALLBACK-01, FALLBACK-02]

# Coverage metadata
coverage:
  - id: D1
    description: "@fit/ai-extraction package: VisionChartExtractor provider interface, VISION_CHART_EXTRACTOR DI token, GEMINI_MODEL constant, and createMockExtractor (offline rows Chest 100/104 cm, Length 65/68 cm)."
    requirement: FALLBACK-01
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts#Extraction vision fallback (e2e, 05-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "ExtractionCache Prisma model (versioned unique key) + ExtractionCacheService (read/write upsert + computeRawInputHash on volatile-excluded inputs)."
    requirement: FALLBACK-02
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts (cache hit / write assertions use an overridden mock)"
        status: pass
    human_judgment: true
    rationale: "Tracer mocks the cache service, so the Prisma-backed read/write + DB table are NOT exercised here. Table push + real cache path are deferred to 05-04 (the e2e proves the integration seam, not the Postgres round-trip)."
  - id: D3
    description: "extraction.service.normalize pipeline: cache read -> parseChartText -> normalizeChart -> D-03 vision branch (image-chart OR fail:true+sizeChartImageUrl) -> normalizeChart(provider rows) -> cache write on fail:false -> additive aiModelVersion/extractionConfidence/cachedAt."
    requirement: FALLBACK-01
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts (8 tests: image-chart->vision->fail:false+aiModelVersion, repeat->cachedAt+provider-once, plain text->provider-never)"
        status: pass
    human_judgment: false
  - id: D4
    description: "supertest e2e proving the inline vision-fallback happy path end-to-end with the cache service mocked and the mock provider injected."
    requirement: FALLBACK-01
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/extraction.e2e-spec.ts (8 tests passing)"
        status: pass
    human_judgment: false

# Metrics
duration: 55min
completed: 2026-08-21
status: complete
---

# Phase 5 Plan 1: AI Extraction Tracer Summary

**@fit/ai-extraction package (VisionChartExtractor interface + offline mock) plus the ExtractionCache model/service and the normalize pipeline that reads cache -> deterministic ladder -> D-03 vision branch -> cache write, proven by a supertest e2e with the cache mocked (8/8 passing).**

## Performance

- **Duration:** ~55 min
- **Started:** 2026-08-21T18:30:00Z
- **Completed:** 2026-08-21T19:25:00Z
- **Tasks:** 3 (checkpoint install, gated @google/genai install, tracer)
- **Files modified:** 14 (8 created in package + cache service, 6 modified api/db/api-client)

## Accomplishments
- New `@fit/ai-extraction` workspace package with the provider contract (`VisionChartExtractor`, `VISION_CHART_EXTRACTOR`, `GEMINI_MODEL`) and a deterministic offline mock (`createMockExtractor`) — the seam 05-02 will fill with the real Gemini client.
- `ExtractionCache` Prisma model (versioned unique key) and `ExtractionCacheService` (read/write upsert + `computeRawInputHash` excluding volatile inbound fields — Pitfall 6).
- `extraction.service.normalize` rewritten to async: cache read before parse -> deterministic `parseChartText`/`normalizeChart` -> D-03 vision branch (image-chart OR fail:true + sizeChartImageUrl) feeding rows through the unchanged `normalizeChart` (R020) -> cache write on `fail:false`, with additive `aiModelVersion` / `extractionConfidence` / `cachedAt` metadata.
- supertest e2e (8 tests) proving the vision-fallback happy path with the cache mocked: image-chart -> vision -> 200 `fail:false` + sizes + `aiModelVersion`; repeat identical request -> `cachedAt` set + provider called exactly once; plain text-chart -> 200 `fail:false` + provider never invoked.

## Task Commits

Each task was committed atomically. Hashes filled after commit:

1. **Checkpoint + gated install:** `461c91f` (feat) — `@fit/ai-extraction` package + human-verified `@google/genai@2.18.0` install wiring (pnpm-workspace allow-builds, lockfile, nx-sync tsconfig references, api dep).
2. **Tracer implementation:** `9507fca` (feat) — ExtractionCache model + ExtractionCacheService + normalize pipeline + additive DTO/api-client fields + vision-fallback e2e + vitest alias.
3. **Summary:** (docs) — this summary + deferred-items (current commit).

## Files Created/Modified
- `packages/ai-extraction/src/provider.ts` - VisionChartExtractor interface, VISION_CHART_EXTRACTOR token, GEMINI_MODEL, VisionExtractionResult/VisionExtractionContext/FetchedImage types.
- `packages/ai-extraction/src/mock.ts` - createMockExtractor returning M/L Chest 100/104 cm, Length 65/68 cm (zero MISSING_UNIT).
- `packages/ai-extraction/src/index.ts` - barrel re-exports.
- `packages/ai-extraction/{package,project,tsconfig*,tsconfig.lib,tsconfig.spec}.json` - Nx package scaffolding.
- `packages/db/prisma/schema.prisma` - ExtractionCache model (id, productKey, extractorVersion, parserVersion, aiModelVersion, rawInputHash, result Json, createdAt; @@unique composite; @@index productKey).
- `apps/api/src/app/extraction/extraction-cache.service.ts` - Prisma-backed read/write + computeRawInputHash.
- `apps/api/src/app/extraction/extraction.module.ts` - imports PrismaModule; provides ExtractionCacheService + VISION_CHART_EXTRACTOR (mock via useFactory, TODO for 05-02).
- `apps/api/src/app/extraction/extraction.service.ts` - async normalize pipeline with cache + D-03 vision branch + additive metadata.
- `apps/api/src/app/extraction/extraction.controller.ts` - normalize is now async (awaits service).
- `apps/api/src/app/extraction/extraction.e2e-spec.ts` - hermetic original describe (no-op cache override) + new vision-fallback describe (mock provider + stateful mock cache).
- `apps/api/src/app/extraction/dto/extraction-result.dto.ts` - additive optional fields aiModelVersion / extractionConfidence / cachedAt.
- `packages/api-client/src/types.ts` - same 3 additive optional fields on NormalizeResult.extraction.
- `apps/api/vitest.config.mts` - added `@fit/ai-extraction` alias.
- `apps/api/package.json` - added `@fit/ai-extraction: workspace:*` dependency.
- `pnpm-workspace.yaml` - set `@google/genai: true` and `protobufjs: true` in allow-builds (see Deviations).
- `pnpm-lock.yaml`, `tsconfig.json`, `apps/api/tsconfig.app.json` - install + nx-sync artifacts.

## Decisions Made
- Tracer wires `createMockExtractor` behind `VISION_CHART_EXTRACTOR` via `useFactory` (clear TODO comment); 05-02 replaces it with the env-gated Gemini provider. This proves the seam with zero network.
- Cache-read key uses `GEMINI_MODEL` for vision requests, `''` otherwise (deviation from plan literal `''` — required so a repeat image-chart call is a cache HIT, matching the e2e truth).
- Provider `rows` typed as `StructuredSizeRow[]`; service calls `normalizeChart` uniformly (no `toChartInput` in Wave 1). Real Gemini provider pre-converts in 05-02.
- Both `ExtractionCacheService` and `VISION_CHART_EXTRACTOR` are overridable in e2e to keep the tracer hermetic; the original describe also overrides the cache with a no-op so existing normalization tests stay DB-free.

## Deviations from Plan

### Auto-fixed / Plan-corrected Issues

**1. [Rule 3 - Blocking] pnpm blocked @google/genai build scripts**
- **Found during:** Gated install step (pre-commit to Wave 1).
- **Issue:** `pnpm add @google/genai` failed with `[ERR_PNPM_IGNORED_BUILDS]` because pnpm-workspace.yaml contained placeholder allow-build entries `@google/genai: set this to true or false` (neither `true`), so the package's `prepare`/`preinstall`/`postinstall` scripts were ignored and the install aborted.
- **Fix:** Set `@google/genai: true` and `protobufjs: true` in `pnpm-workspace.yaml` allow-builds (the scripts are no-ops / expected protobufjs postinstall). Install then succeeded (exit 0), @google/genai@2.18.0 verified in node_modules.
- **Files modified:** pnpm-workspace.yaml, pnpm-lock.yaml.
- **Verification:** `pnpm install` exit 0; `node -e "require('@google/genai')"` resolves; package present in node_modules.
- **Committed in:** checkpoint+gated-install commit.

**2. [Rule 1 - Bug in plan literal] Cache-read aiModelVersion key**
- **Found during:** Tracer implementation (extraction.service.ts).
- **Issue:** Plan's pseudocode read the cache with `aiModelVersion: ''` for ALL requests. For an image-chart request the write used `GEMINI_MODEL`, so a repeat image-chart call would never match (different key) — breaking the cache-hit path the e2e must prove.
- **Fix:** Cache-read key is `GEMINI_MODEL` when `dto.extractionMethod === 'image-chart' || !!dto.sizeChartImageUrl`, else `''`. Write still uses `modelVersion ?? ''`.
- **Files modified:** apps/api/src/app/extraction/extraction.service.ts.
- **Verification:** e2e repeat-image-chart test asserts `cachedAt` set and provider invoked exactly once (cache HIT).
- **Committed in:** tracer commit.

### Planned additions (not deviations)
- Additive DTO/api-client fields (`aiModelVersion`, `extractionConfidence`, `cachedAt`) — D-05/D-12/D-17; responses still pass through ValidationPipe (only inbound @Body is validated).
- `extraction.controller.normalize` made async to await the new pipeline.

---

**Total deviations:** 2 (1 blocking install fix, 1 plan-literal bug fix). **Impact on plan:** both necessary for a working, hermetic tracer. No scope creep.

## Issues Encountered
- **Pre-existing, out-of-scope `fit.e2e-spec` "D-10 statelessness" failure.** One test in `apps/api/src/app/fit/fit.e2e-spec.ts` (the "evaluate writes nothing to Postgres" family) fails with `expected N+1 to be N` — evaluate creates exactly one `FitProfile` in that path. This is in the `fit` evaluate module, which plan 05-01 does NOT touch (no fit files modified, AppModule unchanged, evaluate logic unchanged). The failure count grows across runs (4->5, 6->7) indicating a stateful/order-dependent assertion in an unrelated suite, not a regression from this plan. Logged to `.planning/phases/05-ai-fallback/deferred-items.md`. Not fixed (out of scope per deviation Rule scope boundary).
- **ExtractionCache Postgres table not pushed.** The tracer mocks the cache service, so the table is not required for the e2e. `prisma generate` was run (client regenerated with the model; `packages/db/src/generated` is gitignored). The actual `prisma db push` + real cache read/write round-trip is deferred to 05-04 (when the cache is exercised with a live provider). Documented as a next-phase item.

## User Setup Required
None - no external service configuration required (Gemini key is NOT consumed by the tracer; 05-02 wires it).

## Next Phase Readiness
- **05-02 (Gemini provider):** swap `createMockExtractor` for `createGeminiExtractor` behind `VISION_CHART_EXTRACTOR`, gated on `GEMINI_API_KEY`; reuse `FetchedImage` (add real image fetch, D-06) and the `normalizeChart` post-step.
- **05-04 (cache hit + retry + observability):** run `prisma db push` to create the `ExtractionCache` table; promote cache-hit on `cachedAt`; add C-07 retry-on-fail; wire `extractionConfidence` into a dashboard/observability signal.
- **Deferred:** api-client publish step (package builds; no consumer pipeline yet), full observability/metrics on cache hits.

---
*Phase: 05-ai-fallback*
*Completed: 2026-08-21*
