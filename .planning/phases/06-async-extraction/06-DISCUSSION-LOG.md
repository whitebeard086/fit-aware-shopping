# Phase 6: Async Extraction - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-22
**Phase:** 6-async-extraction
**Areas discussed:** Worker framework & cache reuse, Async job scope, Job status persistence, Retry/backoff/failure, Docker/Redis wiring, Queue/enqueue wiring

---

## Worker framework & cache reuse

| Option | Description | Selected |
|--------|-------------|----------|
| NestJS worker reusing shared extraction module | Worker is a NestJS app consuming BullMQ; normalize + cache run through the SAME code as sync /normalize. Lowest cache-divergence risk. | ✓ |
| Standalone Node + BullMQ processor | Lean Node app importing packages directly; re-implements normalize+cache orchestration. | |
| New shared extraction-core package | Extract normalize+cache into a new shared package used by both. Cleanest but more refactor. | |
| Agent decides structure | Lock only the principle that the worker reuses the Phase 5 cache path. | |

**User's choice:** NestJS worker, shared extraction module
**Notes:** Reuses `extraction.service.ts` (normalize + cache write) via a shared module imported by both API and worker.

## Async job scope (Playwright + result)

| Option | Description | Selected |
|--------|-------------|----------|
| Full server-side extraction (URL in) | Job takes marketplace + url/externalId; worker Playwright-renders, runs Temu adapter server-side, normalizes, caches; returns full ExtractionResultDto. Matches ADR-006 "Playwright worker in M006" + R011. | ✓ |
| Offload vision only (RawProductData in) | Job takes RawProductData; worker only offloads server-side image fetch + Gemini vision; DOM extraction stays in extension. | |
| Hybrid (URL or RawProductData) | Job accepts either and branches internally. | |
| Agent decides job input | Lock only that GET /jobs/:id returns the full ExtractionResultDto reusing the Phase 5 cache. | |

**User's choice:** Full server-side extraction (URL in)
**Notes:** Worker does real server-side Playwright extraction; the TemuAdapter must be adapted to accept a Playwright Page/parsed DOM (agent discretion).

## Job status persistence

| Option | Description | Selected |
|--------|-------------|----------|
| Redis-only + cache fallback | BullMQ/Redis stores status + result; GET /jobs/:id falls back to the Phase 5 cache by productKey. Durable table deferred to Phase 7. | ✓ |
| Postgres job table | Add ExtractionJob table; worker writes status/result/error; GET reads DB. | |
| Hybrid (Redis + Postgres table) | BullMQ for live status + Postgres for durable history. | |
| Agent decides persistence | Lock only that GET /jobs/:id always returns the result when available. | |

**User's choice:** Redis-only + cache fallback
**Notes:** Completed results always recoverable via the Phase 5 cache; durable history is a Phase 7 concern.

## Retry / backoff / failure

| Option | Description | Selected |
|--------|-------------|----------|
| 3 attempts, exp backoff, keep failed | 3 attempts, exponential backoff (~5s base), failed jobs retained (observable + replayable). Env-configurable. fail:true = completed, not failed. | ✓ |
| 5 attempts, fixed backoff | 5 attempts, fixed ~10s backoff. | |
| Agent decides numbers | Lock only the principles: retries with backoff, never silently dropped, fail:true is a completed job. | |
| Recommended + failure log + replay | Same as recommended plus BullMQ 'failed' event → structured log + replay mechanism. | |

**User's choice:** 3 attempts, exp backoff, keep failed
**Notes:** Only infra/extraction errors count as failures; insufficient-data (fail:true) is a completed job.

## Docker / Redis wiring

| Option | Description | Selected |
|--------|-------------|----------|
| Standard compose (redis + worker) | redis:7-alpine + dedicated worker service (own Dockerfile); API + worker share REDIS_URL; worker healthcheck = Redis/BullMQ liveness. | ✓ |
| Shared Dockerfile, worker cmd | Worker shares API's Dockerfile with a worker-specific start command. | |
| Agent decides Docker details | Lock only: Redis as a compose service, worker as a separate compose service, both share REDIS_URL, worker has liveness healthcheck. | |
| Recommended + Redis health in API | Same as recommended plus API /v1/health reports Redis connectivity. | |

**User's choice:** Standard compose (redis + worker)
**Notes:** GEMINI_API_KEY + DATABASE_URL flow to worker; the "Redis health in API" variant was considered but left to Phase 7.

## Queue / enqueue wiring

| Option | Description | Selected |
|--------|-------------|----------|
| Shared module BullMQ config | Single EXTRACTION_QUEUE constant + BullModule.forRoot(REDIS_URL); API injects Queue to enqueue, worker @Processor consumes. | ✓ |
| Independent BullMQ per app | API and worker each configure BullModule with the same queue name + REDIS_URL. | |
| Agent decides queue wiring | Lock only: API enqueues via Queue, worker consumes via Worker on same queue + REDIS_URL; payload = { marketplace, url, externalId }. | |

**User's choice:** Shared module BullMQ config
**Notes:** Job payload = { marketplace, url, externalId }; worker connection sets maxRetriesPerRequest: null.

---

## the agent's Discretion

- Exact BullMQ attempts/backoff numbers (locked principle: 3 attempts, exponential, ~5s base, env-configurable).
- Worker Dockerfile specifics; Redis connection options; worker liveness healthcheck script.
- GET /jobs/:id response envelope (follow API_CONTRACT.md).
- Whether POST /v1/extraction/jobs is @Public() or auth-required (R006 anonymous precedent suggests anonymous acceptable).
- How the TemuAdapter is refactored to run under Playwright (accept Page/parsed DOM).

## Deferred Ideas

- Durable Postgres ExtractionJob table (Phase 7 R012).
- API /v1/health reporting Redis connectivity (Phase 7 observability).
- Extension consumer switch to /jobs polling UI (Phase 7 consumer concern).
- Rate limiting on /jobs endpoints (Phase 7 R012).
- SSRF/IP blocking for image fetch (Phase 7, deferred from Phase 5).
