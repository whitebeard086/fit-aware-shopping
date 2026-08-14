# Intel: Requirements

Synthesized from PRD-classified ingest docs: `.gsd/REQUIREMENTS.md` (R001–R020,
statuses preserved verbatim from source) and `docs/V1_PLAN.md` (Definition of V1
done extracted as REQ-V1-DONE). No competing acceptance variants found — see
INGEST-CONFLICTS.md INFO bucket.

## REQ-R001: Fit profile CRUD
- source: .gsd/REQUIREMENTS.md
- status: active
- class: primary-user-loop
- description: Users can create, read, update, and delete fit profiles defining preferred garment dimensions — per measurement type a min/max range and/or target, tolerance, weight, and required flag — plus garment category, preferred fit style (slim/regular/relaxed/oversized), and display unit.
- acceptance: per measurement type a min/max range and/or target, tolerance, weight, and required flag; plus garment category, preferred fit style (slim/regular/relaxed/oversized), and display unit
- scope: primary owner M002; supporting M001/S01 (domain types)

## REQ-R002: Deterministic, explainable fit engine
- source: .gsd/REQUIREMENTS.md
- status: active
- class: core-capability
- description: The final fit score and recommendation are computed by a deterministic, explainable engine: weighted per-measurement scoring against the profile, size ranking, per-measurement diagnostics, configurable thresholds. An LLM never participates in the score or recommendation.
- acceptance: weighted per-measurement scoring against the profile; size ranking; per-measurement diagnostics; configurable thresholds; an LLM never participates in the score or recommendation
- scope: primary owner M001; supporting M002 (evaluate endpoint)

## REQ-R003: Canonical size-chart normalization
- source: .gsd/REQUIREMENTS.md
- status: active
- class: core-capability
- description: Seller size-chart labels map to 10 canonical measurement types (chest, shoulder, length, sleeve, waist, hip, inseam, rise, thigh, leg_opening); units convert to cm; seller-provided ranges are preserved; invalid or ambiguous measurements are rejected with explicit diagnostics; raw source values retained for debugging.
- acceptance: 10 canonical measurement types (chest, shoulder, length, sleeve, waist, hip, inseam, rise, thigh, leg_opening); units convert to cm; seller-provided ranges preserved; invalid or ambiguous measurements rejected with explicit diagnostics; raw source values retained
- scope: primary owner M001; supporting M004 (adapter feeds raw data)

## REQ-R004: Confidence independent of fit score; insufficient-data outcome
- source: .gsd/REQUIREMENTS.md
- status: active
- class: failure-visibility
- description: Confidence reflects measurement completeness, extraction method, and normalization certainty — independent of the numerical fit score. Missing measurements are marked unavailable (never a silent match) and lower confidence; when trust is too low the result is an explicit insufficient-data outcome with no invented recommendation.
- acceptance: confidence independent of the numerical fit score; missing measurements marked unavailable (never a silent match) and lower confidence; explicit insufficient-data outcome when trust is too low; no invented recommendation
- scope: primary owner M001; supporting M007 (graceful UX)

## REQ-R005: Browser extension Check My Fit UX
- source: .gsd/REQUIREMENTS.md
- status: active
- class: primary-user-loop
- description: The browser extension detects supported marketplace product pages, offers Check My Fit, and renders the recommended size, fit score, per-measurement match status, warnings, and confidence. Fit logic never runs client-side.
- acceptance: detects supported marketplace product pages; offers Check My Fit; renders recommended size, fit score, per-measurement match status, warnings, confidence; fit logic never runs client-side
- scope: primary owner M003; supporting M001, M002

## REQ-R006: Anonymous evaluation; JWT auth for saved profiles
- source: .gsd/REQUIREMENTS.md
- status: active
- class: compliance/security
- description: Evaluation works without authentication (profile sent inline or stored locally); saving profiles requires an email+password identity with JWT; stored profiles are private per user; LLM credentials never reach the extension.
- acceptance: evaluation works without authentication (profile inline or stored locally); saving profiles requires email+password identity with JWT; stored profiles private per user; LLM credentials never reach the extension
- scope: primary owner M002; supporting M007 (auth hardening)

## REQ-R007: Profile editing from web app and extension side panel
- source: .gsd/REQUIREMENTS.md
- status: active
- class: primary-user-loop
- description: Fit profiles can be created and edited both from the Next.js web app (account/profile/settings) and from the extension side panel, both against the same API.
- acceptance: create and edit fit profiles from Next.js web app (account/profile/settings); create and edit from extension side panel; both against the same API
- scope: primary owner M003; supporting M002 (API)

## REQ-R008: Temu-first marketplace adapter
- source: .gsd/REQUIREMENTS.md
- status: active
- class: integration
- description: Marketplace-specific extraction (Temu first) lives behind an adapter interface: deterministic extraction of product title/URL/price and size chart, tested against saved page fixtures; marketplace selectors never leak into the normalization or fit engine.
- acceptance: Temu-first extraction behind an adapter interface; deterministic extraction of product title/URL/price and size chart; tested against saved page fixtures; marketplace selectors never leak into normalization or fit engine
- scope: primary owner M004; supporting M001 (measurements), M003 (extension content script)

## REQ-R009: Vision LLM extraction fallback (Gemini, flash-class)
- source: .gsd/REQUIREMENTS.md
- status: active
- class: integration
- description: When deterministic extraction fails, a vision LLM (Gemini, flash-class) interprets chart images with strict schema validation, reject/retry on invalid output, never fabricating values. AI is an extraction aid only and never decides the fit score.
- acceptance: vision LLM (Gemini, flash-class) interprets chart images when deterministic extraction fails; strict schema validation; reject/retry on invalid output; never fabricates values; AI is an extraction aid only and never decides the fit score
- scope: primary owner M005; supporting M004 (extraction ladder)

