# V1 Implementation Plan

## Phase 0 — Project setup

- [ ] Create Nx workspace
- [ ] Configure pnpm
- [ ] Add TypeScript base config
- [ ] Add apps: api, web, extension, worker
- [ ] Add packages: db, fit-engine, measurements, types, config
- [ ] Add Docker Compose for PostgreSQL + Redis
- [ ] Establish environment variable conventions
- [ ] Establish linting/formatting/testing

## Phase 1 — Domain model

- [ ] Define MeasurementType
- [ ] Define FitProfile
- [ ] Define MeasurementRequirement
- [ ] Define Product/ProductSize models
- [ ] Define FitEvaluation
- [ ] Define canonical units
- [ ] Define validation rules

Deliverable: shared types compile and basic database schema exists.

## Phase 2 — Fit engine first

- [ ] Implement measurement conversion
- [ ] Implement range overlap
- [ ] Implement tolerance scoring
- [ ] Implement weighted scoring
- [ ] Implement size ranking
- [ ] Implement confidence calculation
- [ ] Implement diagnostics
- [ ] Write comprehensive unit tests

Deliverable: fit engine can be tested entirely without a browser, API, database, or AI.

## Phase 3 — API

- [ ] Create NestJS API
- [ ] Add fit profile endpoints
- [ ] Add evaluate endpoint
- [ ] Add DTO validation
- [ ] Connect Prisma
- [ ] Add error handling
- [ ] Add API tests

Deliverable: HTTP client can submit canonical garment measurements and receive a recommendation.

## Phase 4 — Extension with fixture data

- [ ] Create WXT extension
- [ ] Build popup/side-panel UI
- [ ] Detect product page
- [ ] Add "Check My Fit"
- [ ] Start with mocked size-chart data
- [ ] Call API
- [ ] Render recommendation

Deliverable: end-to-end demo with fake/static product data.

## Phase 5 — Real marketplace extraction

- [ ] Implement marketplace adapter
- [ ] Extract title/URL/price
- [ ] Find size chart
- [ ] Extract text/table chart
- [ ] Normalize labels
- [ ] Handle units
- [ ] Validate output
- [ ] Add saved HTML/fixture tests

Deliverable: real supported product pages can be evaluated.

## Phase 6 — AI fallback

- [ ] Capture chart image when needed
- [ ] Add LLM provider abstraction
- [ ] Define strict structured output schema
- [ ] Validate output
- [ ] Add retries
- [ ] Record extraction method/confidence
- [ ] Cache successful extraction

Deliverable: difficult image-based charts can be handled without changing fit-engine code.

## Phase 7 — Async workers

Only after the synchronous path works:

- [ ] Add BullMQ
- [ ] Add extraction queue
- [ ] Add worker
- [ ] Add retry/backoff
- [ ] Add job status
- [ ] Add Redis health checks

Deliverable: expensive extraction no longer blocks API requests.

## Phase 8 — Hardening

- [ ] Rate limiting
- [ ] auth/session hardening
- [ ] structured logging
- [ ] metrics
- [ ] extraction diagnostics
- [ ] fixture regression suite
- [ ] marketplace adapter versioning
- [ ] cache invalidation strategy
- [ ] graceful "insufficient data" UX

## Definition of V1 done

A user can:
1. define a fit profile
2. open a supported marketplace shirt
3. click "Check My Fit"
4. have the system extract the size chart
5. receive a recommended size
6. see why it matches/doesn't match
7. see a confidence level
8. receive a safe insufficient-data result when measurements cannot be trusted

No marketplace-wide search is required for V1 completion.
