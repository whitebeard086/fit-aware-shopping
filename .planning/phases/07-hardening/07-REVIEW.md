---
phase: 07-hardening
reviewed: 2026-08-24T12:00:00Z
depth: standard
files_reviewed: 38
files_reviewed_list:
  - apps/api/package.json
  - apps/api/src/app/app.module.ts
  - apps/api/src/app/auth/auth.controller.ts
  - apps/api/src/app/auth/auth.module.ts
  - apps/api/src/app/auth/auth.service.ts
  - apps/api/src/app/auth/auth-security.service.ts
  - apps/api/src/app/auth/auth-security.spec.ts
  - apps/api/src/app/auth/auth.guard.ts
  - apps/api/src/app/common/errors/error-codes.ts
  - apps/api/src/app/common/filters/all-exceptions.filter.ts
  - apps/api/src/app/common/guards/structured-throttler.guard.ts
  - apps/api/src/app/common/interceptors/metrics.interceptor.ts
  - apps/api/src/app/extraction/extraction.controller.ts
  - apps/api/src/app/extraction/extraction.e2e-spec.ts
  - apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts
  - apps/api/src/app/extraction/fail-closed.spec.ts
  - apps/api/src/app/extraction/jobs.e2e-spec.ts
  - apps/api/src/app/extraction/reprocess.e2e-spec.ts
  - apps/api/src/app/fit/fit.controller.ts
  - apps/api/src/app/health/health.controller.ts
  - apps/api/src/app/metrics.e2e-spec.ts
  - apps/api/src/app/metrics/metrics.controller.ts
  - apps/api/src/app/metrics/metrics.module.ts
  - apps/api/src/app/throttler.e2e-spec.ts
  - apps/api/src/app/v1-done.e2e-spec.ts
  - apps/api/src/main.ts
  - apps/worker/package.json
  - apps/worker/src/app/extraction.processor.ts
  - apps/worker/src/app/playwright-extraction.ts
  - apps/worker/src/app/worker.module.ts
  - apps/worker/src/main.ts
  - docs/EXTRACTOR_VERSIONING.md
  - docs/V1_DONE_MANUAL_CHECKLIST.md
  - packages/extraction-core/package.json
  - packages/extraction-core/src/dto/reprocess.dto.ts
  - packages/extraction-core/src/extraction.service.ts
  - packages/extraction-core/src/extraction-cache.service.ts
  - packages/extraction-core/src/index.ts
  - packages/extraction-core/src/jobs.dto.ts
  - packages/extraction-core/src/metrics.ts
findings:
  critical: 2
  warning: 6
  info: 0
  total: 8
status: issues_found
---

# Phase 07: Code Review Report

**Reviewed:** 2026-08-24T12:00:00Z
**Depth:** standard
**Files Reviewed:** 38
**Status:** issues_found

## Summary

Reviewed the Phase 07 hardening codebase covering auth security (lockout + refresh-token denylist), rate limiting (structured throttler + hybrid keying), Prometheus metrics, SSRF guards, health probes, and the extraction pipeline. The architecture is well-documented with clear design decisions annotated throughout. Two critical issues were found: a Redis connection leak in the health controller and a metrics interceptor that silently drops error-response instrumentation. Six warnings cover SSRF DNS-rebinding gaps, logging inconsistency, cache query inefficiency, and missing hash validation on a fallback path.

## Critical Issues

### CR-01: Health controller Redis connection leak — new client per instantiation, never closed

**File:** `apps/api/src/app/health/health.controller.ts:23-34`
**Issue:** `HealthController` creates a dedicated `Redis` client in its constructor (`this.redis = new Redis(...)`). NestJS controllers are singletons in production, so this is one client per app — acceptable. **But** the client is never disconnected: there is no `onModuleDestroy()` / `@OnModuleDestroy()` hook, and the `check()` method does not close it. If the controller is ever re-instantiated (e.g., in tests where `beforeEach` builds a fresh `TestingModule`), each instantiation leaks a TCP socket. The e2e suites (`reprocess.e2e-spec.ts`, `metrics.e2e-spec.ts`, `throttler.e2e-spec.ts`) build multiple app instances, each creating a leaked Redis connection that is never cleaned up.

