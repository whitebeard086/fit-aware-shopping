# Roadmap: Fit-Aware Shopping

## Overview

V1 proves the core loop end-to-end on the owner's local PC: a deterministic, explainable fit decision driven by canonical measurement normalization, served through a NestJS API, delivered from a browser extension on live Temu pages with an AI extraction fallback and async processing for the hard cases — then hardened for safe daily use. The journey starts by finishing the pure-TS domain core (Milestone 1 remainder), then layers API, fixture demo, real extraction, AI fallback, async jobs, and hardening. Each phase maps 1:1 to an owner milestone (M001–M007) so requirements stay traceable to the milestone register.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Domain Foundation** - Finish M001: canonical normalization, deterministic fit engine, confidence/insufficient-data, isolation proof — pure TS, zero infra deps
- [x] **Phase 2: API** - NestJS backend: fit-profile CRUD, evaluate endpoint, Prisma/Postgres, email+password JWT auth, Docker Compose local runtime
- [ ] **Phase 3: Extension Fixture Demo** - WXT extension product detection + Check My Fit + result rendering on fixture data; Next.js web app account/profile UI
- [ ] **Phase 4: Real Marketplace Adapter** - Temu deterministic extraction behind the adapter interface, fixture-tested
- [ ] **Phase 5: AI Fallback** - Gemini vision extraction for image-only charts, strict schema validation, versioned chart caching
- [x] **Phase 6: Async Extraction** - Redis + BullMQ worker for expensive extraction with retries/backoff and observable job status
- [ ] **Phase 7: Hardening** - Rate limits, structured logging/metrics, fixture regression suite, cache invalidation, auth hardening, V1-done verification

## Phase Details

### Phase 1: Domain Foundation

**Goal**: The deterministic core is proven — seller size charts normalize to canonical cm measurements and a pure TypeScript engine returns an explainable, repeatable fit evaluation (score, per-measurement statuses, confidence, insufficient-data) with zero infrastructure dependencies.
**Depends on**: Nothing (first phase) — M001/S01 baseline (Nx 23 workspace + `packages/types` @fit/types with 8/8 DATA_MODEL types) already shipped as prior work; this phase covers the S01 remainder (T03–T05) plus S02–S05
**Requirements**: R002, R003, R004
**Success Criteria** (what must be TRUE):

  1. Running the M001 demo script prints a complete FitEvaluation (recommended size, weighted score, per-measurement statuses, warnings, confidence) for a sample profile + product with no browser, API, database, Redis, Playwright, or LLM running.
  2. The same profile + product input always produces the same output — determinism is repeatable across runs.
  3. Raw seller labels normalize to canonical cm ranges (e.g. `"XL: Bust 45-47\", Length 30.5\", Shoulder 18\""` → canonical cm ranges with diagnostics); ambiguous units are rejected with explicit diagnostics; raw source values are retained.
  4. Missing measurements are reported `unavailable` (never a silent match) and, when trust is too low, the evaluation returns an explicit insufficient-data outcome with no invented recommendation.
   5. `nx run-many -t typecheck build test lint` passes, and the module-boundary gate blocks any infra import (NestJS, Prisma, Redis, BullMQ, Playwright, LLM SDKs) into `packages/types` / `packages/measurements` / `packages/fit-engine` — proving ADR-004 isolation.

**Plans**: 5 plans
Plans:
**Wave 1**

- [ ] 01-01-PLAN.md — S01 remainder: module-boundary gate (T03), fast-check + types smoke (Wave 0), baseline verification + wiring (T05)

**Wave 2** *(blocked on Wave 1 completion)*

- [ ] 01-02-PLAN.md — S02: @fit/measurements canonical normalization (convert, labels, normalize, tolerant parser, R003 end-to-end)
- [ ] 01-03-PLAN.md — S03: @fit/fit-engine scoring core (config, combined bounds, plateau+falloff, rank, weighted score)

**Wave 3** *(blocked on Wave 2 completion)*

- [ ] 01-04-PLAN.md — S04: confidence/insufficient-data + evaluate() orchestrator + T04 smoke spec

**Wave 4** *(blocked on Wave 3 completion)*

- [ ] 01-05-PLAN.md — S05: determinism/monotonicity property tests, isolation audit, tools/demo.mjs

### Phase 2: API

**Goal**: A NestJS API serves fit-profile CRUD and fit evaluation with persistence (Prisma/Postgres), email+password JWT auth, and a local Docker Compose runtime — the backend the extension and web app call.
**Depends on**: Phase 1
**Requirements**: R001, R006, R013
**Success Criteria** (what must be TRUE):

  1. User can create, read, update, and delete fit profiles via REST (`GET/POST /v1/fit-profiles`, `GET/PATCH/DELETE /v1/fit-profiles/:id`).
  2. User can call `POST /v1/fit/evaluate` (anonymous inline profile or saved `fitProfileId` + product + sizes) and receive `recommendedSize`, `score`, `confidence`, `measurements[]` (type, status, score, weight), `warnings[]`, and `engineVersion` — computed by the Phase 1 engine, never an LLM.
  3. Evaluation works without authentication; saving profiles requires an email+password identity returning a JWT; stored profiles are private per user; LLM credentials never reach the extension.
  4. Invalid payloads are rejected with structured errors (DTO validation per API contract).
  5. API + Postgres run in Docker Compose on the local PC and respond to health checks; the extension targets localhost.

