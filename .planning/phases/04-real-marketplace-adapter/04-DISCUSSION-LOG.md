# Phase 4: Real Marketplace Adapter - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-18
**Phase:** 4-Real Marketplace Adapter
**Areas discussed:** Live extraction strategy, Temu page detection & dispatch, Fixture capture & regression format, Adapter output contract

---

## Live Extraction Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid: state first, DOM fallback (Recommended) | Follows the EXTRACTION.md priority ladder exactly; most robust to Temu DOM changes. Researcher maps Temu's actual payload during research to confirm it exists before committing. | ✓ |
| Visible DOM scraping only | Simplest, closest to today's fixture extractor. Relies on the fixture regression suite (Phase 7) to catch Temu DOM drift. | |
| Researcher decides from live pages | Let the phase researcher inspect live Temu pages and decide the strategy from evidence before planning. | |

**User's choice:** Hybrid: state first, DOM fallback
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Ladder-based reveal (Recommended) | Reads the chart if present on load; if absent, clicks the size guide / expander and re-scans. Covers the common Temu pattern while keeping a deterministic first path. | ✓ |
| Visible-on-load only | Only reads what's in the DOM on page load. Simplest and fully deterministic; pages needing a click report insufficient data. | |
| Always interact | Always click the size guide to open the full chart, then read it. Most coverage but adds timing dependencies to every extraction. | |

**User's choice:** Ladder-based reveal
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Graceful, chart-hard (Recommended) | Chart is the hard requirement — absent chart = insufficient-data outcome with diagnostics. Title/price missing are dropped with diagnostics but extraction continues. Matches ARCHITECTURE.md §8 failure handling. | ✓ |
| Strict all-or-nothing | Any required field missing (title, price, or chart) fails the extraction with insufficient data. Simplest mental model. | |
| Fully graceful | Every field best-effort; evaluate whatever exists. Most coverage but risks silently scoring on incomplete data. | |

**User's choice:** Graceful, chart-hard
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Detect + expose image URL (Recommended) | When the chart is image-only, the adapter reports the chart image URL + an 'image chart' marker so Phase 5's vision fallback knows exactly what to grab. No screenshot/LLM work in Phase 4. | ✓ |
| Report insufficient data | Phase 4 treats image-only charts as insufficient data; Phase 5 re-visits and captures the image itself. | |
| Planner decides | Let the planner decide based on the researcher's live-page findings about how often Temu ships image-only charts. | |

**User's choice:** Detect + expose image URL
**Notes:** Sets the Phase 4/5 seam.

---

## Temu Page Detection & Dispatch

| Option | Description | Selected |
|--------|-------------|----------|
| Dual-mode via registry (Recommended) | Adapters (fixture + Temu) live in packages/extraction behind a registry; the content script asks canHandle(url) to decide whether to show Check My Fit and which adapter to run. Fixture pages keep working for dev/demo. | ✓ |
| Switch to Temu only | Extension detects and extracts real Temu pages only; fixture pages no longer trigger the extension. Simplest but loses the browser demo. | |
| Keep fixture script + add Temu script | Keep the existing fixture content script untouched and add a separate Temu content script + adapter alongside it. | |

**User's choice:** Dual-mode via registry
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Strict: goods.html + goods_id (Recommended) | canHandle matches host *.temu.com + path goods.html + goods_id query param. goods_id becomes the externalId. Matches the URL shape already used in fit.e2e-spec.ts. | ✓ |
| Any path with goods_id | Any temu.com URL carrying a goods_id query param counts as a product page, regardless of path. More tolerant of route changes. | |
| Any temu.com page | Any temu.com page triggers Check My Fit; extraction decides it's not a product and reports insufficient data. | |

**User's choice:** Strict: goods.html + goods_id
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Current page state (Recommended) | The adapter extracts the currently selected variant's title/price/size chart from the live DOM state at Check My Fit time. No driving of variant clicks. | ✓ |
| First/default variant | Always extract the first/default variant's data regardless of what's selected on screen. | |
| Planner decides | Let the planner decide how much variant awareness the first adapter needs. | |

**User's choice:** Current page state
**Notes:** None.

---

