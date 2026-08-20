---
phase: 02-api
reviewed: 2026-08-17T00:00:00Z
depth: standard
files_reviewed: 40
files_reviewed_list:
  - apps/api/src/app/app.module.ts
  - apps/api/src/app/auth/auth.controller.ts
  - apps/api/src/app/auth/auth.e2e-spec.ts
  - apps/api/src/app/auth/auth.guard.ts
  - apps/api/src/app/auth/auth.module.ts
  - apps/api/src/app/auth/auth.service.ts
  - apps/api/src/app/auth/dto/login.dto.ts
  - apps/api/src/app/auth/dto/refresh.dto.ts
  - apps/api/src/app/auth/dto/register.dto.ts
  - apps/api/src/app/auth/password-hasher.spec.ts
  - apps/api/src/app/auth/password-hasher.ts
  - apps/api/src/app/common/errors/error-codes.ts
  - apps/api/src/app/common/validation-pipe.ts
  - apps/api/src/app/fit/dto/evaluate.dto.ts
  - apps/api/src/app/fit/dto/product-meta.dto.ts
  - apps/api/src/app/fit/dto/structured-size-row.dto.ts
  - apps/api/src/app/fit/fit.controller.ts
  - apps/api/src/app/fit/fit.e2e-spec.ts
  - apps/api/src/app/fit/fit.module.ts
  - apps/api/src/app/fit/fit.service.ts
  - apps/api/src/app/fit-profiles/dto/create-profile.dto.ts
  - apps/api/src/app/fit-profiles/dto/inline-profile.dto.ts
  - apps/api/src/app/fit-profiles/dto/update-profile.dto.ts
  - apps/api/src/app/fit-profiles/fit-profiles.controller.ts
  - apps/api/src/app/fit-profiles/fit-profiles.e2e-spec.ts
  - apps/api/src/app/fit-profiles/fit-profiles.module.ts
  - apps/api/src/app/fit-profiles/fit-profiles.service.ts
  - apps/api/src/app/health/health.controller.ts
  - apps/api/src/app/health/health.e2e-spec.ts
  - apps/api/src/main.ts
  - apps/api/tsconfig.app.json
  - apps/api/vitest.config.mts
  - apps/api/webpack.config.js
  - docker/docker-compose.test.yml
  - docker/postgres-init/01-create-test-db.sql
  - packages/db/prisma/migrations/20260815173743_init/migration.sql
  - packages/db/prisma/migrations/migration_lock.toml
  - packages/db/src/index.ts
  - packages/db/src/lib/prisma.module.ts
  - packages/db/vitest.config.mts
findings:
  critical: 0
  warning: 4
  info: 2
  total: 6
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-08-17T00:00:00Z
**Depth:** standard
**Files Reviewed:** 40
**Status:** issues_found

## Summary

Phase 02 implements the NestJS API with authentication (register/login/refresh), fit-profile CRUD, and the stateless fit-evaluate endpoint. The implementation is well-structured with strong security fundamentals: fail-closed global auth guard, argon2id password hashing, email normalization, enumeration-resistant login, separate access/refresh JWT secrets, XOR-constrained evaluate DTO, and per-user ownership scoping via `findFirst({ id, userId })`.

Four warnings were identified — all relate to production-hardening gaps (unconditional source maps, hardcoded CORS origins) and edge-case robustness in the fit-profiles service (empty PATCH body, TOCTOU race on concurrent delete). No critical/blocker issues were found. The codebase has clearly benefited from a prior review pass (5 WR-fix commits visible in history).

## Warnings

### WR-01: Production source maps leak full API source code

**File:** `apps/api/webpack.config.js:36`
**Issue:** `sourceMap: true` is set unconditionally in the `NxAppWebpackPlugin` config. In a production build, `.map` files are emitted alongside the bundled JS, allowing anyone to reconstruct the full TypeScript source — including internal comments, variable names, business logic, and any inline documentation. This is a significant information-disclosure risk for a deployed API.
**Fix:**
```js
// webpack.config.js — gate source maps on non-production
plugins: [
  new NxAppWebpackPlugin({
    // ...
    sourceMap: process.env.NODE_ENV !== 'production',
    // ...
  })
],
```

---

### WR-02: Hardcoded localhost CORS origins accepted in production

**File:** `apps/api/src/main.ts:7-9`
**Issue:** The CORS allow-list is hardcoded to `http://localhost:3000` and `http://127.0.0.1:3000`. In a production deployment (`NODE_ENV=production`), these origins are still accepted. This means:
1. A malicious page running on a developer's `localhost:3000` could make credentialed cross-origin requests to the production API.
2. The actual production frontend origin is not in the allow-list, so it would be blocked by CORS.

