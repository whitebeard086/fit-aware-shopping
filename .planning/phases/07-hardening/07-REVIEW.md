---
phase: 07-hardening
reviewed: 2026-08-25T12:00:00Z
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
  - apps/api/src/app/common/errors/error-codes.ts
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
  critical: 1
  warning: 8
  info: 2
  total: 11
status: issues_found
---

# Phase 07: Code Review Report

**Reviewed:** 2026-08-25T12:00:00Z
**Depth:** standard
**Files Reviewed:** 38
**Status:** issues_found

## Summary

Reviewed the hardening phase source files covering auth security (lockout + denylist), rate limiting (structured throttler + hybrid keying), SSRF defense (DNS rebinding guard), Prometheus metrics, async extraction jobs, cache invalidation/reprocess, health probes, and the worker Playwright pipeline.

The codebase demonstrates strong security posture overall: fail-closed auth guard, argon2id password hashing, refresh-token rotation with denylist, structured 429 responses, SSRF URL allowlisting, and bounded-latency Redis timeouts. One critical SSRF bypass was found in the IPv6 link-local check. Several warnings around test correctness, CORS handling, and code consistency were also identified.

## Critical Issues

### CR-01: Incomplete IPv6 link-local SSRF check allows bypass of `fe80::/10` range

**File:** `apps/worker/src/app/playwright-extraction.ts:59`
**Issue:** The `isPrivateOrReservedIp` function checks `ip.startsWith('fe80:')` for IPv6 link-local addresses, but `fe80::/10` spans `fe80:` through `febf:`. Addresses like `fe90::1`, `fea0::1`, `feb0::1` are link-local but pass the check, allowing the Playwright browser to navigate to them. This is a defense-in-depth gap — the primary guard is the URL allowlist restricting to `*.temu.com`, but a DNS-rebinding attack on a controlled `temu.com` subdomain could resolve to a link-local IPv6 address in the `fe90:-febf:` range and bypass this check.

**Fix:**
```typescript
if (isIPv6(ip)) {
  // ::1 (loopback)
  if (ip === '::1') return true;
  // fe80::/10 (link-local): first 10 bits are 1111111010 → fe80:-febf:
  const firstGroup = parseInt(ip.split(':')[0], 16);
  if ((firstGroup & 0xffc0) === 0xfe80) return true;
  // fc00::/7 (unique local)
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
  // ...rest unchanged
}
```

## Warnings

### WR-01: Test productKey slice length mismatch with production code

**File:** `apps/api/src/app/extraction/jobs.e2e-spec.ts:169`
**Issue:** The cache-fallback test computes `productKey` with `.slice(0, 12)` but all production code (controller line 72, service line 42, worker line 91) uses `.slice(0, 16)`. The test seeds the cache with a 12-char key, but the controller stores the `jobId → productKey` mapping with a 16-char key. After the BullMQ job is evicted, the GET fallback looks up the 16-char key in the cache, which won't match the 12-char seeded entry. The test assertion (`fromCache: true`) would fail if the job is genuinely evicted.

**Fix:**
```typescript
// jobs.e2e-spec.ts:169 — match production slice length
const productKey = createHash('sha256')
  .update(`${validJob.marketplace}:${validJob.url}`)
  .digest('hex')
  .slice(0, 16);  // was: .slice(0, 12)
```

### WR-02: AuthSecurityService unit tests construct without required Logger dependency

**File:** `apps/api/src/app/auth/auth-security.spec.ts:112`
**Issue:** `new AuthSecurityService()` is called without the required `Logger` constructor parameter. The `logger` field is `undefined`. In tests where Redis commands reject (line 166-174), the `catch` block calls `this.warn(...)` which calls `this.logger.warn(...)` — this would throw `TypeError: Cannot read properties of undefined (reading 'warn')`, causing the test to fail. The test may be passing only if the mocked Redis never triggers the warn path, but the fail-open tests explicitly set up rejecting behavior.

**Fix:**
```typescript
// Create a mock Logger for all test constructions
const mockLogger = {
  warn: vi.fn(),
  debug: vi.fn(),
  log: vi.fn(),
  error: vi.fn(),
} as unknown as Logger;

// Then use: new AuthSecurityService(mockLogger)
```

### WR-03: Health endpoint fails hard on Postgres but soft on Redis

**File:** `apps/api/src/app/health/health.controller.ts:43`
**Issue:** The Postgres health check (`await this.prisma.$queryRaw\`SELECT 1\``) is not wrapped in try/catch — if Postgres is down, the endpoint throws a 500 instead of returning a structured `{ db: 'down' }` response. The Redis check at lines 46-60 is properly wrapped and returns `redis: 'down'` gracefully. This inconsistency means monitoring systems can't distinguish "Postgres down" from "application crash."

**Fix:**
```typescript
let db: 'up' | 'down';
try {
  await this.prisma.$queryRaw`SELECT 1`;
  db = 'up';
} catch {
  db = 'down';
}

let redis: 'up' | 'down';
// ... existing Redis check ...

return { status: db === 'up' && redis === 'up' ? 'ok' : 'degraded', db, redis, engineVersion: ENGINE_VERSION };
```

