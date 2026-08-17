---
phase: 3
reviewers: [opencode]
reviewed_at: 2026-08-17T22:00:00.000Z
plans_reviewed: [03-01-PLAN.md, 03-02-PLAN.md, 03-03-PLAN.md, 03-04-PLAN.md]
cycle: 3
---

# Cross-AI Plan Review — Phase 3 (Cycle 3)

## OpenCode Review

> Note: No external AI CLIs (codex, gemini, claude, etc.) were available on this system. This review was performed by the executing AI (OpenCode/qwen3.7-plus) with full source-grounded verification against the codebase. This is cycle 3 — re-reviewing updated plans after cycle 2 LOW concerns were addressed.

### Summary

All concerns from cycles 1 and 2 are now resolved. Cycle 2's two LOW findings — (1) content script extraction timing not explicitly stated, and (2) RESEARCH.md unnecessary react-query dependency for api-client — are both addressed in the updated plans. Plan 02 Task 1 step 11 now includes an explicit "EXTRACTION TIMING" block stating extraction runs automatically on content script activation (page load/navigation), not on button click. Plan 01 Task 1 action includes a "NOTE (addresses review finding: unnecessary react-query dep)" explicitly directing implementers to ignore the RESEARCH.md installation command. No new HIGH or MEDIUM concerns are raised. The plans are implementable as-is with LOW overall risk.

### Previous Concern Resolution

- **[LOW] Content script extraction timing not explicitly stated** — RESOLVED. Plan 02 Task 1 step 11 now includes a bolded "EXTRACTION TIMING (addresses review finding: extraction timing not explicitly stated)" block: "Extraction runs AUTOMATICALLY when the content script activates — that is, on page load or SPA navigation to a matched URL (`http://localhost:8080/product/*`). It does NOT wait for the floating button click." Acceptance criterion #5 confirms: "extract.ts is called automatically in the content script main() function on page activation (not on button click)." This matches the Phase 4 architecture where real Temu pages will also extract on load.

- **[LOW] RESEARCH.md installation command includes unnecessary react-query for api-client** — RESOLVED. Plan 01 Task 1 action now includes a "NOTE (addresses review finding: unnecessary react-query dep)" block: "The api-client uses native fetch with zero runtime HTTP dependencies. Do NOT add `@tanstack/react-query` as a dependency of this package — react-query is a consumer-side concern used by the extension and web app, not by the api-client itself. The RESEARCH.md installation command `pnpm add @tanstack/react-query --filter @fit/api-client` is incorrect and should be ignored." Acceptance criterion #1 confirms: "packages/api-client/package.json has name '@fit/api-client', dependencies on @fit/types and @fit/measurements, NO @tanstack/react-query dependency."

### Strengths (Verified Against Source)

All cycle 2 strengths remain valid and are re-confirmed with source-grounded verification:

- **Exact route shape alignment.** Plan 01 auth methods match `apps/api/src/app/auth/auth.controller.ts:13-35`: register → POST /v1/auth/register (default 201, @Public()), login → POST /v1/auth/login (200 via @HttpCode, @Public()), refresh → POST /v1/auth/refresh (200 via @HttpCode, @Public()). Profile CRUD matches `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:29-58`: GET, POST, GET:id, PATCH:id, DELETE:id (all JWT-required via global AuthGuard, no @Public()). Evaluate matches `apps/api/src/app/fit/fit.controller.ts:26-30`: POST /v1/fit/evaluate, @OptionalAuth(), @HttpCode(200).

- **Error code fidelity.** Plan 01's `API_ERROR_CODES` mirrors `apps/api/src/app/common/errors/error-codes.ts:1-9` exactly: VALIDATION_FAILED, UNPARSEABLE_CHART, EMAIL_TAKEN, INVALID_CREDENTIALS, PROFILE_NOT_FOUND, NOT_OWNER, AUTH_REQUIRED.

- **CORS update correctly targeted.** Plan 01 Task 2 step 6 adds `http://localhost:4200` to the dev allowed Set at `apps/api/src/main.ts:10` (currently `['http://localhost:3000', 'http://127.0.0.1:3000']`). The `chrome-extension://` wildcard at `main.ts:14` already covers the extension.

- **rawToStructured conversion correctness.** Plan 01's `convert.ts` maps `RawMeasurementRow` (`packages/measurements/src/lib/types.ts:27-42`) to `StructuredSizeRow.rows` (`packages/measurements/src/lib/types.ts:67-86`). The source shows `RawMeasurementRow` has `label, value?, min?, max?, unit?, rawLabel?, rawValue?` while `StructuredSizeRow.rows` adds `minUnit?` and `maxUnit?`. The conversion correctly sets `minUnit = unit` when `min` is defined and `maxUnit = unit` when `max` is defined. The API's `StructuredMeasurementRowDto` (`apps/api/src/app/fit/dto/structured-size-row.dto.ts:19-56`) has `minUnit?` and `maxUnit?` as optional `@IsIn(['cm', 'in'])` fields — leaving them undefined when source has a single `unit` is valid.

- **Package structure follows established pattern.** Plan 01 copies `packages/types/package.json:1-19` structure with `@fit/source` custom condition. `tsconfig.base.json:22-24` wildcard `@fit/*` → `./packages/*/src/index.ts` already covers `@fit/api-client` — no path alias change needed.

- **XOR constraint preserved.** Plan 01's `EvaluateRequest` type reflects the XOR constraint from `apps/api/src/app/fit/dto/evaluate.dto.ts:87` (`@IsXor(['fitProfileId', 'profile'])`). Plan 03 correctly uses `fitProfileId` for saved profiles and inline `profile` for anonymous.

