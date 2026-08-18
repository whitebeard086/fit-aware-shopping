---
phase: 03-extension-fixture-demo
plan: 03
subsystem: extension-auth
tags: [jwt, chrome-storage, wxt, react, token-refresh, profile-crud]

# Dependency graph
requires:
  - phase: 03-extension-fixture-demo/02
    provides: Extension scaffold, side panel React app, content script, background messaging
  - phase: 03-extension-fixture-demo/01
    provides: "@fit/api-client package with auth, fit-profiles, and fit endpoint modules"
provides:
  - JWT session storage in chrome.storage.session (in-memory, cleared on browser close)
  - Transparent 401→refresh→retry token refresh cycle via background service worker
  - Auth toggle component (login/register tabs, email display, sign-out)
  - Profile CRUD form with all FitProfile fields and dynamic measurement requirement rows
  - Profile selector dropdown with listProfiles query
  - Hybrid auth evaluation: fitProfileId for signed-in, anonymous inline profile fallback
affects:
  - 03-extension-fixture-demo/04 (web app can reference extension auth patterns)

# Tech tracking
tech-stack:
  added: [wxt/utils/storage]
  patterns:
    - "chrome.storage.session for JWT tokens (in-memory, cleared on browser close per D-09)"
    - "Module-level isRefreshing flag prevents concurrent token refresh attempts"
    - "withRefresh() wrapper provides transparent 401→refresh→retry for any API call"
    - "defineItem from @wxt-dev/storage for typed storage items with fallback defaults"

key-files:
  created:
    - apps/extension/lib/storage.ts
    - apps/extension/entrypoints/sidepanel/components/AuthToggle.tsx
    - apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx
    - apps/extension/entrypoints/sidepanel/components/ProfileSelector.tsx
  modified:
    - apps/extension/lib/messaging.ts
    - apps/extension/entrypoints/background.ts
    - apps/extension/entrypoints/sidepanel/App.tsx

key-decisions:
  - "Used wxt/utils/storage (not wxt/storage) — correct export path for WXT 0.20.27"
  - "Module-level isRefreshing flag (not closure-scoped) so withRefresh() and createRefreshingApiClient() share the same guard"
  - "AuthToggle uses inline styles matching 03-UI-SPEC.md color tokens (no Tailwind — extension uses plain styles)"
  - "ProfileForm uses useMutation with queryClient.invalidateQueries(['fitProfiles']) to refresh ProfileSelector after create/update"

patterns-established:
  - "wxt/utils/storage defineItem with 'session:' prefix for ephemeral data, 'local:' prefix for persistent config"
  - "withRefresh() pattern: wrap any api-client call for transparent token refresh on 401"
  - "Background service worker as token refresh proxy: side panel sends REFRESH_TOKEN, background calls API, returns new tokens"

requirements-completed:
  - R005
  - R007

# Coverage metadata
coverage:
  - id: D1
    description: "JWT session storage with chrome.storage.session wrappers (setTokens, getAccessToken, getRefreshToken, clearTokens) and chrome.storage.local for apiBaseUrl"
    requirement: R005
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Transparent 401→refresh→retry cycle with isRefreshing flag preventing concurrent refreshes"
    requirement: R005
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: true
    rationale: "Token refresh behavior requires live API with expiring tokens to verify end-to-end — cannot be proven by build alone"
  - id: D3
    description: "AuthToggle component with login/register tabs, email display, and sign-out"
    requirement: R005
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: true
    rationale: "Visual appearance and interaction flow require manual verification in Chrome side panel"
  - id: D4
    description: "Profile CRUD form with all FitProfile fields and dynamic measurement requirement rows"
    requirement: R007
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: true
    rationale: "Form rendering and CRUD operations require live API and Chrome side panel to verify"
  - id: D5
    description: "Profile selector with listProfiles query and fitProfileId sent to evaluate endpoint"
    requirement: R007
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: true
    rationale: "Profile selection and evaluate integration require live API with saved profiles to verify"
  - id: D6
    description: "Anonymous evaluation path continues working unchanged (hybrid auth per D-07)"
    requirement: R005
    verification:
      - kind: automated_ui
        ref: "pnpm wxt build (extension builds successfully)"
        status: pass
    human_judgment: true
    rationale: "Anonymous evaluation requires live fixture server and Chrome extension to verify end-to-end"

