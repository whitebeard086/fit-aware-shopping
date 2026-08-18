# Phase 4: Real Marketplace Adapter - Context

**Gathered:** 2026-08-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver a real Temu product-page extractor behind the `MarketplaceExtractor` adapter interface (new `packages/extraction` package with fixture + Temu adapters and a shared registry), feeding the existing `@fit/measurements` normalization and `@fit/fit-engine` unchanged (R008). The extension detects real Temu product pages, extracts title/URL/price and the size chart deterministically, and the flow routes through a new `POST /v1/extraction/normalize` endpoint that owns chart normalization before evaluation. Extraction is verified against saved page fixtures — regression tests never touch a live Temu page — and Temu selectors never leak into `packages/measurements` or `packages/fit-engine` (ADR-006).

</domain>

<decisions>
## Implementation Decisions

### Live Extraction Strategy
- **D-01:** Hybrid extraction — read Temu's embedded page state (JS/SSR JSON payload) first; fall back to visible DOM scraping for title, price, and size chart. — **Reversibility:** costly — dropping either path later means reworking the adapter's data sources and its fixture set.
- **D-02:** Ladder-based size-chart reveal — read the visible chart on load; only if absent, programmatically click the size-guide/expander and re-scan. — **Reversibility:** reversible.
- **D-03:** Graceful, chart-hard failure handling — the size chart is the hard requirement (absent chart → insufficient-data outcome with diagnostics); missing title/price are dropped with diagnostics and extraction continues. — **Reversibility:** reversible.
- **D-04:** Image-only charts are detected and exposed (chart image URL + image-chart marker in the output) so Phase 5's vision fallback knows what to grab. No screenshot capture or LLM work in Phase 4. — **Reversibility:** reversible.

### Temu Page Detection & Dispatch
- **D-05:** Dual-mode via registry — the existing fixture extraction becomes a formal fixture adapter; both fixture + Temu adapters live in `packages/extraction` behind a registry; the content script asks `canHandle(url)` to decide whether to show Check My Fit and which adapter runs. — **Reversibility:** costly — this refactors the Phase 3 content script and extension manifest matches.
- **D-06:** Strict URL matcher — `canHandle` accepts host `*.temu.com` + path `goods.html` + `goods_id` query param; `goods_id` becomes the product `externalId`. Matches the URL shape already used in the API e2e (`https://www.temu.com/goods.html?goods_id=...`). — **Reversibility:** reversible.
- **D-07:** Extract current page state — the currently selected variant's title/price/size chart, read from the live DOM at Check My Fit time. The adapter does not drive variant clicks. — **Reversibility:** reversible.

### Fixture Capture & Regression Format
- **D-08:** Hybrid fixture set — real captured Temu page snapshots as the primary fixtures, plus hand-authored synthetic HTML for edge cases that don't exist on live pages (malformed chart, mixed units, image-only chart, incomplete chart, hidden-behind-interaction chart per docs/EXTRACTION.md's fixture list). — **Reversibility:** costly — the fixture set defines the regression suite; swapping sources later means recapturing and re-validating fixtures.
- **D-09:** Real snapshots stored as pruned structural HTML — scripts, trackers, styles, images, and external references stripped; DOM structure, class names, and attributes the adapter queries preserved. — **Reversibility:** reversible.
- **D-10:** Manual capture + prune script — the owner saves real Temu product-page HTML from the browser; a small repo script prunes it into fixtures. No scraping infra added (M001 constraint).