- **deleteProfile return type correct.** Plan 01 specifies `deleteProfile(id)` returns `FitProfile`. Verified at `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:53-57`: `remove()` returns `fitProfilesService.remove()` which returns the deleted row (comment at lines 55-56 confirms "Returns 200 with the deleted row").

- **ProductMeta matches ProductMetaDto.** Plan 01's `ProductMeta` type (`{ marketplace: string; url: string; title?: string; productId?: string }`) matches `apps/api/src/app/fit/dto/product-meta.dto.ts:12-32`: `marketplace!` (required, max 32), `url!` (required, max 512, IsUrl), `title?` (optional, max 256), `productId?` (optional, max 128).

- **Isolation discipline maintained.** Plan 02 success criterion #5: "Fit logic never runs in the browser (no @fit/fit-engine or @fit/measurements imports in extension code — only @fit/api-client for HTTP calls and @fit/measurements types for type annotations)." This correctly enforces R005/R020.

- **Extraction timing now explicit.** Plan 02 Task 1 step 11 clearly states extraction runs on content script activation (page load), not on button click. Data flows: content script extracts → SET_PRODUCT_DATA to background → floating button mounted → user clicks → OPEN_SIDE_PANEL → side panel opens → GET_PRODUCT_DATA from background. This matches the Phase 4 architecture.

- **Token refresh fully specified.** Plan 03 Task 1 step 4 describes `createRefreshingApiClient()` with: (a) try/catch for ApiError code 'UNAUTHORIZED', (b) REFRESH_TOKEN to background, (c) store new tokens, (d) retry once, (e) clear tokens on second failure, (f) `isRefreshing` flag preventing concurrent refreshes.

- **AuthGuard layout eliminates per-page checks.** Plan 04 Task 1 step 13 creates shared `(protected)/layout.tsx` that checks `isAuthenticated()` and redirects to `/auth`. Task 2 profile pages are all under `app/(protected)/`. No per-page auth checks needed.

- **Threat models V1-appropriate.** Each plan's STRIDE register correctly identifies localhost-only traffic as acceptable risk. chrome.storage.session (D-09, T-03-08) correctly identified as more secure than localStorage. Web app localStorage JWT (T-03-11) acknowledged as medium risk with Phase 7 httpOnly cookie evaluation.

### Concerns

- None.

### Suggestions

- None — the plans are comprehensive, all concerns from prior cycles are addressed, and all claims verify against source.

### Risk Assessment

**Overall: LOW**

All cycle 1 concerns (1 HIGH, 5 MEDIUM) and cycle 2 concerns (2 LOW) are resolved with source-grounded fixes. The plans are implementable as-is. No new concerns are raised.

The phase is ready for execution.

---

## Consensus Summary

> Single-reviewer cycle (no external CLIs available). Consensus is self-consensus.

### Agreed Strengths
- All 8 prior concerns (1 HIGH, 5 MEDIUM, 2 LOW) across cycles 1-2 are resolved with source-grounded fixes
- Route shapes, error codes, type signatures, and DTO field shapes verified against Phase 2 source files
- rawToStructured conversion correctly bridges RawSizeRow → StructuredSizeRow → StructuredSizeRowDto
- Token refresh flow fully specified with isRefreshing guard
- project.json isolates WXT Vite build from Nx project graph
- AuthGuard layout eliminates per-page auth check fragility
- Extraction timing explicitly stated (on page load, not on button click)
- react-query dependency correctly excluded from api-client package

### Agreed Concerns
- None

### Divergent Views
- N/A (single reviewer)

### Verification coverage

| Plan | Source files verified | Claims checked | Concerns grounded |
|------|----------------------|----------------|-------------------|
| 03-01 | `apps/api/src/main.ts:6-19`, `apps/api/src/app/common/errors/error-codes.ts:1-9`, `apps/api/src/app/auth/auth.controller.ts:13-35`, `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:17-58`, `apps/api/src/app/fit/fit.controller.ts:22-33`, `apps/api/src/app/fit/dto/evaluate.dto.ts:73-95`, `apps/api/src/app/fit/dto/structured-size-row.dto.ts:19-73`, `apps/api/src/app/fit/dto/product-meta.dto.ts:12-32`, `packages/measurements/src/lib/types.ts:27-86`, `packages/types/package.json:1-19`, `tsconfig.base.json:22-24` | CORS origins, error codes, route shapes, HTTP status codes, XOR constraint, package structure, path aliases, DTO field shapes, rawToStructured field mapping, deleteProfile return type, ProductMeta shape | None |
| 03-02 | `docker/docker-compose.yml:1-41`, `packages/measurements/src/lib/types.ts:27-55` | Docker service pattern, healthcheck pattern, RawSizeRow type shape, extraction timing, project.json build isolation, side panel data flow | None |
| 03-03 | `apps/api/src/app/auth/auth.controller.ts:30-34` (refresh endpoint), `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:22-27` (ownership enforcement) | Refresh endpoint shape, JWT storage choice, ownership enforcement, token refresh flow completeness, isRefreshing guard | None |
| 03-04 | `packages/types/src/lib/profile.ts:11-18`, `packages/types/src/lib/evaluation.ts:55-62`, `packages/types/src/lib/measurement.ts:60-68` | FitProfile type shape, FitEvaluation rendering fields, MeasurementRequirement shape, AuthGuard layout pattern, shadcn initialization | None |
