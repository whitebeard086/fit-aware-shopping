---
phase: 06-async-extraction
slug: async-extraction
reviewers: [inline-self]
reviewed_at: 2026-08-22T23:45:00+00:00
reviewed_at_cycle2: 2026-08-22T18:45:00+00:00 (inline self re-review, no external AI)
reviewed_at_cycle5: 2026-08-22T22:10:00+00:00 (inline self re-review, no external AI)
reviewed_at_cycle3: 2026-08-22T20:15:00+00:00 (inline self re-review, no external AI)
reviewed_at_cycle4: 2026-08-22T21:30:00+00:00 (inline self re-review, no external AI)
reviewed_at_cycle6: 2026-08-22T23:30:00+00:00 (inline self re-review, no external AI)
reviewed_at_cycle7: 2026-08-22T23:45:00+00:00 (inline self re-review, no external AI)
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

---

## Cycle 2 Re-Review (2026-08-22T18:45:00+00:00)

> Inline, source-grounded adversarial re-review. No external AI CLI used. Re-verified the 5 Cycle-1 fixes against the actual repo (`packages/extraction/src/{page-context.ts,types.ts,temu/temu.adapter.ts}`, `apps/api/.../extraction.service.ts`, `docker/api/Dockerfile`, `docker/docker-compose.yml`, `eslint.config.mjs`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packages/db/prisma/schema.prisma`, `packages/extraction/src/index.ts`, `packages/ai-extraction/src/index.ts`) and ran a fresh adversarial pass.

### Per-finding status of the 5 Cycle-1 items

1. **MEDIUM — `jsdom` undeclared runtime dependency → RESOLVED (sound).** 06-01 step 6 (line 142) adds `"jsdom": "26.1.0"` to `apps/worker/package.json` `dependencies` (NOT devDependencies). Verified against repo: `pnpm-lock.yaml:6532` confirms the resolved transitive version is exactly `jsdom@26.1.0`, so pinning it is lockfile-consistent and the `pnpm install --frozen-lockfile --prod` (api-Dockerfile-derived) prune will retain it. 06-03 step 2 (d) (line 83) cross-references this and 06-03 acceptance (line 96) asserts the worker image retains jsdom. Correct and verifiable.

2. **MEDIUM — No Temu fixture → RESOLVED (sound).** 06-01 Task 2 step 0 (line 172) adds an explicit task to capture/synthesize `docker/fixture/html/product/temu-goods.html` (with `window.rawData=` + size-guide trigger). Verified repo: `docker/fixture/html/product/` already exists (holds `pants-1.html` etc.), so the new `temu-goods.html` is a legitimate new file. Acceptance (line 188) + 06-03 cross-reference (line 127) close the gap. The worker mapping spec (06-01 Task 2 step 2) and 4-service e2e (06-03 Task 2) both consume it deterministically.

3. **LOW — BullMQ job name reused queue name → RESOLVED (sound).** 06-01 step 3 (line 136) now calls `this.queue.add('extract', {...})` (literal job name `'extract'`, not `EXTRACTION_QUEUE`); acceptance (line 154) asserts this explicitly. `@Processor(EXTRACTION_QUEUE)` still processes by queue, so the change is correct.

4. **MEDIUM — `buildNormalizeDto` unhomed → RESOLVED (sound).** Homed in `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 line 140; artifacts line 64; 06-02 Task 1 line 83 + acceptance line 92). Verified `RawProductData` (`packages/extraction/src/types.ts:36-50`) carries `marketplace`, `url`, `extractionMethod`, `extractorVersion` — all required by `NormalizeDto` (`apps/api/.../normalize.dto.ts:13,23,56,61`), so the mapper has the source fields and the `extractionMethod` `@IsIn` coercion target (`['ssr-state','dom','dom-reveal','image-chart']`) is real and enforced.

5. **LOW — worker healthcheck `redis-cli` absent → RESOLVED (sound).** 06-03 step 2 (d) (line 83) adds `RUN apk add --no-cache redis` to the worker runtime stage (node:24-alpine base, confirmed `docker/api/Dockerfile:33` uses `node:24-alpine`); acceptance (line 95) asserts the `redis-cli -h redis ping` healthcheck resolves. Correct — `redis` apk provides `redis-cli`.

Secondary Cycle-1 LOW items also checked: (a) job-id keying — 06-02 uses the returned `job.id` post-`add` (`setJobProductKey(job.id, …)`), so the `undefined` risk is closed; (b) SC3 cache-hit test hand-wave — 06-02 Task 2 step 5(c) now offers a concrete implementable path ("spy on PlaywrightExtraction.extract **or count normalize cache writes**"), closing the ambiguity; (c) DTO import enumeration — 06-01 step 2 acknowledges the grep+update of moved-DTO importers.

### New concerns (fresh adversarial pass)

- **MEDIUM — `PlaywrightExtraction` is injected but never registered as a provider (would crash worker bootstrap).** 06-01 step 5 (line 140) states `worker.module.ts ... provides ExtractionProcessor` only, while `ExtractionProcessor`'s constructor injects `PlaywrightExtraction` (`await this.playwright.extract(...)`). `PlaywrightExtraction` is never (a) described as `@Injectable()` nor (b) added to `WorkerModule` `providers`. Nest will throw "Nest can't resolve dependencies of ExtractionProcessor (?, PlaywrightExtraction)" at `app.init()`. Fix: mark `PlaywrightExtraction` `@Injectable()` and add it to `WorkerModule` providers (alongside `ExtractionProcessor`), or make the processor `@Inject()` it from a provided token. PLAN.md change needed in 06-01 step 5 (worker.module.ts providers list + playwright-extraction.ts decoration).

- **MEDIUM — Dockerfile pre-install COPY omits the new `@fit/extraction-core` workspace manifest (api build may break).** `pnpm-workspace.yaml:2-3` globs `apps/*` + `packages/*`, so `packages/extraction-core` and `apps/worker` are workspace packages. 06-01 makes `apps/api` import `@fit/extraction-core` (a **new** workspace package) and regenerates `pnpm-lock.yaml` to reference it, but **no plan patches `docker/api/Dockerfile`** — its pre-install `COPY` set (lines 15-18, 41-44) lists only `types/measurements/fit-engine/db`. Because `pnpm install --frozen-lockfile` runs *before* `COPY . .` (lines 21 vs 24), the extraction-core manifest is absent at install time, and the frozen lockfile referencing it can cause "frozen-lockfile not up to date" or workspace-resolution failure. Symmetrically, the 06-03 worker Dockerfile delta (step 2b, line 83) adds `packages/extraction` + `packages/ai-extraction` + `apps/worker` manifests but also omits `packages/extraction-core`. Since both api and worker depend on `@fit/extraction-core`, both pre-install COPY lists must add `packages/extraction-core/package.json`. PLAN.md change needed: 06-03 must also patch `docker/api/Dockerfile` (add the extraction-core package.json copy) and the worker Dockerfile delta must include `packages/extraction-core/package.json`.

