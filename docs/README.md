# Fit-Aware Shopping — V1 Implementation Context

## Purpose

Build a browser-first tool that helps shoppers determine whether clothing listings fit their body proportions. The initial problem is especially relevant to tall, skinny users who must manually open many marketplace listings, inspect size charts, and discover that most products do not have suitable dimensions.

V1 is intentionally narrow: **check the fit of the currently viewed marketplace product from a browser extension**. Do not start with a marketplace-wide crawler or mobile app.

## Core user experience

1. User creates a body/fit profile.
2. User browses a marketplace product page normally.
3. Browser extension detects a supported product page.
4. User clicks **Check My Fit**.
5. Extension extracts the product's size information and/or size-chart data.
6. Backend normalizes the measurements into a canonical schema.
7. Deterministic fit engine compares the available sizes with the user's profile.
8. Extension shows:
   - recommended size
   - fit score
   - measurement-by-measurement match
   - warnings
   - confidence level
9. Difficult or image-based size charts may be sent to a vision-capable LLM as a fallback.
10. Parsed results should be cached/stored so the same chart is not repeatedly sent to an LLM.

## V1 scope

### In scope
- Chrome/Edge browser extension
- React + TypeScript extension UI
- WXT for extension tooling
- NestJS API
- PostgreSQL + Prisma
- Redis + BullMQ for asynchronous extraction jobs where useful
- Playwright for controlled page extraction/testing
- deterministic fit engine
- AI/vision fallback for difficult size charts
- one initial marketplace integration (Temu is the motivating example)
- body/fit profile
- product size-chart extraction
- normalized measurements
- fit scoring
- confidence scoring
- clear explanations

### Explicitly out of scope for V1
- full marketplace-wide product index
- crawling millions of products
- multi-marketplace aggregation
- native Flutter/mobile app
- recommendation feed
- purchasing/checkout automation
- automatic body measurement from camera
- ML-trained fit prediction
- LLM deciding the final fit score

## Recommended architecture

Nx + pnpm monorepo:

    apps/
      api/          NestJS
      web/          Next.js
      extension/    WXT + React
      worker/       Node.js + BullMQ

    packages/
      db/           Prisma schema/client
      fit-engine/   pure TypeScript deterministic scoring
      measurements/ parsing + normalization
      types/        shared contracts
      config/       shared configuration

Infrastructure:
- PostgreSQL
- Redis
- optional S3-compatible object storage for chart images
- Docker for local/deployment consistency

## Key architectural principle

The **fit engine must be a pure deterministic TypeScript package**, independent of NestJS, React, WXT, Playwright, and the LLM.

AI is an extraction aid, not the source of truth for fit decisions.

## Suggested request flow

    Browser extension
        -> product-page extraction
        -> NestJS API
        -> extraction/normalization
        -> fit engine
        -> response
        -> extension UI

For expensive or asynchronous work:

    NestJS
        -> BullMQ / Redis
        -> worker
        -> Playwright / extraction / vision fallback
        -> PostgreSQL
        -> API / extension

## Product data principle

Normalize seller-specific labels into canonical measurements. Examples:

- Bust / Chest -> chest
- Across Shoulder / Shoulder -> shoulder
- Body Length / Length -> length
- Arm Length / Sleeve -> sleeve
- Waist -> waist
- Hip -> hip
- Inseam -> inseam
- Rise -> rise
- Thigh -> thigh
- Leg Opening -> leg_opening

Preserve the original raw chart as well as the normalized representation.

## Fit philosophy

Do not simply find the mathematically closest garment. Different dimensions have different importance. A tall/skinny profile may prioritize body length, sleeve length, and shoulder width over chest width.

Each measurement should have:
- target/range
- tolerance
- importance/weight
- garment-type applicability

The score must be explainable.

Example output:

    94% fit
    Recommended size: XL

    Length       ✓
    Sleeve       ✓
    Shoulder     ✓
    Chest        ✓

    Confidence: High

If a measurement is missing, do not silently treat it as a match. Mark it unavailable and lower confidence as appropriate.

## Confidence

Separate:
- fit score = how well the normalized measurements match the user's requirements
- confidence = how trustworthy/complete the underlying measurements are

Confidence can consider:
- measurement completeness
- extraction quality
- whether source was text/table vs image
- normalization certainty
- data freshness

## V1 implementation sequence

1. Create Nx + pnpm monorepo.
2. Add shared TypeScript packages.
3. Implement body profile and canonical measurement types.
4. Implement deterministic fit engine with unit tests before building UI.
5. Build a simple NestJS API.
6. Build WXT extension with a mock product/size-chart fixture.
7. Connect extension to API and display fit result.
8. Add real marketplace DOM extraction for the initial marketplace.
9. Add robust parsing/normalization.
10. Add image/vision fallback only after deterministic extraction works.
11. Add Redis/BullMQ for extraction tasks that need async processing.
12. Add persistence/caching.
13. Add confidence and diagnostics.
14. Harden against DOM changes and extraction failures.

## Important implementation constraints

- Do not couple fit scoring to marketplace-specific DOM selectors.
- Do not put marketplace scraping logic inside the fit engine.
- Do not let an LLM directly output the final recommendation.
- Store units explicitly; normalize internally to a canonical unit.
- Keep raw source data for debugging.
- Make extraction adapters marketplace-specific.
- Make the normalized product/measurement model marketplace-agnostic.
- Treat missing measurements explicitly.
- Build fixtures from saved representative product pages/charts for tests.
- Design for graceful failure: "Unable to determine fit" is better than a confident wrong answer.

## Future direction, not V1

Once the V1 engine is proven, the system can evolve into a clothing search engine:

    User natural-language request
        -> structured constraints
        -> indexed normalized marketplace products
        -> dimensional filtering
        -> deterministic fit ranking
        -> confidence-aware results

Potential later marketplaces:
- Temu
- AliExpress
- SHEIN
- Amazon
- ASOS
- eBay
- other clothing stores

Potential later product:
- mobile app
- saved good-fitting clothes
- "learn from clothes I already own"
- personalized recommendations
- cross-marketplace search
- price/availability alerts

## Working rule for the implementation chat

Treat this document as the source of truth for V1 scope and architecture. If a proposed feature expands into marketplace-wide crawling, mobile, purchasing, or ML prediction, explicitly label it as future scope rather than silently adding it to V1.