### Adapter Output Contract
- **D-11:** New `POST /v1/extraction/normalize` endpoint accepting `RawProductData` (raw strings/attributes, rawSizeChart text, rawAttributes, sizeChartImageUrl, extractionMethod, extractorVersion, marketplace, externalId, url, title, price, currency). Adopts the `RawProductData` shape from docs/EXTRACTION.md and the endpoint from docs/API_CONTRACT.md. — **Reversibility:** one-way — publishes a documented API contract; Phase 6 (async jobs) depends on this endpoint, so removing it breaks the API surface.
- **D-12:** The normalize endpoint owns the daily Check My Fit loop — content script adapter emits `RawProductData` → `POST /v1/extraction/normalize` returns normalized sizes + diagnostics → extension sends the normalized output to `POST /v1/fit/evaluate` (evaluate's DTO gains a normalized-sizes variant; planner detail). Phase 6 makes the same endpoint async. — **Reversibility:** costly — changes the evaluate DTO contract and the extension message shape (`ExtractedProductData` in apps/extension/lib/messaging.ts).
- **D-13:** Full raw payload — the adapter populates rawSizeChart text, rawAttributes, and sizeChartImageUrl in the normalize request, enabling Phase 5 cache keys (raw-input hash, R010) and the ADR-009 raw+normalized audit trail from day one. — **Reversibility:** reversible.
- **D-14:** The normalize response returns normalized sizes + diagnostics + extraction metadata so the extension can warn about dropped rows (e.g., "2 sizes rejected — unparseable values") before the user evaluates. — **Reversibility:** reversible.

### the agent's Discretion
- Content-script registration mechanics (shared entrypoint matching both hosts vs. per-adapter entrypoints) — planner decides.
- Exact normalize response schema and evaluate DTO variant shape — planner decides from API_CONTRACT.md.
- Versioning scheme for adapter extractor version (mirrors `PARSER_VERSION` pattern in `packages/measurements`).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Extraction contract
- `docs/EXTRACTION.md` — Extraction priority ladder, `MarketplaceExtractor` interface, `RawProductData` shape, normalization mapping, caching, and the test-fixture list. The authoritative source for D-01/D-02/D-04/D-11.
- `docs/ARCHITECTURE.md` §6 (Extraction boundary), §8 (Failure handling), §9 (Security) — adapter isolation, insufficient-data rules, untrusted-input handling.
- `docs/API_CONTRACT.md` §Extraction — `POST /v1/extraction/normalize` (sync) and the async jobs endpoints (Phase 6); API principles (keep marketplace-specific details out of generic fit endpoints).

### Architecture & decisions
- `docs/DECISIONS.md` — ADR-006 (marketplace adapters), ADR-009 (store raw + normalized), ADR-010 (fit score vs confidence separation).
- `docs/DATA_MODEL.md` — `Product` / `ProductSize` shapes, units (canonical cm), persistence guidance (extraction method/version, raw retention).
- `docs/V1_PLAN.md` §Phase 5 (real marketplace extraction) — phase-level task checklist this phase builds toward.

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — R008 (this phase), R015 (additional marketplaces — deferred v2).
- `.planning/ROADMAP.md` Phase 4 — Goal, Success Criteria (1–4), dependencies, UI hint.
- `.planning/PROJECT.md` — Constraints (ADR-006 isolation), Key Decisions table.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/measurements/src/index.ts` — `normalizeChart`, `parseChartText` (raw text → `StructuredSizeRow[]`), `PARSER_VERSION`, `RawSizeRow`/`RawMeasurementRow`/`StructuredSizeRow`/`NormalizedSize`/`Diagnostic` types. All building blocks for the normalize endpoint exist here (zero infra deps, ADR-004).
- `packages/types/src/lib/product.ts` — `Product` (marketplace, externalId, url, title, price, currency, sourceData) and `ProductSize` shapes; `CANONICAL_UNIT`; 12-hex sha256(`marketplace:url`) product-id scheme (established in `apps/api/src/app/fit/fit.service.ts` `toProduct`/`deriveStableId`).
- `apps/extension/entrypoints/fixture-detection.content/extract.ts` — existing fixture DOM extraction (`h1`, `table#size-chart`) — becomes the formal fixture adapter.
- `apps/extension/lib/messaging.ts` — typed message protocol; `ExtractedProductData { title, url, sizes: RawSizeRow[] }` — shape will evolve to carry `RawProductData` (D-12).
- `docker/docker-compose.yml` — nginx fixture service serving `./fixture/html/*.html` at localhost:8080 (shirt-1, shirt-2, pants-1); fixture host the content script matches today.
- `apps/extension/vitest.config.mts` — **jsdom** test environment (already a dependency) — the DOM simulation the adapter regression tests run on.
- `packages/api-client/src/convert.ts` — `rawToStructured` conversion used by the web/extension API client.

### Established Patterns
- Extract on page activation (page load / SPA navigation), not on button click — Phase 3 convention (03-02, review-resolved) that Phase 4 extends to real Temu pages.
- Content script → background → side panel message flow (`setProductData`/`getProductData`).
- Chart normalization inside the API with `422 UNPARSEABLE_CHART` when zero sizes normalize (D-03; `fit.service.ts`).
- Diagnostics with `severity: info|warning|error`, non-info merged into evaluate `warnings[]` (D-14 builds on this).
- `@Controller('fit')` single-segment + global `v1` prefix; `@HttpCode(200)` on stateless reads (Phase 2 conventions the new extraction module should follow).

### Integration Points
- Content script manifest match broadens from `http://localhost:8080/product/*` to also cover `*.temu.com` (D-05/D-06) — `apps/extension/entrypoints/fixture-detection.content/index.tsx`.
- Side panel hardcodes `marketplace: 'fixture'` (`apps/extension/entrypoints/sidepanel/App.tsx`) — must become marketplace-agnostic (derive from extracted data).
- New `POST /v1/extraction/normalize` module in `apps/api` alongside `fit`/`auth`/`fit-profiles` (D-11).
- `POST /v1/fit/evaluate` DTO (`apps/api/src/app/fit/dto/evaluate.dto.ts`) extended to accept normalized sizes (D-12).
- Phase 5 cache keying (R010) and Phase 6 async jobs land on the `/v1/extraction/normalize` endpoint and the `RawProductData` payload (D-13).

</code_context>

<specifics>
## Specific Ideas

- The extension's existing fixture pages (localhost:8080) must keep working after the adapter refactor — the Phase 3 demo stays intact (D-05).
- The normalize endpoint and RawProductData should match docs/EXTRACTION.md and docs/API_CONTRACT.md shapes rather than a new bespoke contract (user explicitly chose docs alignment over the inline-rows shortcut).
- No specific UI references beyond the existing side-panel evaluation card.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 4-Real Marketplace Adapter*
*Context gathered: 2026-08-18*