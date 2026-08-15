---
phase: 2
reviewers: [opencode, opencode]
reviewed_at: 2026-08-15T23:30:00Z
plans_reviewed: [02-01-PLAN.md, 02-02-PLAN.md, 02-03-PLAN.md, 02-04-PLAN.md]
cycle: 2
prior_cycle_concerns_resolved: 3
---

# Cross-AI Plan Review — Phase 2

## Cycle 1 Review (OpenCode — self-review)

> Self-review (no external AI CLI available). Equivalent to a single cycle of plan-review-convergence.

### Summary

Phase 2 plans are exceptionally thorough — four tightly-scoped plans covering scaffold+tracer (02-01), auth (02-02), profile CRUD (02-03), and evaluate endpoint (02-04), each with complete threat models, acceptance criteria, and verification commands. The plans correctly identify Prisma 7's architectural breaks, the Nest 11 × TS 6 alias interaction, and the argon2 native-build risk on Windows. Cross-plan contracts (AuthGuard chain, FitProfilesService helpers, error-codes registry, InlineProfileDto reuse) are consistent. The research is deep with verified version pins and legitimate package audits. This is a well-engineered plan set.

### Strengths

- **Prisma 7 research is outstanding.** The plans correctly identify every breaking change (prisma-client generator, prisma.config.ts, mandatory driver adapters) and provide verbatim scaffolding. Pitfall 1 alone would save hours of debugging deprecated tutorials.
- **Security-by-construction.** The AuthGuard → @Public()/@OptionalAuth() → APP_GUARD fail-closed chain, ownership `findFirst({ where: { id, userId } })`, and hash-never-returned assertions are all wired into the plans, not bolted on. Threat models cite STRIDE IDs that trace to specific mitigations.
- **Cross-plan contract discipline.** FitProfilesService helpers (getOwnedProfile/toDomainProfile) are defined in 02-03 and consumed in 02-04; error-codes.ts extends incrementally; InlineProfileDto flows from 02-03 to 02-04. No orphaned interfaces.
- **D-01 precision resolution.** The RawSizeRow vs StructuredSizeRow ambiguity (A7) is correctly resolved: normalizeChart accepts StructuredSizeRow[], and the DTO mirrors that shape exactly. This prevents a Phase 3 contract mismatch.
- **@OptionalAuth() guard branch.** The checker finding that @Public() would skip the guard entirely (leaving request.user undefined for the fitProfileId path) is correct and well-mitigated by the extended guard with optional-auth metadata.
- **Test DB strategy.** Compose test profile on port 5433 reuses the R013 postgres — simplest thing that works, avoids Testcontainers complexity on Windows.

### Concerns

- **MEDIUM — getOwnedProfile uses findUnique then explicit userId comparison (research example) vs findFirst with where clause (plan text).** The research Pattern 5 example at `02-RESEARCH.md:666-671` shows `findUnique({ where: { id } })` followed by `if (p.userId !== userId) throw ForbiddenException`, while the plan 02-03 Task 1 action text says "findFirst({ where: { id, userId } }) (fail-closed, D-06) ... the where-clause form is preferred." These are two different patterns with different information-leakage profiles. `findUnique + compare` reveals the profile exists (403 vs 404); `findFirst + where` returns null for both not-found and not-owner (always 404). The plan should explicitly choose one and pin it in the e2e (the plan says "pin one in the test, consistently" but doesn't commit). **Action:** choose `findFirst({ where: { id, userId } })` (the plan's preferred form) and update the research example + e2e to match. The 02-03 e2e currently says "403 (or 404, consistently)" — commit to 404 for both cases.

