# Phase 6: Async Extraction - Context

**Gathered:** 2026-08-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Introduce background extraction jobs via Redis + BullMQ so expensive work (Playwright page rendering, image acquisition, Gemini vision fallback) runs asynchronously with retries/backoff and observable status — introduced only after the synchronous path is proven (ADR-007). A new `POST /v1/extraction/jobs` returns a job id immediately; `GET /v1/extraction/jobs/:id` exposes status (queued/active/completed/failed) and the full result on completion. The synchronous `POST /v1/extraction/normalize` keeps working unchanged. The worker is a new NestJS app in Docker Compose alongside API, Postgres, and Redis, reusing the existing extraction module so completed jobs funnel through the Phase 5 cache. Covers R011.

</domain>

<decisions>
## Implementation Decisions

### Worker architecture & cache reuse
- **D-01:** The worker is a **NestJS app consuming a BullMQ queue**, reusing the **existing extraction module** so normalize + cache read/write run through the *same* code as the synchronous `/v1/extraction/normalize` endpoint. Both API and worker import the shared extraction module. — **Reversibility:** costly — both API and worker depend on the shared module; relocating the pipeline later touches both.

### Async job scope
- **D-02:** `POST /v1/extraction/jobs` takes **marketplace + url + externalId** (not `RawProductData`). The worker **Playwright-renders the page, runs the Temu adapter server-side, normalizes, and caches**; `GET /v1/extraction/jobs/:id` returns the **full `ExtractionResultDto`**, reusing the Phase 5 cache. Matches ADR-006 ("Playwright worker in M006") and R011's "Playwright navigation" wording. — **Reversibility:** costly — publishes the jobs API contract and the worker input shape.
- **D-02b (agent's discretion):** The Phase 4 `TemuAdapter` was written for the browser content-script DOM; running it server-side under Playwright requires it to accept a Playwright `Page` / parsed DOM rather than browser `document`. Planner decides the refactor shape (e.g., a `Page`-accepting extract entrypoint), keeping selectors inside `packages/extraction` (ADR-006).

### Job status persistence
- **D-03:** Job state + result live in **BullMQ/Redis only**. `GET /v1/extraction/jobs/:id` reads the queue, and **falls back to the Phase 5 cache (by `productKey`)** when the BullMQ job is evicted, so a completed result is never lost. A durable Postgres `ExtractionJob` table is **deferred to Phase 7** (R012 logging/metrics). — **Reversibility:** reversible.

### Retry / backoff / failure semantics
- **D-04:** **3 attempts, exponential backoff (~5s base, env-configurable)**; **failed jobs are retained in Redis** (observable + replayable) — satisfies R011 SC3 "never silently dropped". **Principle:** a `fail:true` *insufficient-data* result is a **completed** job (recoverable), **not** a failure; only infra/extraction errors (Playwright crash, network/429/5xx, unrecoverable adapter error) count as job failures that exhaust retries. — **Reversibility:** reversible (tunable).

### Docker / Redis wiring
- **D-05:** **Standard compose** — a `redis:7-alpine` service (healthcheck `redis-cli ping`) plus a **dedicated `worker` service** built from its own Dockerfile (NestJS worker entrypoint). API + worker share one `REDIS_URL` (default `redis:6379` in compose); the worker's healthcheck is **Redis/BullMQ liveness** (no HTTP port). `GEMINI_API_KEY` and `DATABASE_URL` flow to the worker via the same env pattern as the API. — **Reversibility:** reversible (compose config).

### Queue / enqueue wiring
- **D-06:** **Shared BullMQ config via the extraction module** — a single `EXTRACTION_QUEUE` constant + `BullModule.forRoot({ connection: REDIS_URL })`; the API's jobs controller injects `Queue` to enqueue, the worker consumes via a `@Processor`. Both apps read the same `REDIS_URL`; the worker connection sets `maxRetriesPerRequest: null` (BullMQ guidance). **Job payload = `{ marketplace, url, externalId }`**. — **Reversibility:** costly — queue name + connection shared by both apps.

### the agent's Discretion
- Exact BullMQ `attempts` / `backoff.delay` values (locked principle: 3 attempts, exponential, ~5s base, env-configurable).
- Worker Dockerfile specifics (copy `docker/api/Dockerfile`, adjust entrypoint to the worker build output).
- Redis connection options + the worker liveness healthcheck script.
- `GET /v1/extraction/jobs/:id` response envelope (status + result fields) — follow `docs/API_CONTRACT.md`.
- Whether `POST /v1/extraction/jobs` is `@Public()` or requires auth (R006 anonymous evaluation precedent suggests anonymous is acceptable; planner decides).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Async extraction contract
- `docs/API_CONTRACT.md` §Extraction — `POST /v1/extraction/jobs` + `GET /v1/extraction/jobs/:id` (the async contract); API principles (validate payloads, structured errors, no raw LLM creds, marketplace details out of generic fit endpoints).
- `docs/ARCHITECTURE.md` §5 (Responsibilities — API owns job creation; Worker owns asynchronous page extraction, Playwright work, image acquisition, AI fallback, retry/backoff, normalization jobs), §6 (Extraction boundary — `MarketplaceExtractor`), §8 (Failure handling).
- `docs/DECISIONS.md` — ADR-006 (marketplace adapters; "Playwright worker in M006"), ADR-007 (async jobs only after the synchronous path is proven — now satisfied).
- `docs/EXTRACTION.md` — extraction priority ladder, `MarketplaceExtractor` interface, `RawProductData`, caching (versioned keys).
- `docs/DATA_MODEL.md` — persistence guidance (store raw + normalized, extraction method/version).
- `docs/V1_PLAN.md` — "Async workers" checklist: Add BullMQ, extraction queue, worker, retry/backoff, job status, Redis health checks. *(Numbered "Phase 7" there; ROADMAP maps this work to Phase 6 — ROADMAP is authoritative.)*
- `docs/Fit-Aware Shopping — V1 Implementation Handoff.md` — §`apps/worker` (owns BullMQ, Playwright, image acquisition, AI extraction, retries, background normalization, persistence; "do not make the worker a prerequisite for the first synchronous implementation"), async extraction endpoints, and the build checklist: "add Redis; add BullMQ; add worker; create extraction queue; add retry/backoff; add job status; add Redis health checks."
- `docs/README.md` — line 35 "Redis + BullMQ for asynchronous extraction jobs", line 174 "Add Redis/BullMQ for extraction tasks that need async processing."

### Prior-phase decisions this phase builds on
- `.planning/phases/05-ai-fallback/05-CONTEXT.md` — D-04 (`packages/ai-extraction` is `scope:app`, reused by the worker), D-10/D-11/D-12 (Phase 5 cache: Postgres, keyed by `productKey` + version stamps, only `fail:false` cached, full response replay — the cache the worker must reuse), D-15 (env-gated `GEMINI_API_KEY`, graceful degradation).
- `.planning/phases/04-real-marketplace-adapter/04-CONTEXT.md` — D-04 (image-only charts exposed for the vision seam), D-06 (`goods_id` → `externalId` for Temu), D-11/D-12/D-13 (`RawProductData`, sync `/v1/extraction/normalize`, full raw payload enabling cache keys).
- `.planning/phases/02-api/02-CONTEXT.md` — D-03 (chart-hard → 200 `fail:true`; 422 reserved for DTO), `@Controller('fit')` single-segment + `@HttpCode(200)` conventions the new jobs endpoints follow.

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — R011 (this phase: Redis + BullMQ async extraction, retries/backoff, observable status, after sync proven).
- `.planning/ROADMAP.md` Phase 6 — Goal, Success Criteria (1–4), dependencies (Phase 5 cache + vision fallback reuse, Phase 2 API + worker container).
- `.planning/PROJECT.md` — Constraints (ADR-007 async only after sync proven; R013 Docker Compose local; ADR-006 extraction behind interface), Key Decisions table.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/ai-extraction` (Phase 5 D-04) — Gemini vision provider + strict schema validation + retry; `scope:app`; imported by `apps/api`, **reused by the worker** (D-01/D-05).
- `packages/extraction` (Phase 4) — `AdapterRegistry`, `FixtureAdapter`, `TemuAdapter`, `RawProductData`, `EXTRACTOR_VERSION`. The `TemuAdapter` is the extraction logic the worker runs **server-side under Playwright** (D-02); it currently targets the browser content-script DOM and must be adapted to accept a Playwright `Page`/parsed DOM (D-02b).
- `apps/api/src/app/extraction/extraction.service.ts` — the normalize + Phase 5 cache read/write orchestration. **The shared code the worker reuses** (D-01) so cache keys never diverge.
- `packages/measurements` — `parseChartText`/`normalizeChart`, `PARSER_VERSION`, `Diagnostic`; vision/adapter rows flow through unchanged.
- `packages/db` (Prisma) — the Phase 5 cache table; the worker writes cache rows via the shared extraction module's `PrismaService`.
- `apps/api/src/app/extraction/dto/` — `normalize.dto.ts` (`RawProductData` inputs), `extraction-result.dto.ts` (`ExtractionResultDto` the jobs endpoint returns).
- `docker/docker-compose.yml` — currently `postgres` + `api` + `fixture`; **no Redis/worker yet** (D-05).
- `docker/api/Dockerfile` — template for the new worker Dockerfile (D-05).
- `apps/api/src/app/fit/fit.service.ts` `deriveStableId` — `productKey` = `sha256(marketplace:url)` first 12 hex, the cache-fallback key (D-03).

### Established Patterns
- Phase 5 cache: only `fail:false` cached, keyed by `productKey` + version stamps, full response replay (D-11/D-12) — worker output must funnel through the **same** cache write (D-01/D-03).
- Chart-hard / vision → `200` + `fail:true`; `422` reserved for DTO (Phase 4/5 convention) — a `fail:true` result is a **completed** job, distinct from a job **failure** (D-04).
- `@Controller('fit')` single-segment + global `v1` prefix; `@HttpCode(200)` stateless reads — jobs endpoints follow the same convention (e.g., `@Controller('extraction')` with `/jobs`, `/jobs/:id`).
- `scope:pure` / `scope:app` module-boundary gate — the worker is `scope:app`; it may import `scope:app` (`ai-extraction`, `extraction`, `db`) + `scope:pure` (`types`, `measurements`, `fit-engine`), never the reverse.
- Env-gated feature absence (Phase 5 D-15 `GEMINI_API_KEY`) — the worker degrades gracefully if the key is absent.

### Integration Points
- New `apps/worker` (NestJS) — created in Nx; added to `tsconfig.base.json` paths + `pnpm-workspace.yaml`; `scope:app` tag; shares the extraction module + `BullModule` config (D-01/D-06).
- New `POST /v1/extraction/jobs` + `GET /v1/extraction/jobs/:id` in the API extraction module (enqueue + read status).
- `docker-compose.yml` gains `redis:7-alpine` + `worker` services; API + worker `depends_on` redis healthy (D-5).
- The shared extraction module + `BullModule` config (D-06) is the concrete mechanism for D-01's reuse: API enqueues via injected `Queue`, worker consumes via `@Processor`.
- The extension's switch from `/normalize` to `/jobs` for hard pages is a **Phase 7 consumer concern** (R011 is backend-only) — out of scope here.

</code_context>

<specifics>
## Specific Ideas

- "Playwright worker in M006" (ADR-006 / ARCHITECTURE §5) — the worker is where Playwright-based server-side extraction lands; this is a new server-side extraction capability, not just offloading the existing extension path.
- Job payload `{ marketplace, url, externalId }` (D-06) — `externalId` = Temu `goods_id` (Phase 4 D-06).
- Redis-only state + cache fallback (D-03) means completed results are always recoverable via the Phase 5 cache by `productKey`, even after BullMQ evicts the job.
- `fail:true` ≠ job failure (D-04): the "never silently dropped" guarantee (R011 SC3) applies only to infra/extraction failures, so insufficient-data outcomes do not mask real failures.

</specifics>

<deferred>
## Deferred Ideas

- **Durable Postgres `ExtractionJob` table** for job history/metrics — Phase 7 (R012 logging/metrics).
- **API `/v1/health` reporting Redis connectivity** — considered during discussion, not selected; belongs to Phase 7 observability.
- **Extension consumer switch to `/jobs`** (polling UI for job status) — Phase 7 consumer concern; R011 is backend-only.
- **Rate limiting on `/jobs` endpoints** — Phase 7 (R012).
- **SSRF/IP blocking for image fetch** — deferred to Phase 7 in Phase 5 (R012).

</deferred>

---

*Phase: 6-Async Extraction*
*Context gathered: 2026-08-22*
