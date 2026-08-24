# Requirements: Fit-Aware Shopping

**Defined:** 2026-08-14
**Core Value:** The deterministic, explainable fit decision — "does this size fit my proportions?" with "insufficient data" instead of a confident wrong answer.

## v1 Requirements

Requirements for initial release. Each maps to exactly one roadmap phase (owner milestone).

### Domain Foundation (owner M001 → Phase 1)

- [ ] **R002**: The final fit score and recommendation are computed by a deterministic, explainable engine: weighted per-measurement scoring against the profile, size ranking, per-measurement diagnostics, configurable thresholds. An LLM never participates in the score or recommendation.
- [ ] **R003**: Seller size-chart labels map to 10 canonical measurement types (chest, shoulder, length, sleeve, waist, hip, inseam, rise, thigh, leg_opening); units convert to cm; seller-provided ranges are preserved; invalid or ambiguous measurements are rejected with explicit diagnostics; raw source values are retained for debugging.
- [ ] **R004**: Confidence reflects measurement completeness, extraction method, and normalization certainty — independent of the numerical fit score. Missing measurements are marked unavailable (never a silent match) and lower confidence; when trust is too low the result is an explicit insufficient-data outcome with no invented recommendation.

### API (owner M002 → Phase 2)

- [x] **R001**: Users can create, read, update, and delete fit profiles defining preferred garment dimensions — per measurement type a min/max range and/or target, tolerance, weight, and required flag — plus garment category, preferred fit style (slim/regular/relaxed/oversized), and display unit.
- [x] **R006**: Evaluation works without authentication (profile sent inline or stored locally); saving profiles requires an email+password identity with JWT; stored profiles are private per user; LLM credentials never reach the extension.
- [x] **R013**: All backend services run in Docker Compose on the owner's local PC (Postgres, Redis, API, worker when it lands); the extension targets localhost; no hosted infrastructure.

### Extension & Web UX (owner M003 → Phase 3)

- [ ] **R005**: The browser extension detects supported marketplace product pages, offers Check My Fit, and renders the recommended size, fit score, per-measurement match status, warnings, and confidence. Fit logic never runs client-side.
- [ ] **R007**: Fit profiles can be created and edited both from the Next.js web app (account/profile/settings) and from the extension side panel, both against the same API.

### Marketplace Extraction (owner M004 → Phase 4)

- [x] **R008**: Marketplace-specific extraction (Temu first) lives behind an adapter interface: deterministic extraction of product title/URL/price and size chart, tested against saved page fixtures; marketplace selectors never leak into the normalization or fit engine.

### AI Extraction Fallback (owner M005 → Phase 5)

- [ ] **R009**: When deterministic extraction fails, a vision LLM (Gemini, flash-class) interprets chart images with strict schema validation, reject/retry on invalid output, never fabricating values. AI is an extraction aid only and never decides the fit score.
- [ ] **R010**: Normalized charts are cached keyed by a stable marketplace/product identifier, storing raw-input hash, extractor version, parser version, model version when used, and timestamp; cached results are invalidatable when extraction code changes.

### Async Extraction (owner M006 → Phase 6)

- [x] **R011**: Expensive extraction (Playwright navigation, image acquisition, vision fallback) runs asynchronously via Redis + BullMQ with retries/backoff and observable job status; introduced only after the synchronous path is proven.

### Hardening (owner M007 → Phase 7)

- [x] **R012**: V1 hardening: rate limiting, structured logging and metrics, a fixture regression suite for extraction, adapter/extractor versioning, a cache invalidation policy, and graceful insufficient-data UX.
- [x] **REQ-V1-DONE**: Definition of V1 done — a user can: (1) define a fit profile; (2) open a supported marketplace shirt; (3) click "Check My Fit"; (4) have the system extract the size chart; (5) receive a recommended size; (6) see why it matches/doesn't match; (7) see a confidence level; (8) receive a safe insufficient-data result when measurements cannot be trusted. No marketplace-wide search required for V1 completion.

## v2 Requirements

Deferred to future release. Tracked but not in the current roadmap.

- **R014**: The web app shows saved good-fitting clothes and evaluation history for reference. *(deferred — useful retention/reference later; not needed for the V1 check-my-fit loop)*
- **R015**: Additional marketplace adapters (AliExpress, SHEIN, Amazon, ASOS, eBay, others) after Temu is proven. *(deferred — each adapter is incremental work behind the established interface)*

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| R016 — Marketplace-wide crawling, product indexing, cross-marketplace search | Anti-feature; search is the documented future direction after the V1 engine is proven |
| R017 — Mobile / native app | Anti-feature; browser extension is the deliberate V1 surface (ADR-001) |
| R018 — Checkout / purchase automation | Anti-feature; the tool evaluates fit, it does not transact |
| R019 — Camera body measurement / ML-trained fit prediction | Anti-feature; profiles are entered manually |
| R020 — LLM deciding the final fit score or recommendation | Anti-feature; determinism and explainability of the fit decision are the product's core promise |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| R001 | Phase 2 | Complete |
| R002 | Phase 1 | Pending |
| R003 | Phase 1 | Pending |
| R004 | Phase 1 | Pending |
| R005 | Phase 3 | Pending |
| R006 | Phase 2 | Complete |
| R007 | Phase 3 | Pending |
| R008 | Phase 4 | Complete |
| R009 | Phase 5 | Pending |
| R010 | Phase 5 | Pending |
| R011 | Phase 6 | Complete |
| R012 | Phase 7 | Complete |
| R013 | Phase 2 | Complete |
| REQ-V1-DONE | Phase 7 | Complete |
| R014 | Deferred (v2) | Deferred |
| R015 | Deferred (v2) | Deferred |
| R016 | Out of scope | n/a |
| R017 | Out of scope | n/a |
| R018 | Out of scope | n/a |
| R019 | Out of scope | n/a |
| R020 | Out of scope | n/a |

**Coverage:**

- v1 requirements: 14 total (13 active + REQ-V1-DONE definition)
- Mapped to phases: 14
- Unmapped: 0 ✓
- Deferred: 2 (R014, R015)
- Out of scope: 5 (R016–R020)

---
*Requirements defined: 2026-08-14*
*Last updated: 2026-08-14 after roadmap bootstrap (new-project-from-ingest)*
