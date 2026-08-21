# Phase 5: AI Fallback - Research

**Researched:** 2026-08-20
**Domain:** Gemini vision extraction fallback + versioned chart caching (R009, R010)
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Vision Hook Point & API Surface**
- **D-01:** The vision fallback runs **inline inside `POST /v1/extraction/normalize`** — no separate `/v1/extraction/vision` endpoint. The endpoint detects the image-only trigger and internally orchestrates fetch → LLM → validate → normalize. — **Reversibility:** costly — Phase 6's async contract (docs/API_CONTRACT.md) is explicitly "the same endpoint becomes async"; a separate vision endpoint would add a second contract Phase 6 must reconcile.
- **D-02:** The fallback fires on **any normalize call**, including the side panel's auto-normalize-on-open (04-04). No special casing for explicit Check My Fit. The cache (D-10) mitigates the first-view LLM cost per product.
- **D-03:** The trigger is **`extractionMethod === 'image-chart'` OR (text normalization returns `fail:true` AND a `sizeChartImageUrl` is present)**. The second clause literally implements R009 ("when deterministic extraction fails") and recovers hybrid text+image charts. — **Reversibility:** reversible.
- **D-04:** Gemini provider abstraction + schema validation + retry logic live in a **new `packages/ai-extraction` package (tagged `scope:app`** like `packages/api-client`). `apps/api` imports it; the Phase 6 worker will reuse it. It must never be imported by pure packages (`types`, `measurements`, `fit-engine`). — **Reversibility:** costly — both API and worker depend on it; relocating the provider later touches both.
- **D-05:** Vision-origin is marked with **additive metadata only** — `aiModelVersion` + `extractionConfidence` added to the existing `extraction` metadata block of `ExtractionResultDto`. `extractionMethod` keeps the adapter's ladder value (`image-chart`); no new enum value. — **Reversibility:** reversible.

**Chart Image Acquisition**
- **D-06:** The API **fetches the chart image server-side** from `sizeChartImageUrl` (base64 → Gemini). The extension is unchanged — it only ever sends the URL per `RawProductData`. — **Reversibility:** costly — moving to extension-sent bytes would change the DTO caps, the messaging protocol, and the Phase 6 worker path.
- **D-07:** Phase 5 builds **basic fetch caps only**: max byte size, timeout, `image/*` content-type check, non-200 → clean "image unreadable" diagnostic. SSRF/IP-blocking of the fetched URL is deferred to Phase 7 hardening (R012). — **Reversibility:** reversible.
- **D-08:** The model receives the **image plus minimal context**: marketplace, product title, and a garment-category hint pulled from `rawAttributes`. Better label mapping (sleeve vs length, size-run conventions) with negligible prompt overhead.
- **D-09:** When the image can't be fetched or read (or the model can't parse it after retries), the response is **explicit diagnostics + `fail:true`** → the existing gray `InsufficientDataCard` + "Re-check page" affordance (04-04). No new extension UI; never a fabricated result.

**Cache Storage, Keying & Invalidation (R010)**
- **D-10:** Cache lives in **Postgres via a new Prisma table** (Redis is Phase 6; docker-compose has no Redis yet). Composite key = **`productKey`** (the Phase 2 convention: `sha256(marketplace:url)` first 12 hex) **+ `extractorVersion` + `parserVersion` + `aiModelVersion`** (null for deterministic rows). The **`rawInputHash` is stored and verified on hit** — mismatch → treat as miss and replace. This safely handles Phase 4 D-07's variant switching (URL `goods_id` is product-level, not variant-level). — **Reversibility:** costly — the key scheme defines the table shape and query patterns; changing it later requires a migration.
- **D-11:** Only **successful results (`fail:false`) are cached**, from both the deterministic and vision paths. Failures recompute cheaply and are never persisted as if permanent. — **Reversibility:** reversible.
- **D-12:** A cache hit returns a **full response replay** — sizes + diagnostics + `fail` + extraction metadata (including `aiModelVersion`/`extractionConfidence`) — the identical `ExtractionResultDto`, plus a `cachedAt` marker. This preserves vision-origin across repeat views without re-calling the LLM (a vision chart has no `rawSizeChart` text to recompute from). — **Reversibility:** costly — the response shape is a published contract and the cache stores it whole.
- **D-13:** Invalidation is **version-in-key only** — version bumps change the key, old rows go inert. No TTL, no explicit reprocess endpoint, no pruning in Phase 5; those belong to Phase 7's cache-invalidation policy (R012). — **Reversibility:** reversible.

**LLM Guardrails & Failure UX**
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

### Deferred Ideas (OUT OF SCOPE)
- **SSRF/IP blocking for the image fetch** (reject private/link-local/loopback IPs, non-http(s) schemes) — Phase 7 hardening (R012).
- **Negative-cache / LLM backoff** for persistently-failing vision extractions (cap repeat LLM spend on broken images) — Phase 7 cost policy (R012).
- **Explicit cache invalidation + pruning policy** (manual reprocess, TTL, row cleanup) — Phase 7 (R012 "cache invalidation policy").
</user_constraints>

## Summary

Phase 5 delivers two capabilities inside the existing `POST /v1/extraction/normalize` flow: (1) a Gemini vision fallback (`@google/genai` 2.18.0, flash-class model) that interprets image-only size charts under strict schema validation with reject/retry and never-fabrication semantics, and (2) a Postgres-backed normalized-chart cache keyed by `productKey` + extractor/parser/model versions with a verified raw-input hash (R010), so a repeat evaluation hits the cache and never re-calls the LLM.

**Primary recommendation:** Build `packages/ai-extraction` (tagged `scope:app`) exposing a `VisionChartExtractor` provider interface with a Gemini implementation and an in-memory mock. The provider uses `ai.models.generateContent` with `config.responseJsonSchema` (JSON Schema — the current non-deprecated structured-output API; `responseSchema` is deprecated) plus the `inlineData` base64 image pattern from the official docs. Model: **`gemini-3.6-flash`** — the current stable flash model; `gemini-2.5-flash` shuts down 2026-10-16. The critical production lesson verified across official guidance and multiple 2026 production writeups: **structured output guarantees parseable JSON, not correct values** — the application must double-validate (parse → schema → business rules via the existing `normalizeChart`), check `finishReason` before retrying (MAX_TOKENS/SAFETY never heal on retry), and feed validation errors back into the next prompt ("repair prompt") rather than blind-retrying. The JS SDK's HTTP retry is **opt-in** (`httpOptions.retryOptions` at client level; absent = single attempt) — the D-14 "3 total attempts" budget must be explicitly wired.

