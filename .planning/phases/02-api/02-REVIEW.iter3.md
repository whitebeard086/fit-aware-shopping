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
  warning: 1
  info: 3
  total: 4
status: issues_found
---

# Phase 2: Code Review Report

**Reviewed:** 2026-08-17T00:00:00Z  
**Depth:** standard  
**Files Reviewed:** 40  
**Status:** issues_found

## Summary

The Phase 2 API implementation demonstrates strong security practices and solid architectural decisions. Authentication uses argon2id for password hashing, JWT tokens are properly separated (access vs refresh with different secrets), and IDOR prevention is correctly implemented via ownership-scoped database queries. Input validation is comprehensive with DTO-level constraints, and the code follows NestJS best practices.

However, one warning-level issue was identified regarding inconsistent TypeScript import extensions that could cause build failures if the configuration changes. Three info-level findings relate to type safety improvements and code style consistency.

## Warnings

### WR-01: Inconsistent TypeScript Import Extension

**File:** `packages/db/src/index.ts:14`  
**Issue:** The type-only export uses a `.ts` extension while all other imports in the same file use `.js` extensions. This inconsistency violates TypeScript ESM best practices and could cause build failures if `moduleResolution` changes from `"bundler"` to `"node16"` or `"nodenext"`.

```typescript
// Lines 11-13 use .js (correct)
export { PrismaModule } from './lib/prisma.module.js';
export { PrismaService } from './lib/prisma.service.js';
export { Prisma } from './generated/prisma/client.js';

// Line 14 uses .ts (inconsistent)
export type { User, FitProfile } from './generated/prisma/client.ts';
```

**Fix:**
```typescript
export type { User, FitProfile } from './generated/prisma/client.js';
```

**Rationale:** TypeScript's ESM resolution expects `.js` extensions in import paths, even for type-only imports. The compiler resolves `.js` to `.d.ts` for type information. Using `.ts` is non-standard and works only with `moduleResolution: "bundler"`.

## Info

### IN-01: Missing Runtime Type Validation for JWT Payload

**File:** `apps/api/src/app/auth/auth.service.ts:88`  
**Issue:** The `refresh` method passes `payload.sub` directly to `signTokens` without runtime validation. While legitimate refresh tokens always have a string `sub` (signed by the server), adding a type check would improve robustness against edge cases.

```typescript
// Line 88
return this.signTokens(payload.sub);
```

**Fix:**
```typescript
if (typeof payload.sub !== 'string') {
  throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
}
return this.signTokens(payload.sub);
```

**Rationale:** Defense-in-depth: validates assumptions at trust boundaries.

### IN-02: Non-Null Assertion After Type Guard

**File:** `apps/api/src/app/fit/fit.service.ts:50`  
**Issue:** The code uses a non-null assertion `userSub!` after checking `dto.fitProfileId && !userSub` on line 41. While safe in context (the check ensures `userSub` is defined when `fitProfileId` is present), non-null assertions are a code smell.

```typescript
// Line 50
await this.profilesService.getOwnedProfile(dto.fitProfileId, userSub!)
```

**Fix:**
```typescript
// Option 1: Use a type guard
if (dto.fitProfileId) {
  if (!userSub) {
    throw new UnauthorizedException({
      code: ErrorCodes.AUTH_REQUIRED,
      message: 'fitProfileId requires authentication',
    });
  }
  return this.toDomainProfile(
    await this.profilesService.getOwnedProfile(dto.fitProfileId, userSub)
  );
}
```

**Rationale:** Eliminates non-null assertions in favor of explicit type narrowing.

### IN-03: Case-Sensitive Bearer Scheme Check

**File:** `apps/api/src/app/auth/auth.guard.ts:71`  
**Issue:** The guard checks `type !== 'Bearer'` with exact case matching. RFC 3986 states that URI schemes are case-insensitive and should be normalized to lowercase. While most clients send `'Bearer'` (capitalized), a client sending `'bearer'` would be rejected.

```typescript
// Line 71
if (type !== 'Bearer' || !token) throw new UnauthorizedException();
```

**Fix:**
```typescript
if (type?.toLowerCase() !== 'bearer' || !token) throw new UnauthorizedException();
```

**Rationale:** RFC compliance and improved client compatibility. Note: This is low-priority since most clients use the capitalized form.

---

_Reviewed: 2026-08-17T00:00:00Z_  
_Reviewer: the agent (gsd-code-reviewer)_  
_Depth: standard_
