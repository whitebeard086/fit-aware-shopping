---
phase: 3
reviewers: [opencode]
reviewed_at: 2026-08-17T20:00:00.000Z
plans_reviewed: [03-01-PLAN.md, 03-02-PLAN.md, 03-03-PLAN.md, 03-04-PLAN.md]
cycle: 2
---

# Cross-AI Plan Review — Phase 3 (Cycle 2)

## OpenCode Review

> Note: No external AI CLIs (codex, gemini, claude, etc.) were available on this system. This review was performed by the executing AI (OpenCode/qwen3.7-plus) with full source-grounded verification against the codebase. This is cycle 2 — re-reviewing updated plans after cycle 1 concerns were addressed.

### Summary

All six concerns from cycle 1 (1 HIGH, 5 MEDIUM) are now resolved in the updated plans. The HIGH type-mismatch concern is addressed by Plan 01's `rawToStructured()` conversion in `convert.ts` with the `evaluate()` method accepting `RawSizeRow[] | StructuredSizeRow[]` and converting internally before sending to the API. The token refresh flow is now fully specified with `createRefreshingApiClient()` in Plan 03. The Nx+WXT build uses a separate `project.json` with `nx:run-commands`. The side panel data flow is explicitly clarified. The fixture healthcheck uses the correct `/` path. The web auth guard uses a shared `(protected)/layout.tsx`. No new HIGH or MEDIUM concerns are raised. The plans are implementable as-is.

### Previous Concern Resolution

- **[HIGH] RawSizeRow[] vs StructuredSizeRowDto[] type mismatch** — RESOLVED. Plan 01 now includes `convert.ts` exporting `rawToStructured(rows: RawSizeRow[]): StructuredSizeRow[]`. Verified against source: `RawMeasurementRow` (`packages/measurements/src/lib/types.ts:27-42`) has `label, value?, min?, max?, unit?, rawLabel?, rawValue?`; `StructuredSizeRow.rows` (`packages/measurements/src/lib/types.ts:67-86`) adds `minUnit?, maxUnit?`. The conversion correctly sets `minUnit = unit` when `min` is defined and `maxUnit = unit` when `max` is defined. The API's `StructuredSizeRowDto` (`apps/api/src/app/fit/dto/structured-size-row.dto.ts:19-56`) has `minUnit?` and `maxUnit?` as optional `@IsIn(['cm', 'in'])` fields — so leaving them undefined when the source `RawMeasurementRow` has a single `unit` is valid. Plan 01's `fit.ts` evaluate method accepts `EvaluateInput` with `sizes: RawSizeRow[] | StructuredSizeRow[]` and converts via `rawToStructured` before sending. Test case (c) in `client.test.ts` verifies the wire format contains `minUnit/maxUnit` fields after conversion.

- **[MEDIUM] Token refresh flow underspecified** — RESOLVED. Plan 03 Task 1 step 4 now explicitly describes `createRefreshingApiClient()` wrapper: (a) creates api-client with `getAccessToken` from storage, (b) wraps each call in try/catch for `ApiError` with code `'UNAUTHORIZED'`, (c) sends `REFRESH_TOKEN` to background, (d) stores new tokens via `setTokens()`, (e) retries original call once, (f) clears tokens on second failure. Includes `isRefreshing` flag to prevent concurrent refresh attempts. Background handler in step 3 calls `apiClient.refresh(refreshToken)` and returns new tokens. Messaging protocol `REFRESH_TOKEN` added in step 2.

- **[MEDIUM] Nx + WXT build integration** — RESOLVED. Plan 02 Task 1 step 2 now creates a separate `apps/extension/project.json` with `nx:run-commands` executor for build (`wxt build`) and serve (`wxt`, continuous: true), and `@nx/vitest:test` for test. Tags: `["scope:app"]`. This isolates WXT's Vite build from Nx's project graph as recommended.

- **[MEDIUM] Side panel data flow clarity** — RESOLVED. Plan 02 Task 2 now includes an explicit "IMPORTANT DATA FLOW NOTE" block: "The side panel runs in a Chrome extension page context, NOT in the content script's page context. It CANNOT access the fixture page's DOM directly." Step 4 explicitly says "On mount, send `GET_PRODUCT_DATA` message to background to retrieve the product data the content script extracted." Acceptance criterion #3 confirms: "App.tsx requests product data from background on mount via GET_PRODUCT_DATA message (NOT by calling extract.ts directly)."

