---
phase: 02-api
plan: 02
subsystem: auth
tags: [nestjs, jwt, argon2, auth-guard, prisma, e2e, vitest, supertest]

# Dependency graph
requires:
  - phase: 02-api
    provides: "plan 02-01: apps/api (Nest 11, globalPrefix v1, ValidationPipe 422, AllExceptionsFilter, CORS), packages/db (Prisma 7, PrismaService + PrismaPg, User+FitProfile schema, initial migration), compose test profile with fit_test on 5433, error-codes registry, health @Public wiring point"
provides:
  - "apps/api/src/app/auth/*: register/login/refresh endpoints returning { accessToken, refreshToken } per D-04/D-05, hand-rolled AuthGuard (docs pattern) + @Public() opt-out registered as APP_GUARD (fail-closed), argon2id hashing behind the PasswordHasher interface, refresh with separate REFRESH_TOKEN_SECRET + tokenType gate + simple rotation (D-05)"
  - "PrismaModule in packages/db: shared PrismaService scoping so any feature module (auth, fit-profiles, fit) can inject it"
  - "common/validation-pipe.ts: shared createValidationPipe() emitting the structured VALIDATION_FAILED error body, wired into main.ts + both e2e specs (parity invariant)"
  - "Structured error codes EMAIL_TAKEN (409) and INVALID_CREDENTIALS (401) now actually emitted by the service; A3 (argon2 win32-x64 prebuild) retired"
affects: [02-03, 02-04, 03-extension, 07-hardening]

# Tech tracking
tech-stack:
  added: [argon2 (verified native load), @nestjs/jwt (already dep, now exercised), dotenv-via-config (no new pkg)]
  patterns:
    - "Env-dependent module config via JwtModule.registerAsync + ConfigService - the factory runs at module-init time, AFTER ConfigModule.forRoot() loads .env; a plain register({ secret: process.env.X }) captures the env at module-evaluation time, which in the webpack bundle precedes forRoot()'s body (runtime smoke proved the 500)"
    - "Shared PrismaModule (provides + exports PrismaService) - canonical Nest scoping so feature modules can inject the single app-wide DB service"
    - "Shared createValidationPipe() used by main.ts AND e2e specs - byte-parity between tested surface and production"
    - "Hermetic test env: vitest test.env supplies JWT secrets because JwtModule reads env at import time and the repo-root .env is not loaded when the test cwd is apps/api"
    - "jti (randomUUID) per token - makes a rotated pair byte-different even within the same iat second (deterministic NEW-pair assertion)"
    - "Recursive no-passwordHash-field assertion over every register/login/refresh response body (T-02-03)"

key-files:
  created:
    - apps/api/src/app/auth/password-hasher.ts
    - apps/api/src/app/auth/auth.service.ts
    - apps/api/src/app/auth/auth.guard.ts
    - apps/api/src/app/auth/auth.module.ts
    - apps/api/src/app/auth/auth.controller.ts
    - apps/api/src/app/auth/dto/register.dto.ts
    - apps/api/src/app/auth/dto/login.dto.ts
    - apps/api/src/app/auth/dto/refresh.dto.ts
    - apps/api/src/app/auth/auth.e2e-spec.ts
    - apps/api/src/app/auth/password-hasher.spec.ts
    - apps/api/src/app/common/validation-pipe.ts
    - packages/db/src/lib/prisma.module.ts
  modified:
    - apps/api/src/app/app.module.ts (AuthModule + APP_GUARD + PrismaModule)
    - apps/api/src/app/health/health.controller.ts (@Public)
    - apps/api/src/app/health/health.e2e-spec.ts (shared pipe)
    - apps/api/src/main.ts (shared pipe)
    - apps/api/vitest.config.mts (test.env JWT secrets)
    - packages/db/src/index.ts (PrismaModule export)

