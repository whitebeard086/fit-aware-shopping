---
phase: 3
reviewers: [opencode]
reviewed_at: 2026-08-17T18:27:17.000Z
plans_reviewed: [03-01-PLAN.md, 03-02-PLAN.md, 03-03-PLAN.md, 03-04-PLAN.md]
---

# Cross-AI Plan Review — Phase 3

## OpenCode Review

> Note: No external AI CLIs (codex, gemini, claude, etc.) were available on this system. This review was performed by the executing AI (OpenCode/qwen3.7-plus) with full source-grounded verification against the codebase.

### Summary

Phase 3's four plans deliver a well-structured frontend layer: a shared typed API client (Plan 01), a WXT browser extension with fixture-based Check My Fit loop (Plan 02), extension auth + profile management (Plan 03), and a Next.js web app for profile CRUD (Plan 04). The plans demonstrate strong alignment with the existing codebase — route shapes, error codes, type signatures, and architectural patterns are correctly traced to their Phase 2 source files. The wave dependency ordering is sound, and the threat models are thoughtful for a localhost V1. However, there is one significant type-system gap between the extension's DOM extraction output and the API's evaluate input contract that no plan addresses, plus several medium-severity implementation gaps around token refresh flow, side-panel-to-content-script data flow clarity, and Nx+WXT build integration risk.

### Strengths

- **Excellent source grounding.** Plan 01's `key_links` correctly trace every api-client method to its Phase 2 controller: auth.ts → `auth.controller.ts:13-36`, fit-profiles.ts → `fit-profiles.controller.ts:17-59`, fit.ts → `fit.controller.ts:22-34`. Verified against `apps/api/src/app/auth/auth.controller.ts:13-36` (POST register/login/refresh, all @Public()), `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:29-58` (GET/POST/GET:id/PATCH:id/DELETE:id, all JWT-required), and `apps/api/src/app/fit/fit.controller.ts:26-33` (POST evaluate, @OptionalAuth(), @HttpCode(200)).

- **Correct error code alignment.** Plan 01's `API_ERROR_CODES` const (`apps/api/src/app/common/errors/error-codes.ts:1-10`) exactly mirrors the server's `ErrorCodes` object: VALIDATION_FAILED, UNPARSEABLE_CHART, EMAIL_TAKEN, INVALID_CREDENTIALS, PROFILE_NOT_FOUND, NOT_OWNER, AUTH_REQUIRED. The `ApiError` class with `code` + `message` matches the NestJS exception filter response shape.

- **CORS update correctly identified.** Plan 01 Task 2 step 6 correctly identifies that `apps/api/src/main.ts:10` has dev allowed set `['http://localhost:3000', 'http://127.0.0.1:3000']` and needs `http://localhost:4200` added. The existing `chrome-extension://` wildcard at `main.ts:14` already covers the extension origin.

- **Clean package structure pattern.** Plan 01 correctly copies `packages/types/package.json` (verified at lines 1-19) for the api-client scaffold — same `@fit/source` custom condition, same exports shape. The `tsconfig.base.json:22-24` wildcard `@fit/*` already covers `@fit/api-client` at `packages/api-client/src/index.ts` — no path alias change needed.

- **XOR constraint awareness.** Plan 01's `EvaluateRequest` type correctly reflects the XOR constraint from `apps/api/src/app/fit/dto/evaluate.dto.ts:27-59` (IsXorConstraint on fitProfileId/profile). Plan 03 correctly uses `fitProfileId` for saved-profile evaluation and inline `profile` for anonymous.

- **Strong isolation discipline.** Plan 02's success criterion #5 explicitly states "Fit logic never runs in the browser (no @fit/fit-engine or @fit/measurements imports in extension code — only @fit/api-client for HTTP calls and @fit/measurements types for type annotations)." This correctly enforces R005/R020.

- **Threat models are V1-appropriate.** Each plan's STRIDE register correctly identifies localhost-only traffic (T-03-02, T-03-07, T-03-11) as acceptable risk with Phase 7 hardening deferred. The chrome.storage.session choice (D-09, T-03-08) is correctly identified as more secure than localStorage for the extension.

- **UI-SPEC integration is thorough.** Plans 02-04 reference specific 03-UI-SPEC.md sections for copy, colors, spacing, and component inventory. The EvaluationCard rendering (Plan 02 Task 2) correctly maps all `FitEvaluation` fields from `packages/types/src/lib/evaluation.ts:55-63` (recommendedSize, score, confidence, measurements[], warnings[], engineVersion).

### Concerns

