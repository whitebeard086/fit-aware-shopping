---
phase: 04-real-marketplace-adapter
reviewer: opencode (mimo-v2.5-pro)
date: 2026-08-19
cycle: 2
plans_reviewed: [04-01-PLAN.md, 04-02-PLAN.md, 04-03-PLAN.md, 04-04-PLAN.md]
---

# Phase 4 — Plan Reviews (Cycle 2)

## Cycle 1 Fix Verification

All 7 cycle 1 findings have been adequately addressed:

| # | Finding | Status | Evidence |
|---|---------|--------|----------|
| 1-1/X-1 | PageContext missing click(el) | ✅ FIXED | Plan 1 line 103: acceptance criteria includes `click(el: Element): void`; line 117: interface definition includes it; line 125: public API exports PageContext |
| 2-1 | Price conversion fallback | ✅ FIXED | Plan 2 line 93: explicit fallback chain — normalPrice → minOnSalePrice → omit price with diagnostic |
| 2-2 | rawAttributes shape underspecified | ✅ FIXED | Plan 2 line 93: exact shape `{ goods: { goodsProperty, specs }, skus: store.sku[], skuControl: { sizeGuideSpecKey, defaultSelectSpec }, sizeGuide: { show } }`; line 103: volatile fields explicitly excluded |
| 3-1 | Empty string rawSizeChart behavior | ✅ FIXED | Plan 3 line 103: "Empty string `rawSizeChart` (`""`) also returns 200 with `fail: true`" |
| 4-1 | Auto-normalize race condition | ✅ FIXED | Plan 4 line 140: `requestId` counter pattern; line 150: repeated in action with AbortController alternative |
| 4-2 | "stale" undefined | ✅ FIXED | Plan 4 line 140: "'stale' means the normalized result's URL does not match the current `productData.url`; no TTL cache needed this phase" |
| 4-3 | WXT matches note | ✅ FIXED | Plan 4 line 104: "WXT's `defineContentScript({ matches })` automatically generates the manifest entry; no manual wxt.config.ts change needed" |

---

## Overall Assessment

The four plans form a coherent, well-structured execution of the Phase 4 ROADMAP. Cycle 1 fixes are properly integrated — PageContext now includes `click()`, price conversion has explicit fallback logic, rawAttributes shape is fully specified, the empty-string edge case is covered, race conditions are guarded, stale is defined, and the WXT convention is confirmed. The wave ordering remains correct (Plan 1 foundation → Plan 2 Temu adapter + Plan 3 API in parallel → Plan 4 extension integration). Threat models are thorough with real STRIDE categories and actionable mitigations.

**No new HIGH-severity concerns.** Two MEDIUM/LOW concerns remain actionable for the executor.

---

## Plan 1: @fit/extraction package scaffold + AdapterRegistry + FixtureAdapter migration

### Objective Alignment
**PASS** — Directly delivers the adapter-isolation foundation for R008 (ADR-006). The tracer (FixtureAdapter end-to-end) proves the contract before the Temu adapter builds on it.

### Task Ordering
**PASS** — Task 1 (scaffold + types + registry + FixtureAdapter) → Task 2 (module-boundary gate + nx sync + prune script). Dependencies correct.

### Acceptance Criteria
**PASS** — Specific, testable, traceable. PageContext now includes `click(el: Element): void` (cycle 1 fix verified at line 103).

### Threat Model
**PASS** — T-04-01 (fixture DOM reads), T-04-02 (fixture HTML disclosure), T-04-SC (npm installs) appropriate.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 1-2 | LOW | `EXTRACTOR_VERSION = '0.1.0'` is hardcoded with only a brief note: "mirrors PARSER_VERSION semver convention" (line 114). The versioning convention is now stated but not enforced. | Acceptable for phase 4; enforcement can be added to the module-boundary gate later. No action required. |
| 1-3 | LOW | Prune script (Task 2) has no automated smoke test beyond "runs on a sample HTML file" (line 167). Edge cases (empty file, no `</body>`, multiple rawData scripts) are undocumented. | Acceptable risk for a dev-only tool. No action required for execution. |

---

## Plan 2: TemuAdapter + fixtures + real-fixture regression

### Objective Alignment
**PASS** — Delivers the core phase capability: deterministic Temu extraction behind the adapter interface, verified against pruned real fixtures.

### Task Ordering
**PASS** — Task 1 (core adapter) → Task 2 (synthetic fixtures + unit tests) → Task 3 (blocking human checkpoint) → Task 4 (prune + oracle + regression test). Early checkpoint placement correct.

### Acceptance Criteria
**PASS** — Price fallback chain is explicit (line 93), rawAttributes shape is fully specified (line 93), volatile field exclusion is documented (line 103).

