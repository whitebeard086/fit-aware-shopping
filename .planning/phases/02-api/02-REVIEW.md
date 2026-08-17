---
phase: 02-api
reviewed: 2026-08-17T12:00:00Z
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
  warning: 5
  info: 2
  total: 7
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-08-17T12:00:00Z
**Depth:** standard
**Files Reviewed:** 40
**Status:** issues_found

## Summary

The Phase 02 API implementation demonstrates solid security practices: argon2id password hashing, fail-closed authentication guard, ownership-scoped profile access, and proper input validation. The code is well-structured with clear separation of concerns and comprehensive e2e tests.

However, several robustness and security concerns were identified:

1. **Inconsistent secret loading**: `JWT_SECRET` uses `ConfigService.getOrThrow()` (fails fast) while `REFRESH_TOKEN_SECRET` reads directly from `process.env` (silently returns undefined). If the refresh token secret is missing, the system silently falls back to using the JWT secret for both token types, weakening the security boundary.

2. **TOCTOU race in registration**: The check-then-create pattern for email uniqueness is not atomic. Concurrent registrations with the same email could cause a database constraint violation (500) instead of a proper 409 response.

3. **Fragile non-null assertions**: Controllers use `req.user!.sub` with non-null assertions. While the AuthGuard guarantees `request.user` is set, if guard metadata is accidentally changed, the controller would crash with a TypeError.

4. **Unclear startup failure**: `process.env.DATABASE_URL!` uses a non-null assertion that hides the actual error if the env var is missing.

5. **Overly permissive CORS**: The CORS configuration allows all `chrome-extension://` origins, which could be exploited by malicious extensions.

## Warnings

### WR-01: REFRESH_TOKEN_SECRET read from process.env without fail-fast validation

**File:** `apps/api/src/app/auth/auth.service.ts:74, 96`
**Issue:** 
The `JWT_SECRET` is loaded via `ConfigService.getOrThrow('JWT_SECRET')` in `auth.module.ts:22`, which fails fast if the environment variable is missing. However, `REFRESH_TOKEN_SECRET` is read directly from `process.env.REFRESH_TOKEN_SECRET` in `auth.service.ts:74, 96`, which silently returns `undefined` if the variable is missing.

If `REFRESH_TOKEN_SECRET` is undefined:
- `@nestjs/jwt`'s `signAsync` and `verifyAsync` fall back to the module default secret (`JWT_SECRET`)
- Both access and refresh tokens are signed with the same secret
- The `AuthGuard` (which verifies access tokens) does not check the `tokenType` claim
- A refresh token (valid for 7 days) could be used as an access token, extending its effective lifetime

While the `refresh` endpoint checks `payload.tokenType !== 'refresh'` (line 80), preventing access tokens from being used as refresh tokens, the reverse is not prevented: refresh tokens can be used as access tokens if they share the same secret.

**Fix:**
```typescript
// In auth.service.ts, inject ConfigService and use getOrThrow:
constructor(
  private readonly prisma: PrismaService,
  private readonly jwtService: JwtService,
  private readonly configService: ConfigService,
  @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
) {}

async refresh(refreshToken: string) {
  let payload: RefreshPayload;
  try {
    payload = await this.jwtService.verifyAsync<RefreshPayload>(refreshToken, {
      secret: this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET'),
    });
  } catch {
    throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
  }
  // ...
}

private async signTokens(userId: string) {
  const accessToken = await this.jwtService.signAsync({
    sub: userId,
    jti: randomUUID(),
  });
  const refreshToken = await this.jwtService.signAsync(
    { sub: userId, tokenType: 'refresh', jti: randomUUID() },
    { 
      secret: this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET'), 
      expiresIn: '7d' 
    },
  );
  return { accessToken, refreshToken };
}
```

Alternatively, add a runtime check at module initialization to fail fast if `REFRESH_TOKEN_SECRET` is missing.

### WR-02: TOCTOU race in register allows 500 instead of 409

**File:** `apps/api/src/app/auth/auth.service.ts:35-46`
**Issue:**
The registration flow performs a `findUnique` check followed by a `create` operation. This is not atomic - two concurrent requests with the same email could both pass the `findUnique` check, then one would fail on the database unique constraint with a Prisma P2002 error. This error would bubble up as a 500 Internal Server Error instead of a proper 409 Conflict with `EMAIL_TAKEN`.

While the race window is small, it's a correctness issue that could occur under load or with automated registration attempts.

**Fix:**
```typescript
async register(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await this.passwordHasher.hash(password);
  
  try {
    const user = await this.prisma.user.create({
      data: { email: normalizedEmail, passwordHash },
    });
    return this.signTokens(user.id);
  } catch (error) {
    // Prisma P2002: Unique constraint violation
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException({
        code: ErrorCodes.EMAIL_TAKEN,
        message: 'Email already registered',
      });
    }
    throw error;
  }
}
```

