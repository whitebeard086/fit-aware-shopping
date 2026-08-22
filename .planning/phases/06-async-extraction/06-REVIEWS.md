---
phase: 06-async-extraction
slug: async-extraction
reviewers: [inline-self]
reviewed_at: 2026-08-22T16:30:00+00:00
plans_reviewed:
  - 06-01-PLAN.md
  - 06-02-PLAN.md
  - 06-03-PLAN.md
review_type: source-grounded-adversarial (inline, no external AI)
---

# Phase 6 (Async Extraction) - Plan Review

> All claims below were traced to source. Verdicts: VERIFIED / MISSING / AMBIGUOUS / UNCHECKABLE are listed in the Verification Coverage section. No external AI CLI was used; this is an inline self-review.

## Plan 06-01 - End-to-end async tracer (promote @fit/extraction-core, API jobs + worker)

### Summary
A well-structured tracer that promotes the synchronous extraction orchestration into a new `scope:app` library `@fit/extraction-core`, wires `POST /v1/extraction/jobs` + `GET /v1/extraction/jobs/:id`, scaffolds a headless NestJS `apps/worker`, and proves one real job end-to-end. The central architectural move (promote rather than duplicate/import) is correctly justified by the actual eslint boundary (`eslint.config.mjs:42` - `scope:app` may only depend on libs tagged `scope:pure|app|infra|extraction`; an untagged `apps/api` therefore fails the constraint). Source-grounding of the cited symbols is strong: `ExtractionService.normalize` (`apps/api/.../extraction.service.ts:31`), the `RawProductData`/`ExtractionResultDto` shapes, the `PageContext.click` void contract (`page-context.ts:30`), and the un-awaited `page.click(sizeGuideTrigger)` (`temu.adapter.ts:322`) all exist as described. Two gaps remain: a runtime dependency (`jsdom`) is undeclared, and the promised worker fixture test has no fixture to run against.

### Strengths
- Boundary analysis is accurate and load-bearing (verified `eslint.config.mjs:30-44`; `ai-extraction`=scope:app, `extraction`=scope:extraction, `db`=scope:infra all confirmed in their `project.json`).
- Click-contract change to `Promise<void>` is necessary and correctly located (`page-context.ts:30`, `temu.adapter.ts:322`, extension `extract.ts:25`).
- DTO/service move with import re-pointing (including the `ErrorCodes` re-point) is explicit and acknowledged.
- Legitimacy audit for the four external packages is addressed; versions are pinned.
- `parseRawDataScript` reads the `window.rawData=` script via `querySelectorAll('script')` textContent (`raw-data.ts:102-122`), NOT `window.rawData` directly - so the jsdom-backed `PlaywrightPageContext` genuinely reuses the adapter unchanged (ADR-006 holds).

### Concerns
- **MEDIUM - `jsdom` is an undeclared runtime dependency for the worker.** `apps/worker/src/app/playwright-extraction.ts` imports `JSDOM` from `jsdom`. `jsdom` is only transitive via `vitest` (a devDependency) and is NOT listed in `pnpm-workspace.yaml:6` `onlyBuiltDependencies` nor added by 06-01 step 6 (which adds `playwright` but not `jsdom`). The worker Dockerfile is copied from `docker/api/Dockerfile`, which runs `pnpm install --frozen-lockfile --prod` (`docker/api/Dockerfile:47`), so a transitive dev-only `jsdom` would be pruned -> worker crashes at runtime with `Cannot find module 'jsdom'`. Fix: add `jsdom` as a declared runtime dependency (`pnpm add -w jsdom`) in 06-01 step 6. Mechanism: runtime module resolution failure in the container.
- **MEDIUM - No Temu fixture exists for the worker mapping spec.** 06-01 Task 2 step 2 says "load a saved Temu `.htm` fixture via `page.setContent` (reuse `docker/fixture/html` or a fixtures dir)". `docker/fixture/html` contains only `index.html` and `product/` - there is NO Temu `.htm` (`glob docker/fixture/html/*temu*` -> none). The plan never adds a task to capture one, so the promised automated `PlaywrightPageContext` test cannot run without manual fixture creation. Mechanism: missing test data -> coverage C4 automated branch is unfulfilled.
- **LOW - `this.queue.add(EXTRACTION_QUEUE, {...})` uses the queue name as the BullMQ job name.** `Queue.add(name, data, opts)` - harmless because `@Processor(EXTRACTION_QUEUE)` processes by queue, not job name, but it is a smell. Prefer a descriptive job name.
- **LOW - Moved DTOs may have importers outside `extraction/`.** `ExtractionResultDto`/`NormalizeDto` are moved to `@fit/extraction-core`. 06-01 step 2 says "grep ... and update existing `*.spec/e2e` imports" but does not enumerate other modules (e.g. `fit`/evaluate) that may import them. The plan acknowledges the grep, so risk is contained but not enumerated.

