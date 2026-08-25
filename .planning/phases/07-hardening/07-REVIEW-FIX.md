---
phase: 07-hardening
fixed_at: 2026-08-25T19:00:00Z
review_path: .planning/phases/07-hardening/07-REVIEW.md
iteration: 2
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 07: Code Review Fix Report

**Fixed at:** 2026-08-25T19:00:00Z
**Source review:** .planning/phases/07-hardening/07-REVIEW.md
**Iteration:** 2

**Summary:**
- Findings in scope: 9 (3 critical + 6 warnings)
- Fixed: 9
- Skipped: 0

All findings were already fixed in iteration 1. This iteration verified that all fixes remain in place.

## Fixed Issues

### CR-01: Health controller Redis ping creates unhandled promise rejection

**Files modified:** `apps/api/src/app/health/health.controller.ts`
**Commit:** `2e90bbc`
**Applied fix:** Added `void pingPromise.catch(() => {})` no-op catch to prevent unhandled rejection when timeout wins the race (lines 54-56).

### CR-02: RedisMappingService missing error event listener

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** `5d2814c`
**Applied fix:** Added `this.client.on('error', ...)` listener in constructor to prevent process crash on Redis connection errors (lines 24-28).

### CR-03: RedisMappingService commands hang indefinitely

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** `5d2814c`
**Applied fix:** Replaced `maxRetriesPerRequest: null` with `enableOfflineQueue: false`, `lazyConnect: true`, `connectTimeout: 2000`, and `retryStrategy`. Added `withTimeout` wrapper for all Redis commands (lines 17-48).

### WR-01: Duplicate ErrorCodes definitions

**Files modified:** `packages/extraction-core/src/common/errors/error-codes.ts`, `apps/api/src/app/common/errors/error-codes.ts`
**Commit:** `bc64db9`
**Applied fix:** Consolidated error codes into extraction-core as single source of truth. API re-exports from extraction-core.

### WR-02: `computeConfidence` returns 1 for empty results

**Files modified:** `packages/extraction-core/src/extraction.service.ts`
**Commit:** `2032e07`
**Applied fix:** Changed `if (total === 0) return 1` to `if (total === 0) return 0` — no measurements means no confidence (line 246).

### WR-03: SSRF IP blocklist missing TEST-NET ranges

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** `91585be`
**Applied fix:** Added `198.51.100.0/24` (TEST-NET-2), `203.0.113.0/24` (TEST-NET-3), and `224.0.0.0/4` (multicast) to `isPrivateOrReservedIp` (lines 53-58).

### WR-04: RedisMappingService missing `OnModuleDestroy`

**Files modified:** `packages/extraction-core/src/redis-mapping.service.ts`
**Commit:** `5d2814c`
**Applied fix:** Added `implements OnModuleDestroy` and `onModuleDestroy()` method calling `this.client.disconnect()` (lines 13, 31-33).

### WR-05: `isExtractionResultDto` type guard too loose

**Files modified:** `packages/extraction-core/src/extraction-cache.service.ts`
**Commit:** `7b5d4af`
**Applied fix:** Extended type guard to validate `diagnostics` (array) and `extraction` (object) fields in addition to `sizes` and `fail` (lines 12-25).

### WR-06: `fail-closed.spec.ts` afterAll missing try/finally

**Files modified:** `apps/api/src/app/extraction/fail-closed.spec.ts`
**Commit:** `d2efe88`
**Applied fix:** Wrapped `app.close()` in try/finally to ensure `GEMINI_API_KEY` is always restored even if close throws (lines 169-176).

## Skipped Issues

None — all findings were successfully fixed.

---

_Fixed: 2026-08-25T19:00:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 2_
