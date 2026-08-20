# Phase 5: AI Fallback - Context

**Gathered:** 2026-08-20
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver a Gemini vision fallback (flash-class, `@google/genai`, `responseSchema`-enforced JSON) inside the existing `POST /v1/extraction/normalize` flow: when deterministic extraction fails on an image-only chart, the API fetches the chart image server-side, the LLM interprets it under strict schema validation with reject/retry and no fabrication, and the output flows through the existing `@fit/measurements` normalization unchanged — the final recommendation still comes only from the deterministic engine (R020). In parallel, normalized charts are cached in Postgres (Redis is Phase 6) keyed by a stable product identifier plus version stamps (R010), so a repeat evaluation hits the cache and never re-calls the LLM. Covers R009 + R010.

</domain>

<decisions>
## Implementation Decisions

### Vision Hook Point & API Surface
- **D-01:** The vision fallback runs **inline inside `POST /v1/extraction/normalize`** — no separate `/v1/extraction/vision` endpoint. The endpoint detects the image-only trigger and internally orchestrates fetch → LLM → validate → normalize. — **Reversibility:** costly — Phase 6's async contract (docs/API_CONTRACT.md) is explicitly "the same endpoint becomes async"; a separate vision endpoint would add a second contract Phase 6 must reconcile.
- **D-02:** The fallback fires on **any normalize call**, including the side panel's auto-normalize-on-open (04-04). No special casing for explicit Check My Fit. The cache (D-10) mitigates the first-view LLM cost per product.
- **D-03:** The trigger is **`extractionMethod === 'image-chart'` OR (text normalization returns `fail:true` AND a `sizeChartImageUrl` is present)**. The second clause literally implements R009 ("when deterministic extraction fails") and recovers hybrid text+image charts. — **Reversibility:** reversible.
- **D-04:** Gemini provider abstraction + schema validation + retry logic live in a **new `packages/ai-extraction` package (tagged `scope:app`** like `packages/api-client`). `apps/api` imports it; the Phase 6 worker will reuse it. It must never be imported by pure packages (`types`, `measurements`, `fit-engine`). — **Reversibility:** costly — both API and worker depend on it; relocating the provider later touches both.
- **D-05:** Vision-origin is marked with **additive metadata only** — `aiModelVersion` + `extractionConfidence` added to the existing `extraction` metadata block of `ExtractionResultDto`. `extractionMethod` keeps the adapter's ladder value (`image-chart`); no new enum value. — **Reversibility:** reversible.

### Chart Image Acquisition
- **D-06:** The API **fetches the chart image server-side** from `sizeChartImageUrl` (base64 → Gemini). The extension is unchanged — it only ever sends the URL per `RawProductData`. — **Reversibility:** costly — moving to extension-sent bytes would change the DTO caps, the messaging protocol, and the Phase 6 worker path.
- **D-07:** Phase 5 builds **basic fetch caps only**: max byte size, timeout, `image/*` content-type check, non-200 → clean "image unreadable" diagnostic. SSRF/IP-blocking of the fetched URL is deferred to Phase 7 hardening (R012). — **Reversibility:** reversible.
- **D-08:** The model receives the **image plus minimal context**: marketplace, product title, and a garment-category hint pulled from `rawAttributes`. Better label mapping (sleeve vs length, size-run conventions) with negligible prompt overhead.
- **D-09:** When the image can't be fetched or read (or the model can't parse it after retries), the response is **explicit diagnostics + `fail:true`** → the existing gray `InsufficientDataCard` + "Re-check page" affordance (04-04). No new extension UI; never a fabricated result.

### Cache Storage, Keying & Invalidation (R010)
- **D-10:** Cache lives in **Postgres via a new Prisma table** (Redis is Phase 6; docker-compose has no Redis yet). Composite key = **`productKey`** (the Phase 2 convention: `sha256(marketplace:url)` first 12 hex) **+ `extractorVersion` + `parserVersion` + `aiModelVersion`** (null for deterministic rows). The **`rawInputHash` is stored and verified on hit** — mismatch → treat as miss and replace. This safely handles Phase 4 D-07's variant switching (URL `goods_id` is product-level, not variant-level). — **Reversibility:** costly — the key scheme defines the table shape and query patterns; changing it later requires a migration.
- **D-11:** Only **successful results (`fail:false`) are cached**, from both the deterministic and vision paths. Failures recompute cheaply and are never persisted as if permanent. — **Reversibility:** reversible.
- **D-12:** A cache hit returns a **full response replay** — sizes + diagnostics + `fail` + extraction metadata (including `aiModelVersion`/`extractionConfidence`) — the identical `ExtractionResultDto`, plus a `cachedAt` marker. This preserves vision-origin across repeat views without re-calling the LLM (a vision chart has no `rawSizeChart` text to recompute from). — **Reversibility:** costly — the response shape is a published contract and the cache stores it whole.
- **D-13:** Invalidation is **version-in-key only** — version bumps change the key, old rows go inert. No TTL, no explicit reprocess endpoint, no pruning in Phase 5; those belong to Phase 7's cache-invalidation policy (R012). — **Reversibility:** reversible.

