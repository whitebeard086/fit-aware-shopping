# Intel: Context

Running notes keyed by topic, appended from DOC-classified ingest docs with source attribution.

## Topic: Project overview — Fit-Aware Shopping
- source: .gsd/PROJECT.md; docs/README.md
- A browser-first clothing fit evaluation system (Temu first). A shopper browses a marketplace product page, a browser extension detects it, and on "Check My Fit" the system extracts the size chart, normalizes seller labels to canonical measurements (cm), and a deterministic engine scores each available size against the user's fit profile. Output: recommended size, fit score, per-measurement match status, warnings, confidence.
- Core value: the deterministic, explainable fit decision — "does this size fit my proportions?" with "insufficient data" instead of a confident wrong answer. If everything else is cut, this survives.
- Complexity: complex (multi-surface extension + web + API + worker, pure-engine determinism constraint, AI-as-extraction-only boundary, marketplace adapter isolation, live-marketplace extraction risk).
- Web stack: browser extension (WXT + React) + Next.js web app + NestJS API.
- Initial problem: tall/skinny users manually open many marketplace listings and find most products lack suitable dimensions.

## Topic: V1 purpose and core user experience
- source: docs/README.md
- V1 is intentionally narrow: check the fit of the currently viewed marketplace product from a browser extension. Do not start with a marketplace-wide crawler or mobile app.
- Flow: user creates body/fit profile → browses product page → extension detects page → clicks Check My Fit → extension extracts size info/chart → backend normalizes to canonical schema → deterministic engine compares sizes against profile → extension shows recommended size, fit score, measurement-by-measurement match, warnings, confidence. Difficult/image charts may go to a vision LLM as fallback; parsed results cached/stored to avoid repeated LLM calls.

## Topic: V1 scope boundaries and future direction
- source: docs/README.md; docs/Fit-Aware Shopping — V1 Implementation Handoff.md
- In scope: Chrome/Edge extension, React + TS UI, WXT, NestJS API, PostgreSQL + Prisma, Redis + BullMQ for async extraction, Playwright, deterministic fit engine, AI/vision fallback, one initial marketplace (Temu motivating example), body/fit profile, size-chart extraction, normalized measurements, fit scoring, confidence scoring, clear explanations.
- Explicitly out of scope for V1: marketplace-wide product index, crawling millions of products, multi-marketplace aggregation, native mobile app, recommendation feed, purchasing/checkout automation, automatic body measurement from camera, ML-trained fit prediction, LLM deciding the final fit score.
- Scope guard (Handoff): if a proposed implementation introduces marketplace-wide crawling, product indexing, cross-marketplace search, mobile, checkout, camera measurement, ML fit prediction, or LLM fit decisions — label it FUTURE SCOPE and do not implement as part of V1.
- Future direction (README): evolution into a clothing search engine (natural-language request → structured constraints → indexed normalized products → dimensional filtering → deterministic fit ranking → confidence-aware results). Later marketplaces: AliExpress, SHEIN, Amazon, ASOS, eBay, others. Later products: mobile app, saved good-fitting clothes, "learn from clothes I already own", personalized recommendations, cross-marketplace search, price/availability alerts.

## Topic: Source-of-truth documents and handoff rules
- source: docs/Fit-Aware Shopping — V1 Implementation Handoff.md
- The supplied architecture documents are authoritative: README.md, ARCHITECTURE.md, ARCHITECTURE_DIAGRAM.mmd, DATA_MODEL.md, DECISIONS.md, EXTRACTION.md, FIT_ENGINE.md, API_CONTRACT.md, V1_PLAN.md.
- Do not redesign the architecture unless a concrete implementation problem is discovered; if a change is necessary: identify the concrete problem, explain why the existing decision cannot support it, distinguish the proposed change from the existing architecture, and do not silently alter the project direction.
- The LLM must never be responsible for the final fit score or recommendation; AI may be used only when deterministic extraction fails.
- First coding task: start with repository/workspace setup and domain foundation (packages/types, packages/measurements, packages/fit-engine), then prove the fit engine with tests. Do not add Redis, BullMQ, Playwright, LLM SDK, marketplace scraping, authentication provider, or object storage to Milestone 1 unless an existing repository constraint makes one unavoidable.