### Suggestions
- Add `jsdom` (and confirm `playwright`) as explicit runtime deps; do not rely on `shamefullyHoist` + transitive dev deps surviving `--prod`.
- Add an explicit task to capture/save a Temu `goods.html` snapshot (or a minimal synthetic one that exercises `parseRawDataScript` + size-guide reveal) so the worker mapping spec and the 06-03 e2e have real input.
- Name the BullMQ job explicitly (e.g. `'extract'`) instead of reusing `EXTRACTION_QUEUE`.

### Risk Assessment
**MEDIUM** - architecture and symbol citations are sound; the two MEDIUM gaps (jsdom runtime dep, missing fixture) are fixable and caught by the 06-03 e2e, but the PLAN.md files do not yet incorporate the fixes.
---

## Plan elevation note

Plans 06-02 and 06-03 are reviewed below. The 06-01 review above stands as the primary source-grounding for the shared symbols.

## Plan 06-02 - Retry/backoff + cache-fallback durability

### Summary
Implements R011 SC3: env-configurable `defaultJobOptions` (3 attempts, exponential backoff, retained completions/failures), the D-04 throw/return split in the processor, a `RedisMappingService` (`jobId->productKey`), `readLatestByProductKey`, and the GET cache-fallback. The design faithfully implements RESEARCH Pitfall 5 / D-03 and the service contract (a `fail:true` result is returned, never thrown - matching `extraction.service.ts:201` cache-write guard). Source-grounding verified: `ExtractionCacheService.read`/`write` (`extraction-cache.service.ts:47-89`), `computeRawInputHash`, and the `ExtractionCache` Prisma model (`packages/db/prisma/schema.prisma:36`) all exist.

### Strengths
- D-04 split is precise and matches the existing service behavior (only `!finalResult.fail` rows are cached, so `readLatestByProductKey` newest-row is always canonical).
- `defaultJobOptions` identical in both apps and env-tunable (`EXTRACTION_JOB_ATTEMPTS` / `EXTRACTION_JOB_BACKOFF_MS`) - good operability.
- GET fallback chain (BullMQ job -> Redis mapping -> `readLatestByProductKey`) guarantees a completed result is never lost.
- Threat register is consistent with 06-01; no HIGH threats.

