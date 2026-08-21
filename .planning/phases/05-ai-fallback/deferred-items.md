# Deferred Items — Phase 05-ai-fallback

## Out-of-scope failures observed during 05-01

### fit.e2e-spec "D-10 statelessness" profile-count assertion
- **Observed:** `apps/api/src/app/fit/fit.e2e-spec.ts` — the "evaluate writes nothing to Postgres (user/profile counts unchanged)" family fails with `expected N+1 to be N` (evaluate creates exactly one FitProfile in that path).
- **Evidence it is pre-existing / unrelated to 05-01:**
  - Plan 05-01 does not modify any `fit/*` file, `AppModule`, the evaluate controller/service, or `PrismaService` construction.
  - The error count grows across runs (4->5, then 6->7) — a stateful/order-dependent assertion, not a deterministic regression introduced by this plan.
  - The 05-01 extraction e2e (8 tests) passes; only this unrelated fit suite test fails.
- **Action:** NOT fixed (deviation scope boundary — pre-existing failure in an unrelated module). Route to the fit module owner / a follow-up plan to make the test hermetic (teardown created profiles, or assert no NEW profile via a tracked id rather than absolute counts).
- **Severity:** test-only; does not affect 05-01 deliverables.

## Intentional deferrals (in-scope, by design)

### ExtractionCache Postgres table not pushed in 05-01
- The tracer mocks `ExtractionCacheService`, so the live table is unnecessary for the e2e.
- `prisma generate` was run (client regenerated; `packages/db/src/generated` is gitignored).
- **Owner:** 05-04 (cache hit + retry + observability) must run `prisma db push` and exercise the real read/write round-trip before enabling non-mocked cache writes.
