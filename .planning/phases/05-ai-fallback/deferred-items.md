# Deferred Items — Phase 05-ai-fallback

Out-of-scope discoveries encountered during 05-04 execution (not fixed here per deviation rules; pre-existing).

## DEFERRED-01: fit.e2e-spec.ts DB-isolation flake (FIT domain, unrelated to 05-04)

- **Observed:** `apps/api/src/app/fit/fit.e2e-spec.ts:382` — `expect(await prisma.fitProfile.count()).toBe(profilesBefore)`
  fails **only** under the full `vitest run` (received 7, expected 6). Passes **alone** (20/20).
- **Root cause (hypothesis):** shared Postgres state leak between e2e files run in the same process/order;
  a `fitProfile` row is not cleaned up, so the count drifts. Not caused by 05-04 (extraction changes are
  isolated and committed; the failure reproduces with 05-04 present and is in a separate domain).
- **Impact:** None on 05-04 deliverables (all extraction tests green; typecheck green). Full-run exit code is 1
  solely due to this FIT test.
- **Recommended owner:** a FIT-domain maintenance pass (not this phase). Fix = ensure per-test DB cleanup /
  transactional rollback in the fit e2e suite.
- **Status:** open (logged 2026-08-22 during 05-04 execution)
