# Phase 4: Real Marketplace Adapter - Research

**Researched:** 2026-08-18
**Domain:** Browser-extension marketplace extraction (Temu), adapter isolation, fixture-driven regression testing, NestJS normalize endpoint
**Confidence:** HIGH (codebase facts + real archived Temu page snapshots verified; Temu live-DOM specifics validated against 3 archived captures 2022→2026, but current live structure must be confirmed against owner-captured fixtures)

## Summary

Temu product pages **do embed structured product state**, and it is directly consumable by the existing `@fit/measurements` pipeline — this was verified against three real archived Temu `goods.html` pages (2022-11-22 hoodie with size data, 2025-01-29, 2026-02-11) and an empirical probe run in this workspace: an inline `<script>` assigns `window.rawData = {…}` (≈536 KB JSON) containing `store.goods` (goodsId, goodsName, price in cents), `store.sku[]` (per-SKU `specs` + `sizeDesc` free text like `"Bust: 41.4 inch, Length: 28.4 inch"`), `store.sizeGuide` (show flag, jumpUrl), and `store.skuControl` (`sizeGuideSpecKey: "Size"`, `feedbackSize[]`). The probe composed `"S(4): Bust: 41.4 inch, Length: 28.4 inch"` lines and ran them through the existing `parseChartText` → `normalizeChart` with **zero changes to `packages/measurements`** — 5 sizes normalized, chest 105.16 cm. The size chart is **not** an HTML table in the SSR DOM (0 `<table>` tags across all snapshots); it lives as per-SKU text in rawData and/or behind a "Size guide" popup. Live fetches are blocked by an anti-bot challenge, confirming D-10 (manual browser capture) is the only viable capture path.

Key implementation facts: content scripts run in Chrome's isolated world and **cannot read page JS globals** — the adapter must read `window.rawData` via the script tag's `textContent` from the shared DOM (verified working in jsdom with `runScripts: 'outside-only'`), which is also the determinism guarantee for success criterion 4. WXT 0.20.27 (installed) supports multi-host `matches` arrays and the `wxt:locationchange` SPA-navigation event plus `MatchPattern` (both verified present in the installed dist). No new external packages are needed: jsdom 26.1.0 is already an extension devDependency and was empirically validated for fixture replay.

**Primary recommendation:** Build `packages/extraction` as a new workspace library (tag `scope:extraction`, depending only on `scope:pure` libs) hosting the `MarketplaceExtractor` interface, a registry, the formalized fixture adapter, and the Temu adapter whose primary path parses the preserved rawData script from the DOM (isolated-world safe), with the visible-DOM ladder as fallback. Capture 2–3 real Temu clothing pages via manual browser save (owner task, gated behind a checkpoint), prune with a repo script that preserves the rawData script, and drive the regression suite with jsdom. Add `POST /v1/extraction/normalize` (RawProductData DTO → `parseChartText` + `normalizeChart`), extend the evaluate DTO with a `normalizedSizes` variant (IsXor with `sizes`), and rewire the extension message protocol to carry `RawProductData` end-to-end.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Live Extraction Strategy
- **D-01:** Hybrid extraction — read Temu's embedded page state (JS/SSR JSON payload) first; fall back to visible DOM scraping for title, price, and size chart. — **Reversibility:** costly — dropping either path later means reworking the adapter's data sources and its fixture set.
- **D-02:** Ladder-based size-chart reveal — read the visible chart on load; only if absent, programmatically click the size-guide/expander and re-scan. — **Reversibility:** reversible.
- **D-03:** Graceful, chart-hard failure handling — the size chart is the hard requirement (absent chart → insufficient-data outcome with diagnostics); missing title/price are dropped with diagnostics and extraction continues. — **Reversibility:** reversible.
- **D-04:** Image-only charts are detected and exposed (chart image URL + image-chart marker in the output) so Phase 5's vision fallback knows what to grab. No screenshot capture or LLM work in Phase 4. — **Reversibility:** reversible.

#### Temu Page Detection & Dispatch
- **D-05:** Dual-mode via registry — the existing fixture extraction becomes a formal fixture adapter; both fixture + Temu adapters live in `packages/extraction` behind a registry; the content script asks `canHandle(url)` to decide whether to show Check My Fit and which adapter runs. — **Reversibility:** costly — this refactors the Phase 3 content script and extension manifest matches.
- **D-06:** Strict URL matcher — `canHandle` accepts host `*.temu.com` + path `goods.html` + `goods_id` query param; `goods_id` becomes the product `externalId`. Matches the URL shape already used in the API e2e (`https://www.temu.com/goods.html?goods_id=...`). — **Reversibility:** reversible.
- **D-07:** Extract current page state — the currently selected variant's title/price/size chart, read from the live DOM at Check My Fit time. The adapter does not drive variant clicks. — **Reversibility:** reversible.

#### Fixture Capture & Regression Format
- **D-08:** Hybrid fixture set — real captured Temu page snapshots as the primary fixtures, plus hand-authored synthetic HTML for edge cases that don't exist on live pages (malformed chart, mixed units, image-only chart, incomplete chart, hidden-behind-interaction chart per docs/EXTRACTION.md's fixture list). — **Reversibility:** costly — the fixture set defines the regression suite; swapping sources later means recapturing and re-validating fixtures.
- **D-09:** Real snapshots stored as pruned structural HTML — scripts, trackers, styles, images, and external references stripped; DOM structure, class names, and attributes the adapter queries preserved. — **Reversibility:** reversible.
- **D-10:** Manual capture + prune script — the owner saves real Temu product-page HTML from the browser; a small repo script prunes it into fixtures. No scraping infra added (M001 constraint).