## Fixture Capture & Regression Format

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid: real + synthetic (Recommended) | Capture real Temu product-page HTML as the primary fixtures (sanitized/pruned), plus hand-authored synthetic HTML for the edge cases that don't exist on live pages (malformed chart, mixed units, image-only). | ✓ |
| Synthetic only | All fixtures are hand-authored HTML that mimics Temu's DOM. Small and controllable, but risks diverging from real Temu structure. | |
| Real snapshots only | Use only HTML captured from live Temu pages, no hand-authored fixtures. | |

**User's choice:** Hybrid: real + synthetic
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Pruned structural HTML (Recommended) | Strip <script>/<style>/tracking/images/external refs but keep the DOM structure, class names, and attributes the adapter queries. Small, deterministic, privacy-safe. | ✓ |
| Full raw snapshots | Store the page exactly as fetched. Most faithful but heavy and noisy. | |
| Minimal subset | Keep only the minimal nodes the adapter reads (title, price, chart). Smallest footprint. | |

**User's choice:** Pruned structural HTML
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Manual save + prune script (Recommended) | Owner opens real Temu shirt product pages in the browser, saves the HTML, and a small repo script prunes them into fixtures. No scraping infra added. | ✓ |
| Automated capture tool | Phase 4 builds a capture tool that fetches pages and produces pruned fixtures automatically. | |
| Planner decides | Let the planner choose the capture path during planning. | |

**User's choice:** Manual save + prune script
**Notes:** None.

---

## Adapter Output Contract

| Option | Description | Selected |
|--------|-------------|----------|
| Inline rows + audit fields (Recommended) | Adapter emits structured rows (RawSizeRow[]) plus audit metadata (marketplace, externalId, extractionMethod, extractorVersion, sizeChartImageUrl). Existing evaluate endpoint unchanged; no new API in Phase 4. | |
| New /v1/extraction/normalize | Build POST /v1/extraction/normalize accepting RawProductData (raw strings/attributes), parse+normalize API-side, then evaluate. Matches docs exactly but adds a phase-4 endpoint + two-hop flow. | ✓ |
| Evaluate accepts RawProductData | Adapter emits RawProductData; the existing evaluate endpoint's DTO is extended to accept it. One hop but couples marketplace concerns into the fit endpoint. | |

**User's choice:** New /v1/extraction/normalize
**Notes:** User explicitly chose the docs-aligned endpoint over the recommended inline shortcut.

| Option | Description | Selected |
|--------|-------------|----------|
| Normalize endpoint owns the loop (Recommended) | Content script adapter emits RawProductData → POST /v1/extraction/normalize returns normalized sizes + diagnostics → extension sends that to /v1/fit/evaluate. The endpoint owns normalization; Phase 6 makes the same endpoint async. | ✓ |
| Endpoint for async path only | Daily loop unchanged (RawSizeRow[] → evaluate); /v1/extraction/normalize built now for the async worker path and audit, used later in Phase 6. | |
| Planner decides | Let the planner resolve the exact hop structure from API_CONTRACT during planning. | |

**User's choice:** Normalize endpoint owns the loop
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Full raw payload (Recommended) | Adapter populates rawSizeChart text, rawAttributes, and sizeChartImageUrl in RawProductData sent to /v1/extraction/normalize. Phase 5 can hash the raw input for cache keys; ADR-009 audit trail from day one. | ✓ |
| Minimal for now | Adapter sends only the fields normalization needs now; raw capture added when Phase 5 caching lands. | |
| Planner decides | Let the planner size the payload from Phase 5 requirements during planning. | |

**User's choice:** Full raw payload
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Return diagnostics (Recommended) | POST /v1/extraction/normalize returns normalized sizes + diagnostics + extraction metadata. Extension can warn about dropped rows before the user evaluates. | ✓ |
| Sizes only | Normalize returns sizes only; diagnostics continue surfacing only via evaluate's warnings as today. | |
| Planner decides | Let the planner decide what the normalize response carries. | |

**User's choice:** Return diagnostics
**Notes:** None.

---

## the agent's Discretion

- Content-script registration mechanics (shared entrypoint matching both hosts vs. per-adapter entrypoints).
- Exact normalize response schema and evaluate DTO variant shape.
- Adapter extractor versioning scheme (mirrors `PARSER_VERSION` pattern in `packages/measurements`).

## Deferred Ideas

None — discussion stayed within phase scope.