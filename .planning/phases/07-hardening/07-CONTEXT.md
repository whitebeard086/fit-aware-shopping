# Phase 7: Hardening - Context

**Gathered:** 2026-08-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Make V1 safe, debuggable, and regression-proof — rate limits, structured logging/metrics, an extraction fixture regression suite, adapter/extractor versioning policy, a cache invalidation policy, auth hardening, graceful insufficient-data UX, and verification that the Definition of V1 done holds end-to-end (R012 + REQ-V1-DONE). This phase sits on top of Phases 2–6 (API, extension, real extraction, AI fallback, async jobs) and hardens what already exists; it does not add new product capabilities. Scope is bounded by R012 and the V1 scope guard (no marketplace-wide search, mobile, checkout, camera, ML fit, or LLM fit decisions — R016–R020).

</domain>

<decisions>
## Implementation Decisions

### Auth Hardening (R012)
- **D-01:** Phase 7 auth hardening includes **login rate-limit/lockout** (brute-force protection on register/login: max attempts per IP/account with temporary lockout) and **refresh-token rotation + revocation** (rotate on use; support revocation via a small server-side token store). It explicitly **excludes email verification and password reset** — those need SMTP/email infra that does not exist and add no value for a local single-user V1. — **Reversibility:** costly — adds a token denylist/store and lockout state that depend on the existing auth module (Phase 2 02-02); removing later touches register/login/refresh flows.

### Rate Limiting (R012)
- **D-02:** Apply rate limiting to the anonymous/expensive endpoints **`POST /v1/fit/evaluate`**, **`POST /v1/extraction/normalize`** (can trigger the Gemini vision fallback — highest abuse/LLM-cost risk), and **`POST /v1/extraction/jobs`** (enqueues a Playwright+BullMQ worker job). Authed routes (`/fit-profiles`, `/auth`) are covered by the login lockout (D-01) and are not separately throttled here. Use `@nestjs/throttler`; failures return a structured `429`. — **Reversibility:** reversible — guard/module config only; no contract change.
- **D-03:** Keying is **hybrid**: per-user (JWT `sub`) on authenticated routes, per-IP on anonymous routes (the three endpoints above). Behind `localhost` all anonymous traffic shares `127.0.0.1`, which is acceptable for a single-user V1. — **Reversibility:** reversible.

### Observability — Logging (R012)
- **D-04:** Add **`pino` via `nestjs-pino`** for structured **JSON logs to stdout** across the API and the worker (replacing/augmenting the current default `NestJS Logger` instances in `apps/worker` and `packages/extraction-core`). — **Reversibility:** reversible — logging transport swap; no contract change.

### Observability — Metrics (R012)
- **D-05:** Add **Prometheus** (`@willsoto/nestjs-prometheus` + `prom-client`) exposing a `/metrics` endpoint with counters/gauges for: HTTP request counts/latency, extraction success/failure, async job throughput/status, and cache hit/miss. Meets the "metrics" part of R012. — **Reversibility:** reversible — adds a `/metrics` surface + dependency; removable without breaking the API contract.

### Cache Invalidation Policy (R012 / Phase 5 deferrals)
- **D-06:** Add **`POST /v1/extraction/reprocess`** accepting `{ marketplace + url }` or `{ productKey }`. It **invalidates the cached row** (by `productKey`) and **enqueues a Phase 6 BullMQ job** (non-blocking; reuses the worker + the existing cache write path, D-01/D-03 of Phase 6) so re-extraction funnels through the same code. This is the manual escape hatch when an adapter/parser version was wrong. — **Reversibility:** costly — publishes a new API contract (`/v1/extraction/reprocess`).
- **D-07:** **No TTL sweep, no row pruning, and no LLM negative-cache/backoff** in this phase. Version-in-key invalidation (Phase 5 D-10/D-13) remains the primary mechanism; for a local single-user V1 the extra machinery is not warranted yet. — **Reversibility:** reversible (can be added later).

### V1-Done Verification (REQ-V1-DONE)
- **D-08:** Verify the Definition of V1 done with a **hybrid** approach: a **scripted API-level e2e** as the automated gate (create a fit profile → `POST /v1/extraction/normalize` against a fixture shirt → `POST /v1/fit/evaluate` → assert recommended size + why + confidence + a safe insufficient-data case) **plus a documented manual extension checklist** (the extension `/jobs` consumer switch is deferred from Phase 6, so full automated extension coverage is partial). — **Reversibility:** reversible — test + doc only.