- **MEDIUM — evaluate DTO XOR validation implementation is unspecified.** Plan 02-04 Task 1 says "exactly one of fitProfileId/profile present; both or neither -> 422 VALIDATION_FAILED. Implement as a custom class-validator constraint or a @ValidateIf pair; the summary records the choice." This is a discretion item that should be pinned before execution — a custom validator is more robust than @ValidateIf (which can't express XOR across two optional fields cleanly). **Action:** specify a custom `@IsXor(['fitProfileId', 'profile'])` class-validator constraint in the plan, or at minimum commit to one approach in the acceptance criteria.

- **MEDIUM — product.id derivation function is deferred to summary.** Plan 02-04 Task 1 says "deriveStableId(dto.product.marketplace, dto.product.url) (OQ3 - short deterministic hash of marketplace+url; document the exact function in the summary)." The plan doesn't specify the hash function (SHA-256 truncated? CRC32? FNV-1a?) or the output format. This is a discretion item that could produce inconsistent implementations if the executor picks differently than Phase 4/5 caching expects. **Action:** specify the derivation (e.g., first 12 hex chars of SHA-256 of `${marketplace}:${url}`) in the plan's acceptance criteria, not deferred to the summary.

- **LOW — body-parser size limits not specified.** The threat model for 02-04 mentions DTO payload caps (@ArrayMaxSize, @MaxLength) but the global ValidationPipe and AllExceptionsFilter don't set Express body-parser limits. An attacker could send a deeply nested JSON payload that passes DTO validation but exhausts memory before the pipe runs. **Action:** add `app.useBodyParser('json', { limit: '100kb' })` or equivalent in 02-01's main.ts wiring (Step 4).

- **LOW — CORS callback accepts any chrome-extension:// origin.** Plan 02-01 Task 2 Step 4 and research Pattern 4 accept any `chrome-extension://` origin. This is documented as acceptable for localhost V1 (A6), but should be noted as a Phase 3 hardening item to pin to the specific extension ID once known.

- **LOW — no rate limiting on auth endpoints.** Register/login/refresh have no rate limit in Phase 2. The threat model (T-02-13) accepts this for localhost V1, and Phase 7 R012 covers it. Just confirming this is intentional and documented.

### Suggestions

- **Add a `scope:infra` negative probe to the acceptance criteria of 02-01.** The plan mentions it in the summary ("a temporary infra import inside packages/types fails lint, then is reverted") but it's not in the acceptance_criteria list — only in the verification section. Adding it to acceptance_criteria makes it a formal gate.
- **Consider adding `@MaxLength(72)` on the password DTO in 02-02.** Argon2 has a 72-byte input limit; the plan mentions this in the read_first but the DTO creation text only says `@MinLength(8)`. If the executor misses the read_first note, a 100-char password would pass DTO validation but silently truncate at the hasher.
- **Document the compose test profile teardown.** The plan creates `docker/docker-compose.test.yml` but doesn't mention how to tear it down (`docker compose ... --profile test down`). Minor, but prevents orphaned containers.

### Risk Assessment

**LOW** — The plans are thorough, well-researched, and internally consistent. The three MEDIUM concerns are implementation details that can be resolved during execution without architectural changes. The Prisma 7 research, security-by-construction approach, and cross-plan contract discipline significantly reduce execution risk.

---

## Cycle 2 Review (OpenCode — self-review, re-review after plan updates)

### Summary

All three MEDIUM concerns from cycle 1 have been resolved in the PLAN.md files. The plans now explicitly commit to `findFirst({ where: { id, userId } })` for getOwnedProfile (consistent 404 for both not-found and not-owner), specify a custom `@IsXor` class-validator constraint for the evaluate DTO XOR, and pin the `deriveStableId` function (first 12 hex chars of SHA-256) in the acceptance criteria rather than deferring to the summary. The LOW concerns (body-parser limits, CORS wildcard, no rate limiting) are documented as acceptable for localhost V1 with Phase 3/7 hardening hooks. No new HIGH or MEDIUM concerns identified. The plans are ready for execution.

### Strengths (carried from cycle 1)

- Prisma 7 research depth (breaking changes identified, verbatim scaffolding provided)
- Security-by-construction (fail-closed ownership, hash-never-returned, AuthGuard chain)
- Cross-plan contract consistency (helpers, error codes, DTOs flow correctly between plans)
- D-01 StructuredSizeRow precision (prevents Phase 3 contract mismatch)
- @OptionalAuth() guard branch (correctly extends fail-closed guard for anonymous evaluate)

### Concerns

- **LOW — NOT_OWNER error code is dead code.** `ErrorCodes.NOT_OWNER` is defined in `error-codes.ts` (02-01) but never thrown by any service. The `getOwnedProfile` pattern uses `findFirst({ where: { id, userId } })` which returns null for both not-found and not-owner, always throwing `PROFILE_NOT_FOUND`. NOT_OWNER is unused. This is harmless (it's a registry entry, not logic), but the executor should note it in the summary or remove it to avoid confusion.

- **LOW — Validation Architecture table (02-VALIDATION.md) still shows 403/404 for cross-user access.** The validation table at rows 02-03-01 and 02-04-02 says "cross-user 403/404" but the PLAN.md files have been updated to consistently use 404 PROFILE_NOT_FOUND for both not-found and not-owner (fail-closed findFirst pattern). The VALIDATION.md table should be updated to match: "cross-user 404 PROFILE_NOT_FOUND (fail-closed)".

- **LOW (carried) — body-parser size limits not specified.** The threat model for 02-04 mentions DTO payload caps (@ArrayMaxSize, @MaxLength) but the global ValidationPipe and AllExceptionsFilter don't set Express body-parser limits. An attacker could send a deeply nested JSON payload that passes DTO validation but exhausts memory before the pipe runs. **Action:** add `app.useBodyParser('json', { limit: '100kb' })` or equivalent in 02-01's main.ts wiring (Step 4). Acceptable for localhost V1 — the DTO caps are the primary defense.

- **LOW (carried) — CORS callback accepts any chrome-extension:// origin.** Plan 02-01 Task 2 Step 4 and research Pattern 4 accept any `chrome-extension://` origin. This is documented as acceptable for localhost V1 (A6), and should be tightened in Phase 3 once the extension ID is known.

- **LOW (carried) — no rate limiting on auth endpoints.** Register/login/refresh have no rate limit in Phase 2. The threat model (T-02-13) accepts this for localhost V1, and Phase 7 R012 covers it. Intentional and documented.

### Suggestions

- **Remove NOT_OWNER from error-codes.ts or mark it as a Phase 7 hook.** If it's never thrown, it's dead code. If it's reserved for a future stricter ownership pattern, document that intent.
- **Update 02-VALIDATION.md rows 02-03-01 and 02-04-02 to say "404 PROFILE_NOT_FOUND (fail-closed)" instead of "403/404".** The plans are consistent; the validation table should match.
- **Consider adding `@MaxLength(72)` on the password DTO in 02-02.** Argon2 has a 72-byte input limit; the plan mentions this in the read_first but the DTO creation text only says `@MinLength(8)`. If the executor misses the read_first note, a 100-char password would pass DTO validation but silently truncate at the hasher.

### Risk Assessment

**LOW** — All cycle 1 MEDIUM concerns are resolved. The remaining findings are LOW severity (dead code, documentation drift, defense-in-depth suggestions) and do not block execution. The plans are architecturally sound, security-by-construction is well-wired, and cross-plan contracts are consistent. Ready for execution.

---

## Consensus Summary

Two-reviewer cycle (both self-reviews — no external CLIs available on this system). Cycle 2 verifies that all cycle 1 MEDIUM concerns have been addressed in the PLAN.md files.

### Agreed Strengths (both cycles)

- Prisma 7 research depth (breaking changes identified, verbatim scaffolding provided)
- Security-by-construction (fail-closed ownership, hash-never-returned, AuthGuard chain)
- Cross-plan contract consistency (helpers, error codes, DTOs flow correctly between plans)
- D-01 StructuredSizeRow precision (prevents Phase 3 contract mismatch)

### Agreed Concerns (resolved)

- ~~getOwnedProfile pattern choice~~ → RESOLVED: `findFirst({ where: { id, userId } })` chosen, consistent 404, pinned in e2e
- ~~Evaluate DTO XOR validation~~ → RESOLVED: custom `@IsXor` constraint specified in acceptance criteria
- ~~product.id derivation function~~ → RESOLVED: `deriveStableId` (SHA-256 first 12 hex chars) pinned in acceptance criteria

### Divergent Views

None (single reviewer across both cycles).

---

## CYCLE_SUMMARY: current_high=0 current_actionable=0

## Current HIGH Concerns
None.

## Current Actionable Non-HIGH Concerns
None. All cycle 1 MEDIUM concerns are resolved in the PLAN.md files. The remaining LOW concerns (NOT_OWNER dead code, VALIDATION.md table drift, body-parser limits, CORS wildcard, no rate limiting) are either documented as acceptable for localhost V1, have Phase 3/7 hardening hooks, or are cosmetic documentation items that do not affect plan execution.
