---
phase: 07-hardening
plan: 03
subsystem: api
tags: [pino, nestjs-pino, structured-logging, json, stdout, vitest]

# Dependency graph
requires:
  - phase: 02-api
    provides: AppModule bootstrap sequence (ConfigModule-first ordering), WorkerModule headless ApplicationContext pattern
  - phase: 05-ai-fallback
    provides: ExtractionService with aiFallbackLogLine/aiFallbackErrorLine helpers (replaced by pino object-first calls)
  - phase: 06-async-extraction
    provides: ExtractionProcessor with Logger import from @nestjs/common (replaced by nestjs-pino)
provides:
  - LoggerModule.forRoot({ pinoHttp: { level: 'info' } }) in AppModule + WorkerModule
  - Pino-backed Logger injected into ExtractionService + ExtractionProcessor (replaces new Logger)
  - Plain pino JSON to stdout in ALL environments (no transport target configured — deliberate)
  - apps/worker/src/app/playwright-extraction.ts lint fix (pre-existing empty arrow)
affects: [07-04-metrics (independent area), verify-work (R012 SC3 structured logging coverage)]

# Tech tracking
tech-stack:
  added: ["nestjs-pino@4.6.1", "pino@10.3.1"]
  patterns:
    - "LoggerModule.forRoot({ pinoHttp: { level: 'info' } }) in both API and worker bootstraps — plain JSON stdout, NO transport target (pino loads transports in a worker thread; undeclared target crashes bootstrap at runtime)"
    - "nestjs-pino Logger injected via constructor DI — never `new Logger(ClassName.name)`"
    - "Object-first structured logging: this.logger.log({ event, ... }, 'message') preserving fixed-field no-secret contract"
    - "Worker headless ApplicationContext: LoggerModule imported by WorkerModule + Logger injected (Pitfall 3)"

key-files:
  created: []
  modified:
    - apps/api/src/app/app.module.ts
    - apps/worker/src/main.ts
    - apps/worker/src/app/worker.module.ts
    - packages/extraction-core/src/extraction.service.ts
    - apps/worker/src/app/extraction.processor.ts
    - apps/worker/src/app/playwright-extraction.ts (lint fix)
    - apps/api/package.json
    - apps/worker/package.json
    - packages/extraction-core/package.json
    - pnpm-lock.yaml

key-decisions:
  - "NO pino-pretty transport configured in ANY environment: pino loads transports in a worker thread, so an undeclared target fails module resolution and throws during bootstrap — a failure class typecheck/lint/build gates cannot catch. pino-pretty is also absent from the workspace and from the RESEARCH Package Legitimacy Audit. Plain pino JSON to stdout is identical behavior, natively consumed by the Docker Compose log driver."
  - "Worker catch-path console.error REMAINS console.error deliberately — it runs before DI/the pino logger exists and therefore cannot use it; this is the only sanctioned console statement in worker main.ts."
  - "nestjs-pino declared in extraction-core package.json alongside pino — extraction.service.ts imports Logger from nestjs-pino, so extraction-core must DECLARE it or typecheck/module resolution fails under pnpm's isolated node_modules."
  - "aiFallbackLogLine/aiFallbackErrorLine helpers DELETED — replaced by inline object-first logger calls preserving the same fixed-field contract (event, method, model, success, reason / event, method, message)."

patterns-established:
  - "Plain pino JSON stdout contract: no transport target in any environment; developers pipe through `npx pino-pretty` outside the workspace"
  - "Object-first structured logging: logger.log({ event, ... }, 'message') — fixed fields only, never secrets/image bytes/chart text"

requirements-completed: []  # R012 declared by plans 07-01..07-06; shared-ID gate keeps it open until the LAST declaring plan finishes