The cache lives in a new Prisma table in `packages/db` (Redis is Phase 6). Composite `@@unique([productKey, extractorVersion, parserVersion, aiModelVersion])` with the full `ExtractionResultDto` stored in a `Json` column. **One design correction to D-10 is flagged: PostgreSQL unique constraints treat NULLs as distinct — a NULL `aiModelVersion` for deterministic rows would silently allow duplicate rows and defeat R010. Use a non-null sentinel (`''`) instead.** Cache writes only on `fail:false` (D-11); hits replay the full response with a `cachedAt` marker (D-12); invalidation is version-in-key only (D-13).

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R009 | When deterministic extraction fails, a vision LLM (Gemini, flash-class) interprets chart images with strict schema validation, reject/retry on invalid output, never fabricating values. AI is an extraction aid only and never decides the fit score. | Gemini structured-output semantics + double-validation pattern (parse → schema → `normalizeChart` business rules), `finishReason` branching, repair-prompt retry loop (D-14), `responseJsonSchema` + `inlineData` patterns, env-gating + mock provider (D-15), R020 boundary preserved by feeding vision rows through the unchanged deterministic `normalizeChart`. |
| R010 | Normalized charts are cached keyed by a stable marketplace/product identifier, storing raw-input hash, extractor version, parser version, model version when used, and timestamp; cached results are invalidatable when extraction code changes. | Prisma composite `@@unique` + `Json` column design; `productKey` = 12-hex `sha256(marketplace:url)` (existing `deriveStableId`); version-in-key invalidation (D-13); raw-input-hash verification on hit (D-10); PostgreSQL NULL-distinct correction flagged. |
</phase_requirements>

## Project Constraints (from AGENTS.md)

None — no `./AGENTS.md` or `./.opencode/AGENTS.md` exists in the working directory (verified by glob). No project-specific agent skill directories found under `.opencode/skills/`, `.claude/skills/`, or `.agents/skills/`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Vision LLM orchestration (fetch → LLM → validate → normalize) | API / Backend | `packages/ai-extraction` (scope:app) | D-01 locks the orchestration inline in `extraction.service.normalize`; the provider abstraction lives in the new package so the Phase 6 worker reuses it (D-04). |
| Chart image acquisition | API / Backend | — | D-06: server-side fetch from `sizeChartImageUrl`; extension never sends bytes. |
| LLM structured-output schema enforcement | API / Backend | — | `responseJsonSchema` + post-hoc validation live beside the provider in `packages/ai-extraction`. |
| Schema/business validation of model output | API / Backend | `packages/measurements` (pure) | Shape validation in `ai-extraction`; semantic validation (label whitelist, units, ranges) is the existing `normalizeChart` — vision rows flow through it unchanged (R020). |
| Cache storage | Database / Storage | — | New Prisma table in `packages/db` (Postgres; Redis deferred to Phase 6 per D-10). |
| Cache read/write orchestration & keying | API / Backend | — | `extraction.service.normalize` pipeline: cache read before parse, write on success (D-10/D-11/D-12). |
| Fit scoring / recommendation | `packages/fit-engine` (pure) | — | R020 boundary: the LLM never participates; final recommendation always from the deterministic engine. |
| Failure UX (insufficient-data card, amber banner) | Browser / Client | — | D-09/D-16/D-17: unchanged extension surfaces; diagnostics map to existing InsufficientDataCard / EarlyDiagnosticsBanner (04-04). |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@google/genai` | 2.18.0 | Official Google Gen AI JS SDK — `generateContent` with vision `inlineData` + `responseJsonSchema` structured output | Locked tool per ADR-005/intel-decisions; official SDK (repo `googleapis/js-genai`); 17.9M weekly downloads; no postinstall script; Node 18+ (Node 24 in workspace). Verdict `SUS` from the legitimacy seam only because the 2.18.0 publish date is fresh — see Package Legitimacy Audit; planner must add `checkpoint:human-verify`. |
| `@fit/db` (Prisma 7.9.1) | workspace | New `ExtractionCache` model + migration; `PrismaService` already wired with `PrismaPg` driver adapter | Existing workspace stack (`prisma-client` generator, `prisma.config.ts`, `migrate dev` workflow already proven by the `20260815173743_init` migration). |
| `@fit/measurements` | workspace | `parseChartText`/`normalizeChart`/`PARSER_VERSION` — the unchanged deterministic pipeline vision rows flow through; `Diagnostic` code convention | Existing pure package; the R020 boundary and D-17 diagnostics depend on reusing it verbatim. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `class-validator` + `class-transformer` | ^0.15.1 / ^0.5.1 (workspace) | Post-hoc shape validation of parsed LLM JSON (`plainToInstance` + `validate`) | In `packages/ai-extraction` — the strict-schema layer of the double-validation defense, reusing the stack the API already uses. |
| `zod` + `zod-to-json-schema` | 4.4.3 / 3.25.2 | Alternative single-source schema (zod → JSON Schema → Gemini + zod.parse validation) | Officially documented pattern in the structured-output docs; use instead of class-validator if the team prefers one schema object generated from zod. Adds 2 deps; class-validator keeps the stack uniform. |
| `node:crypto` | built-in | `createHash('sha256')` for `productKey` + `rawInputHash` | Already the established pattern (`fit.service.ts deriveStableId`). Never hand-roll hashing. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `responseJsonSchema` (JSON Schema object) | `responseFormat: { text: { mimeType, schema } }` | Both current; `responseSchema` (SDK `Type` enum object) is **deprecated** in favor of `response_format`. `responseJsonSchema` takes plain JSON Schema directly — no zod needed; `responseFormat` is the shape shown in the newest docs with `zodToJsonSchema`. |
| `gemini-3.6-flash` | `gemini-flash-latest` alias; `gemini-2.5-flash` | 3.6-flash is the current stable flash (docs samples); the `-latest` alias hot-swaps and would change the `aiModelVersion` cache key on every release; 2.5-flash is deprecated (shutdown 2026-10-16). Pin the exact string so cache keys stay stable. |
| class-validator DTO for LLM shape validation | Hand-rolled type guard | "Don't Hand-Roll" — class-validator already exists in the stack; a bare structural assert is acceptable only for the trivial shape pre-check, not the full validation. |
| Native `fetch` with caps helper | `node-fetch`, `axios` | Node 24 native fetch (undici) is standard; a ~40-line cap helper is the accepted pattern (see Code Examples); no new dep needed. |

**Installation:**
```bash
pnpm add @google/genai@2.18.0 --filter @fit/ai-extraction
# if the zod single-source path is chosen instead of class-validator:
# pnpm add zod@4.4.3 zod-to-json-schema@3.25.2 --filter @fit/ai-extraction
```

**Version verification (verified 2026-08-20 via npm registry):**
- `@google/genai` 2.18.0 (published 2026-08-19; repo `github.com/googleapis/js-genai`)
- `prisma` / `@prisma/client` 7.9.1 (published 2026-08-18) — workspace already on ^7.9.1
- `zod` 4.4.3, `zod-to-json-schema` 3.25.2, `class-validator` ^0.15.1 (workspace), `class-transformer` ^0.5.1 (workspace)

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@google/genai` | npm | since 2025 (2.18.0 published 2026-08-19) | 17.9M/wk | github.com/googleapis/js-genai | SUS (seam heuristic "too-new" — fresh publish date; no postinstall script; official Google repo) | Flagged — planner MUST add `checkpoint:human-verify` before install; expected to clear on human inspection |
| `zod` | npm | ~6 yrs | 223.7M/wk | github.com/colinhacks/zod | OK | Approved (alternative only) |
| `zod-to-json-schema` | npm | ~3 yrs | 48.9M/wk | github.com/StefanTerdell/zod-to-json-schema | OK | Approved (alternative only) |
| `class-validator` | npm | ~8 yrs | 9.5M/wk | github.com/typestack/class-validator | OK | Approved (already a workspace dep) |
| `class-transformer` | npm | ~5 yrs | 10.3M/wk | github.com/typestack/class-transformer | OK | Approved (already a workspace dep) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `@google/genai` — flagged only by the automated freshness heuristic (2.18.0 released 2026-08-19). It is the official Google SDK referenced throughout ai.google.dev docs, has a null `postinstall` (verified via `npm view scripts.postinstall`), and the repo URL matches the docs. The planner must still insert a `checkpoint:human-verify` task before install per protocol.

