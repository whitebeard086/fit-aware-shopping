---
phase: 02-api
fixed_at: 2026-08-17T00:00:00Z
review_path: .planning/phases/02-api/02-REVIEW.md
iteration: 3
findings_in_scope: 4
fixed: 4
skipped: 0
status: all_fixed
---

# Phase 02: Code Review Fix Report

**Fixed at:** 2026-08-17T00:00:00Z
**Source review:** .planning/phases/02-api/02-REVIEW.md
**Iteration:** 3

**Summary:**
- Findings in scope: 4
- Fixed: 4
- Skipped: 0

## Fixed Issues

### WR-01: Production source maps leak full API source code

**Files modified:** `apps/api/webpack.config.js`
**Commit:** f8dd810
**Applied fix:** Changed `sourceMap: true` to `sourceMap: process.env.NODE_ENV !== 'production'` so source maps are only emitted in non-production builds, preventing full TypeScript source disclosure in deployed environments.

### WR-02: Hardcoded localhost CORS origins accepted in production

**Files modified:** `apps/api/src/main.ts`
**Commit:** 24ef236
**Applied fix:** Gated localhost origins (`http://localhost:3000`, `http://127.0.0.1:3000`) to non-production only. In production, CORS origins are read from the `CORS_ALLOWED_ORIGINS` environment variable (comma-separated). The `chrome-extension://` dev-only branch remains unchanged.

### WR-03: Empty PATCH body causes unhandled Prisma error -> 500

**Files modified:** `apps/api/src/app/fit-profiles/fit-profiles.service.ts`
**Commit:** fa93d68
**Applied fix:** Replaced the conditional-spread `data` object with explicit `undefined` checks per field. Added a no-op guard: when `Object.keys(data).length === 0`, the existing profile is returned unchanged instead of passing an empty `data` object to Prisma (which would throw `PrismaClientValidationError` -> 500).

### WR-04: TOCTOU race between ownership check and mutation -> 500 on concurrent delete

**Files modified:** `apps/api/src/app/fit-profiles/fit-profiles.service.ts`
**Commit:** f31f6ed
**Applied fix:** Added `userId` to the `where` clause in both `update()` and `remove()` mutations, enforcing ownership atomically at the database level. Wrapped both mutations in try/catch for `PrismaClientKnownRequestError` with code `P2025` (record not found), converting it to a `NotFoundException` with `PROFILE_NOT_FOUND` error code (404 instead of 500). Also added `Prisma` import from `@fit/db`.

## Skipped Issues

None -- all in-scope findings were fixed.

---

_Fixed: 2026-08-17T00:00:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 3_
