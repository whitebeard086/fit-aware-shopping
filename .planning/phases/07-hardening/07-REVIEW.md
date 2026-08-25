---
phase: 07-hardening
reviewed: 2026-08-25T18:30:00Z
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
  - apps/api/src/app/auth/password-hasher.ts
  - apps/api/src/app/common/errors/error-codes.ts
  - apps/api/src/app/common/guards/structured-throttler.guard.ts
  - apps/api/src/app/common/interceptors/metrics.interceptor.ts
  - apps/api/src/app/common/filters/all-exceptions.filter.ts
  - apps/api/src/app/common/validation-pipe.ts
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
  - packages/extraction-core/src/redis-mapping.service.ts
  - packages/extraction-core/src/extraction-core.module.ts
  - packages/extraction-core/src/common/errors/error-codes.ts
findings:
  critical: 3
  warning: 6
  info: 2
  total: 11
status: issues_found
---

# Phase 07: Code Review Report

**Reviewed:** 2026-08-25T18:30:00Z
**Depth:** standard
**Files Reviewed:** 38
**Status:** issues_found

## Summary

Reviewed the hardening phase implementation covering auth security (lockout + denylist), rate limiting (structured throttler + hybrid keying), health/metrics endpoints, SSRF defense in Playwright extraction, and the extraction cache/service pipeline. The codebase demonstrates strong security awareness (fail-closed guards, bounded Redis timeouts, SSRF allowlists) but has three critical issues in the Redis integration layer that could cause process crashes or indefinite hangs in production.

## Critical Issues

### CR-01: Health controller Redis ping creates unhandled promise rejection

**File:** `apps/api/src/app/health/health.controller.ts:53-62`
**Issue:** The `Promise.race` between `this.redis.ping()` and a timeout does not attach a no-op catch to the losing promise. If the ping rejects after the timeout wins the race (e.g., slow Redis response), the rejection is unhandled. In Node.js ≥15, unhandled promise rejections crash the process by default. The `auth-security.service.ts` explicitly handles this exact pattern with `void p.catch(() => {})` (line 139), but the health controller omits it.
**Fix:**
```typescript
// In health.controller.ts check() method, replace lines 53-62:
const pingPromise = this.redis.ping();
void pingPromise.catch(() => {
  // loser-promise no-op catch — prevents unhandled rejection if timeout wins
});
await Promise.race([
  pingPromise,
  new Promise<never>((_, reject) => {
    const timer = setTimeout(
      () => reject(new Error('health-redis-timeout')),
      HEALTH_REDIS_TIMEOUT_MS,
    );
    timer.unref();
  }),
]);
```

### CR-02: RedisMappingService missing error event listener — process crash on Redis failure

**File:** `packages/extraction-core/src/redis-mapping.service.ts:16-21`
**Issue:** The Redis client is created without an `error` event listener. In Node.js, if an EventEmitter emits `error` with no listener, it throws as an unhandled exception, crashing the process. Compare with `AuthSecurityService` (line 45-50) and `HealthController` (line 31-33) which both attach `this.client.on('error', ...)`. A transient Redis connection error will crash the entire API process.
**Fix:**
```typescript
constructor() {
  this.client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
  this.client.on('error', (err) => {
    // Prevent unhandled error from crashing the process.
    // Mapping failures are non-fatal: GET /jobs/:id falls back to 404.
    console.warn('[RedisMappingService] redis connection error:', err.message);
  });
}
```

### CR-03: RedisMappingService uses `maxRetriesPerRequest: null` without timeout — commands hang indefinitely

**File:** `packages/extraction-core/src/redis-mapping.service.ts:18`
**Issue:** `maxRetriesPerRequest: null` causes commands to queue INDEFINITELY when Redis is disconnected (the exact anti-pattern documented in `AuthSecurityService` lines 24-30). If Redis goes down after initial connection, `setJobProductKey` in `ExtractionController.createJob` (line 90) will hang forever, blocking the HTTP response. The `AuthSecurityService` solves this with `enableOfflineQueue: false` + `withTimeout` wrapper; `RedisMappingService` has neither.
**Fix:**
```typescript
constructor() {
  this.client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
    enableReadyCheck: false,
    lazyConnect: true,
    connectTimeout: 2000,
    enableOfflineQueue: false,
    retryStrategy: (times) => (times > 2 ? null : Math.min(times * 250, 500)),
  });
  this.client.on('error', () => {
    // silent — mapping failures degrade to 404, never crash
  });
}

// Add timeout wrapper (same pattern as AuthSecurityService):
private withTimeout<T>(p: Promise<T>, ms = 2000): Promise<T> {
  void p.catch(() => {});
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      const timer = setTimeout(() => reject(new Error('redis-mapping timeout')), ms);
      timer.unref();
    }),
  ]);
}

async setJobProductKey(jobId: string, productKey: string): Promise<void> {
  try {
    await this.withTimeout(this.client.set(`extraction-job:${jobId}:pk`, productKey, 'EX', 172_800));
  } catch {
    // Non-fatal: cache fallback in GET /jobs/:id will miss, returning 404
  }
}

async getJobProductKey(jobId: string): Promise<string | null> {
  try {
    return await this.withTimeout(this.client.get(`extraction-job:${jobId}:pk`));
  } catch {
    return null;
  }
}
```

## Warnings

### WR-01: Duplicate ErrorCodes definitions across packages — divergence risk

