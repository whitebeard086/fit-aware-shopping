---
phase: 7
reviewers: [inline-agent]
reviewed_at: 2026-08-23T03:09:55+01:00
plans_reviewed: [07-01-PLAN.md, 07-02-PLAN.md, 07-03-PLAN.md, 07-04-PLAN.md, 07-05-PLAN.md, 07-06-PLAN.md]
---

# Plan Review — Phase 7

## Inline Agent Review

### 07-01-PLAN.md — Rate limiting tracer (structured 429 + hybrid keying)

**Summary**
Wave-1 tracer that adds `@nestjs/throttler@6.5.0`, a `StructuredThrottlerGuard` throwing `HttpException({code:'RATE_LIMITED', retryAfter}, 429)`, hybrid `getTracker` keying (`req.user?.sub ?? req.ip ?? 'anon'`), `ErrorCodes.RATE_LIMITED`/`TOKEN_REVOKED`, and an e2e gate on the three expensive endpoints (`normalize`, `jobs`, `evaluate`). The plan's central claims verify against source: the global `AuthGuard` is registered as `APP_GUARD` (apps/api/src/app/app.module.ts:28) and populates `request.user` in the `@OptionalAuth()` branch (apps/api/src/app/auth/auth.guard.ts:61), all three routes carry `@OptionalAuth()` + `@HttpCode(200)` (apps/api/src/app/extraction/extraction.controller.ts:34-36,50-52; apps/api/src/app/fit/fit.controller.ts:26-30), and the `AllExceptionsFilter` wraps any `HttpException` into `{ statusCode, error: <getResponse()>, timestamp, path }` (apps/api/src/app/common/filters/all-exceptions.filter.ts:14-19) — so the asserted `res.body.error.code === 'RATE_LIMITED'` envelope is exactly what production emits.

**Strengths**
- Envelope claim is not hand-waved: verified against the real filter (all-exceptions.filter.ts:14-19); the structured-body assertion in Test A will hold mechanically.
- Method-level `@UseGuards` (not a second APP_GUARD) correctly preserves global-guard-first ordering so `req.user.sub` exists for hybrid keying; the pitfall is explicitly called out.
- Declaring `TOKEN_REVOKED` here for plan 07-02 makes the cross-plan dependency explicit and wave-safe (`depends_on: [07-01]`).
- Existing `ErrorCodes` members preserved (7 members verified at error-codes.ts:1-10); e2e harness parity instruction matches extraction.e2e-spec.ts:67-81 exactly.

**Concerns**
- **[MEDIUM] Shared throttler store across tests in one app instance.** The existing harness creates ONE app per describe block in `beforeAll` (extraction.e2e-spec.ts:67-81). If the new spec mirrors it, Test A's 21 normalize calls exhaust the `/normalize` bucket for the shared tracker; Test C ("a single POST under the limit returns 200") then runs against an already-exhausted same-route bucket and fails unless each test builds a fresh TestingModule or the store is reset. The plan does not specify per-test app creation — this is an order-dependent flake baked into the gate.
- **[MEDIUM] Test B hard-depends on live Postgres with no availability gate.** Register/login go through the real `PrismaService` (no override specified), unlike the hermetic no-op-cache tests. `jobs.e2e-spec.ts` gates its infra-dependent suite via `describe.skipIf(!hasRedis)` plus a probe (jobs.e2e-spec.ts:40-55); the throttler spec has no such gate, so full-suite runs without DB will fail rather than skip.
- **[LOW]** `retryAfter: throttler.ttl` returns the configured ttl in milliseconds (60_000) while HTTP `Retry-After` semantics are seconds; cosmetic contract wart for consumers.
- **[LOW]** Acceptance criterion "`@UseGuards(StructuredThrottlerGuard)` … and nowhere else" becomes stale as soon as 07-05 (wave 3) applies the guard to `/reprocess`. Trivial, but worth wording as "at phase-wave-1 completion".

**Suggestions**
- Mandate fresh `Test.createTestingModule(...)` per test case (or per bucket-scoped group) in the throttler spec; add a `skipIf` infra probe if Test B keeps real register/login.
- Document `retryAfter` units in the error body or convert to seconds.

**Risk Assessment: MEDIUM** — the tracer mechanism itself is solidly grounded (guard ordering, filter envelope, keying prerequisites all verified), but the verification gate carries two execution-visible design flaws (shared store ordering; ungated DB dependency) and the throttler v6 API shapes remain research-flagged assumptions.

---

### 07-02-PLAN.md — Auth hardening (lockout + refresh denylist)

**Summary**
Adds `AuthSecurityService` (own ioredis client mirroring `RedisMappingService`: redis-mapping.service.ts:16-21) with `recordFailure/clearFailures/revoke/isRevoked`, wired into `AuthService.register/login/refresh`; refresh checks the denylist after `verifyAsync` (auth.service.ts:77) and before `signTokens` (line 88), revoking the consumed `jti` with ~7d TTL; unit spec proves threshold/denylist/fail-open. Line references verify precisely: login 56-72, register 35-54, `INVALID_CREDENTIALS` constant identical-shape at lines 11-14 (enumeration invariant is real), jti present in the signed refresh payload (lines 97-98). ioredis is already a declared API dependency (apps/api/package.json:105).

**Strengths**
- Refresh replay protection order is correct and explicit: check `isRevoked(jti)` BEFORE issuing the new pair; rotation already exists so only revocation state is added.
- No-enumeration invariant preserved by construction (`INVALID_CREDENTIALS` reused verbatim; lockout 429 is uniform once IP lock trips).
- Fail-open intent (never 500/self-DoS) and DEFAULT-scope guidance are the right calls for single-user V1; Redis-down risk T-07-02-03 explicitly registered.
- Cross-plan consistency: throws `HttpException({code: ErrorCodes.RATE_LIMITED}, 429)` matching 07-01's envelope through the same filter.