*Packages discovered via WebSearch/training data that have not been verified against an authoritative source:* none — all versions above were confirmed against the npm registry in this session, and package behavior claims against official documentation (see Sources).

## Architecture Patterns

### System Architecture Diagram

```mermaid
flowchart TD
    EXT[Browser Extension - UNCHANGED<br/>auto-normalize on open (04-04)]
    EXT -- "POST /v1/extraction/normalize (RawProductData)" --> API

    subgraph API[NestJS apps/api]
        N[ExtractionController @HttpCode 200 @OptionalAuth]
        S[ExtractionService.normalize]
        CS[CACHE READ<br/>productKey + extractor/parser/model versions<br/>rawInputHash verified]
        DET[Deterministic: parseChartText -&gt; normalizeChart]
        TRIG{vision trigger?<br/>image-chart OR<br/>fail:true AND sizeChartImageUrl}
        VIS[packages/ai-extraction VisionChartExtractor]
        FETCH[fetch sizeChartImageUrl<br/>caps: timeout / byte cap / image/* content-type]
        GEMINI[Gemini generateContent<br/>inlineData image + context<br/>responseJsonSchema]
        VALIDATE[JSON.parse + class-validator DTO<br/>repair-prompt retry x3<br/>finishReason branching]
        NORM2[normalizeChart - unchanged]
        CSW[CACHE WRITE<br/>fail:false only]
        CONF[derive extractionConfidence<br/>+ aiModelVersion metadata]
    end

    subgraph DATA[Data Layer]
        PG[(PostgreSQL via @fit/db<br/>new ExtractionCache table)]
    end

    API -- "ExtractionResultDto (+ cachedAt on hit)" --> EXT
    N --> S
    S --> CS
    CS -- HIT + hash match --> CONF
    CS -- MISS / hash mismatch --> DET
    DET -- fail:false --> CSW
    DET -- fail:true --> TRIG
    TRIG -- no --> FAIL1["200 fail:true + diagnostics<br/>(existing InsufficientDataCard path)"]
    TRIG -- yes --> VIS
    VIS --> FETCH -- image bytes --> GEMINI -- raw JSON --> VALIDATE -- rows --> NORM2
    NORM2 -- fail:false --> CONF
    NORM2 -- fail:true after 3 attempts --> FAIL1
    CSW --> PG
    CS --> PG
```

**Data flow:** extension → normalize endpoint → cache read (keyed, hash-verified) → deterministic ladder → vision branch only on D-03 trigger → fetch-capped image → Gemini structured output → double validation → unchanged `normalizeChart` → metadata/confidence → cache write (success only) → response replay. The fit engine is never in this path — it consumes the normalized sizes later via evaluate (R020).

### Recommended Project Structure

```
packages/ai-extraction/          # NEW — tagged scope:app (D-04), like packages/api-client
├── src/
│   ├── index.ts                 # exports VisionChartExtractor, GeminiVisionExtractor, mock, types
│   ├── provider.ts              # VisionChartExtractor interface (env-gated factory)
│   ├── gemini.ts                # GoogleGenAI client construction + generateContent call
│   ├── vision-schema.ts         # responseJsonSchema (JSON Schema) — single source for the LLM shape
│   ├── validate.ts              # class-validator DTO + JSON.parse + finishReason branching
│   ├── retry.ts                 # bounded repair-prompt loop (D-14: 3 total attempts)
│   ├── image-fetch.ts           # capped fetch helper (timeout / byte cap / content-type / non-200)
│   ├── diagnostics.ts           # vision diagnostic codes (Diagnostic convention)
│   └── mock.ts                  # in-memory provider for fixture regression + e2e (D-15)
├── package.json                 # deps: @google/genai (+ class-validator/class-transformer)
└── project.json                 # tags: ["scope:app"]

apps/api/src/app/extraction/
├── extraction.service.ts        # pipeline: cache read → deterministic → vision branch → cache write
├── dto/extraction-result.dto.ts # + aiModelVersion / extractionConfidence (D-05), cachedAt (D-12)
└── extraction-cache.service.ts  # NEW — Prisma read/write/keying (or a new cache module, agent discretion)

packages/db/prisma/schema.prisma  # + ExtractionCache model (see Pattern 2)
packages/db/prisma/migrations/     # + <ts>_extraction_cache/migration.sql via prisma migrate dev
packages/api-client/src/types.ts   # NormalizeResult.extraction gains the additive fields (D-05)
```

### Pattern 1: Gemini Vision + Structured Output (official-docs pattern)

**What:** Send the chart image as base64 `inlineData` plus minimal context text, with `responseJsonSchema` enforcing a JSON Schema. Server-side fetch → arrayBuffer → base64 is the exact pattern from the official image-understanding docs.

**When to use:** Every vision-fallback call (D-06/D-08).

```typescript
// Source: ai.google.dev/gemini-api/docs/generate-content/image-understanding
//         + ai.google.dev/gemini-api/docs/generate-content/structured-output
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const response = await ai.models.generateContent({
  model: 'gemini-3.6-flash',
  contents: [
    { inlineData: { mimeType: 'image/jpeg', data: base64ImageData } },
    { text: 'Extract the size chart from this image. ...' },
  ],
  config: {
    responseMimeType: 'application/json',
    responseJsonSchema: { /* JSON Schema — see vision-schema.ts */ },
  },
});
```

**Key facts:** inline image data caps the total request at 20MB (byte cap should be well under it). `responseSchema` (the SDK `Type`-enum object) is deprecated in favor of `response_format`; `responseJsonSchema` accepts plain JSON Schema with the supported subset: `type`, `properties`, `required`, `items`, `enum`, `minimum`/`maximum`, `description`, `additionalProperties`, `anyOf`/`oneOf` — avoid unions/`anyOf` where possible (production guidance: union types convert unreliably). Keep the prompt focused on the extraction task — do NOT paste the full JSON schema/template into the prompt (it conflicts with the structured-output config).

### Pattern 2: Versioned Cache Table with Composite Unique Key

**What:** Prisma model whose lookup identity is the 4-part composite key; the normalized result is stored whole in a `Json` column (D-12 full replay).

**When to use:** R010 — cache both deterministic and vision successes (D-11).

