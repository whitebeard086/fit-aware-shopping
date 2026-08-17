---
phase: 03-extension-fixture-demo
plan: 01
subsystem: api
tags: [api-client, fetch, cors, typed-http, vitest]

# Dependency graph
requires:
  - phase: 02-api
    provides: NestJS API with auth, fit-profiles, and fit endpoints
provides:
  - "@fit/api-client typed HTTP client package with methods for all 11 API endpoints"
  - "rawToStructured conversion bridging RawSizeRow[] to StructuredSizeRow[]"
  - "API CORS config accepting localhost:4200 for web app dev server"
affects: [03-extension-fixture-demo (plans 02, 04)]

# Tech tracking
tech-stack:
  added: ["@fit/api-client"]
  patterns: ["factory-pattern endpoint composition", "native-fetch with zero runtime HTTP deps", "rawToStructured type bridge"]

key-files:
  created:
    - packages/api-client/package.json
    - packages/api-client/project.json
    - packages/api-client/tsconfig.json
    - packages/api-client/tsconfig.lib.json
    - packages/api-client/tsconfig.spec.json
    - packages/api-client/vitest.config.mts
    - packages/api-client/src/index.ts
    - packages/api-client/src/client.ts
    - packages/api-client/src/errors.ts
    - packages/api-client/src/types.ts
    - packages/api-client/src/auth.ts
    - packages/api-client/src/fit-profiles.ts
    - packages/api-client/src/fit.ts
    - packages/api-client/src/convert.ts
    - packages/api-client/src/__tests__/client.test.ts
    - packages/api-client/src/__tests__/convert.test.ts
  modified:
    - apps/api/src/main.ts

key-decisions:
  - "Native fetch with zero runtime HTTP deps — no @tanstack/react-query in api-client (consumer-side concern)"
  - "Factory pattern: endpoint modules receive internal request function, composed via spread in createApiClient"
  - "rawToStructured always called in evaluate() — ensures wire format matches StructuredSizeRowDto[] regardless of input type"
  - "deleteProfile returns FitProfile (not void) — API returns 200 with deleted row"

patterns-established:
  - "Endpoint module factory pattern: each module exports createXxxEndpoints(request) returning typed methods"
  - "Type bridge pattern: rawToStructured converts DOM extraction output to API wire format"

requirements-completed: [R005, R007]

coverage:
  - id: D1
    description: "@fit/api-client package with typed methods for all 11 API endpoints"
    requirement: R005
    verification:
      - kind: unit
        ref: "packages/api-client/src/__tests__/client.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "rawToStructured conversion from RawSizeRow[] to StructuredSizeRow[]"
    requirement: R005
    verification:
      - kind: unit
        ref: "packages/api-client/src/__tests__/convert.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "API CORS config accepts localhost:4200 for web app dev server"
    requirement: R007
    verification:
      - kind: manual_procedural
        ref: "apps/api/src/main.ts corsOrigins function includes http://localhost:4200"
        status: pass
    human_judgment: true
    rationale: "CORS behavior requires running server + browser cross-origin request to verify"

# Metrics
duration: 19min
completed: 2026-08-17
status: complete
---

# Phase 03 Plan 01: api-client + CORS Summary

**Typed HTTP client package with factory-composed endpoint modules, rawToStructured type bridge, and CORS update for web app dev server**

## Performance

- **Duration:** 19 min
- **Started:** 2026-08-17T18:49:14Z
- **Completed:** 2026-08-17T19:09:04Z
- **Tasks:** 2
- **Files modified:** 17

## Accomplishments
- Created `@fit/api-client` package with typed methods for all 11 Phase 2 API endpoints (3 auth + 5 profile + 1 evaluate + refresh)
- Implemented `rawToStructured` conversion bridging DOM extraction output (RawSizeRow[]) to API wire format (StructuredSizeRow[])
- Updated API CORS config to accept `http://localhost:4200` for the Next.js web app dev server
- 19 unit tests passing (6 conversion + 13 client endpoint tests)

## Task Commits