## Topic: Repository structure and per-package dependency rules
- source: docs/Fit-Aware Shopping — V1 Implementation Handoff.md; docs/ARCHITECTURE.md
- Target monorepo: apps/{api (NestJS), web (Next.js), extension (WXT + React), worker (Node + BullMQ)}; packages/{db (Prisma), fit-engine, measurements, types, config}. Infrastructure: PostgreSQL, Redis, Docker; optional later S3-compatible object storage.
- packages/types: shared domain and transport-independent types; must not depend on NestJS, Prisma, Redis, Playwright, browser APIs, LLM SDKs.
- packages/measurements: owns raw measurement interpretation, label normalization, unit conversion, range representation, measurement validation, normalization diagnostics; must not contain marketplace-specific selectors.
- packages/fit-engine: most isolated package; pure TypeScript; must not depend on NestJS, Prisma, Redis, BullMQ, Playwright, WXT, React, browser APIs, LLM SDKs, marketplace adapters; receives validated canonical domain objects, returns deterministic results.
- packages/db: owns Prisma schema/client access; domain packages must not import Prisma.
- apps/api: HTTP API, DTO validation, authentication boundary, application orchestration, persistence orchestration, fit evaluation endpoint, extraction orchestration; controllers should not contain fit-scoring algorithms.
- apps/worker: future async extraction (BullMQ, Playwright, image acquisition, AI extraction, retries, background normalization, persistence); not a prerequisite for the first synchronous implementation.
- apps/extension: browser integration, supported-page detection, current-page context, user interaction, result rendering; must not own the authoritative fit algorithm.
- apps/web: account UI, fit-profile UI, settings, future saved-result UI.
- Note (variance): .gsd/DECISIONS.md D002 and .gsd/PROJECT.md additionally list a packages/extraction (marketplace adapters) package; docs/ARCHITECTURE.md section 4 and the Handoff list only the five packages (db, fit-engine, measurements, types, config). See INGEST-CONFLICTS.md INFO #2.

## Topic: Current execution state
- source: .gsd/STATE.md; .gsd/CODEBASE.md; .gsd/phases/01-m001/S01-T01-SUMMARY.md; .gsd/phases/01-m001/S01-T02-SUMMARY.md
- Active milestone: M001 Domain Foundation; active slice S01 (Monorepo foundation + domain types); phase: executing. Requirements status: 13 active, 0 validated, 2 deferred, 5 out of scope. Blockers: none. Next action: Execute T03 (wire the @nx/enforce-module-boundaries isolation gate).
- S01 tasks: T01 done (workspace scaffold, all green on empty skeleton), T02 done (packages/types @fit/types shipped, 8/8 DATA_MODEL types, green), T03-T05 pending (T03 boundary gate, T04 smoke spec + isolation audit, T05 baseline commit).
- Codebase map (generated 2026-08-14): 33 files — root toolchain configs (package.json, pnpm-lock.yaml, pnpm-workspace.yaml, nx.json, tsconfig.base.json, tsconfig.json, eslint.config.mjs, .prettierrc, .prettierignore, .gitignore, vitest.config.ts), 9 docs/ files, and packages/types (package.json, project.json, README.md, tsconfigs, vitest.config.mts, src/index.ts, src/lib/{evaluation,measurement,product,profile}.ts).

## Topic: M001 milestone context
- source: .gsd/phases/01-m001/01-CONTEXT.md
- Vision: prove the deterministic core — a pure TypeScript fit engine, fed by canonical measurement normalization, that any test can drive without a browser, API, database, Redis, Playwright, or an LLM.
- Success criteria: FitProfile + Product + ProductSize[] → FitEvaluation with no infrastructure; same input → same output; canonical normalization works (e.g. "XL: Bust 45-47\", Length 30.5\", Shoulder 18\"" → canonical cm ranges; ambiguous units rejected); weighted scoring, size ranking, confidence, insufficient-data all unit-tested; fit-engine imports nothing from infra.
- Key risks: Nx/pnpm tooling version churn (retired in S01), scoring math quality (retired in S03), confidence semantics (retired in S04).
- Slices: S01 Monorepo foundation + domain types; S02 Measurement normalization; S03 Fit engine scoring core (high risk); S04 Confidence, diagnostics, insufficient-data; S05 Engine hardening + isolation proof. Boundary map: S01 produces packages/types; S02 produces normalize(raw) → validated canonical ProductSize[]; S03 produces evaluate(profile, product, sizes); S04/S05 produce FitEvaluation with confidence, per-measurement statuses, warnings, engineVersion.
- Requirement coverage: covers R002, R003, R004; partially R001, R005, R008; leaves R006-R013 for later.
- Verification: contract (vitest + property tests, tsc, eslint, dependency audit); no integration/operational verification in M001; UAT via demo script printing a FitEvaluation.