### Concerns
- **MEDIUM - `buildNormalizeDto(raw)` helper is referenced but never given a home.** 06-02 Task 1 step 2 writes `const dto = buildNormalizeDto(raw);` and 06-01 step 5 says "build a NormalizeDto ... verbatim from raw", but neither plan declares where `buildNormalizeDto` lives (worker? extraction-core?). The processor must construct a `NormalizeDto` whose `extractionMethod` is one of `['ssr-state','dom','dom-reveal','image-chart']` (`normalize.dto.ts:56`) - `RawProductData.extractionMethod` is typed `string`, so a thin mapper is needed and must be defined. Mechanism: undefined symbol at implementation time.
- **LOW - Job-id keying in `RedisMappingService`.** `createJob` calls `setJobProductKey(job.id, productKey)` where `job.id` may be `string | number | undefined` in BullMQ depending on whether an id was assigned. If `undefined` at the moment of `add`, the mapping key becomes `extraction-job:undefined:pk`. Add an assertion / use the returned `job.id` after `await add(...)`. Low risk but worth a guard.
- **LOW - SC3 cache-hit test is hand-waved.** 06-02 Task 2 step 5(c) says "spy on PlaywrightExtraction.extract ... assert the second job returns the cached result without a second Playwright navigation". Spying on a DI-injected class method requires overriding the `PlaywrightExtraction` provider in the test module (not a plain jest.spyOn of a module function). The plan should specify the override approach so the test is implementable.

### Suggestions
- Define `buildNormalizeDto` explicitly (recommend it live in `apps/worker/src/app/playwright-extraction.ts` or a small mapper in `@fit/extraction-core`) and reference it by name in both plans.
- Guard `job.id` before writing the Redis mapping (assert non-null, or read it post-`add`).
- In the SC3(c) spec, override the `PlaywrightExtraction` provider with a spy/counter rather than spying on a private method.

### Risk Assessment
**MEDIUM** - the durability design is correct and well-grounded; the `buildNormalizeDto` home is an unresolved definition gap, and two LOW test-implementation clarifications are needed.

---

## Plan 06-03 - Compose wiring (redis + worker) + 4-service e2e

