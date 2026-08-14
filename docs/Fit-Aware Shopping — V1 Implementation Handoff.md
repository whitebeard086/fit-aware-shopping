# Fit-Aware Shopping — V1 Codex Implementation Handoff

## Mission

Implement V1 of Fit-Aware Shopping as a browser-first clothing fit evaluation system.

V1 evaluates the product currently open in a supported marketplace through a browser extension.

Do not expand V1 into marketplace-wide crawling, product indexing, mobile applications, checkout automation, camera measurement, ML fit prediction, or LLM-based fit decisions.

The supplied architecture documents are authoritative.

## Source-of-truth documents

Use these project documents as the architectural source of truth:

- `README.md`
- `ARCHITECTURE.md`
- `ARCHITECTURE_DIAGRAM.mmd`
- `DATA_MODEL.md`
- `DECISIONS.md`
- `EXTRACTION.md`
- `FIT_ENGINE.md`
- `API_CONTRACT.md`
- `V1_PLAN.md`

Do not redesign the architecture unless a concrete implementation problem is discovered.

If a change is necessary:
1. identify the concrete problem;
2. explain why the existing decision cannot support it;
3. distinguish the proposed change from the existing architecture;
4. do not silently alter the project direction.

---

# V1 Product Flow

The intended user flow is:

1. User creates a fit profile.
2. User opens a supported marketplace clothing product.
3. Extension detects the product page.
4. User clicks `Check My Fit`.
5. Product/size-chart information is obtained.
6. Raw marketplace data is extracted.
7. Measurements are normalized into canonical measurements.
8. Invalid or ambiguous measurements are rejected.
9. The deterministic fit engine evaluates each available size.
10. The best valid size is selected.
11. The extension displays:
   - recommended size
   - fit score
   - measurement diagnostics
   - warnings
   - confidence

AI may be used only when deterministic extraction fails.

The LLM must never be responsible for the final fit score or recommendation.

---

# Repository Structure

Target monorepo:

    apps/
      api/
      web/
      extension/
      worker/

    packages/
      db/
      fit-engine/
      measurements/
      types/
      config/

Infrastructure:

    PostgreSQL
    Redis
    Docker

Optional later infrastructure:

    S3-compatible object storage

---

# Dependency Rules

## `packages/types`

Contains shared domain and transport-independent types.

Must not depend on:

- NestJS
- Prisma
- Redis
- Playwright
- browser APIs
- LLM SDKs

## `packages/measurements`

Owns:

- raw measurement interpretation
- label normalization
- unit conversion
- range representation
- measurement validation
- normalization diagnostics

Must not contain marketplace-specific selectors.

## `packages/fit-engine`

This is the most isolated package.

It must be pure TypeScript.

It must not depend on:

- NestJS
- Prisma
- Redis
- BullMQ
- Playwright
- WXT
- React
- browser APIs
- LLM SDKs
- marketplace adapters

It receives validated canonical domain objects and returns deterministic results.

## `packages/db`

Owns Prisma schema/client access.

Domain packages must not import Prisma.

## `apps/api`

Owns:

- HTTP API
- DTO validation
- authentication boundary
- application orchestration
- persistence orchestration
- fit evaluation endpoint
- extraction orchestration

Controllers should not contain fit-scoring algorithms.

## `apps/worker`

Owns future asynchronous extraction work:

- BullMQ
- Playwright
- image acquisition
- AI extraction
- retries
- background normalization
- persistence

Do not make the worker a prerequisite for the first synchronous implementation.

## `apps/extension`

Owns:

- browser integration
- supported-page detection
- current-page context
- user interaction
- rendering fit results

It must not own the authoritative fit algorithm.

## `apps/web`

Owns:

- account UI
- fit-profile UI
- settings
- future saved-result UI

---

# Canonical Measurements

Use:

    chest
    shoulder
    length
    sleeve
    waist
    hip
    inseam
    rise
    thigh
    leg_opening

