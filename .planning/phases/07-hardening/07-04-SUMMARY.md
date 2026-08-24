---
phase: 07-hardening
plan: 04
subsystem: api
tags: [prometheus, prom-client, metrics, interceptor, vitest]

# Dependency graph
requires:
  - phase: 02-api
    provides: AppModule bootstrap, global AuthGuard + @Public() convention, AllExceptionsFilter envelope
  - phase: 05-ai-fallback
    provides: ExtractionCacheService override seam for hermetic e2e harnesses
  - phase: 06-async-extraction
    provides: ExtractionController.createJob enqueue site, RedisMappingService stub seam
  - phase: 07-plan-01
    provides: StructuredThrottlerGuard + @Throttle on extraction routes (interceptor runs alongside)
  - phase: 07-plan-03
    provides: pino LoggerModule in AppModule (MetricsModule added after it)
provides:
  - GET /metrics (unprefixed, @Public()) returning Prometheus-format text
  - Module-level singleton Registry shared by MetricsController + ExtractionService + ExtractionController
  - Counter families: http_requests_total, http_request_duration_seconds, extraction_total, extraction_cache_hits_total, extraction_cache_misses_total, extraction_jobs_total
  - apps/api/src/app/metrics.e2e-spec.ts — R012 SC3 automated gate
affects: [07-05-reprocess (reuses extraction_jobs_total counter), verify-work (R012 SC3 metrics coverage)]

# Tech tracking
tech-stack:
  added: ["prom-client@15.1.3"]
  patterns:
    - "Module-level singleton Registry in packages/extraction-core/src/metrics.ts — single source of truth for API controller + extraction counters; no DI wiring can desynchronize them"
    - "Cache hit/miss counters at ExtractionService CALL SITE (not inside ExtractionCacheService.read) so they increment even when the cache is mocked in e2e"
    - "setGlobalPrefix('v1', { exclude: ['metrics'] }) to mount /metrics unprefixed for Prometheus convention"
    - "APP_INTERCEPTOR for global HTTP request metrics within apps/api only"

key-files:
  created:
    - packages/extraction-core/src/metrics.ts
    - apps/api/src/app/metrics/metrics.controller.ts
    - apps/api/src/app/metrics/metrics.module.ts
    - apps/api/src/app/common/interceptors/metrics.interceptor.ts
    - apps/api/src/app/metrics.e2e-spec.ts
  modified:
    - packages/extraction-core/src/extraction.service.ts
    - packages/extraction-core/src/index.ts
    - apps/api/src/app/extraction/extraction.controller.ts
    - apps/api/src/app/app.module.ts
    - apps/api/src/main.ts
    - apps/api/package.json
    - packages/extraction-core/package.json

key-decisions:
  - "Module-level singleton Registry (not constructor-injected providers): worker DI also instantiates ExtractionService, so constructor-injected counter providers would fail to resolve in the worker context. Module-level identity guarantees the API MetricsController and extraction-core increments share ONE registry."
  - "Cache hit/miss counters at the ExtractionService call site, NOT inside ExtractionCacheService.read: the standard e2e harness overrides ExtractionCacheService with a no-op mock, so instrumentation inside the mock would never fire. Call-site instrumentation survives the mock."
  - "extraction_total incremented AFTER the if (!finalResult.fail) cache-write block so fail:true extractions ARE counted (the label carries fail: String(finalResult.fail)). Early-return cache hits bypass this by design (they have their own hit counter)."
  - "Worker-process increments land in the worker registry, which is intentionally NOT scraped by the API /metrics endpoint — accepted and documented (API-side counts cover all scraped flows)."

patterns-established:
  - "Module-level singleton Registry pattern for cross-module metrics sharing without DI coupling"
  - "Call-site instrumentation pattern: increment counters at the service call site, not inside the dependency, so mocked dependencies don't suppress the counter"

requirements-completed: []  # R012 declared by plans 07-01..07-06; shared-ID gate keeps it open until the LAST declaring plan finishes

coverage:
  - id: D1
    description: "GET /metrics (unprefixed, @Public()) returns Prometheus-format text containing all six metric families"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/metrics.e2e-spec.ts#Test A: GET /metrics returns 200 with all six metric families"
        status: pass
    human_judgment: false
  - id: D2
    description: "Extraction success/failure and cache hit/miss counted from real ExtractionService pipeline at call sites (survives cache mock)"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/metrics.e2e-spec.ts#Test B: counters increment after normalize + job enqueue"
        status: pass
    human_judgment: false
  - id: D3
    description: "Job enqueues counted (extraction_jobs_total{status='queued'}) at createJob site"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/metrics.e2e-spec.ts#Test B: extraction_jobs_total{status='queued'} incremented"
        status: pass
    human_judgment: false
  - id: D4
    description: "/metrics accessible without Authorization (proves @Public() + prefix exclusion)"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/metrics.e2e-spec.ts#Test C: GET /metrics returns 200 without Authorization"
        status: pass
    human_judgment: false
  - id: D5
    description: "Metrics confined to scope:app (prom-client not imported by scope:pure packages)"
    requirement: R012
    verification:
      - kind: other
        ref: "grep gate: no prom-client in packages/types, packages/measurements, packages/fit-engine, packages/extraction"
        status: pass
    human_judgment: false

duration: 10 min
completed: 2026-08-23
---

# Phase 7 Plan 04: Prometheus Metrics Summary

`/metrics` endpoint live — unprefixed, `@Public()`, returning Prometheus-format text with six metric families. Counters incremented at ExtractionService call sites (cache hit/miss, extraction_total) and ExtractionController.createJob (jobs queued). Module-level singleton Registry shared across all consumers.

## Accomplishments

- **MetricsController** (`metrics.controller.ts`): `@Controller('metrics')`, `@Public()`, returns `registry.metrics()` with `text/plain` content-type.
- **MetricsModule** (`metrics.module.ts`): registers MetricsController + MetricsInterceptor as APP_INTERCEPTOR.
- **MetricsInterceptor** (`metrics.interceptor.ts`): increments `http_requests_total` and observes `http_request_duration_seconds` per request.
- **metrics.ts** (`packages/extraction-core/src/metrics.ts`): module-level singleton Registry + `collectDefaultMetrics` + all six counter families.
- **ExtractionService** instrumentation: cache hit/miss counters at the call site (not inside ExtractionCacheService); `extraction_total` after the cache-write block (counts fail:true).
- **ExtractionController** instrumentation: `extraction_jobs_total{status="queued"}` after successful enqueue.
- **main.ts**: `setGlobalPrefix('v1', { exclude: ['metrics'] })`.
- **e2e gate** (`metrics.e2e-spec.ts`): 3 tests — metric surface, counter increment, unauthenticated access.

## Deviations from Plan

None — plan executed exactly as written.

## Authentication Gates

None encountered.

## Issues Encountered

None.

## Self-Check: PASSED

- Key files verified on disk: metrics.ts, metrics.controller.ts, metrics.module.ts, metrics.interceptor.ts exist; extraction.service.ts + extraction.controller.ts instrumented.
- Commits: 4e862ec (Task 1), 32eba1f (Task 2).
- Verification: typecheck ✓, e2e 3/3 ✓, grep gate (no prom-client in scope:pure) ✓.

## Next Phase Readiness

Ready for 07-05 (reprocess escape hatch + health — reuses extraction_jobs_total counter and the fail-open Redis pattern from 07-02).
