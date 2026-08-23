---
phase: 07-hardening
plan: 01
subsystem: api
tags: [nestjs, throttler, rate-limiting, 429, jwt, e2e, vitest]

# Dependency graph
requires:
  - phase: 02-api
    provides: global AuthGuard (APP_GUARD) with @OptionalAuth() populating req.user.sub; AllExceptionsFilter envelope; ErrorCodes registry
  - phase: 04-real-marketplace-adapter
    provides: POST /v1/extraction/normalize route + RawProductData fixtures used by the e2e gate
  - phase: 05-ai-fallback
    provides: ExtractionCacheService override seam for hermetic e2e harnesses
  - phase: 06-async-extraction
    provides: POST /v1/extraction/jobs (BullMQ enqueue) route + Redis/Postgres availability-probe gating pattern in specs
provides:
  - ThrottlerModule.forRoot (20 req/60s) registered globally in AppModule
  - StructuredThrottlerGuard emitting structured 429 { code: 'RATE_LIMITED', retryAfter } via the AllExceptionsFilter envelope
  - Hybrid per-user(JWT sub)/per-IP getTracker keying mechanism (D-03) reusable by later plans (reprocess throttle 07-05)
  - ErrorCodes.RATE_LIMITED (used by auth lockout plan 07-02) and ErrorCodes.TOKEN_REVOKED (reserved for 07-02)
  - apps/api/src/app/throttler.e2e-spec.ts — R012 SC2 automated gate (structured 429 + hybrid keying)
affects: [07-02-auth-hardening (consumes RATE_LIMITED/TOKEN_REVOKED), 07-05-reprocess (extends guard surface to /reprocess by design), verify-work (R012 SC2 coverage)]

# Tech tracking
tech-stack:
  added: ["@nestjs/throttler@6.5.0"]
  patterns:
    - "Method-level @UseGuards(StructuredThrottlerGuard) AFTER global AuthGuard so getTracker reads req.user.sub"
    - "Structured 429 via throwThrottlingException override (@nestjs/throttler v6 API) instead of plain-string ThrottlerException"
    - "Per-test fresh TestingModule/app instances to isolate in-memory throttler buckets in e2e specs"
    - "Prisma SELECT 1 probe + describe.skipIf(!hasDb) for live-Postgres-gated e2e tests"

key-files:
  created:
    - apps/api/src/app/common/guards/structured-throttler.guard.ts
    - apps/api/src/app/throttler.e2e-spec.ts
  modified:
    - apps/api/src/app/app.module.ts
    - apps/api/src/app/extraction/extraction.controller.ts
    - apps/api/src/app/fit/fit.controller.ts
    - apps/api/src/app/common/errors/error-codes.ts
    - apps/api/package.json
    - pnpm-lock.yaml
    - pnpm-workspace.yaml
    - apps/api/src/app/extraction/jobs.e2e-spec.ts (gate repair)
    - apps/api/src/app/extraction/extraction.e2e-spec.ts (gate repair)
    - apps/api/src/app/extraction/fail-closed.spec.ts (gate repair)

key-decisions:
  - "Verified @nestjs/throttler v6 API against installed 6.5.0 source before implementing: override is throwThrottlingException(context, ThrottlerLimitDetail), NOT the plan-assumed throwThrottlerException(context, throttler); module-level getTracker receives (req, ctx)"
  - "retryAfter emitted as Math.ceil(ttl_ms/1000) integer seconds matching HTTP Retry-After semantics (review finding incorporated)"
  - "Hybrid keying kept in AppModule.getTracker reading req.user?.sub ?? req.ip ?? 'anon'; guards applied method-level so global AuthGuard runs first (Pitfall 1)"
  - "Test B proves distinct buckets in ONE test: anonymous bucket exhausts at #21, authenticated caller still gets 20 fresh sub-keyed requests then its own 429 at #21"

patterns-established:
  - "Structured 429 contract: { statusCode: 429, error: { code: 'RATE_LIMITED', message, retryAfter }, timestamp, path }"
  - "Fresh-app-per-test e2e isolation for anything holding in-memory state (throttler store lives inside each app instance)"

requirements-completed: []  # R012 declared by plans 07-01..07-06; shared-ID gate keeps it open until the LAST declaring plan finishes

