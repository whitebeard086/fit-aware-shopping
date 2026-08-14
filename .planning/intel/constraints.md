# Intel: Constraints

Synthesized from SPEC-classified ingest docs. Types: api-contract | schema | protocol | nfr.

## V1 API Contract
- source: docs/API_CONTRACT.md
- type: api-contract
- content: |
  Authentication: the extension should authenticate to the backend without exposing provider secrets; possible initial approach is web app login with the extension receiving/using an authenticated session/token appropriate for the chosen auth design; keep authentication implementation separate from fit logic.
  Fit profiles: GET /v1/fit-profiles, POST /v1/fit-profiles, GET /v1/fit-profiles/:id, PATCH /v1/fit-profiles/:id, DELETE /v1/fit-profiles/:id.
  Product fit evaluation: POST /v1/fit/evaluate — request carries fitProfileId, product (marketplace, url, title), sizes[] (label + measurements[type/value/unit]); response carries recommendedSize, score, confidence, measurements[] (type, status, score, weight), warnings[], engineVersion ("1.0.0").
  Extraction: synchronous POST /v1/extraction/normalize for the earliest MVP; later POST /v1/extraction/jobs and GET /v1/extraction/jobs/:id for async.
  API principles: validate all request payloads; use DTOs/schema validation; return structured errors; never expose raw LLM credentials; keep marketplace-specific extraction details out of generic fit endpoints. Route names may evolve, but the boundaries should remain.

## V1 Data Model
- source: docs/DATA_MODEL.md
- type: schema
- content: |
  MeasurementType: 10-union — chest, shoulder, length, sleeve, waist, hip, inseam, rise, thigh, leg_opening. V1 categories initially focus on tops (shirts and T-shirts).
  FitProfile: id, userId, name, garmentCategory ("top" | "bottom"), preferredFit ("slim" | "regular" | "relaxed" | "oversized"), unit ("cm" | "in"), requirements: MeasurementRequirement[]. MeasurementRequirement: type, min?, max?, target?, tolerance?, weight, required. Do not assume every body measurement maps directly to garment measurement.
  Product: id, marketplace, externalId?, url, title, category?, brand?, seller?, price?, currency?, imageUrl?, sourceData?.
  ProductSize: id, productId, label, measurements: SizeMeasurement[], source ("text" | "table" | "image" | "llm"), extractionConfidence?. SizeMeasurement: type, value?, min?, max?, unit ("cm" | "in"), rawLabel?, rawValue?.
  FitEvaluation: productId, recommendedSize?, score?, confidence ("high" | "medium" | "low" | "insufficient"), measurements: MeasurementEvaluation[], warnings: string[], engineVersion. MeasurementEvaluation: type, status ("match" | "close" | "miss" | "unavailable"), score?, weight, explanation?.
  Persistence guidance: store raw source chart/data, normalized measurements, extraction method, extraction/parser version, normalized product size records, fit-engine version for evaluations.
  Units: pick one internal canonical unit (preferably centimeters); convert at ingestion time; always preserve source unit and raw representation; never infer a unit silently when ambiguity exists.

## V1 Product and Size-Chart Extraction
- source: docs/EXTRACTION.md
- type: protocol
- content: |
  Layered pipeline — Layer 1 marketplace extraction (find product and chart data on the current page); Layer 2 normalization (map arbitrary seller terminology/units into canonical measurement types); Layer 3 validation (reject malformed or ambiguous measurements); Layer 4 fit evaluation (pass only validated canonical data to the fit engine). Separate extraction from normalization and scoring.
  Extraction priority (cheapest/reliable first): 1. structured product data in page; 2. visible HTML text/table; 3. DOM interaction to reveal size chart; 4. image capture of size chart; 5. vision-capable LLM fallback. Do not use an LLM if deterministic extraction succeeds.
  MarketplaceExtractor interface: canHandle(url) → boolean; extractProduct(page) → Promise<RawProductData>. Keep selectors and marketplace-specific logic inside the adapter.
  RawProductData: marketplace, externalId?, url, title?, price?, currency?, rawSizeChart?, sizeChartImageUrl?, rawAttributes?, extractionMethod, extractorVersion.
  Normalization: canonical mappings data-driven where practical (bust/chest/chest width → chest; across shoulder/shoulder width → shoulder; body length/shirt length → length; arm length/sleeve length → sleeve). Do not assume "chest width" equals chest circumference; capture source semantics and transform only when physical meaning is known.
  LLM fallback: structured output validation; model identifies rows/columns, maps labels to canonical measurements, preserves units, returns null for unreadable values, never invents values; application validates model output; LLM result includes extraction confidence/diagnostic but final fit score comes from the deterministic engine.
  Caching: cache normalized charts keyed by a stable marketplace/product/variant identifier; store raw input hash, normalized output, extractor version, parser version, AI model/version if used, timestamp; cached data invalidatable/reprocessable when extraction code changes.
  Test fixtures: normal HTML size table, hidden chart behind interaction, inches chart, centimeters chart, mixed labels, image-only chart, incomplete chart, malformed chart; extension and parser tested against fixtures before relying on live marketplace pages.