```prisma
model ExtractionCache {
  id               String   @id @default(cuid())
  productKey       String   // sha256(`${marketplace}:${url}`).slice(0, 12) — deriveStableId convention
  extractorVersion String
  parserVersion    String
  aiModelVersion   String   // '' (empty sentinel) for deterministic rows — see NULL-distinct pitfall
  rawInputHash     String   // full sha256 of stable serialization of { rawSizeChart, sizeChartImageUrl }
  result           Json     // the complete ExtractionResultDto payload (D-12)
  createdAt        DateTime @default(now())

  @@unique([productKey, extractorVersion, parserVersion, aiModelVersion])
}
```

```typescript
// Upsert with the NAMED compound-constraint key (Prisma docs pattern).
// Prisma falls back to read-then-write for compound-key upserts (client-side),
// which is acceptable at V1 concurrency; a raw ON CONFLICT is the alternative.
await prisma.extractionCache.upsert({
  where: {
    ExtractionCache_productKey_extractorVersion_parserVersion_aiModelVersion_key: {
      productKey,
      extractorVersion,
      parserVersion,
      aiModelVersion,
    },
  },
  update: { rawInputHash, result, createdAt: new Date() },
  create: { productKey, extractorVersion, parserVersion, aiModelVersion, rawInputHash, result },
});
```

**Key facts:** lookup must be `findFirst` (not `findUnique`) when you also verify `rawInputHash` — the hash check is the authoritative hit test (D-10: mismatch → treat as miss and replace). Migration: `pnpm --filter @fit/db exec prisma migrate dev --name extraction_cache` (uses existing `prisma.config.ts` + `DATABASE_URL` from `.env`).

### Pattern 3: Bounded Repair-Prompt Retry with finishReason Branching

**What:** Structured output guarantees parseable JSON, not correct values. Validate in layers; before retrying, branch on `finishReason`; on schema/validation failure, hand the error back to the model in the next prompt.

**When to use:** D-14's 3-attempt loop; every validation-failure path.

```typescript
// Source: official best practice "always validate values in your application"
//         + production double-validation/repair-prompt writeups (2026)
const MAX_ATTEMPTS = 3; // D-14: initial + 2 retries

for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
  const res = await ai.models.generateContent({ model, contents, config });

  const finish = res.candidates?.[0]?.finishReason;
  if (finish === 'MAX_TOKENS') throw new VisionFail('LLM_OUTPUT_TRUNCATED');  // never heals on retry
  if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT')
    throw new VisionFail('LLM_OUTPUT_BLOCKED');                              // input-level problem
  if (!res.text) throw new VisionFail('LLM_EMPTY_RESPONSE');

  const parsed = JSON.parse(res.text);                    // layer 1: parse
  const errors = await validateVisionDto(parsed);         // layer 2: shape/enum/bounds
  if (errors.length === 0) {
    const rows = toStructuredSizeRows(parsed);
    const normalized = normalizeChart(rows);              // layer 3: business rules (unchanged)
    if (!normalized.fail) return { ok: true, normalized, raw: parsed };
  }

  // Layer 4: repair prompt — feed previous output + validation errors back
  contents = buildRepairPrompt(originalContents, res.text, errors);
  await sleep(800 * 2 ** attempt + Math.random() * 200);  // backoff + jitter (agent discretion)
}
return { ok: false, reason: 'exhausted_retries' };        // → fail:true + diagnostics (D-09/D-16)
```

**Key facts:** retrying MAX_TOKENS/SAFETY burns budget on failures that cannot heal; split failure causes in logs/metrics (production field notes). Include the previous raw response + a machine-readable list of issues in the repair prompt. After the final attempt → `fail:true` with explicit insufficient-data diagnostics — never a fabricated result (R009).

### Pattern 4: Capped Server-Side Image Fetch

**What:** Native `fetch` with a manual `AbortController` timeout, `content-length` short-circuit, and a streamed byte-count cap; reject non-`image/*` and non-200 (D-07).

**When to use:** Every vision-triggered fetch (D-06).

```typescript
// Verified pattern (node-fetch repo + nodejs/node#57360 + community helpers)
async function fetchImageCapped(url: string, capBytes = 5 * 1024 * 1024, timeoutMs = 10_000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error('image fetch timeout')), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow' });
    if (!res.ok) throw new ImageFetchError(`IMAGE_UNREADABLE status ${res.status}`);
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.startsWith('image/')) throw new ImageFetchError('IMAGE_UNREADABLE not an image');

    const cl = Number(res.headers.get('content-length'));
    if (Number.isFinite(cl) && cl > capBytes) throw new ImageFetchError('IMAGE_TOO_LARGE');

    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body?.getReader();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > capBytes) { await reader.cancel(); throw new ImageFetchError('IMAGE_TOO_LARGE'); }
      chunks.push(value);
    }
    const buf = Buffer.concat(chunks);
    return { base64: buf.toString('base64'), mimeType: ct.split(';')[0] };
  } finally {
    clearTimeout(timer);
  }
}
```