**File:** `apps/api/src/app/common/errors/error-codes.ts` AND `packages/extraction-core/src/common/errors/error-codes.ts`
**Issue:** Two separate `ErrorCodes` objects exist with overlapping but divergent contents. The API version has 10 codes (including `RATE_LIMITED`, `TOKEN_REVOKED`, `JOB_NOT_FOUND`); the extraction-core version has only 7. The extraction-core `index.ts` exports its version, so any consumer importing `ErrorCodes` from `@fit/extraction-core` gets the reduced set. If a new code is added to one but not the other, runtime lookups will silently return `undefined`.
**Fix:** Consolidate into a single source of truth. Either:
1. Have extraction-core import from the API's error-codes (circular dependency risk), or
2. Move ALL error codes into extraction-core and have the API import from `@fit/extraction-core`, or
3. Create a shared `@fit/errors` package.

### WR-02: `computeConfidence` returns 1 (100%) for empty non-fail results

**File:** `packages/extraction-core/src/extraction.service.ts:246`
**Issue:** When `total === 0` (no measurements) and `result.fail` is false, `computeConfidence` returns `1`. This is semantically wrong — 100% confidence with zero data is misleading. While `normalizeChart` should set `fail: true` when there are no usable measurements, the defensive fallback should not claim full confidence.
**Fix:**
```typescript
if (total === 0) return 0;  // No measurements = no confidence, regardless of fail status
```

### WR-03: `isPrivateOrReservedIp` missing RFC 5737 TEST-NET ranges

**File:** `apps/worker/src/app/playwright-extraction.ts:30-53`
**Issue:** The SSRF IP blocklist is missing `198.51.100.0/24` (TEST-NET-2) and `203.0.113.0/24` (TEST-NET-3). While these are documentation ranges per RFC 5737, they are not routable and should be blocked as defense-in-depth. Also missing: `224.0.0.0/4` (multicast) and `192.88.99.0/24` (6to4 relay anycast).
**Fix:**
```typescript
// Add after the benchmarking check (line 52):
// 198.51.100.0/24 (TEST-NET-2, RFC 5737)
if (parts[0] === 198 && parts[1] === 51 && parts[2] === 100) return true;
// 203.0.113.0/24 (TEST-NET-3, RFC 5737)
if (parts[0] === 203 && parts[1] === 0 && parts[2] === 113) return true;
// 224.0.0.0/4 (multicast)
if (parts[0] >= 224 && parts[0] <= 239) return true;
```

### WR-04: RedisMappingService missing `OnModuleDestroy` — Redis client never disconnected

**File:** `packages/extraction-core/src/redis-mapping.service.ts`
**Issue:** The Redis client is never disconnected on module destroy. Compare with `AuthSecurityService` (line 53-55) and `HealthController` (line 36-38) which both implement `OnModuleDestroy`. This can cause the Node.js process to hang on shutdown waiting for the Redis connection to close.
**Fix:**
```typescript
@Injectable()
export class RedisMappingService implements OnModuleDestroy {
  // ... existing code ...
  onModuleDestroy() {
    this.client.disconnect();
  }
}
```

### WR-05: `isExtractionResultDto` type guard is too loose — corrupted cache rows pass validation

**File:** `packages/extraction-core/src/extraction-cache.service.ts:11-20`
**Issue:** The runtime guard only validates `sizes` (array) and `fail` (boolean). A corrupted or schema-mismatched row like `{sizes: [], fail: false}` would pass the guard but lack required `diagnostics` and `extraction` fields, causing downstream `TypeError` when accessing `result.diagnostics` or `result.extraction`.
**Fix:**
```typescript
function isExtractionResultDto(val: unknown): val is ExtractionResultDto {
  return (
    typeof val === 'object' &&
    val !== null &&
    'sizes' in val &&
    Array.isArray((val as Record<string, unknown>).sizes) &&
    'fail' in val &&
    typeof (val as Record<string, unknown>).fail === 'boolean' &&
    'diagnostics' in val &&
    Array.isArray((val as Record<string, unknown>).diagnostics) &&
    'extraction' in val &&
    typeof (val as Record<string, unknown>).extraction === 'object'
  );
}
```

### WR-06: `fail-closed.spec.ts` afterAll doesn't use try/finally for env var restoration

**File:** `apps/api/src/app/extraction/fail-closed.spec.ts:169-172`
**Issue:** If `app.close()` throws in `afterAll`, `GEMINI_API_KEY` is never restored to `process.env`. This can cause subsequent test suites in the same vitest worker to fail unexpectedly (the no-key tests corrupt the env for later suites).
**Fix:**
```typescript
afterAll(async () => {
  try {
    await app.close();
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    else delete process.env.GEMINI_API_KEY;
  }
});
```

## Info

### IN-01: `getJob` endpoint does not validate `id` parameter length

**File:** `apps/api/src/app/extraction/extraction.controller.ts:166`
**Issue:** The `:id` route parameter is passed directly to `this.queue.getJob(id)` and `this.redisMapping.getJobProductKey(id)` without length or format validation. A very long `id` string could be used for resource exhaustion on Redis key lookups.
**Fix:** Add a `@MaxLength(128)` pipe or inline validation on the `id` parameter.

### IN-02: `corsOrigins` doesn't trim whitespace from `CORS_ALLOWED_ORIGINS` entries

**File:** `apps/api/src/main.ts:11`
**Issue:** If `CORS_ALLOWED_ORIGINS` is set to `"https://a.com, https://b.com"` (with spaces after commas), the split produces entries with leading spaces that won't match incoming `Origin` headers.
**Fix:**
```typescript
: (process.env.CORS_ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
```

---

_Reviewed: 2026-08-25T18:30:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