## V1 Fit Engine Specification
- source: docs/FIT_ENGINE.md
- type: protocol
- content: |
  Given one FitProfile + one Product with one or more sizes, return best available size, fit score, measurement diagnostics, confidence, warnings. Engine must be deterministic and explainable.
  Scoring: (1) garment measurement inside acceptable range → full score; (2) outside but within tolerance → partial score; (3) beyond tolerance → low/zero score; (4) unavailable → unavailable (never pretend a match). For seller-provided measurement ranges, evaluate overlap with the user's acceptable range rather than treating the lower bound as the actual value.
  Weighted score: overall = sum(measurementScore * measurementWeight) / sum(applicableMeasurementWeights); implementation may refine but must remain deterministic.
  Fit categories (starting defaults, configurable/testable): 90-100 excellent; 80-89 good; 70-79 acceptable; 60-69 poor; <60 very poor.
  Recommendation: evaluate all applicable measurements per size; calculate weighted score; calculate confidence; rank by score; prefer highest-confidence result when scores are effectively tied; return best size plus diagnostics. Do not recommend a size if required measurements are missing and minimum safety/quality conditions cannot be established — return insufficient data instead.
  Default weights (illustrative, configurable by garment category and user preference): length 0.30, shoulder 0.25, chest 0.20, sleeve 0.20, waist 0.05; tall/slim profiles may weight length and sleeve more.
  Testing: unit tests for exact match, range match, just inside/outside tolerance, missing measurement, multiple sizes, different weights, unit conversion, seller ranges, tied scores, insufficient required data, invalid/negative measurements, confidence degradation; property tests for unit-conversion consistency, score monotonicity, deterministic repeatability.
  Non-goals: the fit engine does not inspect HTML, call Playwright, call an LLM, query PostgreSQL, know about Temu, or make purchasing decisions.

## Milestone roadmap (M001–M007)
- source: .gsd/ROADMAP.md
- type: nfr
- content: |
  Milestone sequence: M001 Domain Foundation (in progress); M002–M007 listed as placeholders (no titles recorded). No dependencies recorded in source (each milestone `depends:[—]`). No api/schema/protocol constraint content present — the source records the roadmap sequence only.

## S01 slice plan — Monorepo foundation + domain types
- source: .gsd/phases/01-m001/01-01-PLAN.md
- type: nfr
- content: |
  Binding slice constraints (M001/S01): workspace installs and all checks green (pnpm install exit 0; pnpm exec nx --version answers 23.x; nx run-many -t typecheck build test lint passes). packages/types compiles the full domain model 1:1 from docs/DATA_MODEL.md with no redesign (10-type MeasurementType union, MeasurementRequirement, FitProfile, Product, ProductSize, SizeMeasurement, FitEvaluation, MeasurementEvaluation). engineVersion convention: ENGINE_VERSION = "1.0.0" with semver-bump JSDoc, distinct from parserVersion owned by packages/measurements in S02. @nx/enforce-module-boundaries wired with sourceTag scope:pure (onlyDependOnLibsWithTags scope:pure; bannedExternalImports: @nestjs/*, prisma, @prisma/*, ioredis, redis, bullmq, playwright, puppeteer, openai, @anthropic-ai/*, @google/generative-ai, @langchain/*) and sourceTag scope:app. Negative test proves the gate (temporary ioredis import fails nx lint). Smoke spec constructs a complete FitProfile + Product + ProductSize[] + FitEvaluation literal under vitest. Isolation audit: zero banned infra imports in packages/types/src. S01 baseline committed without touching docs/ or the GSD baseline.
  Threat surface: none at runtime (dev-time toolchain only); supply-chain vector mitigated by D007 version pins + committed pnpm-lock.yaml.
  Requirement impact: R003 directly advanced; R002/R020 supported by the boundary gate; R001 touched at type level only.