- **LOW — worker Dockerfile `onlyBuiltDependencies` reference is moot/incorrect.** 06-03 step 2(d) (line 83) and artifacts (line 172) mention adding `playwright`/`jsdom` to `pnpm-workspace.yaml` `onlyBuiltDependencies` (it currently lists only `spawn-sync`, line 6-7). This is both unnecessary (jsdom is a worker runtime dep, not a build script; playwright's install runs via `pnpm exec` post-install and needs `playwright` buildable, but 06-01 step 6 only adds the runtime `playwright` dep — its `onlyBuiltDependencies` entry is harmless) and the plan does not actually add `playwright` to `onlyBuiltDependencies` anywhere in the `<action>` (it only states it in prose). Not breaking, but the prose claim ("Also add playwright + jsdom to pnpm-workspace.yaml onlyBuiltDependencies", from the original Cycle-1 finding) was correctly dropped in the action while the artifacts line still echoes it — minor doc inconsistency. No PLAN.md task change strictly required; lower priority than the two MEDIUMs.

### Risk Assessment (Cycle 2)

The 5 Cycle-1 findings are correctly and soundly addressed (each maps to a concrete, verifiable `<action>`/`<acceptance_criteria>`, and the cited symbols/versions were re-verified against the live repo). Two NEW MEDIUM gaps were introduced/overlooked: the unregistered `PlaywrightExtraction` provider (worker will not boot) and the missing `@fit/extraction-core` manifest in the Docker pre-install COPY sets (api/worker Docker builds at risk). Neither is HIGH; both have localized, obvious fixes that should be folded into 06-01/06-03 before execution. No NEW HIGH concerns.

### Consensus Summary (Cycle 2 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction confirmed at `eslint.config.mjs:42`); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats.
- **5 Cycle-1 concerns: RESOLVED** — jsdom@26.1.0 (lockfile-consistent), fixture path, `'extract'` job name, `normalize-mapper.ts` home, `apk add redis` healthcheck — all verified against source.
- **NEW actionable concerns:** (1) `PlaywrightExtraction` not provided/injectable in `WorkerModule` (MEDIUM); (2) `docker/api/Dockerfile` + worker Dockerfile pre-install COPY omit `packages/extraction-core/package.json` (MEDIUM); (3) stale `onlyBuiltDependencies` prose echo (LOW). These are NOT yet in any PLAN.md task/acceptance_criteria.
- **Divergent views:** None material beyond the two new MEDIUM gaps above.

---

## Cycle 3 Re-Review (2026-08-22T20:15:00+00:00)

> Final inline, source-grounded adversarial re-review. No external AI CLI used. Re-verified the 2 Cycle-2 fixes against the live plan text AND the actual repo (`docker/api/Dockerfile`, `docker/docker-compose.yml`, `pnpm-workspace.yaml`, `pnpm-lock.yaml:6532` jsdom@26.1.0, `apps/api/src/app/extraction/extraction.module.ts`, `extraction.service.ts`, `packages/extraction/src/types.ts:36-50`, `packages/db/prisma/schema.prisma:36`, `eslint.config.mjs:42`, `apps/api/src/app/extraction/dto/normalize.dto.ts:56`). Ran an empirical pnpm experiment (frozen-lockfile tolerates absent workspace manifests; it only links present ones) and a fresh adversarial pass.

### Per-finding status of the 2 Cycle-2 items

1. **MEDIUM — `PlaywrightExtraction` not registered/injectable → RESOLVED (sound).** 06-01 step 5 (line 140) creates `apps/worker/src/app/playwright-extraction.ts: @Injectable() class PlaywrightExtraction` and sets `worker.module.ts` `providers: [ExtractionProcessor, PlaywrightExtraction]`. Acceptance (line 157) gives two verifiable greps (`@Injectable()` in playwright-extraction.ts + `PlaywrightExtraction` in worker.module.ts providers). `ExtractionProcessor` injects `PlaywrightExtraction`, so the dependency now resolves and `NestFactory.createApplicationContext(WorkerModule).init()` will not throw a DI error. Correct and verifiable.

2. **MEDIUM — Dockerfile pre-install COPY omits `packages/extraction-core` manifest → RESOLVED (sound, harmless/robust).** 06-03 Task 3 (lines 135-160) patches `docker/api/Dockerfile` to `COPY packages/extraction-core/package.json` in BOTH the build-stage (after `packages/db`) and runtime-stage (after `packages/fit-engine`); 06-03 Task 1 step 2(b) (line 84) adds the same `COPY` to the worker Dockerfile (both stages), with acceptance `grep -c "packages/extraction-core/package.json"` >= 2 on each file. Empirical check: I reproduced the Docker COPY-subset install in a scratch pnpm workspace — `pnpm install --frozen-lockfile` does NOT fail when a workspace member's manifest is absent (it links only present members, "Lockfile is up to date"), so the plan's stated failure mechanism ("frozen-lockfile not up to date") is technically inaccurate; however, the fix is still CORRECT and ROBUST because without the manifest pnpm creates no workspace symlink / the module is not resolvable for the build, and `@fit/*` is source-bundled by webpack (apps/api/webpack.config.js externalizes node_modules, bundles `@fit/*`), so copying the manifest before install is the safe, guaranteed path. Either way the raised concern is closed by the plan text. Verified jsdom@26.1.0 matches `pnpm-lock.yaml:6532`.

### Confirmation that the 5 Cycle-1 items remain resolved

All five Cycle-1 findings are still present and correct in the current plan text (no regression by later edits):
1. jsdom runtime dep — 06-01 step 6 (line 142) pins `"jsdom":"26.1.0"` into `apps/worker/package.json` `dependencies`; cross-referenced in 06-03 (lines 84, 97). Lockfile-consistent (`pnpm-lock.yaml:6532`). ✔
2. Temu fixture — 06-01 Task 2 step 0 (line 173) captures/synthesizes `docker/fixture/html/product/temu-goods.html`; consumed by worker mapping spec (line 177) and 4-service e2e (06-03 Task 2 line 115). ✔
3. `'extract'` job name — 06-01 step 3 (line 136) `this.queue.add('extract', {...})`; acceptance (line 154). ✔
4. `buildNormalizeDto` homed — `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 line 140; 06-02 Task 1 line 83); `RawProductData` (`packages/extraction/src/types.ts:36-50`) carries `marketplace/url/extractionMethod/extractorVersion` which map onto `NormalizeDto` (`normalize.dto.ts:56` `@IsIn`). ✔
5. worker healthcheck `redis-cli` — 06-03 Task 1 step 2(d) (line 84) `RUN apk add --no-cache redis` in the node:24-alpine runtime stage; acceptance (line 96). ✔
Secondary LOWs (job-id keying via returned `job.id`; SC3 cache-hit spy override; moved-DTO import grep) also remain addressed.

### New concerns (fresh adversarial pass)

- **MEDIUM — `ExtractionCoreModule` is never given an `exports` array, so cross-module DI will fail at bootstrap.** 06-01 step 1 (line 132) defines `extraction-core.module.ts` as `imports: [PrismaModule]; providers: [ExtractionService, ExtractionCacheService, { provide: VISION_CHART_EXTRACTOR, useFactory: ... }]; NO controllers.` 06-02 Task 2 step 1 (lines 107, 109) adds `RedisMappingService` to `providers` of the SAME module. A grep across all three plan files for `exports:` returns nothing (verified). In NestJS, providers from an imported module are only visible to importers if listed in `exports`. Concretely: (a) the api `ExtractionController` (which stays in `apps/api`) injects `ExtractionService` — that provider lives in `ExtractionCoreModule`, so `ExtractionCoreModule` MUST `export ExtractionService` or the api bootstrap throws "Nest can't resolve dependencies of ExtractionController (?, ExtractionService)"; (b) the worker `ExtractionProcessor` injects `ExtractionService` from `ExtractionCoreModule` — same requirement; (c) the api `getJob` (06-02 Task 2 step 4) injects `RedisMappingService`, which must also be exported. This is the exact same class of bootstrap-breaking gap as the Cycle-2 `PlaywrightExtraction` finding, but the plan never specifies the `exports` array. PLAN.md change needed: 06-01 step 1 should add `exports: [ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR]` and 06-02 Task 2 step 1 should extend it with `RedisMappingService` (or state "export all providers"). Not currently in any `<action>`/`<acceptance_criteria>`.

- **LOW — worker Dockerfile retains `EXPOSE 3000` from the api template although the worker is a non-HTTP `ApplicationContext`.** 06-03 Task 1 copies `docker/api/Dockerfile` and only changes the CMD (line 84 step a). The api Dockerfile's `EXPOSE 3000` (line 53) is left in the worker image. Harmless (the port is never bound) but misleading; optionally drop it. Non-blocking; no PLAN.md task strictly required (could be a one-line note in 06-03 Task 1).

- **LOW — api Dockerfile COPY set (post-FINDING-B) still omits `packages/ai-extraction/package.json`, while the api imports `@fit/ai-extraction` at runtime (`apps/api/src/app/extraction/extraction.module.ts:3`) and the worker Dockerfile (Task 1b) DOES copy it.** This is a consistency asymmetry. Given `@fit/*` is source-bundled by webpack (so the manifest copy is not strictly required for resolution) and the prior Cycle-1 review already deemed the api Dockerfile's omission of `extraction`/`ai-extraction` copies as "accurate"/non-problematic, this is most likely benign. Listed as a non-blocking observation: 06-03 Task 3 could optionally also `COPY packages/ai-extraction/package.json` for symmetry/robustness, but it is NOT a bootstrap blocker under the source-bundling model.

### Risk Assessment (Cycle 3)

The 2 Cycle-2 findings are correctly and soundly addressed (verifiable `<action>`/`<acceptance_criteria>`; the Docker fix is robust even though its stated failure mechanism is slightly mis-attributed). The 5 Cycle-1 findings remain resolved with no regression. One NEW MEDIUM was found: `ExtractionCoreModule` lacks an `exports` array, which would cause the api controller and worker processor to fail DI resolution at bootstrap — the same failure class as the Cycle-2 provider finding, and it is NOT yet in any PLAN.md task/acceptance. Two LOW observational items (worker `EXPOSE 3000` nit; api/worker Dockerfile COPY asymmetry for `ai-extraction`) are non-blocking. No NEW HIGH concerns.

### Consensus Summary (Cycle 3 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction at `eslint.config.mjs:42`, re-verified); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats; `@fit/*` source-bundling by webpack makes the Docker COPY fix robust.
- **2 Cycle-2 concerns: RESOLVED** — `PlaywrightExtraction` `@Injectable()` + `WorkerModule` provider (verifiable greps); `packages/extraction-core/package.json` COPY added to BOTH `docker/api/Dockerfile` (Task 3) and worker Dockerfile (Task 1b), each with `grep -c >= 2` acceptance.
- **5 Cycle-1 concerns: RESOLVED** (re-confirmed, no regression).
- **NEW actionable concern:** `ExtractionCoreModule` missing `exports` (MEDIUM) — must export `ExtractionService`, `ExtractionCacheService`, `VISION_CHART_EXTRACTOR`, and (from 06-02) `RedisMappingService` or the api/worker DI bootstrap fails; not yet in any PLAN.md task/acceptance_criteria. Two LOW non-blocking observations noted (worker `EXPOSE 3000`; api-Dockerfile `ai-extraction` COPY asymmetry).

---

*Cycle 3 complete. 0 HIGH-severity concerns; 1 actionable MEDIUM (`ExtractionCoreModule` missing `exports`) + 2 non-blocking LOW observations remain unresolved in the PLAN.md files.*

---

## Cycle 4 Re-Review (2026-08-22T21:30:00+00:00)

> Convergence check. Inline, source-grounded adversarial re-review. No external AI CLI used. Re-verified the 3 Cycle-3 fixes against the CURRENT plan text (06-01/06-02/06-03) AND the live repo (`docker/api/Dockerfile:53`, `apps/api/src/app/extraction/extraction.module.ts:3`, `pnpm-lock.yaml:248` jsdom@26.1.0, `docker/docker-compose.yml:40-44` fixture mount). Ran a fresh adversarial pass on container/runtime + Docker boundaries.

### Per-finding status of the 3 Cycle-3 items

1. **MEDIUM — `ExtractionCoreModule` missing `exports` → RESOLVED (sound, verified in plan text).** 06-01 step 1 (line 132) now defines the module with `providers [...]` and explicitly `exports [ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR]`; acceptance (line 158) requires a `grep -n "exports"` plus the three symbols on the line. 06-02 Task 2 step 1 (line 107) extends it: `add RedisMappingService to BOTH the providers array and the exports array (the exports array already lists ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR ... the full exports becomes [ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR, RedisMappingService])`; acceptance (line 123) greps for `RedisMappingService` in both arrays. This closes the api-controller + worker-processor DI bootstrap class of failure. Correct and verifiable. ✔

2. **LOW — worker Dockerfile retained `EXPOSE 3000` → RESOLVED (sound).** 06-03 Task 1 step 2(e) (line 85) explicitly DROPS the inherited `EXPOSE 3000` (`sed -i '/^EXPOSE 3000/d' docker/worker/Dockerfile`); acceptance (line 100) asserts `grep -c "EXPOSE 3000" docker/worker/Dockerfile` returns 0 AND the api Dockerfile retains it (returns 1). Repo-confirmed the api Dockerfile still has `EXPOSE 3000` at `docker/api/Dockerfile:53`, so the copy-with-delete delta is the right correction. ✔

3. **LOW — api Dockerfile omitted `packages/ai-extraction/package.json` COPY → RESOLVED (sound, repo-confirmed need).** 06-03 Task 3 step 1 (lines 146, 148) adds `COPY packages/ai-extraction/package.json` in BOTH the build-stage and runtime-stage pre-install COPY sets; acceptance (FINDING C, line 159) asserts `grep -c "packages/ai-extraction/package.json" docker/api/Dockerfile` >= 2. Repo-confirmed: `apps/api/src/app/extraction/extraction.module.ts:3` imports `@fit/ai-extraction`, and the current api Dockerfile COPY set (`docker/api/Dockerfile:15-18,41-44`) lists only types/measurements/fit-engine/db — so the asymmetry was real and is now closed. The source-bundling robustness caveat from Cycle 3 still holds, but the fix is present regardless. ✔

### Confirmation that prior (Cycle 1 + Cycle 2) items remain resolved

All seven prior actionable findings are still present and correct in the current plan text — no regression by later edits:
- **Cycle-1 (5):** jsdom@26.1.0 declared in `apps/worker/package.json` `dependencies` (06-01 step 6 line 142; cross-ref 06-03 line 84d); Temu fixture captured at `docker/fixture/html/product/temu-goods.html` (06-01 Task 2 step 0 line 174) consumed by worker spec + 4-service e2e; literal `'extract'` job name (06-01 step 3 line 136); `buildNormalizeDto` homed in `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 / 06-02 Task 1 line 83); worker healthcheck `apk add --no-cache redis` (06-03 Task 1 step 2d line 84). Lockfile jsdom@26.1.0 confirmed at `pnpm-lock.yaml:248`.
- **Cycle-2 (2):** `PlaywrightExtraction` `@Injectable()` + `WorkerModule` provider (06-01 step 5 line 140; acceptance line 157); `packages/extraction-core/package.json` COPY added to BOTH `docker/api/Dockerfile` (06-03 Task 3) and worker Dockerfile (06-03 Task 1 step 2b), each with `grep -c >= 2` acceptance.
- **Cycle-3 (2 LOW):** worker `EXPOSE 3000` dropped (above); api `ai-extraction` COPY asymmetry closed (above).
- Secondary LOWs (job-id keying via returned `job.id`; SC3 cache-hit spy/counter override; moved-DTO import grep; stale `onlyBuiltDependencies` prose) all remain addressed.

### New concerns (fresh adversarial pass)

- **MEDIUM — `chromium.launch()` will run as root in-container without `--no-sandbox` and crash.** The api/worker Dockerfile (alpine base, no `USER` directive — verified `docker/api/Dockerfile` has NO `USER` line, so the worker copies it and also runs as root) launches Playwright Chromium via `chromium.launch()` with no args (06-01 step 5 line 140: `chromium.launch(); page.goto(...)`; grep across all plans for `no-sandbox` returns nothing). Playwright/Chromium explicitly require `--no-sandbox` (or a non-root user) when launched as root; otherwise the worker `extraction.processor` throws "Running as root without --no-sandbox is not supported" and EVERY job fails infra-level, defeating the whole async path in the 4-service compose (SC4). Fix: pass `chromium.launch({ args: ['--no-sandbox'] })` (or set a non-root `USER` in the worker image). PLAN.md change needed in 06-01 step 5 (playwright-extraction.ts launch args) — NOT yet in any `<action>`/`<acceptance_criteria>`.

- **LOW — no `USER` / non-root hardening in worker image (informational).** Related to the above; adopting `--no-sandbox` is the minimal fix, but a non-root `USER` would be the more secure posture. Non-blocking; `--no-sandbox` alone closes the crash. Listed only so the security posture (T-6-09 "local-only, accept") is a conscious choice, not an oversight. No separate PLAN.md task strictly required beyond the `--no-sandbox` arg.

- **LOW (verified NON-issue, logged to close it) — 4-service e2e fixture path resolves correctly.** Fresh check: `docker/docker-compose.yml:40-44` mounts `./fixture/html` to `/usr/share/nginx/html:ro` on `nginx:alpine`, so `http://fixture:80/product/temu-goods.html` (06-03 Task 2 step 2 line 117) maps to `docker/fixture/html/product/temu-goods.html` — which 06-01 Task 2 step 0 creates. Path is consistent; no concern.

### Risk Assessment (Cycle 4)

The 3 Cycle-3 findings are correctly and soundly resolved (each maps to a concrete, verifiable `<action>`/`<acceptance_criteria>`, and items 2–3 were independently repo-confirmed as genuinely-needed fixes). All 7 prior actionable findings (Cycle 1 + 2 + 3) remain resolved with no regression. One NEW MEDIUM was found: `chromium.launch()` lacks `--no-sandbox` while the worker image runs as root, which would crash every job in the Docker compose (same failure surface as the DI/exports class — a bootstrap/runtime-blocker for SC4). Two LOW items (non-root hardening note; fixture path verified clean) are non-blocking. No NEW HIGH concerns.

### Consensus Summary (Cycle 4 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction at `eslint.config.mjs:42`); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats; `@fit/*` source-bundling by webpack makes the Docker COPY fixes robust; the api `ai-extraction` manifest COPY (FINDING C) is now genuinely closed and repo-verified.
- **3 Cycle-3 concerns: RESOLVED** — `ExtractionCoreModule` `exports` array (06-01 step 1 + 06-02 Task 2 step 1, verifiable greps); worker `EXPOSE 3000` dropped (06-03 Task 1 step 2e, `grep -c` returns 0); api Dockerfile `packages/ai-extraction/package.json` COPY added in both stages (06-03 Task 3, `grep -c >= 2`).
- **7 prior concerns: RESOLVED** (Cycle-1 ×5, Cycle-2 ×2) — re-confirmed, no regression.
- **NEW actionable concern:** `chromium.launch()` missing `--no-sandbox` under root worker container (MEDIUM) — the worker will crash every job in the Docker compose; not yet in any PLAN.md task/acceptance_criteria. One LOW non-blocking note (non-root `USER` hardening) and one verified-clean LOW (fixture path resolves).

---

*Cycle 4 complete. 0 HIGH-severity concerns; 1 actionable MEDIUM (`chromium.launch()` missing `--no-sandbox` under root worker container) remains unresolved in the PLAN.md files; all 10 prior findings (Cycle 1 ×5, Cycle 2 ×2, Cycle 3 ×3) are RESOLVED with no regression.*

---

## Cycle 5 Re-Review (2026-08-22T22:10:00+00:00)

> Convergence check. Inline, source-grounded adversarial re-review. No external AI CLI used. Re-verified the Cycle-4 `--no-sandbox` fix against the CURRENT plan text AND the live repo (`docker/api/Dockerfile` — confirmed NO `USER` directive, so the worker runs as root; `pnpm-lock.yaml:6532` jsdom@26.1.0; `docker/docker-compose.yml:2,19,40` = postgres/api/fixture only, no redis/worker). Re-confirmed all 10 prior findings remain encoded in the plans. Ran a fresh adversarial pass focused on the worker Dockerfile build pipeline + dependency install scope.

### Per-finding status of the Cycle-4 item

- **MEDIUM — `chromium.launch()` missing `--no-sandbox` under root → RESOLVED (sound, verified).** The fix is present and correctly specified in 06-01 step 5 (line 141): `Create apps/worker/src/app/playwright-extraction.ts: @Injectable() class PlaywrightExtraction { extract(url, externalId?): chromium.launch({ args: ['--no-sandbox'] }` — the `args: ['--no-sandbox']` is literally part of the launch call. Acceptance (line 160, FINDING B (Cycle 4)) gives a verifiable grep: `grep -n "no-sandbox" apps/worker/src/app/playwright-extraction.ts` returns the `chromium.launch({ args: ['--no-sandbox'] })` line. Repo-grounded: `docker/api/Dockerfile` contains NO `USER` directive (lines 1-55), and the worker Dockerfile is a copy of it, so the worker container genuinely runs as root and Playwright/Chromium's "Running as root without --no-sandbox is not supported" guard WOULD fire without this flag — the flag is therefore both required and now correctly present. No alternate (non-root `USER`) change is needed; the Cycle-4 LOW note (non-root hardening is a conscious T-6-09 "local-only, accept" choice) stands. ✔

### Confirmation that prior (Cycle 1 + 2 + 3) items remain resolved

All 10 prior actionable findings are still present and correct in the current plan text — no regression by later edits (each re-traced to source):
- **Cycle-1 (5):** jsdom@26.1.0 in `apps/worker/package.json` `dependencies` (06-01 step 6 line 143; cross-ref 06-03 Task 1 step 2d) — lockfile-confirmed `pnpm-lock.yaml:6532`; Temu fixture captured at `docker/fixture/html/product/temu-goods.html` (06-01 Task 2 step 0 line 176) consumed by worker spec + 4-service e2e; literal `'extract'` job name (06-01 step 3 line 137); `buildNormalizeDto` homed in `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 / 06-02 Task 1 line 83); worker healthcheck `apk add --no-cache redis` (06-03 Task 1 step 2d line 84).
- **Cycle-2 (2):** `PlaywrightExtraction` `@Injectable()` + `WorkerModule` provider (06-01 step 5 line 141; acceptance line 158); `packages/extraction-core/package.json` COPY added to BOTH `docker/api/Dockerfile` (06-03 Task 3) and worker Dockerfile (06-03 Task 1 step 2b), each with `grep -c >= 2` acceptance.
- **Cycle-3 (3):** `ExtractionCoreModule` `exports` array `[ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR]` (06-01 step 1 line 133; acceptance line 159) extended with `RedisMappingService` in both `providers`/`exports` (06-02 Task 2 step 1 line 107; acceptance line 123); worker `EXPOSE 3000` dropped (06-03 Task 1 step 2e line 85; acceptance line 100 grep -c == 0); api `packages/ai-extraction/package.json` COPY added in both stages (06-03 Task 3; acceptance line 159 `grep -c >= 2`).
- Secondary LOWs (job-id keying via returned `job.id` post-`add`; SC3 cache-hit spy/counter override; moved-DTO import grep; stale `onlyBuiltDependencies` prose) all remain addressed.

### New concerns (fresh adversarial pass)

- **MEDIUM — worker Dockerfile build stage still builds `api:build` and copies `apps/api/dist`, so the worker image has no `apps/worker/dist` and crashes at startup.** 06-03 Task 1 copies `docker/api/Dockerfile` as the worker template and its deltas are: (a) final `CMD ["node","apps/worker/dist/main.js"]`; (b) extra package.json COPYs; (c) `playwright install --with-deps chromium`; (d) `apk add --no-cache redis`; (e) drop `EXPOSE 3000`. It NEVER changes the two build-stage lines inherited from the api template: `RUN pnpm exec nx run api:build` (`docker/api/Dockerfile:30`) and `COPY --from=builder /app/apps/api/dist ./apps/api/dist` (`docker/api/Dockerfile:50`). Result: the worker image builds the API (not the worker) and copies `apps/api/dist`, but its CMD runs `apps/worker/dist/main.js` which is never produced → the worker container exits immediately (dist missing). This is a hard bootstrap blocker for SC4 — the same failure class as the Cycle-2/3 DI + Cycle-4 chromium findings. Fix: in 06-03 Task 1 add two deltas: (i) change the build-stage `pnpm exec nx run api:build` → `pnpm exec nx run worker:build`; (ii) change the runtime-stage `COPY --from=builder /app/apps/api/dist ./apps/api/dist` → `COPY --from=builder /app/apps/worker/dist ./apps/worker/dist` (keep the db generated COPY). PLAN.md change needed in 06-03 Task 1 (currently the plan only edits the CMD).

- **MEDIUM — BullMQ deps must be declared in `apps/api/package.json` too, but 06-01 step 6 leaves the `pnpm add` target unspecified (only worker is explicitly named).** 06-01 step 2 (line 135) rewires `apps/api/src/app/extraction/extraction.module.ts` to `import { BullModule } from '@nestjs/bullmq'` and calls `BullModule.forRoot(...)` / `BullModule.registerQueue(...)` — so the API build/test now requires `@nestjs/bullmq` (+ `bullmq`/`ioredis`) resolvable from `apps/api`. 06-01 step 6 (line 143) says `pnpm add @nestjs/bullmq@11.0.5 bullmq@6.2.0 ioredis@6.0.0` with NO `-w`/target, while it explicitly adds `jsdom` to `apps/worker/package.json`. Under pnpm's isolated linker the api package will NOT resolve `@nestjs/bullmq` unless it is declared in `apps/api/package.json` (or the root, which does not auto-hoist to a specific package). If the autonomous step installs them only into the worker (the package explicitly named), `nx run api:test` / `nx run api:build` and the api Docker image build fail with module-resolution errors. Fix: 06-01 step 6 must state these are added to BOTH `apps/api/package.json` and `apps/worker/package.json` `dependencies` (the api Dockerfile's `--prod` install then retains them). PLAN.md change needed in 06-01 step 6 (clarify target = both apps).

- **LOW — `playwright install --with-deps chromium` must run in the RUNTIME (final) stage, not only the build stage, or the browser binaries will not ship in the worker image.** 06-03 Task 1 step 2(c) (`after pnpm install run pnpm exec playwright install --with-deps chromium`) does not pin which stage. The build stage's install is full (`pnpm install --frozen-lockfile`, no `--prod`) and the runtime stage's is `--prod`. Chromium browsers install to `~/.cache/ms-playwright` and are NOT carried across `COPY --from=builder` (only `apps/worker/dist` + db generated are copied). If the implementer runs `playwright install` only in the build stage, the final worker image has no Chromium and `chromium.launch` fails at runtime. It must run in the runtime stage (where `playwright` is present as a worker prod dep per 06-01 step 6). Specify the stage explicitly in 06-03 Task 1 step 2(c) to remove the ambiguity. Non-blocking if implementer places it correctly, but worth pinning. No `PLAYWRIGHT_BROWSERS_PATH` override is required (default `~/.cache/ms-playwright` under root `/root` is correct).

- **LOW (informational, optional hardening) — consider `--disable-dev-shm-usage` alongside `--no-sandbox`.** Docker containers default `/dev/shm` to 64MB; Chromium can crash on larger pages without `--disable-dev-shm-usage`. Not a guaranteed failure for the small Temu fixture, so non-blocking; could be folded into the 06-01 `chromium.launch` args as a belt-and-suspenders addition. No separate PLAN.md task strictly required beyond the already-present `--no-sandbox`.

### Risk Assessment (Cycle 5)

The Cycle-4 `--no-sandbox` fix is correctly and soundly resolved (verifiable `<action>` + `<acceptance_criteria>` grep, and independently repo-confirmed that the worker runs as root so the flag is genuinely required). All 10 prior findings remain resolved with no regression. Two NEW MEDIUM gaps were found in the worker Dockerfile build pipeline: (1) the copied api build stage still builds/links the API, not the worker, so the worker container would crash on a missing `apps/worker/dist` at CMD; (2) the BullMQ runtime deps are not explicitly declared in `apps/api/package.json` although the api now imports `BullModule`. One LOW (playwright-install stage placement) and one informational LOW (`--disable-dev-shm-usage`) round out the pass. No NEW HIGH concerns.

### Consensus Summary (Cycle 5 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction at `eslint.config.mjs:42`); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats; `@fit/*` source-bundling by webpack makes the Docker COPY fixes robust; `chromium.launch({ args: ['--no-sandbox'] })` is now correctly specified and grep-verifiable (Cycle 4 closed); the api Dockerfile has NO `USER` so root+`--no-sandbox` is the right posture.
- **Cycle-4 (1) concern: RESOLVED** — `--no-sandbox` launch args present in 06-01 step 5 + acceptance grep; root container confirmed in repo.
- **10 prior concerns: RESOLVED** (Cycle-1 ×5, Cycle-2 ×2, Cycle-3 ×3) — re-confirmed, no regression.
- **NEW actionable concerns:** (1) worker Dockerfile build stage must build `worker:build` + copy `apps/worker/dist` (not api) or the worker container crashes — MEDIUM, not yet in 06-03 Task 1; (2) `@nestjs/bullmq`/`bullmq`/`ioredis` must be declared in `apps/api/package.json` (api imports `BullModule`) — MEDIUM, 06-01 step 6 target unspecified; (3) `playwright install --with-deps chromium` must be placed in the runtime stage — LOW; (4) optional `--disable-dev-shm-usage` — informational LOW.
- **Divergent views:** None material beyond the two new MEDIUM build-pipeline gaps above.

---

*Cycle 5 complete. 0 HIGH-severity concerns; 2 actionable MEDIUM (worker Dockerfile builds api not worker; BullMQ deps not declared in apps/api) + 2 non-blocking LOW observations remain unresolved in the PLAN.md files; the Cycle-4 `--no-sandbox` fix and all 10 prior findings are RESOLVED with no regression.*

---

## Cycle 6 Re-Review (2026-08-22T23:30:00+00:00)

> Convergence check. Inline, source-grounded adversarial re-review. No external AI CLI used. Verified the 4 Cycle-5 fixes against the CURRENT plan text (06-01/06-02/06-03) AND the live repo (`docker/api/Dockerfile:1-55` = two-stage build, `RUN pnpm install --frozen-lockfile --prod` at line 47; `pnpm-workspace.yaml:5 shamefullyHoist: true`; `pnpm-workspace.yaml:6-7 onlyBuiltDependencies: [spawn-sync]`). Ran a fresh adversarial pass on the worker Docker runtime-dependency surface + BullMQ wiring.

### Per-finding status of the 4 Cycle-5 items

1. **MEDIUM — worker Dockerfile build stage built `api:build` / copied `apps/api/dist` → RESOLVED (sound, verified).** 06-03 Task 1 (f) (line 87) changes the BUILD stage `RUN pnpm exec nx run api:build` → `RUN pnpm exec nx run worker:build`, and (g) (line 89) changes the RUNTIME stage `COPY --from=builder /app/apps/api/dist ./apps/api/dist` → `COPY --from=builder /app/apps/worker/dist ./apps/worker/dist`. Acceptance (line 105) gives two verifiable greps: `grep -c "nx run api:build" docker/worker/Dockerfile` == 0 AND `grep -n "nx run worker:build"` returns the build line; `grep -c "apps/api/dist" docker/worker/Dockerfile` == 0 AND `grep -n "COPY --from=builder /app/apps/worker/dist"` returns the runtime COPY line. This closes the missing-`apps/worker/dist` bootstrap blocker — `CMD ["node","apps/worker/dist/main.js"]` now has a real entrypoint. ✔

2. **MEDIUM — BullMQ deps not declared in `apps/api/package.json` → RESOLVED (sound, verified).** 06-01 step 6 (lines 143-146) now uses explicit `--filter` targets: `pnpm --filter "./apps/api" add @nestjs/bullmq@11.0.5 bullmq@6.2.0 ioredis@6.0.0`, the same for `./apps/worker`, and `pnpm --filter "./packages/extraction-core" add ioredis@6.0.0`. Acceptance (line 160, FINDING 2) requires `apps/api/package.json` `dependencies` to declare `@nestjs/bullmq`, `bullmq`, and `ioredis` (grep returns all three) AND `apps/worker/package.json` the same three AND `packages/extraction-core/package.json` declares `ioredis`. The api imports `BullModule` (06-01 step 2 line 135) and the shared `RedisMappingService` needs `ioredis`, so all three targets are now correctly pinned. Under pnpm's isolated linker (even with `shamefullyHoist`) these resolve for both apps' builds/tests and survive the `--prod` Docker install. ✔

3. **LOW — `playwright install --with-deps chromium` stage placement → RESOLVED (sound, verified).** 06-03 Task 1 (c) (line 84) pins the install to the RUNTIME (final) stage: "AFTER the `RUN pnpm install --frozen-lockfile --prod` line, add `RUN pnpm exec playwright install --with-deps chromium`". Acceptance (line 106, FINDING 3) verifies the chromium-install line number is GREATER than the `--prod` install line number, so the browser binaries ship in the final image (they are NOT carried across `COPY --from=builder`, which only copies `apps/worker/dist` + the db generated client). Correct and verifiable. ✔

4. **LOW (informational) — `--disable-dev-shm-usage` folded in → RESOLVED (sound, verified).** 06-01 step 5 (line 141) and acceptance (line 166, FINDING B Cycle 4) now require `chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] })` with BOTH grep checks (`no-sandbox` and `disable-dev-shm-usage` both return the launch line). The worker runs as root (copied api Dockerfile has NO `USER`, confirmed `docker/api/Dockerfile:1-55`), so `--no-sandbox` is required and `--disable-dev-shm-usage` avoids `/dev/shm` crashes on larger pages. ✔

### Confirmation that all prior (Cycle 1 + 2 + 3 + 4) items remain resolved

All 10 prior actionable findings are still present and correct in the current plan text — no regression by later edits (each re-traced to source):
- **Cycle-1 (5):** jsdom@26.1.0 in `apps/worker/package.json` `dependencies` (06-01 step 6 line 148; acceptance line 163); Temu fixture captured at `docker/fixture/html/product/temu-goods.html` (06-01 Task 2 step 0 line 182) consumed by worker spec + 4-service e2e; literal `'extract'` job name (06-01 step 3 line 137; acceptance line 161); `buildNormalizeDto` homed in `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 line 141; 06-02 Task 1 line 83; acceptance line 162); worker healthcheck `apk add --no-cache redis` (06-03 Task 1 step 2d line 84; acceptance line 101). ✔
- **Cycle-2 (2):** `PlaywrightExtraction` `@Injectable()` + `WorkerModule` provider (06-01 step 5 line 141; acceptance line 164); `packages/extraction-core/package.json` COPY added to BOTH `docker/api/Dockerfile` (06-03 Task 3) and worker Dockerfile (06-03 Task 1 step 2b), each `grep -c >= 2` (acceptance lines 103-104, 163-164). ✔
- **Cycle-3 (3):** `ExtractionCoreModule` `exports` `[ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR]` (06-01 step 1 line 133; acceptance line 165) extended with `RedisMappingService` in both `providers`/`exports` (06-02 Task 2 step 1 line 107; acceptance line 123); worker `EXPOSE 3000` dropped (06-03 Task 1 step 2e line 85; acceptance line 104); api `packages/ai-extraction/package.json` COPY in both stages (06-03 Task 3 line 152; acceptance line 165). ✔
- **Cycle-4 (1):** `chromium.launch` `--no-sandbox` under root worker (now also `--disable-dev-shm-usage`, see Cycle-5 item 4 above). ✔
- Secondary LOWs (job-id keying via returned `job.id`; SC3 cache-hit spy/counter override; moved-DTO import grep; stale `onlyBuiltDependencies` prose) all remain addressed.

### New concerns (fresh adversarial pass)

- **MEDIUM — `playwright` is declared only as a root `devDependency` (`pnpm add -w playwright@1.62.1`), but the worker imports `chromium` from `playwright` at RUNTIME and the worker Dockerfile runs `pnpm exec playwright install` AFTER `pnpm install --frozen-lockfile --prod` — which prunes devDependencies (even with `shamefullyHoist: true` in `pnpm-workspace.yaml:5`).** 06-01 step 6 (line 147) adds playwright ONLY via `pnpm add -w playwright@1.62.1` labeled "root build/dev dep", and does NOT add it to `apps/worker/package.json`. Yet (a) `apps/worker/src/app/playwright-extraction.ts` imports `chromium` from `playwright` (the launch call at 06-01 step 5 line 141), so the worker module cannot resolve `playwright` at runtime unless it is a worker dependency (with `shamefullyHoist` the hoisted root node_modules is gone after `--prod` pruning); and (b) 06-03 Task 1 (c) (line 84) explicitly states the chromium install runs in the runtime stage "where `playwright` is present as a worker `--prod` dependency" — but 06-01 never declares it there. The plan is internally inconsistent: the artifact summary at 06-01 line 252 even CLAIMS "playwright@1.62.1 ... declared in apps/worker/package.json dependencies (worker runtime dep, review finding 1)", while the action (line 147) does not do so, and no acceptance_criteria greps for `playwright` in `apps/worker/package.json`. Concretely this causes two failures: (i) worker container boot throws `Cannot find module 'playwright'` (same failure class as the Cycle-1 jsdom / Cycle-2 DI blockers); (ii) `RUN pnpm exec playwright install --with-deps chromium` fails in the worker Dockerfile runtime stage because `playwright` was pruned by `--prod`. Fix: in 06-01 step 6 add `pnpm --filter "./apps/worker" add playwright@1.62.1` (runtime `dependencies`) so the worker's import resolves under the isolated linker AND survives `--prod`; keep/adjust the root `pnpm add -w` only if a build-time need exists, but it must not be the sole declaration. Add an acceptance grep for `"playwright"` in `apps/worker/package.json`. PLAN.md change needed in 06-01 step 6 (worker target) — NOT yet present.

- **LOW (non-blocking, informational) — `apps/worker/package.json` runtime-dependency set is only partially enumerated; base NestJS runtime deps are not explicitly declared.** 06-01 step 5 scaffolds the worker as a NestJS `ApplicationContext` and step 6 lists only the NEW deps (`@nestjs/bullmq`, `bullmq`, `ioredis`, `playwright`, `jsdom`). The worker's `@Injectable()`, `WorkerHost`, `NestFactory.createApplicationContext`, and Prisma access require base runtime deps (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-...`? — it is non-HTTP so platform-express is NOT needed, but `@nestjs/core`/`@nestjs/common` are, plus `@prisma/client`). With `shamefullyHoist: true` these may hoist from sibling packages and resolve in a full install, but under `pnpm install --prod` in the worker image only DECLARED worker deps (and hoisted prod deps of other packages) are present; relying on hoist for undeclared runtime deps is fragile. The scaffold task should explicitly enumerate the worker's full runtime `dependencies` (including `@nestjs/core`, `@nestjs/common`, `ioredis`, `playwright`, `jsdom`, `@prisma/client`, etc.) in `apps/worker/package.json`. Non-blocking because the scaffold step owns it; flagged so the implementer does not lean on `shamefullyHoist` for undeclared runtime deps. No separate PLAN.md task strictly required beyond ensuring the scaffold declares a complete `dependencies` block (the playwright MEDIUM above is the concrete instance of this gap).

- **LOW (verified NON-issue, logged to close it) — PLAYWRIGHT_BROWSERS_PATH / fonts are NOT required.** Fresh check: the worker container runs as root (no `USER`), `pnpm exec playwright install --with-deps chromium` (06-03 Task 1 (c)) installs Chromium to the default `~/.cache/ms-playwright` under `/root`, and at runtime root resolves browsers from the same path, so no `PLAYWRIGHT_BROWSERS_PATH` override is needed. `playwright install --with-deps` also installs the required alpine system libs (nss, freetype, harfbuzz, etc.), so Chromium will launch; fonts are not required for DOM parsing/crawling. No concern.

### Risk Assessment (Cycle 6)

The 4 Cycle-5 findings are correctly and soundly addressed (each maps to a concrete, verifiable `<action>`/`<acceptance_criteria>`, and items 1-3 were re-traced to the live Dockerfile/package layout). All 10 prior findings (Cycle 1 + 2 + 3 + 4) remain resolved with no regression. One NEW MEDIUM was found: `playwright` is added only as a root `devDependency` while the worker imports it at runtime and the worker Dockerfile's `--prod` install prunes it — an internal plan contradiction (line 252 claims it is in worker `dependencies`; line 147 does not add it there, and no acceptance grep checks it). This is the same bootstrap/runtime-blocker class as the Cycle-1 jsdom and Cycle-2 DI findings and is NOT yet in any PLAN.md task. One LOW informational (worker base runtime-deps enumeration; the playwright MEDIUM is its concrete instance) and one verified-clean LOW (PLAYWRIGHT_BROWSERS_PATH/fonts) round out the pass. No NEW HIGH concerns.

### Consensus Summary (Cycle 6 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction at `eslint.config.mjs:42`); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats; `@fit/*` source-bundling by webpack makes the Docker COPY fixes robust; `chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] })` correctly specified (Cycle 4 + Cycle-5 item 4); worker Dockerfile now builds `worker:build` + copies `apps/worker/dist` (Cycle-5 item 1); BullMQ deps declared in api/worker/extraction-core with `--filter` targets (Cycle-5 item 2); `playwright install --with-deps chromium` pinned to the runtime stage (Cycle-5 item 3).
- **4 Cycle-5 concerns: RESOLVED** — worker:build + worker/dist COPY (06-03 Task 1 (f)(g), grep-verifiable); api/worker/extraction-core BullMQ deps via `--filter` (06-01 step 6, acceptance FINDING 2); playwright-install in runtime stage (06-03 Task 1 (c), acceptance FINDING 3); `--disable-dev-shm-usage` added (06-01 step 5/acceptance FINDING B).
- **10 prior concerns: RESOLVED** (Cycle-1 ×5, Cycle-2 ×2, Cycle-3 ×3, Cycle-4 ×1) — re-confirmed, no regression.
- **NEW actionable concern:** `playwright` declared only as a root `devDependency`, not as a `apps/worker` runtime dependency, so the worker's `import { chromium } from 'playwright'` and the worker Dockerfile's `pnpm exec playwright install` (post-`--prod`) fail — MEDIUM, NOT yet in any PLAN.md task/acceptance_criteria (internal contradiction: 06-01 line 252 claims it is in worker `dependencies`; line 147 does not add it; no grep acceptance). One LOW non-blocking observation (worker base runtime-deps enumeration; the playwright MEDIUM is its concrete instance).
- **Divergent views:** None material beyond the new MEDIUM playwright-dependency gap above.

---

*Cycle 6 complete. 0 HIGH-severity concerns; 1 actionable MEDIUM (`playwright` not declared as an `apps/worker` runtime dependency — root devDependency is pruned by `--prod`) remains unresolved in the PLAN.md files; all 14 prior findings (Cycle 1 ×5, Cycle 2 ×2, Cycle 3 ×3, Cycle 4 ×1, Cycle 5 ×4) are RESOLVED with no regression.*

---

## Cycle 7 Re-Review (2026-08-22T23:45:00+00:00)

> Convergence check. Inline, source-grounded adversarial re-review. No external AI CLI used. Verified the Cycle-6 `playwright`-dependency fix against the CURRENT plan text (06-01 step 6 line 148 + acceptance line 165 + artifact line 254) AND source-grounded the surrounding runtime surface against the live repo: `docker/api/Dockerfile` (no `USER`; `RUN pnpm install --frozen-lockfile --prod` at line 47; `EXPOSE 3000` at line 53; build `api:build` line 30; runtime `COPY apps/api/dist` line 50), `docker/docker-compose.yml` (postgres+api+fixture only, no REDIS_URL on api), and `pnpm-workspace.yaml:5 shamefullyHoist: true` + `onlyBuiltDependencies: [spawn-sync]` (lines 6-7). Re-traced every prior-cycle fix to source. Ran a fresh adversarial pass on env-var wiring, worker runtime-dependency closure, and Docker manifest completeness.

### Per-finding status of the Cycle-6 item

- **MEDIUM — `playwright` was declared only as a root `devDependency`; worker imports it at RUNTIME and the worker Dockerfile's `--prod` install prunes it → RESOLVED (sound, verified).** The fix is now correctly encoded in three places:
  1. **Runtime dep declared on the worker (the defect itself):** 06-01 step 6 line 148 adds `pnpm --filter "./apps/worker" add playwright@1.62.1` (distinct from the `pnpm add -w playwright@1.62.1` root devDep one line above), targeting `apps/worker/package.json` `dependencies` with the pinned `1.62.1`.
  2. **Acceptance grep closes the gap:** 06-01 acceptance line 165 ("MEDIUM Cycle-6 fix") requires `apps/worker/package.json` `dependencies` to include `"playwright": "1.62.1"` verified by `grep -n '"playwright"' apps/worker/package.json`. This is the exact grep the Cycle-6 finding demanded and which was previously absent.
  3. **Artifact note corrected:** 06-01 artifact line 254 now reads "playwright@1.62.1 added via `pnpm add -w` at the repo root AND `pnpm --filter "./apps/worker" add playwright@1.62.1` so it lands in `apps/worker/package.json` `dependencies`" — removing the prior internal contradiction (old line 252 claimed worker `dependencies` while the action never added it).
  Repo-grounded risk model confirmed: `docker/api/Dockerfile:47` runs `pnpm install --frozen-lockfile --prod`; `pnpm-workspace.yaml:5` `shamefullyHoist: true` does NOT prevent `--prod` from pruning a root devDep (Cycle-2/6 already established this for `jsdom`); and 06-03 Task 1 (c) (line 84) installs chromium in the RUNTIME stage "where `playwright` is present as a worker `--prod` dependency" — which is now true. Because `playwright` is a declared worker dependency, its import (`apps/worker/src/app/playwright-extraction.ts`) resolves under pnpm's isolated linker AND survives `--prod`, and `pnpm exec playwright install --with-deps chromium` succeeds in the worker image. Both failure modes (i) `Cannot find module 'playwright'` and (ii) chromium-install failure are closed. ✔

### Confirmation that all prior (Cycle 1 + 2 + 3 + 4 + 5) items remain resolved

All 14 prior actionable findings are still present and correct in the current plan text — no regression by later edits (each re-traced to source):

- **Cycle-1 (5):** jsdom@26.1.0 in `apps/worker/package.json` `dependencies` (06-01 step 6 line 149; acceptance line 164) — lockfile-consistent; Temu fixture captured at `docker/fixture/html/product/temu-goods.html` (06-01 Task 2 step 0 line 182) consumed by worker spec + 4-service e2e; literal `'extract'` job name (06-01 step 3 line 137; acceptance line 161); `buildNormalizeDto` homed in `apps/worker/src/app/normalize-mapper.ts` (06-01 step 5 / 06-02 Task 1 line 83; acceptance line 162); worker healthcheck `apk add --no-cache redis` (06-03 Task 1 step 2d line 84; acceptance line 101). ✔
- **Cycle-2 (2):** `PlaywrightExtraction` `@Injectable()` + `WorkerModule` provider (06-01 step 5 line 141; acceptance line 164); `packages/extraction-core/package.json` COPY added to BOTH `docker/api/Dockerfile` (06-03 Task 3) and worker Dockerfile (06-03 Task 1 step 2b), each `grep -c >= 2` (acceptance lines 103-104, 163-164). ✔
- **Cycle-3 (3):** `ExtractionCoreModule` `exports` `[ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR]` (06-01 step 1 line 133; acceptance line 165) extended with `RedisMappingService` in both `providers`/`exports` (06-02 Task 2 step 1 line 107; acceptance line 123); worker `EXPOSE 3000` dropped (06-03 Task 1 step 2e line 85; acceptance line 104); api `packages/ai-extraction/package.json` COPY in both stages (06-03 Task 3 line 152; acceptance line 165). ✔
- **Cycle-4 (1):** `chromium.launch` `--no-sandbox` under root worker (now also `--disable-dev-shm-usage`, Cycle-5 item 4). ✔
- **Cycle-5 (4):** worker Dockerfile builds `worker:build` + copies `apps/worker/dist` (06-03 Task 1 (f)(g), acceptance line 105); api/worker/extraction-core BullMQ deps via explicit `--filter` (06-01 step 6 lines 143-146, acceptance FINDING 2 line 160); `playwright install --with-deps chromium` pinned to the runtime stage (06-03 Task 1 (c), acceptance FINDING 3 line 106); `--disable-dev-shm-usage` added (06-01 step 5 / acceptance FINDING B line 166). ✔
- Secondary LOWs (job-id keying via returned `job.id`; SC3 cache-hit spy/counter override; moved-DTO import grep; stale `onlyBuiltDependencies` prose) all remain addressed.

### New concerns (fresh adversarial pass)

- **LOW (informational, already mitigated — NOT blocking) — `EXTRACTION_JOB_ATTEMPTS` / `EXTRACTION_JOB_BACKOFF_MS` env vars promised in 06-02 but not carried into 06-03's `<action>`.** 06-02 Task 1 step 1 (line 81) says "Add the EXTRACTION_JOB_ATTEMPTS / EXTRACTION_JOB_BACKOFF_MS env defaults to the compose env in 06-03 (no secret)." 06-03 Task 1 step 1 (line 81) sets the worker environment to `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY` only and never adds those two. This is a cross-plan loose end, BUT it is already mitigated: 06-02 Task 1 step 1 also hard-codes the code defaults `Number(process.env.EXTRACTION_JOB_ATTEMPTS ?? 3)` and `Number(process.env.EXTRACTION_JOB_BACKOFF_MS ?? 5000)`, so the worker/api function correctly without the compose vars (attempts=3, backoff=5000ms). No PLAN.md change is strictly required for correctness; the only residual is that the retry/backoff knobs are not externally tunable via compose at runtime. Optional PLAN.md tightening: add the two env entries to both `api` and `worker` service `environment:` blocks in 06-03 Task 1 step 1 so the promise in 06-02 is honored. Listed as informational/mitigated, NOT counted as an actionable blocker.

- **LOW (verified NON-issue, logged to close it) — api/worker Redis env wiring is complete and correct.** 06-01 step 2 (line 135) sets `BullModule.forRoot({ connection: { url: process.env.REDIS_URL ?? 'redis://redis:6379', maxRetriesPerRequest: null, enableReadyCheck: false } })` in the api, and 06-01 step 5 (line 141) repeats the identical `BullModule.forRoot` in the worker module. 06-03 Task 1 step 1 (line 81) adds `REDIS_URL=redis://redis:6379` to the worker and "ensure api REDIS_URL=redis://redis:6379 is set in compose" (line 82). `RedisMappingService` (06-02 Task 2 step 1) builds its ioredis client from `process.env.REDIS_URL ?? 'redis://redis:6379'`. No `REDIS_HOST`-style split vars are needed because the scheme-bearing `REDIS_URL` is used end-to-end. Even if the api compose entry were omitted, the code default `'redis://redis:6379'` matches the compose `redis` service host, so connectivity holds. No concern.

- **LOW (verified NON-issue, logged to close it) — worker runtime-dependency closure is complete under `--prod`.** The worker declares `@nestjs/bullmq`, `bullmq`, `ioredis`, `playwright`, `jsdom` explicitly (06-01 step 6) plus base NestJS/Prisma deps owned by the step-5 scaffold (`@nestjs/common`, `@nestjs/core`, `@prisma/client` — non-HTTP, so no `platform-express` needed). The build-stage manifest COPY set (06-03 Task 1 (b)) includes `extraction-core`, `extraction`, `ai-extraction`, and `apps/worker` in addition to the api-template `types/measurements/fit-engine/db`, covering the full `@fit/*` dependency closure. `pnpm install --frozen-lockfile --prod` (api-Dockerfile-derived, `docker/api/Dockerfile:47`) therefore retains every declared worker runtime dep, including the now-fixed `playwright` and `jsdom`. No missing-runtime-dep blocker remains. The Cycle-6 LOW about "base runtime deps enumeration" is owned by the scaffold step and is not a plan-contradiction of the kind that blocked (unlike the playwright root-devDep-vs-worker-dep contradiction, which is now fixed).

### Risk Assessment (Cycle 7)

The Cycle-6 `playwright`-dependency fix is correctly and soundly resolved — the worker now declares `playwright@1.62.1` in its own `dependencies` (06-01 step 6 line 148), an acceptance grep (line 165) verifies it, and the formerly-contradictory artifact line (254) is corrected; the `--prod` prune in `docker/api/Dockerfile:47` will retain it, closing both failure modes. All 14 prior findings (Cycle 1 ×5, Cycle 2 ×2, Cycle 3 ×3, Cycle 4 ×1, Cycle 5 ×4) remain resolved with no regression, each re-traced to source. The fresh adversarial pass surfaced one informational LOW (the `EXTRACTION_JOB_ATTEMPTS/BACKOFF_MS` env promise from 06-02 not carried into 06-03) which is fully mitigated by the `??` code defaults — not a blocker — plus two verified-clean LOWs (Redis env wiring complete; worker runtime-dep closure complete). No NEW HIGH concerns, and no NEW actionable MEDIUM/LOW that the latest PLAN.md fails to mitigate.

### Consensus Summary (Cycle 7 update)

- **Agreed strengths (unchanged):** promote-to-`@fit/extraction-core` boundary compliance (eslint `scope:app`→pure/app/infra/extraction at `eslint.config.mjs:42`); D-01/D-03 reuse intact; D-04 fail:true=completed honored; GET fallback chain correct; no HIGH threats; `@fit/*` source-bundling by webpack makes the Docker COPY fixes robust; `chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] })` correctly specified; worker Dockerfile builds `worker:build` + copies `apps/worker/dist`; BullMQ deps declared in api/worker/extraction-core with `--filter` targets; `playwright install --with-deps chromium` pinned to the runtime stage; `jsdom` and `playwright` both now declared as `apps/worker` runtime dependencies (Cycle-1 + Cycle-6 fixed).
- **Cycle-6 concern: RESOLVED** — `playwright@1.62.1` declared in `apps/worker/package.json` `dependencies` (06-01 step 6 line 148; acceptance grep line 165; artifact corrected line 254); worker import + chromium install now survive `--prod`.
- **14 prior concerns: RESOLVED** (Cycle-1 ×5, Cycle-2 ×2, Cycle-3 ×3, Cycle-4 ×1, Cycle-5 ×4) — re-confirmed, no regression.
- **New concerns:** Only one informational LOW (`EXTRACTION_JOB_ATTEMPTS`/`EXTRACTION_JOB_BACKOFF_MS` env vars promised in 06-02 but not added to 06-03 compose env) — fully mitigated by `?? 3`/`?? 5000` code defaults; NOT a blocker and NOT counted as actionable. Two verified-clean LOWs (Redis env wiring complete; worker runtime-dep closure complete under `--prod`).
- **Divergent views:** None material. The plans are internally consistent and convergence-complete.

---

*Cycle 7 complete. 0 HIGH-severity concerns; 0 actionable MEDIUM/LOW concerns remain unresolved in the PLAN.md files (the sole NEW item is an informational LOW already mitigated by code defaults). All 15 prior findings across Cycle 1–6 are RESOLVED with no regression.*