- **[HIGH] Type mismatch: RawSizeRow[] vs StructuredSizeRowDto[]** — Plan 02's extract.ts produces `RawSizeRow[]` (from `packages/measurements/src/lib/types.ts:50-55`: `{ sizeLabel, rows: RawMeasurementRow[] }` where `RawMeasurementRow` has `label, value?, min?, max?, unit?, rawLabel?, rawValue?`). But the API's evaluate endpoint expects `StructuredSizeRowDto[]` (from `apps/api/src/app/fit/dto/evaluate.dto.ts:94`: `sizes!: StructuredSizeRowDto[]`). `StructuredSizeRow` (from `packages/measurements/src/lib/types.ts:63-87`) has additional fields `minUnit?` and `maxUnit?` that `RawSizeRow`/`RawMeasurementRow` do not have. Plan 01's `types.ts` says `EvaluateRequest` has "required sizes as StructuredSizeRow[]" but Plan 02's side panel sends `RawSizeRow[]` from extract.ts. No plan addresses this conversion. **Impact:** Compile-time type error or runtime validation failure when the extension sends RawSizeRow data to the API. **Fix:** Either (a) add a `rawToStructured()` conversion function in the extension or api-client, (b) make the api-client's `evaluate()` accept `RawSizeRow[]` and convert internally, or (c) have extract.ts produce `StructuredSizeRow[]` directly.

- **[MEDIUM] Token refresh flow is underspecified** — Plan 03 Task 1 step 3 mentions a `REFRESH_TOKEN` message handler in background.ts, and the api-client config has `onUnauthorized` callback. But the end-to-end flow is unclear: when a 401 fires `onUnauthorized` in the side panel, does the side panel (a) send REFRESH_TOKEN to background, (b) background calls refresh endpoint, (c) background returns new tokens, (d) side panel retries the original request? Or does the user just get logged out? Plan 03 step 4 says "On submit, call apiClient.login() or apiClient.register()" but doesn't describe the 401→refresh→retry cycle. **Impact:** Token expiry during a session would silently fail all API calls instead of transparently refreshing. **Fix:** Add explicit refresh flow to Plan 03 Task 1 — either in the api-client's request wrapper (intercept 401, refresh, retry once) or in the side panel's error handling.

- **[MEDIUM] Nx + WXT build integration is unproven** — Plan 02's extension `package.json` uses `nx:run-commands` with `wxt build` / `wxt` as build/serve targets. RESEARCH.md Open Question 1 (lines 695-698) acknowledges "Whether WXT's Vite build conflicts with Nx's project graph" is unclear and recommends "a standalone project.json with custom wxt build / wxt commands." But Plan 02 uses inline `nx.targets` in package.json (not a separate project.json). The existing `apps/api/package.json` uses `@nx/webpack:webpack` and `@nx/js:tsc` executors — WXT's Vite build is a different build system. **Impact:** Nx may not correctly track WXT's build outputs, breaking dependency graph caching and `nx affected` calculations. **Fix:** Test `pnpm nx build extension` early in Task 1; if Nx doesn't recognize the WXT build, switch to a standalone `apps/extension/project.json` with `nx:run-commands` executor.

- **[MEDIUM] Side panel cannot call extractProductFromFixture() directly** — RESEARCH.md's code example (lines 622-668) shows the side panel calling `extractProductFromFixture()` directly. But the side panel runs in a Chrome extension page context, not in the content script's page context. The side panel cannot access the fixture page's DOM. Plan 02 Task 2 step 4 correctly says "On mount, request product data from background" via GET_PRODUCT_DATA message — this is the correct approach. But the RESEARCH.md example contradicts this. **Impact:** Implementer may follow the RESEARCH.md example and try to call extract.ts from the side panel, which would fail. **Fix:** Plan 02 Task 2 should explicitly note that the RESEARCH.md code example is illustrative only — the actual implementation must use background messaging (GET_PRODUCT_DATA) to receive product data from the content script.