**Plans**: 4/4 plans executed
Plans:
**Wave 1** *(scaffold + tracer)*

- [x] 02-01-PLAN.md — Workspace scaffold + tracer: apps/api (Nest 11, v1, Vitest), packages/db (Prisma 7 User+FitProfile, generate target, initial migration), /v1/health DB round-trip, scope:infra gate, Docker Compose + test profile

**Wave 2** *(blocked on 02-01)*

- [x] 02-02-PLAN.md — Auth: register/login/refresh, argon2id hashing, access+refresh JWT, AuthGuard + @Public() (R006)

**Wave 3** *(blocked on 02-02)*

- [x] 02-03-PLAN.md — Fit-profile CRUD: guarded routes, ownership where-clauses, JSON requirements column, UUID ids, cm canonicalization (R001)

**Wave 4** *(blocked on 02-03)*

- [x] 02-04-PLAN.md — Evaluate endpoint: normalizeChart + engine orchestration, warnings merge, 422 UNPARSEABLE_CHART, anonymous + fitProfileId paths (R001/R006)

### Phase 3: Extension Fixture Demo

**Goal**: The end-to-end check-my-fit loop works against fixture data — the extension detects a product page, runs Check My Fit, and renders the recommendation; the web app manages profiles against the same API.
**Depends on**: Phase 2
**Requirements**: R005, R007
**Success Criteria** (what must be TRUE):

  1. On a supported marketplace product page (fixture), the extension shows a "Check My Fit" affordance.
  2. Clicking it renders the recommended size, fit score, per-measurement match status, warnings, and confidence from fixture data — with fit logic never running in the browser (all scoring via the API).
  3. User can create and edit fit profiles from the Next.js web app (account/profile/settings) and from the extension side panel, both against the same API.
  4. Anonymous evaluation works end-to-end from the extension without a saved profile (profile sent inline).

**Plans**: 4/4 plans executed
Plans:
**Wave 1**

- [x] 03-01-PLAN.md — Shared api-client package (typed HTTP client + rawToStructured conversion) + API CORS update for web app origin

**Wave 2** *(blocked on 03-01)*

- [x] 03-02-PLAN.md — Extension scaffold (WXT + project.json), fixture server, content script, floating button, side panel with evaluation card (tracer)

**Wave 3** *(blocked on 03-02)*

- [x] 03-03-PLAN.md — Extension auth (chrome.storage.session JWT + transparent token refresh), profile CRUD form + selector in side panel

**Wave 4** *(blocked on 03-01)*

- [x] 03-04-PLAN.md — Next.js web app scaffold (shadcn/ui + AuthGuard layout), auth page, profile CRUD pages (list, create, edit)

### Phase 4: Real Marketplace Adapter

**Goal**: Live Temu product pages are extracted deterministically behind the `MarketplaceExtractor` adapter interface and feed the existing normalization + engine unchanged.
**Depends on**: Phase 3 (extension content script + API extraction surface), Phase 1 (normalization contract)
**Requirements**: R008
**Success Criteria** (what must be TRUE):

  1. On a real Temu product page, the extension deterministically extracts product title/URL/price and the size chart through the Temu adapter.
  2. Extraction is verified against saved page fixtures — the fixture regression tests pass without touching a live Temu page.
  3. Adapter output feeds the Phase 1 normalization and engine with zero marketplace selectors leaking into `packages/measurements` or `packages/fit-engine` (ADR-006).
  4. An evaluation driven by live-page extraction matches the evaluation driven by the equivalent fixture data (determinism across the adapter boundary).

**Plans**: 1/4 plans executed
Plans:
**Wave 1**

- [x] 04-01-PLAN.md — @fit/extraction package scaffold + AdapterRegistry + FixtureAdapter migration + scope:extraction gate + prune script (tracer)

**Wave 2** *(blocked on 04-01)*

- [ ] 04-02-PLAN.md — TemuAdapter (rawData-first ladder + strict matcher + image-only + determinism) + D-10 owner capture checkpoint + real-fixture regression
- [ ] 04-03-PLAN.md — POST /v1/extraction/normalize endpoint + evaluate normalizedSizes variant + api-client normalize/evaluate (R008)

**Wave 3** *(blocked on 04-02, 04-03)*

- [ ] 04-04-PLAN.md — Extension dual-mode dispatch + RawProductData messaging + marketplace-agnostic side panel (auto-normalize, amber banner, gray insufficient-data card)

**UI hint**: yes

### Phase 5: AI Fallback