#### Adapter Output Contract
- **D-11:** New `POST /v1/extraction/normalize` endpoint accepting `RawProductData` (raw strings/attributes, rawSizeChart text, rawAttributes, sizeChartImageUrl, extractionMethod, extractorVersion, marketplace, externalId, url, title, price, currency). Adopts the `RawProductData` shape from docs/EXTRACTION.md and the endpoint from docs/API_CONTRACT.md. — **Reversibility:** one-way — publishes a documented API contract; Phase 6 (async jobs) depends on this endpoint, so removing it breaks the API surface.
- **D-12:** The normalize endpoint owns the daily Check My Fit loop — content script adapter emits `RawProductData` → `POST /v1/extraction/normalize` returns normalized sizes + diagnostics → extension sends the normalized output to `POST /v1/fit/evaluate` (evaluate's DTO gains a normalized-sizes variant; planner detail). Phase 6 makes the same endpoint async. — **Reversibility:** costly — changes the evaluate DTO contract and the extension message shape (`ExtractedProductData` in apps/extension/lib/messaging.ts).
- **D-13:** Full raw payload — the adapter populates rawSizeChart text, rawAttributes, and sizeChartImageUrl in the normalize request, enabling Phase 5 cache keys (raw-input hash, R010) and the ADR-009 raw+normalized audit trail from day one. — **Reversibility:** reversible.
- **D-14:** The normalize response returns normalized sizes + diagnostics + extraction metadata so the extension can warn about dropped rows (e.g., "2 sizes rejected — unparseable values") before the user evaluates. — **Reversibility:** reversible.

### the agent's Discretion
- Content-script registration mechanics (shared entrypoint matching both hosts vs. per-adapter entrypoints) — planner decides.
- Exact normalize response schema and evaluate DTO variant shape — planner decides from API_CONTRACT.md.
- Versioning scheme for adapter extractor version (mirrors `PARSER_VERSION` pattern in `packages/measurements`).

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R008 | Marketplace-specific extraction (Temu first) lives behind an adapter interface: deterministic extraction of product title/URL/price and size chart, tested against saved page fixtures; marketplace selectors never leak into the normalization or fit engine. | Verified Temu state payload (`window.rawData` → `store.goods`/`store.sku[].sizeDesc`) parses through existing `parseChartText`+`normalizeChart` with zero measurements changes (empirical probe). Adapter isolation via new `packages/extraction` + `scope:extraction` lint constraint (ADR-006). Fixture regression path validated in jsdom 26.1.0 against a real archived Temu snapshot. |
</phase_requirements>

## Project Constraints (from AGENTS.md)

No `AGENTS.md` exists at the repo root or in `.opencode/` — verified via glob. The binding constraints for this phase come from `.planning/PROJECT.md` (Constraints section) and docs/DECISIONS.md: ADR-006 adapter isolation, ADR-009 raw+normalized retention, M001 "no scraping infra", and the `@nx/enforce-module-boundaries` lint gate (`scope:pure` / `scope:app` tags in eslint.config.mjs). All recommendations below comply.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Temu page detection (`canHandle`) | Extension (content script) | `packages/extraction` (pure URL logic) | Manifest `matches` runs in the browser; the URL predicate lives in the registry so it is unit-testable without a browser. |
| Embedded-state extraction (`window.rawData`) | Extension (content script) | `packages/extraction` (parser of script text) | Only the content script has DOM access; the parsing/typing logic is pure and lives in the package. |
| Visible-DOM fallback (title/price/chart) | Extension (content script) | `packages/extraction` (PageContext abstraction) | DOM querying must happen in the extension context; the adapter expresses queries against a `PageContext` so jsdom can replay them. |
| Chart normalization (raw → canonical cm) | API (normalize endpoint) | `packages/measurements` (pure functions) | D-12: the API owns the loop; `normalizeChart`/`parseChartText` are the existing pure implementation (ADR-004). |
| Fit scoring | API (evaluate endpoint) | `packages/fit-engine` (pure) | Unchanged by this phase (R002/R020). Evaluate gains only a DTO input variant. |
| Fixture regression tests | `packages/extraction` (vitest + jsdom) | — | Adapter output is verified against pruned real snapshots; never touches a live Temu page (success criterion 2). |
| Marketplace-specific selectors/keys | `packages/extraction` ONLY | — | ADR-006: zero Temu selectors in `packages/measurements` or `packages/fit-engine`. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| wxt | 0.20.27 (installed, pin `^0.20.0`) | Content script manifest `matches` (multi-host), `wxt:locationchange` SPA event, `MatchPattern` | Already the extension framework (Phase 3); all required APIs verified present in the installed dist. Registry latest is 0.21.4 — do not upgrade in this phase. |
| jsdom | 26.1.0 (installed, pin `^26.0.0`) | Replay pruned Temu fixtures in adapter regression tests | Already an extension devDependency (Phase 3); empirically validated for h1 querying, script `textContent` extraction, 533 KB JSON parse, and element click dispatch. |
| vitest | 4.1.10 (installed, `~4.1.0`) | Test runner via `@nx/vitest` | Workspace standard (all packages/apps use it). |
| @fit/measurements | workspace `0.0.1` | `parseChartText` + `normalizeChart` + `PARSER_VERSION` + `Diagnostic` | The existing normalization contract (Phase 1). Probe proved it consumes Temu `sizeDesc` text unchanged. |
| @fit/types | workspace `0.0.1` | `Product`, `ProductSize`, `CANONICAL_UNIT` | Shared domain shapes; `Product.sourceData` intentionally untyped (extractor-owned). |
| @webext-core/messaging | 2.2.0 (installed, `^2.2.0`) | Typed `ExtractedProductData` protocol (evolves to carry `RawProductData`, D-12) | Existing extension messaging layer. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @webext-core/match-patterns | (transitive via wxt) | `MatchPattern` class for `canHandle`-style URL checks in the content script (SPA re-dispatch) | Re-exported as `wxt/utils/match-patterns` — no direct install needed. |
| class-validator / class-transformer | 0.15.1 / 0.5.1 (installed) | Normalize + evaluate DTO validation (IsXor pattern already exists in evaluate.dto.ts) | NestJS DTO conventions established in Phases 2–3. |
| happy-dom | 20.11.2 (registry) | Alternative DOM environment | NOT needed — jsdom is installed and validated; happy-dom only if a jsdom gap appears (e.g., shadow-DOM edge cases). Flag as fallback. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| jsdom for fixture replay | happy-dom | happy-dom is faster and claims broader shadow-DOM support, but jsdom is already installed, used by Phase 3, and empirically validated for this exact replay path. No shadow DOM was found in the Temu snapshots (class-based, not web-component-based UI). |
| Script-text extraction of rawData (DOM-only) | `injectScript` into main world | Main-world injection (WXT `injectScript`) can read `window.rawData` directly, but adds an entrypoint, messaging hop, and async timing dependence. DOM textContent parsing is synchronous, deterministic, isolated-world-safe, and works identically in jsdom — the same mechanism guarantees fixture/live parity (success criterion 4). |
| RawData JSON inside `<script>` fixture | Companion `.json` sidecar file | Keeping rawData inside the HTML keeps the fixture a faithful page snapshot (D-09 "structural HTML") and lets the DOM-fallback ladder also be tested. A sidecar is a valid secondary option if fixtures must be tiny. |
| Evaluate DTO `normalizedSizes` variant | Extension re-converts normalized output to `StructuredSizeRow[]` (zero API change) | The variant (D-12's explicit user choice) avoids double normalization and makes the "already normalized" boundary explicit; the re-conversion shortcut is a documented fallback if the XOR DTO proves brittle. |

**Installation:** None — this phase introduces **zero new external packages**. All libraries above are already installed or workspace-local. The prune script uses only `node:fs`/`node:path` built-ins.

**Version verification (registry, 2026-08-18):** wxt 0.21.4 (installed 0.20.27 — stay on pin), jsdom 30.0.1 (installed 26.1.0 — stay on pin, empirically validated), happy-dom 20.11.2 (not installed), @webext-core/messaging 4.0.0 (installed 2.2.0 — stay on pin; version 4 has a different API surface, do not upgrade in this phase).

## Package Legitimacy Audit

> This phase installs no new external packages. The audit below covers the packages the phase relies on (all already installed and in production use by Phases 2–3).

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| jsdom | npm | 15+ yrs (release 2026-07 flagged "too-new" by heuristic) | 79.7M/wk | github.com/jsdom/jsdom | SUS (false positive — release-date heuristic on an ancient, massively-adopted package) | Approved — already installed, no checkpoint needed |
| wxt | npm | 2+ yrs (scoped-name lookup gap in checker; `npm view wxt` → 0.21.4) | — (high — standard WXT toolchain) | github.com/wxt-dev/wxt | SUS (false positive — checker lookup gap) | Approved — already installed and used by Phase 3 |
| @webext-core/messaging | npm | repo since 2023 | 83K/wk | github.com/aklinker1/webext-core | SUS (false positive — release-date heuristic) | Approved — already installed and used by Phase 3 |
| @webext-core/match-patterns | npm (transitive via wxt) | — | — | github.com/aklinker1/webext-core | SUS (checker lookup gap; verified via wxt dist re-export) | Approved — accessed via `wxt/utils/match-patterns` |
| happy-dom | npm | — | — | github.com/capricorn86/happy-dom | SUS (checker lookup gap; 4.6k stars, MIT) | NOT INSTALLED — listed as fallback only |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none actionable — all SUS verdicts are false positives on packages already installed and in production use; no `checkpoint:human-verify` gates required.

## Architecture Patterns

### System Architecture Diagram

```mermaid
flowchart LR
    subgraph Browser[Browser]
        TEMU[Live Temu goods.html page<br/>SSR HTML incl. window.rawData script]
        FIX[Fixture server localhost:8080]
        CS[Content Script<br/>matches localhost + *.temu.com]
        UI[Side Panel]
        CS -- wxt:locationchange re-dispatch --> CS
        CS -- setProductData: RawProductData --> BG[Background SW]
        BG -- getProductData --> UI
    end

    subgraph Pkg[packages/extraction]
        REG[AdapterRegistry.canHandle(url)]
        FA[FixtureAdapter]
        TA[TemuAdapter<br/>1. rawData script textContent parse<br/>2. visible DOM ladder<br/>3. size-guide click reveal]
    end

    CS --> REG
    REG --> FA
    REG --> TA

    subgraph API[NestJS API]
        NE[POST /v1/extraction/normalize<br/>RawProductData DTO → parseChartText → normalizeChart<br/>→ normalized sizes + diagnostics + metadata]
        EV[POST /v1/fit/evaluate<br/>normalizedSizes variant (IsXor)]
    end

    UI -- RawProductData --> NE
    NE -- normalized sizes + diagnostics --> UI
    UI -- normalized sizes --> EV
    EV -- FitEvaluation --> UI

    TA -. live DOM snapshot .-> TEMU
    FA -. fixture HTML .-> FIX
    NE --> MEAS[packages/measurements<br/>parseChartText + normalizeChart]
    EV --> ENG[packages/fit-engine evaluate]
    MEAS -. no Temu selectors (ADR-006) .-> ENG
```

**Primary use case trace:** user opens a Temu goods page → content script activates (`*://*.temu.com/*`) → `registry.canHandle(url)` matches Temu adapter → adapter reads `window.rawData` script text from the DOM (or falls back to visible DOM + size-guide click) → builds `RawProductData` → `setProductData` to background → side panel → `POST /v1/extraction/normalize` → normalized sizes + diagnostics returned → extension warns on dropped rows → `POST /v1/fit/evaluate` (normalizedSizes) → FitEvaluation rendered. Fixture mode: identical flow against `http://localhost:8080/product/*` via FixtureAdapter.

### Recommended Project Structure

```
packages/extraction/
├── project.json              # name @fit/extraction, tags: ["scope:extraction"]
├── package.json              # workspace:* deps on @fit/types, @fit/measurements; exports with @fit/source condition
├── tsconfig.lib.json         # extends ../../tsconfig.base.json; references types + measurements tsconfig.lib.json
├── tsconfig.json
├── vitest.config.mts         # environment: 'jsdom', @fit/* source aliases (api-client pattern)
├── src/
│   ├── index.ts              # public API: createRegistry, adapters, types
│   ├── types.ts              # RawProductData (docs/EXTRACTION.md shape), ExtractorResult, ExtractorDiagnostic, ExtractorVersion
│   ├── registry.ts           # AdapterRegistry: register(adapter), canHandle(url), resolve(url)
│   ├── page-context.ts       # PageContext { url, querySelectorAll, querySelector, click(el) } — DOM abstraction (ADR-006)
│   ├── fixture/
│   │   ├── fixture.adapter.ts    # formalized extractProductFromFixture (h1 + table#size-chart)
│   │   └── fixture.adapter.test.ts
│   ├── temu/
│   │   ├── temu.adapter.ts       # canHandle + extractProduct: rawData-first, DOM ladder
│   │   ├── raw-data.ts           # parseRawDataScript(document): store.goods/sku/skuControl extraction
│   │   ├── raw-data.test.ts      # unit tests against captured rawData JSON
│   │   └── temu.adapter.test.ts  # jsdom replay of pruned fixtures (primary + fallback ladders)
│   └── __fixtures__/
│       ├── temu-hoodie-shirt-1.html      # PRUNED real capture (rawData script preserved)
│       ├── temu-hoodie-shirt-1.expected.json  # expected RawProductData (regression oracle)
│       ├── synthetic-malformed-chart.html
│       ├── synthetic-mixed-units.html
│       ├── synthetic-image-only-chart.html   # sizeGuide.show + chart image URL, no sizeDesc/table
│       ├── synthetic-incomplete-chart.html
│       └── synthetic-hidden-chart.html       # chart behind size-guide popup (pre-rendered hidden)
├── raw-fixtures/             # RAW owner captures (gitignored or committed? see D-10 note below)
└── README.md                 # capture + prune workflow for the owner

scripts/prune-fixture.mjs     # repo root or tools/: prunes raw HTML -> packages/extraction/src/__fixtures__ (D-10)

apps/api/src/app/extraction/
├── extraction.module.ts
├── extraction.controller.ts  # @Controller('extraction'), POST normalize, @HttpCode(200)
├── extraction.service.ts     # parseChartText(rawSizeChart) -> normalizeChart -> NormalizeResult + metadata
└── dto/
    ├── normalize.dto.ts      # RawProductData wire shape (marketplace, externalId, url, title?, price?, currency?, rawSizeChart?, rawAttributes?, sizeChartImageUrl?, extractionMethod, extractorVersion)
    └── extraction-result.dto.ts  # normalized sizes + diagnostics + extraction metadata (D-14)

apps/extension/entrypoints/product-detection.content/   # renamed/broadened from fixture-detection.content (or kept name — planner discretion)
├── index.tsx                 # matches: ['http://localhost:8080/product/*', '*://*.temu.com/*']; canHandle dispatch; wxt:locationchange re-extract
└── extract.ts                # thin PageContext wrapper + registry call (fixture logic moves to packages/extraction)
```

**Fixture raw-capture note (D-10):** the owner saves full HTML via browser "Save page as" (or DevTools → copy outerHTML) into `raw-fixtures/`; the prune script strips scripts (except the rawData carrier), styles, iframes, images, links, comments, and optionally slims the rawData JSON to the keys the adapter reads (default: keep full rawData for ADR-009 hash fidelity; flag `--slim` to strip). Commit pruned fixtures; treat raw captures as optionally committed (they are PII-free structural HTML after prune; raw originals may contain tracking tokens — recommend NOT committing raw originals).

### Pattern 1: RawData-script extraction (isolated-world safe, deterministic)

**What:** The Temu adapter reads the embedded product state by locating the `<script>` whose text assigns `window.rawData=` and JSON-parsing the payload — never executing it. This mirrors what a content script can do in Chrome's isolated world (DOM shared, page JS globals not) and is byte-identical in jsdom, giving fixture/live parity.
**When to use:** Primary path (D-01) for every Temu product page; the visible-DOM ladder only when rawData is absent or lacks the needed fields.
**Example (verified against the 2022 archived snapshot):**

```typescript
// packages/extraction/src/temu/raw-data.ts (pattern — source: real archived Temu page, 2022-11-22)
export function parseRawDataScript(doc: Pick<Document, 'querySelectorAll'>): TemuRawData | null {
  for (const script of Array.from(doc.querySelectorAll('script'))) {
    const text = script.textContent ?? '';
    const marker = 'window.rawData=';
    const idx = text.indexOf(marker);
    if (idx === -1) continue;
    const json = text.slice(idx + marker.length, text.lastIndexOf('}') + 1);
    try {
      return JSON.parse(json) as TemuRawData; // { store: { goods, sku[], sizeGuide, skuControl } }
    } catch {
      continue; // malformed script — try next
    }
  }
  return null;
}
```

### Pattern 2: Size-chart ladder (state → visible DOM → click reveal)

**What:** For each SKU carrying a `Size` spec (identified via `store.skuControl.sizeGuideSpecKey`), read `sku.sizeDesc`/`sku.sizeDescList[].content` text and compose `"{specValue}: {content}"` lines for `parseChartText`. If no sizeDesc text exists, scan the visible DOM for a rendered chart (table/div grid, `th`/`td`-style cells or known chart container); if still absent, click the "Size guide" trigger (`store.sizeGuide.show === 1` + the popup trigger element) and re-scan. Absent everywhere → image-only check (D-04) → otherwise chart-missing diagnostic (D-03).
**When to use:** All Temu extraction; the composed-line trick is the bridge that makes the existing parser consume Temu text unchanged.
**Example (verified end-to-end in the probe):**

```typescript
// Adapter core — source: empirical probe output (real archived data)
const lines = sizeSkus.map((s) => {
  const sizeSpec = s.specs.find((sp) => sp.specKey === store.skuControl.sizeGuideSpecKey);
  return `${sizeSpec.specValue}: ${s.sizeDesc}`; // e.g. "S(4): Bust: 41.4 inch, Length: 28.4 inch"
});
const rows = parseChartText(lines.join('\n'));        // -> 5 StructuredSizeRow[]
const result = normalizeChart(rows);                  // -> 5 NormalizedSize[], chest 105.16 cm, fail=false
```

### Pattern 3: Registry dispatch + SPA re-extraction (WXT)

**What:** One content script entrypoint matches both hosts; on activation and on every `wxt:locationchange` it re-runs `registry.canHandle(location.href)`; if handled, it re-extracts (Temu is an SPA — client-side navigation between products changes rawData without a reload).
**When to use:** The content-script side of D-05/D-06 (agent discretion: shared entrypoint recommended over per-adapter entrypoints because the UI mounting + messaging logic is identical).
**Example (source: wxt.dev guide "Dealing with SPAs", verified APIs present in installed wxt 0.20.27):**

```typescript
import { MatchPattern } from 'wxt/utils/match-patterns';

const temuPattern = new MatchPattern('*://*.temu.com/goods.html*');

export default defineContentScript({
  matches: ['http://localhost:8080/product/*', '*://*.temu.com/*'],
  main(ctx) {
    const run = () => {
      if (registry.canHandle(location.href)) extractAndSend(location.href);
    };
    run();
    ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
      if (temuPattern.includes(newUrl)) run();
    });
  },
});
```

### Pattern 4: Normalize endpoint composition (NestJS module conventions)

**What:** `ExtractionModule` registers controller + service; the service composes the existing pure functions. `@Controller('extraction')` + global `v1` prefix + `@HttpCode(200)` (stateless compute, per the evaluate convention). DTO validation mirrors `ProductMetaDto`/`StructuredSizeRowDto` (payload-size caps per ASVS V5). Evaluate's DTO gains `normalizedSizes?: NormalizedSizeDto[]` with the existing `IsXor` constraint (evaluate.dto.ts lines 27–59) applied against `sizes`.
**When to use:** D-11/D-12/D-14.

### Anti-Patterns to Avoid

- **Reading page JS globals directly in the content script:** `window.rawData` is invisible from Chrome's isolated world. Read the script tag's `textContent` from the shared DOM instead (or `injectScript` into the main world as a second hop). Do not `eval` rawData — `JSON.parse` on the sliced payload only.
- **Driving variant clicks:** D-07 forbids it — the adapter reads the currently selected variant's state. Temu's rawData contains ALL SKUs (`store.sku[]`), so the adapter maps the current selection from the visible spec text (e.g. the `sku-1mxn2`-class element "Color: Light Grey / Size: XXL(14)") or `defaultSelectSpec` — do not click size buttons.
- **Hard-coding 2022-vintage class names as primary selectors:** class names drift (verified: `goodsName-2rn4t` existed in 2022, gone by 2026). The rawData key names (`goodsName`, `sku`, `sizeDesc`, `specs`, `normalPrice`) are stable across all three snapshots — prefer keys over classes; treat ANY class selector as fixture-derived and validated by the regression suite, never assumed stable.
- **Letting the fixture tests run page scripts:** jsdom `runScripts: 'dangerously'` on untrusted marketplace HTML is a code-execution risk and breaks determinism (timing). Use `'outside-only'` and drive extraction through the adapter's textContent/DOM reads.
- **Double-normalization drift:** if the fallback "re-convert to StructuredSizeRow" route to evaluate is used, it must round-trip `rawLabel`/`rawValue` exactly or warnings will diverge from the normalize response. Prefer the `normalizedSizes` variant so the engine consumes the normalize endpoint's exact output.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Match-pattern / URL checking in the content script | Hand-rolled `url.includes('temu.com')` | `MatchPattern` from `wxt/utils/match-patterns` (or a tiny `canHandle` URL parse in the package) | MatchPattern handles scheme/host/path semantics correctly; hand-rolled substring checks misfire on `evil-temu.com` style hosts and ignore query params. |
| HTML fixture replay DOM | A headless browser (Playwright is banned by M001; Puppeteer adds infra) | jsdom 26 (already installed) | jsdom replays pruned HTML with zero network/infra; verified for this exact use case. |
| Chart text → structured rows | New Temu-specific parsing logic | Existing `parseChartText` + `normalizeChart` in `@fit/measurements` | The composed `"S(4): Bust: 41.4 inch, Length: 28.4 inch"` format parses today (probe-verified) — a bespoke parser would violate ADR-006 by duplicating normalization. |
| Wire conversion raw→structured | New converter in the extension | `rawToStructured` in `packages/api-client` (already used) | Phase 3 built it; the normalize endpoint supersedes it for the Temu path but the fixture path keeps using it. |
| Version stamping | Ad hoc string literals | `EXTRACTOR_VERSION` const mirroring `PARSER_VERSION` (`packages/measurements/src/lib/types.ts` line 19) | Phase 7 cache invalidation and R010 key on extractor version (D-13). |
| Prune script | Hand-editing fixture HTML | Repo script (`scripts/prune-fixture.mjs`, node:fs only) | Repeatable, auditable, and keeps the fixture set regenerate-able (D-10). |

**Key insight:** every "hard" problem in this phase — DOM replay, text parsing, unit conversion, normalization, URL matching, versioning — already has an installed or workspace-owned solution. The only genuinely new code is the Temu adapter itself and its fixtures.

## Temu Page-Structure Findings (verified vs inferred)

### Verified (from 3 real archived `goods.html` snapshots: 2022-11-22 clothing hoodie, 2025-01-29 board game, 2026-02-11 unavailable product; fetched via Wayback CDX + raw `id_` fetch; structure inspected directly)

| Finding | Evidence |
|---------|----------|
| Temu embeds structured product state in an inline `<script>` assigning `window.rawData = {…}` (≈536 KB JSON) | Present in all 3 snapshots; `window.__SSR__=1` immediately precedes it. |
| Everything nests under `rawData.store` | Probe: top-level key is only `store`; `store.goods`, `store.sku`, `store.sizeGuide`, `store.skuControl` all found. |
| `store.goods` carries `goodsId` (numeric, matches URL `goods_id`), `goodsName` (title), `minOnSalePrice`/`maxOnSalePrice` in **cents**, `minToMaxPriceStr`/`minOnSalePriceStr` formatted, `salePriceRich` rich-text segments | Verified 2022 (`minOnSalePrice: 1299` → `$12.99`) and 2025 (`normalPrice: 1502`). |
| `store.sku[]` — one entry per variant: `skuId`, `normalPrice` (cents) + `normalPriceStr`, `isOnsale`, `specs[]` with `{specKey, specValue, specKeyId, specValueId}` (Color/Size), and — on the clothing item — `sizeDesc` free text `"Bust: 41.4 inch, Length: 28.4 inch"` + `sizeDescList[{name, content}]` | Verified 2022 hoodie: 5 SKUs, all with Size spec; `sizeDesc` field also present in 2025 snapshot (non-clothing item, no size content). |
| `store.skuControl` declares the size dimension: `sizeGuideSpecKey: "Size"`, `sizeGuideSpecKeyId: 3001`, `defaultSelectSpec[]`, `feedbackSize[]` (e.g. `["Smaller than XS(2)","XS(2)",…,"Larger than 5XL(22)"]`) | Verified 2022. |
| `store.sizeGuide`: `{show: 1, jumpUrl: "/bgc_size_guide.html?goods_id=…"}` (2022); 2025 snapshot had `sizeGuide: {show: 1}` | Verified; the jumpUrl is a separate size-guide page/route. |
| Size chart is **not** an HTML `<table>` in the SSR DOM | 0 `<table>` tags in all 3 snapshots. |
| "Size guide" popup trigger exists in the visible DOM as a div whose textContent is `Size guide` | Verified 2022 pruned DOM (probe found exactly 1). |
| Title is in `<h1>` with an **obfuscated class** (`class="goodsName-2rn4t"` in 2022) | Verified; class names follow `camelCase-<5-char-hash>` (e.g. `sku-1mxn2`, `fitInfo-2m4ix`, `reviewCommentWrap-YxrbH`). |
| **Class names drift over time** — `goodsName-`-prefixed h1 class absent in 2025/2026 snapshots; 2026 skeleton classes are unhahsed (`goodsName`, `price1`, `price2`) | Verified DOM drift 2022 → 2026; rawData key names remained stable. |
| Key names are stable across 2022→2025→2026: `goodsName`, `goodsId`, `sku`, `specs`/`specKey`, `normalPrice`, `sizeGuide.show`, i18n keys (`priceinfo.sizeGuide`, `sizeGuide.sizePopupTitle`) | Verified in all snapshots. |
| Temu serves an **anti-bot challenge** (obfuscated JS bootstrap) to non-browser clients | Verified today: direct fetch returned a challenge script; the owner's manual browser capture (D-10) is therefore mandatory. |
| i18n confirms edge cases: `sizeGuide.sizeChartEmpty: "It is empty here."`, `noTableText: "Refer to other user's comments"` | Verified 2022 i18n dict — charts can be absent or comments-only; D-03's insufficient-data path is real. |
| Content scripts in Chrome's isolated world share the DOM but not page JS globals | Verified against WXT docs + Chrome MV3 semantics ([CITED: wxt.dev guide "Isolated World vs Main World"]). Consequence: read rawData via script `textContent`, not `window.rawData`. |

### Inferred (training/community knowledge, NOT verified this session — treat as planning hints only)

| Inference | Risk if Wrong |
|-----------|---------------|
| Current (2026) Temu clothing pages still ship per-SKU `sizeDesc` text for most size-charted products | The DOM-fallback ladder + size-guide click path covers the gap; fixture capture will confirm. |
| `sku.specValue` parentheticals like `S(4)` / `XXL(14)` are Temu's internal size codes, not garment measurements | Only cosmetic (size label); normalizeChart treats the label as opaque text. |
| Variant selection state is reflected in a spec summary element like the 2022 `sku-1mxn2` div | D-07 matching of "current variant" may need a fixture-derived selector; planner must treat selectors as fixture-validated. |
| The dedicated size-guide page (`bgc_size_guide.html`) renders the full chart (table/image) | Not captured (CDX returned no archive); the adapter's click-path covers the modal, and D-04 image-URL exposure covers image charts. |

**Planner directive (per D-08/D-09):** every Temu selector and rawData key the adapter uses MUST be validated against the owner-captured pruned fixtures before this phase is considered done. The verified keys above are the stable core; class-based selectors are drift-prone and must be fixture-derived with regression coverage.

## Common Pitfalls

### Pitfall 1: rawData is invisible from the isolated world
**What goes wrong:** The content script reads `window.rawData` directly and gets `undefined` on live Temu pages while all tests (jsdom, which shares the window) pass.
**Why it happens:** Chrome MV3 content scripts run in an isolated world — DOM is shared, page JS globals are not.
**How to avoid:** The adapter reads the script tag's `textContent` and `JSON.parse`s the sliced payload — the same code path in browser and jsdom. Add a content-script test that asserts no reliance on `window.rawData` (the fixture replay test IS this assertion).
**Warning signs:** Works in jsdom, fails only in the real extension.

### Pitfall 2: Fixture tests silently pass on stale selectors
**What goes wrong:** Temu changes a class; the fixture still contains the old class (fixtures are snapshots), so tests pass while live extraction breaks.
**Why it happens:** Fixtures freeze whatever HTML was captured; they only catch drift on re-capture.
**How to avoid:** Prefer stable rawData keys over classes; record capture date + goods URL in fixture headers; Phase 7's regression suite (R012) plus re-capture when live behavior changes; keep the DOM-fallback ladder so single-selector breakage degrades to a secondary path rather than hard failure.
**Warning signs:** A live check works while fixtures pass — run both after any adapter change.

### Pitfall 3: The size-guide click never reveals content in jsdom
**What goes wrong:** The adapter clicks the "Size guide" trigger, expects the chart in the DOM, finds nothing — because the real reveal runs page React code that jsdom never executes.
**Why it happens:** Pruned fixtures have no JS; jsdom doesn't run the site's app.
**How to avoid:** For the hidden-chart fixture, pre-render the chart content in the DOM (hidden via CSS `display:none` or a `[hidden]` container) so the ladder's post-click re-scan finds it; the test asserts the ladder behavior (click attempted → re-scan), not React's actual rendering.
**Warning signs:** Adapter tests that require the chart only appear after `await new Promise(r => setTimeout(r))` — a timing smell.

### Pitfall 4: Price/diagnostic nondeterminism across the boundary
**What goes wrong:** Success criterion 4 fails because live extraction and fixture extraction differ — typically price (region/currency/sale state change server-side) or `serverTime`/`diffTime` fields leaking into output.
**Why it happens:** Temu's rawData includes volatile fields (`serverTime`, marketing "In demand! 51 sold", `salePriceRich` discounts) that vary per request even for the same goods_id.
**How to avoid:** The adapter emits ONLY the D-11 fields (`RawProductData`); never forward rawData verbatim; the fixture oracle (`*.expected.json`) pins the exact expected `RawProductData`; a determinism test runs the adapter twice over the same fixture and asserts deep equality, and (verification of criterion 4) the e2e compares a live-driven evaluation against the fixture-driven evaluation using the same normalized input.
**Warning signs:** `RawProductData.price` differs between two runs on the same page.

### Pitfall 5: parseChartText line-format mismatch
**What goes wrong:** `parseChartText` expects `"SizeLabel: entry1, entry2"` lines with a colon after the label; raw Temu `sizeDesc` has no size label, and measurement entries use `"Bust: 41.4 inch"` (colon inside the entry).
**Why it happens:** The parser's `parseEntry` strips a trailing colon from labels, but the size header requires the colon (verified: composed lines parse correctly; bare `sizeDesc` lines without a leading size label yield zero rows).
**How to avoid:** Always compose `"{specValue}: {sizeDesc}"` (probe-verified); never pass raw sizeDesc alone. Add a unit test pinning the composed-format round trip.
**Warning signs:** `normalizeChart` returns `fail: true` with EMPTY_CHART when sizeDesc exists.

## Code Examples

Verified patterns from official sources and the empirical probe:

### Common Operation 1: RawProductData shape (docs-aligned, D-11)
```typescript
// Source: docs/EXTRACTION.md lines 52–66 (verbatim shape)
type RawProductData = {
  marketplace: string;
  externalId?: string;
  url: string;
  title?: string;
  price?: number;
  currency?: string;
  rawSizeChart?: string;        // D-13: full chart text (composed lines or DOM-extracted text)
  sizeChartImageUrl?: string;   // D-04: Phase 5 vision seam
  rawAttributes?: Record<string, unknown>; // D-13: goodsProperty, specs, skuControl — ADR-009 audit
  extractionMethod: string;     // 'ssr-state' | 'dom' | 'dom-reveal' | 'image-chart' (D-01/D-02/D-04)
  extractorVersion: string;     // mirrors PARSER_VERSION pattern
};
```

### Common Operation 2: evaluate DTO normalizedSizes variant (D-12)
```typescript
// apps/api/src/app/fit/dto/evaluate.dto.ts — additive change (planner detail)
export class NormalizedMeasurementDto {
  @IsIn(MEASUREMENT_TYPES) type!: string;   // canonical MeasurementType
  @IsIn(['cm']) unit!: 'cm';                 // canonical only
  @IsOptional() value?: number;
  @IsOptional() min?: number;
  @IsOptional() max?: number;
  @IsOptional() sourceUnit?: 'cm' | 'in';
  @IsOptional() rawLabel?: string;
  @IsOptional() rawValue?: string;
}
export class NormalizedSizeDto {
  @IsString() @MaxLength(64) label!: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true })
  @Type(() => NormalizedMeasurementDto) measurements!: NormalizedMeasurementDto[];
}
// On EvaluateDto: add
//   @IsOptional() @ValidateNested() @Type(() => NormalizedSizeDto)
//   normalizedSizes?: NormalizedSizeDto[];   // IsXor(['fitProfileId','profile']) unchanged;
//   // service: dto.normalizedSizes ? mapToProductSizes(dto.normalizedSizes) : normalizeChart(dto.sizes)
```

### Common Operation 3: normalize endpoint service composition (D-11/D-14)
```typescript
// apps/api/src/app/extraction/extraction.service.ts (pattern)
const rows = parseChartText(dto.rawSizeChart ?? '');   // RangeError > 10_000 chars -> 422
const result = normalizeChart(rows);                   // { sizes, diagnostics, fail }
return {
  sizes: result.sizes,                                 // NormalizedSize[] (canonical cm)
  diagnostics: result.diagnostics,                     // D-14: extension warns on dropped rows
  fail: result.fail,                                   // D-03: true -> extension shows insufficient-data
  extraction: {                                        // extraction metadata (D-14)
    marketplace: dto.marketplace,
    externalId: dto.externalId,
    url: dto.url,
    extractionMethod: dto.extractionMethod,
    extractorVersion: dto.extractorVersion,
    parserVersion: PARSER_VERSION,
    sizeChartImageUrl: dto.sizeChartImageUrl ?? null,  // D-04 marker for Phase 5
  },
};
```

### Common Operation 4: canHandle strict matcher (D-06)
```typescript
// packages/extraction/src/temu/temu.adapter.ts (pattern)
export function isTemuGoodsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host !== 'temu.com' && !host.endsWith('.temu.com')) return false;
    if (u.pathname !== '/goods.html') return false;
    const goodsId = u.searchParams.get('goods_id');
    return goodsId !== null && /^\d+$/.test(goodsId);   // numeric externalId
  } catch {
    return false;
  }
}
// Verified against the e2e URL: https://www.temu.com/goods.html?goods_id=601193517091571
```

### Common Operation 5: prune script core (D-09/D-10)
```javascript
// scripts/prune-fixture.mjs (pattern; node:fs/node:path only — no deps)
const raw = fs.readFileSync(input, 'utf8');
const rawDataScripts = [];
raw.replace(/<script[\s\S]*?<\/script>/gi, (m) => {
  if (m.includes('window.rawData=')) rawDataScripts.push(m);  // KEEP the state carrier
  return '';
});
const pruned = raw
  .replace(/<script[\s\S]*?<\/script>/gi, '')   // strip trackers (measured: ~27 KB on a 690 KB page)
  .replace(/<style[\s\S]*?<\/style>/gi, '')
  .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
  .replace(/<img[^>]*>/gi, '')
  .replace(/<link[^>]*>/gi, '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace('</body>', rawDataScripts.join('\n') + '</body>');
// With rawData: 690 KB -> 651 KB. Without rawData: -> 117 KB (17%).
// Recommended fixture header comment: source goods_id, capture date, prune date.
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Fixture-only extraction (Phase 3, `h1` + `table#size-chart`) | Adapter registry with fixture + Temu adapters (rawData-first) | This phase (D-05) | Extension works on real pages; fixture demo preserved |
| Chart normalization inside evaluate only | `POST /v1/extraction/normalize` owns parse+normalize; evaluate consumes normalized sizes | This phase (D-11/D-12) | Two-hop loop; diagnostics before evaluation; Phase 6 async seam |
| `window` global scraping assumptions | Isolated-world-safe script-text extraction | This phase | Deterministic fixture/live parity (success criterion 4) |
| `matches: ['http://localhost:8080/product/*']` | `['http://localhost:8080/product/*', '*://*.temu.com/*']` + `wxt:locationchange` | This phase (D-05/D-06) | SPA navigation between Temu products re-triggers extraction |

**Deprecated/outdated:**
- **`extractProductFromFixture()` living inside the extension entrypoint:** moves to `packages/extraction` as `FixtureAdapter` (D-05); the content script keeps only dispatch + PageContext wiring.
- **Hard-coded `marketplace: 'fixture'` in `apps/extension/entrypoints/sidepanel/App.tsx` (lines 186–190):** becomes marketplace-agnostic, derived from the extracted data (CONTEXT.md Integration Points).
- **`ExtractedProductData { title, url, sizes }` message shape:** evolves to carry `RawProductData` + extraction metadata (D-12, `apps/extension/lib/messaging.ts`).

## Assumptions Log

> All claims tagged `[ASSUMED]` in this research. The planner and discuss-phase use this section to identify decisions needing user confirmation before execution.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Current (2026) Temu clothing pages still ship per-SKU `sizeDesc` text for most size-charted products (verified 2022; 2025/2026 snapshots were non-clothing/degraded) | Temu Page-Structure Findings | The DOM-fallback ladder + size-guide click path covers absence; if sizeDesc is gone everywhere, the primary path becomes DOM-only and fixtures must include rendered chart markup — a plan-level rework of the Temu adapter's primary path |
| A2 | `sku.specValue` parentheticals (`S(4)`) are internal size codes; size labels with parentheses parse fine as opaque labels | Temu Page-Structure Findings | Cosmetic only — normalizeChart treats labels as opaque; no functional risk |
| A3 | Variant selection is discoverable via a spec-summary element and/or `defaultSelectSpec` (D-07) | Temu Page-Structure Findings | The adapter may need a fixture-derived selector for "currently selected variant"; the planner must treat it as fixture-validated |
| A4 | The size-guide popup chart, when present, is rendered in the DOM (hidden) after click and can be re-scanned | Temu Page-Structure Findings | If charts render in an iframe or shadow root, the ladder needs `document.querySelector` scoping or iframe access — jsdom supports both but the fixture must encode the real structure |
| A5 | `wxt:locationchange` + `MatchPattern` behavior in installed wxt 0.20.27 matches the 0.21.x docs (both APIs verified present in dist; exact event semantics assumed) | Architecture Patterns | If the event fires differently in 0.20.x, the content script may double-extract or miss navigations — mitigated by the registry's idempotent `canHandle` and re-extract-on-demand at Check My Fit |
| A6 | The evaluate `normalizedSizes` variant is additive and the `IsXor` constraint extension is mechanical (evaluate.dto.ts already ships `IsXor`) | Code Examples | If class-validator 0.15.1 rejects an added third key in the XOR, fall back to converting normalized output back to `StructuredSizeRow[]` (documented fallback) |

## Open Questions (RESOLVED)

1. **Fixture capture specifics (D-10)**
   - What we know: Live fetches are anti-bot blocked; the owner must save real Temu clothing pages in a browser; archived snapshots prove the rawData structure but not today's exact page.
   - What's unclear: Which products to capture (recommend: 2–3 shirts/hoodies with size charts, ideally one with an image-only chart and one without any chart), and whether raw captures should be committed.
   - Recommendation: The planner adds a `checkpoint:human-verify` task "owner captures 3 Temu pages" before the fixture-dependent adapter work is accepted; commit pruned fixtures, gitignore raw originals.
   - **RESOLVED (plan 04-02 Task 3):** a blocking `checkpoint:human-verify` gates owner capture of 2–3 real Temu pages into `raw-fixtures/`; pruned fixtures are committed under `__fixtures__/`, raw originals gitignored (D-09/D-10).
2. **Size-guide popup interaction depth (D-02)**
   - What we know: `store.sizeGuide.show` + a `Size guide` trigger div exist; no `<table>` in SSR DOM.
   - What's unclear: Whether the revealed chart is a table, a div grid, or an image on today's pages, and whether it appears in the main document or a nested frame.
   - Recommendation: Build the ladder generically (any table-like/div-grid structure + image detection); the captured fixtures define the concrete structure; synthetic fixtures cover the variants.
   - **RESOLVED (plan 04-02 Task 1):** the ladder is built generically over any table-like/div-grid structure plus image detection (D-04); synthetic fixtures encode the table/div/image variants (Task 2), and the owner's pruned captures (Task 3/4) pin the concrete today-structure.
3. **Normalize endpoint status code for chart-hard failure (D-03)**
   - What we know: evaluate throws 422 `UNPARSEABLE_CHART` for zero usable sizes; the normalize endpoint's "insufficient data" is a legitimate extraction outcome, not a malformed request.
   - What's unclear: 200-with-`fail:true` vs 422.
   - Recommendation: 200 with `fail: true` + diagnostics (extension renders the insufficient-data card without error handling); 422 reserved for DTO validation failures. Planner confirms against API_CONTRACT principles.
   - **RESOLVED (plan 04-03 Task 1):** normalize returns 200 with `fail: true` + diagnostics on chart-hard; 422 `VALIDATION_FAILED` is reserved for malformed/DTO-cap violations (pinned in extraction.e2e-spec.ts).
4. **evaluate DTO variant: strictness of `normalizedSizes`**
   - What we know: Normalize response carries `NormalizedSize[]` with diagnostics; the extension forwards it.
   - What's unclear: Whether to reuse the normalize response verbatim (includes `sizeDiagnostics`) or a slimmed `NormalizedSizeDto`.
   - Recommendation: Slim the wire DTO to `{label, measurements[]}` for evaluate (diagnostics already surfaced by normalize, D-14); full shape retained in the normalize response for Phase 5/audit (D-13).
   - **RESOLVED (plan 04-03 Task 2):** evaluate's `normalizedSizes` uses a slimmed `NormalizedSizeDto` `{label, measurements[]}` (XOR with `sizes`); the full shape stays in the normalize response for Phase 5/audit (D-13/D-14).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All build/test/scripts | ✓ | v24.18.0 | — |
| pnpm | Workspace installs | ✓ | 11.15.1 (matches `packageManager` pin) | — |
| Docker + Compose | API/fixture runtime (e2e) | ✓ | Docker 29.6.2 | — |
| Git | Commits | ✓ | 2.55.0 | — |
| wxt | Extension build | ✓ | 0.20.27 (installed) | — |
| jsdom | Adapter regression tests | ✓ | 26.1.0 (installed) | happy-dom 20.11.2 (registry) |
| vitest | Test runner | ✓ | 4.1.10 (installed) | — |
| Live Temu page access | Fixture capture (D-10) | ✗ (anti-bot challenge blocks non-browser fetches; verified today) | — | Manual browser save by the owner — **blocking for fixture-dependent work**; archived snapshots in this research serve as interim development fixtures only |

**Missing dependencies with no fallback:**
- Live Temu page capture — a manual owner task (D-10). The planner MUST gate fixture acceptance behind it; the regression suite cannot be completed without at least one real pruned capture.

**Missing dependencies with fallback:**
- Live Temu access for research: the 3 archived snapshots (this research) plus synthetic fixtures keep adapter development testable until the owner captures current pages.

## Validation Architecture

> `workflow.nyquist_validation` is absent from `.planning/config.json` — treat as enabled.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 via `@nx/vitest` (workspace standard) |
| Config file | `packages/extraction/vitest.config.mts` (new; jsdom environment, `@fit/*` source aliases — api-client pattern) |
| Quick run command | `nx test extraction` (per-commit) |
| Full suite command | `pnpm check` (`nx run-many -t typecheck build test lint`) + `nx test api` for the e2e |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| R008 | Temu adapter extracts title/URL/price/size chart from pruned real fixture via rawData path (deterministic) | unit (jsdom replay) | `nx test extraction` → `temu.adapter.test.ts` "extracts RawProductData from the hoodie fixture" | ❌ Wave 0 |
| R008 | Composed `specValue: sizeDesc` lines → `parseChartText` → `normalizeChart` (probe-verified chain) | unit | `nx test extraction` → `raw-data.test.ts` | ❌ Wave 0 |
| R008 | `canHandle` strict matcher: `*.temu.com` + `goods.html` + numeric `goods_id` → externalId; rejects others (e2e URL `https://www.temu.com/goods.html?goods_id=601193517091571` → `601193517091571`) | unit | `nx test extraction` → `temu.adapter.test.ts` | ❌ Wave 0 |
| R008 | Fixture adapter regression: existing `extractProductFromFixture` behavior preserved (7 existing jsdom tests move with it) | unit | `nx test extraction` → `fixture.adapter.test.ts` | ❌ Wave 0 (migrate `apps/extension/entrypoints/fixture-detection.content/extract.test.ts`) |
| R008 | DOM-fallback + size-guide click ladder + image-only detection (D-02/D-04) | unit (synthetic fixtures) | `nx test extraction` → `temu.adapter.test.ts` | ❌ Wave 0 |
| R008 | Determinism: adapter run twice over same fixture → deep-equal `RawProductData` | unit | `nx test extraction` (determinism spec) | ❌ Wave 0 |
| R008 | Zero selector leakage: `@nx/enforce-module-boundaries` blocks infra imports into `scope:pure`; extraction package imports only `@fit/types`/`@fit/measurements` | lint gate | `nx lint extraction` (already enforced by eslint.config.mjs once `scope:extraction` constraint added) | ❌ Wave 0 (eslint.config.mjs depConstraint edit) |
| R008 | `POST /v1/extraction/normalize` accepts `RawProductData`, returns normalized sizes + diagnostics + metadata; 200 with `fail:true` for chart-hard; 422 VALIDATION_FAILED for malformed/DTO caps | e2e | `nx test api` → `extraction.e2e-spec.ts` | ❌ Wave 0 |
| R008 | Evaluate `normalizedSizes` variant returns identical FitEvaluation to the same chart normalized inline | e2e | `nx test api` → extend `fit.e2e-spec.ts` | ❌ Wave 0 |
| R008 | Live-driven evaluation ≡ fixture-driven evaluation (success criterion 4) | e2e/manual | fixture e2e + owner live check (manual) | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `nx test extraction`
- **Per wave merge:** `pnpm check`
- **Phase gate:** Full suite green + owner live-page check (success criteria 1 & 4) before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `packages/extraction/vitest.config.mts` — jsdom environment + `@fit/*` aliases (api-client pattern)
- [ ] `packages/extraction/src/__fixtures__/*.html` — pruned real captures (owner `checkpoint:human-verify` — BLOCKING) + synthetic edge cases
- [ ] `packages/extraction/src/__fixtures__/temu-hoodie-shirt-1.expected.json` — expected RawProductData oracle
- [ ] `apps/api/src/app/extraction/extraction.e2e-spec.ts` — normalize endpoint e2e
- [ ] eslint.config.mjs — `scope:extraction` depConstraint (onlyDependOnLibsWithTags: ['scope:pure'])
- [ ] `nx sync` — extension tsconfig reference to `packages/extraction` (see 02-04 precedent: "nx sync added packages/fit-engine project reference to apps/api/tsconfig.app.json")

## Security Domain

> `security_enforcement` absent from config — enabled.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | normalize endpoint is stateless; evaluate unchanged (existing JWT/@OptionalAuth flow untouched) |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes | class-validator DTO caps mirroring existing patterns: `rawSizeChart` ≤ 10,000 chars (parseChartText RangeError guard → 422), `url` ≤ 512 `@IsUrl({require_tld:false})`, `marketplace` ≤ 32, title ≤ 256, sizes ≤ 50 / rows ≤ 20 / label ≤ 64 on the evaluate variant |
| V6 Cryptography | no | product id derivation unchanged (`deriveStableId`, sha256 first-12-hex) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious/malformed rawData JSON in marketplace HTML | Tampering | `JSON.parse` in try/catch inside the adapter; never `eval`; never execute script content (`runScripts: 'outside-only'` in jsdom tests); rawData used only as data (ARCHITECTURE.md §9: treat marketplace HTML as untrusted input) |
| Oversized chart text DoS via normalize endpoint | DoS | `parseChartText` hard cap 10,000 UTF-16 units → 422 (already enforced by parser); DTO `@MaxLength` mirrors it; `@ArrayMaxSize` on rawAttributes/rows |
| XSS via extracted title rendered in the side panel | Tampering | Existing React escaping (side panel); content-script UI already uses `createShadowRootUi`; never `dangerouslySetInnerHTML` extraction output |
| Trackers/data exfiltration via fixtures | Information Disclosure | Prune script strips scripts/trackers/images/external refs (D-09); raw captures gitignored; fixtures committed as structural HTML only |
| Price/currency spoofing through `price` field | Tampering | `price` optional and advisory (fit engine never uses it — R002/R020); DTO `@IsNumber` + `@Min(0)` |

## Sources

### Primary (HIGH confidence — verified in this session)
- **Real archived Temu pages (3)**: Wayback Machine CDX + raw `id_` fetches — `temu.com/goods.html` captures 2022-11-22 (clothing hoodie, goods_id 6017592186061296, full SKU/sizeDesc data), 2025-01-29 (goods_id 601099519507689), 2026-02-11 (goods_id 601099633028662, degraded) — rawData structure, key stability, class drift, anti-bot challenge.
- **Empirical probe** (jsdom 26.1.0 + tsx, run in this workspace): prune ratios, h1/script-text/JSON.parse replay, composed `specValue: sizeDesc` → `parseChartText` → `normalizeChart` end-to-end (5 sizes, chest 105.16 cm, fail=false).
- **Codebase reads** (all files under `apps/`, `packages/`, `docs/`, `.planning/` listed in the code-context section above): measurements parser/normalizer, fit service/DTOs, extension entrypoints/messaging/storage/vitest config, WXT config, eslint gate, docker-compose, tsconfigs, package manifests, PROJECT.md constraints, ADR-006/009.
- **npm registry**: wxt 0.21.4, jsdom 30.0.1, happy-dom 20.11.2, @webext-core/messaging 4.0.0 (latest tags) vs installed 0.20.27 / 26.1.0 / 2.2.0.
- **Installed wxt 0.20.27 dist inspection**: `wxt:locationchange` dispatch (`dist/utils/content-script-context.mjs` line 151), `utils/match-patterns` export (`dist/utils/match-patterns.mjs`, re-export of `@webext-core/match-patterns` with `MatchPattern` + `InvalidMatchPattern`).

### Secondary (MEDIUM confidence — cited official docs)
- [CITED: wxt.dev/guide/essentials/content-scripts.md] — content-script `matches`, `cssInjectionMode: 'ui'`, `createShadowRootUi`, isolated vs main world, `injectScript`, and the SPA `wxt:locationchange` + `MatchPattern` pattern.
- [CITED: wxt.dev/api/reference/wxt/utils/match-patterns/classes/MatchPattern.md] — `MatchPattern.includes(url)` semantics.
- [CITED: github.com/capricorn86/happy-dom] — happy-dom DOM features (shadow DOM, Vitest integration) — fallback alternative only.

### Tertiary (LOW confidence — training knowledge, marked for validation)
- Current-2026 Temu clothing size-chart specifics (A1–A4 in Assumptions Log) — must be confirmed against owner-captured fixtures.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries already installed or workspace-owned; versions registry-verified.
- Architecture: HIGH — adapter/registry/normalize-endpoint design grounded in verified codebase facts + verified Temu state structure + empirical probe.
- Pitfalls: MEDIUM — jsdom/isolation pitfalls are empirically grounded; live-Temu interaction specifics (Pitfall 2/3 variants) depend on the owner's captures.

**Research date:** 2026-08-18
**Valid until:** 2026-09-17 (30 days — Temu structure is fast-moving; re-verify rawData keys before relying on them after this window, or immediately upon first fixture capture)