V1 may initially focus on tops, especially shirts and T-shirts.

---

# Units

Use centimeters as the internal canonical unit.

Source units must be preserved.

Supported source units initially:

    cm
    in

Convert during normalization.

Never silently guess an ambiguous unit.

Invalid or ambiguous input must produce an explicit diagnostic.

---

# Fit Profile

Conceptually:

    FitProfile
      id
      userId
      name
      garmentCategory
      preferredFit
      unit
      requirements[]

Each requirement contains:

    type
    min?
    max?
    target?
    tolerance?
    weight
    required

Do not assume body measurements directly equal garment measurements.

The profile represents preferred garment dimensions or derived garment targets.

---

# Product and Size Data

Product:

    id
    marketplace
    externalId?
    url
    title
    category?
    brand?
    seller?
    price?
    currency?
    imageUrl?
    sourceData?

ProductSize:

    id
    productId
    label
    measurements
    source
    extractionConfidence?

SizeMeasurement:

    type
    value?
    min?
    max?
    unit
    rawLabel?
    rawValue?

Supported extraction source values:

    text
    table
    image
    llm

Preserve raw representations.

---

# Measurement Normalization

Normalization flow:

    raw marketplace data
          ↓
    identify measurement semantics
          ↓
    map to canonical type
          ↓
    validate unit/value
          ↓
    convert to cm
          ↓
    canonical measurement

Examples of mappings:

    bust → chest
    chest → chest
    across shoulder → shoulder
    shoulder width → shoulder
    body length → length
    shirt length → length
    arm length → sleeve
    sleeve length → sleeve

Do not perform a semantic transformation unless the physical meaning is known.

For example, do not automatically assume:

    chest width = chest circumference

unless the source explicitly supports that interpretation.

---

# Fit Engine

The engine receives:

    FitProfile
    Product
    ProductSize[]

It returns:

    FitEvaluation

The engine must:

1. evaluate every available size;
2. evaluate applicable measurements;
3. score measurements;
4. apply measurement weights;
5. calculate overall score;
6. calculate confidence;
7. produce diagnostics;
8. rank valid sizes;
9. return the best valid recommendation.

## Measurement scoring

For a target/range:

- inside acceptable range → full score
- outside acceptable range but within tolerance → partial score
- beyond tolerance → low/zero score
- unavailable → unavailable

Never treat unavailable as a successful match.

For seller-provided ranges, evaluate overlap against the user's acceptable range.

Do not treat the seller's lower bound as the actual garment measurement.

## Weighted score

Conceptually:

    sum(measurementScore * measurementWeight)
    /
    sum(applicableMeasurementWeights)

Keep the calculation deterministic.

## Fit thresholds

Initial configurable defaults:

    90–100 = excellent
    80–89  = good
    70–79  = acceptable
    60–69  = poor
    <60    = very poor

Do not scatter these thresholds throughout the code.

## Confidence

Confidence is independent from fit score.

Consider:

- measurement completeness
- required measurement availability
- extraction method
- extraction confidence
- normalization certainty
- data freshness

Do not allow confidence to silently change the numerical fit score.

## Recommendation

Rank sizes by fit score.

When scores are effectively tied, prefer the result with higher confidence.

If required measurements are missing and a safe recommendation cannot be established:

    recommendedSize = undefined
    confidence = "insufficient"

Do not invent a recommendation.

---

# Fit Engine Tests

Implement comprehensive unit tests before integrating the engine with the API.

Required cases:

- exact match
- target match
- acceptable range
- just inside tolerance
- just outside tolerance
- beyond tolerance
- seller measurement range
- range overlap
- missing measurement
- required measurement missing
- multiple sizes
- different weights
- tied scores
- invalid measurements
- negative measurements
- unit conversion
- confidence degradation
- deterministic repeatability

Also test useful invariants:

- converting inches to centimeters and back preserves the measurement within an acceptable numerical tolerance;
- moving farther from the target must not improve the score;
- identical inputs always produce identical outputs.

---

# Extraction Architecture

Marketplace extraction must be isolated behind an adapter boundary.

Conceptual interface:

    MarketplaceExtractor {
      canHandle(url)
      extractProduct(pageContext)
    }

Marketplace-specific selectors and DOM logic belong only in marketplace adapters.

The generic measurement package must not know about marketplace selectors.

The fit engine must not know that Temu exists.

Extraction priority:

1. structured product data
2. visible HTML/text/table
3. DOM interaction
4. chart image
5. vision LLM fallback

Do not call an LLM when deterministic extraction succeeds.

---

# Raw Extraction

Preserve enough raw information for debugging and reprocessing.

Conceptually:

    RawProductData {
      marketplace
      externalId?
      url
      title?
      price?
      currency?
      rawSizeChart?
      sizeChartImageUrl?
      rawAttributes?
      extractionMethod
      extractorVersion
    }

Persist raw source data where appropriate.

---

# AI Extraction

The vision-capable LLM is an extraction tool only.

It should:

- identify rows/columns;
- map labels to canonical measurements;
- preserve units;
- return null for unreadable values;
- never invent values.

All LLM output must pass strict schema validation.

Invalid LLM output must be rejected.

The LLM result must contain extraction diagnostics/confidence.

The final fit recommendation must still come from the deterministic fit engine.

---

# API

Initial conceptual endpoints:

    GET    /v1/fit-profiles
    POST   /v1/fit-profiles
    GET    /v1/fit-profiles/:id
    PATCH  /v1/fit-profiles/:id
    DELETE /v1/fit-profiles/:id

    POST   /v1/fit/evaluate

Initial synchronous extraction endpoint:

    POST /v1/extraction/normalize

Later asynchronous extraction:

    POST /v1/extraction/jobs
    GET  /v1/extraction/jobs/:id

Use DTO/schema validation.

Return structured errors.

Never expose LLM provider credentials.

Do not couple marketplace-specific extraction details to generic fit endpoints.

---

# Persistence

Store, where applicable:

1. raw source chart/data
2. normalized measurements
3. extraction method
4. extractor/parser version
5. normalized product size records
6. fit-engine version

This allows:

- debugging
- reprocessing
- parser upgrades
- cache invalidation
- historical evaluation analysis

---

# Caching

Normalized charts can be cached using a stable marketplace/product/variant identifier where possible.

Record:

    raw input hash
    normalized output
    extractor version
    parser version
    AI model/version if applicable
    timestamp

If extraction code changes, cached results must be invalidatable.

Do not build a marketplace-wide product index.

---

# Failure Handling

Expected failure cases:

    no size chart
    ambiguous unit
    incomplete chart
    malformed chart
    unreadable chart image
    marketplace DOM changed
    invalid AI output
    missing required measurement
    stale cached extraction

Correct behavior is an explicit failure/diagnostic.

Never return a confident recommendation based on guessed data.

"Unable to determine fit" is preferable to a confidently wrong size.

---

# Security

- Never expose LLM provider credentials to the extension.
- Authenticate API requests.
- Validate extension payloads.
- Treat marketplace HTML as untrusted input.
- Sanitize data before persistence/rendering.
- Apply request/job rate limits.
- Keep user fit profiles private.
- Do not store unnecessary marketplace page data.
- Do not log sensitive profile values unnecessarily.

---

# Observability

At minimum record/log:

    marketplace adapter
    extraction success/failure
    extraction method
    parser version
    normalized measurement completeness
    fit engine version
    confidence
    AI fallback usage
    job duration
    failure reason

---

# Implementation Order

## Milestone 1 — Domain Foundation

Build first:

    packages/types
    packages/measurements
    packages/fit-engine

Also establish:

    Nx
    pnpm
    TypeScript
    testing
    linting
    formatting