**Goal**: Image-only size charts get extracted via a Gemini vision fallback with strict schema validation, and normalized charts are cached with versioned keys so the LLM is never re-hit unnecessarily.
**Depends on**: Phase 4 (extraction ladder), Phase 2 (API)
**Requirements**: R009, R010
**Success Criteria** (what must be TRUE):

   1. When deterministic extraction fails on an image-only chart, the vision fallback interprets it; invalid or ambiguous model output is rejected/retried, never fabricating values.
   2. LLM output passes strict schema validation before entering normalization, and the final recommendation always comes from the deterministic engine (R020 boundary holds).
   3. Normalized charts are cached keyed by a stable marketplace/product identifier storing raw-input hash, extractor version, parser version, model version, and timestamp; a repeat evaluation hits the cache, not the LLM.
   4. Cached results are invalidated/reprocessable when extraction code or versions change.

**Plans**: 4/4 plans executed
Plans:
**Wave 1**

- [x] 05-01-PLAN.md — Tracer: vision-fallback happy path end-to-end (mock provider + ExtractionCache model + cache service + inline normalize branch + DTO metadata); human-verify gate on @google/genai; [BLOCKING] Prisma schema push

**Wave 2** *(blocked on 05-01)*

- [x] 05-02-PLAN.md — Real Gemini provider: responseJsonSchema, GoogleGenAI client, class-validator double-validation, finishReason branching, 3-attempt repair-retry, capped image fetch, unit specs (R009)
- [x] 05-03-PLAN.md — Cache hardening: raw-input hash, '' sentinel, version-in-key invalidation, hash-verified hit, fail:false-only writes + real-DB integration spec (R010)

**Wave 3** *(blocked on 05-02, 05-03)*

- [x] 05-04-PLAN.md — Fail-closed + env-gating + extractionConfidence/warnings + structured log + fail-closed e2e; edge-coverage assumptions & prohibitions surfaced

### Phase 6: Async Extraction

**Goal**: Expensive extraction (Playwright navigation, image acquisition, vision fallback) runs as background jobs via Redis + BullMQ with retries/backoff and observable status — introduced only after the synchronous path is proven.
**Depends on**: Phase 5 (cache + vision fallback reuse), Phase 2 (API + worker container)
**Requirements**: R011
**Success Criteria** (what must be TRUE):

  1. Expensive extraction can be submitted asynchronously and the API returns immediately with a job id (`POST /v1/extraction/jobs`).
  2. User can observe job status (queued/active/completed/failed) via `GET /v1/extraction/jobs/:id`.
  3. Failed jobs retry with backoff and are never silently dropped; completed jobs reuse the Phase 5 cache.
  4. The worker runs in Docker Compose alongside API, Postgres, and Redis, while the synchronous `POST /v1/extraction/normalize` path still works unchanged.

**Plans**: 3/3 plans executed
Plans:
**Wave 1**

- [x] 06-01-PLAN.md — Tracer: promote @fit/extraction-core, add POST/GET /v1/extraction/jobs, scaffold apps/worker, verify one real job (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 06-02-PLAN.md — Retry/backoff (env-configurable) + D-04 split + Redis job→productKey mapping + GET cache fallback (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 06-03-PLAN.md — Compose redis:7-alpine + worker service (Playwright chromium) + 4-service e2e; sync /normalize unchanged (Wave 3)

### Phase 7: Hardening

**Goal**: V1 is safe, debuggable, and regression-proof — rate limits, structured logging/metrics, extraction fixture regression suite, cache invalidation policy, auth hardening, and graceful insufficient-data UX — and the Definition of V1 done is verified end-to-end.
**Depends on**: Phases 2–6
**Requirements**: R012, REQ-V1-DONE
**Success Criteria** (what must be TRUE):

  1. The full V1 loop is verified per REQ-V1-DONE: define a fit profile → open a supported marketplace shirt → click Check My Fit → system extracts the size chart → recommended size with explanation and confidence → safe insufficient-data result when measurements cannot be trusted.
  2. API rate limits reject excessive traffic with structured errors instead of silently degrading.
  3. Structured logging and metrics exist across API, worker, and extension flows.
  4. The extraction fixture regression suite plus adapter/extractor versioning catches live-marketplace drift before it reaches users.
  5. The cache invalidation policy works, and insufficient-data UX degrades gracefully end to end.

**Plans**: 5/6 plans executed

- [x] 07-01-PLAN.md
- [x] 07-02-PLAN.md
- [x] 07-03-PLAN.md
- [x] 07-04-PLAN.md
- [x] 07-05-PLAN.md
- [ ] 07-06-PLAN.md

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Domain Foundation | 0/TBD | Not started | - |
| 2. API | 4/4 | In Progress|  |
| 3. Extension Fixture Demo | 4/4 | In Progress|  |
| 4. Real Marketplace Adapter | 1/4 | In Progress|  |
| 5. AI Fallback | 4/4 | In Progress|  |
| 6. Async Extraction | 3/3 | In Progress|  |
| 7. Hardening | 5/6 | In Progress|  |