### Threat Model
**PASS** — T-04-02 (malicious rawData JSON, high), T-04-03 (price spoofing, medium), T-04-04 (tracker exfiltration, medium) appropriate.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 2-3 | LOW | Task 4 requires fixture-header comments with "source goods_id, capture date, prune date" (line 189) but the prune script only provides "a fixture-header comment placeholder the caller can populate" (Plan 1 line 161). No automated mechanism fills these fields. The action says "Add a fixture-header comment" (line 195) but relies on the executor to manually fill it. | Clarify in Task 4 action: "After running the prune script, manually fill the fixture-header comment with the source goods_id from the raw file's URL/capture metadata, the capture date, and the prune date (today)." |

---

## Plan 3: POST /v1/extraction/normalize + evaluate normalizedSizes variant

### Objective Alignment
**PASS** — Delivers the normalize endpoint (D-11/D-14) and the evaluate normalizedSizes variant (D-12). Correctly follows Phase 2 NestJS conventions.

### Task Ordering
**PASS** — Task 1 (normalize endpoint) and Task 2 (evaluate variant + api-client) in wave 2, depends_on [04-01]. Correct.

### Acceptance Criteria
**PASS** — Empty string rawSizeChart case explicitly covered (line 103, cycle 1 fix). Four e2e scenarios specified.

### Threat Model
**PASS** — T-04-05 (DoS via oversized chart, high), T-04-08 (normalizedSizes injection, high) are critical threats, both mitigated.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 3-2 | MEDIUM | Task 2 action says to apply the IsXor constraint for sizes/normalizedSizes (line 155) but does not specify the **error message** for the both-present case. The executor needs to return a user-friendly 422 error, not a class-validator internal message. | Add to Task 2 action: "Both-sizes-present → 422 with error code VALIDATION_FAILED and message 'Provide either sizes or normalizedSizes, not both'." |

---

## Plan 4: Extension dual-mode dispatch + marketplace-agnostic side panel

### Objective Alignment
**PASS** — Delivers the user-facing capability (R008, success criteria 1 & 4). Phase 3 fixture demo stays intact.

### Task Ordering
**PASS** — Task 1 (content-script dispatch + messaging) → Task 2 (side panel UI). Correct dependency.

### Acceptance Criteria
**PASS** — Auto-normalize race guard specified (line 140/150), stale defined (line 140/150), WXT convention confirmed (line 104). InsufficientDataCard test coverage added (line 160).

### Threat Model
**PASS** — T-04-09 (XSS via extracted title, high), T-04-10 (malicious rawData, high) are critical threats. React default text rendering is correct mitigation.

### Findings

| # | Severity | Finding | Recommendation |
|---|----------|---------|----------------|
| 4-4 | LOW | Marketplace badge acceptance criteria (line 139) still uses the phrase "'Temu' on live, 'Fixture' on localhost" while the action (line 149) correctly uses "rendering 'Temu' when marketplace is 'temu' and 'Fixture' when 'fixture'". These are semantically equivalent but could confuse the executor. | Align criteria to match action: "rendering 'Temu' when `data.marketplace === 'temu'` and 'Fixture' when `data.marketplace === 'fixture'`." |

---

## Cross-Plan Concerns

| # | Severity | Concern | Recommendation |
|---|----------|---------|----------------|
| X-2 | LOW | All four plans reference `@fit/extraction` as a workspace dependency but only Plan 4 explicitly adds it to `apps/extension/package.json`. Plans 2 and 3 import from `@fit/extraction` — wave dependencies handle this correctly. | No action needed. |

---

## Consensus Summary

### Agreed Strengths
- ADR-006 isolation enforced at every layer (extraction package scope, module-boundary gate, adapter-only selectors)
- Blocking human checkpoint (Plan 2 Task 3) correctly gated early to avoid blocking pure adapter work
- Normalize endpoint 200-with-fail:true vs 422 distinction well-reasoned
- Determinism across adapter boundary structurally guaranteed by normalizedSizes variant
- Cycle 1 fixes are thorough and well-integrated

### Agreed Concerns
- None (all cycle 1 concerns resolved; no new HIGHs)

### Divergent Views
- None

## CYCLE_SUMMARY
current_high=0 current_actionable=2

## Current HIGH Concerns
None.

## Current Actionable Non-HIGH Concerns
- **3-2 (MEDIUM)**: Plan 3 Task 2 — IsXor error message for both-sizes-present case not specified. Add: "Both-sizes-present → 422 with error code VALIDATION_FAILED and message 'Provide either sizes or normalizedSizes, not both'." to the Task 2 action section.
- **2-3 (LOW)**: Plan 2 Task 4 — Fixture-header comment relies on manual fill. Clarify in Task 4 action that the executor must manually populate the header with source goods_id, capture date, and prune date after running the prune script.
