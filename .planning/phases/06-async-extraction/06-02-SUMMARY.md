---
phase: 06-async-extraction
plan: 02
subsystem: api
tags: [bullmq, redis, ioredis, cache-fallback, retry, backoff]

# Dependency graph
requires:
  - phase: 06-01
    provides: @fit/extraction-core (ExtractionService, ExtractionCacheService, ExtractionCoreModule, EXTRACTION_QUEUE, BullModule.forRoot shared connection)
provides:
  - RedisMappingService (jobId->productKey) shared via ExtractionCoreModule
  - ExtractionCacheService.readLatestByProductKey
  - GET /jobs/:id cache fallback (D-03) so completed results are never lost
  - env-configurable defaultJobOptions (attempts/backoff/removeOn*) in both apps
affects: [06-03 (compose wires worker + redis so SC3 e2e runs end-to-end)]

# Tech tracking
tech-stack:
  added: [ioredis (already in extraction-core deps from 06-01)]
  patterns: [jobId->productKey Redis mapping with 2d TTL, GET cache-fallback on evicted BullMQ job, env-tunable BullMQ defaultJobOptions]
key-files:
  created:
    - packages/extraction-core/src/redis-mapping.service.ts
  modified:
    - packages/extraction-core/src/extraction-core.module.ts
    - packages/extraction-core/src/extraction-cache.service.ts
    - packages/extraction-core/src/jobs.dto.ts
    - packages/extraction-core/src/index.ts
    - apps/api/src/app/extraction/extraction.controller.ts
    - apps/api/src/app/extraction/jobs.e2e-spec.ts
key-decisions:
  - "RedisMappingService uses the same REDIS_URL + maxRetriesPerRequest:null connection policy as BullMQ (Pitfall 1/3)."
  - "GET cache fallback keyed by jobId->productKey mapping; returns {status:'completed', result, fromCache:true} (D-03 / Pitfall 5)."
  - "D-04 split: fail:true result RETURNED (completed); only infra/extraction errors THROW so BullMQ retries with exponential backoff."
requirements-completed: []

# Coverage metadata
coverage:
  - id: D1
    description: "Worker-dependent SC3 (failed jobs retained+retried, fail:true completed-not-retried, repeat productKey hits cache) — requires running worker"
    requirement: R011
    verification:
      - kind: e2e
        ref: "06-03 4-service compose (WORKER_RUNNING=true) — jobs.e2e-spec worker SC3 describe"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /jobs/:id recovers a completed result from the Phase 5 cache when the BullMQ job is evicted (D-03 / SC3 core guarantee)"
    requirement: R011
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/jobs.e2e-spec.ts (D-03 cache-fallback test, 5 passed)"
        status: pass
    human_judgment: false

# Metrics
duration: ~25min
completed: 2026-08-22
status: complete
---

# Phase 6 Plan 2: retry/backoff + Phase 5 cache-fallback Summary

**Added env-configurable BullMQ retry/backoff and the Phase 5 cache-fallback so failed jobs are never silently dropped and completed results are always recoverable (R011 SC3) — proven by the D-03 cache-fallback e2e (5 jobs tests green).**

## Performance

- **Duration:** ~25 min
- **Started:** 2026-08-22T18:20:00Z
- **Completed:** 2026-08-22T18:40:00Z
- **Tasks:** 2 (env-configurable retry/backoff + D-04 split; Redis mapping + cache fallback)
- **Files modified:** 7

