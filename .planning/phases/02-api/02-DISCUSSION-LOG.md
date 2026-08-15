# Phase 2: API - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-15
**Phase:** 2-API
**Areas discussed:** Evaluate input boundary, Auth token flow, Profile persistence shape, Evaluate persistence

---

## Evaluate input boundary

| Option | Description | Selected |
|--------|-------------|----------|
| Raw rows, normalize in API | Request sends RawSizeRow[]; normalizeChart converts to canonical cm, then evaluate(). Extension stays thin; Phase 4 adapter drops in unchanged. | ✓ |
| Canonical cm only | Already-canonical ProductSize-like data; simpler endpoint, but extension must normalize itself. | |
| Both | Support raw OR pre-normalized; flexible but two contracts to validate. | |

**User's choice:** Raw rows, normalize in API
**Notes:** Aligns with docs/ARCHITECTURE.md sequence (API normalizes); Phase 1 D-11 structured-rows contract is the input.

| Option | Description | Selected |
|--------|-------------|----------|
| Surface in warnings | Map normalizeChart diagnostics into FitEvaluation.warnings[] and per-size sizeDiagnostics. | ✓ |
| Silently drop rejected rows | Rejected rows excluded; response shows only survivors. | |
| Separate diagnostics block | Extra diagnostics object in response. | |

**User's choice:** Surface in warnings
**Notes:** Keeps one response; extension renders what it already renders in Phase 3.

| Option | Description | Selected |
|--------|-------------|----------|
| 422 structured error | Zero usable sizes = request processing failure with structured error (e.g. UNPARSEABLE_CHART). | ✓ |
| 200 insufficient-data | Return confidence: 'insufficient' uniformly with the engine D-10 outcome. | |

**User's choice:** 422 structured error
**Notes:** Distinguishes "bad input" from "valid-but-incomplete chart."

---

## Auth token flow

| Option | Description | Selected |
|--------|-------------|----------|
| API auth endpoints | POST /v1/auth/register + /v1/auth/login callable from web and extension. | ✓ |
| Web-app login only | Only web app handles credentials; token shared to extension. | |
| Both (web primary) | Web-app primary, API fallback for extension side panel. | |

**User's choice:** API auth endpoints
**Notes:** One login surface on one contract per R006.

| Option | Description | Selected |
|--------|-------------|----------|
| Long-lived, no refresh | 7-30 day JWT; re-login on expiry. | |
| Access + refresh tokens | Short-lived access + refresh token endpoint from day one. | ✓ |
| Short-lived, re-login | Short access token only; re-enter password. | |

**User's choice:** Access + refresh tokens
**Notes:** Standard practice; rotation mechanics left to research with a keep-it-simple bias for localhost V1.

| Option | Description | Selected |
|--------|-------------|----------|
| Require auth + ownership | fitProfileId requires valid JWT + ownership; anonymous sends inline profile. | ✓ |
| Allow anonymous fitProfileId | Any ID grants access to private measurements. | |

**User's choice:** Require auth + ownership
**Notes:** Enforces R006 "stored profiles are private per user."

---

## Profile persistence shape

| Option | Description | Selected |
|--------|-------------|----------|
| JSON column | requirements[] as JSON column; mirrors @fit/types 1:1, DTO-validated on write. | ✓ |
| Relational table | Separate MeasurementRequirement table with FK. | |
| JSON now, relational later | JSON now; migrate when R014 history lands. | |

**User's choice:** JSON column
**Notes:** Postgres JSON is fine at V1 scale.

| Option | Description | Selected |
|--------|-------------|----------|
| UUIDs | Unguessable, aligns with profile_123 style. | ✓ |
| Sequential integers | Simpler but enumerable. | |

**User's choice:** UUIDs
**Notes:** Ownership checks stay meaningful even if an id leaks.

| Option | Description | Selected |
|--------|-------------|----------|
| Canonical cm, unit is display-only | Requirements stored in cm; profile.unit display-only, converted at API boundary. | ✓ |
| Store user's unit | Requirements stored as entered; API converts before engine. | |

**User's choice:** Canonical cm, unit is display-only
**Notes:** Consistent with DATA_MODEL and engine's cm-only input.

---

## Evaluate persistence

| Option | Description | Selected |
|--------|-------------|----------|
| Stateless evaluate | No product/sizes/evaluation written to Postgres in Phase 2. | ✓ |
| Persist product + eval now | Persist per ADR-009 even though nothing reads it until R014/Phase 5. | |

**User's choice:** Stateless evaluate
**Notes:** Profile CRUD is the only write path; persistence lands with R014 and Phase 5 caching.

| Option | Description | Selected |
|--------|-------------|----------|
| Confirmed — fully stateless | Persist nothing from evaluate; only users and profiles written. | ✓ |
| Persist raw+normalized only | Store raw chart + normalized output + engineVersion for audit. | |

**User's choice:** Confirmed — fully stateless
**Notes:** Clean boundary; matches R014 deferral.

---

## the agent's Discretion

- Auth implementation details: JWT library, refresh-token endpoint shape, rotation/revocation approach (keep simple for localhost V1).
- Structured-error format and error codes, DTO validation library (class-validator/class-transformer natural fit).
- Product construction from evaluate request product metadata.
- Docker Compose service layout, health-check shape, CORS config.
- Which @fit/measurements output fields map to which FitEvaluation fields.

## Deferred Ideas

- Evaluation/product/chart persistence (ADR-009) — deferred to R014 (history) and Phase 5 (chart caching).
- Refresh-token rotation/revocation sophistication — harden in Phase 7 if needed.
- Redis in Docker Compose — deferred to Phase 6 (async extraction).
