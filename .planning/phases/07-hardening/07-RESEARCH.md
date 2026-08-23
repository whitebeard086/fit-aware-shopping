# Phase 7: Hardening - Research

**Researched:** 2026-08-23
**Domain:** Hardening an existing NestJS pnpm/Nx monorepo (apps/api, apps/worker, apps/extension, packages/*) — rate limits, structured logging/metrics, extraction fixture regression suite, cache invalidation policy, auth hardening, graceful insufficient-data UX, and V1-done end-to-end verification.
**Confidence:** HIGH (code-grounded) with MEDIUM/LOW sub-areas flagged (library integration specifics).

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Phase 7 auth hardening includes **login rate-limit/lockout** (brute-force protection on register/login: max attempts per IP/account with temporary lockout) and **refresh-token rotation + revocation** (rotate on use; support revocation via a small server-side token store). It explicitly **excludes email verification and password reset**.
- **D-02:** Rate limiting on the anonymous/expensive endpoints **POST /v1/fit/evaluate**, **POST /v1/extraction/normalize**, and **POST /v1/extraction/jobs**. Authed routes (/fit-profiles, /auth) covered by login lockout, not separately throttled. Use @nestjs/throttler; failures return a structured 429.
- **D-03:** Hybrid keying: per-user (JWT sub) on authenticated routes, per-IP on anonymous routes. Behind localhost all anonymous traffic shares 127.0.0.1 — acceptable for single-user V1.
- **D-04:** Add **pino via nestjs-pino** for structured JSON logs to stdout across the API and the worker (replacing/augmenting current default NestJS Logger instances in apps/worker and packages/extraction-core).
- **D-05:** Add **Prometheus** (@willsoto/nestjs-prometheus + prom-client) exposing a /metrics endpoint with counters/gauges for HTTP request counts/latency, extraction success/failure, async job throughput/status, and cache hit/miss.
- **D-06:** Add **POST /v1/extraction/reprocess** accepting { marketplace + url } or { productKey }. Invalidates the cached row (by productKey) and enqueues a Phase 6 BullMQ job (non-blocking; reuses the worker + existing cache write path).
- **D-07:** No TTL sweep, no row pruning, and no LLM negative-cache/backoff in this phase. Version-in-key invalidation remains primary.
- **D-08:** Verify the Definition of V1 done with a **hybrid** approach: a **scripted API-level e2e** as the automated gate plus a **documented manual extension checklist** (extension /jobs consumer switch deferred from Phase 6).

### the agent's Discretion
- Fixture regression suite scope (which Temu fixtures/edge cases to expand; CI vs local run).
- Adapter/extractor versioning policy (documented bump policy + re-running fixtures on bump; reprocess endpoint covers manual cases).
- Graceful insufficient-data UX across the async /jobs path (backend-only scope here; extension /jobs consumer is deferred).
- SSRF/IP blocking for the image fetch — explicitly deferred to Phase 7 from Phase 5 D-07; planner decides inclusion.
- /v1/health reporting Redis connectivity — deferred from Phase 6; planner decides inclusion.
- Login lockout specifics (attempt count, lockout window, burst) and Prometheus metric dimensions / /metrics scrape config — follow rate-limit and metrics defaults.
- pino transport config (stdout JSON) — standard Docker-friendly setup.

### Deferred Ideas (OUT OF SCOPE)
- Email verification + password reset (needs SMTP/email infra).
- Cache TTL sweep / row pruning / LLM negative-cache & backoff.
- Full automated extension Playwright e2e (including /jobs consumer switch).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R012 | V1 hardening: rate limiting, structured logging and metrics, fixture regression suite, adapter/extractor versioning, cache invalidation policy, auth hardening, graceful insufficient-data UX | Covered by areas A–H below (D-01..D-08). |
| REQ-V1-DONE | Definition of V1 done verified end-to-end: define profile → open marketplace shirt → Check My Fit → extract size chart → recommended size + why + confidence → safe insufficient-data result | Covered by area H (scripted e2e gate) + Validation Architecture. |

**Success Criteria (from phase description) — all 5 must be TRUE:**
1. Full V1 loop verified per REQ-V1-DONE.
2. API rate limits reject excessive traffic with structured errors (not silent degradation).
3. Structured logging and metrics exist across API, worker, and extension flows.
4. Extraction fixture regression suite + adapter/extractor versioning catches live-marketplace drift before users.
5. Cache invalidation policy works; insufficient-data UX degrades gracefully end to end.
</phase_requirements>

---

## Summary

Phase 7 hardens an already-working V1 stack. The monorepo is Nx 23.1.1 + pnpm 11.15.1 + NestJS 11 + Vitest 4 (per STATE.md D007). The API (apps/api) is a NestJS HTTP app with global prefix `v1`, global `AuthGuard` (fail-closed), global `ValidationPipe` (422 structured), and a global `AllExceptionsFilter`. The worker (apps/worker) is a headless `ApplicationContext` consuming the BullMQ `EXTRACTION_QUEUE`. The shared extraction pipeline (`ExtractionService.normalize` + `ExtractionCacheService`) lives in `packages/extraction-core` and is imported by **both** API and worker so the cache-write path never diverges (Phase 6 D-01/D-03).

The hardening is additive and low-risk: auth logic is centralized in `AuthService`; the three expensive endpoints are centralized in `ExtractionController`/`FitController`; logging/metrics are cross-cutting and added via module registration; cache invalidation already has a clean seam (`ExtractionCacheService`). The only structural change is the **reprocess** endpoint (new contract D-06) and **auth security state** (lockout counters + refresh denylist — best placed in Redis, reusing the ioredis pattern in `RedisMappingService`).

**Primary recommendation:** Implement in 7 thin slices — (A) auth lockout + refresh denylist in Redis, (B) @nestjs/throttler on the 3 endpoints with hybrid getTracker, (C) nestjs-pino in API + worker bootstrap replacing `new Logger`, (D) Prometheus /metrics + a small MetricsService/interceptor, (E) POST /v1/extraction/reprocess reusing the worker, (F) expanded fixture set + scripted V1-done e2e gate + manual checklist, (G) confirm fail:true propagates across the async path (backend-only), (H) discretion items (SSRF tighten, /health Redis). Each slice is independently testable and reversible except D-06 (new contract).

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Login rate-limit/lockout | API (AuthService) | Redis (state store) | Brute-force protection is an auth-concern; counters are ephemeral → Redis. |
| Refresh-token rotation/revocation | API (AuthService) | Redis (denylist) | Token state must be server-side; Redis TTL aligns with 7d refresh lifetime. |
| Request throttling (3 endpoints) | API (Nest guard) | — | Per-route guard over HTTP; no worker involvement. |
| Structured logging | API + Worker bootstrap | stdout | Cross-cutting; pino replaces Nest Logger in both apps. |
| Metrics /metrics | API (HTTP controller) | Worker (optional counters) | Prometheus scraped over HTTP; worker counters flow via shared registry. |
| Cache invalidation / reprocess | API (ExtractionController) | Worker (BullMQ EXTRACTION_QUEUE) + ExtractionCacheService | Reprocess invalidates row then enqueues the existing worker job. |
| Fixture regression + V1-done e2e | API (Vitest e2e) | docker/fixture/html/*.html | API-level e2e is the automated gate; HTML fixtures feed the worker path. |
| Insufficient-data across async | API (GET /jobs/:id) + Worker | Extension (deferred) | fail:true already returns COMPLETED; backend-only scope = preserve + assert. |

## Hardening Research Areas (D-01..D-08 + discretion)

### Area A — Auth hardening: login lockout + refresh rotation/revocation (D-01)

**Files to modify:**
- `packages/db/prisma/schema.prisma` — *not strictly required* if lockout/denylist live in Redis. Recommended: **Redis-backed** (reuse ioredis pattern from `RedisMappingService`) to avoid a schema migration. NOTE: the integration spec at `apps/api/src/app/extraction/extraction.integration.e2e-spec.ts:43-49` states Prisma CLI `db push` is gated by an AI-safety guard in this environment — a migration adds friction; Redis avoids it.
- `apps/api/src/app/auth/auth.service.ts` — `login` (lines 56–72), `register` (lines 35–54), `refresh` (lines 74–89).
- `apps/api/src/app/auth/auth.module.ts` — provide a new `AuthSecurityService` (owns an ioredis client).
- `apps/api/src/app/common/errors/error-codes.ts` — add `RATE_LIMITED: 'RATE_LIMITED'` and `TOKEN_REVOKED: 'TOKEN_REVOKED'`.
- New file `apps/api/src/app/auth/auth-security.service.ts`.

**Existing patterns to follow:**
- `RedisMappingService` (`packages/extraction-core/src/redis-mapping.service.ts:13-31`) already instantiates `ioredis` with `maxRetriesPerRequest: null, enableReadyCheck: false` and `REDIS_URL ?? 'redis://redis:6379'`. Mirror this exactly for the auth client.
- `refresh` already decodes `jti` (lines 97–98) and distinguishes token type (line 84). Rotation already happens at line 88 (`signTokens(payload.sub)`) — currently **stateless** (no server-side storage). D-01 wants revocation added.
- The existing `INVALID_CREDENTIALS` object (lines 11–14) is deliberately identical for unknown-email vs wrong-password to avoid user enumeration — keep that invariant; the lockout must NOT reveal whether the email exists.

**Implementation plan:**
1. **Lockout** (`AuthSecurityService`): keyed counters `lockout:acct:<email>` and `lockout:ip:<req.ip>`. On failed `login`/`register`: if either key is locked → throw `HttpException({code: ErrorCodes.RATE_LIMITED, message:'Too many attempts, try later'}, 429)`; else `incr` with `EX` = lockout window (e.g. 15 min); if count exceeds threshold (e.g. 5) → `set` lock with `EX` = window. On success → delete both keys. Defaults are planner discretion (D-01).
2. **Refresh denylist** (`AuthSecurityService.revoke(jti)`): on `refresh`, after `jwtService.verifyAsync` succeeds (line 77), check `denylist:<jti>` does not exist; then **before** issuing the new pair, add the *consumed* refresh token's `jti` to `denylist:<jti>` with `EX` = remaining lifetime (~7d). This gives rotation + replay revocation. A `logout`/revoke-all endpoint is **optional** (not required by D-01).
3. **Redis-down behavior**: fail **open** (log + skip lockout/denylist) to avoid self-DoS — consistent with the env-gated degradation noted in CONTEXT (D-07 "degrade gracefully if misconfigured").

**Risks/landmines:**
- `req.ip` behind express on localhost resolves to `127.0.0.1` for all anonymous traffic (D-03 explicitly accepts this for single-user V1).
- Do **not** put the lockout counter in `User` (would require migration + block legit users). Keep it Redis.
- `AuthService` is currently **not request-scoped**; `req.ip` is not available inside it. Recommended: `AuthController.login(@Body() dto, @Req() req)` passes `req.ip` to `authService.login(dto.email, dto.password, req.ip)`. Do NOT make the whole `AuthService` REQUEST-scoped (heavier).

**Maps to:** D-01. **Excludes:** email verify/reset (D-01 deferred) — do not build SMTP.

---

### Area B — Rate limiting on the 3 endpoints, hybrid keying (D-02, D-03)

**Files to modify:**
- `apps/api/src/app/extraction/extraction.controller.ts` — `normalize` (34–39), `jobs` (50–73).
- `apps/api/src/app/fit/fit.controller.ts` — `evaluate` (26–33).
- `apps/api/src/app/app.module.ts` — register `ThrottlerModule.forRoot(...)`.
- New file `apps/api/src/app/common/guards/structured-throttler.guard.ts` (extends `ThrottlerGuard` to emit structured 429).
- `apps/api/src/app/common/errors/error-codes.ts` — `RATE_LIMITED` (shared with Area A).

**Existing patterns:**
- All 3 routes already use `@OptionalAuth()` (not `@Public()`) so a present Bearer token is verified and `request.user.sub` is populated by `AuthGuard` (`auth.guard.ts:60-65`). This is exactly what D-03 hybrid keying needs: authenticated callers key by `sub`, anonymous by IP.
- `@HttpCode(200)` on all 3 (stateless reads). The global `AllExceptionsFilter` (`all-exceptions.filter.ts:14-19`) wraps any `HttpException` with `{ statusCode, error, timestamp, path }` — a `ThrottlerException` (429) will be wrapped, but its `getResponse()` is a plain string, **not** structured. Hence the custom guard below.

**Implementation plan (code-grounded; library API specifics flagged ASSUMED — confirm via @nestjs/throttler v6 docs/Context7):**
- Add dep `@nestjs/throttler@6.5.0` (verified) to `apps/api/package.json` (`dependencies`). [VERIFIED: npm registry]
- In `app.module.ts`: `ThrottlerModule.forRoot({ throttlers: [{ ttl: 60000, limit: 20 }], getTracker: (ctx) => { const req = ctx.switchToHttp().getRequest(); return req.user?.sub ?? req.ip ?? 'anon'; } })`. The `getTracker` hybrid keying is the D-03 mechanism.
- Apply per-route: `@UseGuards(StructuredThrottlerGuard)` + `@Throttle({ default: { limit, ttl } })` on `normalize`, `jobs`, `evaluate`. Method-level (not global APP_GUARD) so only the 3 endpoints are throttled (D-02). Global AuthGuard already ran, so `req.user` is set when a token is present.
- `StructuredThrottlerGuard extends ThrottlerGuard` overriding `throwThrottlerException(context, throttler)` to `throw new HttpException({ code: ErrorCodes.RATE_LIMITED, message: 'Rate limit exceeded', retryAfter: throttler.ttl }, 429)`. Yields a structured 429 satisfying D-02.

**Risks/landmines:**
- **Guard ordering:** route-level `@UseGuards(ThrottlerGuard)` runs *after* the global `AuthGuard` (global guards execute first), so `req.user` is available — good. If instead registering `ThrottlerGuard` as a second `APP_GUARD`, ensure `AuthGuard` is registered before it. Method-level is the safer choice.
- Throttling `/jobs` limits *enqueue* rate, not worker concurrency (governed by BullMQ `concurrency` option — out of scope).
- Anonymous localhost all share `127.0.0.1` (D-03 accepted). Do not key anonymous by anything finer.

**Maps to:** D-02, D-03.

### Area C — Structured logging with pino (D-04)

**Files to modify:**
- `apps/api/src/main.ts` — add `LoggerModule.forRoot(...)` before `app.init()`. [API bootstrap]
- `apps/worker/src/main.ts` — add `LoggerModule.forRoot(...)` (ApplicationContext supports nestjs-pino; the `Logger` becomes pino-backed). [Worker bootstrap]
- `apps/worker/src/app/extraction.processor.ts` — replace `new Logger(ExtractionProcessor.name)` (line 37) with an injected pino logger.
- `packages/extraction-core/src/extraction.service.ts` — replace `new Logger(ExtractionService.name)` (line 28) and convert the manual `JSON.stringify` log lines (lines 140–145, 173–180, 260–286) into structured pino object logging.

**Existing patterns:**
- Standard NestJS bootstrap in `main.ts` (lines 29–38): `NestFactory.create(AppModule)` → `setGlobalPrefix('v1')` → `useGlobalPipes` → `useGlobalFilters` → `enableCors` → `listen`. Insert `LoggerModule.forRoot()` at module-import level (in `AppModule` or via `main.ts` before create). nestjs-pino replaces the default `Logger` once `LoggerModule.forRoot()` is imported.
- `extraction.service.ts` already emits fixed-field lines (no key/image bytes) — the **content** is compliant with the no-secret-logging rule (T-05-04b / WR-1); only the *transport* changes (string → structured JSON object). Preserve the fixed-field contract.

**Implementation plan (library API flagged ASSUMED — confirm nestjs-pino v4 docs):**
- Add deps `nestjs-pino@4.6.1` + `pino@10.3.1` (both verified) to `apps/api/package.json` and `apps/worker/package.json` (`dependencies`), and `pino` to `packages/extraction-core/package.json` (since `ExtractionService` logs). [VERIFIED: npm registry]
- API: `LoggerModule.forRoot({ pinoHttp: { transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined, level: 'info' } })`. Worker: `LoggerModule.forRoot({ pinoHttp: { level: 'info' } })` (no HTTP transport needed; pino still logs to stdout via the `Logger` instance).
- In services, inject the nestjs-pino `Logger` (or `PinoLogger`) and call `this.logger.info({ event: 'ai_fallback_used', method, model, success, reason }, 'ai fallback')` — pass the object as the first arg so pino emits queryable JSON, instead of `JSON.stringify`.

**Risks/landmines:**
- nestjs-pino in a headless `ApplicationContext` (worker) requires `LoggerModule.forRoot()` to be imported by `WorkerModule` and the worker to inject `Logger` rather than `new Logger`. Verify the worker still prints `[worker] extraction worker initialized` (currently via `console.log`).
- Do NOT log `GEMINI_API_KEY`, raw image bytes, or full chart text (already enforced). Keep the fixed-field `ai_fallback_*` shape.
- `pino-pretty` is a dev/transport dependency; ensure it's available in the worker/api devDependencies or use the `pino` built-in transport. For Docker (production) JSON to stdout is what's wanted.

**Maps to:** D-04.

---

### Area D — Prometheus metrics (D-05)

**Files to modify:**
- `apps/api/src/app/app.module.ts` — register a metrics module / controller.
- New `apps/api/src/app/metrics/metrics.controller.ts` — `@Public() @Get('metrics')` exposing `prom-client` Registry text.
- New `apps/api/src/app/metrics/metrics.module.ts` (or fold into AppModule).
- New `apps/api/src/app/common/interceptors/metrics.interceptor.ts` — HTTP request count + latency histogram.
- New `apps/api/src/app/metrics/metrics.service.ts` (or use `@willsoto/nestjs-prometheus` `InjectMetric`) for extraction/job/cache counters.
- `packages/extraction-core/src/extraction.service.ts` and `extraction-cache.service.ts` — increment extraction/cache counters (add `prom-client` to `packages/extraction-core/package.json`).
- `apps/worker/src/app/extraction.processor.ts` — increment job-status counters.

**Existing patterns:**
- Routes use global prefix `v1`; the metrics endpoint should be `/metrics` (NOT `/v1/metrics`) so Prometheus scrapes the conventional path — register the controller on a separate `@Controller()` with no prefix, or set `path: '/metrics'` and mark `@Public()` so the global `AuthGuard` does not block the scraper. `health.controller.ts` is `@Public()` — mirror that.
- `@willsoto/nestjs-prometheus@6.1.0` + `prom-client@15.1.3` verified. [VERIFIED: npm registry] The library auto-registers a controller; but it is subject to the global `AuthGuard`. To avoid guard friction, recommend a **custom** `MetricsController` using a `prom-client` `Registry` (full control + `@Public()`). [Library integration ASSUMED — confirm]

**Implementation plan:**
- Add `prom-client@15.1.3` (and optionally `@willsoto/nestjs-prometheus@6.1.0`) to `apps/api/package.json` + `packages/extraction-core/package.json`.
- Create a shared `Registry` (module provider) and define metrics:
  - `http_requests_total` (Counter, labels: method, route, status) + `http_request_duration_seconds` (Histogram) — recorded by `MetricsInterceptor` via `InjectMetric`.
  - `extraction_total` (Counter, labels: method, marketplace, fail) — increment in `ExtractionService.normalize` after compute (lines 183–216).
  - `extraction_cache_hits_total` / `extraction_cache_misses_total` (Counter) — increment in `ExtractionCacheService.read` (lines 50–63) on hit/miss.
  - `extraction_jobs_total` (Counter, labels: status) + `extraction_jobs_in_flight` (Gauge) — increment in `ExtractionController.createJob` (line 53) and in `ExtractionProcessor.process` (line 47) on start/complete.
- `MetricsController` returns `registry.metrics()` with content-type `text/plain`. Mark `@Public()`.

**Risks/landmines:**
- Default `prom-client` collects process metrics via `collectDefaultMetrics()` — register once (guard against double-registration in tests with `Registry` per module).
- Worker metrics should share the same registry/port? Worker has no HTTP. Either expose worker metrics via the API (push from worker to a shared Redis-backed registry) or skip worker metrics for now (D-05 says "API + optionally worker"). Recommend API-only first; worker counters optional via discretion.
- `/metrics` must be `@Public()` or the scraper gets 401.
- Counters incremented in `extraction-core` (shared, scope:app) is fine — it already depends on `@nestjs/common`.

**Maps to:** D-05.

### Area E — Cache invalidation policy + reprocess endpoint (D-06, D-07)

**Files to modify:**
- `apps/api/src/app/extraction/extraction.controller.ts` — new `POST reprocess` route (after `jobs`, lines 50–73).
- `apps/api/src/app/extraction/extraction.module.ts` — already has `BullModule.registerQueue({ name: EXTRACTION_QUEUE })` (line 34) → reuse the injected `queue`.
- `packages/extraction-core/src/extraction-cache.service.ts` — add `invalidateByProductKey(productKey)` (delete all rows for that productKey).
- New DTO `packages/extraction-core/src/dto/reprocess.dto.ts` (or reuse `CreateJobDto` + optional `productKey`).

**Existing patterns:**
- `ExtractionController.createJob` (lines 50–73) already computes `productKey = sha256(marketplace:url).slice(0,12)` and enqueues `queue.add('extract', {...})` — **reuse this exact shape** so reprocess funnels through the identical worker job (Phase 6 D-01/D-03). The worker writes the cache on success (`extraction.service.ts:206`), so reprocessing never diverges.
- `ExtractionCacheService.write` is an upsert (lines 65–92); there is no delete method yet — add `invalidateByProductKey` using `prisma.extractionCache.deleteMany({ where: { productKey } })`.
- `readLatestByProductKey` (lines 102–109) + `RedisMappingService.setJobProductKey` (lines 24–26) already support `GET /jobs/:id` cache-fallback recovery.

**Implementation plan:**
- Add `invalidateByProductKey(productKey: string): Promise<void>` to `ExtractionCacheService` (deleteMany by productKey).
- New `ReprocessDto`: `{ marketplace?: string; url?: string; externalId?: string; productKey?: string }` with validation that **either** (`marketplace`+`url`) **or** `productKey` is supplied (use `@ValidateIf`/XOR). Reuse `IsAllowedMarketplaceUrlConstraint` from `jobs.dto.ts` for the URL when marketplace+url given.
- `ExtractionController.reprocess` (`@OptionalAuth()` `@HttpCode(200)`, consistent with `/jobs`):
  1. Resolve `productKey` (from body, or compute from marketplace+url via the same sha256 formula).
  2. `await this.extractionCache.invalidateByProductKey(productKey)`.
  3. `const job = await this.queue.add('extract', { marketplace, url, externalId, productKey })` — reuses the worker.
  4. `await this.redisMapping.setJobProductKey(job.id, productKey)`.
  5. Return `{ jobId, status: 'queued', invalidated: true }`.
- D-07: **do NOT** add TTL sweep, row pruning, or LLM negative-cache/backoff. Version-in-key invalidation (Phase 5 D-10/D-13) remains primary; reprocess is the manual escape hatch.

**Risks/landmines:**
- Reprocess is a **mutation** (invalidate + enqueue). For single-user V1, `@OptionalAuth()` mirrors `/jobs`; planner may decide to require auth. Note as discretion.
- If `productKey` is supplied but no `url`, the worker cannot re-derive raw (it needs URL for Playwright). So when only `productKey` is given, reprocess can only **invalidate** the cached row (so the next live normalize misses) but cannot enqueue a fresh extraction without a URL. Handle: if `productKey` only → invalidate + return `{ invalidated: true, enqueued: false, reason: 'url required to re-extract' }`. If marketplace+url → full invalidate + enqueue.
- Throttle `/reprocess`? D-02 lists only the 3 expensive endpoints; reprocess is admin-ish and arguably expensive — add `@UseGuards(StructuredThrottlerGuard)` as discretion (Area H).

**Maps to:** D-06, D-07.

---

### Area F — Fixture regression suite + V1-done scripted e2e (D-08, agent discretion)

**Files to modify / create:**
- `docker/fixture/html/*.html` — currently only `index.html` exists. Add fixtures per `docs/EXTRACTION.md` test-fixtures list (lines 126–137): normal shirt table, pants, image-only chart, mixed units (in+cm), malformed, incomplete, hidden-behind-interaction.
- New `apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` — runs `POST /v1/extraction/normalize` against each fixture's chart text and asserts sizes/diagnostics (mirrors existing `extraction.e2e-spec.ts` patterns, lines 54–152).
- New `apps/api/src/app/v1-done.e2e-spec.ts` — the automated V1-done gate (profile → normalize → evaluate → assert recommended size + why + confidence + insufficient-data case).
- New `docs/V1_DONE_MANUAL_CHECKLIST.md` — the manual extension checklist (D-08).
- `packages/extraction/src/types.ts` (`EXTRACTOR_VERSION = '0.1.0'`), `packages/measurements/src/lib/types.ts` (`PARSER_VERSION = '1.0.0'`), `packages/types/src/lib/evaluation.ts` (`ENGINE_VERSION = '1.0.0'`) — the version constants. Add `docs/EXTRACTOR_VERSIONING.md` documenting the bump policy (agent discretion).

**Existing patterns:**
- `extraction.e2e-spec.ts` already shows the hermetic no-op-cache pattern (lines 57–81) and the valid/chart-hard payloads (lines 34–52). The V1-done e2e reuses this harness: `Test.createTestingModule({ imports: [AppModule] })` + `overrideProvider(ExtractionCacheService)` + `setGlobalPrefix('v1')` + `useGlobalFilters`.
- `extraction.integration.e2e-spec.ts` already proves version-bump → distinct cache rows (lines 178–194) — that IS the versioning regression test; reuse it as the "adapter/extractor versioning catches drift" gate.
- Fit evaluation path: `fit.service.ts:36-112` accepts `normalizedSizes` (D-12) — the V1-done e2e can call `POST /v1/extraction/normalize` then feed `normalizedSizes` into `POST /v1/fit/evaluate` (exactly the extension loop in REQ-V1-DONE).

**Implementation plan:**
- Fixtures: create the HTML files under `docker/fixture/html/` AND a parallel `*.chart.txt` (or embed chart strings in the spec) since `POST /normalize` consumes `rawSizeChart` text, not HTML. The HTML fixtures support the worker/Playwright path (deferred `/jobs` consumer) — include both but the API e2e uses chart text.
- `extraction.fixtures.e2e-spec.ts`: table-driven cases (normal, mixed units, malformed→fail:true, incomplete→fail:true, image-only→vision mock→fail:false). Assert expected size count / `fail` / diagnostics codes.
- `v1-done.e2e-spec.ts`:
  1. `POST /v1/fit-profiles` (or evaluate with inline `profile`) → get a profile.
  2. `POST /v1/extraction/normalize` with a valid shirt fixture → assert `fail:false`, sizes present, `extractionConfidence` numeric.
  3. `POST /v1/fit/evaluate` with `normalizedSizes` from step 2 → assert `recommendedSize`, `measurements[].status` (the "why"), `confidence` ('high'/'medium'/'low'), `warnings`.
  4. Insufficient-data case: `POST /v1/extraction/normalize` with a malformed/empty chart → `fail:true`; then evaluate on those sizes → `UNPARSEABLE_CHART` (fit.service.ts:78-84) — assert the safe insufficient-data result (no invented recommendation).
- `docs/V1_DONE_MANUAL_CHECKLIST.md`: steps to manually verify the extension flow (open shirt → Check My Fit → card renders) since the `/jobs` consumer switch is deferred.

**Risks/landmines:**
- The V1-done e2e is **API-level** (D-08 hybrid) — it does NOT drive the real browser extension. The insufficient-data *extension* card (`InsufficientDataCard.tsx`) is already built; the manual checklist covers it.
- Versioning policy doc is the agent-discretion deliverable; the enforced mechanism (version-in-key cache) already exists — the doc just formalizes *when* to bump.

**Maps to:** D-08 + agent discretion (fixtures, versioning policy).

---

### Area G — Graceful insufficient-data UX across the async /jobs path (agent discretion, backend-only)

**Scope:** The extension `/jobs` consumer switch is deferred (Phase 6), so this phase only needs to guarantee the **backend** surfaces a `fail:true` job result as insufficient-data. No extension code change here.

**Files to verify (no change needed unless a gap found):**
- `apps/worker/src/app/extraction.processor.ts:47-107` — already returns `fail:true` as a **COMPLETED** job (lines 56–74 for UNSUPPORTED_URL; line 98 returns `result` which carries `fail`). BullMQ does NOT retry on `fail:true` (only thrown errors retry, per D-04 split). GOOD.
- `apps/api/src/app/extraction/extraction.controller.ts:80-106` (`getJob`) — returns `result` (full `ExtractionResultDto`, which includes `fail`) on completed, and cache-fallback path (lines 94–100) returns `cached` (also has `fail`). GOOD.
- `apps/extension/entrypoints/sidepanel/components/InsufficientDataCard.tsx` + `EvaluationCard.tsx` (confidence `'insufficient'` label, lines 70–71) — already render insufficient-data; the deferred `/jobs` consumer will consume `result.fail`.

**Backend-only deliverable:** Add a regression test `apps/api/src/app/extraction/jobs.e2e-spec.ts` (already exists at `jobs.e2e-spec.ts` — extend it) asserting: enqueue a job whose URL yields `fail:true` → `GET /jobs/:id` eventual `status: 'completed'` with `result.fail === true`. This locks the "graceful insufficient-data across async path" behavior without touching the extension.

**Maps to:** agent discretion (insufficient-data async).

---

### Area H — Discretion items: SSRF tighten, /health Redis, reprocess throttle

**H1. SSRF/IP blocking for the image fetch (deferred from Phase 5 D-07):**
- The vision branch already server-side-fetches the chart image via `fetchImageCapped` (`extraction.service.ts:106`) which is SSRF-guarded (comments lines 102–105; the `jobs.dto.ts:27-53` URL allowlist is for the `/jobs` URL, not the image). The image fetch's host restriction should be verified in `@fit/ai-extraction`. Planner discretion: tighten `fetchImageCapped` to an image-host allowlist (marketplace CDN suffixes) or keep the current DNS-resolution guard. Low risk either way; recommend confirming the existing guard covers the `169.254.169.254`/loopback/non-https cases (the `jobs.dto.ts` allowlist already enforces https + marketplace host for the job URL).

**H2. /v1/health reporting Redis connectivity (deferred from Phase 6):**
- `apps/api/src/app/health/health.controller.ts:10-19` currently pings Postgres (`$queryRaw SELECT 1`) and returns `engineVersion`. Extend to also ping Redis: inject an `ioredis` client (mirror `RedisMappingService` pattern) and add `redis: 'up' | 'down'` to the response. Mark `@Public()` (already). This is observability (D-05 intent) — recommend including it.

**H3. reprocess throttle (discretion):** Consider `@UseGuards(StructuredThrottlerGuard)` on `/reprocess` since it triggers an expensive worker job (Area E). Optional.

**Maps to:** agent discretion (SSRF, /health Redis, lockout specifics, metrics dimensions).

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @nestjs/throttler | 6.5.0 | Request rate limiting guard | NestJS-official throttler; supports custom `getTracker` for hybrid per-user/per-IP keying (D-03). [VERIFIED: npm registry] |
| nestjs-pino | 4.6.1 | Structured JSON logging transport | De-facto NestJS+pino integration; replaces `new Logger`. [VERIFIED: npm registry] |
| pino | 10.3.1 | Fast structured logger | Industry-standard JSON logger; tiny overhead. [VERIFIED: npm registry] |
| @willsoto/nestjs-prometheus | 6.1.0 | Prometheus module (optional helper) | Common NestJS Prometheus integration; or use raw `prom-client`. [VERIFIED: npm registry] |
| prom-client | 15.1.3 | Metrics collection + /metrics exposition | Reference Prometheus client for Node. [VERIFIED: npm registry] |
| ioredis | 6.0.0 | Redis client for lockout/denylist/health | Already used by `RedisMappingService`; reuse the same client pattern. [VERIFIED: npm registry] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @nestjs/bullmq | 11.0.5 | BullMQ queue (reprocess enqueue) | Already in api/worker; reused for `/reprocess`. |
| @nestjs/jwt | ^11.0.0 | JWT verify (refresh denylist reads jti) | Already present; `verifyAsync` decodes `jti`. |
| vitest | ~4.1.0 | e2e/unit test runner | Already the project test runner (all `*.e2e-spec.ts`). |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| @nestjs/throttler | express-rate-limit | throttler is Nest-native, integrates with guards/DI; express-rate-limit would fight the global AuthGuard ordering. |
| nestjs-pino | winston | pino is faster and emits native JSON; winston needs more config for structured output. |
| @willsoto/nestjs-prometheus | raw prom-client only | library auto-registers controller but is subject to AuthGuard; a custom `MetricsController` + raw `prom-client` gives cleaner `@Public()` control. Recommend custom controller. |

**Installation:**
```bash
# API (throttler, pino, prometheus) + worker (pino) + extraction-core (prom-client for counters)
pnpm --filter @fit/api add @nestjs/throttler@6.5.0 nestjs-pino@4.6.1 pino@10.3.1 prom-client@15.1.3
pnpm --filter @fit/worker add nestjs-pino@4.6.1 pino@10.3.1
pnpm --filter @fit/extraction-core add prom-client@15.1.3
```

**Version verification:** All five new packages verified present on npm with the versions above via `npm view` (2026-08-23). Training-data versions may drift; the registry check is authoritative.

---

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| @nestjs/throttler | npm | published 2025-12-02 | 3.64M/wk | github.com/nestjs/throttler | OK | Approved |
| nestjs-pino | npm | published 2026-03-13 | 2.42M/wk | github.com/iamolegga/nestjs-pino | OK | Approved |
| pino | npm | published 2026-02-09 | 43.8M/wk | github.com/pinojs/pino | OK | Approved |
| @willsoto/nestjs-prometheus | npm | published 2026-03-28 | 535k/wk | github.com/willsoto/nestjs-prometheus | OK | Approved |
| prom-client | npm | verified via npm view | high | github.com/siimon/prom-client | OK | Approved |

**Packages removed due to [SLOP] verdict:** none.
**Packages flagged as suspicious [SUS]:** none.
Verdicts from `gsd-tools query package-legitimacy check --ecosystem npm` returned `OK` for all five (no `postinstall`, not deprecated, real repos). No `checkpoint:human-verify` required. Library *usage* specifics (throttler `getTracker` signature, nestjs-pino `ApplicationContext` behavior, custom `MetricsController` shape) are ASSUMED and should be confirmed against official docs during planning — see Assumptions Log.

---

## Architecture Patterns

### System Architecture Diagram (hardening additions)

```text
Client/Extension ──► [AuthGuard (global)] ──► [StructuredThrottlerGuard @ routes: /evaluate /normalize /jobs]
        │                                                  │
        ├─ POST /auth/login ──► AuthService ──► AuthSecurityService (Redis lockout + denylist)
        ├─ POST /v1/extraction/normalize ──► ExtractionService.normalize ──► ExtractionCacheService (metrics)
        ├─ POST /v1/extraction/jobs ──► queue.add('extract') ──► BullMQ ──► Worker ──► ExtractionService.normalize
        ├─ POST /v1/extraction/reprocess ──► invalidateByProductKey + queue.add('extract')  [NEW D-06]
        ├─ GET  /v1/extraction/jobs/:id ──► (BullMQ job OR cache-fallback) ──► result.fail (insufficient-data)
        └─ GET  /metrics ──► MetricsController (Registry.metrics)  [@Public D-05]

Observability cross-cutting:
  pino ──► stdout JSON (API + Worker)
  prom-client ──► /metrics (API)
  redis ──► lockout counters, refresh denylist, job↔productKey map
```

### Recommended Project Structure (additions only)
```text
apps/api/src/app/
├── auth/
│   ├── auth-security.service.ts        # NEW: Redis lockout + refresh denylist (Area A)
│   └── auth.service.ts                 # MODIFY: call security service on login/register/refresh
├── common/guards/
│   └── structured-throttler.guard.ts   # NEW: structured 429 (Area B)
├── common/interceptors/
│   └── metrics.interceptor.ts          # NEW: HTTP counters/histogram (Area D)
├── metrics/
│   ├── metrics.controller.ts          # NEW: @Public() GET /metrics (Area D)
│   └── metrics.module.ts               # NEW
└── extraction/
    └── extraction.controller.ts        # MODIFY: + @UseGuards throttler; + POST reprocess (Area B/E)
```

### Pattern 1: Hybrid throttler keying (D-03)
**What:** Per-request tracker returns `req.user?.sub ?? req.ip`. Authenticated calls key by user; anonymous by IP.
**When to use:** The 3 expensive endpoints where the caller may or may not present a JWT.
**Example (ASSUMED API shape — verify):**
```typescript
// apps/api/src/app/common/guards/structured-throttler.guard.ts
@Injectable()
export class StructuredThrottlerGuard extends ThrottlerGuard {
  async throwThrottlerException(context: ExecutionContext, throttler: any) {
    throw new HttpException(
      { code: ErrorCodes.RATE_LIMITED, message: 'Rate limit exceeded', retryAfter: throttler.ttl },
      429,
    );
  }
}
// app.module.ts
ThrottlerModule.forRoot({
  throttlers: [{ ttl: 60_000, limit: 20 }],
  getTracker: (ctx) => {
    const req = ctx.switchToHttp().getRequest();
    return req.user?.sub ?? req.ip ?? 'anon';
  },
});
```

### Pattern 2: Redis-backed auth security state (Area A)
**What:** Lockout counters + refresh denylist stored in Redis with TTLs, mirroring `RedisMappingService`.
**When to use:** Any server-side mutable auth state that must survive restarts and expire automatically.
**Example:**
```typescript
// apps/api/src/app/auth/auth-security.service.ts
@Injectable({ scope: Scope.DEFAULT })
export class AuthSecurityService {
  private client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
    maxRetriesPerRequest: null, enableReadyCheck: false,
  });
  async recordFailure(key: string, windowSec: number, threshold: number) {
    const lockKey = `lockout:${key}`;
    if (await this.client.exists(lockKey)) throw new HttpException({code:ErrorCodes.RATE_LIMITED,message:'locked'},429);
    const count = await this.client.incr(`fail:${key}`);
    await this.client.expire(`fail:${key}`, windowSec);
    if (count >= threshold) await this.client.set(lockKey, '1', 'EX', windowSec);
  }
  async revoke(jti: string, ttlSec: number) {
    await this.client.set(`denylist:${jti}`, '1', 'EX', ttlSec);
  }
  async isRevoked(jti: string) { return (await this.client.exists(`denylist:${jti}`)) === 1; }
}
```

### Anti-Patterns to Avoid
- **Global throttler as a second APP_GUARD without order control** — can run before AuthGuard and lose `req.user`. Use method-level `@UseGuards` instead.
- **Putting lockout counters in the `User` Postgres row** — requires migration (gated in this env) and risks locking out legitimate users if Redis is chosen. Keep in Redis.
- **Logging secrets via pino** — never place `GEMINI_API_KEY`/image bytes/chart text in log fields (already enforced; preserve).
- **Wrapping `/metrics` in the global AuthGuard** — scraper gets 401; mark `@Public()`.
- **Re-extract in `/reprocess` without a URL** — worker needs URL for Playwright; only invalidate when URL absent.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Rate limiting | custom token-bucket middleware | @nestjs/throttler | Native Nest guard, DI-friendly, `getTracker` for hybrid keying. |
| Structured logging | manual `console.log` JSON | nestjs-pino + pino | Standard JSON schema, request-id correlation, zero per-call boilerplate. |
| Metrics exposition | custom /metrics formatter | prom-client Registry | Correct Prometheus text format, default process metrics, label support. |
| Token denylist storage | Postgres table for jti | Redis with TTL | TTL aligns to token lifetime; no migration; O(1) check. |
| Cache invalidation | raw SQL delete | `ExtractionCacheService.invalidateByProductKey` (Prisma deleteMany) | Reuses the existing Prisma model + boundary. |

**Key insight:** Every one of these is a solved, battle-tested cross-cutting concern; hand-rolling risks subtle bugs (e.g., 429 not structured, log injection, metric format errors) that the libraries already prevent.

---

## Common Pitfalls

### Pitfall 1: Throttler runs before AuthGuard → no `req.user`
**What goes wrong:** `req.user` is undefined in `getTracker`, so all authenticated traffic is keyed by IP (defeats D-03).
**Why it happens:** APP_GUARD providers run in registration order; a second APP_GUARD may precede AuthGuard.
**How to avoid:** Apply throttler via method-level `@UseGuards(StructuredThrottlerGuard)` (global AuthGuard already ran). Claim provenance: ASSUMED ordering behavior — verify in planning.
**Warning signs:** Authenticated users share a rate-limit bucket; logs show key `127.0.0.1` for token'd calls.

### Pitfall 2: Postgres NULL in unique cache key
**What goes wrong:** (Already solved in Phase 5 D-10) the `''` sentinel prevents NULL-distinct issues. Reprocess must use `deleteMany({ where: { productKey } })` — do NOT assume a single row.
**How to avoid:** `invalidateByProductKey` deletes ALL versions for the productKey (multiple version rows may exist).
**Warning signs:** After reprocess, stale version rows remain.

### Pitfall 3: nestjs-pino in headless worker
**What goes wrong:** Worker uses `new Logger` and `console.log`; pino replacement silently no-ops if `LoggerModule.forRoot()` not imported by `WorkerModule`.
**Why it happens:** ApplicationContext does not pick up HTTP-transport pino automatically.
**How to avoid:** Import `LoggerModule.forRoot()` in `WorkerModule` and inject `Logger`.
**Warning signs:** Worker logs still in Nest default format after change.

### Pitfall 4: /metrics blocked by AuthGuard
**What goes wrong:** Prometheus scrape returns 401.
**How to avoid:** `@Public()` on `MetricsController`.
**Warning signs:** Scraper 401s; no metrics collected.

### Pitfall 5: Refresh denylist not checked → replay
**What goes wrong:** A rotated-but-not-revoked refresh token can be replayed.
**How to avoid:** On `refresh`, verify `denylist:<jti>` absent BEFORE issuing new pair; add consumed jti to denylist.
**Warning signs:** Same refresh token usable twice.

---

## Code Examples

Verified patterns from the existing codebase (exact references):

### Reuse worker pipeline for reprocess (Area E)
```typescript
// apps/api/src/app/extraction/extraction.controller.ts (mirror createJob lines 50-73)
@Post('reprocess')
@OptionalAuth()
@HttpCode(200)
async reprocess(@Body() dto: ReprocessDto) {
  const productKey = dto.productKey ?? createHash('sha256')
    .update(`${dto.marketplace}:${dto.url}`).digest('hex').slice(0, 12);
  await this.extractionCache.invalidateByProductKey(productKey);
  if (dto.url) {
    const job = await this.queue.add('extract', {
      marketplace: dto.marketplace, url: dto.url,
      externalId: dto.externalId, productKey,
    });
    await this.redisMapping.setJobProductKey(job.id, productKey);
    return { jobId: job.id, status: 'queued', invalidated: true };
  }
  return { invalidated: true, enqueued: false, reason: 'url required to re-extract' };
}
```

### Insufficient-data already flows (Area G)
```typescript
// apps/worker/src/app/extraction.processor.ts:56-74 + :98
// fail:true is a COMPLETED job (not a throw) -> GET /jobs/:id returns result.fail === true
// apps/api/src/app/extraction/extraction.controller.ts:80-106 returns it (incl. cache-fallback)
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Stateless refresh rotation (Phase 2 D-05) | Rotation + Redis denylist (D-01) | Phase 7 | Enables revocation/replay protection. |
| `new Logger` default | pino JSON (D-04) | Phase 7 | Queryable structured logs. |
| No metrics | prom-client /metrics (D-05) | Phase 7 | Observable extraction/job/cache. |
| No manual cache invalidation | /reprocess + invalidateByProductKey (D-06) | Phase 7 | Escape hatch for bad adapter/parser versions. |

**Deprecated/outdated:**
- Treating `/metrics` as needing auth — must be `@Public()`.
- Storing auth lockout in Postgres `User` — use Redis.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | @nestjs/throttler v6 `getTracker` receives `ExecutionContext` and `req.user` is populated post-AuthGuard | Area B | If signature differs, hybrid keying needs adjustment; verify in planning. |
| A2 | nestjs-pino v4 works in a headless `ApplicationContext` (worker) via `LoggerModule.forRoot()` + injected `Logger` | Area C | If not, worker may keep `console.log`; low impact. |
| A3 | A custom `MetricsController` using `prom-client` Registry is cleaner than `@willsoto/nestjs-prometheus` auto-controller (avoids AuthGuard) | Area D | Library controller may also be `@Public`-able; either works. |
| A4 | Redis-down for lockout/denylist should fail open | Area A | If fail-closed preferred, legitimate users could be locked out on Redis outage. |
| A5 | `@nestjs/throttler@6.5.0`, `nestjs-pino@4.6.1`, `pino@10.3.1`, `@willsoto/nestjs-prometheus@6.1.0`, `prom-client@15.1.3` are current/latest | Standard Stack | Versions verified via npm view 2026-08-23; re-confirm at install. |

**If this table is empty:** Not applicable — assumptions listed above require user/planner confirmation for library API specifics.

---

## Open Questions (RESOLVED)

> All four questions were resolved during planning; each question below is annotated with the plan/task that adopted its resolution.

1. **Lockout defaults (attempt count / window / burst)?**
   - What we know: D-01 says "max attempts per IP/account with temporary lockout"; specifics are planner discretion.
   - What's unclear: exact numbers for single-user V1.
   - Recommendation: 5 failures / 15-min window (per-account AND per-IP), fail-open on Redis error.
   - **RESOLVED:** adopted by plan 07-02 Task 1 — threshold 5 failures per 15-minute window applied per-account-email AND per-IP, with bounded-latency fail-open on Redis degradation.
2. **Should `/reprocess` require authentication?**
   - What we know: `/jobs` is `@OptionalAuth()`.
   - What's unclear: whether an invalidation+enqueue mutation should be open.
   - Recommendation: keep `@OptionalAuth()` for parity; planner may require auth.
   - **RESOLVED:** adopted by plan 07-05 Task 1 — `@OptionalAuth()` kept for `/jobs` parity, compensated by the throttler guard (H3); residual risk recorded as accepted in threat row T-07-05-03.
3. **Worker metrics now or later?**
   - What we know: D-05 says "API + optionally worker".
   - Recommendation: API-only first; worker counters via discretion.
   - **RESOLVED:** adopted by plan 07-04 (objective/truths) — API-only metrics; worker-process increments land in the worker registry, deliberately not scraped by API `/metrics` (documented consequence).
4. **Include SSRF tighten + /health Redis in this phase?**
   - Both are agent-discretion; recommend including /health Redis (observability), defer SSRF tighten if the existing `fetchImageCapped` guard already covers loopback/metadata.
   - **RESOLVED:** adopted by plan 07-05 Task 2 (`/v1/health` reports Redis connectivity) and decision record T-07-05-04 (SSRF tightening resolved as KEEP CURRENT GUARDS — `fetchImageCapped` + DTO host allowlist verified sufficient).

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All apps | ✓ | v24.18.0 | — |
| pnpm | Install | ✓ | 11.15.1 | — |
| Docker | Postgres/Redis/worker | ✓ | present | — |
| PostgreSQL | Prisma (cache, profiles, lockout-free) | ✓ (via docker-postgres-test-1:5433 / dev 5434) | — | In-file SQLite not supported (Prisma postgresql) |
| Redis | BullMQ, lockout, denylist, health | ✓ (via docker redis:6379) | — | No fallback for throttler/lockout if Redis down (fail-open) |
| `@nestjs/throttler` etc. | Phase 7 | ✗ (to install) | 6.5.0 etc. | `pnpm add` |

**Missing dependencies with no fallback:** none blocking (new packages installed via pnpm).
**Missing dependencies with fallback:** Redis-down → lockout/denylist fail open (logging only).

---

## Validation Architecture

> Nyquist validation is enabled (no `workflow.nyquist_validation: false` in config). The planner turns this into VALIDATION.md.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ~4.1.0 (`@nx/vitest:test`, config `apps/api/vitest.config.mts`) |
| Config file | `apps/api/vitest.config.mts` (existing; new specs follow `*.e2e-spec.ts` pattern) |
| Quick run command | `npx nx test api -- apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` |
| Full suite command | `npx nx run api:test` (all specs) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| REQ-V1-DONE | Full loop: profile→normalize→evaluate + insufficient-data | e2e | `npx nx test api -- apps/api/src/app/v1-done.e2e-spec.ts` | ❌ Wave 0 (create) |
| R012 SC2 | Rate limits reject excess with structured 429 | e2e | `npx nx test api -- apps/api/src/app/throttler.e2e-spec.ts` | ❌ Wave 0 (create) |
| R012 SC3 | Structured logging + metrics present | integration | `npx nx test api -- apps/api/src/app/metrics.e2e-spec.ts` | ❌ Wave 0 (create) |
| R012 SC4 | Fixture regression + version bump catches drift | e2e | `npx nx test api -- apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` | ❌ Wave 0 (create) |
| R012 SC5 | Reprocess invalidates + re-extracts; insufficient-data async | e2e | `npx nx test api -- apps/api/src/app/extraction/reprocess.e2e-spec.ts` | ❌ Wave 0 (create) |
| D-01 | Lockout + refresh denylist | unit/e2e | `npx nx test api -- apps/api/src/app/auth/auth-security.spec.ts` | ❌ Wave 0 (create) |

### Sampling Rate
- **Per task commit:** `npx nx test api -- <file-under-change>` (single spec, < 30s).
- **Per wave merge:** `npx nx run api:test` (full API suite green).
- **Phase gate:** Full suite green + manual checklist (`docs/V1_DONE_MANUAL_CHECKLIST.md`) before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `apps/api/src/app/v1-done.e2e-spec.ts` — REQ-V1-DONE gate (profile→normalize→evaluate + insufficient-data).
- [ ] `apps/api/src/app/throttler.e2e-spec.ts` — structured 429 + per-user vs per-IP keying.
- [ ] `apps/api/src/app/metrics.e2e-spec.ts` — GET /metrics exposes our metric names; extraction increments counter.
- [ ] `apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` — table-driven fixture cases.
- [ ] `apps/api/src/app/extraction/reprocess.e2e-spec.ts` — invalidate + enqueue; cache miss after reprocess.
- [ ] `apps/api/src/app/auth/auth-security.spec.ts` — lockout threshold + denylist replay rejection.
- [ ] `apps/api/src/app/extraction/jobs.e2e-spec.ts` — extend existing: `fail:true` job → `GET /jobs/:id` result.fail true.
- [ ] `docs/V1_DONE_MANUAL_CHECKLIST.md` — manual extension flow.
- [ ] `docs/EXTRACTOR_VERSIONING.md` — version bump policy (agent discretion).

---

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Login lockout (Area A) — max attempts per IP/account + temporary lockout. |
| V3 Session Management | yes | Refresh-token rotation + Redis denylist (Area A). |
| V4 Access Control | yes | `@OptionalAuth()` on /evaluate//normalize//jobs (existing) — token-verified. |
| V5 Input Validation | yes | Global `ValidationPipe` 422 (existing) + `jobs.dto.ts` SSRF URL allowlist. |
| V6 Cryptography | yes | argon2id (existing `Argon2PasswordHasher`), separate JWT secrets (existing `REFRESH_TOKEN_SECRET`). |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Brute-force credential stuffing | Spoofing | Login lockout (Area A) + identical invalid-credential response (no enumeration). |
| Refresh-token replay | Spoofing | Redis denylist of consumed jti (Area A). |
| Rate-limit bypass via IP spoofing | DoS | Hybrid keying: authenticated calls keyed by `sub`, not IP; localhost caveat accepted (D-03). |
| SSRF via chart image fetch | Tampering | `fetchImageCapped` SSRF guard + https-only marketplace URL allowlist (`jobs.dto.ts`). |
| Log injection / secret leak | Information disclosure | pino structured fields only; never log key/image bytes/chart text (existing T-05-04b). |

---

## Sources

### Primary (HIGH confidence — read directly from repo)
- `apps/api/src/app/auth/auth.service.ts`, `auth.module.ts`, `auth.controller.ts`, `auth.guard.ts`
- `apps/api/src/app/extraction/extraction.controller.ts`, `extraction.module.ts`
- `apps/api/src/app/fit/fit.controller.ts`, `fit/fit.service.ts`
- `packages/extraction-core/src/extraction.service.ts`, `extraction-cache.service.ts`, `redis-mapping.service.ts`, `jobs.dto.ts`
- `apps/worker/src/app/extraction.processor.ts`, `worker.module.ts`, `main.ts`
- `apps/api/src/app/health/health.controller.ts`, `common/filters/all-exceptions.filter.ts`, `common/validation-pipe.ts`, `common/errors/error-codes.ts`
- `packages/db/prisma/schema.prisma`
- `docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`, `docs/EXTRACTION.md`
- `07-CONTEXT.md` (D-01..D-08 + discretion)

### Secondary (MEDIUM confidence — package registry + library docs to confirm)
- npm registry versions: @nestjs/throttler 6.5.0, nestjs-pino 4.6.1, pino 10.3.1, @willsoto/nestjs-prometheus 6.1.0, prom-client 15.1.3 (verified via `npm view` 2026-08-23).
- @nestjs/throttler v6 `getTracker` / `ThrottlerGuard.throwThrottlerException` — ASSUMED; confirm via official docs/Context7.
- nestjs-pino v4 `ApplicationContext` integration — ASSUMED; confirm via official docs.

### Tertiary (LOW confidence)
- None beyond the ASSUMED library API specifics listed in Assumptions Log.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — exact files/lines read; package versions verified on npm.
- Architecture: HIGH — code-grounded; responsibility map derived from actual module wiring.
- Pitfalls: HIGH for repo-specific (cache NULL, worker pino, /metrics guard); MEDIUM for library ordering assumptions (flagged).

**Research date:** 2026-08-23
**Valid until:** 2026-09-22 (30 days — stable NestJS/Prisma stack; re-verify library versions at install).

## RESEARCH COMPLETE