### the agent's Discretion
- **Fixture regression suite scope** — which Temu fixtures/edge cases to expand, and whether it runs in CI (GitHub Actions) or just via `pnpm`/`nx` test. Local-V1 default: expand the existing fixture set + edge cases (image-only, mixed units, malformed, hidden-behind-interaction per `docs/EXTRACTION.md`) and run via the existing test runner; CI optional.
- **Adapter/extractor versioning policy** — `EXTRACTOR_VERSION` (`0.1.0`), `PARSER_VERSION` (`1.0.0`), `ENGINE_VERSION` (`1.0.0`), `AI_MODEL_VERSION` already exist and already drive cache keys (Phase 5 D-10). "Hardening" = a documented bump policy + re-running fixtures on bump; the reprocess endpoint (D-06) covers manual cases. Planner decides the doc + any fixture-rerun hook.
- **Graceful insufficient-data UX across the async `/jobs` path** — backend must surface a `fail:true` job result as insufficient-data; the extension `/jobs` consumer switch is a separate deferred concern (Phase 6), so planner decides backend-only scope here.
- **SSRF/IP blocking for the image fetch** — explicitly deferred to Phase 7 from Phase 5 D-07 (and listed under R012). Planner decides whether to include it in this phase's hardening scope.
- **`/v1/health` reporting Redis connectivity** — deferred from Phase 6; planner decides inclusion under observability.
- **Login lockout specifics** (attempt count, lockout window, burst) and **Prometheus metric dimensions / `/metrics` scrape config** — follow the rate-limit and metrics defaults above.
- **pino transport config** (stdout JSON) — standard Docker-friendly setup.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Architecture, decisions & security
- `docs/ARCHITECTURE.md` §5 (Responsibilities — API/Worker split), §6 (Extraction boundary, `MarketplaceExtractor`), §8 (Failure handling — insufficient-data, stale cached data), §9 (Security — untrusted input, no LLM creds to extension, SSRF surface), §10 (Observability — structured logging/metrics intent).
- `docs/DECISIONS.md` — ADR-005 (AI extraction-only), ADR-006 (extraction behind interface; Playwright worker in M006), ADR-007 (async only after sync proven), ADR-009 (store raw + normalized), ADR-010 (confidence vs score separation).
- `docs/API_CONTRACT.md` §Extraction (`/v1/extraction/normalize`, `/v1/extraction/jobs`, async contract), §Auth (register/login/refresh), §Fit (`/v1/fit/evaluate`, `/v1/fit-profiles`) — endpoint conventions, structured errors, versioning.
- `docs/EXTRACTION.md` — extraction ladder, `RawProductData`, caching (versioned keys, staleness), fixture list (edge cases to cover in the regression suite).
- `docs/DATA_MODEL.md` — persistence guidance (raw + normalized, extraction method/version); `ProductSize`/`ExtractionResultDto` fields the metrics/logging may read.
- `docs/V1_PLAN.md` — "Hardening" / V1-done checklist this phase builds toward.
- `docs/Fit-Aware Shopping — V1 Implementation Handoff.md` — §Caching (invalidation on code change, "do not build a marketplace-wide index"), §Failure Handling ("never return a confident recommendation based on guessed data"), §`apps/worker` (BullMQ/Playwright/retry responsibilities).

