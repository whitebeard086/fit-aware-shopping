# Architecture Decisions

## ADR-001: Browser-first V1

Decision:
Build V1 as a browser extension rather than a mobile app or marketplace-wide crawler.

Reason:
The user's immediate pain occurs while inspecting marketplace product pages. The extension can solve the pain with minimal infrastructure and provides direct access to the product page.

## ADR-002: TypeScript monorepo

Decision:
Use Nx + pnpm + TypeScript.

Reason:
Shared domain types and a pure fit engine can be reused by API, extension, web, and worker.

## ADR-003: NestJS backend

Decision:
Use NestJS for the API.

Reason:
Strong module boundaries, validation, testing, dependency injection, and compatibility with the chosen TypeScript monorepo.

## ADR-004: Deterministic fit engine

Decision:
The final fit score is calculated by deterministic code.

Reason:
Recommendations must be repeatable, testable, explainable, and inexpensive.

## ADR-005: AI only for extraction fallback

Decision:
Use a vision-capable LLM to interpret difficult size charts, not to decide whether clothing fits.

Reason:
LLMs are useful for messy/unstructured data extraction but are less suitable as the authoritative numerical scoring system.

## ADR-006: Marketplace adapters

Decision:
Keep marketplace extraction in adapters.

Reason:
DOM structure, selectors, and interaction flows are marketplace-specific. The normalized model and fit engine should remain marketplace-agnostic.

## ADR-007: Async jobs after core path

Decision:
Introduce BullMQ/Redis after the synchronous extraction/evaluation path is proven.

Reason:
Avoid premature complexity while preserving a clean route to scalable extraction.

## ADR-008: PostgreSQL first

Decision:
Use PostgreSQL as the primary database. Add a dedicated search engine only when needed.

Reason:
V1 has relatively small structured data requirements. Postgres keeps the system simple. Meilisearch/OpenSearch can be added later for indexed marketplace-wide search.

## ADR-009: Raw + normalized data

Decision:
Store raw source chart/data and normalized measurements.

Reason:
Marketplace formats change. Raw data enables debugging, parser improvements, and reprocessing.

## ADR-010: Confidence separate from fit score

Decision:
Expose fit score and data confidence separately.

Reason:
A 95% fit based on a reliable chart is materially different from a 95% fit based on uncertain image extraction.