**Fix:**
```typescript
import { OnModuleDestroy } from '@nestjs/common';

@Controller('health')
export class HealthController implements OnModuleDestroy {
  // ...existing code...

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
```

### CR-02: Metrics interceptor silently drops error responses — only `tap()` on success path

**File:** `apps/api/src/app/common/interceptors/metrics.interceptor.ts:20-29`
**Issue:** The `MetricsInterceptor` uses `tap()` inside `next.handle().pipe(tap(...))`. The `tap` operator only fires when the Observable emits a value (successful response). When the handler throws an exception, NestJS short-circuits the Observable — `tap` never fires, so error responses (4xx, 5xx) are never counted in `http_requests_total` or `http_request_duration_seconds`. This means the Prometheus metrics undercount total traffic and hide error spikes. The `catchError` operator is needed to instrument failures.

**Fix:**
```typescript
import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { httpRequestsTotal, httpRequestDurationSeconds } from '@fit/extraction-core';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const start = Date.now();

    const record = () => {
      const duration = (Date.now() - start) / 1000;
      const route = (req.route?.path as string) ?? req.url ?? 'unknown';
      const method = (req.method as string) ?? 'unknown';
      const status = String(res.statusCode ?? 200);
      httpRequestsTotal.inc({ method, route, status });
      httpRequestDurationSeconds.observe({ method, route, status }, duration);
    };

    return next.handle().pipe(
      tap(record),
      catchError((err) => { record(); return throwError(() => err); }),
    );
  }
}
```

## Warnings

### WR-01: SSRF guard validates hostname string only — no resolved-IP check (DNS rebinding)

**File:** `packages/extraction-core/src/jobs.dto.ts:33-48`
**Issue:** The `IsAllowedMarketplaceUrlConstraint` correctly rejects raw IP addresses (`127.0.0.1`, `169.254.169.254`) because their hostnames don't end with `.temu.com`. However, the guard only checks the hostname **string** — it does not resolve DNS and verify the IP is not in a private/link-local/loopback range. An attacker who controls a `.temu.com` subdomain (e.g., via a compromised subdomain or DNS takeover) can point `evil.temu.com` at `127.0.0.1` via an A record. The guard accepts the URL because the hostname passes the suffix check, but Playwright navigates to the internal IP. The comment on line 43-44 claims to block "loopback, cloud-metadata 169.254.169.254, or internal hostnames" but the code only checks the hostname string, not the resolved address.

**Fix:** Add a resolved-IP check after the hostname suffix check. Since `class-validator` constraints are synchronous by default, the cleanest approach is to add the check in the Playwright extraction layer (`playwright-extraction.ts`) as defense-in-depth:
```typescript
// In playwright-extraction.ts, before page.goto():
import { lookup } from 'node:dns/promises';

const parsed = new URL(url);
const addresses = await lookup(parsed.hostname, { all: true });
for (const addr of addresses) {
  if (isPrivateOrReservedIp(addr.address)) {
    throw new Error(`SSRF blocked: ${parsed.hostname} resolves to private IP ${addr.address}`);
  }
}
```

### WR-02: AuthSecurityService uses `console.warn` instead of injected structured logger

**File:** `apps/api/src/app/auth/auth-security.service.ts:146-152`
**Issue:** The `warn()` method calls `console.warn()` directly, bypassing the pino-backed structured logger used everywhere else in the application. This means degraded-open warnings from auth security appear as unstructured text in stdout instead of JSON log lines, breaking log aggregation and the D-04 structured-logging invariant.

**Fix:** Inject `Logger` from `nestjs-pino` and use it:
```typescript
import { Logger } from 'nestjs-pino';

@Injectable()
export class AuthSecurityService {
  constructor(private readonly logger: Logger) {
    // ...existing Redis setup...
  }

  private warn(method: string, error: unknown): void {
    this.logger.warn(
      { event: 'auth_security_degraded', method, message: error instanceof Error ? error.message : String(error) },
      'auth security degraded open',
    );
  }
}
```

