---
phase: 02-api
plan: 01
subsystem: infra
tags: [nestjs, prisma, docker-compose, postgres, vitest, supertest, nx, migration]

# Dependency graph
requires:
  - phase: 01-domain-foundation
    provides: "scope:pure packages @fit/types (ENGINE_VERSION), @fit/measurements, @fit/fit-engine with tsconfig paths + @fit/source exports"
provides:
  - "apps/api: NestJS 11 app (scope:app) with globalPrefix v1, ValidationPipe (whitelist+forbidNonWhitelisted+transform+422), AllExceptionsFilter, CORS callback, /v1/health tracer"
  - "packages/db: Prisma 7 library (scope:infra) with prisma-client generator, prisma.config.ts, PrismaService + PrismaPg driver adapter, User+FitProfile schema"
  - "Initial committed SQL migration (20260815173743_init) under packages/db/prisma/migrations"
  - "Docker Compose runtime (R013): postgres:17-alpine + api service with healthchecks and depends_on service_healthy; test profile with fit_test on 5433"
  - "health.e2e-spec.ts: supertest e2e against fit_test via nx test api"
  - "Module-boundary gate extended with scope:infra; negative probe proven (infra import in scope:pure fails lint)"
affects: [02-02, 02-03, 02-04, 03-extension, 05, 06]

