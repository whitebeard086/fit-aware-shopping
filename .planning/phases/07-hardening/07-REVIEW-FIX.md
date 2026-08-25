---
phase: 07-hardening
fixed_at: 2026-08-25T12:00:00Z
review_path: .planning/phases/07-hardening/07-REVIEW.md
iteration: 2
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 07: Code Review Fix Report

**Fixed at:** 2026-08-25T12:00:00Z
**Source review:** .planning/phases/07-hardening/07-REVIEW.md
**Iteration:** 2

**Summary:**
- Findings in scope: 9 (3 critical + 6 warnings)
- Fixed: 9
- Skipped: 0

## Fixed Issues

### CR-01: AuthSecurityService Redis client never disconnected on module destroy

**Files modified:** `apps/api/src/app/auth/auth-security.service.ts`
**Commit:** f2a2b02
**Applied fix:** Added `OnModuleDestroy` interface implementation with `onModuleDestroy()` method that calls `this.client.disconnect()`. Also fixed WR-05 in the same file by replacing the silent error handler with a debug-level logger call.

### CR-02: PlaywrightExtraction creates TemuAdapter inline, bypassing DI

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** 70a4223
**Applied fix:** Injected `TemuAdapter` via constructor (`constructor(private readonly adapter: TemuAdapter) {}`) and replaced `new TemuAdapter()` with `this.adapter` in the `extract` method. This ensures the singleton registered in `WorkerModule` is used consistently.

### CR-03: Unsafe type assertion on Prisma JSON cache reads

**Files modified:** `packages/extraction-core/src/extraction-cache.service.ts`
**Commit:** 97e5ee7
**Applied fix:** Added `isExtractionResultDto()` runtime shape guard function that validates `sizes` is an array and `fail` is a boolean. Both `read()` and `readLatestByProductKey()` now use this guard — corrupted/mismatched JSON returns `null` (cache miss) instead of an unsafe cast.

### WR-01: SSRF DNS rebinding check has TOCTOU gap

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** 549863a
**Applied fix:** Documented the TOCTOU gap as an accepted risk in the `assertNoPrivateDnsRebinding` JSDoc. The URL allowlist (`*.temu.com`) is the primary defense; the DNS check is defense-in-depth.

### WR-02: isPrivateOrReservedIp missing CGNAT and reserved ranges

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** 549863a
**Applied fix:** Added four missing RFC-defined IP ranges to `isPrivateOrReservedIp()`:
- `100.64.0.0/10` (CGNAT — RFC 6598)
- `240.0.0.0/4` (Reserved for Future Use)
- `192.0.0.0/24` (IETF Protocol Assignments)
- `198.18.0.0/15` (benchmarking — RFC 2544)

### WR-03: StructuredThrottlerGuard retryAfter uses TTL window, not remaining time

**Files modified:** `apps/api/src/app/common/guards/structured-throttler.guard.ts`
**Commit:** d71b781
**Applied fix:** Added inline comment documenting the conservative behavior — the throttler v6 API does not expose per-key time-to-reset, so the full window is returned as an overestimate (safe for clients, technically imprecise).

### WR-04: MetricsInterceptor fallback to req.url creates high-cardinality labels

**Files modified:** `apps/api/src/app/common/interceptors/metrics.interceptor.ts`
**Commit:** 586d72e
**Applied fix:** Changed fallback from `req.url ?? 'unknown'` to `'unmatched'` — a fixed label that prevents unbounded Prometheus time series growth from dynamic URL segments.

### WR-05: AuthSecurityService Redis error handler swallows all errors silently

**Files modified:** `apps/api/src/app/auth/auth-security.service.ts`
**Commit:** f2a2b02 (combined with CR-01)
**Applied fix:** Replaced silent `this.client.on('error', () => {})` with a debug-level logger call that logs the error message with `event: 'auth_redis_connection_error'`. Maintains fail-open design while making Redis connectivity issues debuggable.

### WR-06: productKey truncated to 12 hex chars (48 bits)

**Files modified:** `apps/api/src/app/extraction/extraction.controller.ts`, `packages/extraction-core/src/extraction.service.ts`, `apps/worker/src/app/extraction.processor.ts`
**Commit:** 528a2ba
**Applied fix:** Increased `slice(0, 12)` to `slice(0, 16)` across all three files — 16 hex chars = 64 bits of entropy, pushing the birthday-paradox collision threshold from ~16.7M to ~4.3B distinct products.

---

_Fixed: 2026-08-25T12:00:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 2_