- **[MEDIUM] Fixture healthcheck inconsistency** — Plan 02 Task 1 step 5 specifies healthcheck as `wget -qO- http://localhost:80/ || exit 1` but RESEARCH.md Pattern 6 (line 488) uses `wget -qO- http://localhost:80/health || exit 1`. Since nginx:alpine serves index.html at `/` by default (and there's no `/health` endpoint), the plan's version is correct for nginx. However, the fixture HTML files include `docker/fixture/html/index.html` which would be served at `/`. **Impact:** Minor — the plan's version works. But if the implementer follows RESEARCH.md's `/health` path, the healthcheck would fail with 404. **Fix:** Ensure RESEARCH.md Pattern 6 healthcheck is updated to match the plan's `/` path, or add a health.html file.

- **[MEDIUM] Web app auth guard pattern is fragile** — Plan 04 Task 2 says profile pages check `isAuthenticated()` and redirect to `/auth` manually. There's no middleware, layout guard, or higher-order component. Each page must repeat the auth check. **Impact:** If a new page is added without the auth check, unauthenticated users could see a broken page (API calls would fail with 401). **Fix:** Add a shared `AuthGuard` component or layout segment in `apps/web/app/(protected)/layout.tsx` that checks auth state and redirects to `/auth` if not authenticated. All profile pages move under this layout.

- **[LOW] deleteProfile return type** — Plan 01 says `deleteProfile(id)` returns `FitProfile`. The controller at `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:53-58` returns `fitProfilesService.remove()` which returns the deleted row. This is correct, but the plan's type signature should explicitly note it returns the deleted profile (not void), matching the API's 200 response with body.

- **[LOW] Missing @fit/api-client alias in extension/web vitest configs** — Plan 02 Task 1 step 3 mentions resolve aliases for `@fit/types`, `@fit/measurements`, `@fit/api-client` in the extension vitest config. Plan 04 Task 1 step 5 mentions the same for the web vitest config. This is correct and matches the pattern from `apps/api/vitest.config.mts:10-15`. No action needed — just confirming this is covered.

- **[LOW] Options page storage integration** — Plan 02 Task 1 step 17 creates an options page that reads/writes `chrome.storage.local` for `apiBaseUrl`. Plan 03 Task 1 step 1 defines `local:apiBaseUrl` in storage.ts using `wxt/storage`. These should be the same storage key. Plan 02 should reference Plan 03's storage.ts helper rather than implementing its own storage access.

### Suggestions

- Add a `rawToStructured()` conversion utility in `packages/api-client` or `apps/extension/lib/` that converts `RawSizeRow[]` → `StructuredSizeRow[]` to close the type gap. This could be a simple map that copies fields and leaves `minUnit`/`maxUnit` undefined (the API's DTO likely treats them as optional).

- Consider adding a `refreshAccessToken()` method to the api-client that the extension's background service worker can call independently, decoupling token refresh from the request retry logic.

- Add an Nx `project.json` for the extension from the start rather than inline `nx.targets` — this is the safer pattern for non-standard build tools (WXT uses Vite, not webpack/tsc).

- Add a shared `AuthGuard` layout component for the web app's protected routes to avoid repeating auth checks on every page.

### Risk Assessment

**Overall: MEDIUM**

The plans are well-structured and correctly trace to the Phase 2 API contract. The primary risk is the RawSizeRow/StructuredSizeRow type mismatch (HIGH), which would cause a compile-time or runtime error during Plan 02 implementation but is straightforward to fix once identified. The Nx+WXT integration risk (MEDIUM) could cause build system friction but has a clear fallback path. Token refresh (MEDIUM) is a completeness gap that doesn't block the tracer path (anonymous evaluation doesn't need refresh). The remaining MEDIUM concerns are implementation clarity issues that would be caught during Plan 02/03 execution.

The phase is implementable as-is with the HIGH concern addressed before or during Plan 02 execution.

---

## Consensus Summary

> Single-reviewer cycle (no external CLIs available). Consensus is self-consensus.

### Agreed Strengths
- Source-grounded plan-to-controller traceability is excellent — every api-client method maps to a verified Phase 2 route
- Error code alignment between api-client and API is exact
- CORS update correctly targets the dev-mode allowed set
- Isolation discipline (fit logic never client-side) is explicitly enforced
- Threat models are V1-appropriate with clear Phase 7 deferrals

### Agreed Concerns
- **[HIGH]** RawSizeRow[] vs StructuredSizeRowDto[] type mismatch between extension extraction and API evaluate contract — no plan addresses the conversion
- **[MEDIUM]** Token refresh flow is underspecified — 401→refresh→retry cycle not described end-to-end
- **[MEDIUM]** Nx + WXT build integration is unproven — inline nx.targets may not work with WXT's Vite build
- **[MEDIUM]** Side panel data flow from content script needs explicit clarification (RESEARCH.md example is misleading)
- **[MEDIUM]** Web app auth guard pattern is fragile — no shared layout/component for protected routes

### Divergent Views
- N/A (single reviewer)

### Verification coverage

| Plan | Source files verified | Claims checked | Concerns grounded |
|------|----------------------|----------------|-------------------|
| 03-01 | `apps/api/src/main.ts:6-19`, `apps/api/src/app/common/errors/error-codes.ts:1-10`, `apps/api/src/app/auth/auth.controller.ts:13-36`, `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:17-59`, `apps/api/src/app/fit/fit.controller.ts:22-34`, `apps/api/src/app/fit/dto/evaluate.dto.ts:73-96`, `packages/types/package.json:1-19`, `tsconfig.base.json:22-24` | CORS origins, error codes, route shapes, XOR constraint, package structure, path aliases | Type mismatch (RawSizeRow vs StructuredSizeRow), deleteProfile return type |
| 03-02 | `docker/docker-compose.yml:1-41`, `packages/measurements/src/lib/types.ts:27-55,63-87`, `apps/api/src/app/fit/dto/evaluate.dto.ts:90-95` | Docker service pattern, RawSizeRow type, StructuredSizeRowDto expectation | Type mismatch, healthcheck inconsistency, side panel data flow |
| 03-03 | `apps/api/src/app/fit-profiles/fit-profiles.controller.ts:22-27` (ownership enforcement), `packages/api-client/src/client.ts` (config shape from Plan 01) | JWT storage choice, ownership enforcement, hybrid auth | Token refresh flow gap |
| 03-04 | `packages/types/src/lib/profile.ts:11-19`, `packages/types/src/lib/evaluation.ts:55-63` | FitProfile type shape, FitEvaluation rendering fields | Auth guard pattern, shadcn init in monorepo |