### LLM Guardrails & Failure UX
- **D-14:** **3 total LLM attempts** (initial call + 2 retries) on schema-validation failure or zero usable rows after validation/normalization. Retries never fire on success. After the last attempt → `fail:true` with explicit insufficient-data diagnostics.
- **D-15:** Provider is **env-gated and mockable**: absent `GEMINI_API_KEY` → the vision path returns `fail:true` with an "AI fallback unavailable" diagnostic (no hang, no 5xx). `packages/ai-extraction` exposes a provider interface that tests mock, so fixture regression and e2e never call the real LLM. The key lives in server env only (R006/ARCHITECTURE §9: never to the extension).
- **D-16:** When the Gemini call itself fails (network, 429, 5xx), normalize returns **`200` + `fail:true` + an explicit diagnostic** — never a propagated 5xx. 422 stays reserved for DTO/validation failures (Phase 4 D-03 convention).
- **D-17:** `extractionConfidence` is **derived** — the fraction of sizes/measurements that validated successfully (deterministic and explainable, consistent with ADR-004). Model-flagged ambiguous cells surface as **warning diagnostics** → the existing amber banner (04-04). A minimal "AI fallback used: method/model/success" log line is added per ARCHITECTURE §10; full metrics are Phase 7 (R012). — **Reversibility:** reversible.

### the agent's Discretion
- Exact `responseSchema` JSON for Gemini structured output (locked tool: `@google/genai`, ADR-005/intel-decisions; shape is planner/research detail).
- Retry delay/backoff between the 3 attempts.
- Specific vision-failure diagnostic codes (follow the `@fit/measurements` Diagnostic code convention).
- Numeric fetch caps (byte cap, timeout ms) and `cachedAt` placement in `ExtractionResultDto`.
- Prisma cache table name/column layout and which NestJS module (extraction vs a new cache module) owns read/write.
- How the raw-input hash is computed for the cache (deterministic serialization of the raw payload — follow the Phase 4 `raw-data.ts` precedent that excludes volatile fields).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### AI fallback contract & policy
- `docs/EXTRACTION.md` — §LLM fallback (structured output validation, "never invent values", extraction confidence/diagnostic, final score from deterministic engine) and §Caching (stable marketplace/product/variant key; store raw-input hash, normalized output, extractor version, parser version, AI model/version, timestamp; invalidatable on extraction-code change). The authoritative source for D-03/D-10/D-11/D-13.
- `docs/DECISIONS.md` — ADR-005 (AI only for extraction fallback, never the fit authority), ADR-010 (confidence separate from score).
- `docs/ARCHITECTURE.md` §8 (Failure handling — "chart image unreadable → offer AI extraction", "AI returns invalid schema → validate and reject/retry", "stale cached data → refresh per policy"), §9 (Security — never expose LLM credentials to the extension), §10 (Observability — log AI fallback usage).
- `docs/API_CONTRACT.md` §Extraction — `POST /v1/extraction/normalize` (sync; jobs endpoints land in Phase 6); API principles (no raw LLM creds, marketplace details out of generic fit endpoints).
- `docs/V1_PLAN.md` Phase 6 (AI fallback) — checklist: capture chart image, LLM provider abstraction, strict structured output schema, validate output, retries, record extraction method/confidence, cache successful extraction.
- `docs/DATA_MODEL.md` — §Persistence guidance (raw + normalized, extraction method/version) and `ProductSize.extractionConfidence?` (the confidence field D-17 feeds).
- `docs/README.md` — line 25: "Parsed results should be cached/stored so the same chart is not repeatedly sent to an LLM" (the driving principle behind the cache).
- `docs/Fit-Aware Shopping — V1 Implementation Handoff.md` — §Caching (fields to record, invalidation on code change, "do not build a marketplace-wide product index") and §Failure Handling (invalid AI output, stale cached extraction, "never return a confident recommendation based on guessed data").

### Provider decision (locked)
- `.planning/intel/decisions.md` — LOCKED decision: "Gemini vision fallback behind a provider abstraction, strict schema-validated structured output, cached; provider is Gemini per user choice; verified current via `@google/genai` SDK with `responseSchema`-enforced JSON." Do not re-litigate.