Do not start with AI or marketplace scraping.

## Milestone 1 deliverable

The fit engine must be callable entirely from a unit test without:

    browser
    API
    database
    Prisma
    Redis
    Playwright
    LLM

A test should be able to construct:

    FitProfile
    Product
    ProductSize[]

and receive:

    FitEvaluation

with no infrastructure.

---

# Milestone 2 — API

After the engine is stable:

- create NestJS API;
- create profile endpoints;
- create evaluation endpoint;
- add DTO validation;
- connect Prisma;
- add structured error handling;
- add API integration tests.

The API should consume the fit-engine package rather than reimplementing its logic.

---

# Milestone 3 — Extension Fixture Demo

Build:

- WXT extension;
- React UI;
- product-page detection;
- `Check My Fit`;
- fixture size-chart data;
- API call;
- result rendering.

At this point the complete flow should work without real marketplace extraction.

---

# Milestone 4 — Real Marketplace Adapter

Implement the initial marketplace adapter.

Start with deterministic extraction.

Support:

- product title
- URL
- price where safely available
- size chart
- text/table extraction
- units
- canonical label mapping
- validation
- extraction diagnostics

Create saved fixtures from representative pages.

Do not depend exclusively on live marketplace pages for automated tests.

---

# Milestone 5 — AI Fallback

Only after deterministic extraction is working:

- capture chart image;
- create LLM provider abstraction;
- define strict structured schema;
- validate model output;
- reject malformed results;
- add retries;
- record extraction confidence;
- cache successful extraction.

The fit engine remains unchanged.

---

# Milestone 6 — Async Extraction

Only after synchronous extraction works:

- add Redis;
- add BullMQ;
- add worker;
- create extraction queue;
- add retry/backoff;
- add job status;
- add Redis health checks.

Move expensive Playwright/AI work into the worker.

---

# Milestone 7 — Hardening

Add:

- rate limiting;
- authentication hardening;
- structured logging;
- metrics;
- extraction diagnostics;
- fixture regression tests;
- adapter versioning;
- cache invalidation;
- graceful insufficient-data UX.

---

# First Coding Task

Do not implement the whole application.

Start with repository/workspace setup and the domain foundation.

The immediate target is:

    packages/types
    packages/measurements
    packages/fit-engine

Then prove the fit engine with tests.

Before writing significant implementation code:

1. inspect the existing repository;
2. do not overwrite existing work blindly;
3. identify the current Nx/pnpm state;
4. identify existing package conventions;
5. make the smallest changes necessary;
6. run tests/typechecks/lint;
7. report exactly what was created or changed.

Do not add:

    Redis
    BullMQ
    Playwright
    LLM SDK
    marketplace scraping
    authentication provider
    object storage

to Milestone 1 unless an existing repository constraint makes one unavoidable.

---

# Completion Criteria for Milestone 1

Milestone 1 is complete when:

- Nx workspace builds;
- pnpm workspace resolves correctly;
- shared types compile;
- canonical measurements are represented;
- unit conversion works;
- measurement validation works;
- seller ranges are represented;
- range overlap works;
- deterministic measurement scoring works;
- weighted scoring works;
- size ranking works;
- confidence calculation exists;
- diagnostics exist;
- insufficient-data behavior exists;
- comprehensive fit-engine tests pass;
- fit-engine package has no infrastructure dependencies.

The most important proof is:

    same input
        →
    same output

and:

    fit-engine
        →
    works without NestJS, Prisma, Redis, Playwright, browser APIs,
    or an LLM.

---

# Scope Guard

If a proposed implementation introduces:

- marketplace-wide crawling;
- product indexing;
- cross-marketplace search;
- mobile;
- checkout;
- camera measurement;
- ML fit prediction;
- LLM fit decisions;

label it as FUTURE SCOPE and do not implement it as part of V1.

If a proposed architectural change is necessary, explain the concrete technical reason before changing the existing decision.