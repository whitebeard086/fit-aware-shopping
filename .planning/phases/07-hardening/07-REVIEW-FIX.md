---
phase: 07-hardening
fixed_at: 2026-08-25T19:15:00Z
review_path: .planning/phases/07-hardening/07-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 07: Code Review Fix Report

**Fixed at:** 2026-08-25T19:15:00Z
**Source review:** .planning/phases/07-hardening/07-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 9 (3 critical + 6 warning)
- Fixed: 9
- Skipped: 0

## Fixed Issues

### CR-01: Health controller Redis ping creates unhandled promise rejection

**Files modified:** `apps/api/src/app/health/health.controller.ts`
**Commit:** 2e90bbc
**Applied fix:** Extracted `this.redis.ping()` into a named `pingPromise` variable and attached `void pingPromise.catch(() => {})` before passing it to `Promise.race`. This prevents unhandled promise rejection if the timeout wins the race and the ping later rejects (same pattern as `AuthSecurityService`).

### CR-02: RedisMappingService missing error event listener

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** 5d2814c
**Applied fix:** Added `this.client.on('error', ...)` listener in the constructor to prevent unhandled `error` events from crashing the Node.js process. The listener logs a warning but does not throw, since mapping failures are non-fatal (GET /jobs/:id falls back to 404).

### CR-03: RedisMappingService uses `maxRetriesPerRequest: null` without timeout

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** 5d2814c
**Applied fix:** Replaced `maxRetriesPerRequest: null` with `enableOfflineQueue: false`, `lazyConnect: true`, `connectTimeout: 2000`, and a bounded `retryStrategy`. Added a `withTimeout` wrapper (same pattern as `AuthSecurityService`) that races each Redis command against a 2-second timer with loser-promise no-op catch. Both `setJobProductKey` and `getJobProductKey` now use try/catch with the timeout wrapper — failures degrade to cache miss (404) instead of hanging indefinitely.

### WR-01: Duplicate ErrorCodes definitions across packages

**Files modified:** `apps/api/src/app/common/errors/error-codes.ts`, `packages/extraction-core/src/common/errors/error-codes.ts`
**Commit:** bc64db9
**Applied fix:** Consolidated into a single source of truth. Added the 3 missing codes (`RATE_LIMITED`, `TOKEN_REVOKED`, `JOB_NOT_FOUND`) to `packages/extraction-core/src/common/errors/error-codes.ts`. Changed `apps/api/src/app/common/errors/error-codes.ts` to re-export from `@fit/extraction-core` instead of defining its own copy.

### WR-02: `computeConfidence` returns 1 for empty non-fail results

**Files modified:** `packages/extraction-core/src/extraction.service.ts`
**Commit:** 2032e07
**Applied fix:** Changed `if (total === 0) return result.fail ? 0 : 1` to `if (total === 0) return 0`. No measurements means no confidence, regardless of fail status. This is a logic bug fix — requires human verification that the semantic change is correct.

### WR-03: `isPrivateOrReservedIp` missing RFC 5737 TEST-NET ranges

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** 91585be
**Applied fix:** Added three missing IP ranges to the SSRF blocklist:
- `198.51.100.0/24` (TEST-NET-2, RFC 5737)
- `203.0.113.0/24` (TEST-NET-3, RFC 5737)
- `224.0.0.0/4` (multicast, 224-239.x.x.x)

### WR-04: RedisMappingService missing `OnModuleDestroy`

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** 5d2814c
**Applied fix:** Added `implements OnModuleDestroy` to the class declaration and implemented `onModuleDestroy()` method that calls `this.client.disconnect()`. This prevents the Node.js process from hanging on shutdown waiting for the Redis connection to close.

### WR-05: `isExtractionResultDto` type guard is too loose

**Files modified:** `packages/extraction-core/src/extraction-cache.service.ts`
**Commit:** 7b5d4af
**Applied fix:** Strengthened the runtime type guard to also validate `diagnostics` (must be an array) and `extraction` (must be an object). Corrupted cache rows that lack these required fields will now correctly return `false` (cache miss) instead of passing validation and causing downstream `TypeError`.

### WR-06: `fail-closed.spec.ts` afterAll doesn't use try/finally

**Files modified:** `apps/api/src/app/extraction/fail-closed.spec.ts`
**Commit:** d2efe88
**Applied fix:** Wrapped `app.close()` in a try/finally block so that `GEMINI_API_KEY` is always restored to `process.env`, even if `app.close()` throws. Also added the `else delete process.env.GEMINI_API_KEY` branch to handle the case where the key was originally undefined.

## Skipped Issues

None — all findings were successfully fixed.

---

_Fixed: 2026-08-25T19:15:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
