# Phase 6 — API Coverage Matrix (Checkpoint 1)

**Signal:** This phase introduces a Redis/BullMQ job surface (new API endpoints `POST /v1/extraction/jobs`, `GET /v1/extraction/jobs/:id`) AND a worker that performs external HTTP navigation (Playwright `page.goto` to marketplace URLs). Both constitute an external-service integration signal, so a coverage matrix is REQUIRED (default = full coverage; OPT-OUT would require explicit justification, which is not taken here).

**Default posture: FULL COVERAGE** — every new external/infra boundary below has an automated or manual verification reference. No gap is left unverified.

| # | Integration Surface | Direction | New Component | Coverage Type | Verification Reference | Status |
|---|---------------------|-----------|---------------|---------------|------------------------|--------|
| C1 | Redis (BullMQ queue + job state) | API ↔ Redis, Worker ↔ Redis | `BullModule.forRoot` connection (REDIS_URL, `maxRetriesPerRequest:null`) | automated (integration) | 06-01 jobs e2e posts a job and the worker drains it via Redis; `nx run api:test --testPathPattern=jobs` | FULL |
| C2 | `POST /v1/extraction/jobs` HTTP contract | Client → API | `CreateJobDto` (`marketplace`,`url`,`externalId` only — never `RawProductData`) | automated (supertest) | 06-01 jobs e2e: 200 + `jobId`, no `result`, immediate return (SC1) | FULL |
| C3 | `GET /v1/extraction/jobs/:id` HTTP contract | Client → API | `JobStatusDto` (status + `ExtractionResultDto`) | automated (supertest) | 06-01 jobs e2e: poll until `completed` with real `ExtractionResultDto` (SC2) | FULL |
| C4 | Worker → marketplace (external HTTP via Playwright `page.goto`) | Worker → Temu (external) | `playwright-extraction.ts` (`chromium.launch` + `page.goto`) | manual (live nav) + automated mapping test via saved `.htm` (`page.setContent`) | 06-01 worker vitest (saved Temu fixture); 06-03 compose e2e | FULL |
| C5 | Worker → Phase 5 cache (Postgres write/read) | Worker → Postgres | shared `ExtractionService.normalize` (via `@fit/extraction-core`) | automated (integration) | 06-01 e2e asserts cached result returned on repeat `productKey` (SC3) | FULL |
| C6 | Worker → Gemini vision fallback (external LLM, env-gated) | Worker → Google GenAI | `@fit/ai-extraction` `VISION_CHART_EXTRACTOR` (env `GEMINI_API_KEY`) | automated (fail-closed) + manual (key-absent degradation) | 06-02 cache-fallback spec; 06-VALIDATION manual key-absent check | FULL |
| C7 | Redis job→productKey mapping (new datastore write) | API → Redis | `RedisMappingService` (`SET extraction-job:{id}:pk`) | automated (integration) | 06-02 GET cache-fallback spec | FULL |
| C8 | Compose service surface (redis + worker) | Host → containers | `docker-compose.yml` redis:7-alpine + worker service | manual (compose e2e) | 06-03 `docker compose up` 4-service e2e (SC4) | FULL |

**Out of scope (deferred, not a coverage gap):** SSRF/IP-blocking for image fetch (Phase 7, R012); API `/v1/health` Redis liveness (Phase 7); durable Postgres `ExtractionJob` table (Phase 7, R012); rate limiting on `/jobs` (Phase 7, R012). These are explicitly deferred in 06-CONTEXT.md `<deferred>` and the research Open Questions, not omitted silently.

**OPT-OUT:** none. Full coverage is the default and is honored.