### Summary
Adds `redis:7-alpine` + a `worker` service to `docker/docker-compose.yml`, creates `docker/worker/Dockerfile` (copy of api's with Playwright chromium install + extra package.json copies), and proves the 4-service e2e. Source-grounding confirms the current compose has only `postgres`/`api`/`fixture` with no Redis/worker (`docker/docker-compose.yml:1-53`), and that the api Dockerfile omits `packages/extraction` + `packages/ai-extraction` copies (`docker/api/Dockerfile:14-19,40-44`) - so the plan's deltas are accurate. The same `jsdom` runtime-dependency gap from 06-01 and the missing-fixture problem recur here.

### Strengths
- Compose additions are correct and match D-05 (healthcheck `redis-cli ping`, worker with no HTTP port, `REDIS_URL=redis://redis:6379` scheme requirement honored).
- Worker Dockerfile deltas (CMD, extra package.json copies, `playwright install --with-deps chromium`) correctly address Pitfall 6 and the api-Dockerfile gap.
- api `REDIS_URL` is explicitly added to compose (currently absent - verified).

### Concerns
- **MEDIUM - `jsdom` runtime-dependency gap recurs in the worker image.** Same root cause as 06-01: `pnpm-workspace.yaml:6` `onlyBuiltDependencies` does not list `jsdom`, and 06-03 step 2 says "Add playwright + jsdom to pnpm-workspace.yaml onlyBuiltDependencies" - but `onlyBuiltDependencies` governs build scripts, NOT whether a package is installed at runtime under `--prod`. `jsdom` must be a declared dependency or the worker fails at runtime. Fix belongs in 06-01 step 6 (add `jsdom` dep); this plan should cross-reference it.
- **MEDIUM - 4-service e2e depends on a real/reachable Temu URL or a saved fixture.** 06-03 Task 2 step 2 posts a "real-or-fixture Temu goods url". No fixture exists (see 06-01 concern). The manual e2e in `06-VALIDATION.md` also requires live Playwright navigation. Without a captured `.htm` (via `page.setContent` or a fixture service), the automated branch of coverage C4/C8 cannot run. The plan should add fixture capture.
- **LOW - worker healthcheck `redis-cli -h redis ping` will fail.** `redis-cli` is NOT present in the `node:24-alpine` worker base image (it is only in `redis:7-alpine`). The plan puts the healthcheck INSIDE the worker container, so the worker healthcheck command would error out. Either install `redis-cli` in the worker image or use a Node-based liveness probe that pings Redis. Mechanism: worker container healthcheck fails -> compose thinks worker is unhealthy.

### Suggestions
- Add `jsdom` as a declared dependency (06-01) and reference it here; do not rely on `onlyBuiltDependencies` for runtime availability.
- Add a captured Temu fixture (or document a recorded-page path) so the e2e has deterministic input.
- Fix the worker healthcheck: install `redis-cli` in the worker image, or replace with a Node script that pings Redis (the node:24-alpine base lacks `redis-cli`).

### Risk Assessment
**MEDIUM** - compose topology is correct and well-grounded; the worker healthcheck command (`redis-cli` absent in node:24-alpine) is a concrete defect, and the jsdom/fixture gaps propagate from earlier plans.
---

## Consensus Summary

### Agreed Strengths
- The promote-to-`@fit/extraction-core` decision is the only boundary-compliant reuse path, and the eslint constraint (`eslint.config.mjs:42`) genuinely enforces it (untagged `apps/api` is rejected by `onlyDependOnLibsWithTags`).
- D-01/D-03 reuse is real: `ExtractionService.normalize` (single cache-write path) is moved intact; `parseRawDataScript` reads script-tag text (not `window`), so the jsdom `PlaywrightPageContext` truly reuses the adapter.
- D-04 (fail:true = completed, not failed) is correctly reflected across RESEARCH, PATTERNS, and all three plans, matching the existing service cache-write guard (`extraction.service.ts:201`).
- The GET cache-fallback design (BullMQ job -> Redis mapping -> `readLatestByProductKey`) correctly implements D-03/Pitfall 5.
- No HIGH-severity threats; SSRF/IP-blocking and durable job table are explicitly and consistently deferred to Phase 7.

### Agreed Concerns
- `jsdom` is an undeclared runtime dependency of the worker and will be pruned by the api-Dockerfile-derived `--prod` install (appears in all three plans' scope).
- No Temu fixture exists; the promised automated `PlaywrightPageContext` test and 4-service e2e lack input data.
- `buildNormalizeDto` is referenced but undefined/unhomed.

### Divergent Views
- None material. The plans are internally consistent; the reviewer's only additions are runtime/dependency and fixture gaps the plans did not close. Minor: the worker healthcheck `redis-cli` command (06-03) is a concrete defect the other plans do not touch.

---

## Verification Coverage

| Symbol / Claim | Where checked | Verdict | Evidence |
|---|---|---|---|
| `ExtractionService.normalize(dto)` | `apps/api/.../extraction.service.ts:31` | VERIFIED | method exists; productKey + cache read/write as claimed |
| `ExtractionService` currently in `apps/api` | same file | VERIFIED | lives in api; promoted in 06-01 |
| `ExtractionCacheService.read/write/computeRawInputHash` | `extraction-cache.service.ts:14-89` | VERIFIED | 4-part key read; write only on `!fail` |
| `ExtractionResultDto.extraction.marketplace` | `extraction-result.dto.ts:114-155,161-178` | VERIFIED | `ExtractionMetaDto.marketplace` present |
| `NormalizeDto` fields + `@IsIn` extractionMethod | `normalize.dto.ts:10-62` | VERIFIED | all fields present; enum matches adapter values |
| `PageContext.click` is `void` | `page-context.ts:30` | VERIFIED | `click(el: Element): void` |
| `TemuAdapter.extractProduct(page)` + un-awaited click | `temu.adapter.ts:266,322` | VERIFIED | matches PATTERNS flag |
| `parseRawDataScript` uses `querySelectorAll('script')` textContent | `raw-data.ts:102-122` | VERIFIED | no `window.rawData` access; server-side reuse valid |
| `@fit/extraction` exports `TemuAdapter`, `type PageContext` | `packages/extraction/src/index.ts:18-41` | VERIFIED | both exported |
| `@fit/ai-extraction` exports `VISION_CHART_EXTRACTOR`, `createVisionExtractor`, `GEMINI_MODEL`, `fetchImageCapped`, `ImageFetchError`, `visionDiagnostic` | `packages/ai-extraction/src/index.ts:11-43` | VERIFIED | all present |
| `ExtractionCache` Prisma model | `packages/db/prisma/schema.prisma:36` | VERIFIED | `model ExtractionCache` exists |
| `PrismaModule`/`PrismaService` from `@fit/db` | `packages/db/project.json` (scope:infra) | VERIFIED | tag confirmed; import used in cache service |
| `@fit/ai-extraction` tag `scope:app` | `packages/ai-extraction/project.json:6` | VERIFIED | |
| `@fit/extraction` tag `scope:extraction` | `packages/extraction/project.json:6` | VERIFIED | |
| eslint boundary forbids `scope:app` -> untagged `apps/api` | `eslint.config.mjs:42` | VERIFIED | `onlyDependOnLibsWithTags` excludes untagged |
| `AuthGuard` `@OptionalAuth()` + optional branch | `apps/api/.../auth.guard.ts:15-16,50-66` | VERIFIED | decorator + branch match |
| `main.ts` `v1` prefix, validation pipe, AllExceptionsFilter | `apps/api/src/main.ts:31-34` | VERIFIED | |
| `fit.service.ts` `deriveStableId` formula | `apps/api/.../fit.service.ts:154-156` | VERIFIED | `sha256(marketplace:url).slice(0,12)` |
| `docker-compose.yml` = postgres+api+fixture, no redis/worker | `docker/docker-compose.yml:1-53` | VERIFIED | matches D-05 premise |
| api Dockerfile omits extraction/ai-extraction copies | `docker/api/Dockerfile:14-19,40-44` | VERIFIED | only types/measurements/fit-engine/db copied |
| api Dockerfile does `pnpm install --prod` | `docker/api/Dockerfile:47` | VERIFIED | explains jsdom-prune risk |
| `apps/api/webpack.config.js` externalizes node_modules, bundles `@fit/*` | `apps/api/webpack.config.js:17-22` | VERIFIED | worker copy valid |
| `docker-compose.test.yml` exists | glob | VERIFIED | present (06-03 references it) |
| `jsdom` declared as dependency anywhere | `package.json`, `pnpm-workspace.yaml` | MISSING | only `onlyBuiltDependencies` w/ spawn-sync; no jsdom dep |
| Temu `.htm` fixture in `docker/fixture/html` | glob `docker/fixture/html/*temu*` | MISSING | only `index.html`, `product/` |
| `@nestjs/bullmq@11.0.5` / `bullmq@6.2.0` / `ioredis@6.0.0` / `playwright@1.62.1` installed | `package.json` | MISSING | not installed (expected; 06-01 step 6 installs) - plan correct |
| Published npm versions (legitimacy audit) | npm registry | UNCHECKABLE | could not reach registry; plan pins + audited, low risk |
| BullMQ `Queue.add` / `@Processor` / `WorkerHost` API shape | `@nestjs/bullmq` (to be installed) | AMBIGUOUS | standard API, not yet installed; `queue.add(EXTRACTION_QUEUE,...)` uses queue name as job name (smell) |
| `buildNormalizeDto` definition | 06-01/06-02 plans | MISSING | referenced (06-02:82, 06-01:137) but never homed |
| worker healthcheck `redis-cli` available in worker image | `docker/worker/Dockerfile` (planned, node:24-alpine) | MISSING | `redis-cli` absent in node:24-alpine base |

---

*Review complete. 0 HIGH-severity concerns; 5 actionable MEDIUM/LOW concerns remain unresolved in the PLAN.md files (jsdom dep, missing fixture, buildNormalizeDto home, worker healthcheck redis-cli, and minor job-name/import-enumeration items).*
