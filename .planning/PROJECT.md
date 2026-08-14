# Fit-Aware Shopping

## What This Is

A browser-first clothing fit evaluation system. A shopper browses a marketplace product page (Temu first), a browser extension detects it, and on "Check My Fit" the system extracts the size chart, normalizes seller labels to canonical measurements (cm), and a deterministic engine scores each available size against the user's fit profile. Output: recommended size, fit score, per-measurement match status, warnings, and confidence. V1 targets the owner and a few friends for testing, running entirely on the owner's local PC via Docker.

## Core Value

The deterministic, explainable fit decision — a repeatable, testable answer to "does this size fit my proportions?" with "insufficient data" instead of a confident wrong answer. If everything else is cut, this survives.

## V1 Success Metric

End-to-end "Check My Fit" on a Temu product page: extension detects page → extracts size chart → engine normalizes + scores → recommendation rendered.

## Project Shape

- **Complexity:** complex
- **Why:** multi-surface (extension + web + API + worker), a pure-engine determinism constraint, an AI-as-extraction-only boundary, marketplace adapter isolation, and live-marketplace extraction risk.
- **Runtime:** browser extension (Chrome/Edge, WXT + React) + Next.js web app + NestJS API + Node worker; V1 runs locally via Docker (Postgres, Redis).

## Requirements

Full contract: `.planning/REQUIREMENTS.md` — 13 active (R001–R013) + REQ-V1-DONE (Definition of V1 done), 2 deferred (R014, R015), 5 out of scope (R016–R020).

### Active

Current scope, building toward. Each maps to exactly one roadmap phase.

- R001 — Fit profile CRUD (min/max range and/or target, tolerance, weight, required flag per measurement; garment category; preferred fit; display unit) → Phase 2
- R002 — Deterministic, explainable fit engine (weighted per-measurement scoring, size ranking, per-measurement diagnostics, configurable thresholds; LLM never participates) → Phase 1
- R003 — Canonical size-chart normalization (10 measurement types, cm conversion, ranges preserved, invalid/ambiguous rejected with diagnostics, raw values retained) → Phase 1
- R004 — Confidence independent of fit score; missing measurements unavailable (never silent match); explicit insufficient-data outcome → Phase 1
- R005 — Extension detects supported product pages, offers Check My Fit, renders recommendation; fit logic never runs client-side → Phase 3
- R006 — Anonymous evaluation; email+password + JWT for saved profiles; profiles private per user; LLM credentials never reach the extension → Phase 2
- R007 — Profile editing from web app and extension side panel against the same API → Phase 3
- R008 — Temu-first extraction behind adapter interface, fixture-tested; selectors never leak → Phase 4
- R009 — Gemini vision extraction fallback (flash-class), strict schema validation, reject/retry, never fabricates → Phase 5
- R010 — Cache normalized charts with versioned keys (raw-input hash, extractor/parser/model version, timestamp); invalidatable → Phase 5
- R011 — Async extraction via Redis + BullMQ (retries/backoff, observable job status), after sync path proven → Phase 6
- R012 — V1 hardening: rate limits, structured logging/metrics, fixture regression suite, adapter/extractor versioning, cache invalidation policy, graceful insufficient-data UX → Phase 7
- R013 — All backend services in Docker Compose on local PC; extension targets localhost; no hosted infrastructure → Phase 2
- REQ-V1-DONE — Definition of V1 done: define profile → open supported marketplace shirt → Check My Fit → extract chart → recommended size + why + confidence → safe insufficient-data → Phase 7

### Deferred

- **R014** — Saved clothes and evaluation history in web app (useful retention; not needed for the V1 check-my-fit loop)
- **R015** — Additional marketplace adapters (AliExpress, SHEIN, Amazon, ASOS, eBay) after Temu is proven

### Out of Scope

| Feature | Reason |
|---------|--------|
| Marketplace-wide crawling / product indexing / cross-marketplace search | Anti-feature R016 — V1 checks the currently viewed product only |
| Mobile / native app | Anti-feature R017 — browser extension is the deliberate V1 surface (ADR-001) |
| Checkout / purchase automation | Anti-feature R018 — the tool evaluates fit, it does not transact |
| Camera body measurement / ML fit prediction | Anti-feature R019 — profiles are entered manually |
| LLM deciding fit score or recommendation | Anti-feature R020 — determinism and explainability are the core promise |

## Context