**Concerns**
- **[HIGH] The fail-open mechanism contradicts ioredis semantics under the mandated client options.** With `maxRetriesPerRequest: null` (mirrored "EXACTLY" from `RedisMappingService`, and required for BullMQ blocking commands per worker.module.ts:16 comment), commands do NOT reject while Redis is unreachable — they queue/retry indefinitely, so `await incr(...)` HANGS rather than throws, and the try/catch fail-open path never fires. The mirrored construction also attaches no `'error'` listener (redis-mapping.service.ts:16-21 has none), risking unhandled error events against an unreachable host. The acceptance criterion "point REDIS_URL at an unreachable host and confirm recordFailure/isRevoked resolve without throwing" therefore cannot pass as specified — the test hangs or crashes instead of resolving. Fix requires an explicit degradation strategy deviating from "mirror EXACTLY": dedicated client with `connectTimeout` + `lazyConnect` + bounded retries, a command timeout wrapper (e.g. `Promise.race`), and an attached silent `'error'` listener.
- **[MEDIUM] `register` records failures on email AND IP keys, but has no way to obtain the IP.** `register(email, password)` (auth.service.ts:35) takes no ip; `AuthController.register` passes only the DTO (auth.controller.ts:18-21). Task 2 changes the login signature/controller but never specifies the analogous register signature change or controller wiring — the acceptance criterion "register/login record failures on both email and IP keys" is unimplementable as written.
- **[MEDIUM] Lockout is consulted only inside `recordFailure` (the failure path).** There is no pre-check at login entry: locked accounts still pay full argon2id verification per attempt, and a correct-password attempt during a lock silently succeeds AND clears the lock. Also the classic account-lock DoS (spraying a victim's email locks them out) is unacknowledged. All defensible for localhost single-user V1, but should be recorded decisions, not accidents.
- **[LOW]** Key-naming drift inside Task 1: prose says keys are `lockout:acct:<key>` / `lockout:ip:<key>` then uses bare `fail:<key>` / `lockout:<key>` (matching Pattern 2 in RESEARCH). Pick one scheme.
- **[LOW]** `revoke(jti, remainingTtlSeconds ≈ 7 days)` fixed approximation over-extends denylist entries past token expiry late in life; computing `exp - now` from the verified payload would be exact and costs nothing.

**Suggestions**
- Add the timeout/degradation strategy to Task 1 action + spec (bounded-latency fail-open), and reword the acceptance test to assert resolution within a bound.
- Add `register(email, password, ip?)` signature change + `@Req()` wiring to Task 2 files/action.
- Decide and document whether success clears an active lock early, and note the accepted account-lock DoS tradeoff in the threat table.

**Risk Assessment: MEDIUM** — strong code grounding and correct security architecture, but one HIGH mechanism flaw (fail-open under hang semantics) invalidates the plan's own fail-open verification until the client strategy is amended.

---

### 07-03-PLAN.md — Structured logging (pino via nestjs-pino)

**Summary**
Adds `LoggerModule.forRoot` to API and worker bootstraps and replaces `new Logger(...)` with injected pino `Logger` in `ExtractionService` and `ExtractionProcessor`, deleting the `JSON.stringify` helpers. Every line reference verifies: `new Logger(ExtractionService.name)` at extraction.service.ts:28; helpers at 260-286; warn call 140-145; log call 173-180; processor Logger at :37 and error log at 100-102; worker bootstrap `createApplicationContext(WorkerModule)` + `console.log('[worker] extraction worker initialized')` at worker main.ts:11,14. The no-secret fixed-field contract being preserved is accurate (comments at extraction.service.ts:133-137,171-172 confirm the existing discipline).

**Strengths**
- Object-first pino calls preserve the exact `event` field names ('ai_fallback_used', 'ai_fallback_error', 'extraction_job_failed'), keeping logs queryable without changing content contracts.
- Worker headless pitfall handled explicitly: `WorkerModule.imports` gets `LoggerModule.forRoot` and `console.log` is replaced, with `npx nx build worker` as a gate.
- Grep-gated removal of helpers + `new Logger(ExtractionProcessor...)` gives a mechanical done-check.
- Typecheck targets exist for all three projects via nx.json inferred plugins (@nx/js/typescript → typecheck, nx.json:17-22), so the run-many verify commands are valid.

**Concerns**
- **[MEDIUM] `pino-pretty` transport target has no corresponding dependency.** Task 1 configures `transport: { target: 'pino-pretty' }` when `NODE_ENV !== 'production'`, but adds only `nestjs-pino` + `pino`; pino-pretty appears nowhere in the workspace (grep of all package.json files: zero matches). Pino transports load at runtime in a worker thread — an undeclared target fails module resolution and throws during API bootstrap in the default dev env; typecheck/lint/build gates cannot catch it. Note the plan's own threat table T-07-03-02 assumes "a broken pino transport falls back to default stdout logging", which is optimistic for a missing transport module.
- **[MEDIUM] `packages/extraction-core/package.json` gets only `pino`, yet extraction.service.ts will `import { Logger } from 'nestjs-pino'`.** Under pnpm's isolated node_modules, an undeclared import fails typecheck/resolution. Either declare nestjs-pino in extraction-core or inject via a consumer-provided token; as written the task's own typecheck gate fails first.
- **[MEDIUM] `files_modified` omits `apps/api/src/app/app.module.ts` even though Task 1 edits the `AppModule.imports` array** (`LoggerModule.forRoot` lives in app.module.ts, not main.ts — main.ts only sequences pipes/filters/CORS, verified at main.ts:29-38). The action text even conflates the two files ("In apps/api/src/main.ts add LoggerModule.forRoot(...) to the AppModule.imports array"). An autonomous executor editing an undeclared file — or worse, misplacing the module registration into main.ts — is a real drift risk.
- **[LOW]** Worker `main.ts` catch-path `console.error('[worker] failed to start', ...)` remains non-pino; acceptable pre-init failure logging, just inconsistent with the "do NOT keep console.log alongside pino" rule stated for the init line.

**Suggestions**
- Add `pino-pretty` to apps/api (dev) dependencies and nestjs-pino to packages/extraction-core dependencies in the task actions.
- Add `apps/api/src/app/app.module.ts` to frontmatter + Task 1 files lists and fix the action wording.

**Risk Assessment: LOW-MEDIUM** — mechanically simple and precisely grounded; the gaps are dependency-manifest/bookkeeping issues that would surface loudly (typecheck/bootstrap crash) but waste an execution cycle and, in the pino-pretty case, could pass all declared gates while breaking dev bootstrap.

---

### 07-04-PLAN.md — Prometheus metrics

**Summary**
Adds prom-client `Registry`, `MetricsController` (`@Public()`), `MetricsInterceptor` (`http_requests_total`, `http_request_duration_seconds`), counters in `ExtractionService` (`extraction_total`) and `ExtractionCacheService.read` (hit/miss), registered via `MetricsModule`, gated by `metrics.e2e-spec.ts`. Verified prerequisites: the global AuthGuard is fail-closed over every route (app.module.ts:24-29) so `@Public()` is genuinely required (Pitfall 4 is real); health.controller.ts:10 shows the `@Public()` precedent; extraction-core is tagged `scope:app` (package.json nx.tags) so prom-client there respects the module-boundary gate; the cache-write branch sits at extraction.service.ts:205-214 and `read` at extraction-cache.service.ts:50-63 as cited.

**Strengths**
- `/metrics` exposure design handles the two classic NestJS failure modes explicitly (AuthGuard 401 via `@Public()`; double `collectDefaultMetrics` in tests) and Test C asserts both.
- Scope discipline: metrics confined to api + extraction-core; scope:pure packages untouched; boundary rule restated as acceptance.
- e2e asserts metric-family presence AND counter increments from the real pipeline, plus content-type.

**Concerns**
- **[HIGH] Test B contradicts the instrumentation location — the cache-miss assertion cannot pass.** Hit/miss counters are added inside `ExtractionCacheService.read` (Task 1 action), but metrics.e2e Test B overrides that service with a no-op mock ("Use the no-op cache so the count is deterministic", mirroring overrideProvider(ExtractionCacheService) from extraction.e2e-spec.ts:71-72). With the provider replaced, the REAL instrumented `read()` never executes, so `extraction_cache_misses_total` stays at 0 and Test B fails exactly where it claims determinism. (`extraction_total` survives because its increment lives in `ExtractionService.normalize`, which is not overridden.) Fix options: move hit/miss incrementation to the ExtractionService call site (around the read at lines 52-64 / post-write branch), or have Test B exercise the real cache against Prisma.
- **[MEDIUM] Registry topology is ambiguous and the worker context is unaddressed.** The API MetricsModule provides "a single Registry" while extraction-core counters live in "a small shared metrics file ... backed by a Registry" — unless these are explicitly the SAME registry instance, `MetricsController.scrape()` returning the API registry will not include extraction-core counters, defeating Tests A/B. Meanwhile `ExtractionService` is also instantiated by the worker DI context (extraction.processor.ts:40) and 07-04 modifies no worker file — which rules out constructor-injected counter providers (worker boot would fail to resolve them) and effectively mandates a plain module-level singleton export. The plan must pin one mechanism and state the worker consequence.
- **[MEDIUM] Objective vs tasks mismatch: "async job throughput/status" counters are promised** (objective sentence; CONTEXT D-05 lists them; RESEARCH Area D specified `extraction_jobs_total` + gauge) **but no task defines any job-status counter.** Either add the counter or amend the objective to record the deliberate drop — as written the deliverable under-delivers its own stated scope and D-05.
- **[LOW]** If the `setGlobalPrefix('v1', { exclude: ['metrics'] })` fallback is chosen, `apps/api/src/main.ts` is edited but absent from `files_modified`.

**Suggestions**
- Declare a single shared registry singleton exported from extraction-core, consumed by MetricsModule; note that worker-side increments land in the worker process registry and are not scraped (acceptable, documented).
- Relocate hit/miss instrumentation to the call site OR restructure Test B; add the job-status counter or trim the objective.

**Risk Assessment: MEDIUM** — achievable deliverable with good security/scope instincts, but the flagship verification (Test B) is self-contradictory as written and the registry wiring ambiguity invites an integration detour mid-execution.

---

### 07-05-PLAN.md — Reprocess endpoint + health Redis (cache invalidation policy)

**Summary**
Adds `invalidateByProductKey` (`deleteMany({where:{productKey}})`), `ReprocessDto` with XOR validation, `POST /v1/extraction/reprocess` (`@OptionalAuth()` + throttled) mirroring createJob's enqueue shape, `/v1/health` Redis reporting, and a five-case e2e including the D-07 prohibition grep gate. Reuse claims verify: productKey = `sha256(marketplace:url).slice(0,12)` + `queue.add('extract')` + `setJobProductKey` (extraction.controller.ts:56-70); the queue provider already exists (extraction.module.ts:34, `@InjectQueue(EXTRACTION_QUEUE)` at controller:31) so "no module change required" holds; `write` is a composite-key upsert (extraction-cache.service.ts:73-91) so multi-version rows justify deleteMany; SSRF mitigation is real (jobs.dto.ts:27-53 enforces https + `.temu.com` allowlist, rejects loopback/metadata).

**Strengths**
- ProductKey-only path correctly refuses to enqueue (worker derives raw itself via Playwright — extraction.processor.ts:77-80 — so no URL ⇒ no job), returning an explanatory payload instead of failing silently.
- XOR validation returning 422 `VALIDATION_FAILED` matches the established DTO convention (422 reserved for DTO, chart-hard stays 200 fail:true).
- Throttling the expensive mutation endpoint (H3) and the negative D-07 test (no TTL sweep/pruning/negative-cache) show unusual anti-scope-creep rigor; threat register honestly marks the anonymous-mutation residual risk accepted.
- deleteMany rationale tied to the verified composite unique key (multiple version rows per productKey).

**Concerns**
- **[MEDIUM] `IsAllowedMarketplaceUrlConstraint` is not exported.** jobs.dto.ts:31-32 declares the class WITHOUT `export`, and extraction-core's index doesn't re-export it. Task 1 says "Reuse the IsAllowedMarketplaceUrlConstraint from jobs.dto.ts for url validation (import it)" — that import fails to compile until the class is exported, and jobs.dto.ts is absent from `files_modified`.
- **[MEDIUM] The primary validation suggestion conflicts with a known repo constraint.** Plan suggests "class-level `@Validate` custom constraint", but class-validator 0.15.1's `@Validate` is PropertyDecorator-only in this repo — accumulated project knowledge records exactly this landmine and the workaround (custom IsXor constraints applied to an always-present property; STATE.md accumulated-context entry "[Phase ?]: Custom IsXor constraint applied to product property (class-validator 0.15.1 @Validate is PropertyDecorator-only)"). `@ValidateIf` (the parenthesized alternative) works, but the plan should mandate the proven pattern instead of offering the broken one first.
- **[MEDIUM] Health Redis ping inherits the maxRetriesPerRequest:null hang problem and has no automated coverage.** With the mandated mirror options, `await this.redis.ping()` pends indefinitely while Redis is down (commands don't reject), so the acceptance criterion "On Redis-down the endpoint returns redis:'down' without throwing" is unachievable without a bounded-timeout client (connectTimeout + race). Additionally Task 2's verify command runs the reprocess spec, which contains no health assertions — the three health acceptance criteria are checked by nothing automated.
- **[LOW]** Test E shares the `/reprocess` throttle bucket with Tests A-C (~3 prior calls in a describe-scoped shared app); the "21st call is 429" assertion still passes but earlier calls may also be 429, muddying the intended boundary. Fresh-app-per-test fixes this and 07-01's issue uniformly.
- **[LOW]** Test D's grep gate (`deleteMany.*EX|pruneExpired|negativeCache|ttl`, lowercase) is false-positive-prone heuristic; fine as advisory but shouldn't be the sole D-07 evidence.

**Suggestions**
- Add jobs.dto.ts to files_modified with an "export the constraint" step (or redeclare a Reprocess-local constraint).
- Specify `@ValidateIf`/IsXor-property XOR implementation explicitly.
- Give the health probe a bounded client (or Promise.race timeout) and add a minimal health assertion to some automated spec.

**Risk Assessment: MEDIUM** — well-grounded reuse of the Phase 6 pipeline with excellent scope control, but one compile-blocking import assumption, one known-decorator landmine, and a hanging/untested health path need amendments before execution.

---

### 07-06-PLAN.md — Fixture regression + V1-done gate + async insufficient-data + docs

**Summary**
Capstone verification: table-driven fixture regression suite (normal/mixed-units/malformed/incomplete/image-only) against `POST /v1/extraction/normalize`, scripted v1-done e2e (profile → normalize → evaluate → safe insufficient-data), extension of jobs.e2e-spec asserting `result.fail === true` on a COMPLETED job, plus `V1_DONE_MANUAL_CHECKLIST.md` and `EXTRACTOR_VERSIONING.md`. Ground truth verifies strongly: harness/fixtures at extraction.e2e-spec.ts:34-81; `createMockExtractor` exported from @fit/ai-extraction (src/index.ts:44) echoing `GEMINI_MODEL='gemini-3.6-flash'` (provider.ts:59, mock.ts:42) so the aiModelVersion echo assertion holds; DNS/fetch stubbing precedent at extraction.e2e-spec.ts:19-23,196-219; version constants EXTRACTOR_VERSION '0.1.0' (packages/extraction/src/types.ts:25), PARSER_VERSION '1.0.0' (packages/measurements/src/lib/types.ts:19), ENGINE_VERSION '1.0.0' (packages/types/src/lib/evaluation.ts:40); the async insufficient-data behavior is genuinely already true — processor returns UNSUPPORTED_URL `fail:true` as COMPLETED (extraction.processor.ts:55-74) and `getJob` surfaces result incl. cache fallback (extraction.controller.ts:82-100); UI components referenced by the checklist exist (InsufficientDataCard.tsx; EvaluationCard.tsx confidence 'insufficient' case at lines 70-71).

**Strengths**
- The image-only case is fully supported by existing, proven mock patterns — no new test infrastructure invented.
- Honest hybrid scoping of REQ-V1-DONE: automation covers the API loop; the browser half is a manual checklist referencing real components, with human sign-off flagged as unresolved rather than claimed.
- Extending (not rewriting) jobs.e2e-spec to lock fail:true-as-COMPLETED is exactly the right regression seam; the behavior it locks is verified real in the processor today.
- Versioning doc task targets constants that verifiably exist with the cited values, and correctly ties them to version-in-key invalidation + the 07-05 escape hatch.

**Concerns**
- **[MEDIUM] Step 4 asserts the wrong code path for insufficient-data evaluate.** `UNPARSEABLE_CHART` (422) is thrown ONLY on the inline `dto.sizes` path (fit.service.ts:77-84); the `normalizedSizes` path skips stage-1 normalization entirely (fit.service.ts:58-68), and a fail:true normalize response carries empty size shells — feeding those as normalizedSizes will NOT produce 422 UNPARSEABLE_CHART. The plan says "then POST /v1/fit/evaluate on those sizes → the service throws UNPARSEABLE_CHART"; the test must instead feed malformed raw rows via inline `sizes` to hit the asserted behavior. As written the step encodes a false mechanism.
- **[MEDIUM] The new jobs-spec case needs worker gating and a corrected trigger URL.** A job only reaches `completed` if a worker processes it; existing worker-dependent cases are gated behind `WORKER_RUNNING === 'true'` and Redis availability probes (jobs.e2e-spec.ts:40-55,202-203). Also the suggested trigger "adapter-unsupported / non-marketplace host" is contradictory: non-marketplace hosts are rejected 422 at the DTO allowlist (jobs.dto.ts:27-53) and never reach the queue — the enqueueable fail:true trigger is a `*.temu.com` URL that passes the host allowlist but fails `TemuAdapter.canHandle`'s goods-page shape (processor:54-74). Without the gating note, `npx nx test api` in a compose-less environment fails or hangs on poll loops.
- **[MEDIUM] v1-done Step 1 ignores auth.** `POST /v1/fit-profiles` is deliberately NOT `@Public()` (fit-profiles.controller.ts:13-17) — profile creation requires a Bearer token, and the spec plan never mentions register/login (the pattern exists in 07-01 Test B). Alternatively use the documented inline-profile path (fit.service.ts:45-49 supports `dto.profile`), but then say so; REQ-V1-DONE's "define a fit profile" leg is weaker via inline.
- **[LOW]** Docs task cites `AI_MODEL_VERSION`, which does not exist as a symbol anywhere; the actual cache-key model version constant is `GEMINI_MODEL` (@fit/ai-extraction provider.ts:59, consumed at extraction.service.ts:49). The doc should reference the real symbol.
- **[LOW]** Task 1 files list includes `docker/fixture/html/*.chart.txt` but frontmatter `files_modified` omits them (harmless since HTML fixtures are explicitly optional for the API-level spec, but the manifests disagree).

**Suggestions**
- Rewrite Step 4 to the inline-sizes path (or assert empty/no-recommendation semantics for the normalizedSizes variant explicitly).
- Gate the new jobs case behind the existing worker/Redis gates and specify the canHandle-failing temu.com URL shape.
- Add the register/login prerequisite to Step 1 or switch to inline-profile with a recorded rationale; rename AI_MODEL_VERSION → GEMINI_MODEL in the doc task.

**Risk Assessment: MEDIUM** — strongest reuse of proven patterns of all six plans; remaining risks are test-authoring details that encode wrong mechanisms (Step 4, trigger URL, auth prereq) which would fail loudly but cost an execution cycle to diagnose without plan-level corrections.

---

### Overall Risk Assessment (across plans)

The six plans form a coherent, well-sequenced hardening set with unusually high reference accuracy — nearly every file/line/mechanism claim checked out against source, and cross-plan dependencies (RATE_LIMITED/TOKEN_REVOKED codes, StructuredThrottlerGuard reuse, shared-file wave ordering) are explicit and conflict-free. Two HIGH findings are verification-invalidating as written (07-02 fail-open vs ioredis hang semantics; 07-04 metrics Test B mocking contradiction), and a cluster of MEDIUM items are cheap-to-fix plan amendments (dependency manifests, unexported symbol, decorator landmine, missing ip plumbing, e2e gating/ordering, wrong-path assertions). None threaten the phase architecture; all are amendable in PLAN.md before execution.

---

## Consensus Summary

Phase 7's plans faithfully operationalize decisions D-01..D-08 and map cleanly onto R012 SC1–SC5: 07-01→SC2, 07-03+07-04→SC3, 07-06 Tasks 1/3→SC4, 07-05→SC5 (+H2/H3 discretion), 07-06 Task 2+checklist→SC1, 07-02 closing the auth portion of R012. Wave ordering (1: 07-01; 2: 07-02/03; 3: 07-04; 4: 07-05/06) resolves every shared-file overlap correctly (extraction.service.ts 03→04; extraction-cache.service.ts 04→05; error-codes 01→02). Every plan ships its own automated gate, prohibitions consistently fence off D-01/D-07/R016/R020 creep, and the hybrid V1-done verification honestly separates automatable from manual coverage. The review found no architectural objections — findings concentrate in verification-design details, dependency manifests, and a handful of mechanisms that contradict library/runtime semantics (ioredis hang behavior, class-validator decorator rules, pino transport loading).

### Agreed Strengths
- Reference accuracy: line-level citations to auth.service.ts, extraction.service.ts, extraction.processor.ts, extraction-cache.service.ts, controllers, filters, and specs all verified correct — plans were written from the real code.
- Structured-error consistency across plans: RATE_LIMITED (429) from both the throttler guard (07-01) and lockout (07-02) flows through the same verified AllExceptionsFilter envelope; TOKEN_REVOKED declared where the shared envelope owns it.
- Reuse discipline: /reprocess funnels through the identical BullMQ worker + cache-write path (verified), fixture suites reuse the hermetic harness and vision mocks that demonstrably work, and the versioning doc documents constants that verifiably drive cache keys.
- Anti-scope-creep rigor: explicit D-07 prohibition with a negative test, no-email/SMTP and no-TTL-sweep fences repeated in every plan's must_haves.

### Agreed Concerns
- **[HIGH] 07-02:** fail-open degradation cannot work as specified — with the mandated `maxRetriesPerRequest: null` client (mirrored from RedisMappingService), Redis-down makes commands hang forever instead of rejecting; try/catch never fires and the unreachable-host acceptance test hangs/crashes rather than resolving. Needs a bounded-timeout/lazy-connect strategy.
- **[HIGH] 07-04:** metrics e2e Test B asserts a cache-miss counter through a no-op mock that replaces the instrumented `ExtractionCacheService.read` — the counter provably cannot increment; verification invalidated as written.
- **[MEDIUM] 07-01:** throttler-bucket sharing across describe-scoped tests (order-dependent Test C failure) and an ungated live-Postgres dependency in Test B.
- **[MEDIUM] 07-02:** register() lacks the ip parameter/wiring its own acceptance criteria require; lockout has no pre-check (argon2 cost per locked attempt, success clears lock, victim-lock DoS unacknowledged).
- **[MEDIUM] 07-03:** pino-pretty undeclared (runtime-only transport crash in dev bootstrap); nestjs-pino undeclared in extraction-core while its source imports it; app.module.ts missing from files_modified though it is the edit target.
- **[MEDIUM] 07-04:** registry ownership ambiguity between API MetricsModule and extraction-core metrics file (worker DI context also instantiates ExtractionService with no worker files modified); promised async-job throughput/status counters dropped from tasks.
- **[MEDIUM] 07-05:** IsAllowedMarketplaceUrlConstraint is unexported (import won't compile; jobs.dto.ts not in manifest); class-level `@Validate` suggestion violates the repo's known class-validator 0.15.1 PropertyDecorator-only constraint; health ping hangs when Redis is down and has no automated coverage.
- **[MEDIUM] 07-06:** v1-done Step 4 encodes the wrong evaluate path for UNPARSEABLE_CHART (inline sizes only); new jobs case lacks worker gating and names an impossible trigger (non-marketplace hosts are DTO-rejected before enqueue); fit-profiles step needs an auth prerequisite it doesn't mention.

### Divergent Views
- **SC#3 wording vs delivered scope:** Roadmap SC3 says structured logging/metrics exist "across API, worker, and extension flows," but user decision D-04 scopes pino to API+worker and no plan touches extension observability; the plans implicitly reinterpret "extension flows" as flows passing through the API. Defensible, but the gap vs the literal success criterion should be acknowledged at phase wrap-up, not discovered there.
- **07-04 objective vs tasks:** the objective promises async job throughput/status gauges that no task implements (research Area D had designed them). Internal tension within a single plan.
- **07-01 acceptance vs 07-05 reality:** "guards appear … nowhere else" is true only at wave 1; 07-05 deliberately extends the guard surface. Temporal, harmless if worded as staged.
- **SSRF discretion resolved by silence:** CONTEXT listed image-fetch SSRF tightening as planner-discretion deferred into Phase 7; no plan records the decision to rely on the existing `fetchImageCapped` guard + DTO allowlist (both verified real). Recording the "keep current guards" rationale in 07-05/07-06 docs would close the loop.
- **Automation vs human sign-off for REQ-V1-DONE:** roadmap SC1 reads as end-to-end verification, but the browser leg is a manual checklist by design (extension /jobs consumer deferred from Phase 6). The plans handle this honestly; reviewers should ensure phase completion criteria accept the hybrid.

## Verification coverage

Authority adapter: grep. Symbols cited by the plans were enumerated and resolved against the repo; symbols declared as new artifacts of this phase (AuthSecurityService, StructuredThrottlerGuard, ReprocessDto, invalidateByProductKey, MetricsController/Module/Interceptor, new specs/docs, LoggerModule wiring) are excluded as by-design future artifacts.

Totals: **66 symbols/checks resolved — 52 VERIFIED, 7 MISSING, 7 UNCHECKABLE.**

VERIFIED (representative ledger; file:line):
- AuthGuard global fail-closed APP_GUARD (app.module.ts:28); req.user population optional-auth branch (auth.guard.ts:61,73); @Public (auth.guard.ts:13); @OptionalAuth (auth.guard.ts:16)
- AllExceptionsFilter envelope `{statusCode,error:getResponse(),timestamp,path}` (all-exceptions.filter.ts:14-19)
- ErrorCodes existing members (error-codes.ts:1-10); INVALID_CREDENTIALS identical-shape constant (auth.service.ts:11-14)
- AuthService login 56-72 / register 35-54 / refresh 74-89; verifyAsync :77; signTokens :88,91-103; jti in refresh payload (:97-98)
- AuthController register/login routes (auth.controller.ts:17-28); AuthModule providers array (auth.module.ts:28-32); ioredis in api deps (apps/api/package.json:105)
- RedisMappingService client opts + setJobProductKey (redis-mapping.service.ts:16-26)
- createJob sha256 slice(0,12)+queue.add('extract')+setJobProductKey (extraction.controller.ts:50-73); @InjectQueue(EXTRACTION_QUEUE) (:31); BullModule.registerQueue (extraction.module.ts:34); getJob incl. cache fallback (extraction.controller.ts:82-106)
- ExtractionService: Logger :28; aiFallbackLogLine/ErrorLine 260-286; warn call 140-145; log call 173-180; cache read call-site 52-58; write branch 205-214; fetchImageCapped :106 + SSRF comments 102-105; GEMINI_MODEL cache-key usage :47-50
- ExtractionCacheService read 50-63 / write upsert 65-92 / readLatestByProductKey 102-109 / composite unique key :75
- ExtractionProcessor: Logger :37; error log 100-102; UNSUPPORTED_URL fail:true COMPLETED 55-74; result return :98; @Processor(EXTRACTION_QUEUE) :35; Playwright raw derivation :77-80
- Worker main.ts createApplicationContext :11 + console.log init :14; WorkerModule imports + shared ExtractionCoreModule (worker.module.ts:19-41); BullMQ maxRetriesPerRequest:null-required comment (worker.module.ts:16)
- API main.ts sequence setGlobalPrefix/useGlobalPipes/useGlobalFilters/enableCors/listen (main.ts:29-38); ConfigModule-first comment (app.module.ts:13-14)
- FitController.evaluate @OptionalAuth+@HttpCode(200) (fit.controller.ts:26-33); fit.service UNPARSEABLE_CHART inline-path only (fit.service.ts:77-84); normalizedSizes path skips stage-1 (fit.service.ts:58-68); inline dto.profile support (:45-49)
- jobs.dto.ts CreateJobDto + https/.temu.com allowlist constraint, loopback/metadata rejection (jobs.dto.ts:27-70)
- extraction.e2e-spec.ts harness 67-81, validRaw/chartHardRaw 34-52, DNS mock 19-23, fetch stub 196-219, aiModelVersion 'gemini-3.6-flash' :272-284; jobs.e2e-spec.ts existing cases 55-194 + Redis/WORKER_RUNNING skip gates 40-55,202-203
- Version constants: EXTRACTOR_VERSION '0.1.0' (packages/extraction/src/types.ts:25); PARSER_VERSION '1.0.0' (packages/measurements/src/lib/types.ts:19); ENGINE_VERSION '1.0.0' (packages/types/src/lib/evaluation.ts:40); GEMINI_MODEL 'gemini-3.6-flash' (packages/ai-extraction/src/provider.ts:59); createMockExtractor export (packages/ai-extraction/src/index.ts:44)
- Extension components exist: InsufficientDataCard.tsx; EvaluationCard.tsx confidence 'insufficient' case (EvaluationCard.tsx:63-74)
- fit-profiles controller prefix + NO @Public + POST (fit-profiles.controller.ts:13-17,34)
- docker/fixture/html contents (index.html, product/shirt-1.html, shirt-2.html, pants-1.html, temu-goods.html); docs/EXTRACTION.md fixture list (126-138); API_CONTRACT evaluate fields recommendedSize/confidence/warnings (docs/API_CONTRACT.md:60-71); DATA_MODEL confidence union incl 'insufficient' (docs/DATA_MODEL.md:101-107)
- Nx toolchain: nx.json plugins infer typecheck (@nx/js/typescript, nx.json:17-22) + lint (@nx/eslint/plugin) ; root check script `nx run-many -t typecheck build test lint` (package.json:8); api/worker package.json build/test targets
- STATE.md accumulated-context precedent: class-validator 0.15.1 `@Validate` is PropertyDecorator-only; IsXor-on-always-present-property workaround (STATE.md Accumulated Context)

MISSING (7) — grep-checked kinds, absent; none acknowledged as dynamic/new by the plans:
1. `IsAllowedMarketplaceUrlConstraint` export — class declared without `export` (jobs.dto.ts:31-32), absent from extraction-core index → 07-05's "import it" fails to compile; jobs.dto.ts not in files_modified. (Raised MEDIUM.)
2. `pino-pretty` dependency — zero occurrences in any package.json; 07-03 configures it as a transport target. (Raised MEDIUM.)
3. `nestjs-pino` in packages/extraction-core deps — plan adds only `pino`, while extraction.service.ts will import Logger from 'nestjs-pino'. (Raised MEDIUM.)
4. `AI_MODEL_VERSION` symbol — does not exist anywhere; actual constant is `GEMINI_MODEL`. (Raised LOW.)
5. Async job throughput/status metric definitions — absent from 07-04 tasks despite objective/D-05 promise. (Raised MEDIUM.)
6. `apps/api/src/app/app.module.ts` in 07-03 files_modified — edit target per Task 1 action but undeclared. (Raised MEDIUM.)
7. `register(email, password, ip)` signature + controller req.ip wiring — required by 07-02 acceptance criteria, unspecified in actions. (Raised MEDIUM.)

UNCHECKABLE (7) — grep cannot analyze these kinds; listed per contract, never treated as verified:
1. @nestjs/throttler v6 `getTracker` option signature (ExecutionContext arg) — library API; plan flags ASSUMED (RESEARCH A1).
2. @nestjs/throttler v6 `throwThrottlerException(context, throttler)` method name/signature — library API; plan flags ASSUMED.
3. @nestjs/throttler v6 `@Throttle({default:{limit,ttl}})` shape, per-route key composition, in-memory store lifetime — library internals; drives the MEDIUM test-ordering concern's uncertainty band.
4. nestjs-pino v4 headless ApplicationContext integration + pino transport worker-thread module resolution — runtime/library behavior; grounds the pino-pretty concern probabilistically, not certainly.
5. prom-client Registry exposition specifics (metrics() text format, content-type header) — library API.
6. ioredis offline-queue edge behavior beyond documented maxRetriesPerRequest:null semantics — partially evidenced in-repo (worker.module.ts:16 comment states null retries are REQUIRED so blocking commands don't fail), but exact disconnect/reject boundaries are library-runtime territory.
7. `npx nx test api -- <path/to/spec>` single-file passthrough form (Nx→Vitest filter forwarding) — CLI semantics, no direct in-repo precedent found in prior phase plans/scripts.

Not skipped: all other cited symbols were resolved. Under authority=grep there are no hard blocks; MISSING items above carry needs-acknowledgement concerns (none were acknowledged as new/dynamic by their plans except where noted).

---

## Inline Agent Review — Cycle 2 (2026-08-23T11:24:52+01:00)

Scope: verified every cycle-1 finding (2 HIGH + 25 actionable) against the REVISED plans' executable content (tasks/actions/acceptance_criteria/verify/must_haves/threat models/artifact lists), traced both HIGH fixes mechanically against ioredis semantics and the e2e harness mock boundaries, spot-checked newly cited symbols against source, and reviewed the three revision commits (043c725, 4a5686c, 2853520) for regressions.

### Cycle-1 Finding Disposition

| Finding | Severity | Verdict | Evidence (path:line in revised plan unless noted) |
|---------|----------|---------|---------------------------------------------------|
| 07-01 shared throttler store → order-dependent Test C | MEDIUM | FULLY RESOLVED | 07-01-PLAN.md:95 (fresh TestingModule/app per test, beforeEach/afterEach isolation rule); AC :102 |
| 07-01 Test B ungated live-Postgres dependency | MEDIUM | FULLY RESOLVED | 07-01-PLAN.md:97 (`SELECT 1` probe + `describe.skipIf(!hasDb)` mirroring jobs.e2e-spec.ts); AC :104 |
| 07-01 retryAfter ms vs seconds | LOW | FULLY RESOLVED | 07-01-PLAN.md:70 (`Math.ceil(ttl/1000)` mandated); AC :81; spec assert :96/:103 |
| 07-01 "nowhere else" guard-surface staleness | LOW | FULLY RESOLVED | 07-01-PLAN.md:80 ("at phase-wave-1 completion" + 07-05 wave-4 extension declared expected) |
| **07-02 fail-open contradicts ioredis hang semantics** | **HIGH** | **FULLY RESOLVED** | 07-02-PLAN.md:71-72 (dedicated client: `enableOfflineQueue:false`, `lazyConnect`, `connectTimeout:2000`, bounded `retryStrategy`, silent `'error'` listener + `withTimeout(1s)` Promise.race on EVERY public op; deviation rationale recorded in-action); ACs :85-89 (unreachable-host criterion reworded to bounded-latency resolution ≤ ~3.5s); Task 3 forever-pending fake proving wrapper fires :138; truth :160; T-07-02-03 rewritten :205. Mechanically sound — see trace (a) below |
| 07-02 register() lacks ip param/wiring | MEDIUM | FULLY RESOLVED | 07-02-PLAN.md:107 (`register(email, password, ip?)` signature change + `@Req()` req.ip wiring); AC :113; artifacts :27,:223 |
| 07-02 lockout only on failure path; no pre-check; DoS unacknowledged | MEDIUM | FULLY RESOLVED | 07-02-PLAN.md:106 (isLocked entry pre-check before argon2id); truth :21; AC :114; success-clears-lock documented decision :77; T-07-02-04 accepted-DoS record :206 |
| 07-02 key-naming drift | LOW | FULLY RESOLVED | 07-02-PLAN.md:74 (single scheme `fail:<scope>:<key>` / `lockout:<scope>:<key>` / `denylist:<jti>`); AC :86 |
| 07-02 revoke TTL ≈7d approximation | LOW | FULLY RESOLVED | 07-02-PLAN.md:109 (`exp − now` from verified payload); AC :116; threat row fixed in 4a5686c |
| 07-03 pino-pretty transport undeclared → dev bootstrap crash | MEDIUM | FULLY RESOLVED (by removal; explicit rejection rationale for the add-dep suggestion) | 07-03-PLAN.md:71 (NO transport target in ANY environment; plain pino JSON everywhere; pretty output external via `npx pino-pretty`); grep-gate AC :79; T-07-03-02 rewritten :159; rejection rationale in disposition table :185 |
| 07-03 nestjs-pino undeclared in extraction-core | MEDIUM | FULLY RESOLVED | 07-03-PLAN.md:95 (adds `nestjs-pino@4.6.1` + `pino@10.3.1` to packages/extraction-core deps); AC :101 |
| 07-03 app.module.ts missing from files_modified; main.ts conflation | MEDIUM | FULLY RESOLVED | 07-03-PLAN.md frontmatter :9 lists app.module.ts and drops apps/api/src/main.ts; Task 1 files :67; action names app.module.ts as target with main.ts explicitly untouched :72; AC :78 |
| 07-03 worker catch-path console.error inconsistency | LOW | FULLY RESOLVED | 07-03-PLAN.md:73 (documented pre-init exception; single sanctioned console statement); AC :80 |
| **07-04 Test B asserts cache-miss counter behind mocked-out service** | **HIGH** | **FULLY RESOLVED** | 07-04-PLAN.md:81 (hit/miss increments RELOCATED to the ExtractionService call site around `cache.read(...)`, real code verified at extraction.service.ts:52-64; extraction-cache.service.ts removed from files_modified); determinism note :109; AC :91; truth :27/:130; artifacts :198/:207. Mechanical trace passes — see trace (b) below |
| 07-04 registry topology ambiguous + worker DI context unaddressed | MEDIUM | FULLY RESOLVED | 07-04-PLAN.md:77 (module-level singleton Registry in packages/extraction-core/src/metrics.ts pinned; constructor-injected counter providers explicitly ruled out via worker-DI rationale; worker-not-scraped consequence documented); MetricsModule consumes same singleton :78; "no second new Registry()" AC :89; key_link :145 |
| 07-04 promised job throughput/status counters dropped | MEDIUM | FULLY RESOLVED | 07-04-PLAN.md:83 (`extraction_jobs_total{status="queued"}` incremented at createJob enqueue site); defined :77; asserted in Test B :109; ACs :91/:115; enqueue-side scoping decision recorded :48 |
| 07-04 main.ts missing if exclude fallback chosen | LOW | FULLY RESOLVED | 07-04-PLAN.md:79 (exclude mechanism pinned as THE mechanism, not a fallback); frontmatter :17 + Task 1 files :73 include apps/api/src/main.ts; AC :90 |
| 07-05 IsAllowedMarketplaceUrlConstraint unexported; jobs.dto.ts not in manifest | MEDIUM | FULLY RESOLVED | 07-05-PLAN.md:68 (export-keyword step citing jobs.dto.ts:31-32 exactly — re-verified still unexported in source this cycle); AC :78; jobs.dto.ts added to frontmatter :12 + Task 1 files :64 |
| 07-05 class-level `@Validate` suggestion violates repo constraint | MEDIUM | FULLY RESOLVED (decorator-kind pattern) — but see NEW finding N4 on the attachment point | 07-05-PLAN.md:69 (property-level `@Validate(IsReprocessTargetConstraint)` mandated ONLY; class-level forbidden; @ValidateIf demoted to fallback-only; STATE.md precedent cited); AC :80 |
| 07-05 health ping hangs under mirrored options; no automated coverage | MEDIUM | FULLY RESOLVED | 07-05-PLAN.md:98 (bounded dedicated client: offline queue off, connectTimeout 1000, retryStrategy null, silent error listener, 1500ms Promise.race); ACs :103-105; Test F added :99/:125/:134 |
| 07-05 Test E shares throttle bucket with Tests A-C | LOW | FULLY RESOLVED | 07-05-PLAN.md:119 (fresh TestingModule/app per test, mirroring 07-01's isolation rule); AC :128 |
| 07-05 grep gate false-positive-prone sole D-07 evidence | LOW | FULLY RESOLVED | 07-05-PLAN.md:123 (two-tier: structural prototype assertion authoritative; grep demoted to advisory); AC :132 |
| 07-06 Step 4 wrong evaluate path for UNPARSEABLE_CHART | MEDIUM | FULLY RESOLVED | 07-06-PLAN.md:96 (rewritten to the inline `sizes` dto path — verified against fit.service.ts:77-84 vs the normalizedSizes skip at :58-68; normalizedSizes variant explicitly not asserted); AC :103; key_links corrected :149 |
| 07-06 new jobs case lacks worker gating; impossible trigger URL | MEDIUM | FULLY RESOLVED | 07-06-PLAN.md:117 (WORKER_RUNNING + Redis probes mirroring jobs.e2e-spec.ts:40-55,202-203 — both gates verified present in source; trigger corrected to a temu.com URL passing the `.temu.com` host allowlist but failing `isTemuGoodsUrl`'s `/goods.html`+numeric-id shape — confirmed mechanically possible per temu.adapter.ts:54-62 and temu.adapter.test.ts:54); AC :122 |
| 07-06 v1-done Step 1 ignores auth | MEDIUM | FULLY RESOLVED | 07-06-PLAN.md:92-93 (register/login prerequisite with Bearer token on profile POST; real-profile leg deliberately chosen over inline dto.profile with rationale recorded); AC :100 |
| 07-06 docs cite nonexistent AI_MODEL_VERSION | LOW | FULLY RESOLVED | 07-06-PLAN.md:119 (`GEMINI_MODEL` = 'gemini-3.6-flash', provider.ts:59 — symbol re-verified in source; consumed at extraction.service.ts:47-50); artifacts :30; AC :124 |
| 07-06 docker fixture manifests disagree | LOW | FULLY RESOLVED | 07-06-PLAN.md:66 (optional HTML fixtures removed from the task list entirely; chart text embedded in spec; frontmatter and task manifests now agree) |

Divergent-view items from cycle 1 also dispositioned in executable content: SC3 "extension flows" gap recorded as SCOPE NOTE (07-03-PLAN.md:41); SSRF-discretion silence closed by DECISION RECORD T-07-05-04 (07-05-PLAN.md:193, disposition note :225); hybrid REQ-V1-DONE completion bar recorded in must_haves.unresolved.note (07-06-PLAN.md:164).

#### HIGH-fix mechanical traces

(a) **07-02 bounded-latency fail-open under Redis-down — PASSES.** With `enableOfflineQueue: false`, ioredis rejects commands immediately while disconnected instead of queueing them, so the indefinite-command-queue hang that defeated try/catch under the mirrored `maxRetriesPerRequest: null` (verified at redis-mapping.service.ts:17-20 and worker.module.ts:26) cannot recur; `lazyConnect + connectTimeout: 2000` bounds connection attempts; bounded `retryStrategy` returning null ends reconnect churn; the `withTimeout` (1s) Promise.race bounds half-open socket states where a command neither resolves nor rejects. Worst-case per-op latency ≈ max(immediate rejection, 1s wrapper) < the ~3.5s acceptance bound (:89). Option names are genuine ioredis options; exact disconnect/reject timing remains library-runtime territory (carried UNCHECKABLE), which the belt-and-braces wrapper covers. The unit gate proves BOTH degradation paths independently (rejecting spy AND forever-pending spy, :138). One residual defect in the wrapper contract found this cycle (new finding N6).

(b) **07-04 relocated counter increments through the harness as mocked — PASSES.** In metrics.e2e the harness overrides ONLY `ExtractionCacheService` (no-op) and the queue token; `ExtractionService` is NOT overridden, so the real `normalize` executes and the hit/miss increments at the read call site (extraction.service.ts:52-64 — hash-mismatch already returns null inside the REAL cache service, so call-site truthiness equals hit/miss semantics) fire regardless of which impl is bound; a no-op cache yields a deterministic miss. `extraction_total`'s post-write branch (:204-214) also executes on that miss path with the no-op `write`. `extraction_jobs_total` increments inside the REAL controller createJob after the stubbed `queue.add` resolves (extraction.controller.ts:61-66). Trace valid — but two NEW harness defects were introduced by the same revision (N1, N2 below).

### New Findings This Cycle

**Summary:** All 27 cycle-1 findings are resolved in executable content — including both HIGHs, whose fixes are mechanically correct against library semantics and the harness. The three revision commits are internally consistent with each other (wave renumber to 5 propagated into 07-VALIDATION.md by 2853520; no stale cross-references or broken acceptance-criteria references found). Six new MEDIUM findings emerged, all in verification-harness/degradation details introduced or exposed by the revision: two in 07-04's new e2e harness recipe, two in 07-05's health/XOR surface, one in 07-06's v1-done auth prerequisite, one in 07-02's timeout-wrapper contract; plus two LOW wording gaps. None invalidates an architecture decision; each has a small, precise PLAN.md amendment.

**Strengths**
- Disposition quality is high: every fix lives in actions/criteria/threat rows rather than table prose, and several dispositions carry real engineering rationale instead of checkbox edits (pino-pretty removal rationale; deviation-from-mirror rationale; enqueue-side job-counter scoping).
- The 07-02 client strategy is now textbook ioredis degradation design; its unit gate proves the timeout wrapper independently of rejection behavior.
- Revision hygiene: wave renumbering propagated consistently across plans and the validation ledger (2853520); the 07-01 guard-surface criterion now anticipates 07-05's extension instead of colliding with it.
- New negative-space rigor: the structural D-07 assertion (prototype method check) is strictly stronger than the old grep-only gate.

**Concerns**

- **[MEDIUM] N1 — 07-04 metrics.e2e harness sets the global prefix WITHOUT the exclude option, defeating its own unprefixed assertions.** Task 2 specifies the standard harness ending "setGlobalPrefix('v1') → … init()" (07-04-PLAN.md:107), then Tests A/C assert GET `/metrics` UNPREFIXED returns 200 (:108,:110). Without `{ exclude: ['metrics'] }`, Nest mounts `@Controller('metrics')` at `/v1/metrics` and an unprefixed GET returns 404 — Tests A/B/C all fail even though production main.ts is correctly amended (:79). The existing suites set plain `setGlobalPrefix('v1')` (extraction.e2e-spec.ts:76), so an executor copying the proven pattern reproduces the bug. Fix: the harness must call `app.setGlobalPrefix('v1', { exclude: ['metrics'] })`, mirroring Task 1's own pinned production mechanism.
- **[MEDIUM] N2 — 07-04 Test B's `/jobs` call reaches the REAL RedisMappingService and hangs without Redis.** Overriding the queue token stubs `queue.add`, but createJob then awaits `this.redisMapping.setJobProductKey(job.id, productKey)` (extraction.controller.ts:70 — verified). That provider owns a client constructed WITHOUT lazyConnect and WITH `maxRetriesPerRequest: null` (redis-mapping.service.ts:16-21), so in a compose-less run the SET queues indefinitely → Test B times out. Fix: additionally `overrideProvider(RedisMappingService)` with `{ setJobProductKey: async () => {}, getJobProductKey: async () => null }`, or gate the jobs leg behind the `hasRedis` probe like jobs.e2e-spec.ts:53-55.
- **[MEDIUM] N3 — 07-05 Test F (health) inherits an ungated live-Postgres dependency that contradicts its own "valid in both infra states" claim.** `HealthController.check()` awaits `prisma.$queryRaw SELECT 1` BEFORE the Redis probe (health.controller.ts:13 — verified); with Postgres absent the endpoint 500s and Test F's "200 with redis field" fails — the shape assertion holds for both REDIS states but not both DB states. The repo's established discipline gates such suites (the 07-01 Test B fix this phase already mandates; jobs.e2e-spec.ts:53-55). Fix: wrap Test F (or the suite) in `describe.skipIf(!hasDb)` with the same `SELECT 1` probe, or assert the redis field only when db is reachable.
- **[MEDIUM] N4 — ReprocessDto attaches the whole-object XOR constraint to an OPTIONAL property, contradicting the recorded reason the repo-proven pattern works.** Accumulated knowledge mandates applying whole-object constraints to an ALWAYS-PRESENT REQUIRED property because class-validator short-circuits/skips validators on undefined properties (STATE.md:82,:86; 04-03-SUMMARY.md:52 — the IsXor precedent used required `product`). ReprocessDto has NO required field, yet 07-05 pins `@Validate(IsReprocessTargetConstraint)` onto optional `productKey?` (07-05-PLAN.md:69) without pinning the decorator stack. If `productKey` carries `@IsOptional()` (the natural reading of "optional fields", matching the jobs.dto convention), the whole-object constraint is skipped precisely when productKey is absent — an empty body passes validation and Test C's 422 becomes unreachable. Fix: pin the stack explicitly — e.g., `productKey` declares ONLY `@Validate(IsReprocessTargetConstraint)` (no `@IsOptional()`), with per-field validators (@IsString/@IsUrl on other fields) guarded by `@ValidateIf((o) => o.<field> !== undefined)` — or attach the whole-object constraint to another always-declared property free of @IsOptional.
- **[MEDIUM] N5 — 07-06 v1-done.e2e requires live Postgres (real register/login/profile POSTs) with no availability gate.** Cycle 1 fixed exactly this exposure class in 07-01 Test B (`skipIf(!hasDb)`), but the newly specified auth prerequisite (07-06-PLAN.md:92-93) makes the whole v1-done spec DB-dependent while no probe/gate is specified anywhere in Task 2 (criteria :100, verify :107). Compose-less `npx nx test api -- …v1-done.e2e-spec.ts` fails rather than skips. Fix: mandate the `SELECT 1` probe + `describe.skipIf(!hasDb)` for the spec (skipping whole is correct — normalize/evaluate legs alone would not satisfy REQ-V1-DONE's profile leg).
- **[MEDIUM] N6 — 07-02 `withTimeout` does not handle the LOSING promise: a late rejection after the timer wins becomes an unhandled rejection that crashes Node ≥15 — during exactly the outage state the wrapper exists for.** Specified as "`Promise.race` against a timer that rejects" (07-02-PLAN.md:72). The forever-pending spy never settles so tests cannot surface it, but a half-open socket command that eventually rejects AFTER the 1s timer wins leaves an unhandled promise rejection (Node ≥15 default: process crash) — a self-DoS vector contradicting T-07-02-03's own intent ("can neither … wedge the auth flow"). Fix: one clause — attach a no-op catch to the losing promise (e.g., `p.catch(() => {})` before racing), added to the helper description in Task 1 action and to AC :87.
- **[LOW] N7 — 07-04 `extraction_total` placement wording is ambiguous and can silently drop failure counts.** "After the successful `cache.write` branch (around line 205)" (07-04-PLAN.md:82): the write branch sits INSIDE `if (!finalResult.fail)` (extraction.service.ts:204-214 — verified), so placing the increment inside that block never counts `fail:true` extractions despite labels carrying `fail:String(finalResult.fail)`. Specify: increment immediately AFTER the if-block, before the return (:216); note that early-return cache hits (:59-64) are intentionally uncounted.
- **[LOW] N8 — 07-02's unreachable-host acceptance criterion is authored by no task.** The criterion "point REDIS_URL at an unreachable host and confirm recordFailure/isRevoked resolve… within ~3.5 seconds" (07-02-PLAN.md:89) sits in Task 1, but Task 3's spec cases use rejecting/forever-pending SPIES only (:132-138) — no case constructs a real client against an unreachable URL. Add that real-client case to Task 3 (it already permits "a real ioredis pointed at the test Redis") or mark the criterion manual/integration so the executor isn't hunting for a nonexistent test.

**Suggestions**
- N1/N2: amend the 07-04 Task 2 harness sentence to include the exclude option and a RedisMappingService override (two one-line edits).
- N3/N5: reuse one shared infra-gating phrasing ("SELECT 1 probe + describe.skipIf(!hasDb)") verbatim across 07-05 Test F and 07-06 v1-done, matching 07-01 Test B.
- N4: quote the exact decorator stack for each ReprocessDto field in Task 1's action so no decorator discretion remains.
- N6: extend the withTimeout helper description and AC :87 with loser-promise catch handling; optionally assert in Task 3 that a late-rejecting spy produces no unhandled rejection (vitest unhandled-rejection assertion).
- N7/N8: wording-level amendments as described above.

**Risk Assessment: MEDIUM** — execution would now succeed functionally for most plans, but four of the six new MEDIUMs sit directly in verification gates (N1, N2, N3, N5) and would burn execution cycles on loud failures or hangs; N4 breaks Test C silently-by-convention; N6 is a latent production crash vector in the very degradation path this phase hardens. All are cheap, local PLAN.md amendments; none requires re-planning.

## Consensus Summary — Cycle 2

The revisions fully resolve both HIGH findings with mechanically verified fixes and all 25 actionable non-HIGH findings with evidence in executable content (not merely disposition prose). The plans are architecturally unchanged from cycle 1 and remain coherent, well-sequenced, and faithfully mapped to R012 SC1–SC5 and REQ-V1-DONE. Six new MEDIUM issues emerged, concentrated in e2e harness recipes (global-prefix exclude, Redis-backed provider reachability, Postgres availability gating) plus two subtle degradation-path details (XOR constraint attachment semantics; unhandled-rejection handling in the timeout wrapper). They follow one recognizable pattern: fixes that changed WHERE code runs (call-site instrumentation, real auth/profile legs, a new unprefixed controller) without re-auditing the harness recipes that must exercise them. No HIGH concerns remain.

### Agreed Strengths
- Both HIGH fixes verified mechanically: (a) 07-02's offline-queue-disabled + bounded-retry + race-timeout client genuinely bounds Redis-down latency and makes try/catch fail-open reachable again; (b) 07-04's call-site relocation makes the miss counter increment through the mocked harness exactly as Test B now asserts.
- Every cycle-1 fix landed in executable content (actions, acceptance criteria, threat rows, artifact lists) with explicit rationale where suggestions were rejected (pino-pretty).
- Revision hygiene: wave renumber propagated everywhere (2853520); the 07-01 guard-surface criterion and 07-05 guard extension no longer collide; no contradictions between edited sections outside the new findings above.

### Agreed Concerns
- [MEDIUM] N1 07-04 harness prefix excludes nothing → unprefixed /metrics 404s in Tests A-C.
- [MEDIUM] N2 07-04 Test B reaches real RedisMappingService.setJobProductKey → hangs without Redis.
- [MEDIUM] N3 07-05 Test F health 500s without Postgres despite the "both infra states" claim.
- [MEDIUM] N4 ReprocessDto XOR constraint on optional productKey? can be skipped when absent (Test C unreachable).
- [MEDIUM] N5 07-06 v1-done spec DB-dependent with no skipIf gate.
- [MEDIUM] N6 07-02 withTimeout loser-promise late rejection = unhandled-rejection crash vector.
- [LOW] N7 extraction_total placement ambiguity risks dropping fail:true counts.
- [LOW] N8 unreachable-host criterion authored by no task.

### Divergent Views
None material this cycle. One nuance worth recording: whether class-validator skips custom whole-object constraints on undefined properties intrinsically or only via @IsOptional conditions, the repo's own accumulated context (STATE.md:82,:86) treats undefined-property attachment as unreliable — so pinning the ReprocessDto decorator stack (N4) is warranted under either reading.

## Verification coverage — Cycle 2

Authority adapter: grep (+ direct file reads). Symbols declared under plans' "Artifacts this phase produces" excluded (AuthSecurityService, StructuredThrottlerGuard, ReprocessDto/IsReprocessTargetConstraint, invalidateByProductKey, metrics.ts/MetricsController/Module/Interceptor, all new specs/docs, ErrorCodes.RATE_LIMITED/TOKEN_REVOKED additions).

Totals: **24 checks — 19 VERIFIED, 0 MISSING, 0 AMBIGUOUS, 5 UNCHECKABLE.**

VERIFIED (representative ledger; file:line):
1. GEMINI_MODEL 'gemini-3.6-flash' (packages/ai-extraction/src/provider.ts:59; cache-key consumption at packages/extraction-core/src/extraction.service.ts:47-50)
2. IsAllowedMarketplaceUrlConstraint still declared WITHOUT export exactly at jobs.dto.ts:31-32 (grounds 07-05's export step); MARKETPLACE_URL_ALLOWLIST '.temu.com' suffix (jobs.dto.ts:27-29)
3. Temu trigger feasibility: isTemuGoodsUrl requires path /goods.html + numeric goods_id (packages/extraction/src/temu/temu.adapter.ts:54-62; temu.adapter.test.ts:46-58 incl. search.html rejection) → 07-06's corrected trigger passes the DTO host allowlist yet fails canHandle, enqueueable fail:true
4. RedisMappingService mirrored client opts (maxRetriesPerRequest:null, enableReadyCheck:false, no error listener) redis-mapping.service.ts:16-21; BullMQ null-retries requirement comment worker.module.ts:13-14,26
5. auth.service.ts register 35-54 (no ip), login 56-72, refresh 74-89, verifyAsync :77, signTokens call :88 / def :91-103, refresh jti :98, INVALID_CREDENTIALS constant :11-14
6. fit.service.ts inline-path UNPARSEABLE_CHART throw :77-84; normalizedSizes path skips stage-1 :58-68 (grounds 07-06 Step 4 correction)
7. extraction.service.ts Logger :28; cache-read call site :52-64 incl. early-return hit :59-64; write branch confined to `if (!finalResult.fail)` :204-214; helpers aiFallbackLogLine/ErrorLine :260-286
8. extraction-cache.service.ts read 50-63 (hash-mismatch → miss/null), write upsert 65-92 with composite unique key :75, readLatestByProductKey 102-109 (multi-row-per-productKey justifies deleteMany)
9. health.controller.ts @Public :10 and prisma SELECT 1 BEFORE return :13 (grounds N3)
10. jobs.e2e-spec.ts hasRedis skip gate :53-55 and WORKER_RUNNING gate :202-203 (grounds 07-06 gating fix)
11. fit-profiles.controller.ts NO @Public :13-17, @Post :34 (grounds 07-06 auth prerequisite)
12. ErrorCodes 7 existing members (error-codes.ts:1-10); APP_GUARD AuthGuard (app.module.ts:28); @OptionalAuth on normalize/jobs (extraction.controller.ts:35,51) and evaluate (fit.controller.ts:27)
13. worker main.ts createApplicationContext :11, init-line console.log :14, catch-path console.error :19 (grounds 07-03 exception)
14. extraction.controller.ts createJob sha256 slice(0,12)+queue.add('extract')+setJobProductKey :56-70 (grounds 07-04 job-counter site and N2)
15. STATE.md accumulated context: class-validator 0.15.1 @Validate PropertyDecorator-only + IsXor-on-required-property precedent (STATE.md:82,:86; corroborated by phases/02-api/02-04-SUMMARY.md:25 and phases/04-real-marketplace-adapter/04-03-SUMMARY.md:52) — grounds N4
16. Version pins internally consistent across plans and the RESEARCH Package Legitimacy Audit (@nestjs/throttler 6.5.0, nestjs-pino 4.6.1, pino 10.3.1, prom-client 15.1.3 — 07-RESEARCH.md:292-332,:663); COVERAGE.md unchanged-compatible (043c725 note)

UNCHECKABLE (5) — grep cannot analyze these kinds; listed per contract, never treated as verified:
1. ioredis runtime boundaries beyond documented semantics (exact reject timing of offline-queue-disabled commands mid-handshake; half-open socket behavior) — partially grounded in-repo (worker.module.ts comment) but library-runtime territory; the withTimeout wrapper exists precisely because of this residual.
2. npm registry existence/currency of pinned versions (throttler 6.5.0, nestjs-pino 4.6.1, pino 10.3.1, prom-client 15.1.3) — verified secondhand via RESEARCH's npm-view audit; no network authority available this cycle.
3. @nestjs/throttler v6 `getTracker` option shape and `throwThrottlerException(context, throttler)` method name/signature — carried from cycle 1; plan still flags ASSUMED (07-01-PLAN.md:70).
4. prom-client Registry.metrics() exposition format/content-type specifics — carried from cycle 1 (library API).
5. `npx nx test api -- <path/to/spec>` single-file passthrough form (Nx→Vitest filter forwarding) — carried from cycle 1; used uniformly by all six plans' verify commands, consistent with prior-phase practice.

Not skipped: all other symbols cited by the revised plans were resolved against source. No MISSING findings this cycle (all five cycle-1 MISSING items now have explicit remediation steps inside their plans' executable content).

---

## Inline Agent Review — Cycle 3 (2026-08-23T12:31:33+01:00)

Scope (final convergence): verified every N1–N8 fix from commit b8bebcb against the revised plans' executable content AND against source; traced the two semantic fixes mechanically against class-validator and Promise semantics; re-resolved all newly cited symbols by grep/direct read; swept all four edited plans plus 07-01/07-03 for contradictions, stale cross-references, and broken criteria.

### Cycle-2 Finding Disposition

| Finding | Severity | Verdict | Evidence (path:line in revised plan unless noted) |
|---------|----------|---------|---------------------------------------------------|
| N1 — metrics.e2e harness plain `setGlobalPrefix('v1')` → unprefixed /metrics 404s | MEDIUM | FULLY RESOLVED | 07-04-PLAN.md:107 (harness chain ends `setGlobalPrefix('v1', { exclude: ['metrics'] })`); :108 harness note 1 with rationale citing extraction.e2e-spec.ts:76; AC :114 asserts the exclude call. Source confirms extraction.e2e-spec.ts:76 uses the plain prefix, so a copy-the-proven-pattern executor WOULD have reproduced the bug — the note preempts exactly that. |
| N2 — Test B /jobs reaches real RedisMappingService → hangs without Redis | MEDIUM | FULLY RESOLVED | 07-04-PLAN.md:107 (`overrideProvider(RedisMappingService).useValue({ setJobProductKey: async () => {}, getJobProductKey: async () => null })`); :108 note 2; Test B wording :110; AC :114. Grounding re-verified in source: createJob awaits `setJobProductKey` at extraction.controller.ts:70 after the stubbed `queue.add` (:61-66); RedisMappingService is injected as a CLASS token (extraction.controller.ts:30, imported :11) so overrideProvider(class) binds; redis-mapping.service.ts:16-21 confirms `maxRetriesPerRequest: null`, no lazyConnect, no error listener. |
| N3 — Test F health 500s without Postgres despite "both infra states" claim | MEDIUM | FULLY RESOLVED | 07-05-PLAN.md:102 (Task 2 action mandates `describe.skipIf(!hasDb)` + SELECT 1 probe with corrected rationale), AC :108, Task 3 Test F :128, AC :137; "both infra states" corrected to "both REDIS states". Source re-verified: health.controller.ts:13 awaits `prisma.$queryRaw\`SELECT 1\`` before any return/probe — the DB-gate rationale is mechanically true. Cross-reference valid: 07-01-PLAN.md:97,:104 does define the identical Test B gate. |
| N4 — ReprocessDto whole-object XOR on optional productKey? can be skipped when absent | MEDIUM | FULLY RESOLVED | 07-05-PLAN.md:69-72 (exact decorator stack pinned: productKey carries ONLY `@Validate(IsReprocessTargetConstraint)`, NO @IsOptional; marketplace/url/externalId validators under `@ValidateIf((o) => o.<field> !== undefined)`); AC :83 pins the stack so an empty body yields 422 (Test C reachable); artifacts :213 updated consistently. Mechanical trace PASSES — see trace (a). |
| N5 — v1-done spec DB-dependent with no skipIf gate | MEDIUM | FULLY RESOLVED | 07-06-PLAN.md:92 (whole-spec gate mandated with shared phrasing + whole-spec-skip rationale), AC :100 (skip exits 0); disposition row :216. |
| N6 — withTimeout race loser late rejection = unhandled-rejection crash vector | MEDIUM | FULLY RESOLVED | 07-02-PLAN.md:72 (helper contract: `void p.catch(() => {})` BEFORE racing, p kept in the race, full Node ≥15 crash rationale); AC :87; Task 3 late-rejecting spy case :138 + AC :144 (vitest run-failure self-assertion); threat row T-07-02-03 :206; disposition :239. Mechanics correct — see trace (b). |
| N7 — extraction_total placement ambiguity risks dropping fail:true counts | LOW | FULLY RESOLVED | 07-04-PLAN.md:82 (increment immediately AFTER the if-block's closing brace, before the return at :216, NEVER inside it; early-return hits :59-64 documented uncounted-by-design); AC :91; artifacts :199. Source confirms: write branch confined to `if (!finalResult.fail)` at extraction.service.ts:204-214, return at :216 — post-block placement executes on BOTH fail paths. |
| N8 — unreachable-host ~3.5s criterion authored by no task | LOW | FULLY RESOLVED | 07-02-PLAN.md:139 (real-client case: REDIS_URL='redis://127.0.0.1:1' set before construction, restored after, resolution asserted within ~3.5s); AC :144 names it as the authoring test for Task 1's criterion; disposition :240. Feasibility trace passes — see trace (c). |

#### Cycle-3 mechanical traces

(a) **N4 class-validator trace — PASSES.** The app pipe (validation-pipe.ts:20-23) sets `whitelist: true, forbidNonWhitelisted: true, transform: true` and does NOT set `skipMissingProperties` (default false), so unconditioned validators execute even when the property value is undefined. With the pinned stack, `productKey` carries exactly one validation metadata entry (@Validate custom constraint) and NO condition decorators, so the whole-object XOR fires on EVERY validation of ReprocessDto — empty body ⇒ `(marketplace && url) || productKey` over all-undefined ⇒ false ⇒ exceptionFactory (:25-29) emits 422 VALIDATION_FAILED. whitelist:true keeps all four declared fields (each carries validation metadata — @Validate registers property metadata just like built-ins; jobs.dto.ts:68 shows the same @Validate-on-property precedent live in this repo), and forbidNonWhitelisted is moot for `{}`. Per-field `@ValidateIf(o => o.f !== undefined)` replicates @IsOptional's permission semantics without its short-circuit. Robust under EITHER reading of the undefined-vs-@IsOptional nuance flagged in cycle 2's divergent views: unconditioned constraints fire regardless of value, and the stack removes every conditional that could suppress them. Test B's `{productKey:'abc123'}` body also traces clean (constraint truthy → pass).

(b) **N6 loser-promise trace — PASSES.** Attaching `p.catch(() => {})` installs a rejection handler on p itself (its rejection becomes handled); the derived catch-promise RESOLVES and is discarded (no floating rejection); p remains an argument to Promise.race, so winner/loser semantics are unchanged. A command that rejects after the 1s timer won therefore hits the installed no-op instead of process-level unhandledRejection. The Task 3 late-rejecting spy (reject timer > timeout) exercises exactly this window, and vitest failing the run on unhandled rejections makes the case self-asserting.

(c) **N8 real-client feasibility — PASSES.** Port 1 on loopback refuses instantly (ECONNREFUSED, no connect hang); env var is read at construction so set-before-construct works; `lazyConnect:true` defers the connect to the first command; `enableOfflineQueue:false` rejects commands issued while disconnected; the withTimeout(1s) wrapper bounds any residual half-open state — worst case ≪ 3.5s; the silent 'error' listener keeps ECONNREFUSED off the unhandled-event path.

### New Findings This Cycle

**Summary:** All 8 cycle-2 findings are resolved in executable content with mechanically correct semantics; both prior HIGH fixes remain intact and untouched. Sweeping the four edited plans (+ 07-01/07-03 cross-plan consistency) found ONE new MEDIUM — the revision fixed N2's defect pattern in 07-04's harness but did not propagate it to 07-05's new reprocess spec, which has the identical exposure — plus one LOW payload-specification gap. No contradictions, stale cross-references, or broken criteria were found anywhere else: no stale "both infra states" outside disposition-table quotes of the old finding; 07-01's plain-prefix harness is unaffected by 07-04's exclude change (its endpoints stay prefixed); frontmatter/task/artifact manifests agree in all four edited plans; the pinned decorator stack is stated identically in Task 1 action, AC, and artifacts of 07-05.

- **[MEDIUM] N9 — 07-05 reprocess.e2e-spec hangs compose-less: url-bearing `/reprocess` calls reach the REAL `RedisMappingService.setJobProductKey`, and the N2 fix pattern was not propagated to this spec.** Task 1's planned handler enqueues then awaits `this.redisMapping.setJobProductKey(job.id, productKey)` (07-05-PLAN.md:76, mirroring verified extraction.controller.ts:70), but Task 3's harness overrides ONLY ExtractionCacheService + queue behavior (07-05-PLAN.md:122) — the real RedisMappingService client (`maxRetriesPerRequest: null`, redis-mapping.service.ts:16-21) queues the SET indefinitely without Redis, timing out Tests A (url-bearing POST, :123) and any url-bearing calls among Test E's first 20 accepted requests (:127). Unlike Test F, Tests A/C/D/E carry no infra gate, and the verify command (:141) expects exit 0 compose-less. This is the exact defect class fixed as N2 one plan earlier; only the instance was patched, not the pattern. Fix: add `overrideProvider(RedisMappingService)` with `{ setJobProductKey: async () => {}, getJobProductKey: async () => null }` to Task 3's harness sentence and acceptance criterion (:131), verbatim from 07-04's fix.
- **[LOW] N10 — v1-done Steps 3-4 do not name the mandatory evaluate payload legs.** EvaluateDto requires `product` always (evaluate.dto.ts:122 @IsDefined), EXACTLY-ONE-OF fitProfileId|profile (IsXor, :125; neither ⇒ 422 VALIDATION_FAILED per the constraint's `!!a !== !!b` semantics, evaluate.dto.ts:74), and exactly-one-of sizes|normalizedSizes (IsXor2, :126). A literal reading of Step 3 ("feeding the normalizedSizes from step 2", :95) or Step 4 (inline sizes, :96) omits the profile leg, which would 422 VALIDATION_FAILED instead of the asserted 200 / UNPARSEABLE_CHART codes. Mitigations keep this LOW: the failure mode is loud and self-describing (the validation message names the missing pair), "mirror the extension loop" plus docs/API_CONTRACT.md (in read_first) document the shape, and step 1 already captures token + profile id. Fix: one clause per step naming the leg (e.g., Step 3/4 send `fitProfileId` from step 1 with the Bearer token, or inline `profile`).

## Consensus Summary — Cycle 3

Three review cycles converge: Phase 7's plans are architecturally sound, faithfully mapped to R012 SC1–SC5 and REQ-V1-DONE, and now contain zero unresolved findings from cycles 1-2 — all 27 cycle-1 items (including both HIGHs) and all 8 cycle-2 items are verified fixed in executable content with correct library/runtime semantics (ioredis offline-queue behavior, Promise race loser handling, class-validator conditional-validation rules, Nest prefix exclusion, e2e harness mock boundaries). The revision quality is high: fixes landed as engineering decisions with recorded rationale rather than checkbox edits, and each fix was re-grounded against freshly re-read source rather than assumed. Exactly one actionable defect remains — N9, a missed propagation of the N2 fix pattern into 07-05's reprocess spec harness — which is a one-line PLAN.md amendment mirroring an already-agreed fix. After that amendment, the phase is execution-ready with no outstanding reviewer concerns.

### Agreed Strengths
- Both originally-HIGH mechanisms now carry belt-and-braces proofs at three levels: plan contract, unit-gate cases (rejecting + forever-pending + late-rejecting fakes + real closed-port client), and threat-model rows — degradation behavior is specified precisely enough to implement without discretion.
- N4's fix eliminates the entire class rather than the instance: no ReprocessDto field hides behind any conditional validator, making the XOR reachable by construction and Test C deterministic.
- Revision hygiene across b8bebcb: dispositions quote-and-correct stale wording ("both infra states"), cross-plan references (07-01's gate phrasing reused in 07-05/07-06) resolve to real text, and artifact/frontmatter manifests were updated in the same commit.
- The two remaining findings are propagation/polish items — evidence that the underlying design space is now fully explored.

### Agreed Concerns
- **[MEDIUM] N9 07-05:** reprocess.e2e-spec url-bearing legs hit the real RedisMappingService (`maxRetriesPerRequest: null`) and hang compose-less; needs the 07-04-style `overrideProvider(RedisMappingService)` stub added to Task 3's harness + AC.
- **[LOW] N10 07-06:** v1-done Steps 3-4 leave the required evaluate payload legs (product; exactly-one-of fitProfileId|profile) implicit; name the XOR leg per step to avoid one wasted debug cycle.

### Divergent Views
None material this cycle. One recorded nuance: N10 could be argued MEDIUM under cycle-1's precedent (test-authoring details encoding wrong mechanisms were rated MEDIUM), but it is distinguished by being loud, self-describing (the 422 message names the missing pair), pre-existing since cycle 1 rather than edit-introduced, and mitigated by the extension-loop analogy plus API_CONTRACT.md in read_first — hence LOW at final convergence, where manufacturing MEDIUMs from defensible readings is explicitly out of discipline.

## Verification coverage — Cycle 3

Authority adapter: grep (+ direct file reads). Symbols declared under plans' "Artifacts this phase produces" excluded (AuthSecurityService/withTimeout internals, IsReprocessTargetConstraint, ReprocessDto, metrics.ts/MetricsController/Module/Interceptor, invalidateByProductKey, all new specs/docs).

Totals: **24 checks — 17 VERIFIED, 0 MISSING, 0 AMBIGUOUS, 7 UNCHECKABLE.**

VERIFIED (representative ledger; file:line):
1. health.controller.ts:13 — SELECT 1 precedes probe/return (grounds N3 gating)
2. extraction.controller.ts:61-66 queue.add stubbed point; :70 awaited setJobProductKey (grounds N2/N9)
3. extraction.controller.ts:11,:30 — RedisMappingService injected as CLASS token (overrideProvider binds)
4. redis-mapping.service.ts:16-21 — maxRetriesPerRequest:null, enableReadyCheck:false, eager client, no error listener
5. extraction.service.ts:52-58 cache.read call site; :59-64 early-return hit; :204-214 write branch inside `if (!finalResult.fail)`; :216 return (grounds N7 placement)
6. extraction.service.ts:47-50 GEMINI_MODEL cache-key consumption
7. extraction.e2e-spec.ts:67-81 AppModule harness; :76 plain `setGlobalPrefix('v1')` (grounds N1 note)
8. jobs.e2e-spec.ts:40-55 redisAvailable probe + describe.skipIf(!hasRedis); :200-203 WORKER_RUNNING gate (grounds N3/N5 shared phrasing)
9. jobs.dto.ts:31-32 IsAllowedMarketplaceUrlConstraint still WITHOUT export (grounds 07-05 export step); :68 property-level @Validate precedent
10. validation-pipe.ts:20-23 — whitelist/forbidNonWhitelisted/transform, NO skipMissingProperties (grounds N4 trace)
11. STATE.md:82,:86 accumulated class-validator context (PropertyDecorator-only @Validate; IsXor on always-present property)
12. fit.service.ts:38-49 profile resolution precedes sizes branch; :58-68 normalizedSizes skips stage-1; :77-84 inline-path UNPARSEABLE_CHART throw (grounds 07-06 Step 4 correction)
13. evaluate.dto.ts:111-127 EvaluateDto contract — product @IsDefined, IsXor(fitProfileId|profile) exactly-one semantics (:74), IsXor2(sizes|normalizedSizes), optional inline profile (grounds N10)
14. main.ts:31-32 production change sites (plain prefix + global pipe) for 07-04 Task 1
15. 07-01-PLAN.md:97,:104 — Test B `SELECT 1` probe + describe.skipIf(!hasDb) gate exists as cited by 07-05/07-06 fixes
16. b8bebcb diff — all four plans' edits confirmed present verbatim in current working tree (no post-commit drift)
17. Cross-plan grep sweep — no stale "both infra states"/"AI_MODEL_VERSION"/post-cache-write placement remnants outside disposition quotes; 07-01/07-03 untouched sections remain consistent with revised siblings

UNCHECKABLE (7) — grep cannot analyze these kinds; listed per contract, never treated as verified:
1. ioredis runtime boundaries beyond documented semantics (exact reject timing with enableOfflineQueue:false mid-handshake; half-open sockets) — carried from cycle 2; the withTimeout wrapper exists precisely because of this residual.
2. npm registry currency of pinned versions (throttler 6.5.0, nestjs-pino 4.6.1, pino 10.3.1, prom-client 15.1.3) — carried; secondhand via RESEARCH audit only.
3. @nestjs/throttler v6 getTracker/throwThrottlerException/@Throttle shapes — carried; plan flags ASSUMED.
4. prom-client Registry exposition format/content-type specifics — carried (library API).
5. `npx nx test api -- <spec>` single-file passthrough — carried; used uniformly, consistent with prior-phase practice.
6. Vitest unhandled-rejection run-failure semantics (grounds 07-02's late-rejecting-spy self-assertion) — documented tool behavior; no in-repo runtime proof available to grep.
7. Nest `setGlobalPrefix` exclude-option mount semantics (framework API) — stable documented surface, and the identical mechanism is pinned in both production main.ts and the test harness, so parity holds regardless; exact mount behavior unverifiable by grep.

Not skipped: all other symbols cited by the cycle-3 revisions were resolved against source.

---

## Inline Agent Review — Cycle 4 (2026-08-23T13:58:12+01:00)

Scope (final convergence verification): verified the two cycle-3 findings (N9 MEDIUM, N10 LOW) against the revised plans' executable content AND against source anchors (redis-mapping.service.ts:16-21; evaluate.dto.ts:74,:122,:125), traced both fixes mechanically (DI override binding + ioredis offline-queue semantics; class-validator constraint satisfaction per step payload), grep/direct-read resolved every newly cited symbol, reviewed the full a7989c1 diff hunk-by-hunk, and swept both edited plans for contradictions, stale references, and broken criteria. Cycles 1–3 dispositions not re-litigated.

### Cycle-3 Finding Disposition

| Finding | Severity | Verdict | Evidence (path:line in revised plan unless noted) |
|---------|----------|---------|---------------------------------------------------|
| N9 — reprocess.e2e-spec url-bearing legs hit the REAL RedisMappingService.setJobProductKey and hang compose-less | MEDIUM | FULLY RESOLVED | 07-05-PLAN.md:122 (harness mandates `overrideProvider(RedisMappingService).useValue({ setJobProductKey: async () => {}, getJobProductKey: async () => null })` — string-identical to the pinned 07-04-PLAN.md:107 N2 fix; mandatory-override rationale in-action citing redis-mapping.service.ts:16-21); AC :131 asserts ALL THREE overrides incl. the RedisMappingService stub; disposition row :229. Mechanical trace PASSES — see trace (a). |
| N10 — v1-done Steps 3–4 omit the mandatory evaluate payload legs (product; exactly-one-of fitProfileId\|profile) | LOW | FULLY RESOLVED | 07-06-PLAN.md:95 (Step 3: `product` + Step-1 `fitProfileId` as its XOR leg + Bearer token); :96 (Step 4: `product` + inline `profile` — the opposite leg, consistent with its inline-sizes design); ACs :102-103 assert both payload shapes; disposition row :217. Validation trace PASSES — see trace (b). |

#### Cycle-4 mechanical traces

(a) **N9 override prevents the hang — PASSES.** The planned handler awaits `setJobProductKey(job.id, productKey)` whenever `dto.url` is present (07-05-PLAN.md:76, mirroring verified extraction.controller.ts:70); the real service's client is eager with `maxRetriesPerRequest: null` (redis-mapping.service.ts:17-20 — re-verified), so without the override those SETs queue indefinitely compose-less and Test A times out. RedisMappingService is injected as a CLASS token (extraction.controller.ts:11 import, :30 ctor param — re-verified), so `overrideProvider(RedisMappingService)` binds the whole provider; the stub's method names/signatures match the real ones (setJobProductKey(jobId, productKey) / getJobProductKey(jobId), redis-mapping.service.ts:24-30) and resolve immediately — Test A reaches its asserted `{invalidated:true,status:'queued',jobId}` envelope with zero Redis. Binding precedent is in-repo: extraction.e2e-spec.ts:71-72 overrides ExtractionCacheService the same way. No collateral damage: Test F's health probe instantiates its OWN bounded dedicated ioredis client inside the controller (07-05-PLAN.md:101), not the overridden provider; Tests B/C/D never enqueue; Test E's 21 calls flow through the same stub.

(b) **N10 payloads validate — PASSES.** EvaluateDto requires `product` always (@IsDefined, evaluate.dto.ts:122) and carries both whole-object XOR decorators on it (@IsXor(['fitProfileId','profile']) :125; @IsXor2(['sizes','normalizedSizes']) :126). Step 3 sends product + fitProfileId (optional string field :112-115, captured from Step 1) + normalizedSizes from Step 2: `!!fitProfileId !== !!profile` → true; `!!sizes !== !!normalizedSizes` → true; nested validators clean → handler reached → the 200 recommendedSize/per-measurement-status/confidence/warnings assertions are reachable. The mandated Step-1 Bearer token matters because fitProfileId is validated against the JWT at the service level (dto doc comment :99-101) — same user, so it passes. Step 4 sends product + inline `profile` + raw malformed `sizes`: opposite legs both satisfied → reaches the dto.sizes path where stage-1 normalization throws UNPARSEABLE_CHART (fit.service.ts:77-84) → the asserted 422 is reachable. The inline object is constructible from material the spec already builds: InlineProfileDto extends CreateProfileDto (inline-profile.dto.ts:9), i.e., the exact body Step 1 already POSTs to /v1/fit-profiles. Citation nuance (non-actionable): ":74" resolves to IsXor2Constraint.validate's `!!obj[a] !== !!obj[b]`; the IsXorConstraint twin carrying the byte-identical expression sits at :33 — either line proves the exactly-one-of semantics the fix relies on.

### New Findings This Cycle

None. Sweep performed: (1) the full a7989c1 diff was checked hunk-by-hunk — both edits live in executable content (07-05 Task 3 action+AC; 07-06 Task 2 Steps 3-4 + ACs) plus two matching disposition-table rows, with no drive-by changes; (2) action↔AC consistency post-edit holds in both plans (the three overrides are enumerated identically in 07-05 action :122 and AC :131; the payload shapes are stated identically in 07-06 steps :95-96 and ACs :102-103); (3) no stale references introduced — the new "pattern pinned in metrics.e2e-spec.ts" cross-reference is wave-safe because 07-05's frontmatter depends_on includes 07-04 (07-05-PLAN.md:6-8), so that spec exists before it is referenced; (4) no contradictions with untouched sibling content (the isolation-rule sentence survives intact alongside the new override; 07-06 must_haves/key_links remain accurate; Test F is unaffected by the new override); (5) grep across .planning/phases/07-hardening confirms no other spec harness retains the un-overridden RedisMappingService exposure — only 07-04:107 and 07-05:122 pin the pattern, everything else is historical quotation. No HIGH, MEDIUM, or LOW findings opened.

## Consensus Summary — Cycle 4

Four cycles converge with ZERO outstanding actionable findings; final verdict: APPROVED — execution-ready. Every finding across cycles 1-3 (2 HIGH, 35 MEDIUM/LOW items) is verified fixed in executable content with mechanically correct semantics; the final two (N9, N10) landed in a7989c1 exactly as prescribed — N9 copied the already-proven 07-04 override verbatim into 07-05's harness and acceptance criterion, and N10 named the concrete XOR leg plus required `product` for each step with matching acceptance criteria. All newly cited source anchors resolve (redis-mapping.service.ts:16-21/:24-30; extraction.controller.ts:11/:30/:70; evaluate.dto.ts:74/:99-127; inline-profile.dto.ts:9; 07-04-PLAN.md:107). No architectural objections, no unresolved reviewer concerns, and no remaining propagation gaps of the N2 defect pattern anywhere in the six plans.

### Agreed Strengths
- N9's fix is instance-vs-class done right: verbatim copy of the proven pattern, mandatory-flagged rationale quoting the exact hang mechanism (`maxRetriesPerRequest: null` offline queuing), and an acceptance criterion that fails loudly if any of the three harness overrides regresses.
- N10's fix removes the ambiguity completely at near-zero cost: each step names its own leg (`fitProfileId` + Bearer vs inline `profile`), the two steps deliberately exercise OPPOSITE XOR legs, and the ACs encode the payload shapes so an executor cannot silently drop them.
- Revision hygiene of a7989c1 matches prior cycles: edits confined to executable content, disposition rows added in the same commit, no drift elsewhere in either plan.

### Agreed Concerns
None outstanding. (Cycle-3 N9/N10 both FULLY RESOLVED this cycle; all earlier findings were FULLY RESOLVED in cycles 2-3.)

### Divergent Views
None material. One recorded nuance, non-actionable: 07-06 cites "evaluate.dto.ts:…,:74" for the XOR semantics, where line 74 is the IsXor2Constraint (sizes|normalizedSizes) twin and the fitProfileId|profile twin lives at line 33 — byte-identical expressions, so the claim holds under either reading.

## Verification coverage — Cycle 4

Authority adapter: grep (+ direct file reads). Symbols declared under plans' "Artifacts this phase produces" excluded (reprocess.e2e-spec.ts, v1-done.e2e-spec.ts, fixtures spec, docs, ReprocessDto/IsReprocessTargetConstraint internals). Historical quotes inside REVIEWS.md disposition tables excluded from symbol resolution (they quote superseded text by design).

Totals: **17 checks — 17 VERIFIED, 0 MISSING, 0 AMBIGUOUS, 0 UNCHECKABLE (0 new; 7 carried forward from cycles 1-3, none newly cited by this diff).**

VERIFIED ledger:
1. redis-mapping.service.ts:16-21 — eager client, `maxRetriesPerRequest: null` (:18), enableReadyCheck:false, no lazyConnect/error listener (grounds N9 rationale)
2. redis-mapping.service.ts:24-30 — setJobProductKey(jobId, productKey) / getJobProductKey(jobId) names+signatures match the stub `{ setJobProductKey, getJobProductKey }`
3. extraction.controller.ts:70 — awaited setJobProductKey after queue.add (hang site mirrored by 07-05's planned handler :76)
4. extraction.controller.ts:11,:30 — RedisMappingService injected as CLASS token (overrideProvider binds)
5. 07-04-PLAN.md:107 — pinned override string exists; 07-05-PLAN.md:122's copy is string-identical (verbatim claim TRUE)
6. Nest TestingModule.overrideProvider class-token binding — VERIFIED via in-repo precedent (extraction.e2e-spec.ts:71-72 overrides ExtractionCacheService identically)
7. N9 trace: stub resolves immediately; Test A reaches its asserted envelope compose-less; Test F independent (health controller's own bounded client, 07-05-PLAN.md:101); Tests B/C/D non-enqueueing; Test E stubbed identically
8. evaluate.dto.ts:122 @IsDefined product (required always)
9. evaluate.dto.ts:125 @IsXor(['fitProfileId','profile'])
10. evaluate.dto.ts:74 `!!obj[a] !== !!obj[b]` exactly-one-of semantics (note: IsXor2 twin; IsXor twin at :33, byte-identical expression)
11. evaluate.dto.ts:112-115 optional string fitProfileId; :99-101 doc comment — validated against the JWT at service level (Step-1 token coherence)
12. evaluate.dto.ts:117-120 inline `profile?: InlineProfileDto` under @ValidateNested
13. inline-profile.dto.ts:9 — InlineProfileDto extends CreateProfileDto (Step-4 inline object = Step-1 profile-POST body shape; constructible)
14. N10 trace: Step 3 payload (product + fitProfileId + normalizedSizes) satisfies @IsDefined + both XORs → 200 assertions reachable; Step 4 payload (product + profile + sizes) → dto.sizes path → UNPARSEABLE_CHART 422 (fit.service.ts:77-84, carried from cycle-3 ledger)
15. 07-05-PLAN.md action↔AC consistency post-edit (:122 ↔ :131, all three overrides)
16. 07-06-PLAN.md steps↔ACs consistency post-edit (:95-96 ↔ :102-103, payload shapes); disposition row :217 present
17. 07-05-PLAN.md:6-8 depends_on includes 07-04 (wave-safety of the metrics.e2e-spec.ts cross-reference)

UNCHECKABLE: 0 new. Carried from cycles 1-3 unchanged (library/runtime territory; none newly cited by a7989c1): ioredis disconnect/reject timing beyond documented semantics; npm registry currency of pinned versions; @nestjs/throttler v6 getTracker/throwThrottlerException/@Throttle shapes; prom-client Registry exposition specifics; `npx nx test api -- <spec>` single-file passthrough; vitest unhandled-rejection run-failure semantics; Nest setGlobalPrefix exclude-option mount semantics.

Not skipped: every symbol newly cited by the a7989c1 diff was resolved against source; signature-shape checks (stub vs real methods) verified by direct read.
