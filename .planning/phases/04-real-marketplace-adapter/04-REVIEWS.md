---
phase: 04-real-marketplace-adapter
reviewer: opencode (mimo-v2.5-pro)
date: 2026-08-19
plans_reviewed: [04-01-PLAN.md, 04-02-PLAN.md, 04-03-PLAN.md, 04-04-PLAN.md]
---

# Phase 4 — Plan Reviews

## Overall Assessment

The four plans form a coherent, well-structured execution of the Phase 4 ROADMAP. The wave ordering is correct (Plan 1 foundation → Plan 2 Temu adapter + Plan 3 API in parallel → Plan 4 extension integration). Threat models are thorough and reference real STRIDE categories with actionable mitigations. Acceptance criteria are specific and testable. The RESEARCH and CONTEXT documents are well-leveraged.

**Key strengths:**
- ADR-006 isolation is enforced at every layer (extraction package scope, module-boundary gate, adapter-only selectors)
- The blocking human checkpoint (Plan 2 Task 3) for real Temu capture is correctly gated early
- The normalize endpoint's 200-with-fail:true vs 422 distinction is well-reasoned
- Determinism across the adapter boundary (success criterion 4) is structurally guaranteed by the normalizedSizes variant

**Key concerns:**
- Plan 1's `PageContext` interface is missing the `click()` method that Plan 2's TemuAdapter requires for the size-guide reveal ladder (D-02)
- Plan 4's auto-normalize effect lacks race condition guards for SPA navigation
- Some ambiguity in Plan 2's rawAttributes structure could cause implementation drift

---

## Plan 1: @fit/extraction package scaffold + AdapterRegistry + FixtureAdapter migration

### Objective Alignment
**PASS** — Directly delivers the adapter-isolation foundation for R008 (ADR-006). The tracer (FixtureAdapter end-to-end) proves the contract before the Temu adapter builds on it.

### Task Ordering
**PASS** — Task 1 (scaffold + types + registry + FixtureAdapter) → Task 2 (module-boundary gate + nx sync + prune script). Dependencies are correct; Task 2 reads from Task 1 outputs.

### Acceptance Criteria
**PASS** — Specific, testable, and traceable to docs/EXTRACTION.md. The 7 migrated tests provide concrete verification.

### Threat Model
**PASS** — T-04-01 (fixture DOM reads, medium) and T-04-02 (fixture HTML disclosure, low) are appropriate. T-04-SC (npm installs, high) correctly notes zero new packages.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 1-1 | MEDIUM | `PageContext` interface in Task 1 defines `{ url, querySelector, querySelectorAll }` but **omits `click(el)`**. Plan 2 Task 1 explicitly requires `page.click(el)` for the size-guide reveal ladder (D-02: "locate the 'Size guide' trigger and `page.click(el)` then re-scan"). Without `click` in the interface, Plan 2 cannot implement the DOM-reveal extractionMethod. | Add `click(el: Element): void` to the `PageContext` interface in Task 1. Update the `action` description and `acceptance_criteria` to include it. |
| 1-2 | LOW | `EXTRACTOR_VERSION = '0.1.0'` is hardcoded without guidance on when/how to bump it. The RESEARCH says "agent discretion versioning scheme" but no convention is proposed. | Add a brief note: "bump minor on extraction logic changes, patch on fixture-only changes; mirrors PARSER_VERSION semver convention." |
| 1-3 | LOW | The prune script (Task 2) has no test or smoke verification beyond "runs on a sample HTML file." Edge cases (empty file, file without `</body>`, file with multiple rawData scripts) are untested. | Add a brief smoke test or at minimum document expected edge-case behavior in the action. |

---

## Plan 2: TemuAdapter + fixtures + real-fixture regression

### Objective Alignment
**PASS** — Delivers the core phase capability: deterministic Temu extraction behind the adapter interface, verified against pruned real fixtures (R008, success criteria 1–4).

### Task Ordering
**PASS** — Task 1 (core adapter) → Task 2 (synthetic fixtures + unit tests) → Task 3 (blocking human checkpoint) → Task 4 (prune + oracle + regression test). The early checkpoint placement (Task 3) correctly avoids blocking pure adapter work that only needs synthetic fixtures.

### Acceptance Criteria
**PASS** — Specific and testable. The rawData-first ladder, strict URL matcher, determinism spec, and rawAttributes population are all explicitly verified.

