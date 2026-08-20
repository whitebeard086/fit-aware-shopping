---
phase: 04-real-marketplace-adapter
plan: 02
subsystem: extraction
tags: [nx, extraction, temu, adapter, jsdom, rawdata, d-08, d-09, d-10, r008]

requires:
  - phase: 04-01
    provides: @fit/extraction package, MarketplaceExtractor, PageContext, AdapterRegistry, tools/prune-fixture.mjs, RawProductData contract
provides:
  - TemuAdapter (MarketplaceExtractor) — rawData-first ladder (ssr-state → dom → dom-reveal → image-chart) + strict canHandle (D-06)
  - isTemuGoodsUrl pure strict matcher (host *.temu.com + /goods.html + numeric goods_id)
  - parseRawDataScript — isolated-world-safe script textContent → JSON.parse (never eval)
  - TemuRawData / TemuSku / TemuGoods store-owned types (incl. sizeDescHoverLists)
  - 5 synthetic fixtures + rawData/temu.adapter unit tests (33 tests)
  - 4 pruned real-capture fixtures + expected-oracle JSON + real-fixture regression tests (16 tests)
  - raw-fixtures/.gitignore (raw originals never committed, D-09)
  - sizeDescHoverLists reading + size-label dedup in composeSizeChart
affects: [04-03 normalize endpoint, 04-04 extension rewiring, 05 Gemini extraction fallback]

tech-stack:
  added: []
  patterns:
    - "rawData-first ladder with visible-DOM + size-guide-reveal + image-only fallbacks (D-01/D-02/D-04)"
    - "sizeDescHoverLists[].sizeDescList[].content as the real Temu measurement carrier, deduped by size label"
    - "expected-oracle JSON golden-file regression (D-08): adapter output deep-equals committed oracle, no live Temu"

key-files:
  created:
    - packages/extraction/src/temu/raw-data.ts
    - packages/extraction/src/temu/raw-data.test.ts
    - packages/extraction/src/temu/temu.adapter.ts
    - packages/extraction/src/temu/temu.adapter.test.ts
    - packages/extraction/src/__fixtures__/synthetic-malformed-chart.html
    - packages/extraction/src/__fixtures__/synthetic-mixed-units.html
    - packages/extraction/src/__fixtures__/synthetic-image-only-chart.html
    - packages/extraction/src/__fixtures__/synthetic-incomplete-chart.html
    - packages/extraction/src/__fixtures__/synthetic-hidden-chart.html
    - packages/extraction/src/__fixtures__/temu-hoodie-shirt-1.html + .expected.json
    - packages/extraction/src/__fixtures__/temu-polo-longsleeve-1.html + .expected.json
    - packages/extraction/src/__fixtures__/temu-jeans-1.html + .expected.json
    - packages/extraction/src/__fixtures__/temu-dress-pants-1.html + .expected.json
    - packages/extraction/raw-fixtures/.gitignore
  modified:
    - packages/extraction/src/index.ts (Temu re-exports)
    - packages/extraction/README.md (real-data note + capture/prune workflow)

key-decisions:
  - "Real Temu SKUs carry measurements in sizeDescHoverLists[].sizeDescList[].content, not a flat sizeDesc — adapter reads both with fallback, preserving synthetic/legacy compat"
  - "Size chart deduped by size label (N colors × M sizes → M unique lines) since identical sizes share measurements across colors"
  - "Raw originals gitignored under raw-fixtures/ (D-09); only pruned structural fixtures + expected-oracle JSON committed"
  - "Expected-oracle JSON pins the exact RawProductData (title, externalId, price, rawSizeChart, rawAttributes stable subsets, extractionMethod, extractorVersion) so the R010 raw-input hash / ADR-009 audit trail are regression-covered"

patterns-established:
  - "Golden-file oracle regression: adapter reproduces committed .expected.json byte-for-byte without a live page"
  - "Provenance fixture headers (goods_id + capture/prune dates) per Pitfall 2 to prevent silent stale-selector passes"

requirements-completed: [R008]