**Key facts:** prefer a manual `AbortController` + `clearTimeout` over `AbortSignal.timeout` while reading the body — aborting a stream mid-read with `AbortSignal.timeout` has thrown uncatchable exceptions (nodejs/node#57360). SSRF/IP blocking intentionally deferred to Phase 7 (R012) — do not gold-plate here.

### Anti-Patterns to Avoid
- **Trusting structured output blindly:** responseSchema guarantees shape, not correctness — enum drift (~3% reported at production volume) and range escapes are documented. Never write `result.result = parsed` straight to the cache; double-validate and let `normalizeChart` reject semantically bad rows. The R009/R020 promise depends on this.
- **Blind retry without finishReason branching:** re-firing after MAX_TOKENS/SAFETY wastes the D-14 budget and logs misleading failures.
- **NULL `aiModelVersion` in the composite unique key:** PostgreSQL treats NULLs as distinct — deterministic rows would never dedupe (R010 silently broken). Use the `''` sentinel.
- **Setting SDK retry at request level:** `@google/genai` reads `httpOptions.retryOptions` only from the **client-level** options; per-request `httpOptions.retryOptions` is ignored. Also, retries are **opt-in** in the JS SDK (absent = single attempt) — wire `retryOptions: { attempts: 3 }` on the `GoogleGenAI` constructor to honor D-14 for HTTP-level 429/5xx.
- **Hashing volatile fields into `rawInputHash`:** title/price/currency and unstable `rawAttributes` subfields would churn the hash and defeat cache hits. Follow the `raw-data.ts` precedent: hash only the chart-relevant inputs (`rawSizeChart`, `sizeChartImageUrl`) with stable serialization (sorted keys).
- **Embedding the JSON schema in the prompt:** conflicts with the structured-output config; keep the prompt to extraction instructions + minimal context (D-08).
- **Making the vision path slow/hang:** every hop (fetch, LLM) must be timeout-bounded; on Gemini failure return `200 + fail:true` per D-16 — never a propagated 5xx.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| LLM structured-output enforcement | Custom JSON repair/regeneration heuristics | `responseJsonSchema` + layer checks (class-validator → `normalizeChart`) | Gemini's structured output is the documented mechanism; production data shows schema-conforming-but-wrong values slip through — validation layers are mandatory, but the *constraint* mechanism is the API's job. |
| Transient-error retry/backoff (429/5xx) | A bespoke retry framework | SDK `httpOptions.retryOptions` (p-retry, exponential backoff + jitter, retryable codes 408/429/5xx) | The SDK implements the official retry strategy; hand-rolling duplicates it and risks retrying non-transient errors. Note: JS SDK retries are opt-in — set `attempts` explicitly. |
| Runtime schema validation of LLM JSON | Ad-hoc `typeof` guard chains | `class-validator` (existing stack) or `zod` | Both are the standard TS validation libraries (223M/wk for zod); production writeups consistently recommend a typed validation layer with parseable error lists for repair prompts. |
| Image download caps | Full HTTP client or unbounded fetch | Native `fetch` + ~40-line cap helper | Node 24 undici fetch is standard; the cap logic (content-length short-circuit + streamed byte count + abort) is the accepted community pattern. |
| Hashing / stable IDs | A custom hash | `node:crypto createHash('sha256')` | Already the established `deriveStableId` pattern in the API; raw-input hash uses the same primitive. |
| Composite-key lookup + write | Raw SQL | Prisma `@@unique` + `upsert`/`findFirst` | The pattern is documented Prisma usage; raw `ON CONFLICT` only if a true DB upsert becomes necessary (compound-key upserts fall back to client-side read-then-write — fine at V1 concurrency). |

**Key insight:** every deceptively complex problem here (structured-output enforcement, retry semantics, schema validation, HTTP caps) has a standard, verified solution — the phase's real risk is *composition*: wiring the layers in the right order (parse → shape → business rules → repair-retry → fail-closed) so the "never fabricate" promise (R009) survives real-world drift.

## Common Pitfalls

### Pitfall 1: Structured output drifts from the schema at production volume
**What goes wrong:** Parseable JSON with wrong enum values (`"S(4)"` vs `"S"`), out-of-range numbers, missing required fields — occasionally (reported ~3% for enums, ~0.5% for numeric ranges at scale).
**Why it happens:** Structured output constrains the *shape*, not the *semantics*; constraints are best-effort on the model side.
**How to avoid:** Always double-validate in the application (official best practice); feed vision rows through the unchanged `normalizeChart` so business rules (label whitelist, units, positive values, min≤max) reject bad cells with diagnostics; treat validation as a measured failure rate, not an exception.
**Warning signs:** Any code path that writes `resp.text` into the cache/response without an intervening parse + validate; tests that mock only the happy path.

### Pitfall 2: NULL `aiModelVersion` defeats the composite unique key
**What goes wrong:** Two deterministic rows with identical `productKey`+versions but NULL `aiModelVersion` both insert — Postgres treats NULLs as distinct in unique constraints — so R010's "repeat evaluation hits the cache" silently breaks with duplicate rows and ambiguous lookups.
**Why it happens:** D-10's "null for deterministic rows" wording collides with SQL semantics.
**How to avoid:** Store `''` (empty-string sentinel) for deterministic rows; keep the column non-null. If NULL must be kept, use a raw-SQL partial unique index — but the sentinel is simpler and Prisma-native.
**Warning signs:** Cache table shows multiple rows for the same product+versions; `findUnique` throws P2002/P2025 where `findFirst` was expected.

### Pitfall 3: Retrying failures that can't heal (MAX_TOKENS / SAFETY)
**What goes wrong:** All 3 attempts (D-14) burn on the same truncation or safety block; latency and cost multiply, and the failure reason is misreported.
**Why it happens:** `finishReason` is not inspected before retry; MAX_TOKENS means the output was cut (widen budget or shrink schema), SAFETY means the input triggered a filter.
**How to avoid:** Branch on `finishReason` first — MAX_TOKENS → fail or bump `maxOutputTokens` (recommend 4096); SAFETY/PROHIBITED_CONTENT → fail immediately with a distinct diagnostic; only parse/schema/business failures enter the repair-prompt loop.
**Warning signs:** Logs show repeated identical failures with the same raw response; retry count is consumed without the error text changing.

### Pitfall 4: JS SDK retries silently absent (or misconfigured)
**What goes wrong:** A transient 429/503 fails the whole normalize call instead of retrying — or, conversely, `retryOptions` set per-request is ignored and 5 extra attempts fire unexpectedly.
**Why it happens:** The JS SDK's retry is opt-in and read only from client-level `httpOptions` (unlike the Python SDK's defaults).
**How to avoid:** Construct `new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 3 } } })` once (provider factory in `ai-extraction`); document that D-14's 3-attempt budget is the outer validation loop, with the SDK HTTP retries as an inner layer (worst case 9 network calls — planner decides whether to set attempts 1 or 3; see Open Questions).
**Warning signs:** 429/503 errors propagate as vision-failures despite "retries" being described in code; attempts > 3 observed in logs.

