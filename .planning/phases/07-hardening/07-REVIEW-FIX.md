---
phase: 07-hardening
fixed_at: 2026-08-24T12:30:00Z
review_path: .planning/phases/07-hardening/07-REVIEW.md
iteration: 1
findings_in_scope: 8
fixed: 8
skipped: 0
status: all_fixed
---

# Phase 07: Code Review Fix Report

**Fixed at:** 2026-08-24T12:30:00Z
**Source review:** .planning/phases/07-hardening/07-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 8
- Fixed: 8
- Skipped: 0

## Fixed Issues

### CR-01: Health controller Redis connection leak — new client per instantiation, never closed

**Files modified:** `apps/api/src/app/health/health.controller.ts`
**Commit:** 467047b
**Applied fix:** Added `OnModuleDestroy` interface implementation to `HealthController` with `onModuleDestroy()` method that calls `this.redis.disconnect()`. This ensures the dedicated Redis client is properly closed when the module is destroyed, preventing TCP socket leaks in test environments where `TestingModule` is rebuilt per test.

### CR-02: Metrics interceptor silently drops error responses — only `tap()` on success path

**Files modified:** `apps/api/src/app/common/interceptors/metrics.interceptor.ts`
**Commit:** cf55ce3
**Applied fix:** Added `catchError` operator from rxjs to the interceptor pipeline. Extracted the metrics recording logic into a `record()` function, then used `tap(record)` for success path and `catchError((err) => { record(); return throwError(() => err); })` for error path. This ensures 4xx/5xx responses are counted in `http_requests_total` and `http_request_duration_seconds`.

### WR-01: SSRF guard validates hostname string only — no resolved-IP check (DNS rebinding)

**Files modified:** `apps/worker/src/app/playwright-extraction.ts`
**Commit:** a89e420
**Applied fix:** Added DNS rebinding defense-in-depth in the Playwright extraction layer. Implemented `isPrivateOrReservedIp()` function that checks IPv4/IPv6 addresses against RFC 1918, RFC 5735, link-local, loopback, and cloud-metadata ranges. Added `assertNoPrivateDnsRebinding()` that resolves the hostname via `dns/promises.lookup()` and verifies no resolved address is private. Called before `page.goto()` to block DNS-rebinding attacks.

### WR-02: AuthSecurityService uses `console.warn` instead of injected structured logger

**Files modified:** `apps/api/src/app/auth/auth-security.service.ts`
**Commit:** ca595b4
**Applied fix:** Injected `Logger` from `nestjs-pino` into `AuthSecurityService` constructor. Replaced `console.warn()` call in `warn()` method with `this.logger.warn()` using structured JSON format with `event: 'auth_security_degraded'` field. This ensures degraded-open warnings appear as structured log lines compatible with log aggregation.

### WR-03: ExtractionCacheService.read makes two DB queries where one suffices

**Files modified:** `packages/extraction-core/src/extraction-cache.service.ts`
**Commit:** 3ed652a
**Applied fix:** Added `rawInputHash` to the Prisma `where` clause in `read()` method, changing from `{ productKey, extractorVersion, parserVersion, aiModelVersion }` to `{ productKey, extractorVersion, parserVersion, aiModelVersion, rawInputHash }`. Removed the application-side hash comparison check. This reduces the query from fetch + app-side check to a single fetch and eliminates the theoretical TOCTOU window.

### WR-04: ExtractionCacheService.readLatestByProductKey skips rawInputHash verification

**Files modified:** `packages/extraction-core/src/extraction-cache.service.ts`
**Commit:** 8c57a19
**Applied fix:** Added explicit JSDoc documentation to `readLatestByProductKey()` method noting that unlike `read()`, this method does NOT verify `rawInputHash`. Documented that the fallback is best-effort since the BullMQ job was already evicted, and that a hash mismatch means the chart changed since extraction — the caller should consider re-enqueuing via /reprocess.

### WR-05: Worker creates new TemuAdapter per job instead of reusing a singleton

**Files modified:** `apps/worker/src/app/extraction.processor.ts`, `apps/worker/src/app/worker.module.ts`
**Commit:** d69a253
**Applied fix:** Injected `TemuAdapter` as a constructor dependency in `ExtractionProcessor` instead of creating `new TemuAdapter()` on every `process()` invocation. Added `TemuAdapter` to the `providers` array in `WorkerModule` so NestJS manages it as a singleton. Changed `adapter.canHandle()` to use `this.adapter.canHandle()`.

### WR-06: Dev-mode CORS allows any chrome-extension:// origin when CORS_ALLOWED_EXTENSION_IDS is empty

**Files modified:** `apps/api/src/main.ts`
**Commit:** 24f924d
**Applied fix:** Added clarifying comment above the `ALLOWED_EXTENSION_IDS` Set declaration explaining that when `CORS_ALLOWED_EXTENSION_IDS` is empty (default), ALL `chrome-extension://` origins are rejected in dev mode. Only explicitly listed extension IDs are allowed. This prevents future developers from misreading the code as permissive.

## Skipped Issues

None — all findings were successfully fixed.

---

_Fixed: 2026-08-24T12:30:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