This removes the `findUnique` check and relies on the database constraint, catching the specific error and converting it to the proper 409 response.

### WR-03: Non-null assertions on req.user!.sub are fragile

**File:** `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:23, 28, 33, 42, 49`
**Issue:**
The controller uses `req.user!.sub` with non-null assertions on every method. While the `AuthGuard` guarantees `request.user` is set for non-public routes, if a route is accidentally marked as `@Public()` or `@OptionalAuth()`, `req.user` would be undefined and `req.user!.sub` would throw a runtime TypeError.

This is a defensive coding issue - the code works correctly today, but is fragile to future changes in guard metadata.

**Fix:**
Option 1: Add a runtime check:
```typescript
@Get()
list(@Req() req: AuthenticatedRequest) {
  if (!req.user?.sub) {
    throw new UnauthorizedException();
  }
  return this.fitProfilesService.listForUser(req.user.sub);
}
```

Option 2: Create a custom decorator that extracts and validates the user:
```typescript
// Create a decorator like @CurrentUser() that throws if req.user is not set
@Get()
list(@CurrentUser() user: { sub: string }) {
  return this.fitProfilesService.listForUser(user.sub);
}
```

### WR-04: process.env.DATABASE_URL! non-null assertion hides missing env var

**File:** `packages/db/src/lib/prisma.service.ts:9`
**Issue:**
The `PrismaService` constructor uses `process.env.DATABASE_URL!` with a non-null assertion. If the environment variable is not set, `undefined` is passed to the `PrismaPg` adapter, causing a runtime crash with an unclear error message.

While this is a configuration error that should fail, the error message would be cryptic (e.g., "Cannot read properties of undefined" or a Prisma connection error) rather than a clear "DATABASE_URL is required" message.

**Fix:**
```typescript
constructor() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required');
  }
  super({
    adapter: new PrismaPg({ connectionString }),
  });
}
```

Alternatively, inject `ConfigService` and use `getOrThrow('DATABASE_URL')` for consistency with the JWT secret handling.

### WR-05: CORS allows all chrome-extension:// origins

**File:** `apps/api/src/main.ts:12`
**Issue:**
The CORS configuration allows any origin starting with `chrome-extension://`:
```typescript
if (!origin || origin.startsWith('chrome-extension://') || allowed.has(origin)) {
  cb(null, true);
}
```

This means any Chrome extension can make cross-origin requests to the API. A malicious extension could make authenticated requests on behalf of the user (using the user's cookies/tokens), potentially accessing or modifying their data.

While this is likely intended for development convenience (allowing a local Chrome extension to communicate with the API), it's a security concern in production.

**Fix:**
Option 1: Use an allowlist of specific extension IDs:
```typescript
const allowedExtensions = new Set([
  'chrome-extension://abcdefghijklmnopqrstuvwxyz123456',
  // Add specific extension IDs
]);

if (!origin || allowedExtensions.has(origin) || allowed.has(origin)) {
  cb(null, true);
}
```

Option 2: Disable the chrome-extension allowance in production:
```typescript
const isDev = process.env.NODE_ENV !== 'production';
if (!origin || (isDev && origin.startsWith('chrome-extension://')) || allowed.has(origin)) {
  cb(null, true);
}
```

## Info

### IN-01: IsXor constraint applied to product property instead of class-level

**File:** `apps/api/src/app/fit/dto/evaluate.dto.ts:87`
**Issue:**
The `@IsXor(['fitProfileId', 'profile'])` constraint is applied to the `product` property, but it validates the XOR relationship between `fitProfileId` and `profile` by inspecting `args.object` (the whole DTO). This works correctly but is unusual - class-level validation would be clearer.

The code comment explains that class-validator 0.15.1 doesn't support class-level `@Validate`, so this is a workaround. The constraint is functional and well-documented.

**Fix:**
No immediate fix needed. If class-validator adds class-level validation support in a future version, consider refactoring to:
```typescript
@IsXor(['fitProfileId', 'profile'])
export class EvaluateDto {
  // ...
}
```

### IN-02: Webpack assets reference to potentially non-existent directory

**File:** `apps/api/webpack.config.js:32`
**Issue:**
The webpack configuration includes `assets: ["./src/assets"]`, which references a directory that may not exist. If the directory doesn't exist, webpack logs a warning but doesn't fail the build.

**Fix:**
Remove the assets configuration if not needed:
```javascript
new NxAppWebpackPlugin({
  target: 'node',
  compiler: 'tsc',
  main: './src/main.ts',
  tsConfig: './tsconfig.app.json',
  // Remove assets line if not used
  optimization: false,
  // ...
})
```

Or create the directory if it's intended for future use.

---

_Reviewed: 2026-08-17T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
