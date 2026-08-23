---
phase: 07
slug: hardening
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-23
---

# Phase 07 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `07-RESEARCH.md` §Validation Architecture. Nyquist validation enabled.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ~4.1.0 (`@nx/vitest:test`, config `apps/api/vitest.config.mts`) |
| **Config file** | `apps/api/vitest.config.mts` (existing; new specs follow `*.e2e-spec.ts` pattern) |
| **Quick run command** | `npx nx test api -- <file-under-change>` |
| **Full suite command** | `npx nx run api:test` |
| **Estimated runtime** | ~60–180 seconds (full API suite) |

---

## Sampling Rate

- **After every task commit:** `npx nx test api -- <spec-under-change>` (single spec, < 30s)
- **After every plan wave:** `npx nx run api:test` (full API suite green)
- **Before `/gsd-verify-work`:** Full suite must be green + manual checklist signed
- **Max feedback latency:** 30 seconds (per-spec), 180 seconds (full)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 07-01-01 | 01 | 1 | R012 SC2/D-02 | T-07-02 / V4 | Structured 429; per-user vs per-IP keying | e2e | `npx nx test api -- apps/api/src/app/throttler.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 07-02-01 | 02 | 2 | R012 SC1/D-01 | T-07-01 / V2,V3 | Lockout + refresh denylist rejects replay | unit/e2e | `npx nx test api -- apps/api/src/app/auth/auth-security.spec.ts` | ❌ W0 | ⬜ pending |
| 07-03-01 | 03 | 2 | R012 SC3/D-04 | — | pino JSON logs, no secrets | integration | `npx nx run-many -t typecheck -p api,worker,extraction-core` (+ structured-log grep gate) | ❌ W0 | ⬜ pending |
| 07-04-01 | 04 | 3 | R012 SC3/D-05 | — | /metrics exposes counters | integration | `npx nx test api -- apps/api/src/app/metrics.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 07-05-01 | 05 | 4 | R012 SC5/D-06 | T-07-04 / V4 | reprocess invalidates + re-enqueues | e2e | `npx nx test api -- apps/api/src/app/extraction/reprocess.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 07-06-01 | 06 | 4 | R012 SC4/D-08 | — | fixture regression catches drift | e2e | `npx nx test api -- apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 07-06-02 | 06 | 4 | REQ-V1-DONE | — | full V1 loop + insufficient-data | e2e | `npx nx test api -- apps/api/src/app/v1-done.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 07-06-03 | 06 | 4 | R012 SC5 (async) | — | fail:true surfaces as insufficient-data | e2e | `npx nx test api -- apps/api/src/app/extraction/jobs.e2e-spec.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/app/v1-done.e2e-spec.ts` — REQ-V1-DONE gate (profile→normalize→evaluate + insufficient-data)
- [ ] `apps/api/src/app/throttler.e2e-spec.ts` — structured 429 + per-user vs per-IP keying
- [ ] `apps/api/src/app/metrics.e2e-spec.ts` — GET /metrics exposes our metric names; extraction increments counter
- [ ] `apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` — table-driven fixture cases
- [ ] `apps/api/src/app/extraction/reprocess.e2e-spec.ts` — invalidate + enqueue; cache miss after reprocess
- [ ] `apps/api/src/app/auth/auth-security.spec.ts` — lockout threshold + denylist replay rejection
- [ ] `apps/api/src/app/extraction/jobs.e2e-spec.ts` — extend existing: `fail:true` job → `GET /jobs/:id` result.fail true
- [ ] `docs/V1_DONE_MANUAL_CHECKLIST.md` — manual extension flow
- [ ] `docs/EXTRACTOR_VERSIONING.md` — version bump policy (agent discretion)

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Extension sidepanel insufficient-data card renders | REQ-V1-DONE | Extension UI not in automated e2e (consumer switch deferred Phase 6) | Open supported shirt in extension, click Check My Fit, force untrusted measurements → confirm `InsufficientDataCard` |
| /health reports Redis connectivity | R012 (discretion) | Runtime infra state | `GET /v1/health` shows redis status in local docker-compose stack |

*If none: "All phase behaviors have automated verification."*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 180s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
