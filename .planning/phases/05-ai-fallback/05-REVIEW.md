---
phase: 05-ai-fallback
reviewed: 2026-08-22T12:00:00Z
depth: standard
files_reviewed: 33
files_reviewed_list:
  - apps/api/package.json
  - apps/api/src/app/extraction/dto/extraction-result.dto.ts
  - apps/api/src/app/extraction/extraction-cache.service.ts
  - apps/api/src/app/extraction/extraction.controller.ts
  - apps/api/src/app/extraction/extraction.e2e-spec.ts
  - apps/api/src/app/extraction/extraction.integration.e2e-spec.ts
  - apps/api/src/app/extraction/extraction.module.ts
  - apps/api/src/app/extraction/extraction.service.ts
  - apps/api/src/app/extraction/fail-closed.spec.ts
  - apps/api/tsconfig.app.json
  - apps/api/vitest.config.mts
  - packages/ai-extraction/package.json
  - packages/ai-extraction/project.json
  - packages/ai-extraction/src/diagnostics.ts
  - packages/ai-extraction/src/gemini.ts
  - packages/ai-extraction/src/image-fetch.spec.ts
  - packages/ai-extraction/src/image-fetch.ts
  - packages/ai-extraction/src/index.ts
  - packages/ai-extraction/src/mock.ts
  - packages/ai-extraction/src/provider.spec.ts
  - packages/ai-extraction/src/provider.ts
  - packages/ai-extraction/src/retry.spec.ts
  - packages/ai-extraction/src/retry.ts
  - packages/ai-extraction/src/to-chart-input.ts
  - packages/ai-extraction/src/transcription.spec.ts
  - packages/ai-extraction/src/validate.spec.ts
  - packages/ai-extraction/src/validate.ts
  - packages/ai-extraction/src/vision-schema.ts
  - packages/ai-extraction/tsconfig.json
  - packages/ai-extraction/tsconfig.lib.json
  - packages/ai-extraction/tsconfig.spec.json
  - packages/ai-extraction/vitest.config.mts
  - packages/api-client/src/types.ts
  - packages/db/prisma/schema.prisma
findings:
  critical: 2
  warning: 3
  info: 2
  total: 7
status: issues_found
---

# Phase 05: Code Review Report

**Reviewed:** 2026-08-22T12:00:00Z
**Depth:** standard
**Files Reviewed:** 33
**Status:** issues_found

## Summary

The AI-fallback seam (`@fit/ai-extraction`) is well-structured and the fail-closed
contract is broadly sound: the env-gated factory, the bounded repair loop, the
strict DTO validation, and the capped image fetcher are individually correct and
well-tested. **However, the feature is not wired to the actual chart image.** The
API service's vision branch constructs a hardcoded empty `FetchedImage`
(`{ base64: '', mimeType: 'image/png' }`) and never calls the carefully-built
`fetchImageCapped` helper, so the real Gemini provider is always sent an empty
image and can never extract a chart. This is masked by the test suite because every
e2e/integration test overrides the `VISION_CHART_EXTRACTOR` token with a mock that
ignores the image, and the fail-closed tests use scriptable providers. The feature
is therefore non-functional in production while all tests stay green.

A second, security-class issue is latent: once the image fetch is wired (the
required fix for the first bug), the server will fetch an arbitrary, user-supplied
`sizeChartImageUrl` with no SSRF protection (R012 is explicitly deferred), which is
a server-side request forgery exposure.

Three robustness warnings and two minor info items complete the review.

## Critical Issues

### CR-1: Vision branch never fetches the chart image — sends an empty base64

**File:** `apps/api/src/app/extraction/extraction.service.ts:98-105`
**Issue:** When `triggerVision` is true, the service calls
`this.provider.extract({ base64: '', mimeType: 'image/png' }, { ... })`, passing a
hardcoded **empty** image. The user-supplied `dto.sizeChartImageUrl` is completely
ignored, and `fetchImageCapped` (exported from `@fit/ai-extraction`, unit-tested in
`image-fetch.spec.ts`, and documented as the D-07 implementation) is never imported
or invoked anywhere in the API package (verified by grep — 0 call sites outside the
package). As a result:

- The real Gemini provider receives an empty `inlineData`, which fails validation
  and degrades to a fail-closed `IMAGE_UNREADABLE`/`VALIDATION_EXHAUSTED`.
- The AI fallback **can never recover a chart**, defeating the entire purpose of
  phase 05 (the "text-failed → image fallback" path and the `image-chart` method
  are both broken).
- Tests pass because `createMockExtractor` ignores the image and e2e/fail-closed
  tests override the provider token with mocks/scriptable providers, so the empty
  image is never exercised against real extraction.

**Fix:** Fetch the image server-side before calling the provider, and map
`ImageFetchError` to the matching `VisionFailReason`:

```ts
import { fetchImageCapped, ImageFetchError } from '@fit/ai-extraction';
// ...
let visionReason: VisionFailReason | null = null;
try {
  const image = await fetchImageCapped(dto.sizeChartImageUrl!);
  const providerResult = await this.provider.extract(image, {
    marketplace: dto.marketplace,
    productTitle: dto.title ?? '',
    categoryHint: undefined,
  });
  // ... existing handling of providerResult ...
} catch (err) {
  if (err instanceof ImageFetchError && err.code === 'IMAGE_TOO_LARGE') {
    visionReason = 'IMAGE_UNREADABLE'; // or a dedicated too-large code
  } else {
    visionReason = 'IMAGE_UNREADABLE';
  }
}
```

