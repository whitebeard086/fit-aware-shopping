# Phase 7: Hardening - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-23
**Phase:** 7-Hardening
**Areas discussed:** Auth hardening scope, Rate limiting strategy, Observability stack, Cache invalidation policy, V1-done verification

---

## Auth Hardening (R012)

| Option | Description | Selected |
|--------|-------------|----------|
| Login rate-limit/lockout | Brute-force protection on register/login; no new infra | ✓ |
| Refresh-token rotation + revocation | Rotate on use; server-side denylist/store | ✓ |
| Email verification + password reset | Needs SMTP; little value for local single-user V1 | |
| Agent decides scope | Minimal local-V1 scope, avoid email/SMTP | |

**User's choice:** login throttling + refresh hardening (no email/SMTP)
**Notes:** Local single-user V1 — email/SMTP infra not wanted.

---

## Rate Limiting Strategy (R012)

| Option | Description | Selected |
|--------|-------------|----------|
| Endpoints: /evaluate | Anonymous engine call; abuse-able | ✓ |
| Endpoints: /normalize | Anonymous; can trigger Gemini (LLM cost) | ✓ |
| Endpoints: /jobs (submit) | Anonymous; enqueues worker job | ✓ |
| Endpoints: authed routes | Covered by login lockout; lower priority | |
| Keying: Hybrid user+IP | User on authed, IP on anonymous | ✓ |
| Keying: IP only | Simplest; one bucket behind localhost | |
| Keying: Agent decides | throttler default by sensitivity | |

**User's choice:** throttle /evaluate, /normalize, /jobs; keyed hybrid (user on authed, IP on anonymous)
**Notes:** `@nestjs/throttler` assumed; structured 429 errors.

---

## Observability Stack (R012)

| Option | Description | Selected |
|--------|-------------|----------|
| Logging: pino (JSON) | Fast JSON to stdout; Docker-friendly | ✓ |
| Logging: winston | Heavier; more transports | |
| Logging: Default+JSON | No new dep; minimal change | |
| Metrics: Prometheus | /metrics endpoint; real counters | ✓ |
| Metrics: Lightweight counters | In-process; no new dep | |
| Metrics: Logs only | Structured logs, no numeric metrics | |

**User's choice:** pino for logging; Prometheus for metrics
**Notes:** Meets both "structured logging" and "metrics" in R012.

---

## Cache Invalidation Policy (R012 / Phase 5 deferrals)

| Option | Description | Selected |
|--------|-------------|----------|
| Reprocess endpoint | POST /v1/extraction/reprocess → invalidate + re-extract | ✓ |
| TTL sweep | Time-based expiry safety net | |
| Row pruning | Cleanup version-superseded rows | |
| LLM negative-cache | Cache fail:true briefly; backoff | |
| Reprocess trigger: Enqueue job | Non-blocking; reuses worker + cache write | ✓ |
| Reprocess trigger: Sync re-extract | Inline; blocks on Playwright/LLM | |

**User's choice:** reprocess endpoint (enqueue job); no TTL/pruning/negative-cache
**Notes:** Version-in-key remains primary; local V1 doesn't need the extra machinery.

---

## V1-Done Verification (REQ-V1-DONE)

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid API e2e + checklist | Scripted API gate + manual extension checklist | ✓ |
| Full extension e2e | Playwright drives actual extension | |
| Manual checklist only | No automated gate | |
| Agent decides | Automated API-level gate | |

**User's choice:** Hybrid — scripted API e2e gate + manual extension checklist
**Notes:** Extension /jobs consumer switch deferred from Phase 6, so full automated extension coverage is partial.

---

## the agent's Discretion

- Fixture regression suite scope (fixtures, CI vs local script).
- Adapter/extractor versioning bump policy + fixture re-run on bump.
- Graceful insufficient-data UX across async /jobs path (backend-only scope).
- SSRF/IP blocking for image fetch (deferred from Phase 5 D-07; R012) — include or not.
- `/v1/health` Redis connectivity reporting (deferred from Phase 6).
- Login lockout specifics, Prometheus metric dimensions, pino transport config.

## Deferred Ideas

- Email verification + password reset (needs SMTP) — future multi-user.
- Cache TTL sweep / row pruning / LLM negative-cache & backoff — revisit if multi-user/cost pressure.
- Full automated extension Playwright e2e incl. /jobs consumer switch — consumer concern deferred from Phase 6.