# Tech tracking
tech-stack:
  added: [@nestjs/*, @nx/nest, @nx/webpack, @prisma/client, @prisma/adapter-pg, prisma, pg, supertest, vitest, webpack-node-externals]
  patterns:
    - "Prisma 7 pipeline: prisma-client generator -> src/generated (gitignored), prisma.config.ts with env('DATABASE_URL'), mandatory driver adapter (PrismaPg) in PrismaService"
    - "Tracer slice: HTTP -> Nest DI -> @fit/* import -> PrismaService -> Postgres SELECT 1, proven end-to-end before expansion"
    - "Compose test profile: profiles:['test'] postgres on 5433 with fit_test + init SQL; migrations via prisma migrate deploy (no Testcontainers)"
    - "Webpack externalization: webpack-node-externals allowlist /^@fit\// bundles workspace TS, externalizes node_modules (fixes pg 'class extends Pool' CJS interop)"
    - "Vitest e2e: *.e2e-spec.ts include glob + supertest against Test.createTestingModule with parity prefix/pipe/filter"

key-files:
  created:
    - packages/db/prisma/migrations/20260815173743_init/migration.sql
    - packages/db/prisma/migrations/migration_lock.toml
    - docker/docker-compose.test.yml
    - docker/postgres-init/01-create-test-db.sql
    - apps/api/src/app/health/health.e2e-spec.ts
  modified:
    - apps/api/src/app/health/health.controller.ts (route -> 'health'; global prefix supplies v1)
    - apps/api/src/main.ts (HttpAdapterHost style)
    - apps/api/vitest.config.mts (import.meta.dirname, e2e-spec glob, corrected alias paths)
    - apps/api/webpack.config.js (nodeExternals + @fit/* allowlist)
    - docker/api/Dockerfile (copy apps/api/dist, CMD entry)
    - apps/api/tsconfig.app.json (module preserve + bundler resolution)
    - packages/db/tsconfig.lib.json + tsconfig.spec.json (decorator metadata)
    - packages/db/vitest.config.mts (import.meta.dirname)
    - pnpm-workspace.yaml (shamefullyHoist: true)

key-decisions:
  - "Port deviation (Option B): solveit-postgres holds host 5432, so fit's dev DB runs on 5434 and test DB on 5433 this session; committed files stay canonical at 5432, only the gitignored local .env uses 5434"
  - "Health controller route is 'health' with globalPrefix 'v1' (single prefix) — avoids the double-prefix /v1/v1/health bug"
  - "Webpack externalizes node_modules but bundles @fit/* workspace TS — the Dockerfile runtime copies only webpack dist + generated prisma client"
  - "Vitest 4 native config loader: import.meta.dirname replaces __dirname across api/db configs"

patterns-established:
  - "Tracer-first expansion: thinnest end-to-end slice through every layer of a phase BEFORE CRUD/auth/evaluate layers are added"
  - "Migrate-deploy path: `prisma migrate dev --name init` for dev, `prisma migrate deploy` for the test profile (never db push)"
  - "E2e parity: spec re-applies global prefix/pipe/filter so the tested surface matches main.ts"

requirements-completed: [R001, R006, R013]

coverage:
  - id: D1
    description: "GET /v1/health returns 200 { status:'ok', db:'up', engineVersion } proving HTTP -> Nest DI -> @fit/types import -> PrismaService (PrismaPg) -> Postgres SELECT 1 (ROADMAP SC5)"
    requirement: R013
    verification:
      - kind: e2e
        ref: "apps/api/src/app/health/health.e2e-spec.ts#GET /v1/health returns 200 with status ok, db up, and the engine version"
        status: pass
      - kind: other
        ref: "runtime smoke: node apps/api/dist/main.js + Invoke-RestMethod http://localhost:3000/v1/health -> HEALTH OK status=ok db=up engine=1.0.0"
        status: pass
    human_judgment: false
  - id: D2
    description: "apps/api (Nest 11, v1 prefix, Vitest, decorator flags) and packages/db (Prisma 7 prisma-client generator, prisma.config.ts, driver adapter) build green — retires assumptions A1 (TS6 alias x Nest 11) and A2 (Prisma 7 generated client under nodenext/composite)"
    requirement: R001
    verification:
      - kind: other
        ref: "nx run api:build (webpack compiled successfully) within pnpm run check"
        status: pass
      - kind: other
        ref: "nx run db:prisma-generate -> Generated Prisma Client (7.9.1)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Initial committed migration via prisma migrate dev --name init (not db push); reproducible for owner's local DB and compose; migrate status clean with no drift"
    requirement: R013
    verification:
      - kind: other
        ref: "prisma migrate status with DATABASE_URL=...:5434/fit -> 'Database schema is up to date!'"
        status: pass
      - kind: other
        ref: "prisma migrate deploy with DATABASE_URL=...:5433/fit_test -> 'No pending migrations to apply'"
        status: pass
    human_judgment: false
  - id: D4
    description: "Module-boundary gate extends with scope:infra: nx lint api db passes AND negative probe (temporary @prisma/client import inside scope:pure types) fails lint — NestJS/Prisma stay out of pure packages (R006 by construction)"
    requirement: R006
    verification:
      - kind: other
        ref: "negative probe: added import to packages/types/src/index.ts -> nx lint types exit 1 with '@nx/enforce-module-boundaries: A project tagged with scope:pure is not allowed to import @prisma/client'; reverted"
        status: pass
    human_judgment: false
  - id: D5
    description: "Docker Compose test profile provides fit_test on host port 5433 with idempotent init SQL; health e2e runs against fit_test, never the dev DB"
    requirement: R013
    verification:
      - kind: e2e
        ref: "nx test api with DATABASE_URL=...fit_test -> health.e2e-spec.ts 1 passed"
        status: pass
    human_judgment: false
  - id: D6
    description: "Full workspace gate green: pnpm run check (nx run-many -t typecheck build test lint) across all 5 projects including phase-1 pure packages"
    verification:
      - kind: other
        ref: "pnpm run check -> 'Successfully ran targets typecheck, build, test, lint for 5 projects' (215+ tests green)"
        status: pass
    human_judgment: false

duration: 90min
completed: 2026-08-17
status: complete
---

# Phase 2 Plan 1: Workspace Scaffold + DB Infra + Docker Compose Summary

**NestJS 11 API + Prisma 7 DB library scaffolded with a /v1/health → Postgres tracer proven end-to-end, initial migration committed, compose test profile with fit_test, and a supertest health e2e green against the full workspace gate**

## Performance

- **Duration:** 90 min (two sessions: tasks 1-2 on 2026-08-15, task 3 verification + commit on 2026-08-17)
- **Started:** 2026-08-15T16:30:00Z (approx, plan start)
- **Completed:** 2026-08-17T00:59:31Z
- **Tasks:** 3 (1 human checkpoint, 1 tracer, 1 auto)
- **Files modified:** 15 in the Task 3 commit (+ ~28 in the Task 2 commit)

## Accomplishments
- **Tracer round-trip proven end-to-end:** `GET /v1/health` → 200 `{ status:'ok', db:'up', engineVersion:'1.0.0' }` verified both by the supertest e2e against fit_test and by a runtime smoke of the webpack-built app against the dev DB
- **A1/A2 retired:** `nx run api:build` (Nest 11 + TS 6.0.2 alias + decorator metadata) and `nx run db:prisma-generate` (Prisma 7.9.1 prisma-client generator under the nodenext/composite base) both green
- **Initial migration committed:** `20260815173743_init` (User + FitProfile tables, FK cascade, indexes) via `prisma migrate dev` — not db push; applied to both dev (5434) and test (5433) databases with no drift
- **Compose test profile:** `docker-compose.test.yml` with `profiles:["test"]`, fit_test on host port 5433, idempotent init SQL; migrations applied via `prisma migrate deploy`
- **Health e2e:** supertest spec with global prefix/pipe/filter parity, passing via `nx test api` against fit_test
- **scope:infra gate proven:** eslint depConstraints extended; negative probe (a `@prisma/client` import inside scope:pure `packages/types`) fails lint with `@nx/enforce-module-boundaries`, then reverted — R006 holds by construction

## Task Commits

Each task was committed atomically:

1. **Task 1: Package legitimacy gate (human checkpoint)** - verified by orchestrator (no commit; all SUS-flagged packages approved per RESEARCH audit)
2. **Task 2: Scaffold apps/api + packages/db and wire /v1/health tracer** - `847d804` (feat)
3. **Task 3: Initial migration + compose test profile + health e2e** - `bd3becf` (feat)

**Plan metadata:** `pending` (docs: complete plan — committed by orchestrator)

## Files Created/Modified

**Task 3 (commit `bd3becf`):**
- `packages/db/prisma/migrations/20260815173743_init/migration.sql` - Initial SQL migration: User + FitProfile tables, User_email_key unique index, FitProfile_userId_idx, FK cascade
- `packages/db/prisma/migrations/migration_lock.toml` - Migration lock (postgresql provider)
- `docker/docker-compose.test.yml` - Test profile: postgres:17-alpine, fit_test on 5433, init SQL mount, pg_isready healthcheck
- `docker/postgres-init/01-create-test-db.sql` - Idempotent fit_test DB creation owned by fit user (\gexec guard)
- `apps/api/src/app/health/health.e2e-spec.ts` - supertest e2e: Test.createTestingModule(AppModule) + parity prefix/pipe/filter, GET /v1/health → 200 exact body
- `apps/api/src/app/health/health.controller.ts` - Route corrected to `@Controller('health')` (global prefix supplies v1 — fixes double-prefix from Task 2)
- `apps/api/src/main.ts` - HttpAdapterHost variable style
- `apps/api/vitest.config.mts` - `import.meta.dirname`, e2e-spec include glob, alias paths fixed to `../../packages/{pkg}/src/index.ts`
- `apps/api/webpack.config.js` - nodeExternals with `@fit/*` allowlist, externalDependencies none, mergeExternals
- `docker/api/Dockerfile` - Copy webpack output from `apps/api/dist`; CMD `node apps/api/dist/main.js`
- `apps/api/tsconfig.app.json` - `module: preserve` + `moduleResolution: bundler`
- `packages/db/tsconfig.lib.json` + `tsconfig.spec.json` - experimentalDecorators + emitDecoratorMetadata (PrismaService @Injectable)
- `packages/db/vitest.config.mts` - `import.meta.dirname`
- `pnpm-workspace.yaml` - `shamefullyHoist: true`

**Task 2 (commit `847d804`):** apps/api scaffold (main.ts, app.module.ts, health controller, all-exceptions filter, error-codes, tsconfigs, vitest, webpack), packages/db library (schema.prisma, prisma.config.ts, PrismaService, index.ts, project.json with prisma-generate target), eslint.config.mjs scope:infra constraint, docker-compose.yml + Dockerfile, .env.example, .gitignore, .npmrc, nx.json, package.json

## Decisions Made
- **Port 5434 deviation (Option B):** host 5432 is occupied by `solveit-postgres` (another project). Per user decision, fit's dev DB runs on host port 5434 this session; the test DB runs on 5433; all committed files stay canonical at 5432 — only the gitignored local `.env` uses 5434. Container-internal port stays 5432.
- Health controller route is `'health'` — the `v1` prefix comes from the global prefix (avoids `/v1/v1/health`)
- Webpack externalizes node_modules but bundles `@fit/*` workspace TS — the Dockerfile runtime only copies webpack dist + generated prisma client
- Vitest configs use `import.meta.dirname` (Vitest 4 native config loader)
- `shamefullyHoist: true` in pnpm-workspace.yaml for webpack-node-externals / pg resolution
- A3 (argon2 prebuild on win32) still open — plan 02-02 Task 1 carries the bcryptjs fallback behind the PasswordHasher interface

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Double-prefix route /v1/v1/health**
- **Found during:** Task 3 (health e2e wiring)
- **Issue:** Task 2 committed `@Controller('v1/health')` while main.ts sets `app.setGlobalPrefix('v1')` — the effective route would have been `/v1/v1/health`, and the e2e asserting `/v1/health` would 404
- **Fix:** Changed controller route to `@Controller('health')`; global prefix supplies v1
- **Files modified:** apps/api/src/app/health/health.controller.ts
- **Verification:** e2e passes against /v1/health; runtime smoke returns 200
- **Committed in:** bd3becf (Task 3 commit)

**2. [Rule 3 - Blocking] webpack ESM interop breaks pg (`class extends Pool`)**
- **Found during:** Task 3 (webpack build / Dockerfile runtime)
- **Issue:** Bundling pg into the webpack output breaks node-postgres's CJS `class extends Pool` under webpack's ESM interop; also the Dockerfile copied a stale dist path
- **Fix:** webpack-node-externals with allowlist `/^@fit\//` (externalize node_modules, bundle workspace TS); Dockerfile copies `apps/api/dist` (webpack output path) with matching CMD
- **Files modified:** apps/api/webpack.config.js, docker/api/Dockerfile, pnpm-workspace.yaml (shamefullyHoist)
- **Verification:** `pnpm run check` build green; runtime smoke on the webpack output returns HEALTH OK
- **Committed in:** bd3becf (Task 3 commit)

**3. [Rule 3 - Blocking] Vitest 4 native config loader rejects `__dirname`**
- **Found during:** Task 3 (test target runs)
- **Issue:** Vite native config loader warning on `__dirname` in vitest.config.mts (planned to become default); alias paths were also wrong (`../types/...` instead of `../../packages/...`) and the e2e-spec glob was missing
- **Fix:** `import.meta.dirname` in api + db vitest configs; corrected alias paths; added `e2e-spec` to the include glob
- **Files modified:** apps/api/vitest.config.mts, packages/db/vitest.config.mts
- **Verification:** `nx test api` discovers and passes the e2e spec
- **Committed in:** bd3becf (Task 3 commit)

**4. [Rule 2 - Missing Critical] Decorator metadata flags missing from packages/db tsconfigs**
- **Found during:** Task 3 (typecheck of PrismaService)
- **Issue:** PrismaService uses `@Injectable()` but packages/db tsconfig.lib.json/tsconfig.spec.json lacked experimentalDecorators + emitDecoratorMetadata — Nest DI would fail at runtime
- **Fix:** Added both flags to packages/db tsconfig.lib.json + tsconfig.spec.json
- **Files modified:** packages/db/tsconfig.lib.json, packages/db/tsconfig.spec.json
- **Verification:** `pnpm run check` typecheck/build green
- **Committed in:** bd3becf (Task 3 commit)

---

**Total deviations:** 4 auto-fixed (1 bug, 2 blocking, 1 missing critical)
**Impact on plan:** All fixes were correctness/operability requirements — no scope creep. The tracer round-trip and full gate both pass with them.

## Issues Encountered
- **Port collision (environment, resolved by user decision):** `solveit-postgres` occupies host 5432. Per Option B, dev DB moved to 5434 this session; test on 5433. Committed files canonical at 5432; local `.env` (gitignored) uses 5434. Documented in SUMMARY for traceability — a fresh checkout with free 5432 works unmodified.
- First `nx test api` invocation was killed by the shell (process spawn issue on win32); rerun with explicit output capture succeeded.
- Lint warnings only (0 errors) in the full gate — pre-existing `no-non-null-assertion` / `no-explicit-any` warnings in phase-1 packages and one in prisma.service.ts; warnings are the established repo baseline, not gate failures.

## User Setup Required
Docker Compose must be running (R013) — `docker compose -f docker/docker-compose.yml up -d postgres` for dev, plus the test profile for e2e:
`docker compose -f docker/docker-compose.yml -f docker/docker-compose.test.yml --profile test up -d postgres-test`
Local `.env` (gitignored) supplies DATABASE_URL — currently `postgresql://fit:fit@localhost:5434/fit` this session (Option B port deviation).

## Next Phase Readiness
- **Plan 02-02 (auth):** build on AppModule wiring, error-codes registry, ValidationPipe, and the health e2e parity pattern; argon2 native-load probe (A3) is the first task; bcryptjs fallback pre-planned behind PasswordHasher
- **Plan 02-03 (fit-profiles CRUD):** consumes packages/db PrismaService + migration; D-09 canonical cm storage lands here
- **Plan 02-04 (evaluate):** extends AuthGuard with OptionalAuth branch; fit_profiles routes already exist
- Gate and DB infra are stable; the phase-2 foundation is proven end-to-end

---
*Phase: 02-api*
*Completed: 2026-08-17*

## Self-Check: PASSED

- `packages/db/prisma/migrations/20260815173743_init/migration.sql` — FOUND
- `docker/docker-compose.test.yml` — FOUND
- `docker/postgres-init/01-create-test-db.sql` — FOUND
- `apps/api/src/app/health/health.e2e-spec.ts` — FOUND
- `.planning/phases/02-api/02-01-SUMMARY.md` — FOUND
- Commit `847d804` (Task 2) — FOUND in git log
- Commit `bd3becf` (Task 3) — FOUND in git log