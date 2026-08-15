# Phase 2: API - Context

**Gathered:** 2026-08-15
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers the NestJS backend the extension and web app call: fit-profile CRUD (`GET/POST /v1/fit-profiles`, `GET/PATCH/DELETE /v1/fit-profiles/:id`), a fit evaluation endpoint (`POST /v1/fit/evaluate`) that consumes the Phase 1 `@fit/fit-engine` and `@fit/measurements` packages, email+password auth with JWT, persistence via Prisma/Postgres, and a local Docker Compose runtime. R001 (fit-profile CRUD), R006 (anonymous evaluation, auth for saved profiles, private-per-user), R013 (Docker Compose on local PC) — the backend surface Phase 3 (extension + web) calls. Extraction, AI fallback, and async jobs belong to later phases.

</domain>

<decisions>
## Implementation Decisions

### Evaluate endpoint input (POST /v1/fit/evaluate)

- **D-01:** Evaluate accepts **raw seller size rows** (`RawSizeRow[]` — sizeLabel + label/value/unit/min/max rows) and normalizes them **inside the API** via `@fit/measurements` `normalizeChart`, then runs the Phase 1 `@fit/fit-engine` `evaluate()` on the canonical result. The extension stays thin (sends what's on the page), and the Phase 4 Temu adapter drops into the same path unchanged. — **Reversibility:** costly — reverting to canonical-cm-only input changes the API contract, the Phase 3 extension payload, and the Phase 4 adapter feed.
- **D-02:** Rejected/partial normalization is **surfaced in `warnings[]`** — `normalizeChart` diagnostics (e.g. UNKNOWN_LABEL, MISSING_UNIT, MIXED_UNIT_RANGE) map into `FitEvaluation.warnings[]`; per-size diagnostics flow into per-measurement statuses where possible. One response; the extension renders what it already renders in Phase 3.
- **D-03:** A chart that normalizes to **zero usable sizes** returns a **422 structured error** (e.g. code `UNPARSEABLE_CHART`) — an empty chart is a request processing failure. `insufficient-data` (D-10 engine outcome) is reserved for charts that normalize but lack enough measurements to recommend.

### Auth (R006 — email+password + JWT)

- **D-04:** The API exposes **dedicated auth endpoints** — `POST /v1/auth/register` and `POST /v1/auth/login` returning a JWT — callable from **both** the web app and the extension. One login surface on one contract. Password hashing (argon2/bcrypt/etc.) is implementation detail left to research.
- **D-05:** **Access token + refresh token** from day one (short-lived access, refresh token for re-auth). No decision yet on refresh rotation mechanics — planner/research may define, keeping it simple for localhost V1.
- **D-06:** `fitProfileId` on `POST /v1/fit/evaluate` (and all profile CRUD) **requires a valid JWT belonging to the profile owner**. Anonymous users send an inline `profile` object instead. Enforces R006 "stored profiles are private per user."

### Profile persistence (Prisma/Postgres)

- **D-07:** `FitProfile.requirements[]` is stored as a **JSON column** — mirrors the `@fit/types` shape 1:1, keeps CRUD round-trip trivial, shape enforced by DTO validation on write. No relational per-measurement table in V1. — **Reversibility:** costly — migrating JSON to a relational table later requires a data migration and Prisma model changes (only motivated by R014 history, which is deferred).
- **D-08:** **UUID ids** for users and profiles — profile ids can't be enumerated, aligns with the `profile_123`-style id in API_CONTRACT, and ownership checks stay meaningful even if an id leaks. — **Reversibility:** costly — switching id scheme later breaks existing rows and stored references.
- **D-09:** Profile requirement values are stored in **canonical cm**; the profile's `unit` (`'cm' | 'in'`) is **display-only**, converted at the API boundary when the client's display unit differs. Consistent with DATA_MODEL (canonical = cm) and the engine's cm-only input contract.

### Evaluate persistence (ADR-009 scoping)

- **D-10:** `POST /v1/fit/evaluate` is **fully stateless in Phase 2** — no product, sizes, or evaluation written to Postgres. Profile CRUD is the only write path beyond user creation. Evaluation/product/chart persistence lands with R014 (history) and chart caching (Phase 5). ADR-009 persistence guidance targets the extraction/normalization pipeline, not the Phase 2 evaluate endpoint.

### the agent's Discretion
- Auth implementation specifics: JWT library, refresh-token endpoint shape, rotation/revocation approach (keep simple for localhost V1).
- Exact structured-error format and error codes (beyond the `UNPARSEABLE_CHART` example), DTO validation library details (NestJS `class-validator`/`class-transformer` is the natural fit).
- `Product` construction from the evaluate request's product metadata (how `product.id`, `marketplace`, `url`, `title` map into `@fit/types` `Product`).
- Docker Compose service layout (api + postgres; redis deferred to Phase 6), health-check endpoint shape, CORS config for localhost extension/web.
- Which `@fit/measurements` normalization output fields flow into which `FitEvaluation` fields.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### API contract & architecture
- `docs/API_CONTRACT.md` — route shapes (`/v1/fit-profiles*`, `/v1/fit/evaluate`, `/v1/auth` boundary), conceptual request/response, API principles (DTO validation, structured errors, no LLM creds, marketplace details out of generic fit endpoints).
- `docs/ARCHITECTURE.md` — API responsibilities (§5), data flow (§7), security (§9), observability (§10); NestJS + Prisma/Postgres is locked (ADR-003/008).
- `docs/Fit-Aware Shopping — V1 Implementation Handoff.md` — repo structure, dependency rules (apps/api owns auth boundary; `packages/db` owns Prisma schema/client; domain packages never import Prisma), Milestone 2 scope, persistence guidance.

### Data model & fit engine (Phase 1 packages the API consumes)
- `docs/DATA_MODEL.md` — FitProfile, MeasurementRequirement, Product/ProductSize, FitEvaluation shapes; canonical cm; persistence guidance; units.
- `docs/FIT_ENGINE.md` — scoring, confidence, insufficient-data; what `evaluate()` must return.
- `docs/DECISIONS.md` — ADR-003 (NestJS), ADR-008 (Postgres), ADR-009 (raw+normalized), ADR-010 (confidence vs score).

### Existing code (Phase 1 packages — already shipped, do not redesign)
- `packages/types/src/**` — `@fit/types`: FitProfile, MeasurementRequirement, Product, ProductSize, SizeMeasurement, FitEvaluation, ENGINE_VERSION.
- `packages/measurements/src/lib/types.ts` — `RawSizeRow`/`RawMeasurementRow` (the evaluate request input contract per D-01), `NormalizedSize`, `Diagnostic`, `NormalizeResult`, `PARSER_VERSION`.
- `packages/fit-engine/src/lib/evaluate.ts` — `evaluate()` public entry point (requires unit `'cm'` sizes), `FitEvaluation` output.
- `docs/V1_PLAN.md` §Phase 3 (API) — historical planning for this phase's tasks.

### Project planning
- `.planning/PROJECT.md` — constraints (R006 security, R013 deployment), Key Decisions table (all locked).
- `.planning/REQUIREMENTS.md` — R001 (profile CRUD), R006 (auth), R013 (Docker Compose local).
- `.planning/ROADMAP.md` §Phase 2 — goal, success criteria (5 items), dependency note (Depends on Phase 1).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `@fit/types` (`packages/types`): FitProfile, MeasurementRequirement, Product, ProductSize, SizeMeasurement, FitEvaluation, ENGINE_VERSION — the API DTOs and Prisma shapes should map from these; do not redesign.
- `@fit/measurements` (`packages/measurements`): `normalizeChart(RawSizeRow[])` → `NormalizeResult { sizes, diagnostics, fail }` — the evaluate endpoint's first stage (D-01). `RawSizeRow` is the request input contract.
- `@fit/fit-engine` (`packages/fit-engine`): `evaluate(profile, product, sizes, config)` → `FitEvaluation` — the evaluate endpoint's second stage. Zero infra deps (ADR-004); callable directly from a NestJS service.
- Nx 23 + pnpm + Vitest 4 + ESLint 10 baseline with `scope:pure`/`scope:app` tags — new app/libs should follow the T02 library precedent (`nx g` generators), and the module-boundary gate (T03) must be extended to keep `apps/api` from leaking infra imports into domain packages.

### Established Patterns
- Pure-package discipline: domain packages (`types`, `measurements`, `fit-engine`) have zero runtime deps; the API is the first `scope:app` consumer and must import from them via tsconfig paths (`@fit/*`).
- `packages/db` (Prisma schema/client) is the sanctioned home for Prisma — apps/api should orchestrate, not own the schema (handoff dependency rules).
- Vitest via `@nx/vitest`; API integration tests will need to run against a test Postgres (Testcontainers or a compose test profile — research decides).

### Integration Points
- New app `apps/api` (NestJS) + new package `packages/db` (Prisma) must appear in `tsconfig.base.json` paths and `pnpm-workspace.yaml`.
- Module-boundary gate (T03) should add `scope:app` + `@fit/db` import rules so NestJS/Prisma stay out of `types`/`measurements`/`fit-engine`.
- Docker Compose at repo root (or `docker/`) gains api + postgres services; redis deferred to Phase 6.
- Extension (Phase 3) and web (Phase 3) are the API's consumers — the contract decided here (D-01 raw rows, D-04 auth endpoints, D-06 ownership) is what they code against.

</code_context>

<specifics>
## Specific Ideas

- "Extension sends what's on the page" — the driving principle behind D-01: the extension extracts, the API normalizes and scores.
- Success criterion #3 (R006) is the privacy anchor: anonymous evaluation works, saving profiles requires identity, profiles private per user — D-06 enforces this.
- Success criterion #4: invalid payloads rejected with structured errors per API_CONTRACT — DTO validation is mandatory, not optional.
- Success criterion #5: API + Postgres run in Docker Compose on the local PC and respond to health checks; extension targets localhost.

</specifics>

<deferred>
## Deferred Ideas

- Evaluation/product/chart persistence (ADR-009) for evaluate — deferred to R014 (history) and Phase 5 (chart caching). Not in Phase 2.
- Refresh-token rotation/revocation sophistication — keep simple for localhost V1; harden in Phase 7 if needed.
- Redis in Docker Compose — deferred to Phase 6 (async extraction); Phase 2 compose is api + postgres.

</deferred>

---

*Phase: 2-API*
*Context gathered: 2026-08-15*