key-decisions:
  - "argon2 (Argon2id) native prebuild loads on win32-x64 - A3 RETIRED, no bcryptjs fallback needed; PasswordHasher interface still keeps any future swap one-file"
  - "JwtModule.registerAsync + ConfigService instead of register({ secret: process.env.JWT_SECRET }): the webpack bundle evaluates module dependencies before AppModule's ConfigModule.forRoot() body, so register-time env capture was undefined -> runtime 500 'secretOrPrivateKey must have a value' (smoke-proven, then fixed and re-verified end-to-end at runtime)"
  - "Shared PrismaModule added to packages/db: AuthService could not resolve PrismaService (scoped to AppModule); PrismaModule (provides+exports) is the canonical Nest fix and gives 02-03/02-04 the same injection path"
  - "Shared createValidationPipe() in common/validation-pipe.ts: VALIDATION_FAILED existed in error-codes but was never emitted (no exceptionFactory); the shared pipe keeps main.ts and e2e specs byte-parity"
  - "jti claim on every token (randomUUID): access+refresh rotation must produce a byte-different pair; without it, login->refresh inside the same iat second yields identical JWTs and the plan's 'different accessToken' assertion is flaky"
  - "Test secrets via vitest test.env (not .env): JwtModule reads env at import time, before any spec code; repo-root .env is invisible when the test cwd is apps/api"
  - "Identical-401 assertion compares body.error payloads (not the full envelope): the AllExceptionsFilter adds a per-request timestamp, so byte-identical full bodies are impossible by design; the no-enumeration guarantee is the identical { code, message } error object"

patterns-established:
  - "registerAsync + ConfigService for any env-dependent module option in this webpack-bundled app (module-evaluation order is not source order)"
  - "PrismaModule import for feature-module DB access (auth now, fit-profiles/fit in 02-03/02-04)"
  - "Shared pipe factory imported by main.ts and every e2e spec - single source of truth for the validation contract"
  - "Run-scoped fixture emails + pre/post DB cleanup in e2e - no cross-run pollution of fit_test"

requirements-completed: [R006]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Register/login/refresh identity flow: POST /v1/auth/register 201 + token pair with argon2id hash stored (never plaintext, hash never returned), login 200 + pair, refresh 200 + NEW pair via separate REFRESH_TOKEN_SECRET with tokenType gate"
    requirement: R006
    verification:
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#register: 201 with a token pair and stores an argon2id hash (never the plaintext)"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#login: 200 with a fresh token pair for valid credentials"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#refresh: 200 with a NEW access+refresh pair (different accessToken)"
        status: pass
      - kind: other
        ref: "runtime smoke: node apps/api/dist/main.js -> register 201, login 200, refresh 200 (new pair), guarded route 401 without token"
        status: pass
    human_judgment: false
  - id: D2
    description: "Fail-closed AuthGuard + @Public() boundary: APP_GUARD rejects no/invalid/expired tokens with 401; register/login/refresh/health stay public via @Public(); request.user.sub set for guarded routes"
    requirement: R006
    verification:
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#protected route: 401 without a token, 200 with the valid access token"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#guarded route rejects garbage, expired, and missing tokens -> 401"
        status: pass
    human_judgment: false
  - id: D3
    description: "Auth hardening negative paths: duplicate email 409 EMAIL_TAKEN (case-insensitive), wrong-password vs unknown-email identical 401 INVALID_CREDENTIALS (no enumeration), malformed DTOs 422 VALIDATION_FAILED, refresh rejects access tokens and tokens without the refresh claim"
    requirement: R006
    verification:
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#duplicate email -> 409 EMAIL_TAKEN after lowercase normalization"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#wrong password and unknown email -> 401 with identical error bodies (no enumeration)"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#malformed register/login DTOs -> 422 VALIDATION_FAILED"
        status: pass
      - kind: e2e
        ref: "apps/api/src/app/auth/auth.e2e-spec.ts#refresh rejects access tokens and tokens without the refresh claim -> 401"
        status: pass
    human_judgment: false
  - id: D4
    description: "PasswordHasher contract: argon2id hashes differ from plaintext, verify round-trip, wrong password false, per-hash salt, malformed hash rejected; A3 (argon2 native build) retired by probe"
    requirement: R006
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/password-hasher.spec.ts#Argon2PasswordHasher"
        status: pass
      - kind: other
        ref: "pnpm exec node -e \"require('argon2')\" -> loads; hash sample $argon2id$v=19$... (win32-x64 prebuild present)"
        status: pass
    human_judgment: false

