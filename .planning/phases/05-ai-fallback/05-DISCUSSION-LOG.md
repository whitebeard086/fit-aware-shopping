# Phase 5: AI Fallback - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-20
**Phase:** 5-ai-fallback
**Areas discussed:** Vision hook point & API surface, Chart image acquisition, Cache storage/keying/invalidation, LLM guardrails & failure UX

---

## Vision Hook Point & API Surface

| Option | Description | Selected |
|--------|-------------|----------|
| Inline in POST /v1/extraction/normalize | Vision fallback orchestrates fetch → LLM → validate → normalize inside the existing endpoint; no new endpoint | ✓ |
| Separate /v1/extraction/vision endpoint | Client chains a vision call then normalize | |

**User's choice:** Inline in POST /v1/extraction/normalize

| Option | Description | Selected |
|--------|-------------|----------|
| Fire on any normalize call | Auto-normalize on panel open triggers the vision path too, same as text | ✓ |
| Only on explicit Check My Fit | LLM only fires on the explicit button; extra gated code path | |

**User's choice:** Fire on any normalize call

| Option | Description | Selected |
|--------|-------------|----------|
| image-chart OR text-fail-with-image | extractionMethod 'image-chart' OR (text normalize fail:true AND sizeChartImageUrl present) | ✓ |
| image-chart only | Only payloads the adapter already flagged image-only reach the LLM | |

**User's choice:** image-chart OR text-fail-with-image

| Option | Description | Selected |
|--------|-------------|----------|
| New packages/ai-extraction | scope:app package holding Gemini provider + schema validation/retry; reused by Phase 6 worker | ✓ |
| Inside apps/api | Gemini logic in an API submodule; worker would import from apps/api | |

**User's choice:** New packages/ai-extraction

| Option | Description | Selected |
|--------|-------------|----------|
| Keep method + add ai metadata | extractionMethod stays the adapter ladder value; add aiModelVersion + extractionConfidence | ✓ |
| Add 'vision' method value | Set extractionMethod to 'vision'; touches IsIn enum + method-based logic | |

**User's choice:** Keep method + add ai metadata

**Notes:** User accepted the recommendation on every question in this area. The trade-off that tipped D-01 was Phase 6's async contract — docs/API_CONTRACT.md defines "the same endpoint becomes async," not a second vision endpoint.

---

## Chart Image Acquisition

| Option | Description | Selected |
|--------|-------------|----------|
| Server-side fetch | API downloads sizeChartImageUrl (with caps), base64 → Gemini; extension unchanged | ✓ |
| Extension sends image bytes | Content script fetches with browser context, sends base64 in payload | |

**User's choice:** Server-side fetch

| Option | Description | Selected |
|--------|-------------|----------|
| Basic caps now | Max bytes + timeout + image/* content-type + non-200 → diagnostic; SSRF deferred to Phase 7 | ✓ |
| Caps + SSRF blocking now | Also reject private/link-local IPs and non-http(s) schemes in Phase 5 | |

**User's choice:** Basic caps now

| Option | Description | Selected |
|--------|-------------|----------|
| Image + minimal context | Image plus marketplace, product title, garment category hint from rawAttributes | ✓ |
| Image only | Cheapest; no garment semantics for the model | |

**User's choice:** Image + minimal context

| Option | Description | Selected |
|--------|-------------|----------|
| Diagnostic + fail:true | Unreadable image → diagnostics + fail:true → existing gray InsufficientDataCard | ✓ |
| Add 'Try AI extraction' button | One-tap explicit retry affordance on the failure card | |

**User's choice:** Diagnostic + fail:true

**Notes:** User accepted the recommendation on every question. The CDN-blocking risk of server-side fetch was acknowledged as observable — a clean "image unreadable" diagnostic if Temu refuses non-browser fetches.

---

## Cache Storage, Keying & Invalidation

| Option | Description | Selected |
|--------|-------------|----------|
| Composite key + hash check | productKey (sha256 marketplace:url 12-hex) + extractor/parser/aiModel versions; rawInputHash verified on hit | ✓ |
| Raw-input-hash only | Content-addressed; not keyed by stable product id | |

**User's choice:** Composite key + hash check

| Option | Description | Selected |
|--------|-------------|----------|
| Successful results only | fail:false from deterministic + vision paths; failures recompute cheaply | ✓ |
| Successes + negative marker | Short-lived no-re-attempt marker for vision failures to cap LLM spend | |

**User's choice:** Successful results only

| Option | Description | Selected |
|--------|-------------|----------|
| Full response replay | sizes + diagnostics + fail + extraction metadata + cachedAt, same DTO | ✓ |
| Sizes only | Narrower rows; vision metadata can't be recomputed → response drift | |

**User's choice:** Full response replay

| Option | Description | Selected |
|--------|-------------|----------|
| Version-in-key only | Version bumps auto-invalidate; stale rows inert; policy + pruning to Phase 7 | ✓ |
| Add explicit reprocess now | Manual invalidate/reprocess surface in Phase 5 | |

**User's choice:** Version-in-key only

**Notes:** User accepted the recommendation on every question. The variant-switching hazard (Phase 4 D-07: URL goods_id is product-level) was the deciding factor for the rawInputHash-on-hit check.

---

## LLM Guardrails & Failure UX

| Option | Description | Selected |
|--------|-------------|----------|
| 3 attempts total | Initial + 2 retries on schema failure or zero usable rows, then fail:true | ✓ |
| Single attempt | One call, reject → fail | |

**User's choice:** 3 attempts total

| Option | Description | Selected |
|--------|-------------|----------|
| Env-gated + mockable | GEMINI_API_KEY absent → fail:true + 'AI fallback unavailable'; provider interface mocked in tests | ✓ |
| Always attempt, fail hard | Missing key → thrown error/5xx | |

**User's choice:** Env-gated + mockable

| Option | Description | Selected |
|--------|-------------|----------|
| 200 + fail:true + diagnostic | Gemini 429/5xx → 200 fail:true with explicit diagnostic; 422 stays DTO-only | ✓ |
| Propagate 5xx | Surface infrastructure failure as 502/503 | |

**User's choice:** 200 + fail:true + diagnostic

| Option | Description | Selected |
|--------|-------------|----------|
| Derived confidence + warnings | extractionConfidence = validated fraction; model-flagged cells → warning diagnostics → amber banner; minimal AI log line | ✓ |
| Model-reported pass-through | Subjective self-reported confidence | |

**User's choice:** Derived confidence + warnings

**Notes:** User accepted the recommendation on every question. Confidence semantics chosen to match the deterministic/explainable core value (ADR-004).

---

## the agent's Discretion

- Exact Gemini `responseSchema` JSON shape (provider tool locked: @google/genai).
- Retry backoff between the 3 attempts.
- Vision-failure diagnostic codes, numeric fetch caps, cachedAt placement.
- Prisma cache table shape and the NestJS module owning cache read/write.
- Raw-input-hash computation (deterministic serialization per the Phase 4 raw-data.ts precedent).

## Deferred Ideas

- SSRF/IP blocking for the image fetch — Phase 7 hardening (R012).
- Negative-cache / LLM backoff for persistently-failing vision extractions — Phase 7 cost policy (R012).
- Explicit cache invalidation + pruning policy — Phase 7 (R012).