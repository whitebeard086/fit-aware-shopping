---
phase: 2
slug: api
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-15
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4 via `@nx/vitest` (repo standard; `testTargetName: test` inferred from nx.json plugin) |
| **Config file** | `apps/api/vitest.config.mts` (via `@nx/vitest:configuration`; alias `@fit/*` to `src/index.ts` like `packages/fit-engine` does) |
| **Quick run command** | `nx test api` |
| **Full suite command** | `nx run-many -t typecheck build test lint` (repo root `check`) |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run `nx test api`
- **After every plan wave:** Run `nx run-many -t typecheck build test lint`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** ~60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | R013 | — | app + DB scaffold smoke build | unit/smoke | `nx run api:build` + `nx run db:prisma-generate` | ❌ W0 | ⬜ pending |
| 02-01-02 | 01 | 1 | R001 | IDOR | profile CRUD happy path + 404 + ownership 403 | integration (supertest vs test DB) | `nx test api --testPathPattern=e2e` | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 1 | R001 | Mass assignment | DTO validation rejects malformed profile | integration | same | ❌ W0 | ⬜ pending |
| 02-01-04 | 01 | 1 | R006 | Password hash exfiltration | register → argon2id hash stored (never plaintext); login → JWT; wrong password 401 | integration + unit | same | ❌ W0 | ⬜ pending |
| 02-01-05 | 01 | 1 | R006 | IDOR | evaluate with `fitProfileId` requires auth; other user's profile → 403 | integration | same | ❌ W0 | ⬜ pending |
| 02-01-06 | 01 | 1 | R006 | — | anonymous evaluate with inline profile works without token | integration | same | ❌ W0 | ⬜ pending |
| 02-01-07 | 01 | 1 | R006 | LLM credential exposure | no LLM SDK importable into the app (module-boundary lint) | lint (enforce-module-boundaries) | `nx lint api db` | ✅ gate exists (T03), extend for `scope:infra` | ⬜ pending |
| 02-01-08 | 01 | 1 | R013 | — | compose `docker compose up` → `/v1/health` 200 + DB up | smoke (manual/scripted) | `pnpm docker:health` or manual curl | ❌ W0 | ⬜ pending |
| 02-01-09 | 01 | 1 | R001/R002/R020 | — | evaluate returns `recommendedSize`, `score`, `confidence`, `measurements[]`, `warnings[]`, `engineVersion`; deterministic (calls `@fit/fit-engine`) | integration + unit (service-level, mock Prisma) | `nx test api` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/vitest.config.mts` + `tsconfig.spec.json` — add via `@nx/vitest:configuration` after app generation
- [ ] `apps/api/src/app/**/*.e2e-spec.ts` — supertest integration specs (profile CRUD, auth, evaluate)
- [ ] `packages/db` — schema, `prisma generate`, `prisma migrate dev` initial migration, `PrismaService` unit test
- [ ] Test DB fixture — compose test profile + `DATABASE_URL` override
- [ ] `eslint.config.mjs` — `scope:infra` tag + constraint extension
- [ ] Smoke: `nx run api:build` (Pitfalls 3/5) + `nx run db:prisma-generate` (Pitfall 1) as the first plan's Wave 0

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Docker Compose health: `docker compose up` → `/v1/health` 200 + DB up | R013 | Docker engine + compose must be running on the local PC; container-level smoke is environment-bound | `docker compose up -d`, then `curl localhost:3000/v1/health` expects 200 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