## Topic: S01 research findings (tooling churn)
- source: .gsd/phases/01-m001/01-01-RESEARCH.md
- Repo was true greenfield: git had only docs/ (13 files, staged) and GSD baseline .gitignore; no package.json/pnpm-workspace.yaml/nx.json/tsconfig. Local toolchain: Node v24.18.0, pnpm 11.15.1, npm 11.16.0, no global nx.
- Live registry check (2026-08-14): Nx 23.1.1, TypeScript 7.0.2 (native Go compiler, no programmatic API), Vitest 4.1.10, ESLint 10.8.1, typescript-eslint 8.67.0. Pre-2025 tutorials stale: `--preset` superseded by `--template`; test executor now `@nx/vitest:test` (not `@nx/vite:test`); ESLint flat config only; TS7 cannot simply replace `typescript` because typescript-eslint peers `<6.1.0`.
- Primary recommendation: scaffold with Nx 23 toolchain; adopt the TS6-API/TS7-binary side-by-side alias pattern (`typescript` → 6.0.x for API, `@typescript/native` → 7.0.2 for the tsc binary); wire @nx/vitest; set up module-boundary tags (scope:pure/scope:app) + banned infra imports in S01 so ADR-004 isolation is enforced by lint from the first commit.
- Key constraints: scaffold with --skipGit; never overwrite docs/ or the GSD-baseline .gitignore section; private package scope (@fit-aware/* recommended — see INFO #3 for execution deviation to @fit); no DOM lib in pure-package tsconfigs; zero runtime deps in packages/types.
- Open risks: Nx 23.1.1 × pnpm 11.15.1 edge cases; native TS7 binary project-reference builds; create-nx-workspace template drift.

## Topic: T01 execution — workspace baseline (done)
- source: .gsd/phases/01-m001/S01-T01-SUMMARY.md
- Verification passed. Scaffolded Nx 23.1.1 empty template into a temp dir and adopted the version-pinned root files per D007: package.json (private @fit/source, packageManager pnpm@11.15.1, TS alias pair typescript=6.0.2 API / @typescript/native=7.0.2 binary, nx/@nx 23.1.1, eslint ^10.8.1, vitest ~4.1.0, vite ^8.0.0, prettier ^3.8.1), pnpm-workspace.yaml (packages apps/* + packages/*; allowBuilds for @swc/core + nx), nx.json (plugins @nx/js, @nx/eslint, @nx/vitest), tsconfig.base.json (strict, nodenext, es2022, no DOM lib, paths @fit/* → ./packages/*/src/index.ts), eslint.config.mjs (flat config), .prettierrc/.prettierignore, .gitignore merged with Nx entries.
- Deviations: eslint upgraded to ^10.8.1 per D007 (generator default was 9.39.5); eslint.config.mjs hand-written from generator source (empty template had no projects); pnpm 11.15.1 build approval via allowBuilds map; pnpm-workspace extended to apps/* + packages/*; added root tsconfig.json + .prettierignore + Nx .gitignore entries.
- Known issues: @typescript/native (TS7) binary unwired from Nx targets until T02 — resolved in T02 (Nx typecheck/build invoke the TS 6.0.2 `typescript` alias via tsc --build).
- Key decision recorded: workspace scope '@fit' chosen for imports/customConditions (vs research-recommended '@fit-aware/*') — see INGEST-CONFLICTS.md INFO #3.
- Negative tests: empty-skeleton run-many exits 0; ERR_PNPM_IGNORED_BUILDS surfaced loudly then fixed; TS alias satisfies typescript-eslint peer; eslint --print-config and prettier --check pass.

## Topic: T02 execution — packages/types shipped (done)
- source: .gsd/phases/01-m001/S01-T02-SUMMARY.md
- Verification passed. Generated @fit/types library (nx g @nx/js:lib, --importPath=@fit/types, --tags=scope:pure, bundler tsc, unitTestRunner vitest), relocated to packages/types (generator placed it at packages/ first). Transcribed all 8 DATA_MODEL.md types 1:1 with no redesign: MeasurementType (10 members), MeasurementRequirement, FitProfile, Product, ProductSize, SizeMeasurement, FitEvaluation, MeasurementEvaluation; plus ENGINE_VERSION = "1.0.0" (semver-bump JSDoc; independent of npm version; persisted with evaluations per DATA_MODEL guidance item 6; distinct from S02's parserVersion) and CANONICAL_UNIT = "cm".
- Zero runtime dependencies end-to-end: dependencies: {} in package.json + importHelpers: false (emitted dist JS has no tslib imports). scope:pure tag standardized in packages/types/project.json (single source of truth for T03's gate).
- Key decisions: DATA_MODEL.md wins over plan-text paraphrase — FitEvaluation keeps `score?: number` (not "fitScore") under the 1:1 no-redesign rule (see INFO #4); nodenext relative imports require explicit .js extensions (captured as MEM009, applies to all future libs).
- Deviations: generator placed lib at packages/ (--directory = full project root) — relocated + fixed tsconfig extends depth and vitest cacheDir; tags moved from package.json nx.tags to project.json; generator's tslib dep removed; CANONICAL_UNIT added beyond plan; README rewritten for @fit/types.
- Known issues: nx test types fails with "No test files found" — expected, smoke spec is T04's deliverable.

## Topic: Knowledge register
- source: .gsd/KNOWLEDGE.md
- Append-only register of project-specific rules, patterns, and lessons learned. Currently an empty template: no Rules, Patterns, or Lessons Learned entries recorded in the source.

## Topic: Fit philosophy and confidence semantics
- source: docs/README.md
- Do not simply find the mathematically closest garment; different dimensions have different importance (tall/skinny profile may prioritize body length, sleeve length, shoulder width over chest width). Each measurement should have target/range, tolerance, importance/weight, garment-type applicability. The score must be explainable. If a measurement is missing, do not silently treat it as a match — mark it unavailable and lower confidence as appropriate.
- Confidence: separate fit score (how well normalized measurements match the user's requirements) from confidence (how trustworthy/complete the underlying measurements are). Confidence can consider measurement completeness, extraction quality, text/table vs image source, normalization certainty, data freshness.
- Working rule: treat docs/README.md as source of truth for V1 scope and architecture; if a proposed feature expands into marketplace-wide crawling, mobile, purchasing, or ML prediction, label it future scope rather than silently adding it to V1.
