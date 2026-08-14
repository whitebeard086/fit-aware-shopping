# Intel: Decisions

Synthesized from ADR-classified ingest docs. All entries mechanically `proposed`
(classifiers recorded `locked: false` — no Status field exists in any source).
Each decision is preserved separately with its own source; nothing was merged.

## ADR-001: Browser-first V1
- source: docs/DECISIONS.md
- status: proposed
- decision: Build V1 as a browser extension rather than a mobile app or marketplace-wide crawler.
- scope: V1 delivery surface (browser extension; not mobile app; not marketplace-wide crawler)

## ADR-002: TypeScript monorepo
- source: docs/DECISIONS.md
- status: proposed
- decision: Use Nx + pnpm + TypeScript.
- scope: monorepo tooling (Nx + pnpm + TypeScript)

## ADR-003: NestJS backend
- source: docs/DECISIONS.md
- status: proposed
- decision: Use NestJS for the API.
- scope: API backend framework

## ADR-004: Deterministic fit engine
- source: docs/DECISIONS.md
- status: proposed
- decision: The final fit score is calculated by deterministic code.
- scope: fit scoring authority (deterministic; repeatable, testable, explainable, inexpensive)

## ADR-005: AI only for extraction fallback
- source: docs/DECISIONS.md
- status: proposed
- decision: Use a vision-capable LLM to interpret difficult size charts, not to decide whether clothing fits.
- scope: AI role boundary (extraction fallback only; never the scoring authority)

## ADR-006: Marketplace adapters
- source: docs/DECISIONS.md
- status: proposed
- decision: Keep marketplace extraction in adapters.
- scope: marketplace extraction isolation (normalized model and fit engine remain marketplace-agnostic)

## ADR-007: Async jobs after core path
- source: docs/DECISIONS.md
- status: proposed
- decision: Introduce BullMQ/Redis after the synchronous extraction/evaluation path is proven.
- scope: async job infrastructure timing (Redis + BullMQ)

## ADR-008: PostgreSQL first
- source: docs/DECISIONS.md
- status: proposed
- decision: Use PostgreSQL as the primary database. Add a dedicated search engine only when needed.
- scope: primary datastore (PostgreSQL; Meilisearch/OpenSearch deferred)

## ADR-009: Raw + normalized data
- source: docs/DECISIONS.md
- status: proposed
- decision: Store raw source chart/data and normalized measurements.
- scope: data persistence (raw + normalized; enables debugging, parser improvements, reprocessing)

## ADR-010: Confidence separate from fit score
- source: docs/DECISIONS.md
- status: proposed
- decision: Expose fit score and data confidence separately.
- scope: evaluation output semantics (95% fit on reliable chart vs on uncertain image extraction)

## D001: Browser-first product with WXT + React extension
- source: .gsd/DECISIONS.md
- status: proposed
- decision: V1 is a browser-first product: check the fit of the currently viewed marketplace product from a browser extension, not a mobile app or marketplace-wide crawler. Choice: Chrome/Edge browser extension (WXT + React) as the V1 surface.
- scope: architecture (mirrors docs ADR-001; adds WXT + React surface choice)

## D002: Nx + pnpm + TypeScript monorepo with shared packages
- source: .gsd/DECISIONS.md
- status: proposed
- decision: Use an Nx + pnpm + TypeScript monorepo so shared domain types and the pure fit engine are reused by API, extension, web, and worker. Choice: Nx + pnpm + TypeScript monorepo (apps: api, web, extension, worker; packages: types, measurements, fit-engine, db, config, extraction).
- scope: architecture (mirrors docs ADR-002; adds app/package layout incl. packages/extraction)

## D003: NestJS API with module boundaries and DTO validation
- source: .gsd/DECISIONS.md
- status: proposed
- decision: Use NestJS for the API. Choice: NestJS API with module boundaries, DTO validation, and structured errors.
- scope: architecture (mirrors docs ADR-003; adds module boundaries, DTO validation, structured errors)

## D004: Deterministic fit engine — pure TS, zero infra deps, non-revisable
- source: .gsd/DECISIONS.md
- status: proposed
- decision: The final fit score is calculated by deterministic code, not an LLM or ML model. Choice: pure TypeScript deterministic fit engine with zero infrastructure dependencies (packages/fit-engine). Revisable: no (non-revisable).
- scope: architecture (mirrors docs ADR-004; adds pure-TS zero-dep constraint; engine callable from a unit test with no browser, API, database, or AI)

## D005: Gemini vision extraction fallback only
- source: .gsd/DECISIONS.md
- status: proposed
- decision: AI (vision LLM) is used only as an extraction fallback for difficult size charts — never to decide fit. Choice: Gemini vision fallback behind a provider abstraction, strict schema-validated structured output, cached; final recommendation always from the deterministic engine. Provider is Gemini per user choice; verified current via @google/genai SDK with responseSchema-enforced JSON.
- scope: architecture (mirrors docs ADR-005; pins Gemini provider + schema validation + caching)

## D006: Marketplace adapters behind shared interface
- source: .gsd/DECISIONS.md
- status: proposed
- decision: Marketplace extraction lives in marketplace-specific adapters behind a shared interface; the normalized model and fit engine stay marketplace-agnostic. Choice: shared extraction package with MarketplaceExtractor interface + Temu adapter; sync path runs in the extension content script, Playwright worker arrives in M006.
- scope: architecture (mirrors docs ADR-006; adds MarketplaceExtractor interface + Temu adapter + M006 worker timing)

## D007: Nx 23 + pnpm tooling baseline for M001 (versions pinned 2026-08)
- source: .gsd/DECISIONS.md
- status: proposed
- decision: Nx 23 + pnpm workspace tooling baseline for M001 (versions pinned 2026-08). Choice: Nx 23.1.1 integrated workspace (--template empty, then nx add @nx/js @nx/eslint @nx/vitest), pnpm 11.15.1, TypeScript 6.0.x API dep aliased as 'typescript' with native TS 7.0.2 as '@typescript/native' for the tsc binary, Vitest 4.1.10 via @nx/vitest executor, ESLint 10 flat config with @nx/eslint-plugin and enforce-module-boundaries tags scope:pure/scope:app plus banned infra imports.
- scope: tooling baseline (M001; revisable only when a future M001+ slice hits a hard incompatibility)

## V1 Software Architecture (system design)
- source: docs/ARCHITECTURE.md
- status: proposed
- decision: V1 comprises four runtime surfaces — extension (WXT + React), web (Next.js), API (NestJS), worker (Node) — plus pure TypeScript fit engine, measurement parser/normalizer, BullMQ queue, Playwright extraction, vision-capable LLM adapter, PostgreSQL, Redis, and optional S3-compatible object storage. Monorepo layout: apps/{api,web,extension,worker} + packages/{db,fit-engine,measurements,types,config}. The fit engine must not import NestJS, Prisma, Redis, Playwright, browser APIs, or an LLM SDK. Marketplace extraction sits behind a MarketplaceExtractor adapter boundary; the fit engine only sees canonical data.
- scope: overall V1 system architecture (surfaces, monorepo layout, fit-engine isolation, extraction boundary, data flow, failure handling, security, observability)