### WR-03: ExtractionCacheService.read makes two DB queries where one suffices

**File:** `packages/extraction-core/src/extraction-cache.service.ts:50-63`
**Issue:** `read()` first queries for the cache row by composite key, then checks `rawInputHash` in application code. The hash could be included in the Prisma `where` clause, reducing the query from a fetch + app-side check to a single fetch. This also eliminates a theoretical TOCTOU window where the row changes between the fetch and the hash check (though Prisma transactions make this unlikely in practice).

**Fix:**
```typescript
async read(
  productKey: string,
  extractorVersion: string,
  parserVersion: string,
  aiModelVersion: string,
  rawInputHash: string,
): Promise<ExtractionResultDto | null> {
  const row = await this.prisma.extractionCache.findFirst({
    where: { productKey, extractorVersion, parserVersion, aiModelVersion, rawInputHash },
  });
  if (!row) return null;
  return row.result as unknown as ExtractionResultDto;
}
```

### WR-04: ExtractionCacheService.readLatestByProductKey skips rawInputHash verification

**File:** `packages/extraction-core/src/extraction-cache.service.ts:102-109`
**Issue:** `readLatestByProductKey()` returns the newest cache row for a productKey without verifying `rawInputHash`. This is used as a fallback in `GET /v1/extraction/jobs/:id` when the BullMQ job is evicted. If the chart input changed between the original extraction and the fallback read, a stale result could be returned. The method is documented as returning only `fail:false` rows (D-11), but the hash-mismatch guarantee from `read()` is absent here.

**Fix:** This is an accepted trade-off per the design (the job eviction fallback is best-effort), but the JSDoc should explicitly document the limitation:
```typescript
/**
 * Recover the newest cached result for a productKey (R011 SC3 / D-03).
 *
 * NOTE: Unlike read(), this method does NOT verify rawInputHash. The fallback
 * is best-effort — the BullMQ job was already evicted, so the newest row is
 * the best available result. A hash mismatch means the chart changed since
 * extraction; the caller should consider re-enqueuing via /reprocess.
 */
```

### WR-05: Worker creates new TemuAdapter per job instead of reusing a singleton

**File:** `apps/worker/src/app/extraction.processor.ts:54`
**Issue:** `new TemuAdapter()` is called on every `process()` invocation. If `TemuAdapter` is stateless (likely), this is wasteful allocation. If it ever gains state, per-job instantiation could cause subtle bugs. The adapter should be injected as a NestJS provider for consistency with the rest of the DI graph.

**Fix:**
```typescript
// In extraction.processor.ts constructor:
constructor(
  private readonly extraction: ExtractionService,
  private readonly playwright: PlaywrightExtraction,
  private readonly redisMapping: RedisMappingService,
  private readonly logger: Logger,
  private readonly adapter: TemuAdapter, // inject instead of new
) { super(); }

// In worker.module.ts providers:
providers: [ExtractionProcessor, PlaywrightExtraction, TemuAdapter],
```

### WR-06: Dev-mode CORS allows any chrome-extension:// origin when CORS_ALLOWED_EXTENSION_IDS is empty

**File:** `apps/api/src/main.ts:20-22`
**Issue:** In development mode (`NODE_ENV !== 'production'`), if `CORS_ALLOWED_EXTENSION_IDS` env var is not set, `ALLOWED_EXTENSION_IDS` is an empty `Set`. The check `ALLOWED_EXTENSION_IDS.has(extId)` returns `false` for all extensions, so this is actually safe today. **However**, the code reads as if it's permissive — a future developer might add a wildcard check or misconfigure the env var. The intent should be made explicit with a comment.

**Fix:**
```typescript
// NOTE: When CORS_ALLOWED_EXTENSION_IDS is empty (default), ALL chrome-extension://
// origins are rejected in dev mode. Only explicitly listed extension IDs are allowed.
const ALLOWED_EXTENSION_IDS = new Set(
  (process.env.CORS_ALLOWED_EXTENSION_IDS ?? '').split(',').filter(Boolean),
);
```

---

_Reviewed: 2026-08-24T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