- **[MEDIUM] Fixture healthcheck inconsistency** — RESOLVED. Plan 02 Task 1 step 6 specifies `wget -qO- http://localhost:80/ || exit 1` (NOT `/health`). The plan explicitly notes: "NOT `/health` — nginx serves index.html at `/` by default, no `/health` endpoint exists." This is correct for `nginx:alpine`.

- **[MEDIUM] Web app auth guard pattern fragile** — RESOLVED. Plan 04 Task 1 step 13 creates `apps/web/app/(protected)/layout.tsx` as a shared AuthGuard layout. Client component that checks `isAuthenticated()` from `lib/auth.ts` and redirects to `/auth` using `next/navigation`'s `redirect()`. Task 2 profile pages are all under `app/(protected)/` route group. Acceptance criterion #11: "No per-page isAuthenticated() checks in profile pages (layout handles it)."

### Strengths (Verified Against Source)

- **Exact route shape alignment.** Plan 01's auth methods match `apps/api/src/app/auth/auth.controller.ts:13-35`: register → POST /v1/auth/register (201, @Public()), login → POST /v1/auth/login (200, @Public()), refresh → POST /v1/auth/refresh (200, @Public()). Profile CRUD matches `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:29-58`: GET, POST, GET:id, PATCH:id, DELETE:id (all JWT-required via global AuthGuard, no @Public()). Evaluate matches `apps/api/src/app/fit/fit.controller.ts:26-30`: POST /v1/evaluate, @OptionalAuth(), @HttpCode(200).

- **Error code fidelity.** Plan 01's `API_ERROR_CODES` mirrors `apps/api/src/app/common/errors/error-codes.ts:1-9` exactly: VALIDATION_FAILED, UNPARSEABLE_CHART, EMAIL_TAKEN, INVALID_CREDENTIALS, PROFILE_NOT_FOUND, NOT_OWNER, AUTH_REQUIRED.

- **CORS update correctly targeted.** Plan 01 Task 2 step 6 adds `http://localhost:4200` to the dev allowed Set at `apps/api/src/main.ts:10` (currently `['http://localhost:3000', 'http://127.0.0.1:3000']`). The `chrome-extension://` wildcard at `main.ts:14` already covers the extension.

- **Package structure follows established pattern.** Plan 01 copies `packages/types/package.json:1-19` structure: same `@fit/source` custom condition, same exports shape. `tsconfig.base.json:22-24` wildcard `@fit/*` → `./packages/*/src/index.ts` already covers `@fit/api-client` — no path alias change needed.

- **XOR constraint preserved.** Plan 01's `EvaluateRequest` type reflects the XOR constraint from `apps/api/src/app/fit/dto/evaluate.dto.ts:87` (`@IsXor(['fitProfileId', 'profile'])`). Plan 03 correctly uses `fitProfileId` for saved profiles and inline `profile` for anonymous.

- **deleteProfile return type correct.** Plan 01 specifies `deleteProfile(id)` returns `FitProfile`. Verified at `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:53-57`: `remove()` returns `fitProfilesService.remove()` which returns the deleted row (comment at line 55-56 confirms "Returns 200 with the deleted row").

- **ProductMeta matches ProductMetaDto.** Plan 01's `ProductMeta` type (`{ marketplace: string; url: string; title?: string; productId?: string }`) matches `apps/api/src/app/fit/dto/product-meta.dto.ts:12-32`: `marketplace!` (required, max 32), `url!` (required, max 512, IsUrl), `title?` (optional, max 256), `productId?` (optional, max 128).

- **Isolation discipline maintained.** Plan 02 success criterion #5: "Fit logic never runs in the browser (no @fit/fit-engine or @fit/measurements imports in extension code — only @fit/api-client for HTTP calls and @fit/measurements types for type annotations)." This correctly enforces R005/R020.

- **Threat models V1-appropriate.** Each plan's STRIDE register correctly identifies localhost-only traffic as acceptable risk. chrome.storage.session (D-09, T-03-08) correctly identified as more secure than localStorage. Web app localStorage JWT (T-03-11) acknowledged as medium risk with Phase 7 httpOnly cookie evaluation.

### Concerns