## REQ-R010: Cache normalized charts with versioned keys
- source: .gsd/REQUIREMENTS.md
- status: active
- class: operability
- description: Normalized charts are cached keyed by a stable marketplace/product identifier, storing raw-input hash, extractor version, parser version, model version when used, and timestamp; cached results are invalidatable when extraction code changes.
- acceptance: cache keyed by stable marketplace/product identifier; stores raw-input hash, extractor version, parser version, model version when used, timestamp; cached results invalidatable when extraction code changes
- scope: primary owner M005; supporting M006 (worker reuse)

## REQ-R011: Async extraction via Redis + BullMQ
- source: .gsd/REQUIREMENTS.md
- status: active
- class: operability
- description: Expensive extraction (Playwright navigation, image acquisition, vision fallback) runs asynchronously via Redis + BullMQ with retries/backoff and observable job status; introduced only after the synchronous path is proven.
- acceptance: expensive extraction runs asynchronously via Redis + BullMQ; retries/backoff; observable job status; introduced only after the synchronous path is proven
- scope: primary owner M006; supporting R010 (caching), M005 (LLM fallback)

## REQ-R012: V1 hardening
- source: .gsd/REQUIREMENTS.md
- status: active
- class: operability
- description: V1 hardening: rate limiting, structured logging and metrics, a fixture regression suite for extraction, adapter/extractor versioning, a cache invalidation policy, and graceful insufficient-data UX.
- acceptance: rate limiting; structured logging and metrics; fixture regression suite for extraction; adapter/extractor versioning; cache invalidation policy; graceful insufficient-data UX
- scope: primary owner M007; supporting M004 (fixtures), M005 (cache policy)

## REQ-R013: Local Docker Compose deployment
- source: .gsd/REQUIREMENTS.md
- status: active
- class: constraint
- description: All backend services run in Docker Compose on the owner's local PC (Postgres, Redis, API, worker when it lands); the extension targets localhost; no hosted infrastructure.
- acceptance: all backend services in Docker Compose on the owner's local PC (Postgres, Redis, API, worker when it lands); extension targets localhost; no hosted infrastructure
- scope: primary owner M002; supporting M006 (worker container)

## REQ-R014: Saved clothes and evaluation history (deferred)
- source: .gsd/REQUIREMENTS.md
- status: deferred
- description: The web app shows saved good-fitting clothes and evaluation history for reference.
- acceptance: absent — deferred (useful retention/reference later; not needed for the V1 core check-my-fit loop)
- scope: none (unmapped)

## REQ-R015: Additional marketplace adapters (deferred)
- source: .gsd/REQUIREMENTS.md
- status: deferred
- description: Additional marketplace adapters (AliExpress, SHEIN, Amazon, ASOS, eBay, others) after Temu is proven.
- acceptance: absent — deferred (each adapter is incremental work behind the established interface)
- scope: none (unmapped)

## REQ-R016: No marketplace-wide crawling/search in V1 (out of scope)
- source: .gsd/REQUIREMENTS.md
- status: out-of-scope
- description: No marketplace-wide crawling, product indexing, or cross-marketplace search in V1.
- acceptance: n/a (anti-feature)
- scope: none

## REQ-R017: No mobile/native app in V1 (out of scope)
- source: .gsd/REQUIREMENTS.md
- status: out-of-scope
- description: No mobile/native app in V1.
- acceptance: n/a (anti-feature; browser extension is the deliberate V1 surface per ADR-001)
- scope: none

## REQ-R018: No checkout/purchase automation in V1 (out of scope)
- source: .gsd/REQUIREMENTS.md
- status: out-of-scope
- description: No checkout or purchase automation in V1.
- acceptance: n/a (anti-feature; the tool evaluates fit, it does not transact)
- scope: none

## REQ-R019: No camera body measurement / ML fit prediction in V1 (out of scope)
- source: .gsd/REQUIREMENTS.md
- status: out-of-scope
- description: No automatic body measurement from camera and no ML-trained fit prediction in V1.
- acceptance: n/a (anti-feature; profiles are entered manually)
- scope: none

## REQ-R020: LLM never decides fit score (out of scope)
- source: .gsd/REQUIREMENTS.md
- status: out-of-scope
- description: An LLM never decides the final fit score or recommendation; AI is extraction aid only.
- acceptance: n/a (anti-feature; determinism and explainability of the fit decision are the product's core promise)
- scope: none

## REQ-V1-DONE: Definition of V1 done
- source: docs/V1_PLAN.md
- status: active
- description: Definition of V1 done — a user can: define a fit profile; open a supported marketplace shirt; click "Check My Fit"; have the system extract the size chart; receive a recommended size; see why it matches/doesn't match; see a confidence level; receive a safe insufficient-data result when measurements cannot be trusted. No marketplace-wide search is required for V1 completion.
- acceptance: (1) define a fit profile; (2) open a supported marketplace shirt; (3) click "Check My Fit"; (4) system extracts the size chart; (5) receive a recommended size; (6) see why it matches/doesn't match; (7) see a confidence level; (8) safe insufficient-data result when measurements cannot be trusted; no marketplace-wide search required
- scope: V1 completion (phase sequence: workspace setup, domain model, fit engine, API, extension, marketplace extraction, AI fallback, async workers, hardening)