The `chrome-extension://` branch was already correctly gated to non-production (commit `be1ca00`), but the localhost origins need the same treatment.
**Fix:**
```ts
function corsOrigins() {
  const isDev = process.env.NODE_ENV !== 'production';
  const allowed = new Set(
    isDev
      ? ['http://localhost:3000', 'http://127.0.0.1:3000']
      : (process.env.CORS_ALLOWED_ORIGINS ?? '').split(',').filter(Boolean),
  );
  return (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin || (isDev && origin.startsWith('chrome-extension://')) || allowed.has(origin)) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  };
}
```

---

### WR-03: Empty PATCH body causes unhandled Prisma error → 500

**File:** `apps/api/src/app/fit-profiles/fit-profiles.service.ts:54-68`
**Issue:** `UpdateProfileDto` extends `PartialType(CreateProfileDto)`, making every field optional. A PATCH request with body `{}` passes DTO validation (no unknown fields, all fields optional). The conditional-spread logic then produces `data = {}`. Prisma's `update({ where: { id }, data: {} })` throws a `PrismaClientValidationError` because at least one field is required. Since this is not an `HttpException`, the `AllExceptionsFilter` maps it to a 500 Internal Server Error.

An empty PATCH should either be rejected at the DTO boundary (422) or treated as a no-op (200 with the existing profile).
**Fix:**
```ts
async update(id: string, userId: string, dto: UpdateProfileDto) {
  const existing = await this.getOwnedProfile(id, userId);

  const data: Record<string, unknown> = {};
  if (dto.name !== undefined) data.name = dto.name;
  if (dto.garmentCategory !== undefined) data.garmentCategory = dto.garmentCategory;
  if (dto.preferredFit !== undefined) data.preferredFit = dto.preferredFit;
  if (dto.unit !== undefined) data.unit = dto.unit;
  if (dto.requirements !== undefined) {
    const unit = (dto.unit ?? existing.unit) as 'cm' | 'in';
    data.requirements = this.canonicalizeForStorage(unit, dto.requirements);
  }

  // No-op: nothing to update — return the existing profile unchanged.
  if (Object.keys(data).length === 0) return existing;

  return this.prisma.fitProfile.update({ where: { id }, data });
}
```

---

### WR-04: TOCTOU race between ownership check and mutation → 500 on concurrent delete

**File:** `apps/api/src/app/fit-profiles/fit-profiles.service.ts:54-73`
**Issue:** Both `update()` and `remove()` call `getOwnedProfile()` (which does `findFirst({ id, userId })`) and then perform a separate `prisma.fitProfile.update()` / `prisma.fitProfile.delete()` using only `where: { id }` — without the `userId` constraint. If a concurrent DELETE removes the profile between the ownership check and the mutation, Prisma throws `P2025` (record not found). This is not an `HttpException`, so it surfaces as a 500 instead of a 404.

While the race window is narrow, it is exploitable by a user who sends a PATCH and DELETE for the same profile simultaneously from two tabs.
**Fix:**
```ts
// Option A: Include userId in the mutation's where clause and catch P2025
async update(id: string, userId: string, dto: UpdateProfileDto) {
  // ... build data as above ...
  try {
    return await this.prisma.fitProfile.update({
      where: { id, userId },  // ownership enforced atomically
      data,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw new NotFoundException({ code: ErrorCodes.PROFILE_NOT_FOUND });
    }
    throw error;
  }
}

// Option B (simpler): wrap the existing two-step pattern in a try/catch for P2025.
```

## Info

### IN-01: Misleading comment about argon2 input bound

**File:** `apps/api/src/app/auth/dto/register.dto.ts:9`
**Issue:** The comment `// argon2 input bound (research Security V5)` implies argon2 has a 72-byte input limit. Argon2 does not — that limit belongs to bcrypt (which truncates at 72 bytes). The `@MaxLength(72)` constraint is still a reasonable DoS-prevention measure (very long passwords increase hashing time), but the comment attributes the wrong rationale.
**Fix:** Update comment to: `// DoS bound: limits argon2 hashing time for adversarial long passwords`

---

### IN-02: Refresh token rotation without server-side revocation

**File:** `apps/api/src/app/auth/auth.service.ts:87-88`
**Issue:** The `refresh()` method issues a new token pair on each call but does not invalidate the old refresh token. A stolen refresh token remains usable for its full 7-day TTL. The code acknowledges this limitation in a comment ("no server-side storage/revocation in Phase 2"), so this is noted for future phases rather than flagged as a current defect.
**Fix:** Track issued `jti` values in a short-lived allow-list (e.g., Redis SET with 7-day TTL) and reject replayed `jti` values on the refresh endpoint. Defer to Phase 3+ as documented.

---

_Reviewed: 2026-08-17T00:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