- **Source of truth:** `docs/` is the authoritative register (README, ARCHITECTURE, ARCHITECTURE_DIAGRAM.mmd, DATA_MODEL, DECISIONS, EXTRACTION, FIT_ENGINE, API_CONTRACT, V1_PLAN). Do not redesign the architecture unless a concrete implementation problem is discovered; if a change is necessary, identify the problem, explain why the existing decision cannot support it, distinguish the change from the existing architecture, and never silently alter project direction.
- **Fit philosophy:** Do not just find the mathematically closest garment — different measurements matter differently (tall/skinny profile may prioritize length, sleeve, shoulder over chest). Each measurement has target/range, tolerance, importance, garment-type applicability. Missing measurements are marked unavailable, never a silent match. Fit score (how well measurements match the profile) is separate from confidence (how trustworthy/complete the measurements are).
- **Repo layout:** Nx 23 + pnpm monorepo. Apps: api (NestJS), web (Next.js), extension (WXT + React), worker (Node + BullMQ). Packages: types, measurements, fit-engine, db (Prisma), config, extraction (marketplace adapters). Domain packages must not import infra (NestJS, Prisma, Redis, BullMQ, Playwright, WXT, React, browser APIs, LLM SDKs).
- **Current execution state (2026-08-14):** M001/S01 partially executed. T01 (workspace baseline) done, T02 (packages/types @fit/types, 8/8 DATA_MODEL types, zero runtime deps) done, T03–T05 pending. Next: Phase 1 planning (S01 remainder + S02–S05). Tooling findings: TypeScript 6.0.x API alias + native TS 7.0.2 binary (`@typescript/native`), Vitest 4 via @nx/vitest, ESLint 10 flat config, workspace scope `@fit/*`.

## Constraints

- **[Architecture]**: The final fit score and recommendation are computed by a deterministic engine — never by an LLM or ML model (ADR-004/005, D004 — non-revisable).
- **[Isolation]**: `packages/fit-engine` is pure TypeScript with zero infrastructure dependencies — no NestJS, Prisma, Redis, BullMQ, Playwright, WXT, React, browser APIs, LLM SDKs, or marketplace adapters (ADR-004/D004).
- **[Isolation]**: `packages/types` has zero runtime dependencies and no infra imports (enforced by the @nx/enforce-module-boundaries gate with `scope:pure` tags).
- **[Isolation]**: `packages/measurements` must contain no marketplace-specific selectors (ADR-006).
- **[Architecture]**: Marketplace extraction lives behind a `MarketplaceExtractor` adapter interface; the normalized model and fit engine stay marketplace-agnostic (ADR-006).
- **[M001 scope]**: No Redis, BullMQ, Playwright, LLM SDK, marketplace scraping, auth provider, or object storage in Milestone 1.
- **[V1 scope guard]**: Any proposal introducing marketplace-wide crawling, product indexing, cross-marketplace search, mobile, checkout, camera measurement, ML fit prediction, or LLM fit decisions is FUTURE SCOPE — do not implement in V1.
- **[Deployment]**: All backend services run in Docker Compose on the owner's local PC (Postgres, Redis, API, worker when it lands); the extension targets localhost; no hosted infrastructure (R013).
- **[Persistence]**: Store raw source chart/data and normalized measurements (ADR-009); canonical unit is cm; always preserve source unit and raw representation; never infer a unit silently when ambiguity exists (DATA_MODEL).
- **[Security]**: LLM credentials never reach the extension; email+password + JWT for saved profiles; stored profiles are private per user (R006).
- **[Async timing]**: Redis + BullMQ async extraction is introduced only after the synchronous path is proven (ADR-007).

## Key Decisions

All entries below are LOCKED (authoritative per the docs/ register and the .gsd mirror). ADR-001..010 come from docs/DECISIONS.md; .gsd D001–D007 mirror ADR-001..006 with added specificity; D004 is explicitly non-revisable.

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| ADR-001: Browser-first V1 — Chrome/Edge extension (WXT + React), not mobile app or crawler | Check the currently viewed product without leaving the page | ✓ Locked |
| ADR-002: Nx + pnpm + TypeScript monorepo | Shared domain types and pure engine reused by API, extension, web, worker | ✓ Locked |
| ADR-003: NestJS API with module boundaries, DTO validation, structured errors | Strong module boundaries and DI fit the monorepo | ✓ Locked |
| ADR-004/D004: Deterministic fit engine — pure TS, zero infra deps, non-revisable | Recommendations must be repeatable, testable, explainable, inexpensive; engine callable from a unit test with no browser/API/DB/AI | ✓ Locked (non-revisable) |
| ADR-005/D005: AI only for extraction fallback (Gemini, flash-class) — never the fit authority | LLMs are useful for messy data extraction but unsuitable as the authoritative numerical scoring system | ✓ Locked |
| ADR-006/D006: Marketplace extraction behind shared `MarketplaceExtractor` interface; sync path in extension content script, Playwright worker in M006 | DOM/selectors are marketplace-specific; isolation prevents Temu assumptions from spreading | ✓ Locked |
| ADR-007: Redis + BullMQ async jobs only after synchronous path proven | Avoid premature complexity | ✓ Locked |
| ADR-008: PostgreSQL first; dedicated search engine only when needed | Sufficient for V1 scale | ✓ Locked |
| ADR-009: Store raw + normalized data | Enables debugging, parser improvements, reprocessing | ✓ Locked |
| ADR-010: Fit score and data confidence exposed separately | 95% fit on a reliable chart ≠ 95% fit on an uncertain image extraction | ✓ Locked |
| D007: Nx 23.1.1 + pnpm 11.15.1 + TS6-API/TS7-binary alias + Vitest 4 + ESLint 10 flat config (pinned 2026-08) | Tooling churn risk retired during S01 research; revisit only on hard incompatibility | ✓ Locked |

---
*Last updated: 2026-08-14 after ingest bootstrap (new-project-from-ingest)*