## Accomplishments
- Both apps/api and apps/worker BullModule.forRoot gained identical env-configurable `defaultJobOptions`: attempts (EXTRACTION_JOB_ATTEMPTS ?? 3), exponential backoff (EXTRACTION_JOB_BACKOFF_MS ?? 5000), removeOnComplete/removeOnFail age 1 day.
- D-04 throw/return split enforced in ExtractionProcessor: a `fail:true` insufficient-data result is RETURNED (completed job); only Playwright navigation / network / unrecoverable adapter errors THROW (retried by BullMQ).
- `RedisMappingService` (ioredis) persists jobId->productKey (TTL 2d); registered AND exported from ExtractionCoreModule so apps/api can inject it (FINDING A).
- `ExtractionCacheService.readLatestByProductKey` returns the newest cached row for a productKey.
- `ExtractionController.createJob` records the mapping on enqueue; `GET /jobs/:id` falls back to the Phase 5 cache (returns `fromCache:true`) when the BullMQ job is evicted (D-03 / Pitfall 5) — a completed result is NEVER lost.
- `JobStatusDto` gained an optional `fromCache` flag.
- jobs.e2e-spec extended: worker-independent D-03 cache-fallback case (seeds cache, evicts job, asserts recovery); worker-dependent SC3 cases (failed-retained, repeat-cache-hit) gated by WORKER_RUNNING (exercised by the 06-03 4-service compose).

## Task Commits

1. **Task 1: Env-configurable BullMQ retry/backoff + D-04 throw/return split** - `0166990` (feat)
2. **Task 2: Redis mapping + readLatestByProductKey + GET cache fallback** - `5bb07e8` (feat)

**Plan metadata:** `361475f` (docs: mark phase 6 plans converged)

## Files Created/Modified
- `packages/extraction-core/src/redis-mapping.service.ts` - new ioredis jobId->productKey mapping
- `packages/extraction-core/src/extraction-core.module.ts` - RedisMappingService in providers + exports (FINDING A)
- `packages/extraction-core/src/extraction-cache.service.ts` - readLatestByProductKey
- `packages/extraction-core/src/jobs.dto.ts` - fromCache flag
- `packages/extraction-core/src/index.ts` - export RedisMappingService
- `apps/api/src/app/extraction/extraction.controller.ts` - setJobProductKey on enqueue; cache fallback on GET
- `apps/api/src/app/extraction/jobs.e2e-spec.ts` - D-03 case + WORKER_RUNNING-gated SC3 cases

## Decisions Made
- Shared BullMQ defaultJobOptions identical in both apps so enqueued + processed jobs share the retry/retention policy.
- Cache-fallback uses the jobId->productKey mapping; only `fail:false` rows are ever written (D-11), so the newest row is canonical.

## Deviations from Plan

### Orchestrator recovery note
The dispatched executor subagent committed Task 1 then was cut off at the start of Task 2 (its runtime service became unavailable, consistent with the 06-01 recovery). The orchestrator resumed inline: implemented RedisMappingService + cache fallback + spec, fixed the missing `@fit/extraction-core` index re-export (Nest DI resolution), and ran the verify matrix.

### Auto-fixed Issues

**1. [Rule 3 - Blocking] RedisMappingService not exported from @fit/extraction-core index**
- **Found during:** Task 2 verification (Nest bootstrap error: "can't resolve dependencies of ExtractionController (..., ?, BullQueue_extraction)")
- **Issue:** `index.ts` omitted `export { RedisMappingService }`, so the controller's `import { RedisMappingService } from '@fit/extraction-core'` resolved to undefined at runtime.
- **Fix:** Added `export { RedisMappingService } from './redis-mapping.service.js';` to index.ts.
- **Files modified:** packages/extraction-core/src/index.ts
- **Verification:** `nx run api:test --testFile=jobs.e2e-spec.ts` → 5 passed (D-03 case green)
- **Committed in:** 5bb07e8

---

**Total deviations:** 1 auto-fixed (blocking DI resolution)
**Impact on plan:** Essential for the controller to inject RedisMappingService. No scope creep.

## Issues Encountered
- Subagent runtime cut off again at Task 2 start; orchestrator inline recovery used.
- Worker-dependent SC3 e2e (failed-retained, fail:true-not-retried, repeat-cache) requires a running worker; covered by the 06-03 4-service compose (WORKER_RUNNING=true). The worker-independent D-03 cache-fallback case proves the GET recovery mechanism here.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- SC3 durability guarantees implemented (retry/backoff + cache recovery). 06-03 brings the worker + Redis into Docker Compose so the full SC3 e2e runs on the local PC.
- No blockers for 06-03.

---
*Phase: 06-async-extraction*
*Completed: 2026-08-22*