# Metrics
duration: 46min
completed: 2026-08-17
status: complete
---

# Phase 2 Plan 2: JWT Auth Summary

**Email+password JWT auth for R006: argon2id hashing behind a PasswordHasher interface, register/login/refresh endpoints returning access+refresh pairs (separate secrets + tokenType gate, simple rotation per D-05), a fail-closed hand-rolled AuthGuard with @Public() opt-out wired as APP_GUARD, and a shared validation pipe emitting structured VALIDATION_FAILED errors — proven by e2e against fit_test and by a runtime smoke of the webpack-built app**

## Performance

- **Duration:** 46 min
- **Started:** 2026-08-17T01:22:00Z
- **Completed:** 2026-08-17T02:07:34Z
- **Tasks:** 2 (both TDD: RED+GREEN each) + 2 gate-fix commits
- **Files modified:** 22 (12 created, 10 modified across 4 commits)

## Accomplishments
- **Identity slice proven end-to-end:** register 201 + token pair with an argon2id hash stored in Postgres (verified via Prisma read + argon2.verify, plaintext never stored), login 200, refresh 200 issuing a NEW pair via a separate REFRESH_TOKEN_SECRET, and a guarded route returning 401 without a token / 200 with one — all in the auth e2e against fit_test (Pitfall 8 respected: never the dev DB)
- **A3 retired:** argon2's node-gyp-build prebuild loads on win32-x64 (probe returned a `$argon2id$v=19$` hash) — Argon2PasswordHasher is the chosen implementation; the bcryptjs fallback stays pre-planned behind the PasswordHasher interface but was not needed
- **Fail-closed guard:** AuthGuard (docs pattern, no Passport) registered via APP_GUARD; register/login/refresh/health opt out with @Public(); no route can be left unguarded by omission — the boundary plan 02-03 (profile CRUD) consumes
- **Hardening pinned by tests:** duplicate email 409 EMAIL_TAKEN (case-insensitive), wrong-password vs unknown-email byte-identical `error` payloads (no enumeration, T-02-11), malformed DTOs 422 VALIDATION_FAILED, garbage/expired/missing tokens 401, access token replayed as refresh 401, refresh-secret token without the refresh claim 401 (T-02-04)
- **No hash leakage:** recursive no-passwordHash-field assertion over every register/login/refresh body (T-02-03); the User row never leaves the service
- **Runtime bug caught by smoke:** the webpack bundle evaluates module dependencies before AppModule's ConfigModule.forRoot() body, so `JwtModule.register({ secret: process.env.JWT_SECRET })` captured `undefined` -> register 500 "secretOrPrivateKey must have a value"; fixed with `JwtModule.registerAsync` + ConfigService and re-verified end-to-end at runtime
- **Shared PrismaModule** added to packages/db (provides+exports PrismaService) so feature modules can inject the DB service — 02-03/02-04 use the same path

## Task Commits

Each task was committed atomically (TDD: RED test commit then GREEN feat commit):

1. **Task 1 RED: register->login->refresh tracer e2e** - `d3ce921` (test) — failing spec: 404s because the routes don't exist yet
2. **Task 1 GREEN: JWT auth tracer + PasswordHasher + AuthGuard** - `97ddfa0` (feat) — implementation makes the tracer pass
3. **Task 2 RED: negative-path suite + password-hasher unit spec** - `b37c245` (test) — 422 VALIDATION_FAILED fails (pipe lacks exceptionFactory); the rest pin already-shipped Task 1 behavior by design
4. **Task 2 GREEN: shared validation pipe emits VALIDATION_FAILED** - `f18cc0e` (feat)
5. **Gate fix: strict typecheck + lint in service/DTOs** - `be7adc7` (fix)
6. **Gate fix: JWT secret via registerAsync + ConfigService** - `9268385` (fix) — runtime 500 root-caused and fixed