coverage:
  - id: D1
    description: "TemuAdapter with strict canHandle + rawData-first ladder (ssr-state/dom/dom-reveal/image-chart) + current-state extraction, registered in AdapterRegistry"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/extraction/src/temu/temu.adapter.test.ts#isTemuGoodsUrl + TemuAdapter.extractProduct rawData primary path + DOM ladder + size-guide reveal + image-only + registry dispatch"
        status: pass
      - kind: other
        ref: "nx lint extraction"
        status: pass
    human_judgment: false
  - id: D2
    description: "composeSizeChart reads sizeDescHoverLists[].sizeDescList[].content (real Temu carrier) with sizeDesc/sizeDescList fallbacks, deduped by size label, feeding parseChartText→normalizeChart unchanged (Pattern 2, Pitfall 5)"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/extraction/src/temu/temu.adapter.test.ts#composes {specValue}: {sizeDesc} lines + real-fixture normalize tests"
        status: pass
    human_judgment: false
  - id: D3
    description: "4 owner-captured real Temu pages pruned into structural fixtures with expected-oracle JSON; real-fixture regression tests pass without a live Temu page (D-08/D-09/D-10)"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/extraction/src/temu/temu.adapter.test.ts#TemuAdapter real-fixture regression (oracle deep-equal for hoodie/polo/jeans/dress-pants)"
        status: pass
    human_judgment: false
  - id: D4
    description: "rawAttributes carry non-empty stable store subsets (goods goodsProperty, skus, skuControl, sizeGuide) with volatile fields (serverTime/countdown) excluded — deterministic for R010 raw-input hash / ADR-009 (D-13, Pitfall 4)"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/extraction/src/temu/temu.adapter.test.ts#rawAttributes carry non-empty stable store subsets with no volatile fields"
        status: pass
    human_judgment: false
  - id: D5
    description: "Determinism — adapter produces deep-equal RawProductData across two runs over the same fixture (success criterion 4)"
    requirement: R008
    verification:
      - kind: unit
        ref: "packages/extraction/src/temu/temu.adapter.test.ts#produces deep-equal RawProductData across two runs + real-fixture determinism tests"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-08-20
status: complete
---

# Phase 04 Plan 02: TemuAdapter + Real-Fixture Regression Summary

**TemuAdapter with strict URL matcher, rawData-first extraction ladder, and sizeDescHoverLists support — driven by 4 pruned real Temu captures with expected-oracle JSON regression tests (49 extraction tests green, no live Temu access)**

## Performance

- **Duration:** 45 min (resumed across session; capture gate D-10)
- **Tasks:** 4
- **Files modified:** 15 created, 3 modified

## Accomplishments

- `TemuAdapter` implementing `MarketplaceExtractor` — rawData-first ladder (ssr-state → visible-DOM → size-guide reveal → image-only) with graceful chart-hard failure (D-01/D-02/D-03/D-04)
- `isTemuGoodsUrl` strict matcher (host `*.temu.com` + path `/goods.html` + numeric `goods_id`) per D-06
- `parseRawDataScript` — isolated-world-safe script `textContent` → `JSON.parse` (never eval, T-04-02)
- 5 synthetic edge-case fixtures + rawData/TemuAdapter unit tests (33 tests)
- **Real-data adaptation:** real Temu SKUs carry measurements in `sizeDescHoverLists[].sizeDescList[].content` — 0 of 48 hoodie SKUs had a flat `sizeDesc`. Added reading of that structure with fallbacks and size-label dedup
- 4 owner-captured real Temu pages pruned into structural fixtures (hoodie, long-sleeve polo, jeans, dress pants) with expected-oracle JSON and regression tests (16 tests) — pass without a live Temu page
- `raw-fixtures/.gitignore` (D-09) — raw originals never committed

## Task Commits

Each task was committed atomically:

1. **Task 1: TemuAdapter rawData-first ladder + strict matcher (core)** - `e1273a5` (feat) + `dbe8b3f` (fix: whitespace-tolerant rawData marker + visibility-aware DOM ladder)
2. **Task 2: Synthetic fixtures + Temu adapter unit tests (ladder, matcher, determinism)** - `85a3a07` (test)
3. **Task 3: Owner captures real Temu pages (D-10, blocking)** - human checkpoint, approved 4 captures
4. **Task 4: Prune real captures + expected-oracle JSON + real-fixture regression test** - `fcc34e0` (test) + `7fec810` (fix: TemuSku type import)

**Plan metadata:** `bed6b6a` (wip: paused at task 3/4)