Also import `fetchImageCapped` at line 8 (currently only `VISION_CHART_EXTRACTOR`,
`GEMINI_MODEL`, `visionDiagnostic`, and the two types are imported).

### CR-2: SSRF — wiring the image fetch will fetch an arbitrary user-controlled URL

**File:** `apps/api/src/app/extraction/extraction.service.ts:98-105` (and `packages/ai-extraction/src/image-fetch.ts:50-59`)
**Issue:** `sizeChartImageUrl` originates from untrusted product-page data (the
extension content-script). The fix for CR-1 necessarily calls
`fetchImageCapped(dto.sizeChartImageUrl)`, which issues a server-side `fetch` to
whatever URL the client supplied. There is no host/IP allowlist, no blocking of
private/link-local/cloud-metadata ranges, and no scheme restriction — the
`05-02-PLAN.md` explicitly notes "No SSRF/IP blocking (deferred R012)". This is a
classic server-side request forgery: an attacker can make the API server probe
internal services or the cloud metadata endpoint (e.g. `http://169.254.169.254/...`).
It is not reachable today only because of CR-1, but it becomes live the moment the
image fetch is wired, so it must be resolved in the same change.

**Fix:** Before `fetch(url, ...)` in `fetchImageCapped`, validate and resolve the
URL and reject non-https schemes and private/link-local/metadata IP ranges
(allowlist the image hosts you expect, or block `127.0.0.0/8`, `10/8`, `172.16/12`,
`192.168/16`, `169.254/16`, `::1`, `fc00::/7`, `fe80::/10`). Also constrain the
scheme to `https:`. This guard belongs in `image-fetch.ts` so it protects every
caller.

## Warnings

### WR-1: Provider exceptions are swallowed with no logging (zero observability)

**File:** `apps/api/src/app/extraction/extraction.service.ts:124-128`
**Issue:** The `catch {}` block that maps any provider throw to `IMAGE_UNREADABLE`
discards the error entirely — no message, no stack, nothing logged. A real
network/429/5xx/parse failure is indistinguishable in production from an intended
fail-closed, so operators cannot tell *why* vision is failing. The structured
`ai_fallback_used` log line is only emitted on the success/`visionReason` path and
never includes the underlying error.

**Fix:** Log the error (fixed fields only — never the API key or image bytes) before
degrading, e.g. `this.logger.warn('ai fallback provider threw', (err as Error)?.message)`.
The existing `aiFallbackLogLine` helper can be extended with a `message` field
(passed only the error `.message`, which is safe — no secret/image content).

### WR-2: `fetchImageCapped` returns an empty image on a null body

**File:** `packages/ai-extraction/src/image-fetch.ts:81-102`
**Issue:** If `res.body` is `null` (a 200 with no readable stream), the code skips
the read loop, and `Buffer.concat(chunks)` produces an **empty** buffer that is
returned as a *successful* `{ base64: '', mimeType }`. An empty image would then be
handed to the model and fail cryptically downstream instead of being reported as a
fetch failure. The `reader` null-check should fail closed.

**Fix:**
```ts
const reader = res.body?.getReader();
if (!reader) {
  throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE empty body');
}
```

### WR-3: Content-type check is case-sensitive

**File:** `packages/ai-extraction/src/image-fetch.ts:69`
**Issue:** `contentType.startsWith('image/')` is case-sensitive. Some servers return
`Image/PNG`, `IMAGE/JPEG`, etc. A valid image with a non-lowercase content-type is
rejected as `IMAGE_UNREADABLE`, silently breaking otherwise-good charts.

**Fix:** Use a case-insensitive comparison:
```ts
if (!contentType.toLowerCase().startsWith('image/')) {
```

## Info

### IN-1: `transcription.spec.ts` is misnamed

**File:** `packages/ai-extraction/src/transcription.spec.ts:1`
**Issue:** The file named `transcription.spec.ts` contains no transcription tests;
it exercises `toChartInput` + `normalizeChart` and the full `extractWithRetry`
pipeline (golden fixture). The misleading name will confuse future readers and may
mask a missing transcription test if one was intended.

**Fix:** Rename to `pipeline.spec.ts` (or `to-chart-input.spec.ts`) to match its contents.

### IN-2: `@Min(1)` on measurement numerics can over-reject valid tiny values

**File:** `packages/ai-extraction/src/validate.ts:39-54` (and `vision-schema.ts:57-77`)
**Issue:** `value`/`min`/`max` require `>= 1` via both class-validator and the JSON
schema. A legitimate sub-1 measurement (e.g. a 0.5 cm baby-garment value, or a
`min` < 1) would fail DTO validation and trigger a repair loop (or exhaustion). For
clothing this is rare, but it is an inconsistent contract: `rawValue` is verbatim and
unbounded, yet the parsed numerics are hard-floored at 1. If the floor is intended,
it should be documented as a deliberate design constraint; otherwise lower it.

**Fix:** Confirm the floor is intended; if not, relax `@Min(0)` (and schema
`minimum: 0`) while keeping `@Max(500)`.

---

_Reviewed: 2026-08-22T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
