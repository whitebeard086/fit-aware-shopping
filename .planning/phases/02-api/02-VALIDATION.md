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

> Regenerated from the four real plans (02-01: 3 tasks; 02-02..02-04: 2 tasks each).

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | R013 | T-02-SC | package legitimacy gate: SUS-flagged deps (nestjs/nx/prisma/argon2/pg) verified on registry pages before first `pnpm install` | manual (blocking-human checkpoint, never auto-approvable) | registry verification (npmjs.com) — no CLI | ✅ gate = Task 1 | ⬜ pending |
| 02-01-02 | 01 | 1 | R001/R013 | T-02-05 | scaffold apps/api + packages/db; health tracer (HTTP → Nest DI → @fit import → PrismaService → Postgres SELECT 1); scope:infra gate extension | smoke (build) + integration | `nx run db:prisma-generate` + `nx run api:build` + `nx lint api db` + GET /v1/health 200 | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 1 | R013 | T-02-06 | initial committed migration (`prisma migrate dev`, not db push); compose test profile → fit_test DB; health e2e vs fit_test | integration (supertest vs test DB) | `prisma migrate status` + `nx test api` + `pnpm run check` | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 2 | R006 | T-02-03/T-02-04 | register → argon2id hash stored (never plaintext); login → JWT pair; refresh → new pair; guarded route 401 via dummy protected controller in the test module (not /v1/fit-profiles, which is created in 02-03) | integration + unit | `nx test api -- src/app/auth/auth.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 02-02-02 | 02 | 2 | R006 | T-02-11 | negative paths: 409 EMAIL_TAKEN, 401 identical for wrong-password vs unknown-email (no enumeration), 422 DTO validation, 401 garbage/expired/missing token on the dummy route; hashing unit spec (hash ≠ plaintext, salt) | integration + unit | `nx test api` | ❌ W0 | ⬜ pending |
| 02-03-01 | 03 | 3 | R001/R006 | T-02-01 | profile create → read round-trip (UUID id, JSON requirements); ownership 403/404 cross-user (IDOR blocked); D-09 'in' payload stored/read back canonical cm; no token → 401 | integration (supertest vs test DB) | `nx test api -- src/app/fit-profiles/fit-profiles.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 02-03-02 | 03 | 3 | R001 | T-02-02 | full CRUD matrix (list/patch/delete) + DTO validation 422 matrix (unknown field, bad union, min>max, negative, empty) + cross-user PATCH/DELETE blocked + idempotent PATCH | integration | `nx test api` | ❌ W0 | ⬜ pending |
| 02-04-01 | 04 | 4 | R001/R002/R020 | T-02-16 | anonymous evaluate 200 (recommendedSize/score/confidence/measurements[]/warnings[]/engineVersion); determinism; 422 UNPARSEABLE_CHART; insufficient-data 200; route is @OptionalAuth() (anonymous ok, Bearer verified when present) | integration | `nx test api -- src/app/fit/fit.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 02-04-02 | 04 | 4 | R006 | T-02-01/T-02-07 | fitProfileId path: owner 200, no token 401 AUTH_REQUIRED (service gate), cross-user 403/404; XOR both/neither 422; payload-size guards 422; D-10 no DB writes | integration | `nx test api` | ❌ W0 | ⬜ pending |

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