## Files Created/Modified

- `packages/extraction/src/temu/raw-data.ts` - TemuRawData/TemuSku/TemuGoods types + parseRawDataScript (whitespace-tolerant marker)
- `packages/extraction/src/temu/temu.adapter.ts` - TemuAdapter, isTemuGoodsUrl, composeSizeChart (sizeDescHoverLists + dedup), visibility-aware DOM ladder
- `packages/extraction/src/temu/raw-data.test.ts` - parseRawDataScript unit tests
- `packages/extraction/src/temu/temu.adapter.test.ts` - 33 synthetic + 16 real-fixture regression tests
- `packages/extraction/src/__fixtures__/synthetic-*.html` (5) - edge-case fixtures
- `packages/extraction/src/__fixtures__/temu-{hoodie,polo,jeans,dress-pants}-1.html` + `.expected.json` - pruned real captures + oracles
- `packages/extraction/raw-fixtures/.gitignore` - ignores raw originals (D-09)
- `packages/extraction/README.md` - capture/prune workflow + real-data note
- `packages/extraction/src/index.ts` - Temu re-exports

## Decisions Made

- Read real Temu measurements from `sizeDescHoverLists` with `sizeDesc`/`sizeDescList` fallbacks (backward compatible with synthetic/legacy fixtures)
- Dedupe the size chart by size label — a garment with N colors × M sizes yields M unique lines
- Commit only pruned structural fixtures + expected-oracle JSON; raw originals stay gitignored (D-09, may contain tracking tokens)

## Deviations from Plan

### Auto-fixed Issues

**1. [Real-data gap — blocking] sizeDescHoverLists measurement carrier**
- **Found during:** Task 4 (prune + oracle authoring)
- **Issue:** Probe of the real hoodie capture showed 0 of 48 SKUs carry a flat `sizeDesc`; measurements live in `sku.sizeDescHoverLists[].sizeDescList[].content`. The adapter's `composeSizeChart` only read `sku.sizeDesc`, producing an empty chart on all 4 real fixtures.
- **Fix:** Added `skuMeasurementText()` resolving `sizeDesc` → `sizeDescHoverLists[].sizeDescList[].content` → `sizeDescList[].content`, and deduped lines by size label.
- **Files modified:** packages/extraction/src/temu/temu.adapter.ts, raw-data.ts
- **Verification:** All 4 real fixtures now produce full size charts (6/5/6/10 sizes); 49 tests pass.
- **Committed in:** fcc34e0 (test)

**2. [Typecheck — blocking] TemuSku type import**
- **Found during:** `nx build extraction` after Task 4
- **Issue:** `skuMeasurementText(sku: TemuSku)` referenced `TemuSku` without importing it — vitest transpiled past it but the strict build failed with TS2304.
- **Fix:** Added `type TemuSku` to the raw-data.js import.
- **Files modified:** packages/extraction/src/temu/temu.adapter.ts
- **Verification:** `nx run-many -t typecheck build test lint --projects extraction` all green.
- **Committed in:** 7fec810 (fix)

---

**Total deviations:** 2 auto-fixed (1 real-data correctness, 1 typecheck)
**Impact on plan:** Both fixes necessary for real-world correctness and a green build. No scope creep.

## Issues Encountered

- **Encoding corruption during header population:** initial PowerShell `Set-Content -Encoding utf8` rewrite mangled the `₦` (Naira U+20A6) multibyte chars into mojibake, causing oracle-mismatch test failures. Resolved by re-pruning from the intact raw originals and populating the fixture headers with the edit tool (UTF-8-preserving).
- **gsd-executor subagents return empty results** on this runtime (opencode + Windows) — executed plan tasks inline in the orchestrator (per handoff anti-pattern).

## Next Phase Readiness

- TemuAdapter proven against real captures (R008 extraction), ready for Plan 3 (`POST /v1/extraction/normalize` endpoint + normalizedSizes variant + api-client `normalize()`)
- 49 extraction tests form the regression baseline; oracles pin rawAttributes for the R010 raw-input hash
- No blockers — `pnpm check` failures on api-client/web/extension-lint/api are pre-existing (verified wave-1 diff scope; extraction + extension green)

---
*Phase: 04-real-marketplace-adapter*
*Completed: 2026-08-20*