coverage:
  - id: C1
    description: "API and worker emit structured JSON logs to stdout (pino), queryable by field (e.g. event) — plain pino JSON in ALL environments, no transport target configured"
    requirement: R012
    verification:
      - kind: other
        ref: "grep gate: no 'pino-pretty' in apps/api/src or apps/worker/src (only in comments)"
        status: pass
      - kind: other
        ref: "npx nx run-many -t typecheck -p api,worker,extraction-core"
        status: pass
    human_judgment: false
  - id: C2
    description: "Fixed-field no-secret contract preserved: no GEMINI_API_KEY, image bytes, or full chart text in log fields"
    requirement: R012
    verification:
      - kind: other
        ref: "grep gate: no aiFallbackLogLine/aiFallbackErrorLine/new Logger(ExtractionProcessor/new Logger(ExtractionService in extraction.service.ts or extraction.processor.ts"
        status: pass
      - kind: other
        ref: "Object-first calls use same fixed fields (event, method, model, success, reason / event, method, message) — code inspection"
        status: pass
    human_judgment: false
  - id: C3
    description: "Business behavior unchanged: replacing the logger does not change normalize/cache/worker outcomes"
    requirement: R012
    verification:
      - kind: other
        ref: "npx nx build worker succeeds (headless ApplicationContext picks up pino)"
        status: pass
      - kind: other
        ref: "npx nx run-many -t typecheck -p api,worker,extraction-core passes"
        status: pass
    human_judgment: true
    rationale: "No e2e tests exercise the full normalize→cache→worker pipeline end-to-end with pino active; behavioral equivalence is asserted by typecheck + build gates but not by integration tests"

duration: 22 min
completed: 2026-08-23
---

# Phase 7 Plan 03: Structured Logging Summary

Pino-backed structured JSON logging wired into API and worker via nestjs-pino, replacing default `new Logger` instances in ExtractionService and ExtractionProcessor. Plain pino JSON to stdout in ALL environments (no transport target configured — deliberate). Fixed-field no-secret contract preserved.

## Accomplishments

- **LoggerModule.forRoot** added to `AppModule` (apps/api/src/app/app.module.ts) and `WorkerModule` (apps/worker/src/app/worker.module.ts) — plain pino JSON, `level: 'info'`, no transport target.
- **Worker bootstrap** (apps/worker/src/main.ts): `console.log('[worker] extraction worker initialized')` replaced with `app.get(Logger).log({ event: 'worker_initialized' }, '[worker] extraction worker initialized')`. Pre-init `console.error` catch-path deliberately retained (runs before DI).
- **ExtractionService** (packages/extraction-core/src/extraction.service.ts): `new Logger(ExtractionService.name)` replaced with injected `Logger` from nestjs-pino; `aiFallbackLogLine`/`aiFallbackErrorLine` helpers deleted; inline object-first calls preserve the same fixed-field contract.
- **ExtractionProcessor** (apps/worker/src/app/extraction.processor.ts): `new Logger(ExtractionProcessor.name)` replaced with injected `Logger`; error log converted to object-first form.
- **Deps**: `nestjs-pino@4.6.1` + `pino@10.3.1` added to apps/api, apps/worker, and packages/extraction-core.
- **Pre-existing lint fix**: `playwright-extraction.ts:60` empty arrow function (Phase 06) given a comment body.

## Deviations from Plan

- **[Rule 3 - Blocker] Pre-existing worker lint error in playwright-extraction.ts** — Found during: Task 1 verification | Issue: `.catch(() => {})` at line 60 failed `@typescript-eslint/no-empty-function` (worker:lint gate red). | Fix: added comment body inside the callback — semantics unchanged. | Files modified: `playwright-extraction.ts` | Verification: `npx eslint apps/worker/src/app/playwright-extraction.ts` 0 errors | Commit: f71e12a.
- **[Rule 3 - Blocker] Pre-existing api lint errors in auth-security.spec.ts** — Found during: Task 1 verification | Issue: empty method `on` and empty promise executor in the 07-02 spec file failed `@typescript-eslint/no-empty-function` (api:lint gate red). | Fix: added comment bodies — semantics unchanged. | Files modified: `auth-security.spec.ts` | Verification: `npx eslint apps/api/src/app/auth/auth-security.spec.ts` 0 errors | Commit: c549bd7.

**Total deviations:** 2 auto-fixed (both pre-existing lint issues). **Impact:** none on plan intent.

## Authentication Gates

None encountered.

## Issues Encountered

None.

## Self-Check: PASSED

- Key files verified on disk: LoggerModule.forRoot in app.module.ts + worker.module.ts; Logger injected in extraction.service.ts + extraction.processor.ts; aiFallbackLogLine/aiFallbackErrorLine deleted.
- Commits: fd7cbb5 (Task 1), f71e12a (Task 2), c549bd7 (lint fix).
- Grep gates: no `pino-pretty` in src; no `aiFallbackLogLine`/`new Logger(` in modified files.
- Verification: typecheck ✓, build worker ✓, lint ✓ (0 errors).

## Next Phase Readiness

Ready for 07-04 (Prometheus metrics — independent area; pino and prom-client are orthogonal concerns).