## Files Created/Modified

- `apps/api/src/app/auth/password-hasher.ts` - PasswordHasher interface + PASSWORD_HASHER DI token + Argon2PasswordHasher (argon2id)
- `apps/api/src/app/auth/auth.service.ts` - register (409 EMAIL_TAKEN), login (identical 401 for unknown/wrong), refresh (separate secret + tokenType gate, simple rotation), signTokens with jti
- `apps/api/src/app/auth/auth.guard.ts` - AuthGuard (JwtService.verifyAsync + Reflector + @Public) — docs pattern, fail-closed
- `apps/api/src/app/auth/auth.module.ts` - PrismaModule + JwtModule.registerAsync({ global, inject ConfigService, secret: getOrThrow('JWT_SECRET'), 15m })
- `apps/api/src/app/auth/auth.controller.ts` - @Controller('auth') (single segment; global prefix supplies v1) with @Public() register/login/refresh
- `apps/api/src/app/auth/dto/{register,login,refresh}.dto.ts` - class DTOs: @IsEmail, @MinLength(8)/@MaxLength(72) password, refreshToken @IsString @IsNotEmpty
- `apps/api/src/app/auth/auth.e2e-spec.ts` - full auth e2e (happy path + negative suite) against fit_test with run-scoped fixtures + pre/post cleanup
- `apps/api/src/app/auth/password-hasher.spec.ts` - hashing contract unit spec (round-trip, wrong pw, salt, malformed reject)
- `apps/api/src/app/common/validation-pipe.ts` - createValidationPipe(): whitelist/forbidNonWhitelisted/transform + 422 exceptionFactory -> { code: VALIDATION_FAILED, message[] }
- `packages/db/src/lib/prisma.module.ts` - PrismaModule (provides + exports PrismaService)
- `apps/api/src/app/app.module.ts` - imports ConfigModule.forRoot + PrismaModule + AuthModule; APP_GUARD AuthGuard provider
- `apps/api/src/app/health/health.controller.ts` - @Public() on GET /v1/health
- `apps/api/src/main.ts` - uses shared createValidationPipe()
- `apps/api/vitest.config.mts` - test.env JWT secrets (>=32 bytes, HS256)
- `packages/db/src/index.ts` - PrismaModule export
- `apps/api/src/app/health/health.e2e-spec.ts` - swapped to shared pipe (parity)
- `apps/api/src/app/common/errors/error-codes.ts` - no change needed: EMAIL_TAKEN + INVALID_CREDENTIALS were already present from 02-01's scaffold (plan said "extend" — already done)

## Decisions Made