### Pitfall 5: Unbounded or slow image fetch
**What goes wrong:** A huge or hanging `sizeChartImageUrl` stalls the normalize request (auto-normalize-on-open blocks the panel), or a non-image response is base64'd into a broken LLM call.
**Why it happens:** No byte cap, no timeout, no content-type gate (D-07 caps are exactly this).
**How to avoid:** The capped-fetch helper (Pattern 4): content-length short-circuit, streamed byte count, manual AbortController timeout, `image/*` check, non-200 → `IMAGE_UNREADABLE` diagnostic. Use manual `clearTimeout` (not `AbortSignal.timeout`) while reading the body (nodejs/node#57360).
**Warning signs:** normalize latency spikes to tens of seconds; memory growth on large images; LLM calls failing with "invalid image".

### Pitfall 6: Unstable raw-input hash defeats cache hits
**What goes wrong:** The hash includes volatile fields (title, price, live-updating attributes), so every evaluation "misses" and re-hits the LLM — the exact cost R010 exists to prevent.
**Why it happens:** Hash serialization isn't scoped to chart-relevant inputs.
**How to avoid:** Hash only `{ rawSizeChart, sizeChartImageUrl }` with deterministic serialization (sorted keys, stable null handling) — the Phase 4 `raw-data.ts` precedent ("excludes volatile fields"). Verify on hit; mismatch → recompute and replace (D-10).
**Warning signs:** Cache hit rate near zero for repeat calls with identical charts; hash diffs between calls that should match.

## Code Examples

Verified patterns from official sources:

### Vision chart extraction (combined official patterns)
```typescript
// Source: ai.google.dev/gemini-api/docs/generate-content/image-understanding (2026)
//         + ai.google.dev/gemini-api/docs/generate-content/structured-output (2026-08)
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,                     // D-15: server env only
  httpOptions: {
    retryOptions: { attempts: 3, initialDelay: 1.0, maxDelay: 60 }, // opt-in HTTP retries (429/5xx)
  },
});

// D-06: server-side fetch → base64 (official docs sample pattern)
const imageRes = await fetch(sizeChartImageUrl, { signal });
const base64ImageData = Buffer.from(await imageRes.arrayBuffer()).toString('base64');

const response = await ai.models.generateContent({
  model: 'gemini-3.6-flash',                              // current stable flash model
  contents: [
    { inlineData: { mimeType: 'image/jpeg', data: base64ImageData } },
    { text: buildExtractionPrompt({ marketplace, title, categoryHint }) }, // D-08 minimal context
  ],
  config: {
    responseMimeType: 'application/json',
    responseJsonSchema: visionChartJsonSchema,            // hand-written JSON Schema (agent discretion)
    maxOutputTokens: 4096,
  },
});
```

### Prisma cache model + migration workflow
```prisma
// packages/db/prisma/schema.prisma — new model (R010 / D-10 / D-11 / D-12 / D-13)
model ExtractionCache {
  id               String   @id @default(cuid())
  productKey       String
  extractorVersion String
  parserVersion    String
  aiModelVersion   String
  rawInputHash     String
  result           Json
  createdAt        DateTime @default(now())

  @@unique([productKey, extractorVersion, parserVersion, aiModelVersion])
  @@index([productKey])
}
```
```bash
# Migration (existing Prisma 7 workflow — prisma.config.ts + DATABASE_URL from .env)
pnpm --filter @fit/db exec prisma migrate dev --name extraction_cache
```

### Structured-output JSON Schema for a size chart (recommended shape)
```typescript
// packages/ai-extraction/src/vision-schema.ts — single source for the LLM shape.
// Supported subset per js-genai docs: type/properties/required/items/enum/min/max/
// description/additionalProperties. Avoid anyOf/oneOf (union drift). "Never fabricate":
// require the verbatim rawValue string; numeric fields are optional and only filled
// when visibly readable in the image.
export const visionChartJsonSchema = {
  type: 'object',
  properties: {
    sizes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sizeLabel: { type: 'string', description: 'Size label exactly as printed on the chart' },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'Measurement label as printed (e.g. Chest, 胸围)' },
                rawValue: { type: 'string', description: 'Value text exactly as printed, e.g. "45-47""' },
                value: { type: 'number', description: 'Numeric value only if clearly readable' },
                min: { type: 'number' },
                max: { type: 'number' },
                unit: { enum: ['cm', 'in'] },
              },
              required: ['label', 'rawValue'],
            },
          },
        },
        required: ['sizeLabel', 'rows'],
      },
    },
  },
  required: ['sizes'],
} as const;
```

### raw-input hash (R010, deterministic serialization per Phase 4 precedent)
```typescript
// packages/ai-extraction or extraction-cache.service — stable hash of chart-relevant inputs only.
import { createHash } from 'node:crypto';

export function computeRawInputHash(rawSizeChart: string | undefined, sizeChartImageUrl: string | undefined): string {
  const stable = JSON.stringify({ rawSizeChart: rawSizeChart ?? '', sizeChartImageUrl: sizeChartImageUrl ?? '' });
  return createHash('sha256').update(stable).digest('hex'); // full 64-hex — collision-resistant stored input
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `responseSchema` (SDK `Type`-enum object) | `responseFormat` / `responseJsonSchema` (JSON Schema) | GenerationConfig deprecation (2025→2026); docs now show `response_format` | Phase must use the non-deprecated field; hand-written JSON Schema or zod-generated both work |
| `gemini-2.5-flash` as the default flash model | `gemini-3.6-flash` | 2026 model line-up; 2.5-flash shuts down 2026-10-16 | Pin the exact model string in code AND in the `aiModelVersion` cache key; do not use `-latest` aliases (key instability) |
| Python SDK: automatic retry by default | JS SDK: retries opt-in via `httpOptions.retryOptions` | js-genai `_api_client.ts` (p-retry wrapper only when configured) | Phase must explicitly configure `retryOptions` on the `GoogleGenAI` constructor (client-level only) |
| "Structured output is enough" | "Structured output + application double-validation + repair-prompt retry" | 2026 production field notes at scale | The phase's strict-schema-validation story (R009) is: responseJsonSchema + class-validator + `normalizeChart` + repair retries |

**Deprecated/outdated:**
- `responseSchema` (the `Schema`/`Type` object form): deprecated in `GenerationConfig` — use `responseFormat` or `responseJsonSchema`.
- `gemini-2.5-flash` / `gemini-2.5-flash-lite`: deprecated, shutdown 2026-10-16 — do not pin them in a cache key that is meant to outlive the phase.
- Unbounded `fetch().then(r => r.arrayBuffer())` for image acquisition: no caps, no timeout, no content-type gate — the D-07 caps make this inadequate.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `gemini-3.6-flash` is the correct current flash model string and supports both vision input and structured output | Standard Stack / Code Examples | Model string invalid or retired → LLM calls fail at runtime; cheap to fix (env-driven model name) but the cache key embeds the string |
| A2 | Structured output guarantees JSON *shape*, not value correctness (enum drift ~3%, range escapes ~0.5% at scale — figures from third-party 2026 production writeups) | Pitfalls / Patterns | If drift were actually zero, the double-validation layer is harmless overhead; if worse than reported, the layer is even more necessary — the mitigation is required either way |
| A3 | JS SDK HTTP retries are opt-in and client-level-only (p-retry wrapper absent unless `retryOptions` present) | Patterns / Pitfalls | If behavior changed, configured retries still cap at `attempts` — low risk; verified against js-genai source in this session |
| A4 | PostgreSQL unique constraints treat NULLs as distinct (D-10's "null for deterministic rows" must become a `''` sentinel) | Patterns / Pitfalls | If wrong, the sentinel is harmless; if right and ignored, duplicate cache rows break R010 — the sentinel is the safe choice |
| A5 | `rawInputHash` should cover only `{ rawSizeChart, sizeChartImageUrl }` (volatile fields excluded per Phase 4 `raw-data.ts` precedent) | Code Examples | Including volatile fields → hash churn → near-zero hit rate (cost regression); excluding a field that actually affects output → stale replay (rare; extractor/parser/model versions in the key already bound the risk) |
| A6 | Recommended numeric caps: 5 MB image cap, 10 s fetch timeout, `maxOutputTokens` 4096 (agent discretion items) | Patterns | Too-small caps reject legitimately large charts; too-large caps waste memory/LLM budget — tune after first live runs |
| A7 | `class-validator` (existing stack) is used for the post-hoc shape validation instead of adding zod | Standard Stack | If the team prefers zod, the schema generation story changes but the defense layers are identical; both verified OK |
| A8 | `GEMINI_API_KEY` will be added to `.env` by the user for live verification; until then the env-gated `fail:true` path (D-15) is the default | Environment Availability | Without the key, live Gemini verification is impossible — automated tests use the mock provider, so the phase still completes, but the "real LLM" UAT needs the key |

## Open Questions (RESOLVED)

1. **`aiModelVersion` NULL (D-10 wording) vs `''` sentinel for deterministic rows** (RESOLVED): `''` sentinel chosen per D-10 PostgreSQL NULL-distinct correction — deterministic rows use the non-null `''` sentinel for `aiModelVersion`.
   - What we know: D-10 says "null for deterministic rows"; PostgreSQL unique constraints treat NULLs as distinct, so `@@unique([...aiModelVersion])` would not dedupe deterministic rows — R010's guarantee breaks.
   - What's unclear: whether the user prefers the `''` sentinel (Prisma-native, recommended) or a raw-SQL partial unique index that preserves NULL.
   - Recommendation: use the `''` sentinel; confirm with the user during plan review since it deviates from D-10's literal wording.

2. **SDK HTTP retry (attempts 3) vs the outer validation loop (3 attempts) — interaction** (RESOLVED): SDK wired at client level via `httpOptions.retryOptions` for transient 429/5xx; the D-14 "3 total attempts" is the outer validation/repair-retry loop — both layers coexist (worst case ~9 network calls), planner caps the budget as needed.
   - What we know: D-14 budgets 3 total LLM attempts for validation failures; the SDK's `retryOptions` handles 429/5xx inside each call; both layers together could produce up to 9 network calls.
   - What's unclear: whether "3 total LLM attempts" means 3 `generateContent` invocations (outer loop only) or 3 network calls total (SDK attempts 1).
   - Recommendation: outer loop capped at 3 invocations (the semantic D-14 cares about), SDK `retryOptions.attempts: 3` for transient HTTP errors inside each invocation; planner may choose attempts 1 to strictly cap spend — flag in the plan.

3. **Extraction e2e now depends on the database** (RESOLVED): e2e stays hermetic — `ExtractionCacheService` is overridden with an in-memory mock in the extraction e2e module; the real-DB integration test runs against the test Postgres `docker-postgres-test-1`.
   - What we know: the current `extraction.e2e-spec.ts` is DB-free (stateless normalize); adding the cache makes normalize read/write Postgres. The `fit.e2e-spec.ts` already uses `PrismaService` against a test DB, so the pattern exists.
   - What's unclear: whether the extraction e2e should run against the real test Postgres (requires the new migration applied to `docker-postgres-test-1`) or override the cache service with an in-memory mock in the test module.
   - Recommendation: keep e2e hermetic — mock `ExtractionCacheService` in the extraction e2e module (deterministic/vision/retry paths), and add a separate small integration test against the real DB for keying/hash-verification behavior.

4. **Live LLM verification requires the user's `GEMINI_API_KEY`** (RESOLVED): all automated coverage uses the mock provider (CI never needs a key); a planner `checkpoint:human-verify` gated live smoke test runs only if the user adds `GEMINI_API_KEY` to `.env`.
   - What we know: `.env` has no `GEMINI_API_KEY`; D-15 degrades gracefully, and the mock provider keeps automated tests real-LLM-free.
   - What's unclear: whether the user will supply a key during this phase for a live smoke test.
   - Recommendation: plan automated coverage with the mock; add a manual smoke-test task gated on the user adding `GEMINI_API_KEY` to `.env`.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | `@google/genai` (requires 18+), API runtime | ✓ | v24.18.0 | — |
| pnpm | workspace installs | ✓ | 11.15.1 | — |
| PostgreSQL (dev) | new `ExtractionCache` table (R010) | ✓ | `docker-postgres-1` healthy, port 5434 (per `.env` DATABASE_URL) | — |
| PostgreSQL (test) | e2e/integration tests | ✓ | `docker-postgres-test-1` healthy, port 5433 | — |
| Prisma CLI 7.9.1 | migration `extraction_cache` | ✓ | workspace devDep | — |
| `GEMINI_API_KEY` | live Gemini calls (vision path) | ✗ | — | D-15 env-gated `fail:true` + mock provider for all automated tests; user adds key to `.env` for live smoke test |
| Redis | — (Phase 6) | ✗ (not present in compose) | — | Postgres cache per D-10 |

**Missing dependencies with no fallback:**
- None — the phase completes and is fully testable without a live LLM key (D-15 + mock provider).

**Missing dependencies with fallback:**
- `GEMINI_API_KEY` — absent from `.env`; vision path degrades to `fail:true` "AI fallback unavailable" (D-15). The planner should add a checkpoint task: user adds the key before live smoke verification.

## Validation Architecture

`workflow.nyquist_validation` is absent from `.planning/config.json` → treated as enabled.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ~4.1.0 (workspace via `@nx/vitest`); supertest for API e2e; `fast-check` for property tests |
| Config file | `apps/api/vitest.config.mts` (env: test JWT secrets); new `packages/ai-extraction/vitest.config.mts` |
| Quick run command | `pnpm --filter @fit/ai-extraction test` (unit); `pnpm --filter @fit/api test` (e2e) |
| Full suite command | `pnpm check` (nx run-many -t typecheck build test lint) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| R009 | Vision trigger fires on `extractionMethod==='image-chart'` and on `fail:true` + `sizeChartImageUrl` (D-03) | unit (service with mocked provider) | `pnpm --filter @fit/api test` — new `extraction.service.spec.ts` cases | ❌ Wave 0 |
| R009 | Invalid/ambiguous model output is rejected; repair-prompt retry; 3-attempt cap → `fail:true` (D-14) | unit (mock provider returning bad JSON / off-schema / zero usable rows) | `pnpm --filter @fit/ai-extraction test` — `retry.spec.ts`, `validate.spec.ts` | ❌ Wave 0 |
| R009 | Schema validation: JSON.parse + class-validator DTO + `normalizeChart` business rules reject fabricated cells (R009 never-fabricate) | unit + property (fast-check over chart variants) | `pnpm --filter @fit/ai-extraction test` — `validate.spec.ts` | ❌ Wave 0 |
| R009 | Vision-origin metadata additive only: `aiModelVersion` + `extractionConfidence`; `extractionMethod` unchanged; response shape round-trips `NormalizeResult` | e2e (supertest, mocked cache+provider) + api-client type test | `pnpm --filter @fit/api test`; `pnpm --filter @fit/api-client test` | ❌ Wave 0 |
| R009 | Env-gated: no `GEMINI_API_KEY` → `200 fail:true` + "AI fallback unavailable" diagnostic, no hang (D-15); Gemini network/429/5xx → `200 fail:true`, never 5xx (D-16) | unit + e2e (env without key; mock throwing) | `pnpm --filter @fit/api test` | ❌ Wave 0 |
| R009 | Image fetch caps: timeout, byte cap, non-`image/*`, non-200 → clean `IMAGE_UNREADABLE`-class diagnostic (D-07/D-09) | unit (nock-free fetch stub or local fixture server) | `pnpm --filter @fit/ai-extraction test` — `image-fetch.spec.ts` | ❌ Wave 0 |
| R010 | Cache key = productKey + extractorVersion + parserVersion + aiModelVersion; deterministic rows use `''` sentinel (Pitfall 2) | unit (key derivation) | `pnpm --filter @fit/api test` — cache service spec | ❌ Wave 0 |
| R010 | Repeat evaluation with identical raw input → cache hit, LLM called once (mock provider counts calls), `cachedAt` present (D-12) | integration (real test DB) | `pnpm --filter @fit/api test` — cache integration spec | ❌ Wave 0 |
| R010 | `rawInputHash` mismatch → treated as miss and replaced (D-10 variant-switch safety) | integration | same spec | ❌ Wave 0 |
| R010 | Version bump (extractor/parser/model) → different key → recompute; old rows inert (D-13) | unit | same spec | ❌ Wave 0 |
| R010 | Only `fail:false` cached (D-11) | integration | same spec | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `pnpm --filter @fit/ai-extraction test` + `pnpm --filter @fit/api test` (affected projects)
- **Per wave merge:** `pnpm check`
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `packages/ai-extraction/vitest.config.mts` + package test scaffold — new package has no test config yet
- [ ] `packages/ai-extraction/src/mock.ts` — the mock `VisionChartExtractor` (D-15) must exist before service/e2e tests are written
- [ ] `apps/api/src/app/extraction/extraction-cache.service.spec.ts` — cache keying/hash unit tests
- [ ] `apps/api/src/app/extraction/extraction.service.spec.ts` — vision-branch orchestration with mocked provider+cache
- [ ] Image fixture for vision tests — the Phase 4 fixture set has no image-only chart *image* (`docker/fixture/html/**` are HTML only; Temu adapter tests assert `sizeChartImageUrl` presence, not image bytes). Add a small fixture image (e.g., a tiny generated PNG served by the fixture nginx or an in-repo test asset).
- [ ] Migration applied to `docker-postgres-test-1` before cache integration tests run

## Security Domain

`security_enforcement` absent from config → enabled.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | `@OptionalAuth()` unchanged — the normalize endpoint keeps its existing anonymous-admit pattern (Phase 2/4 convention) |
| V3 Session Management | no | No new sessions; vision path adds none |
| V4 Access Control | no | Cache rows are product-scoped, not user-scoped (R010 is a shared normalized-chart cache by design) |
| V5 Input Validation | yes | Existing `NormalizeDto` caps (rawSizeChart ≤ 10k, URL `@IsUrl`) remain; NEW: `image/*` content-type gate + byte cap on fetched images (D-07), strict schema validation of LLM output (parse → class-validator → `normalizeChart`), DTO caps for new `aiModelVersion`/`extractionConfidence`/`cachedAt` fields |
| V6 Cryptography | yes | `node:crypto createHash('sha256')` for `productKey` + `rawInputHash` — never hand-rolled; no new keys/secrets introduced; `GEMINI_API_KEY` stays server-env-only (R006/ARCHITECTURE §9) |

### Known Threat Patterns for {stack}

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| SSRF via `sizeChartImageUrl` (server fetches attacker-supplied URL) | Spoofing/Information disclosure | **Deferred to Phase 7 (R012)** per D-07. Phase 5 basics: http(s) fetch only (native fetch), non-200/`image/*` rejection, byte cap + timeout. Note in plan: do not expand scope here. |
| Prompt injection via chart image content (untrusted marketplace image instructing the model) | Tampering | Never treat model output as trusted; strict schema + business-rule validation rejects instruction-injected values; "never invent values — return null/absent for unreadable" instruction (D-08/R009); result stored as opaque `Json`, never eval'd |
| LLM output poisoning the cache (schema-conforming but wrong values cached forever) | Tampering | Only `fail:false` cached (D-11); `rawInputHash` verification on hit (D-10); version-in-key invalidation (D-13) bounds blast radius |
| LLM credential exposure | Information disclosure | `GEMINI_API_KEY` only in server env (D-15); extension never receives it (R006/ARCHITECTURE §9); mock provider keeps it out of tests |
| DoS via oversized/hanging image fetch or LLM spend | Denial of service | Capped fetch (byte cap + timeout), bounded 3-attempt LLM budget (D-14), `200 fail:true` on failure (D-16) — no unbounded retries, no unbounded body reads |
| Cache key collisions / hash spoofing | Tampering | 12-hex productKey + full-64-hex rawInputHash; mismatch → miss-and-replace (D-10) |

## Sources

### Primary (HIGH confidence)
- [npm registry] `npm view @google/genai` → 2.18.0, repo `googleapis/js-genai`, no postinstall — verified 2026-08-20
- [npm registry] `npm view prisma` / `@prisma/client` → 7.9.1; `npm view zod` → 4.4.3; `zod-to-json-schema` → 3.25.2 — verified 2026-08-20
- [Official docs] ai.google.dev/gemini-api/docs/generate-content/structured-output — `responseFormat`/`responseJsonSchema`, JSON Schema subset, "always validate values in your application" best practice (fetched via search, 2026-08-17 revision)
- [Official docs] ai.google.dev/gemini-api/docs/generate-content/image-understanding — `inlineData` base64 pattern, 20MB inline limit, server-fetch→base64 sample
- [Official docs] ai.google.dev/gemini-api/docs/models + /docs/deprecations — `gemini-3.6-flash` current; `gemini-2.5-flash` shutdown 2026-10-16
- [Official docs] ai.google.dev/gemini-api/docs/rate-limits + /docs/troubleshooting — 429 RESOURCE_EXHAUSTED semantics, exponential backoff + jitter guidance
- [Official source] github.com/googleapis/js-genai `src/_api_client.ts` + HttpRetryOptions docs — retries opt-in, client-level only, default retryable codes 408/429/5xx
- [Official docs] prisma.io/docs — `@@unique` compound constraints, named-constraint upsert `where` shape, `Json` fields
- [Codebase] `apps/api/src/app/fit/fit.service.ts` `deriveStableId`, `apps/api/src/app/extraction/**`, `packages/extraction/src/types.ts` + `temu/temu.adapter.ts` (`image-chart` seam), `packages/measurements/src/**`, `packages/db/prisma/schema.prisma` + `prisma.config.ts`, `packages/api-client/src/types.ts` — verified by direct read in this session

### Secondary (MEDIUM confidence)
- [WebSearch → GitHub] nodejs/node#57360 — `AbortSignal.timeout` stream-read uncatchable exception; community capped-fetch helper pattern (fetch_helper.ts) for content-length short-circuit + streamed byte count
- [WebSearch → third-party 2026 production writeups, gemilab.net / 4sapi blog] structured-output drift rates (~3% enum), finishReason branching (MAX_TOKENS/SAFETY), repair-prompt retry effectiveness, bounded-retry pipelines — consistent with the official "always validate" guidance; figures unverified independently
- [WebSearch → Prisma GitHub discussions] #23887/#2557 — compound-key upsert behavior (client-side fallback), named-constraint syntax

### Tertiary (LOW confidence)
- [WebSearch only] Exact production drift percentages and specific retry-delay constants from third-party blogs — used as design guidance, not as contract values; caps and delays are agent-discretion items (see Assumptions A2/A6)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified on the npm registry; package behavior verified against official docs and the js-genai source in this session
- Architecture: HIGH — locked decisions (D-01…D-17) drive the design; patterns verified against official docs; one design correction (aiModelVersion sentinel) flagged in Assumptions/Open Questions
- Pitfalls: HIGH for the core lessons (double-validation, finishReason branching, opt-in JS retries — corroborated by official docs + primary source); MEDIUM for specific drift-rate figures from third-party writeups

**Research date:** 2026-08-20
**Valid until:** 2026-08-27 (7 days — Gemini API surface and model naming move fast; re-verify `gemini-3.6-flash` and `responseJsonSchema`/`responseFormat` at execution time)