Each task was committed atomically:

1. **Task 1: api-client package scaffold, core fetch wrapper, and rawToStructured conversion** - `4edd8e3` (feat)
2. **Task 2: api-client endpoint methods, tests, and API CORS update** - `8b95631` (feat)

## Files Created/Modified
- `packages/api-client/package.json` - @fit/api-client package with @fit/types + @fit/measurements deps, NO react-query
- `packages/api-client/project.json` - Nx project configuration
- `packages/api-client/tsconfig.json` - TypeScript project references
- `packages/api-client/tsconfig.lib.json` - Library build config
- `packages/api-client/tsconfig.spec.json` - Test config
- `packages/api-client/vitest.config.mts` - Vitest config with resolve aliases
- `packages/api-client/src/index.ts` - Barrel exports
- `packages/api-client/src/client.ts` - createApiClient factory with auth header injection, error parsing, endpoint composition
- `packages/api-client/src/errors.ts` - ApiError class + API_ERROR_CODES const
- `packages/api-client/src/types.ts` - Re-exports + API-specific types (AuthTokens, EvaluateInput, etc.)
- `packages/api-client/src/auth.ts` - register, login, refresh endpoint methods
- `packages/api-client/src/fit-profiles.ts` - CRUD endpoint methods (deleteProfile returns FitProfile)
- `packages/api-client/src/fit.ts` - evaluate method with rawToStructured conversion
- `packages/api-client/src/convert.ts` - rawToStructured conversion function
- `packages/api-client/src/__tests__/client.test.ts` - 13 endpoint unit tests with mocked fetch
- `packages/api-client/src/__tests__/convert.test.ts` - 6 conversion unit tests
- `apps/api/src/main.ts` - CORS update: added http://localhost:4200 to dev allowed set

## Decisions Made
- **Native fetch only** — no @tanstack/react-query in the api-client package. React-query is a consumer-side concern used by the extension and web app, not by the shared HTTP client.
- **Factory pattern for endpoint modules** — each module exports `createXxxEndpoints(request)` receiving the internal request function, composed via spread in `createApiClient`. Clean separation of concerns.
- **Always convert in evaluate()** — the evaluate method always calls `rawToStructured` on the sizes input, ensuring the wire format matches `StructuredSizeRowDto[]` regardless of whether the caller passes `RawSizeRow[]` or `StructuredSizeRow[]`.
- **deleteProfile returns FitProfile** — the API returns 200 with the deleted row (not 204 void), so the client method returns `Promise<FitProfile>`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed 3 failing test assertions**
- **Found during:** Task 2 (client test verification)
- **Issue:** Three test assertions were incorrect: (a) listProfiles test expected `method: 'GET'` but the request function doesn't set method for GET calls, (b) evaluate test expected `minUnit` property on JSON-serialized undefined values (JSON.stringify drops undefined), (c) 401 test called listProfiles twice consuming two mock responses
- **Fix:** (a) Removed `method: 'GET'` assertion, checking headers only, (b) Changed test to use min/max values so minUnit/maxUnit are set and present in JSON, (c) Restructured to single call with try/catch
- **Files modified:** packages/api-client/src/__tests__/client.test.ts
- **Verification:** All 19 tests pass
- **Committed in:** 8b95631 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - bug in test assertions)
**Impact on plan:** Test fix was necessary for correctness. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `@fit/api-client` package is ready for consumption by the extension (Plan 02) and web app (Plan 04)
- Both consumers can import from `@fit/api-client` via the existing `@fit/*` tsconfig path alias
- API CORS accepts localhost:4200, unblocking the Next.js web app dev server
- The `rawToStructured` conversion bridges the type gap between DOM extraction output and the API's evaluate input contract

---
*Phase: 03-extension-fixture-demo*
*Completed: 2026-08-17*

## Self-Check: PASSED

- All 11 key files verified on disk
- Both task commits confirmed in git log (4edd8e3, 8b95631)
- All 19 tests pass (6 conversion + 13 client)
- API lint passes with CORS update