- **[LOW] Content script extraction timing not explicitly stated** — Plan 02 Task 1 step 11 says "After extraction, send product data to background via SET_PRODUCT_DATA message" but doesn't explicitly state WHEN extraction runs (on content script load/page navigation, or on floating button click). The implied flow is: content script loads → extracts DOM data → stores in background → user clicks button → side panel opens → reads from background. This works for fixture pages (static HTML, data available immediately on load), but the timing should be explicit to avoid implementer confusion. **Fix:** Add a note in Task 1 step 11 clarifying that extraction runs automatically when the content script activates on a matched page (on load/navigation), not on button click.

- **[LOW] RESEARCH.md installation command includes unnecessary react-query for api-client** — RESEARCH.md line 113 shows `pnpm add @tanstack/react-query --filter @fit/api-client` but Plan 01's api-client uses native fetch and has no react-query dependency. The react-query dependency is only needed by the extension and web app consumers. **Fix:** Remove the react-query line from the api-client installation command in RESEARCH.md, or note it's only needed if adding react-query hooks to the api-client (which the plan does not).

### Suggestions

- None — the plans are comprehensive and all previous concerns are addressed.

### Risk Assessment

**Overall: LOW**

All cycle 1 concerns are resolved with source-grounded fixes. The type conversion gap (HIGH) is closed by `rawToStructured()` in the api-client with correct field mapping verified against both the domain types and the DTO. The token refresh flow is fully specified with concurrent-refresh protection. The Nx+WXT build isolation is addressed by `project.json`. The remaining LOW concerns are documentation clarity issues that won't block implementation.

The phase is implementable as-is.

---

## Consensus Summary

> Single-reviewer cycle (no external CLIs available). Consensus is self-consensus.

### Agreed Strengths
- All 6 cycle 1 concerns (1 HIGH, 5 MEDIUM) are resolved with source-grounded fixes
- Route shapes, error codes, and type signatures verified against Phase 2 source files
- rawToStructured conversion correctly bridges RawSizeRow → StructuredSizeRow → StructuredSizeRowDto
- Token refresh flow fully specified with isRefreshing guard
- project.json isolates WXT Vite build from Nx project graph
- AuthGuard layout eliminates per-page auth check fragility

### Agreed Concerns
- **[LOW]** Content script extraction timing should be explicitly stated (on load, not on click)
- **[LOW]** RESEARCH.md has unnecessary react-query dependency for api-client package

### Divergent Views
- N/A (single reviewer)

### Verification coverage

| Plan | Source files verified | Claims checked | Concerns grounded |
|------|----------------------|----------------|-------------------|
| 03-01 | `apps/api/src/main.ts:6-19`, `apps/api/src/app/common/errors/error-codes.ts:1-9`, `apps/api/src/app/auth/auth.controller.ts:13-35`, `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:17-58`, `apps/api/src/app/fit/fit.controller.ts:22-33`, `apps/api/src/app/fit/dto/evaluate.dto.ts:73-95`, `apps/api/src/app/fit/dto/structured-size-row.dto.ts:19-73`, `apps/api/src/app/fit/dto/product-meta.dto.ts:12-32`, `packages/measurements/src/lib/types.ts:27-87`, `packages/types/package.json:1-19`, `tsconfig.base.json:22-24`, `apps/api/vitest.config.mts:1-36` | CORS origins, error codes, route shapes, HTTP status codes, XOR constraint, package structure, path aliases, DTO field shapes, vitest config pattern | rawToStructured field mapping correctness, deleteProfile return type |
| 03-02 | `docker/docker-compose.yml:1-41`, `packages/measurements/src/lib/types.ts:27-55` | Docker service pattern, healthcheck pattern, RawSizeRow type shape | Extraction timing clarity, project.json build isolation, side panel data flow |
| 03-03 | `apps/api/src/app/auth/auth.controller.ts:30-34` (refresh endpoint), `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:22-27` (ownership enforcement) | Refresh endpoint shape, JWT storage choice, ownership enforcement | Token refresh flow completeness, isRefreshing guard |
| 03-04 | `packages/types/src/lib/profile.ts:11-18`, `packages/types/src/lib/evaluation.ts:55-62` | FitProfile type shape, FitEvaluation rendering fields | AuthGuard layout pattern, shadcn initialization |