### WR-04: CORS chrome-extension handling only works in dev mode

**File:** `apps/api/src/main.ts:22`
**Issue:** The `chrome-extension://` origin check is gated behind `isDev` (line 22). In production, chrome-extension:// origins fall through to the `else` branch and are always rejected. If the browser extension is meant to work in production, this is a functional gap. The `CORS_ALLOWED_EXTENSION_IDS` env var is documented but has no effect in production.

**Fix:** Either remove the `isDev` guard so extension IDs are checked in all environments, or document that production deployments must list the full `chrome-extension://<id>` URL in `CORS_ALLOWED_ORIGINS`.

### WR-05: Worker env var parsing produces NaN on non-numeric input

**File:** `apps/worker/src/app/worker.module.ts:39-40`
**Issue:** `Number(process.env.EXTRACTION_JOB_ATTEMPTS ?? 3)` returns `NaN` if the env var is set to a non-numeric string (e.g., `"three"`). BullMQ would receive `NaN` as the attempts count, causing undefined behavior. Same for `EXTRACTION_JOB_BACKOFF_MS`.

**Fix:**
```typescript
attempts: Math.max(1, Number(process.env.EXTRACTION_JOB_ATTEMPTS) || 3),
backoff: { type: 'exponential', delay: Math.max(100, Number(process.env.EXTRACTION_JOB_BACKOFF_MS) || 5000) },
```

### WR-06: Reprocess endpoint XOR validation is actually OR — both inputs accepted simultaneously

**File:** `apps/api/src/app/extraction/extraction.controller.ts:119-126`
**Issue:** The comment says "XOR validation" but the check only rejects when NEITHER input is present (`!hasMarketplaceUrl && !hasProductKey`). When BOTH `productKey` AND `marketplace+url` are provided, the code silently uses `productKey` for cache invalidation AND enqueues a job with `url`. This may cause unexpected double-invalidation or mask client bugs where both were sent by mistake.

**Fix:** Either enforce true XOR (reject when both are present) or update the comment to document the OR semantics as intentional.

### WR-07: Hardcoded error code strings instead of ErrorCodes enum

**File:** `apps/api/src/app/extraction/extraction.controller.ts:122,183`
**Issue:** The reprocess validation error uses `'VALIDATION_FAILED'` (line 122) and the job-not-found error uses `'JOB_NOT_FOUND'` (line 183) as string literals instead of referencing the `ErrorCodes` enum. `JOB_NOT_FOUND` isn't even defined in the enum. This creates a drift risk — clients or filters matching on `ErrorCodes` constants would miss these codes.

**Fix:**
```typescript
// Add to error-codes.ts:
JOB_NOT_FOUND: 'JOB_NOT_FOUND',

// In extraction.controller.ts, use the enum:
import { ErrorCodes } from '../common/errors/error-codes';
// line 122: code: ErrorCodes.VALIDATION_FAILED
// line 183: code: ErrorCodes.JOB_NOT_FOUND
```

### WR-08: Comment/code mismatch on productKey slice length

**File:** `packages/extraction-core/src/extraction.service.ts:38`
**Issue:** The comment says `sha256(\`${marketplace}:${url}\`).slice(0,12)` but the code at line 42 does `.slice(0, 16)`. The controller (line 72) and worker (line 91) also use `.slice(0, 16)`. The comment is stale from an earlier iteration and misleads anyone reading the code.

**Fix:**
```typescript
// D-10 productKey: sha256(`${marketplace}:${url}`).slice(0,16) (deriveStableId).
```

## Info

### IN-01: Double type assertion in cache write

**File:** `packages/extraction-core/src/extraction-cache.service.ts:98`
**Issue:** `result as unknown as Prisma.InputJsonValue` is a double type assertion that bypasses TypeScript's type safety. If `ExtractionResultDto` ever contains non-JSON-serializable values (e.g., `undefined`, `BigInt`, circular refs), the write would succeed but the read guard (`isExtractionResultDto`) might reject the corrupted data.

**Fix:** Consider adding a `JSON.parse(JSON.stringify(result))` step to ensure serializability, or document the invariant that `ExtractionResultDto` is always JSON-safe.

### IN-02: fetchImageCapped called with empty string when sizeChartImageUrl is undefined

**File:** `packages/extraction-core/src/extraction.service.ts:113`
**Issue:** When `extractionMethod === 'image-chart'` but `sizeChartImageUrl` is undefined, `fetchImageCapped('')` is called. This will fail (no URL to fetch), which is caught by the catch block at line 137. The behavior is correct but wasteful — a guard clause could skip the fetch entirely.

**Fix:**
```typescript
const imageUrl = dto.sizeChartImageUrl ?? '';
if (!imageUrl) {
  visionReason = 'IMAGE_UNREADABLE';
} else {
  const image = await fetchImageCapped(imageUrl);
  // ... rest of vision logic
}
```

---

_Reviewed: 2026-08-25T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