### Threat Model
**PASS** — T-04-02 (malicious rawData JSON, high) correctly identifies the primary attack surface. T-04-03 (price spoofing, medium) and T-04-04 (tracker exfiltration, medium) are appropriate.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 2-1 | MEDIUM | Task 1 action describes price conversion as "price from `normalPrice` (cents → `price/100`) or a `priceStr` field" but does not specify behavior when `normalPrice` is `null`/`undefined`/`0`. Temu rawData has `minOnSalePrice`, `maxOnSalePrice`, and `normalPrice` across different snapshots. The adapter needs explicit guidance: which field takes priority, and what happens when all are missing. | Add: "Read `normalPrice` first; fall back to `minOnSalePrice`; if both are null/undefined/0, omit `price` from RawProductData with a diagnostic." |
| 2-2 | MEDIUM | Task 1 says rawAttributes should carry "stable rawData subsets (store.goods goodsProperty/specs, store.sku[], store.skuControl, store.sizeGuide — volatile fields excluded per Pitfall 4)" but does not define the **shape** of the rawAttributes object. The executor may structure it as `{ goods: {...}, skus: [...], skuControl: {...}, sizeGuide: {...} }` or flatten it differently. This matters for Phase 5 cache keys (R010 raw-input hash) which depend on deterministic serialization. | Specify the exact shape: `rawAttributes: { goods: { goodsProperty, specs }, skus: [...], skuControl: { sizeGuideSpecKey, defaultSelectSpec }, sizeGuide: { show } }` with volatile fields explicitly listed as excluded. |
| 2-3 | LOW | Task 4 requires fixture-header comments with "source goods_id, capture date, prune date" but Plan 1's prune script (Task 2) only has "a fixture-header comment placeholder the caller can populate." No automated mechanism fills these fields. | Clarify that the executor manually fills the header after running the prune script, or enhance the prune script to accept `--goods-id` and `--capture-date` CLI args. |

---

## Plan 3: POST /v1/extraction/normalize + evaluate normalizedSizes variant

### Objective Alignment
**PASS** — Delivers the normalize endpoint (D-11/D-14) and the evaluate normalizedSizes variant (D-12), enabling the daily Check My Fit loop. Correctly follows Phase 2 NestJS conventions.

### Task Ordering
**PASS** — Task 1 (normalize endpoint, tracer) and Task 2 (evaluate variant + api-client) are correctly listed in wave 2 with `depends_on: [04-01]`. Task 2 depends on Task 1's DTO shapes but could conceptually start in parallel on the api-client side.

### Acceptance Criteria
**PASS** — The four e2e scenarios (200 with sizes, 200 fail:true, 422 malformed, 422 oversized) and the normalizedSizes determinism test are specific and testable.

### Threat Model
**PASS** — T-04-05 (DoS via oversized chart, high) and T-04-08 (normalizedSizes injection, high) are the critical threats, both mitigated by DTO caps and XOR constraints.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 3-1 | MEDIUM | Task 1 action says "Return 200 with `fail: true` when zero sizes normalize (D-03) — do NOT throw UNPARSEABLE_CHART here" but the acceptance criteria say "Chart-hard failure (rawSizeChart normalizes to zero sizes) returns 200 with `fail: true`." The plan does not explicitly cover the case where `rawSizeChart` is **empty string** (`""`). `parseChartText('')` returns `[]` → `normalizeChart([])` returns `{ sizes: [], fail: true }`. This is technically chart-hard but may be better as a 422 (empty input). | Clarify: "rawSizeChart empty string → 200 with fail:true (consistent with missing chart; the DTO already allows @IsOptional)." |
| 3-2 | LOW | Task 2's IsXor extension adds a second XOR constraint for `sizes`/`normalizedSizes`. The plan notes an A6 fallback if class-validator rejects a third key. However, the exact error message for the both-present case is not specified (the extension needs to return a user-friendly 422 error, not a class-validator internal message). | Add: "Both-sizes-present → 422 with error code VALIDATION_FAILED and message 'Provide either sizes or normalizedSizes, not both'." |

---

## Plan 4: Extension dual-mode dispatch + marketplace-agnostic side panel