coverage:
  - id: D1
    description: "Rate limiting wired to POST /v1/extraction/normalize, POST /v1/extraction/jobs, POST /v1/fit/evaluate via method-level StructuredThrottlerGuard + @Throttle(20/60s); excess traffic rejected with structured 429 code RATE_LIMITED (D-02)"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/throttler.e2e-spec.ts#requests 1..20 succeed; request 21 is the FIRST 429 with code RATE_LIMITED and integer-seconds retryAfter ≤ 60 (budget boundary)"
        status: pass
      - kind: other
        ref: "npx nx run api:typecheck && npx nx run api:lint"
        status: pass
    human_judgment: false
  - id: D2
    description: "Budget boundary exactness: request N (=20) succeeds and request N+1 is the first structured 429, with integer-seconds retryAfter ≤ 60 (R012 boundary resolution)"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/throttler.e2e-spec.ts#requests 1..20 succeed; request 21 is the FIRST 429 with code RATE_LIMITED and integer-seconds retryAfter ≤ 60 (budget boundary)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Hybrid keying (D-03): anonymous callers share the per-IP bucket; authenticated callers key a DISTINCT bucket by JWT subject (register/login on live Postgres)"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/throttler.e2e-spec.ts#the anonymous (IP) bucket exhausts at request 21 while an authenticated caller keys a DISTINCT bucket by JWT sub"
        status: pass
    human_judgment: false
  - id: D4
    description: "Legit traffic not blocked: single under-limit call succeeds with 200 fail:false in its own fresh bucket"
    requirement: R012
    verification:
      - kind: e2e
        ref: "apps/api/src/app/throttler.e2e-spec.ts#legit traffic is NOT blocked: a single call under the limit returns 200 fail:false in its own fresh bucket"
        status: pass
    human_judgment: false

# Metrics
duration: 93min
completed: 2026-08-23
status: complete
---

# Phase 7 Plan 1: Hardening Tracer — Rate Limiting Summary

**@nestjs/throttler rate limiting on the 3 expensive endpoints with a structured `429 { code: 'RATE_LIMITED', retryAfter }` and hybrid JWT-sub/IP keying, proven end-to-end by a fresh-bucket-per-test e2e gate.**

## Performance

- **Duration:** 93 min
- **Started:** 2026-08-23T14:10:07Z
- **Completed:** 2026-08-23T15:43:12Z
- **Tasks:** 2 (tracer + e2e gate)
- **Files modified:** 12 (2 created, 10 modified)

## Accomplishments

