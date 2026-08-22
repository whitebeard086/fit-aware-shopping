---
phase: 6
slug: async-extraction
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-22
---

# Phase 6 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `06-RESEARCH.md` §Validation Architecture (Nyquist validation enabled for R011).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4 via `@nx/vitest` (API + worker) + `supertest` for HTTP |
| **Config file** | `apps/api/vitest.config.mts` (extend for jobs); `apps/worker/vitest.config.mts` (new) |
| **Quick run command** | `nx run api:test --testPathPattern=jobs` ; `nx run worker:test` |
| **Full suite command** | `nx run-many -t test` |
| **Estimated runtime** | ~120 seconds (compose e2e excluded) |

---

## Sampling Rate

- **After every task commit:** `nx run api:test --testPathPattern=jobs` + worker processor unit test
- **After every plan wave:** Full `nx run-many -t test`
- **Before `/gsd-verify-work`:** Full suite green + one manual `docker compose up` e2e
- **Max feedback latency:** 120 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| (planner-assigned) | 01 | 1 | R011 | T-6-01 / — | Jobs endpoint validates input; worker derives RawProductData itself | integration | `nx run api:test --testPathPattern=jobs` → assert `res.status===200`, `res.body.jobId` defined, `res.body.result` undefined | ❌ W0 | ⬜ pending |
| (planner-assigned) | 01 | 1 | R011 | — | GET reports queued/active/completed/failed | integration (supertest + Redis) | poll GET after enqueue; assert state transitions `waiting`→`completed` (or `failed` on forced error) | ❌ W0 | ⬜ pending |
| (planner-assigned) | 02 | 2 | R011 | — | Failed jobs retry w/ backoff, never dropped; completed reuse Phase 5 cache | integration (Redis + forced error) | force infra error → assert 3 attempts then `failed` (retained); `fail:true` → `completed` (not retried); repeat productKey → cache hit | ❌ W0 | ⬜ pending |
| (planner-assigned) | 03 | 3 | R011 | — | Worker in compose alongside API/Postgres/Redis; sync `/normalize` unchanged | e2e (compose) + regression | `docker compose up` (4 services); `curl /v1/extraction/normalize` still 200; e2e posts job, worker processes, GET returns `ExtractionResultDto` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/vitest.config.mts` — add a `jobs` test file under `apps/api/src/app/extraction/`
- [ ] `apps/worker/vitest.config.mts` — new; covers `ExtractionProcessor` + `PlaywrightPageContext` mapping (use saved Temu `.htm` via `page.setContent`)
- [ ] `ExtractionCacheService.readLatestByProductKey(productKey)` — new method for the GET fallback
- [ ] A compose-based e2e harness (Redis + worker up) — extend existing `docker-compose.test.yml`

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Full 4-service `docker compose up` with a real Playwright navigation job | R011 SC4 | Requires live browser + Redis + worker boot | `docker compose up`; `curl -XPOST /v1/extraction/jobs` with a real Temu URL; poll `GET /v1/extraction/jobs/:id` until `completed`; confirm result in API response and Phase 5 cache row written |
| Worker graceful degradation when `GEMINI_API_KEY` absent | R009/R011 | Env-dependent behavior | Unset key; confirm job still completes with `fail:true AI_UNAVAILABLE` rather than crashing |

*If none: "All phase behaviors have automated verification."*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
