---
phase: 02-api
fixed_at: 2026-08-17T09:55:36Z
review_path: .planning/phases/02-api/02-REVIEW.md
iteration: 1
findings_in_scope: 5
fixed: 5
skipped: 0
status: all_fixed
---

# Phase 02: Code Review Fix Report

**Fixed at:** 2026-08-17T09:55:36Z
**Source review:** .planning/phases/02-api/02-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 5
- Fixed: 5
- Skipped: 0

## Fixed Issues

### WR-01: REFRESH_TOKEN_SECRET read from process.env without fail-fast validation

**Files modified:** `apps/api/src/app/auth/auth.service.ts`
**Commit:** 87188a0
**Applied fix:** Injected `ConfigService` into `AuthService` constructor and replaced both `process.env.REFRESH_TOKEN_SECRET` references (in `refresh()` and `signTokens()`) with `this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET')`. This ensures the application fails fast at startup if the env var is missing, preventing silent fallback to the JWT secret.

### WR-02: TOCTOU race in register allows 500 instead of 409

**Files modified:** `apps/api/src/app/auth/auth.service.ts`, `packages/db/src/index.ts`
**Commit:** 2c7bfe9
**Applied fix:** Removed the non-atomic `findUnique` check before `create` in the `register()` method. Instead, the method now attempts the `create` directly and catches Prisma `P2002` (unique constraint violation) errors, converting them to a proper `ConflictException` with `EMAIL_TAKEN`. Also exported `Prisma` namespace from `@fit/db` to enable error type checking without importing from `@prisma/client` directly (respecting project convention).

### WR-03: Non-null assertions on req.user!.sub are fragile

**Files modified:** `apps/api/src/app/fit-profiles/fit-profiles.controller.ts`
**Commit:** 55bee23
**Applied fix:** Replaced all 5 instances of `req.user!.sub` with a private `requireUserId(req)` helper method that performs a runtime check (`if (!req.user?.sub) throw new UnauthorizedException()`). This eliminates the fragile non-null assertions while keeping the code DRY. If guard metadata is accidentally changed, the controller now returns a proper 401 instead of crashing with a TypeError.

### WR-04: process.env.DATABASE_URL! non-null assertion hides missing env var

**Files modified:** `packages/db/src/lib/prisma.service.ts`
**Commit:** a38455d
**Applied fix:** Replaced `process.env.DATABASE_URL!` with an explicit check that throws `new Error('DATABASE_URL environment variable is required')` if the variable is missing. This provides a clear, actionable error message instead of a cryptic runtime crash.

### WR-05: CORS allows all chrome-extension:// origins

**Files modified:** `apps/api/src/main.ts`
**Commit:** be1ca00
**Applied fix:** Gated the `chrome-extension://` origin allowance behind a `NODE_ENV !== 'production'` check. In development, Chrome extensions can still communicate with the API. In production, only same-origin requests and explicitly allowed localhost origins are permitted, preventing malicious extensions from making authenticated requests.

## Skipped Issues

None — all in-scope findings were fixed.

---

_Fixed: 2026-08-17T09:55:36Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