### Objective Alignment
**PASS** — Delivers the user-facing capability (R008, success criteria 1 & 4): real Temu pages show Check My Fit, extract deterministically, and evaluate. The Phase 3 fixture demo stays intact.

### Task Ordering
**PASS** — Task 1 (content-script dispatch + messaging) → Task 2 (side panel UI). Task 2 depends on Task 1's RawProductData messaging protocol.

### Acceptance Criteria
**PASS** — The UI-SPEC interaction contract (Q1–Q6) is well-referenced. Auto-normalize, amber banner, gray insufficient-data card, and marketplace badge derivation are all explicitly specified.

### Threat Model
**PASS** — T-04-09 (XSS via extracted title, high) and T-04-10 (malicious rawData, high) are the critical threats. React's default text rendering is the correct mitigation for T-04-09.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 4-1 | MEDIUM | Task 2's auto-normalize effect ("on mount and when `productData.url` changes") does not address **race conditions during SPA navigation**. If the user navigates rapidly between Temu products, multiple normalize calls may be in-flight simultaneously. Without an AbortController or a staleness guard, a slow response from product A could overwrite the result from product B (which resolved faster). React strict mode in development double-fires effects, exacerbating this. | Add: "Track an `abortRef` or `requestId`; on each normalize call, increment a counter; when the response arrives, discard if the counter has moved on (stale closure pattern). Alternatively, use AbortController and cancel on cleanup." |
| 4-2 | MEDIUM | Task 2 says "if product data is present and normalized result is absent/stale for `product.url`" but **does not define 'stale'**. The plan needs to specify: (a) staleness = URL changed (simple key-change), or (b) staleness = TTL-based expiry, or (c) staleness = extraction metadata mismatch. Without this, the executor may implement a TTL cache (unnecessary complexity) or a URL-only check (correct for this phase). | Add: "'stale' means the normalized result's URL does not match the current `productData.url`; no TTL cache needed this phase (Phase 5 adds cache keys)." |
| 4-3 | MEDIUM | The action section says "Broaden `matches` to `['http://localhost:8080/product/*', '*://*.temu.com/*']`" but does not mention updating `apps/extension/wxt.config.ts`. WXT derives the manifest `matches` from the content script's `matches` export, but if the content script uses `defineContentScript({ matches: [...] })`, this is handled automatically. The plan should confirm this is the WXT convention (not a manual manifest edit). | Add a note: "WXT's `defineContentScript({ matches })` automatically generates the manifest entry; no manual wxt.config.ts change needed." |
| 4-4 | LOW | The marketplace badge rendering logic differs between the acceptance criteria ("'Temu' on live, 'Fixture' on localhost") and the action ("rendering 'Temu' when marketplace is 'temu' and 'Fixture' when 'fixture'"). These are equivalent but the criteria uses host-based language while the action uses marketplace-field-based language. | Align the acceptance criteria to match the action: "rendering 'Temu' when `data.marketplace === 'temu'` and 'Fixture' when `data.marketplace === 'fixture'`." |
| 4-5 | LOW | Task 2 creates two new components (InsufficientDataCard, EarlyDiagnosticsBanner) but the action only mentions "Add a `nx test extension` unit/component test asserting the marketplace badge derives from `data.marketplace` (not hardcoded) and that the banner count uses singular/plural copy." No test is specified for the InsufficientDataCard (e.g., "Re-check page" button triggers re-extract). | Add test assertions for InsufficientDataCard: "renders heading/body/action button; 'Re-check page' click sends getProductData message." |

---

## Cross-Plan Concerns

| # | Severity | Concern | Recommendation |
|---|----------|---------|----------------|
| X-1 | MEDIUM | Plan 1 defines `PageContext` without `click()`. Plan 2 requires `page.click(el)` for the size-guide reveal. Plan 4's content script constructs a `PageContext` from the real DOM and must supply `click`. If Plan 1 omits it, Plan 2 and Plan 4 must independently add it, risking inconsistent implementations. | Plan 1 must include `click(el: Element): void` in PageContext. |
| X-2 | LOW | All four plans reference `@fit/extraction` as a workspace dependency but only Plan 4 explicitly adds it to `apps/extension/package.json`. Plans 2 and 3 import from `@fit/extraction` but the package is created in Plan 1 — this is correct (wave dependency) but the import paths should be verified at execution time. | No action needed; wave dependencies handle this. |