# Metrics
duration: 31min
completed: 2026-08-18
status: complete
---

# Phase 3 Plan 3: Extension Auth & Profile Management Summary

**JWT session storage in chrome.storage.session with transparent 401→refresh→retry, auth toggle (login/register/sign-out), and profile CRUD form+selector for side panel evaluation**

## Performance

- **Duration:** 31 min
- **Started:** 2026-08-18T01:06:41Z
- **Completed:** 2026-08-18T01:37:45Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- JWT tokens stored in chrome.storage.session (in-memory, cleared on browser close per D-09) with wxt/storage defineItem API
- Transparent token refresh: 401 triggers REFRESH_TOKEN message to background, which calls apiClient.refresh(), stores new tokens, and retries the original request — user never sees a 401 unless refresh token is expired
- Auth toggle component with login/register tabs for anonymous users, email display + sign-out for authenticated users
- Profile CRUD form with all FitProfile fields (name, garmentCategory, preferredFit, unit, dynamic measurement requirements) supporting create and edit modes
- Profile selector dropdown fetching saved profiles via listProfiles query, sending fitProfileId to evaluate endpoint when selected
- Anonymous evaluation path preserved unchanged — when not signed in, evaluate sends no fitProfileId (D-07 hybrid auth)

## Task Commits

Each task was committed atomically:

1. **Task 1: JWT session storage, token refresh flow, and auth toggle** - `83f1cc9` (feat)
2. **Task 2: Profile CRUD form and selector in side panel** - `a82717f` (feat)

**Plan metadata:** pending (docs: complete plan)

## Files Created/Modified
- `apps/extension/lib/storage.ts` — chrome.storage.session wrappers for JWT tokens + chrome.storage.local for apiBaseUrl
- `apps/extension/lib/messaging.ts` — added REFRESH_TOKEN and AUTH_STATE_CHANGED message protocols
- `apps/extension/entrypoints/background.ts` — added REFRESH_TOKEN handler (calls apiClient.refresh) and LOGOUT handler (clears tokens)
- `apps/extension/entrypoints/sidepanel/App.tsx` — integrated auth state, createRefreshingApiClient with 401→refresh→retry, profile section rendering
- `apps/extension/entrypoints/sidepanel/components/AuthToggle.tsx` — login/register tabs, email display, sign-out button
- `apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx` — full profile form (create/edit) with dynamic measurement requirement rows
- `apps/extension/entrypoints/sidepanel/components/ProfileSelector.tsx` — profile dropdown with listProfiles query

## Decisions Made
- Used `wxt/utils/storage` import path (not `wxt/storage`) — verified correct export path for WXT 0.20.27
- Module-level `isRefreshing` flag shared between `withRefresh()` and `createRefreshingApiClient()` to prevent concurrent refresh attempts
- AuthToggle uses inline styles matching 03-UI-SPEC.md color tokens (extension uses plain styles, not Tailwind classes)
- ProfileForm uses `useMutation` with `queryClient.invalidateQueries(['fitProfiles'])` to refresh ProfileSelector after create/update

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed wxt/storage import path**
- **Found during:** Task 1 (build verification)
- **Issue:** `import { storage } from 'wxt/storage'` failed — WXT 0.20.27 exports storage at `wxt/utils/storage`
- **Fix:** Changed import to `import { storage } from 'wxt/utils/storage'`
- **Files modified:** apps/extension/lib/storage.ts
- **Verification:** Extension builds successfully
- **Committed in:** 83f1cc9 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Import path fix was necessary for build to succeed. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Extension auth and profile management complete, ready for end-to-end testing with live API
- Phase 3 is substantially complete after Plan 04 (web app)
- Manual verification needed: load extension in Chrome with API + Postgres running, test full auth + profile flow

---
*Phase: 03-extension-fixture-demo*
*Completed: 2026-08-18*