- `ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 20 }] })` registered globally in AppModule with hybrid `getTracker` (`req.user?.sub ?? req.ip ?? 'anon'` — D-03).
- New `StructuredThrottlerGuard` overrides `throwThrottlingException` (verified against installed @nestjs/throttler 6.5.0 source) to throw `HttpException({ code, message, retryAfter /* seconds */ }, 429)` so the existing `AllExceptionsFilter` envelope carries the machine-readable code.
- Method-level `@UseGuards(StructuredThrottlerGuard)` + `@Throttle({ default: { limit: 20, ttl: 60_000 } })` applied exactly to `ExtractionController.normalize`, `ExtractionController.createJob`, and `FitController.evaluate`; route bodies untouched (`@OptionalAuth()` + `@HttpCode(200)` preserved byte-for-byte).
- `ErrorCodes.RATE_LIMITED` added (shared with the 07-02 lockout plan) and `TOKEN_REVOKED` reserved; all pre-existing codes intact.
- New `throttler.e2e-spec.ts`: budget-boundary test (1..20 OK → #21 first structured 429), legit-traffic test, and a live-Postgres-gated hybrid-keying test proving anonymous/IP and authenticated/sub buckets exhaust independently. All 3 pass with the FIT test DB reachable; DB-dependent test skips cleanly otherwise.

## Task Commits

Each task was committed atomically:

1. **Task 1 (Tracer): Throttler module + structured 429 on the 3 expensive endpoints** - `9050652` (feat)
2. **Task 2: throttler.e2e-spec.ts — structured 429 + hybrid keying gate** - `45dbe3a` (test)
3. **Gate restoration (deviation work, see Deviations)** - `f2bf2be` (fix)

## Files Created/Modified

- `apps/api/src/app/common/guards/structured-throttler.guard.ts` - new guard emitting the structured 429 (D-02/T-07-01-03)
- `apps/api/src/app/throttler.e2e-spec.ts` - new R012 SC2 e2e gate (boundary + keying + legit traffic)
- `apps/api/src/app/app.module.ts` - ThrottlerModule.forRoot + hybrid getTracker
- `apps/api/src/app/extraction/extraction.controller.ts` - guards/throttle on normalize + jobs; Queue type import corrected to bullmq; fail-loud jobId guard
- `apps/api/src/app/fit/fit.controller.ts` - guard/throttle on evaluate
- `apps/api/src/app/common/errors/error-codes.ts` - RATE_LIMITED + TOKEN_REVOKED
- `apps/api/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` - @nestjs/throttler@6.5.0 (+ sharp allowBuilds pinned true after pnpm placeholder injection)
- `apps/api/src/app/extraction/jobs.e2e-spec.ts`, `extraction.e2e-spec.ts`, `fail-closed.spec.ts` - pre-existing lint/typecheck gate repairs (see Deviations)

## Decisions Made

- **Verified the library API from the installed package instead of trusting the plan sketch.** The assumed `throwThrottlerException(context, throttler)` does not exist in v6.5.0; the real override is `throwThrottlingException(context, ThrottlerLimitDetail)` with `ttl` in ms on the detail object, and module-level `getTracker` receives `(req, ctx)`. Implementation follows the verified API while preserving the plan's intent exactly.
- **One-test proof of hybrid keying:** Test B exhausts the anonymous IP bucket first, then shows an authenticated caller gets 20 FRESH sub-keyed successes before its own 429 — IP-only keying would 429 at call #1, so this assertion fails loudly if Pitfall 1 ever regresses.
- **pnpm-workspace.yaml `sharp` allowBuilds entry set to true**, matching the repo's legacy `onlyBuiltDependencies` choice, replacing pnpm's invalid injected placeholder.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan's assumed throttler API did not exist in v6.5.0**
- **Found during:** Task 1
- **Issue:** `throwThrottlerException(context, throttler)` (plan/PATTERNS §5) is not a member of ThrottlerGuard 6.5.0; implementing it verbatim would silently inherit the default plain-string exception.
- **Fix:** Overrode the real `throwThrottlingException(context, ThrottlerLimitDetail)`; `getTracker` implemented with the verified `(req, ctx)` signature.
- **Files modified:** apps/api/src/app/common/guards/structured-throttler.guard.ts, apps/api/src/app/app.module.ts
- **Verification:** typecheck passes; e2e asserts the structured body end-to-end
- **Committed in:** 9050652

**2. [Rule 3 - Blocking] api:lint and api:typecheck were RED at HEAD (pre-existing, phases 05/06 origin)**
- **Found during:** Task 1 verification
- **Issue:** 4 eslint no-empty-function errors (extraction.e2e-spec.ts, fail-closed.spec.ts); TS2304 ×2 + TS6133 in jobs.e2e-spec.ts (`validJob` out of scope for the worker describe since phase 06); TS2305 non-existent `Queue` export imported from `@nestjs/bullmq` in extraction.controller.ts (task file). The plan's acceptance criteria require both gates green.
- **Fix:** Moved `validJob` to module scope; removed unused `lookup` import; corrected `Queue` import to `bullmq` (repo convention) and added a fail-loud guard for bullmq's `Job.id?: string`; comment-only bodies for empty functions. No behavior changes.
- **Files modified:** apps/api/src/app/extraction/jobs.e2e-spec.ts, extraction.e2e-spec.ts, fail-closed.spec.ts, extraction.controller.ts
- **Verification:** `api:lint` exit 0, `api:typecheck` exit 0; full details in `.planning/phases/07-hardening/deferred-items.md`
- **Committed in:** 9050652 + f2bf2be

**3. [Rule 3 - Blocking] Plan's verify command does not filter through the Nx executor**
- **Found during:** Task 2 verification
- **Issue:** `npx nx test api -- apps/api/src/app/throttler.e2e-spec.ts` runs the ENTIRE suite — the deprecated `@nx/vitest:test` executor does not forward positional file filters.
- **Fix:** Ran the equivalent direct invocation `npx vitest run src/app/throttler.e2e-spec.ts` (same vitest.config.mts, same file) as the gate; documented as tooling debt (optional future migration to `@nx/vitest` inferred targets).
- **Verification:** exit 0, 3 tests passed
- **Committed in:** 45dbe3a (commit message documents it)

**4. [Rule 3 - Blocking] pnpm install interrupted by shell harness left manifest/lockfile inconsistent**
- **Found during:** Task 1 install step
- **Issue:** First `pnpm add` was killed after updating pnpm-lock.yaml but before writing apps/api/package.json; the retry injected an invalid `sharp: set this to true or false` placeholder into pnpm-workspace.yaml.
- **Fix:** Re-ran the install to completion; replaced the placeholder with `sharp: true` (matches legacy onlyBuiltDependencies intent).
- **Files modified:** apps/api/package.json, pnpm-lock.yaml, pnpm-workspace.yaml
- **Verification:** dependency resolvable, import/typecheck green
- **Committed in:** 9050652

---

**Total deviations:** 4 auto-fixed (4× Rule 3 blocking; none architectural).
**Impact on plan:** All fixes were required to make the plan's own acceptance gates runnable and green; zero scope creep into product behavior. The tracer slice itself matches the plan exactly apart from the verified library-API naming.

## Issues Encountered

- Environment note: vitest's default `DATABASE_URL` points at `localhost:5432`, which currently hosts an unrelated project's Postgres; the FIT test DB is `localhost:5433/fit_test`. The hybrid-keying test correctly SKIPS under the default URL and PASSES when run with `DATABASE_URL=postgresql://fit:fit@localhost:5433/fit_test`. Recorded in deferred-items.md (#5) — CI/compose runners already supply correct values.

## Authentication Gates

None encountered.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Ready for plan 07-02: `ErrorCodes.RATE_LIMITED` / `TOKEN_REVOKED` are in place and the structured-429 pattern is established for the lockout service.
- Plans 07-04/07-05 can reuse the StructuredThrottlerGuard (07-05 extends the guard surface to `/reprocess` by design — downstream greps should treat that as expected extension, not drift).
- Shared-ID note: R012 remains open until the last plan declaring it (07-06) produces its summary; shared-ID gate confirmed 0/1 ready at this point.
- Watch item: full `nx test api` suite currently has unrelated reds when run WITHOUT the fit_test DATABASE_URL or a running worker (DB/Redis-gated suites either skip by design or need infra). Wave merge should run the suite with compose services up.

---
*Phase: 07-hardening*
*Completed: 2026-08-23*
