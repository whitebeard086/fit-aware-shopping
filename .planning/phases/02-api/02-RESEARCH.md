<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Evaluate endpoint input (POST /v1/fit/evaluate)

- **D-01:** Evaluate accepts **raw seller size rows** (`RawSizeRow[]` — sizeLabel + label/value/unit/min/max rows) and normalizes them **inside the API** via `@fit/measurements` `normalizeChart`, then runs the Phase 1 `@fit/fit-engine` `evaluate()` on the canonical result. The extension stays thin (sends what's on the page), and the Phase 4 Temu adapter drops into the same path unchanged. — **Reversibility:** costly
- **D-02:** Rejected/partial normalization is **surfaced in `warnings[]`** — `normalizeChart` diagnostics (e.g. UNKNOWN_LABEL, MISSING_UNIT, MIXED_UNIT_RANGE) map into `FitEvaluation.warnings[]`; per-size diagnostics flow into per-measurement statuses where possible.
- **D-03:** A chart that normalizes to **zero usable sizes** returns a **422 structured error** (e.g. code `UNPARSEABLE_CHART`). `insufficient-data` (engine D-10 outcome) is reserved for charts that normalize but lack enough measurements to recommend.

#### Auth (R006 — email+password + JWT)

- **D-04:** The API exposes **dedicated auth endpoints** — `POST /v1/auth/register` and `POST /v1/auth/login` returning a JWT — callable from **both** the web app and the extension.
- **D-05:** **Access token + refresh token** from day one (short-lived access, refresh token for re-auth). Rotation mechanics left to research, keep simple for localhost V1.
- **D-06:** `fitProfileId` on `POST /v1/fit/evaluate` (and all profile CRUD) **requires a valid JWT belonging to the profile owner**. Anonymous users send an inline `profile` object instead.

#### Profile persistence (Prisma/Postgres)

- **D-07:** `FitProfile.requirements[]` is stored as a **JSON column** — mirrors the `@fit/types` shape 1:1; shape enforced by DTO validation on write. — **Reversibility:** costly
- **D-08:** **UUID ids** for users and profiles. — **Reversibility:** costly
- **D-09:** Profile requirement values are stored in **canonical cm**; the profile's `unit` (`'cm' | 'in'`) is **display-only**, converted at the API boundary when the client's display unit differs.

#### Evaluate persistence (ADR-009 scoping)

- **D-10:** `POST /v1/fit/evaluate` is **fully stateless in Phase 2** — no product, sizes, or evaluation written to Postgres. Profile CRUD is the only write path beyond user creation.

### the agent's Discretion
- Auth implementation specifics: JWT library, refresh-token endpoint shape, rotation/revocation approach (keep simple for localhost V1).
- Exact structured-error format and error codes (beyond the `UNPARSEABLE_CHART` example), DTO validation library details (NestJS `class-validator`/`class-transformer` is the natural fit).
- `Product` construction from the evaluate request's product metadata (how `product.id`, `marketplace`, `url`, `title` map into `@fit/types` `Product`).
- Docker Compose service layout (api + postgres; redis deferred to Phase 6), health-check endpoint shape, CORS config for localhost extension/web.
- Which `@fit/measurements` normalization output fields flow into which `FitEvaluation` fields.

### Deferred Ideas (OUT OF SCOPE)
- Evaluation/product/chart persistence (ADR-009) for evaluate — deferred to R014 (history) and Phase 5 (chart caching). Not in Phase 2.
- Refresh-token rotation/revocation sophistication — keep simple for localhost V1; harden in Phase 7 if needed.
- Redis in Docker Compose — deferred to Phase 6 (async extraction); Phase 2 compose is api + postgres.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R001 | Users can create, read, update, delete fit profiles (per-measurement min/max and/or target, tolerance, weight, required; garment category; preferred fit; display unit) | REST controller + DTO validation (§Architecture Patterns) over Prisma `FitProfile` model with `requirements` JSON column (§Persistence), `@default(uuid())` ids (D-08), cm-canonical storage with boundary conversion (D-09) |
| R006 | Evaluation works without authentication (inline profile); saving profiles requires email+password identity with JWT; stored profiles private per user; LLM credentials never reach the extension | Auth module with `POST /v1/auth/register` + `/v1/auth/login` returning JWT (D-04/D-05), `AuthGuard` + `@OptionalAuth()` for anonymous evaluate (checker finding — NOT `@Public()`, which would skip the guard and leave `request.user` undefined; D-06), ownership checks in profile service; no LLM SDKs anywhere in the app (module-boundary gate) |
| R013 | All backend services run in Docker Compose on the local PC; extension targets localhost; no hosted infrastructure | Compose file with `api` + `postgres` services, `healthcheck` + `depends_on: condition: service_healthy`, `/v1/health` endpoint, CORS for `localhost` + `chrome-extension://` origins (§Docker Compose) |
</phase_requirements>

# Phase 2: API - Research

**Researched:** 2026-08-15
**Domain:** NestJS backend — fit-profile CRUD, fit evaluation endpoint, email+password JWT auth, Prisma/Postgres persistence, Docker Compose local runtime
**Confidence:** MEDIUM

## Summary

Phase 2 creates the first two infra-bearing projects in this workspace: a NestJS 11 application at `apps/api` and a Prisma 7 library at `packages/db` (both greenfield — no `apps/` directory exists yet, only the three pure `scope:pure` packages from Phase 1). The API consumes the Phase 1 packages through the existing `@fit/*` tsconfig paths: `@fit/measurements` `normalizeChart` (first stage of evaluate, D-01), `@fit/fit-engine` `evaluate` (second stage, deterministic, never an LLM), and `@fit/types` for the wire shapes. The module-boundary gate (T03) already bans NestJS/Prisma from `scope:pure` packages, so the API and `packages/db` are the sanctioned importers.

**Primary recommendation:** Scaffold `apps/api` with `nx g @nx/nest:application apps/api --unitTestRunner=none --e2eTestRunner=none --linter=eslint --tags=scope:app`, then add Vitest via `@nx/vitest:configuration` (the Nest generator only offers `jest|none`; the repo standard is Vitest 4). Create `packages/db` as a small Nx library with the Prisma 7 `prisma-client` generator outputting into `packages/db/src/generated/prisma`, wired through a `PrismaService` using the required `@prisma/adapter-pg` driver adapter. Serve routes under `v1` (the generator's `api` prefix must be changed), with a global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` for DTO validation and a global exception filter via `APP_FILTER` for the structured error contract.

The single biggest research finding is that **Prisma 7 (7.9.1, current) is architecturally different from Prisma 5/6**: the deprecated `prisma-client-js` generator is replaced by `prisma-client` which requires a custom `output` path, `DATABASE_URL` moves out of `schema.prisma` into `prisma.config.ts` (`defineConfig`), and **driver adapters (`@prisma/adapter-pg` + `pg`) are mandatory** — `new PrismaClient({ adapter })`. Any tutorial written before 2025 that shows `datasource db { url = env("DATABASE_URL") }` or a bare `new PrismaClient()` will not work as-is.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Fit-profile CRUD | API / Backend | Database / Storage | Controllers validate + orchestrate; `packages/db` owns schema/query; domain packages never import Prisma (handoff dependency rules) |
| Fit evaluation (normalize → engine) | API / Backend | — | Normalization and scoring are pure logic in `@fit/measurements`/`@fit/fit-engine`; the API only orchestrates (controllers must not contain fit-scoring algorithms) |
| Auth (register/login/JWT) | API / Backend | Database / Storage | Auth boundary is owned by `apps/api` per handoff; users persisted via `packages/db` |
| Profile ownership enforcement | API / Backend | — | JWT payload `sub` + Prisma `where: { id, userId }` clauses; browser tier never decides access |
| Persistence (Postgres) | Database / Storage | API / Backend | `packages/db` owns the Prisma schema + generated client; `apps/api` injects and calls it |
| Local runtime orchestration | CDN / Static — n/a | — | Docker Compose at repo root (`docker/`) runs api + postgres; R013 |
| Validation / structured errors | API / Backend | — | `ValidationPipe` (class-validator) + global exception filter; never hand-rolled in controllers |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@nx/nest` | 23.1.1 | NestJS application generator for the Nx monorepo | Version-pinned to Nx 23.1.1 (matches repo); peers `@nestjs/core >=10 <12`; wraps `@nx/node` with webpack bundler |
| `@nestjs/common` | ^11.2.1 | Core Nest decorators, pipes, guards, exceptions | Nest 11 is the current major; `@nx/nest` 23.1.1 installs `^11.0.0` |
| `@nestjs/core` | ^11.2.1 | Nest runtime, DI, module system | Required peer of `@nx/nest` |
| `@nestjs/platform-express` | ^11.2.1 | HTTP adapter (Express) | Default platform; extension/web call plain REST |
| `@nestjs/config` | 4.0.4 | Env var loading (`ConfigModule.forRoot`) | Standard Nest config; reads `.env`; feeds Prisma `DATABASE_URL` + JWT secrets |
| `class-validator` | 0.15.1 | DTO validation decorators | NestJS-blessed validation library (docs: "ValidationPipe makes use of class-validator") |
| `class-transformer` | 0.5.1 | DTO payload transformation (`@Type`) | Required companion for `transform: true` and nested DTOs |
| `@nestjs/jwt` | 11.0.2 | JWT sign/verify via `JwtService` | Official Nest JWT wrapper (jsonwebtoken-based); docs-blessed; supports `signAsync`/`verifyAsync` |
| `@prisma/client` | 7.9.1 | Generated type-safe client | Prisma 7 current major |
| `prisma` | 7.9.1 (dev) | CLI: `generate`, `migrate dev`, `studio` | Required CLI for schema workflows |
| `@prisma/adapter-pg` | 7.9.1 | Postgres driver adapter (Prisma 7 requirement) | **Required in Prisma 7** — `new PrismaClient({ adapter })`; no more built-in engine connection |
| `pg` | 8.23.0 | Node Postgres driver used by adapter-pg | Underlying driver for `PrismaPg` |
| `argon2` | 0.45.1 | Password hashing (Argon2id default) | OWASP-recommended modern KDF; `node-gyp-build` ships N-API prebuilds |
| `supertest` | 7.2.2 (dev) | HTTP assertions for e2e/integration tests | NestJS docs e2e pattern: `request(app.getHttpServer())` |
| `@nestjs/testing` | ^11.2.1 (dev) | `Test.createTestingModule` | Required for Nest unit + e2e tests |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@nestjs/mapped-types` | 2.1.1 | `PartialType`/`OmitType` for PATCH DTOs | Profile update DTO (PATCH allows partial payloads) |
| `@nx/vitest:configuration` | 23.1.1 | Add Vitest to the generated app | The Nest generator has no vitest option — run after `application` generator |
| `@nx/webpack` | 23.1.1 | `@nx/webpack:webpack` build executor | Added by the generator; Nest build is `compiler: tsc` + webpack config |
| `@nx/esbuild` | 23.1.1 | Alternative app bundler | Not needed for Nest; webpack is the Nest-generator default |
| `reflect-metadata` | ^0.2.0 | Decorator metadata (Nest DI requirement) | Auto-added by generator |
| `rxjs` | ^7.8.0 | Nest 11 peer dependency | Auto-added by generator |
| `dotenv` | 17.4.2 | Load `.env` for Prisma CLI (`prisma.config.ts`) | Prisma 7 CLI **does not auto-load .env** |
| `@nestjs/passport` + `passport` + `passport-jwt` | 11.0.5 / 0.7.0 / 4.0.1 | Passport strategy integration | **Not recommended** for this phase — hand-rolled `AuthGuard` (docs pattern) is simpler and sufficient for localhost; revisit in Phase 7 hardening |
| `jose` | 6.2.8 | Modern JWT lib (edge-safe) | Alternative to `@nestjs/jwt`; no Nest integration — `@nestjs/jwt` wins for this stack |
| `bcrypt` / `bcryptjs` | — | Alternative password hashing | Fallback if argon2 native build fails on Windows (see Pitfall 6) |
| `@testcontainers/postgresql` | 12.1.0 | Real Postgres in tests | Alternative to compose test profile (see Validation Architecture) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@nestjs/jwt` | `jose` | jose is cryptographically modern but has no Nest module; `@nestjs/jwt` is docs-blessed and integrates via `JwtModule.register` |
| hand-rolled `AuthGuard` | `@nestjs/passport` + `passport-jwt` | Passport adds 3+ deps and strategy boilerplate for zero benefit at localhost scale; docs show both, guard pattern is minimal |
| `argon2` | `bcrypt` | Both fine; argon2 = Argon2id (OWASP current recommendation). bcrypt is slower legacy; bcryptjs (pure JS) as native-build fallback |
| Prisma 7 `prisma-client` generator | `prisma-client-js` (deprecated) | prisma-client-js is deprecated in v7 and generates into node_modules; `prisma-client` requires explicit output path — cleaner for the monorepo (generated code sits in `packages/db/src/generated/prisma`) |

**Installation:**
```bash
# apps/api deps (root package.json via generator + manual adds)
pnpm add @nestjs/common @nestjs/core @nestjs/platform-express @nestjs/config @nestjs/jwt class-validator class-transformer argon2 reflect-metadata rxjs
pnpm add -D @nestjs/testing @nestjs/mapped-types @types/supertest supertest

# packages/db deps
pnpm add @prisma/client @prisma/adapter-pg pg
pnpm add -D prisma @types/pg dotenv tsx
```

**Version verification (run before planning, values verified 2026-08-15):**
```bash
npm view @nestjs/common version        # 11.2.1
npm view @prisma/client version        # 7.9.1
npm view prisma version                # 7.9.1
npm view @nx/nest version              # 23.1.1
npm view @nestjs/jwt version           # 11.0.2
npm view argon2 version                # 0.45.1
```

## Package Legitimacy Audit

> Run 2026-08-15 via `gsd-tools query package-legitimacy check`. All packages exist on the npm registry with real source repos. Verdicts flagged `SUS` are the "too-new" heuristic firing on **recent publish dates of long-lived, high-download packages** (e.g. `@nestjs/common` @ 14.8M weekly downloads, published 2026-08-14 = yesterday's patch release) — not signals of slop. The planner should still add a single `checkpoint:human-verify` before the first `pnpm install` to confirm the pinned versions resolve together.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| @nx/nest | npm | 2026-07-30 pub | 850K/wk | github.com/nrwl/nx | SUS (too-new) | Approved — official Nx plugin, pinned 23.1.1 |
| @nestjs/common | npm | 2026-08-14 pub | 14.8M/wk | github.com/nestjs/nest | SUS (too-new) | Approved — official NestJS |
| @nestjs/core | npm | 2026-08-14 pub | 13.6M/wk | github.com/nestjs/nest | SUS (too-new) | Approved — official NestJS |
| @nestjs/platform-express | npm | 2026-08-14 pub | 9.6M/wk | github.com/nestjs/nest | SUS (too-new) | Approved — official NestJS |
| @nestjs/testing | npm | 2026-08-14 pub | 8.6M/wk | github.com/nestjs/nest | SUS (too-new) | Approved — official NestJS |
| @nestjs/config | npm | 2026-04-09 pub | 8.2M/wk | github.com/nestjs/config | OK | Approved |
| @nestjs/jwt | npm | 2025-12-05 pub | 4.5M/wk | github.com/nestjs/jwt | OK | Approved |
| @nestjs/mapped-types | npm | 2026-03-31 pub | 8.6M/wk | github.com/nestjs/mapped-types | OK | Approved |
| @prisma/client | npm | 2026-07-27 pub | 15M/wk | github.com/prisma/prisma | SUS (too-new) | Approved — official Prisma |
| prisma | npm | 2026-07-27 pub | 16M/wk | github.com/prisma/prisma | SUS (too-new) | Approved — official Prisma |
| @prisma/adapter-pg | npm | 2026-07-27 pub | — | github.com/prisma/prisma | SUS (too-new) | Approved — official Prisma |
| class-validator | npm | 2026-02-26 pub | 11M/wk | github.com/typestack/class-validator | OK | Approved |
| class-transformer | npm | 2021-11-22 pub | 12M/wk | github.com/typestack/class-transformer | OK | Approved |
| argon2 | npm | 2026-07-21 pub | 1.9M/wk | github.com/ranisalt/node-argon2 | SUS (too-new) | Approved — note native build (Pitfall 6) |
| supertest | npm | 2026-01-06 pub | 17M/wk | github.com/ladjs/supertest | OK | Approved |
| pg | npm | 2026-08-08 pub | 43.7M/wk | github.com/brianc/node-postgres | SUS (too-new) | Approved — official node-postgres |
| @types/pg | npm | 2026-08-07 pub | 49.8M/wk | github.com/DefinitelyTyped | SUS (too-new) | Approved |
| @nx/webpack | npm | 2026-07-30 pub | 2.4M/wk | github.com/nrwl/nx | SUS (too-new) | Approved — official Nx plugin |
| @nx/vitest | npm | 2026-07-30 pub | 2M/wk | github.com/nrwl/nx | SUS (too-new) | Approved — official Nx plugin (already in root devDeps) |
| rxjs | npm | 2025-02-22 pub | 99.9M/wk | github.com/reactivex/rxjs | OK | Approved |
| reflect-metadata | npm | 2024-03-29 pub | 39.4M/wk | github.com/rbuckton/reflect-metadata | OK | Approved |
| @types/supertest | npm | — | — | DefinitelyTyped | OK (checked via npm view 7.2.1) | Approved |
| testcontainers | npm | 2026-08-04 pub | 5.6M/wk | github.com/testcontainers/testcontainers-node | SUS (too-new) | Approved as alternative only |
| @testcontainers/postgresql | npm | 2026-08-04 pub | 2.8M/wk | github.com/testcontainers/testcontainers-node | SUS (too-new) | Approved as alternative only |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** all flagged packages are official, long-lived projects whose `too-new` verdict stems from recent publish dates. Add one `checkpoint:human-verify` before the first install to confirm `@nestjs/*@11.2.x`, `@nx/*@23.1.1`, `prisma@7.9.1`, `argon2@0.45.1` resolve together under pnpm 11.15.1.

**pnpm build-gate note:** `@nx/nest`'s `ensureDependencies` acknowledges the `@nestjs/core` build script for pnpm 11 (`allowBuilds`). `prisma` runs a `preinstall` script (`node scripts/preinstall-entry.js`) — if pnpm blocks builds, add `prisma: true` (and `@prisma/client: true` if needed) to `pnpm-workspace.yaml` `allowBuilds`. argon2/bcrypt use `node-gyp-build` which needs prebuilds or a C++ toolchain (see Pitfall 6).

## Architecture Patterns

### System Architecture Diagram

```mermaid
flowchart TB
    EXT[Chrome/Edge Extension<br/>Phase 3] -->|POST /v1/fit/evaluate<br/>StructuredSizeRow[]| API
    WEB[Next.js Web App<br/>Phase 3] -->|POST /v1/auth/*,<br/>/v1/fit-profiles*| API
    API[apps/api NestJS 11]
    API --> MEAS[@fit/measurements<br/>normalizeChart]
    API --> ENGINE[@fit/fit-engine<br/>evaluate]
    API --> DB[packages/db Prisma 7<br/>prisma-client gen]
    DB --> PG[(PostgreSQL 17<br/>docker compose)]
    API -->|reads| CFG[@nestjs/config<br/>.env]

    subgraph Public Routes
        REG[POST /v1/auth/register]
        LOG[POST /v1/auth/login]
        EVAL[POST /v1/fit/evaluate]
        HLT[GET /v1/health]
    end
    subgraph Guarded Routes @AuthGuard
        PROF[GET/POST /v1/fit-profiles]
        PROFI[GET/PATCH/DELETE /v1/fit-profiles/:id]
        REF[POST /v1/auth/refresh]
    end
```

Data flow for the primary use case (anonymous evaluate): extension sends `{ product, sizes: StructuredSizeRow[] }` → `ValidationPipe` rejects malformed payloads (400/422) → `FitService.evaluate` calls `normalizeChart(sizes)` → if `result.fail` throw 422 `UNPARSEABLE_CHART` (D-03) → map `NormalizedSize[]` → `ProductSize[]` (cm) → build `Product` from metadata → call `evaluate(profile, product, sizes)` (deterministic, D-10 stateless) → merge normalization diagnostics into `warnings[]` (D-02) → return `FitEvaluation`-shaped response. Authenticated evaluate adds a `fitProfileId` branch: the route is `@OptionalAuth()` (checker finding — NOT `@Public()`, which would skip the guard entirely and leave `request.user` undefined) so a present Bearer token is verified while anonymous calls pass; `fit.service` is the enforcement point — it throws 401 `AUTH_REQUIRED` when `fitProfileId` arrives without a `userSub`, then loads the profile with `where: { id, userId }` (D-06 ownership).

### Recommended Project Structure

```
apps/api/
├── project.json                # tags: ["scope:app"]; build/serve targets
├── webpack.config.js           # generated by @nx/nest
├── tsconfig.app.json           # + experimentalDecorators, emitDecoratorMetadata (critical!)
├── vitest.config.mts           # via @nx/vitest:configuration; alias @fit/*
└── src/
    ├── main.ts                 # globalPrefix 'v1'; ValidationPipe; exception filter; CORS
    ├── app/
    │   ├── app.module.ts
    │   ├── health/             # GET /v1/health (DB ping via Prisma $queryRaw)
    │   ├── auth/               # register/login/refresh controllers + service
    │   │   ├── auth.controller.ts
    │   │   ├── auth.service.ts     # argon2 hash/verify, JWT sign
    │   │   ├── auth.guard.ts       # JwtService.verifyAsync + @Public() decorator
    │   │   └── dto/                # RegisterDto, LoginDto, RefreshDto
    │   ├── fit-profiles/        # CRUD controller + service + dto/
    │   │   ├── fit-profiles.controller.ts
    │   │   ├── fit-profiles.service.ts   # ownership where clauses
    │   │   └── dto/                # CreateProfileDto, UpdateProfileDto, InlineProfileDto
    │   ├── fit/                 # evaluate endpoint
    │   │   ├── fit.controller.ts
    │   │   ├── fit.service.ts       # normalizeChart → evaluate orchestration
    │   │   └── dto/                # EvaluateDto, ProductMetaDto, StructuredSizeRowDto
    │   └── common/
    │       ├── filters/all-exceptions.filter.ts   # APP_FILTER structured errors
    │       └── errors/error-codes.ts               # UNPARSEABLE_CHART, etc.

packages/db/
├── project.json                # tags: ["scope:infra"] (NEW tag — see module boundaries)
├── package.json                # @fit/db
├── prisma/
│   ├── schema.prisma           # generator prisma-client; models User, FitProfile
│   └── migrations/             # prisma migrate dev output (committed)
├── prisma.config.ts            # defineConfig({ schema, datasource.url: env("DATABASE_URL") })
└── src/
    ├── index.ts                # exports PrismaClient + model types
    ├── generated/prisma/       # prisma generate output (gitignored)
    └── lib/prisma.service.ts   # Nest Injectable wrapping new PrismaClient({ adapter })

docker/
├── docker-compose.yml          # api + postgres services
└── api/Dockerfile              # multi-stage: build via nx, run dist
```

**Module-boundary gate (T03) changes required:** `packages/db` must get a **new tag** (e.g. `scope:infra` — it may not be `scope:pure` because it imports `prisma`/`@prisma/client`, which are banned for pure). `apps/api` gets `scope:app` (constraint already exists: `{ sourceTag: 'scope:app', onlyDependOnLibsWithTags: ['scope:pure', 'scope:app'] }`). The `eslint.config.mjs` depConstraints must be extended:
- Add `{ sourceTag: 'scope:infra', onlyDependOnLibsWithTags: ['scope:pure', 'scope:infra'] }`
- Add `'scope:infra'` to the `scope:app` allow-list.
- `scope:pure` constraint is unchanged (already bans `@nestjs/*`, `prisma`, `@prisma/*` — this is what keeps NestJS/Prisma out of `types`/`measurements`/`fit-engine`).

**tsconfig wiring:** `tsconfig.base.json` paths `@fit/* → ./packages/*/src/index.ts` already covers `@fit/db` (packages/db/src/index.ts) with zero extra config. Both new projects appear automatically in `pnpm-workspace.yaml` (`apps/*`, `packages/*` already globbed).

### Pattern 1: Global ValidationPipe with whitelist + transform

**What:** Register one `ValidationPipe` in `main.ts` so every DTO is validated and transformed automatically. DTOs must be **concrete classes** (interfaces/generics have no runtime metadata) and imported as values, not `import type`.

**When to use:** All Phase 2 endpoints. Sets the D-03/structured-error foundation — `exceptionFactory` maps validation failures into the structured error shape.

**Example:**
```typescript
// apps/api/src/main.ts (Source: docs.nestjs.com/techniques/validation)
import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { AllExceptionsFilter } from './app/common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1'); // generator default is 'api' — MUST change per API_CONTRACT
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: 422, // or 400 — see structured-error pattern
      exceptionFactory: (errors) => mapToStructuredError(errors), // see Pattern 3
    }),
  );
  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapter));
  app.enableCors({ origin: corsOrigins() }); // see Pattern 4
  const port = process.env.PORT || 3000;
  await app.listen(port);
}
bootstrap();
```

### Pattern 2: Auth — email+password, JWT access + refresh, @Public() guard

**What:** `POST /v1/auth/register` and `POST /v1/auth/login` (D-04) hash passwords with argon2id and return `{ accessToken, refreshToken }` (D-05). A hand-rolled `AuthGuard` (docs pattern, no Passport) verifies the Bearer token via `JwtService.verifyAsync`, sets `request.user`, and a `@Public()` decorator marks the anonymous endpoints (register, login, health). NOTE (checker finding): the evaluate route is NOT `@Public()` — it uses `@OptionalAuth()`, an extended guard branch (plan 02-04): a present Bearer token is verified (invalid/expired -> 401), an absent header passes with `request.user` undefined, and `fit.service` is the enforcement point for the `fitProfileId` path (401 `AUTH_REQUIRED` when `fitProfileId` arrives without a `userSub`).

**When to use:** All profile routes + `fitProfileId` evaluate require the guard; anonymous inline evaluate is `@OptionalAuth()` (not `@Public()`) — the guard admits the anonymous call but still verifies a present Bearer token, and the service rejects `fitProfileId` without a user (401 `AUTH_REQUIRED`).

**Example (guard — Source: docs.nestjs.com/security/authentication):**
```typescript
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    try {
      request['user'] = await this.jwtService.verifyAsync(token); // { sub: userId }
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }
}
```

**Refresh token (recommended simple design for localhost V1):**
- Access token: 15 min, `JwtModule.register({ global: true, secret: env, signOptions: { expiresIn: '15m' } })`.
- Refresh token: 7 days, signed with a **separate secret** (`REFRESH_TOKEN_SECRET`) and `expiresIn: '7d'`, containing `sub` + `tokenType: 'refresh'`.
- `POST /v1/auth/refresh` body `{ refreshToken }` → verify with the refresh secret → issue a **new access + new refresh pair** (simple rotation: old refresh is not revoked server-side in Phase 2; revocation/blacklist deferred to Phase 7 per CONTEXT). One refresh token per user is fine at V1 scale — no DB refresh-token table needed (D-05's "keep simple for localhost" bias).
- **Do not** put the refresh token in an httpOnly cookie in Phase 2 — the extension (Phase 3) needs to read it from the JSON response to store it. Cookies can be revisited in Phase 7.

### Pattern 3: Structured errors via global exception filter + error codes

**What:** A `@Catch()` all-exceptions filter registered via `APP_FILTER` (so it gets DI) normalizes every response into the API_CONTRACT error shape. The user locked `UNPARSEABLE_CHART` as the example code (D-03); define a small error-code registry in `common/errors/`.

**When to use:** Every non-2xx response. `UnprocessableEntityException` is the built-in Nest exception for 422 (D-03's UNPARSEABLE_CHART).

**Example:**
```typescript
// apps/api/src/app/common/errors/error-codes.ts
export const ErrorCodes = {
  UNPARSEABLE_CHART: 'UNPARSEABLE_CHART',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  PROFILE_NOT_FOUND: 'PROFILE_NOT_FOUND',
  NOT_OWNER: 'NOT_OWNER',
} as const;

// apps/api/src/app/common/filters/all-exceptions.filter.ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const body = {
      statusCode: status,
      error: exception instanceof HttpException ? exception.getResponse() : 'Internal server error',
      timestamp: new Date().toISOString(),
      path: httpAdapter.getRequestUrl(ctx.getRequest()),
    };
    httpAdapter.reply(ctx.getResponse(), body, status);
  }
}
```
422 for UNPARSEABLE_CHART (D-03): `throw new UnprocessableEntityException({ code: ErrorCodes.UNPARSEABLE_CHART, message: 'No usable sizes could be parsed from the chart' })`. `insufficient-data` from the engine stays a **200** response with `confidence: 'insufficient'` (D-03: it is a valid outcome, not a request failure).

### Pattern 4: CORS for extension + web on localhost

**What:** `app.enableCors()` with a dynamic-origin callback. Chrome extension pages call from `chrome-extension://<id>` origins, which **cannot be matched with a regex** (opaque origins) — use a callback that inspects the `Origin` header. Content scripts with `host_permissions` can bypass CORS, but the side panel/popup and web app still need it.

**When to use:** `main.ts`, configured from env.

**Example:**
```typescript
function corsOrigins() {
  const allowed = new Set([
    'http://localhost:3000', // web app (Phase 3)
    'http://127.0.0.1:3000',
  ]);
  return (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin || origin.startsWith('chrome-extension://') || allowed.has(origin)) {
      cb(null, true); // allow extension + no-origin (curl, tests)
    } else {
      cb(null, false);
    }
  };
}
```
(Accepting any `chrome-extension://` origin is acceptable for localhost V1; tighten to a known extension ID in Phase 3 once the ID is fixed.)

### Pattern 5: Prisma 7 service with driver adapter (packages/db)

**What:** Prisma 7 requires driver adapters. `packages/db` owns the schema and exposes a Nest-injectable `PrismaService`. The generated client lives at `packages/db/src/generated/prisma` (gitignored) and is re-exported from `src/index.ts` so `apps/api` imports `@fit/db` only.

**When to use:** Every DB access. Controllers/services in `apps/api` import `PrismaService` from `@fit/db`; `@fit/types` shapes map to/from Prisma records in the service layer.

**Example (schema):**
```prisma
// packages/db/prisma/schema.prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

model User {
  id           String       @id @default(uuid())   // D-08
  email        String       @unique
  passwordHash String
  createdAt    DateTime     @default(now())
  profiles     FitProfile[]
}

model FitProfile {
  id              String   @id @default(uuid())   // D-08
  userId          String
  user            User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  name            String
  garmentCategory String   // 'top' | 'bottom' — validated at DTO boundary
  preferredFit    String   // 'slim' | 'regular' | 'relaxed' | 'oversized'
  unit            String   // 'cm' | 'in' — display-only per D-09
  requirements    Json     // MeasurementRequirement[] in canonical cm (D-07/D-09)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([userId])
}
```

**Example (service):**
```typescript
// packages/db/src/lib/prisma.service.ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }), // v7 driver adapter
    });
  }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
```

**Example (prisma.config.ts — Prisma 7 moves URL out of schema):**
```typescript
// packages/db/prisma.config.ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
```
Add an Nx target `nx run db:prisma-generate` (or root script) that runs `prisma generate` from `packages/db`; the api build/serve must `dependsOn` it because `packages/db/src/generated` is committed-gitignored. **Migrations vs db push:** use `prisma migrate dev` (creates committed SQL migration files — reproducible for the owner's local DB and later compose); `db push` is for throwaway prototyping only.

### Anti-Patterns to Avoid
- **Keeping the generator's `globalPrefix = 'api'`:** the API contract (API_CONTRACT.md) is `/v1/*`. Change `app.setGlobalPrefix('v1')` — otherwise the extension and web app in Phase 3 code against the wrong paths.
- **Importing `PrismaClient` from `@prisma/client`:** in Prisma 7 the client is generated to a custom output path; `@prisma/client` is a stub. Import from `@fit/db` (re-exported from `packages/db/src/generated/prisma/client`).
- **Prisma 6-style `datasource { url = env(...) }`:** v7 schema has no `url` field; it lives in `prisma.config.ts`. Following old tutorials produces "argument url not found" errors.
- **`new PrismaClient()` without adapter:** Prisma 7 throws unless a driver adapter is passed.
- **DTOs as `interface` or `import type`:** ValidationPipe cannot read decorator metadata; DTO classes must be value imports.
- **Passport ceremony:** skip `@nestjs/passport`/`passport-jwt` for V1 — the docs' `AuthGuard` + `JwtService.verifyAsync` pattern is complete and testable.
- **Nested DTO arrays without `@Type`:** `sizes: StructuredSizeRowDto[]` needs `@ValidateNested({ each: true })` + `@Type(() => StructuredSizeRowDto)` or `class-transformer` won't instantiate elements.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| DTO validation | Manual if/else checks in controllers | `class-validator` + `ValidationPipe` | NestJS-blessed; whitelist/transform/errorFormat options cover the API_CONTRACT "validate all payloads" principle; hand-rolled checks scatter and rot |
| Password hashing | Custom KDF, plaintext, or md5/sha variants | `argon2` (Argon2id default) | OWASP-recommended; constant-time verify; salt built in; never design your own KDF |
| JWT sign/verify | Hand-rolled HMAC + base64 | `@nestjs/jwt` | Expiry checking, HS256, `sub` claims, async API; hand-rolled JWTs are a classic CVE source (alg confusion) |
| Normalization + scoring | Reimplementing label→canonical mapping or weighted scoring in the API | `@fit/measurements.normalizeChart` + `@fit/fit-engine.evaluate` | R002/R003 are Phase 1 shipped logic; D-01 mandates the API call them; duplicating breaks determinism (R020) and the module-boundary gate bans engine logic in apps |
| Postgres access | Raw `pg` queries in controllers | Prisma client (packages/db) | Type-safe CRUD, migrations, JSON column support; raw SQL for V1 CRUD is more code with no benefit |
| UUID generation | Custom random-id generator | `@default(uuid())` in Prisma schema (D-08) | DB-native v4 UUIDs; consistent, no code path to get wrong |
| Structured error body | Per-controller `res.status().json()` | Global exception filter (APP_FILTER) | One normalization point; controllers throw typed exceptions; consistent contract for Phase 3 consumers |
| CORS handling | `app.enableCors()` with no config | Callback-based origin config | Extension origins are `chrome-extension://` — default `origin: true` (reflect any origin) or fixed arrays break the extension/web flows |

**Key insight:** every "don't hand-roll" item here is a security- or correctness-critical primitive (hashing, JWT, validation, ORM) that the ecosystem has already hardened. This phase's real engineering is orchestration — wiring Phase 1's pure packages, the Prisma service, and the auth boundary together behind DTO-validated endpoints.

## Common Pitfalls

### Pitfall 1: Prisma 7 ≠ Prisma 5/6 (driver adapters, prisma.config.ts, prisma-client generator)
**What goes wrong:** Following pre-2025 Prisma tutorials — `datasource { url = env("DATABASE_URL") }`, `new PrismaClient()`, `import { PrismaClient } from '@prisma/client'` — all fail on Prisma 7.9.1.
**Why it happens:** v7 made the `prisma-client` generator (custom output, plain TS) the default, deprecated `prisma-client-js`, moved the datasource URL to `prisma.config.ts`, and required driver adapters.
**How to avoid:** Use the Pattern 5 scaffolding verbatim. Add `prisma generate` as an Nx target and make api build/serve depend on it.
**Warning signs:** "The generator `prisma-client-js` is deprecated", "argument `url` not found", "PrismaClient is not a constructor", or generated code missing after fresh clone.

### Pitfall 2: `@nx/nest` generator has NO vitest option and sets `globalPrefix: 'api'`
**What goes wrong:** `nx g @nx/nest:application` offers only `jest|none` for unit and e2e runners (verified in the 23.1.1 schema.json), conflicting with the repo's Vitest 4 standard. Generated `main.ts` serves under `/api`.
**Why it happens:** The Nest plugin predates Nx's vitest support for this generator; `api` is the Nx convention.
**How to avoid:** Generate with `--unitTestRunner=none --e2eTestRunner=none`, then run `@nx/vitest:configuration` (project, testEnvironment node). Change `setGlobalPrefix('v1')` immediately.
**Warning signs:** `jest.config` files appearing in a vitest repo; e2e tests silently not collected.

### Pitfall 3: Missing `experimentalDecorators`/`emitDecoratorMetadata` in the app tsconfig
**What goes wrong:** Nest DI and DTO decorators fail at runtime — "Cannot resolve dependency", or ValidationPipe decorators silently no-op. The generated `tsconfig.app.json` (module commonjs, types node) does not enable decorator metadata; the base `tsconfig.base.json` doesn't either.
**Why it happens:** Nest relies on legacy decorators + `emitDecoratorMetadata`; the Nx Nest template historically relied on the base config having them (our custom base does not — it was built for pure libs).
**How to avoid:** Add `"experimentalDecorators": true, "emitDecoratorMetadata": true` to `apps/api/tsconfig.app.json` and `tsconfig.spec.json` (or an app-level base override).
**Warning signs:** `Cannot resolve dependency` at bootstrap; DTO validation passes everything.

### Pitfall 4: Nested DTO arrays and enums silently passing validation
**What goes wrong:** `requirements[]` (MeasurementRequirement with type union, min/max/target/tolerance/weight/required) and `sizes[].rows[]` (StructuredSizeRow) pass as empty/incorrect shapes unless every nesting level has `@ValidateNested` + `@Type` and the union enums use `@IsIn([...])`/`@IsEnum`.
**Why it happens:** class-transformer does not instantiate nested array elements without explicit `@Type`; `@IsEnum` needs the actual union.
**How to avoid:** Mirror `@fit/types` unions with `@IsIn(['chest','shoulder',...])` etc.; annotate every array level. Consider a `CustomValidation` helper for the evaluate DTO's XOR (`fitProfileId` OR `profile`).
**Warning signs:** Invalid `type: 'xyz'` accepted; `requirements` empty array accepted when it should be required `@ArrayMinSize(1)`.

### Pitfall 5: TypeScript 6 alias × NestJS version compat
**What goes wrong:** `typescript` is aliased to TS 6.0.x (API) and `@typescript/native` to TS 7.0.2 (binary) per D007. NestJS 11 + `@nestjs/schematics` may emit warnings or subtle incompatibilities with the newer compiler API (e.g. `emitDecoratorMetadata` changes).
**Why it happens:** Nest pins broad TS ranges; the workspace deliberately rides the TS 6/7 boundary.
**How to avoid:** Keep the alias as-is (Phase 1 retired the tooling risk); verify at Wave 0 with a smoke `nx run api:build`. If decorator metadata misbehaves, the escape hatch is adding `"types": ["node"]` + explicit decorator flags in the app tsconfig (Pitfall 3).
**Warning signs:** tsc errors mentioning `experimentalDecorators`/`emitDecoratorMetadata` only in the app project.

### Pitfall 6: argon2 native module build on Windows
**What goes wrong:** `argon2` uses `node-gyp-build`: it installs a prebuilt N-API binary if available, else compiles from source (requires Visual Studio Build Tools + Python). A failed build surfaces as `ERR_MODULE_NOT_FOUND` or a `node-gyp` error during `pnpm install`.
**Why it happens:** Native addon; no prebuild for the exact platform/Node combination → source compile.
**How to avoid:** Try `pnpm add argon2` first (N-API prebuilds usually cover win32-x64 Node 24). Fallback: `bcryptjs` (pure JS, zero native) or `bcrypt` (older prebuilds). Keep the hashing behind a small `PasswordHasher` interface so swapping is a one-file change. Add `argon2: true` to `allowBuilds` if pnpm blocks it.
**Warning signs:** `node-gyp` / `prebuild-install` errors during install; `require('argon2')` throws at runtime.

### Pitfall 7: Refresh-token design creep
**What goes wrong:** Implementing DB-backed refresh tokens, rotation tables, revocation lists, and httpOnly cookie flows in Phase 2 — the exact complexity CONTEXT defers to Phase 7.
**Why it happens:** Auth tutorials push "production-grade" patterns that V1 localhost doesn't need.
**How to avoid:** Ship the Phase 2 minimum per D-05: access JWT (15m) + refresh JWT (7d, separate secret), `POST /v1/auth/refresh` returning a new pair, no server-side storage/revocation. Document the Phase 7 hardening hook (a `refreshTokenVersion` int on User if rotation is ever needed).
**Warning signs:** New DB tables for tokens, cookie middleware, or multi-token-per-user logic appearing in the plan.

### Pitfall 8: e2e tests hitting the dev database
**What goes wrong:** Integration tests truncate/duplicate real local data, or fail because Postgres isn't running when `nx test api` runs in CI/clean checkout.
**Why it happens:** PrismaService reads `DATABASE_URL` at construction; tests that spin the full app module connect to whatever that points at.
**How to avoid:** Test DB via compose test profile (recommended) or Testcontainers (alternative) — see Validation Architecture. Tests must set `DATABASE_URL` to the test database before app init.
**Warning signs:** Tests failing with `connection refused` on a machine without docker running; leftover rows between runs.

## Code Examples

### DTO for evaluate (mirrors `StructuredSizeRow[]`, not `RawSizeRow[]` — D-01 precision)
```typescript
// apps/api/src/app/fit/dto/structured-size-row.dto.ts
// IMPORTANT (D-01 precision): normalizeChart accepts StructuredSizeRow[] (label + value/min/max + unit
// + optional minUnit/maxUnit/raw fields). The wire DTO must mirror THAT shape — the @fit/measurements
// index.ts exports both RawSizeRow and StructuredSizeRow, but normalizeChart's signature is
// normalizeChart(rows: StructuredSizeRow[]). This is what the Phase 3 extension will send.
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class StructuredMeasurementRowDto {
  @IsString() label: string;
  @IsOptional() @IsNumber({ allowInfinity: false, allowNaN: false }) value?: number;
  @IsOptional() @IsNumber({ allowInfinity: false, allowNaN: false }) @Min(0) min?: number;
  @IsOptional() @IsNumber({ allowInfinity: false, allowNaN: false }) @Min(0) max?: number;
  @IsOptional() @IsIn(['cm', 'in']) unit?: 'cm' | 'in';
  @IsOptional() @IsIn(['cm', 'in']) minUnit?: 'cm' | 'in';
  @IsOptional() @IsIn(['cm', 'in']) maxUnit?: 'cm' | 'in';
  @IsOptional() @IsString() rawLabel?: string;
  @IsOptional() @IsString() rawValue?: string;
}

export class StructuredSizeRowDto {
  @IsString() sizeLabel: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => StructuredMeasurementRowDto)
  rows: StructuredMeasurementRowDto[];
}
```

### Fit service — the D-01/D-02/D-03 orchestration
```typescript
// apps/api/src/app/fit/fit.service.ts
import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { normalizeChart, type NormalizedMeasurement, type NormalizedSize, type Diagnostic } from '@fit/measurements';
import { evaluate } from '@fit/fit-engine';
import type { FitProfile, Product, ProductSize, SizeMeasurement, FitEvaluation, MeasurementRequirement } from '@fit/types';
import { CANONICAL_UNIT } from '@fit/types';
import { ErrorCodes } from '../common/errors/error-codes';
import { FitProfilesService } from '../fit-profiles/fit-profiles.service';
import { EvaluateDto } from './dto/evaluate.dto';

@Injectable()
export class FitService {
  constructor(private readonly profilesService: FitProfilesService) {}

  async evaluate(dto: EvaluateDto, userSub?: string): Promise<FitEvaluation> {
    const profile: FitProfile = dto.fitProfileId
      ? await this.profilesService.getOwnedProfile(dto.fitProfileId, userSub!) // D-06 ownership
      : this.profilesService.toDomainProfile(dto.profile!);                     // anonymous inline (D-06)

    // Stage 1 (D-01): normalize raw seller rows inside the API
    const result = normalizeChart(dto.sizes);
    if (result.fail) {
      throw new UnprocessableEntityException({ code: ErrorCodes.UNPARSEABLE_CHART, message: 'No usable sizes could be parsed' }); // D-03
    }

    // Map NormalizedSize[] → ProductSize[] (canonical cm — engine contract)
    const sizes: ProductSize[] = result.sizes.map((s: NormalizedSize) => ({
      id: `${s.label}_normalized`,          // ephemeral (D-10 stateless)
      productId: dto.product.id,
      label: s.label,
      measurements: s.measurements.map((m: NormalizedMeasurement): SizeMeasurement => ({
        type: m.type,
        value: m.value, min: m.min, max: m.max,
        unit: CANONICAL_UNIT,               // engine requires cm input
        rawLabel: m.rawLabel, rawValue: m.rawValue,
      })),
      source: 'text',
    }));

    // Stage 2 (D-01): deterministic engine — never an LLM (R002/R020)
    const evaluation = evaluate(profile, this.toProduct(dto.product), sizes);

    // D-02: merge normalization diagnostics into warnings
    const diagnosticWarnings = result.diagnostics
      .filter((d: Diagnostic) => d.severity !== 'info')
      .map((d: Diagnostic) => `${d.code}: ${d.message}`);
    return { ...evaluation, warnings: [...evaluation.warnings, ...diagnosticWarnings] };
  }

  private toProduct(p: EvaluateDto['product']): Product {
    return { id: p.id, marketplace: p.marketplace, url: p.url, title: p.title }; // discretion: id generated/derived by API
  }
}
```

### Profile CRUD with ownership (D-06) + cm canonicalization (D-09)
```typescript
// apps/api/src/app/fit-profiles/fit-profiles.service.ts (excerpt)
import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '@fit/db';
import type { FitProfile, MeasurementRequirement } from '@fit/types';
import { IN_TO_CM } from '@fit/measurements'; // or @fit/measurements toCm

@Injectable()
export class FitProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string) {
    return this.prisma.fitProfile.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  async getOwnedProfile(id: string, userId: string) {
    // CHOSEN PATTERN (review finding): findFirst({ where: { id, userId } }) — fail-closed
    // Returns null for both not-found and not-owner; caller always gets 404 PROFILE_NOT_FOUND
    // NOT findUnique + compare (which reveals existence via 403 vs 404)
    const p = await this.prisma.fitProfile.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException({ code: 'PROFILE_NOT_FOUND' });
    return p;
  }

  toDomainProfile(row: { name: string; garmentCategory: string; preferredFit: string; unit: 'cm' | 'in'; requirements: MeasurementRequirement[] }): FitProfile {
    // D-09: requirements arrive canonical-cm from the DTO layer (converted at the boundary when
    // the client sent unit 'in'); profile.unit stays display-only.
    return {
      id: '', userId: '', // filled by the caller or DB
      name: row.name,
      garmentCategory: row.garmentCategory as FitProfile['garmentCategory'],
      preferredFit: row.preferredFit as FitProfile['preferredFit'],
      unit: row.unit,
      requirements: row.requirements,
    };
  }
}
```

### Docker Compose (R013)
```yaml
# docker/docker-compose.yml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: fit
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-fit}
      POSTGRES_DB: fit
    ports:
      - "5432:5432"
    volumes:
      - fit_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U fit -d fit"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 10s

  api:
    build:
      context: ..
      dockerfile: docker/api/Dockerfile
    environment:
      DATABASE_URL: postgresql://fit:${POSTGRES_PASSWORD:-fit}@postgres:5432/fit
      JWT_SECRET: ${JWT_SECRET:?set JWT_SECRET in .env}
      REFRESH_TOKEN_SECRET: ${REFRESH_TOKEN_SECRET:?set REFRESH_TOKEN_SECRET in .env}
      PORT: 3000
    ports:
      - "3000:3000"
    depends_on:
      postgres:
        condition: service_healthy        # waits for pg_isready
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:3000/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

volumes:
  fit_pgdata:
```
Key conventions (verified against docs.docker.com/reference/compose-file/services): long-form `depends_on.condition: service_healthy` gates API start on Postgres readiness; healthchecks use `test: ["CMD", ...]`; `.env` at repo root feeds `${VAR}` interpolation; api reaches postgres via the compose service name `postgres` (not localhost). Redis deliberately absent (deferred Phase 6).

### Health endpoint
```typescript
// apps/api/src/app/health/health.controller.ts
@Controller('v1/health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Public()
  async health() {
    await this.prisma.$queryRaw`SELECT 1`; // DB reachability — R013 success criterion #5
    return { status: 'ok', db: 'up', engineVersion: ENGINE_VERSION };
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Prisma `prisma-client-js` → node_modules | `prisma-client` generator → custom output, plain TS | Prisma 7 (2025) | Generated client is committed-gitignored TS in `packages/db/src/generated`; build must run `prisma generate` first |
| Prisma built-in engine connection | Driver adapters (`@prisma/adapter-pg`) | Prisma 7 (2025) | `new PrismaClient({ adapter })` is mandatory; `pg` becomes a direct dependency |
| `url = env()` in schema.prisma | `prisma.config.ts` `defineConfig` | Prisma 7 (2025) | CLI needs dotenv loaded manually; URL moves to config file |
| `@nx/vitest` unavailable in Nest generator | Generator only supports jest; add vitest via `@nx/vitest:configuration` | Nx 23 | One extra generator call; vitest.config.mts + tsconfig.spec + test target |
| bcrypt as default hash | argon2 (Argon2id) | OWASP guidance, ~2023+ | Argon2id is the recommended KDF; bcrypt fine but legacy |
| `@nx/nest` generator default prefix `api` | Contract prefix `v1` | — | Must override `setGlobalPrefix('v1')` per API_CONTRACT |

**Deprecated/outdated:**
- `prisma-client-js` generator: deprecated in Prisma 7 — do not use.
- NestJS 10: still supported by `@nx/nest` (>=10 <12) but 11.2.1 is current — use 11.
- Passport-based auth tutorials: still valid but unnecessary ceremony for this V1 (hand-rolled guard is docs-supported).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `@nestjs/*@11.2.x` resolves cleanly with the repo's TS 6.0.2 API alias + TS 7.0.2 binary (D007) | Pitfall 5 | If Nest 11 needs a TS feature the alias lacks, app build fails at Wave 0 — mitigate with smoke build as first task |
| A2 | Prisma 7.9.1 generated client compiles under `tsconfig.base.json` (`module: nodenext`, `isolatedModules`, `composite`) without config surgery | Pattern 5 | Generated TS may need `moduleFormat: 'esm'` or `importFileExtension: 'ts'` (docs mention tsx interplay) — planner should include a Wave-0 generate+typecheck spike |
| A3 | Node 24 has N-API prebuilds for `argon2@0.45.1` on win32-x64 (install succeeds without VS Build Tools) | Pitfall 6 | If prebuild missing, `pnpm install` fails; fallback `bcryptjs` (pure JS) behind a `PasswordHasher` interface |
| A4 | Refresh token as a second JWT (separate secret, 7d) without DB storage/revocation is acceptable for localhost V1 | Pattern 2 | If the owner wants multi-session revocation, add a `refreshTokenVersion` on User in Phase 7 (deferred per CONTEXT) — Phase 2 shape unchanged |
| A5 | `docker/postgres:17-alpine` is a good default; R013 has no pinned Postgres version | Docker Compose | Postgres major drift is a non-issue for local dev; pinned by the compose file |
| A6 | CORS accepting any `chrome-extension://` origin is fine for localhost V1 | Pattern 4 | If the extension ID leaks, a hostile local extension could call the API — acceptable risk on a local-only service; tighten in Phase 3/7 |
| A7 | The evaluate request's `sizes` are `StructuredSizeRow[]` (the `normalizeChart` input), which is the Phase 1 D-11 contract the discussion log references — D-01's "RawSizeRow[]" naming is loose | Code Examples | If Phase 3 sends a genuinely different shape, the DTO must be adapted — but both types are nearly identical and `StructuredSizeRow` is what normalizeChart consumes |
| A8 | Vitest 4 (via `@nx/vitest:configuration`) runs Nest e2e specs with supertest correctly under the repo's `testMode: watch` plugin config | Validation Architecture | If the plugin's inferred `test` target misses `*.e2e-spec.ts`, adjust vitest include globs — verified the plugin's schema supports testEnvironment node |

## Open Questions (RESOLVED)

1. **`packages/config` — create in this phase or defer?**
   - What we know: handoff lists `packages/config` as a target package; nothing requires it yet — `@nestjs/config` in `apps/api` reads env directly.
   - What's unclear: whether config belongs in a shared package now (Phase 3 web + extension won't run on the API's Nest config).
   - Recommendation: defer `packages/config` to Phase 3 (when a second consumer appears); Phase 2 uses `@nestjs/config` inside `apps/api` only. Flag to user if they want it now.
   - **RESOLVED:** deferred as recommended — Phase 2 ships without `packages/config` (plan 02-01 Task 2 uses `@nestjs/config` in apps/api only); revisit in Phase 3 when the web/extension consumer appears.

2. **`measurements[]` response mapping detail (discretion item)**
   - What we know: `FitEvaluation.measurements` (MeasurementEvaluation: type/status/score/weight/explanation) maps 1:1 to the API_CONTRACT response `measurements[]`.
   - What's unclear: whether per-size rejected-row diagnostics (D-02) should also set `status: 'unavailable'` on the corresponding measurement type when a row was rejected vs. simply missing.
   - Recommendation: rejected row → measurement excluded from the size + a warning; the engine already marks missing requirements `unavailable`. Keep it: warnings carry the diagnostic; measurements reflect the engine's verdict.
   - **RESOLVED (plan 02-04 Task 1):** per-size rejected-row diagnostics flow into `warnings[]` via the `${code}: ${message}` mapping (OQ2); measurements reflect the engine's verdict — rejected rows excluded from the size, missing requirements `unavailable`.

3. **`product.id` generation (discretion item)**
   - What we know: `@fit/types Product.id` is a required string; the evaluate request's product metadata may not carry an id.
   - What's unclear: source of the id — client-supplied, or derived (e.g. hash of marketplace+url)?
   - Recommendation: accept `product.id` when present, else derive a stable id from `marketplace + url` (e.g. short hash) — stateless per D-10; Phase 4/5 caching (R010) will key on it.
   - **RESOLVED (plan 02-04 Task 1):** accept client-supplied `product.id` when present, else derive a stable id from `marketplace + url` via a short deterministic hash (exact derivation documented in the plan summary) — stateless per D-10; Phase 4/5 caching keys on it.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | NestJS 11 runtime (requires ≥20) | ✓ | v24.18.0 | — |
| pnpm | Install/workspace | ✓ | 11.15.1 | — |
| Docker Engine | compose api+postgres; test DB | ✓ | 29.6.2 (daemon running) | — |
| Docker Compose | R013 compose file | ✓ | v5.3.1 | — |
| Nx | Generators, targets | ✓ | 23.1.1 | — |
| Postgres (host-installed) | Dev/test DB | ✗ | — | Docker compose `postgres` service (the intended path — R013) |
| Visual Studio Build Tools | argon2 source build (only if prebuild missing) | ✗ (not verified) | — | `bcryptjs` pure-JS fallback |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** host Postgres (use compose service); native build tools for argon2 (bcryptjs fallback, A3).

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 4 via `@nx/vitest` (repo standard; `testTargetName: test` inferred from nx.json plugin) |
| Config file | `apps/api/vitest.config.mts` (via `@nx/vitest:configuration`; alias `@fit/*` to `src/index.ts` like `packages/fit-engine` does) |
| Quick run command | `nx test api` |
| Full suite command | `nx run-many -t typecheck build test lint` (repo root `check`) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| R001 | Profile CRUD: create/list/get/patch/delete happy path + 404 + ownership 403 | integration (supertest vs test DB) | `nx test api -- src/app/fit-profiles/fit-profiles.e2e-spec.ts` | ❌ Wave 0 |
| R001 | DTO validation rejects malformed profile (bad type union, missing required, negative values) | integration | same | ❌ Wave 0 |
| R006 | register → argon2 hash stored (never plaintext); login → JWT; wrong password 401 | integration + unit | same | ❌ Wave 0 |
| R006 | evaluate with `fitProfileId` requires auth; other user's profile → 403 | integration | same | ❌ Wave 0 |
| R006 | anonymous evaluate with inline profile works without token | integration | same | ❌ Wave 0 |
| R006 | no LLM SDK importable into the app (module-boundary lint) | lint (enforce-module-boundaries) | `nx lint api db` | ✅ gate exists (T03), extend for `scope:infra` |
| R013 | compose `docker compose up` → `/v1/health` 200 + DB up | smoke (manual/scripted) | `pnpm docker:health` or manual curl | ❌ Wave 0 |
| R013 | evaluate returns `recommendedSize`, `score`, `confidence`, `measurements[]`, `warnings[]`, `engineVersion` | integration | `nx test api` | ❌ Wave 0 |
| R002/R020 (guard) | evaluate output identical for identical input; deterministic (calls `@fit/fit-engine`) | unit (service-level, mock Prisma) | `nx test api` | ❌ Wave 0 |

**Test DB strategy (recommended):** Docker Compose **test profile** — a second compose file (`docker/docker-compose.test.yml`) or a `test` service overriding `DATABASE_URL` to a `fit_test` database on the same postgres container. This reuses the R013 postgres service, avoids nested-Docker (Testcontainers) complexity on the owner's Windows machine, and is the simplest thing that satisfies "run against a test DB." Alternative: `@testcontainers/postgresql` 12.1.0 if tests must be self-contained without a running compose stack.

**E2E pattern:** `@nestjs/testing` `Test.createTestingModule({ imports: [AppModule] }).compile()` → `app.createNestApplication()` → `request(app.getHttpServer()).get('/v1/fit-profiles')` (supertest) — NestJS docs pattern, runner-agnostic so Vitest works.

### Sampling Rate
- **Per task commit:** `nx test api`
- **Per wave merge:** `nx run-many -t typecheck build test lint`
- **Phase gate:** Full suite green before `/gsd-verify-work` + `docker compose up` health check passes

### Wave 0 Gaps
- [ ] `apps/api/vitest.config.mts` + `tsconfig.spec.json` — add via `@nx/vitest:configuration` after app generation
- [ ] `apps/api/src/app/**/*.e2e-spec.ts` — supertest integration specs (profile CRUD, auth, evaluate)
- [ ] `packages/db` — schema, `prisma generate`, `prisma migrate dev` initial migration, `PrismaService` unit test
- [ ] Test DB fixture — compose test profile + `DATABASE_URL` override
- [ ] `eslint.config.mjs` — `scope:infra` tag + constraint extension
- [ ] Smoke: `nx run api:build` (Pitfalls 3/5) + `nx run db:prisma-generate` (Pitfall 1) as the first plan's Wave 0

## Security Domain

> `workflow.nyquist_validation` not explicitly false in `.planning/config.json` — security domain included.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | email+password + argon2id hashing; JWT via `@nestjs/jwt` (HS256, secrets from env); `UnauthorizedException` on failure; R006 |
| V3 Session Management | yes (minimal) | Access (15m) + refresh (7d) JWT per D-05; no server-side session store in Phase 2; revocation deferred to Phase 7 |
| V4 Access Control | yes | D-06 ownership — every profile query includes `where: { id, userId }`; `AuthGuard` sets `request.user`; `ForbiddenException` (403) for cross-user access |
| V5 Input Validation | yes | global `ValidationPipe` (whitelist + forbidNonWhitelisted + transform); class-validator DTOs; `@IsIn` unions mirroring `@fit/types`; payload size guard via `bodyParser` limits or pipe |
| V6 Cryptography | yes | argon2id for passwords (never hand-rolled, never reversible encryption); JWT HS256 with env-managed secrets; **no custom crypto** |

### Known Threat Patterns for NestJS + Prisma stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| IDOR — other user's profile via `GET /v1/fit-profiles/:id` or `fitProfileId` on evaluate | Elevation of Privilege | Ownership check `profile.userId === request.user.sub` before every read/write (D-06); Prisma `findFirst({ where: { id, userId } })` to fail closed |
| Mass assignment via unknown body properties | Tampering | `whitelist: true` + `forbidNonWhitelisted: true` strips/rejects unknown DTO fields |
| Password hash exfiltration | Information Disclosure | Store only argon2id hash; never return `passwordHash` from any endpoint (spread-omit in the user mapper); no logging of hash |
| JWT secret leakage / weak secret | Spoofing | Secrets only from env (`JWT_SECRET`, `REFRESH_TOKEN_SECRET`); compose `:?` required-var syntax fails fast; `.env` gitignored; HS256 with ≥32-byte secrets |
| LLM credential exposure to extension | Information Disclosure | Zero LLM SDKs in Phase 2 scope (module-boundary gate bans `@google/genai` etc. from scope:pure; nothing imports them in apps/api either) — R006's "LLM credentials never reach the extension" holds by construction |
| SQL injection | Tampering | Prisma parameterized queries (no raw interpolation in app code; `$queryRaw` with tagged template only for health check `SELECT 1`) |
| DoS via oversized chart payload | Denial of Service | DTO `@ArrayMaxSize`/`@MaxLength` on sizes/rows/labels; normalizeChart has no internal cap for structured rows — the API DTO is the enforcement point (mirror `parseChartText`'s 10k-unit DoS guard at the boundary) |
| Refresh-token replay (if stolen) | Spoofing | Phase 2 accepts risk (localhost V1, deferred to Phase 7 per CONTEXT); document that refresh secret must differ from access secret |

## Sources

### Primary (HIGH confidence — verified via official docs/registry)
- [VERIFIED: npm registry] — All package versions via `npm view` (2026-08-15): @nestjs/* 11.2.1, prisma 7.9.1, @nx/nest 23.1.1, @nestjs/jwt 11.0.2, argon2 0.45.1, supertest 7.2.2, etc.
- [VERIFIED: npm registry] — `@nx/nest@23.1.1` tarball inspected: application generator schema (jest|none runners), `globalPrefix 'api'` main.ts template, webpack bundler wiring, versions.js (Nest ^11.0.0, min 10.0.0), ensure-dependencies (acknowledges @nestjs/core build script)
- [VERIFIED: npm registry] — `@nx/node@23.1.1` tarball inspected: tsconfig.app.json (module commonjs), webpack/esbuild target builders
- [VERIFIED: npm registry] — `@nx/vitest@23.1.1` tarball inspected: `configuration` generator schema (project, testEnvironment node, coverageProvider v8, compiler babel|swc)
- [CITED: prisma.io/docs] — Prisma 7: `prisma-client` generator (custom output, plain TS, required), driver adapters (PrismaPg + `new PrismaClient({ adapter })`), `prisma.config.ts` `defineConfig`, Json→jsonb, `@default(uuid())`, prisma migrate dev workflow, datasource url in config not schema
- [CITED: docs.nestjs.com (github raw)] — ValidationPipe options (whitelist/forbidNonWhitelisted/transform/exceptionFactory/errorHttpStatusCode), DTO-as-class requirement, ParseArrayPipe/`@Type` nesting
- [CITED: docs.nestjs.com (github raw)] — Authentication chapter: JwtModule.register, signAsync/verifyAsync, AuthGuard pattern, @Public() + Reflector, global guard via APP_GUARD, plaintext-password warning
- [CITED: docs.nestjs.com (github raw)] — Exception filters: HttpException contract, built-in exceptions incl. UnprocessableEntityException, custom filter + APP_FILTER + BaseExceptionFilter inheritance
- [CITED: docs.nestjs.com (github raw)] — CORS: `app.enableCors()`, express cors options
- [CITED: docs.nestjs.com (github raw)] — Testing: Test.createTestingModule, supertest `request(app.getHttpServer())`, overrideProvider, APP_GUARD override pattern
- [CITED: docs.docker.com] — Compose services reference: healthcheck, depends_on long syntax (`service_healthy`), env_file/environment precedence, ports, volumes

### Secondary (MEDIUM confidence)
- [VERIFIED: codebase] — Phase 1 packages read directly: `normalizeChart(rows: StructuredSizeRow[])`, `evaluate(profile, product, sizes, config)`, `@fit/types` shapes, `ENGINE_VERSION`, `PARSER_VERSION`, `Diagnostic`/`NormalizeResult`, tsconfig.base paths, eslint gate config, pnpm-workspace allowBuilds, Phase 1 vitest.config.mts pattern
- [CITED: nx.dev] — `@nx/nest` generators reference (application options incl. unitTestRunner/e2eTestRunner enums)
- [VERIFIED: npm registry] — package-legitimacy audit output (all packages real repos, high downloads)

### Tertiary (LOW confidence — validation suggested)
- [ASSUMED] — Node 24 argon2 N-API prebuild availability on win32-x64 (A3)
- [ASSUMED] — TS 6.0.2 API alias compatibility with Nest 11 decorator metadata (A1)
- [ASSUMED] — Prisma 7 generated client compiles under the repo's nodenext/composite base without config changes (A2)

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM — versions verified against npm registry + official docs; the remaining uncertainty is cross-package resolution (A1/A2/A3), which Wave 0 smoke builds retire
- Architecture: MEDIUM — patterns sourced from official NestJS docs + inspected Nx generator internals + Phase 1 code; D-01 contract precision (StructuredSizeRow vs RawSizeRow) resolved from the actual shipped signature
- Pitfalls: MEDIUM — Prisma 7 breaking changes and generator limitations verified from primary sources; Windows native-build risk and TS-alias interplay are environment-dependent (flagged as assumptions)

**Research date:** 2026-08-15
**Valid until:** 2026-09-14 (30 days — NestJS/Prisma majors move ~yearly; Nx pinned at 23.1.1 by D007)
