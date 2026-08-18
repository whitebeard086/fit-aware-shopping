---
phase: 03-extension-fixture-demo
fixed_at: 2026-08-18T12:30:00Z
review_path: .planning/phases/03-extension-fixture-demo/03-REVIEW.md
iteration: 2
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 3: Code Review Fix Report

**Fixed at:** 2026-08-18T12:30:00Z
**Source review:** .planning/phases/03-extension-fixture-demo/03-REVIEW.md
**Iteration:** 2

**Summary:**
- Findings in scope: 7
- Fixed: 7
- Skipped: 0

## Fixed Issues

### CR-01: CORS allows any chrome-extension:// origin in dev mode

**Files modified:** `apps/api/src/main.ts`
**Commit:** 8918a6a
**Applied fix:** Replaced blanket `chrome-extension://` prefix check with validation against a configurable allowlist (`CORS_ALLOWED_EXTENSION_IDS` env var). Extension IDs are extracted from the origin and checked against the set before allowing.

### CR-02: API client crashes on empty response bodies

**Files modified:** `packages/api-client/src/client.ts`
**Commit:** 3fb1260
**Applied fix:** Added a guard before `res.json()` that checks for 204 status or `Content-Length: 0` header, returning `undefined` for empty responses instead of attempting JSON parse.

### WR-01: Protected layout auth guard has race condition

**Files modified:** `apps/web/app/(protected)/layout.tsx`
**Commit:** c7f2e15
**Applied fix:** Added `useState(false)` gate (`checked`) that prevents rendering children until the auth check completes. Children are only rendered after `setChecked(true)` in the `useEffect`, eliminating the flash of protected content.

### WR-02: Module-level mutable state for refresh locking

**Files modified:** `apps/extension/entrypoints/sidepanel/App.tsx`
**Commit:** 3984384
**Applied fix:** Replaced module-level `let isRefreshing` with a `useRef(false)` inside `AppContent`. The `tryRefreshTokens` and `withRefresh` functions now accept the ref as a parameter, making the lock lifecycle tied to the component instance rather than module scope.

### WR-03: Options page accepts invalid URLs without validation

**Files modified:** `apps/extension/entrypoints/options/App.tsx`
**Commit:** b29241f
**Applied fix:** Added `new URL(apiBaseUrl)` validation in `handleSave` before persisting. Invalid URLs now show an error message ("Please enter a valid URL") instead of being saved. Added `error` state and error display in the UI.

### WR-04: Profile form allows duplicate measurement types

**Files modified:** `apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx`
**Commit:** 84c8448
**Applied fix:** Added duplicate check in `handleSubmit` using `new Set(types).size !== types.length` before submitting. If duplicates are found, an error message is displayed and submission is blocked.

### WR-05: JWT expiration check doesn't account for clock skew

**Files modified:** `apps/web/lib/auth.ts`
**Commit:** b61415f
**Applied fix:** Added a 30-second clock skew tolerance (`CLOCK_SKEW_SECONDS = 30`) to the JWT expiration check, so tokens are considered valid for 30 seconds past their `exp` claim to account for minor client/server clock differences.

---

_Fixed: 2026-08-18T12:30:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 2_