### Prior-phase decisions this phase hardens
- `.planning/phases/05-ai-fallback/05-CONTEXT.md` — D-07 (image fetch caps; SSRF deferred to Phase 7), D-10/D-11/D-12/D-13 (cache key scheme, version-in-key invalidation, full replay — the basis for D-06/D-07), D-15 (env-gated `GEMINI_API_KEY`), D-17 (extractionConfidence/diagnostics).
- `.planning/phases/06-async-extraction/06-CONTEXT.md` — D-01/D-03 (shared extraction module + cache fallback the reprocess job reuses), D-04 (retry/backoff, `fail:true` ≠ job failure), D-06 (`EXTRACTION_QUEUE`, BullMQ config, job payload), deferred: durable `ExtractionJob` table, `/v1/health` Redis, `/jobs` rate limiting, SSRF.
- `.planning/phases/04-real-marketplace-adapter/04-CONTEXT.md` — D-11/D-12/D-13 (`POST /v1/extraction/normalize`, `RawProductData`, full raw payload), D-06 (`goods_id` → `externalId`).
- `.planning/phases/02-api/02-CONTEXT.md` — D-03 (chart-hard → 200 `fail:true`; 422 reserved for DTO), `@Controller('fit')` single-segment + `@HttpCode(200)` conventions; auth module (argon2id, access+refresh JWT, private profiles) the lockout/revocation hardens.

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — R012 (this phase: rate limits, logging/metrics, fixture regression, versioning, cache invalidation, auth hardening, insufficient-data UX), REQ-V1-DONE (Definition of V1 done — verification target).
- `.planning/ROADMAP.md` Phase 7 — Goal, Success Criteria (1–5), dependencies (Phases 2–6).
- `.planning/PROJECT.md` — Constraints (ADR-004 determinism, ADR-006 isolation, R006 LLM creds/security, R013 Docker Compose local, V1 scope guard R016–R020), Key Decisions table.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/extraction/src/types.ts` — `EXTRACTOR_VERSION = '0.1.0'` (the adapter/versioning constant the bump policy documents; D-agent-discretion).
- `packages/measurements/src/lib/types.ts` — `PARSER_VERSION = '1.0.0'`; `packages/types/src/lib/evaluation.ts` — `ENGINE_VERSION = '1.0.0'`; `AI_MODEL_VERSION` referenced in the Phase 5 cache key — all already drive cache invalidation (D-07).
- `packages/extraction-core/src/extraction.service.ts` — owns normalize + Phase 5 cache read/write orchestration and a `new Logger`; the shared pipeline the `/reprocess` job reuses (D-06, Phase 6 D-01).
- `apps/worker/src/app/extraction.processor.ts` — BullMQ `@Processor` consuming `EXTRACTOR_QUEUE`; the reprocess job enqueues here (D-06). Uses `new Logger` today (replaced by pino, D-04).
- `apps/api/src/app/health/health.controller.ts` — existing `/v1/health` returning `engineVersion`; candidate for Redis connectivity reporting (agent discretion).
- `apps/extension/entrypoints/sidepanel/components/InsufficientDataCard.tsx` + `EvaluationCard.tsx` (`'insufficient'` case) — the existing graceful insufficient-data UI the async path should mirror (agent discretion).
- `docker/docker-compose.yml` — `postgres` + `api` + `fixture` (+ `redis`/`worker` from Phase 6); pino JSON logs and `/metrics` are captured from container stdout.
- Fixture HTML under `docker/fixture/html/*.html` (shirt-1/2, pants-1) + the Phase 4/5 edge-case fixtures — inputs for the fixture regression suite and the V1-done e2e (D-08).

### Established Patterns
- Chart-hard / vision → `200` + `fail:true`; `422` reserved for DTO (Phase 4/5) — rate-limit uses a distinct `429` (D-02).
- `@Controller('fit')` single-segment + global `v1` prefix; `@HttpCode(200)` stateless reads (Phase 2/4) — new `extraction/reprocess` and `/metrics` follow the same convention.
- `scope:pure`/`scope:app` module-boundary gate — pino/Prometheus/throttler are `scope:app` (API + worker only), never imported by `types`/`measurements`/`fit-engine`.
- Env-gated feature absence (Phase 5 `GEMINI_API_KEY`) — rate-limit/lockout and metrics degrade gracefully if misconfigured.
- Version-in-key cache invalidation (Phase 5) — the reprocess endpoint adds explicit invalidation on top (D-06).

### Integration Points
- New **throttler guard/module** in `apps/api` applied to `/evaluate`, `/normalize`, `/jobs` (D-02/D-03).
- **`nestjs-pino`** wired into the API and worker bootstrap (D-04).
- **Prometheus module** in `apps/api` (+ optionally worker) exposing `/metrics` (D-05).
- New **`POST /v1/extraction/reprocess`** endpoint in the API extraction module; it invalidates the cache row and enqueues a BullMQ job (D-06).
- **Scripted API e2e** (new test/script, likely under `apps/api` or `tools/`) + a **manual extension checklist** doc (D-08).
- Auth module (`apps/api/src/app/auth`) gains login lockout + refresh rotation/revocation (D-01).

</code_context>

<specifics>
## Specific Ideas

- **Local single-user V1** is the guiding constraint: avoid email/SMTP infra (no verify/reset), keep hardening minimal-but-real, and treat TTL/pruning/negative-cache as not-yet-needed (D-01/D-07).
- The `/reprocess` endpoint reuses the **same worker + cache write** as the live path, so re-extraction can never diverge from a normal job (Phase 6 D-01/D-03).
- V1-done verification is **hybrid because the extension `/jobs` consumer switch was deferred from Phase 6** — full automated extension coverage is partial, hence the manual checklist (D-08).
- Prometheus is chosen over lightweight counters because R012 explicitly asks for "metrics" and the numeric counters (extraction success/fail, job throughput, cache hits) are exactly what it provides; scraping is optional for local use.

</specifics>

<deferred>
## Deferred Ideas

- **Email verification + password reset** — needs SMTP/email infra; excluded from Phase 7 (D-01). Future if multi-user V1 arrives.
- **Cache TTL sweep / row pruning / LLM negative-cache & backoff** — explicitly deferred from Phase 5; not added in Phase 7 (D-07). Revisit if multi-user or cost pressure appears.
- **Full automated extension Playwright e2e (including `/jobs` consumer switch)** — the extension `/jobs` switch was deferred from Phase 6; Phase 7 covers backend insufficient-data + a manual checklist instead (D-08). The consumer switch remains a future consumer concern.

</deferred>

---
*Phase: 7-Hardening*
*Context gathered: 2026-08-23*