### Prior-phase decisions this phase builds on
- `.planning/phases/04-real-marketplace-adapter/04-CONTEXT.md` — D-04 (image-only charts exposed as `sizeChartImageUrl` + `extractionMethod 'image-chart'` — the vision seam D-03 consumes), D-11 (the normalize endpoint), D-13 (full raw payload enabling R010 cache keys), D-14 (diagnostics + extraction metadata in the response).
- `.planning/phases/02-api/02-CONTEXT.md` — D-03 (chart-hard → 200 with `fail:true`; 422 reserved for DTO), and the `product.id` derivation (`sha256(marketplace:url)` 12-hex) that D-10's `productKey` reuses.

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — R009 (this phase: vision fallback, strict schema validation, reject/retry, never fabricate), R010 (this phase: versioned chart caching).
- `.planning/ROADMAP.md` Phase 5 — Goal, Success Criteria (1–4), dependencies (Phase 4 extraction ladder, Phase 2 API).
- `.planning/PROJECT.md` — Constraints (ADR-005 AI boundary, R006 LLM creds never reach extension), Key Decisions table.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/extraction/src/types.ts` — `RawProductData` (incl. `sizeChartImageUrl`, `extractionMethod` incl. `'image-chart'`, `EXTRACTOR_VERSION` `'0.1.0'`) — the exact input D-03's trigger and D-06's fetch read from.
- `apps/api/src/app/extraction/extraction.service.ts` — the `normalize` orchestration (`parseChartText` → `normalizeChart`); the vision branch + cache read/write hook in here (D-01/D-10/D-12).
- `apps/api/src/app/extraction/dto/normalize.dto.ts` — `rawSizeChart` optional, `sizeChartImageUrl` `@IsUrl`, `extractionMethod` `@IsIn([...,'image-chart'])` — the trigger inputs are already validated as untrusted content-script output.
- `apps/api/src/app/extraction/dto/extraction-result.dto.ts` — `ExtractionResultDto` (sizes, diagnostics, fail, extraction metadata) — the shape D-05/D-12 must preserve; gains `aiModelVersion`/`extractionConfidence`/`cachedAt`.
- `packages/measurements` — `parseChartText`/`normalizeChart`, `PARSER_VERSION` `'1.0.0'`, `Diagnostic` (code/severity/message/rowRef) — vision rows flow through the same normalization unchanged; vision diagnostics reuse the Diagnostic shape (D-17).
- `packages/db/prisma/schema.prisma` — only `User` + `FitProfile` exist; the R010 cache table is new (D-10).
- `packages/extraction/src/temu/raw-data.ts` — deterministic serialization that excludes volatile fields — the precedent for computing the stable `rawInputHash` (D-10, agent discretion).
- `@fit/types` `Product` — `id` convention `sha256(marketplace:url)` first 12 hex (established in `apps/api/src/app/fit/fit.service.ts` `deriveStableId`) — the `productKey` for D-10.

### Established Patterns
- Chart-hard → `200` + `fail:true`; `422` reserved for DTO/validation (Phase 4 D-03, 04-03) — extended to vision failures (D-16).
- Diagnostics `severity: info|warning|error`; non-info merged into evaluate `warnings[]` → amber banner (04-04) — vision-uncertainty warnings reuse this path (D-17).
- `@OptionalAuth()` on normalize; `@HttpCode(200)` stateless reads (Phase 2/4 conventions the vision branch keeps).
- Pure-package discipline with `scope:pure`/`scope:app` tags — `packages/ai-extraction` is `scope:app` (D-04), like `packages/api-client`, so the module-boundary gate keeps Gemini SDKs out of `types`/`measurements`/`fit-engine`.
- Env-gated feature absence (the `@OptionalAuth` pattern) → the `GEMINI_API_KEY` gate (D-15): absence degrades gracefully instead of erroring.

### Integration Points
- New `packages/ai-extraction` imported by `apps/api` extraction module; Phase 6 worker reuses it (D-04).
- `extraction.service.normalize` gains the pipeline: cache read (before parse) → optional vision branch (D-03/D-06) → normalize → cache write on success (D-11) → response (D-12).
- Prisma schema gains the cache table + a new migration; docker-compose Postgres unchanged (Redis stays deferred to Phase 6).
- Extension: **no changes** (D-02/D-05/D-09) — auto-normalize already calls normalize; the insufficient-data card already renders failures.
- `packages/api-client` response types gain `aiModelVersion`/`extractionConfidence`/`cachedAt` fields if it types the normalize response.

</code_context>

<specifics>
## Specific Ideas

- "The same chart is never sent to the LLM twice" (docs/README.md line 25) — the driving principle for the R010 cache; a repeat evaluation hits the cache, not the LLM (ROADMAP success criterion 3).
- Auto-fire on panel open (D-02) means the first view of an image-only product spends one LLM call before the user acts — accepted; the cache covers every subsequent view.
- Provider choice (Gemini flash-class via `@google/genai` with `responseSchema`-enforced JSON) is locked from `.planning/intel/decisions.md` — not re-litigated.
- Failure behavior mirrors the existing D-03 "chart-hard → 200 fail:true" convention everywhere (D-09/D-16), so the extension's single code path never changes.

</specifics>

<deferred>
## Deferred Ideas

- **SSRF/IP blocking for the image fetch** (reject private/link-local/loopback IPs, non-http(s) schemes) — Phase 7 hardening (R012).
- **Negative-cache / LLM backoff** for persistently-failing vision extractions (cap repeat LLM spend on broken images) — Phase 7 cost policy (R012).
- **Explicit cache invalidation + pruning policy** (manual reprocess, TTL, row cleanup) — Phase 7 (R012 "cache invalidation policy").

</deferred>

---

*Phase: 5-AI Fallback*
*Context gathered: 2026-08-20*