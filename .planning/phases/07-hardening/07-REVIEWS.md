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