See key-decisions frontmatter. Highlights: A3 retired (argon2 prebuild works); registerAsync+ConfigService for the JWT secret (webpack module-evaluation order is not source order — smoke-proven failure); shared PrismaModule for DI scoping; shared createValidationPipe() for main.ts/e2e parity; jti per token for deterministic rotation; test secrets via vitest test.env; identical-401 assertion on the error payload (the filter's per-request timestamp makes full-body byte-equality impossible by design).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Double-prefix controller paths in the plan text**
- **Found during:** Task 1 (auth controller + dummy protected route)
- **Issue:** The plan's action text specifies `@Controller('v1/auth')` and `@Controller('v1/test-protected')`, but 02-01 established `setGlobalPrefix('v1')` (health is `@Controller('health')` — the 02-01 double-prefix fix). As written, the effective routes would be `/v1/v1/auth/*` and the e2e asserting `/v1/auth/*` would 404.
- **Fix:** `@Controller('auth')` and `@Controller('test-protected')` — single-segment controllers; the global prefix supplies v1 (same pattern as health).
- **Files modified:** auth.controller.ts, auth.e2e-spec.ts
- **Verification:** e2e + runtime smoke hit `/v1/auth/register` etc. with 201/200
- **Committed in:** 97ddfa0 (Task 1 GREEN)

**2. [Rule 3 - Blocking] AuthService cannot resolve PrismaService**
- **Found during:** Task 1 (first GREEN test run)
- **Issue:** `AuthService` is declared in AuthModule; `PrismaService` was a bare provider of AppModule — Nest DI failed with "Nest can't resolve dependencies of the AuthService (?, JwtService, Symbol(PASSWORD_HASHER))".
- **Fix:** New `PrismaModule` in packages/db (providers + exports PrismaService), imported by both AppModule and AuthModule — the canonical Nest pattern for sharing a provider across feature modules; also gives 02-03/02-04 the same injection path.
- **Files modified:** packages/db/src/lib/prisma.module.ts (new), packages/db/src/index.ts, app.module.ts, auth.module.ts
- **Verification:** full suite green
- **Committed in:** 97ddfa0 (Task 1 GREEN)

**3. [Rule 3 - Blocking] Runtime 500: JWT secret captured before env load in the webpack bundle**
- **Found during:** post-Task-2 runtime smoke (node apps/api/dist/main.js)
- **Issue:** `JwtModule.register({ secret: process.env.JWT_SECRET })` evaluates when auth.module.ts is imported — in the webpack bundle, module dependencies evaluate BEFORE AppModule's `ConfigModule.forRoot()` body runs, so the secret was captured as `undefined` (env loads moments later, but the options object is frozen at registration). Register returned 500 "secretOrPrivateKey must have a value" (root-caused by temporarily instrumenting the filter; e2e did not catch it because test.env sets the secrets before import).
- **Fix:** `JwtModule.registerAsync({ global: true, inject: [ConfigService], useFactory: (c) => ({ secret: c.getOrThrow('JWT_SECRET'), signOptions: { expiresIn: '15m' } }) })` — the factory runs at module-init time, after forRoot() loaded .env; fail-fast via getOrThrow.
- **Files modified:** auth.module.ts
- **Verification:** runtime smoke re-run: register 201, login 200, refresh 200 (new pair), guarded 401 — plus full `pnpm run check` green
- **Committed in:** 9268385

**4. [Rule 2 - Missing Critical] VALIDATION_FAILED existed but was never emitted**
- **Found during:** Task 2 (422 test RED)
- **Issue:** `error-codes.ts` shipped VALIDATION_FAILED in 02-01, but the ValidationPipe in main.ts had no exceptionFactory — malformed DTOs returned `error: 'Unprocessable Entity'` instead of the structured `{ code: VALIDATION_FAILED, message[] }` the plan's Behavior 3 requires.
- **Fix:** New `common/validation-pipe.ts` `createValidationPipe()` (whitelist + forbidNonWhitelisted + transform + 422 exceptionFactory), used by main.ts AND both e2e specs — the shared factory also guarantees the tested surface stays byte-parity with production (02-01 parity invariant).
- **Files modified:** common/validation-pipe.ts (new), main.ts, health.e2e-spec.ts, auth.e2e-spec.ts
- **Verification:** 422 VALIDATION_FAILED e2e passes; health e2e unaffected
- **Committed in:** f18cc0e (Task 2 GREEN)

**5. [Rule 1 - Bug] Flaky "different accessToken" assertion (same-iat collision)**
- **Found during:** Task 1 (refresh test design)
- **Issue:** Access tokens carry only `{ sub }` + auto iat (second precision); login->refresh executed within the same second yields byte-identical access tokens, making the plan's "NEW access+refresh pair (different accessToken)" assertion flaky.
- **Fix:** `jti: randomUUID()` on both access and refresh payloads — every issued token is unique, so a rotated pair is always byte-different (also strengthens T-02-04 token uniqueness).
- **Files modified:** auth.service.ts
- **Verification:** refresh test deterministically green across runs
- **Committed in:** 97ddfa0 (Task 1 GREEN)

**6. [Rule 3 - Blocking] Workspace gate errors: TS2564/TS1272 + no-useless-assignment**
- **Found during:** first `pnpm run check` after Task 2
- **Issue:** (a) DTO class properties lacked definite-assignment assertions under strict mode (TS2564); (b) `PasswordHasher` used as a type in the decorated AuthService signature must be `import type` under isolatedModules + emitDecoratorMetadata (TS1272); (c) the catch-block `valid = false` re-assignment was flagged no-useless-assignment.
- **Fix:** `!` assertions on DTO props (canonical NestJS DTO style), split `import type { PasswordHasher }`, removed the redundant catch assignment (comment documents the intent).
- **Files modified:** dto/{register,login,refresh}.dto.ts, auth.service.ts
- **Verification:** `pnpm run check` green (typecheck/build/test/lint, 5 projects)
- **Committed in:** be7adc7

---

**Total deviations:** 6 auto-fixed (3 bugs, 3 blocking/missing-critical)
**Impact on plan:** All fixes were correctness/operability requirements for the identity boundary — no scope creep. The plan's routes, error codes, hashing contract, and guard semantics are unchanged; the deviations are wiring and runtime-correctness fixes the plan's text could not foresee (bundling order, DI scoping, strict-mode gates).

## Issues Encountered
- **Webpack module-evaluation order vs env loading (resolved, see deviation 3):** the deepest issue of the plan — invisible to the e2e (test env is set before import), caught only by a runtime smoke of the built app. Resolution: registerAsync + ConfigService (init-time config, after env load).
- **PowerShell + docker exec psql quoting** (resolved): cleaned 4 smoke-test rows from the dev DB via piped SQL file; no data loss.

## User Setup Required
None — no external service configuration required. Docker Compose must be running (R013) as before: dev `docker compose -f docker/docker-compose.yml up -d postgres`, test `docker compose -f docker/docker-compose.yml -f docker/docker-compose.test.yml --profile test up -d postgres-test`. `.env` already supplies DATABASE_URL (5434 this session), JWT_SECRET (32B), REFRESH_TOKEN_SECRET.

## Next Phase Readiness
- **Plan 02-03 (fit-profiles CRUD):** consumes the AuthGuard + @Public() boundary directly — profile routes get no decorator (guarded by default); ownership enforcement via `request.user.sub` + Prisma `where: { id, userId }`; PrismaModule import path ready. NOTE: `@OptionalAuth()` for evaluate (02-04) is an AuthGuard extension, not @Public() (checker finding from RESEARCH R006).
- **Plan 02-04 (evaluate):** extends AuthGuard with the OptionalAuth branch; auth surface (register/login/refresh) already proven.
- **Phase 7 hardening hooks documented but NOT built:** refreshTokenVersion int on User (refresh rotation/revocation), rate limiting (R012), ASVS V2/V3/V6 review via /gsd-secure-phase.
- Tracer feedback gate: verified end-to-end (e2e + runtime smoke) before expansion — expanded per plan.

---
*Phase: 02-api*
*Completed: 2026-08-17*

## Self-Check: PASSED

- `apps/api/src/app/auth/auth.e2e-spec.ts` — FOUND
- `apps/api/src/app/auth/password-hasher.spec.ts` — FOUND
- `apps/api/src/app/auth/password-hasher.ts` — FOUND
- `apps/api/src/app/common/validation-pipe.ts` — FOUND
- `packages/db/src/lib/prisma.module.ts` — FOUND
- Commit `d3ce921` (Task 1 RED) — FOUND in git log
- Commit `97ddfa0` (Task 1 GREEN) — FOUND in git log
- Commit `b37c245` (Task 2 RED) — FOUND in git log
- Commit `f18cc0e` (Task 2 GREEN) — FOUND in git log
- Commit `be7adc7` (gate fix) — FOUND in git log
- Commit `9268385` (gate fix) — FOUND in git log