---
phase: 03-extension-fixture-demo
reviewed: 2026-08-18T12:00:00Z
depth: standard
files_reviewed: 75
files_reviewed_list:
  - apps/api/src/main.ts
  - apps/extension/entrypoints/background.ts
  - apps/extension/entrypoints/fixture-detection.content/FloatingButton.tsx
  - apps/extension/entrypoints/fixture-detection.content/extract.test.ts
  - apps/extension/entrypoints/fixture-detection.content/extract.ts
  - apps/extension/entrypoints/fixture-detection.content/index.tsx
  - apps/extension/entrypoints/fixture-detection.content/style.css
  - apps/extension/entrypoints/options/App.tsx
  - apps/extension/entrypoints/options/index.html
  - apps/extension/entrypoints/options/main.tsx
  - apps/extension/entrypoints/sidepanel/App.tsx
  - apps/extension/entrypoints/sidepanel/components/AuthToggle.tsx
  - apps/extension/entrypoints/sidepanel/components/EvaluationCard.tsx
  - apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx
  - apps/extension/entrypoints/sidepanel/components/ProfileSelector.tsx
  - apps/extension/entrypoints/sidepanel/index.html
  - apps/extension/entrypoints/sidepanel/main.tsx
  - apps/extension/entrypoints/sidepanel/style.css
  - apps/extension/lib/messaging.ts
  - apps/extension/lib/storage.ts
  - apps/extension/package.json
  - apps/extension/project.json
  - apps/extension/tsconfig.json
  - apps/extension/vitest.config.mts
  - apps/extension/wxt.config.ts
  - apps/web/app/(protected)/layout.tsx
  - apps/web/app/(protected)/profiles/[id]/edit/page.tsx
  - apps/web/app/(protected)/profiles/new/page.tsx
  - apps/web/app/(protected)/profiles/page.tsx
  - apps/web/app/auth/page.tsx
  - apps/web/app/globals.css
  - apps/web/app/layout.tsx
  - apps/web/app/page.tsx
  - apps/web/app/providers.tsx
  - apps/web/components/profile-card.tsx
  - apps/web/components/profile-form.tsx
  - apps/web/components/ui/alert.tsx
  - apps/web/components/ui/badge.tsx
  - apps/web/components/ui/button.tsx
  - apps/web/components/ui/card.tsx
  - apps/web/components/ui/dialog.tsx
  - apps/web/components/ui/input.tsx
  - apps/web/components/ui/label.tsx
  - apps/web/components/ui/select.tsx
  - apps/web/components/ui/separator.tsx
  - apps/web/components/ui/skeleton.tsx
  - apps/web/components/ui/tabs.tsx
  - apps/web/lib/api-client.ts
  - apps/web/lib/auth.ts
  - apps/web/lib/utils.ts
  - apps/web/next.config.ts
  - apps/web/package.json
  - apps/web/tsconfig.json
  - docker/docker-compose.yml
  - docker/fixture/html/index.html
  - docker/fixture/html/product/pants-1.html
  - docker/fixture/html/product/shirt-1.html
  - docker/fixture/html/product/shirt-2.html
  - packages/api-client/package.json
  - packages/api-client/project.json
  - packages/api-client/src/__tests__/client.test.ts
  - packages/api-client/src/__tests__/convert.test.ts
  - packages/api-client/src/auth.ts
  - packages/api-client/src/client.ts
  - packages/api-client/src/convert.ts
  - packages/api-client/src/errors.ts
  - packages/api-client/src/fit-profiles.ts
  - packages/api-client/src/fit.ts
  - packages/api-client/src/index.ts
  - packages/api-client/src/types.ts
  - packages/api-client/tsconfig.json
  - packages/api-client/tsconfig.lib.json
  - packages/api-client/tsconfig.spec.json
  - packages/api-client/vitest.config.mts
  - packages/db/package.json
  - packages/fit-engine/package.json
  - packages/measurements/package.json
  - packages/types/package.json
findings:
  critical: 1
  warning: 5
  info: 2
  total: 8
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-08-18T12:00:00Z
**Depth:** standard
**Files Reviewed:** 75
**Status:** issues_found

## Summary

Reviewed the full Phase 3 implementation spanning the browser extension (content script, background worker, side panel, options page), the Next.js web app (auth, profile CRUD, UI components), the shared `@fit/api-client` package, Docker fixture infrastructure, and test suites.

The codebase is well-structured with clean separation of concerns, typed messaging protocols, and consistent patterns across the extension and web app. The `@fit/api-client` package correctly bridges raw DOM extraction to structured API input. The UI components follow shadcn/ui conventions.

However, one **critical bug** was found: the extension's login/register flow never persists the returned JWT tokens to storage, making authentication non-functional. Five warnings were identified around service worker data persistence, inconsistent storage access, overly broad error suppression, and client-side auth guards without token expiry checks.

## Critical Issues

### CR-01: Extension login/register never stores returned JWT tokens

**File:** `apps/extension/entrypoints/sidepanel/components/AuthToggle.tsx:47-53`
**Issue:** The `loginMutation` and `registerMutation` `onSuccess` handlers call `onAuthChange()` but never call `setTokens()` to persist the returned `AuthTokens` to `chrome.storage.session`. The `apiClient.login()` / `apiClient.register()` methods return `{ accessToken, refreshToken }` but the component discards them. After a successful login, `refreshAuthState()` in the parent reads `getAccessToken()` from session storage — which is still `null` — so `isAuthenticated` remains `false` and the user sees no change.

Compare with the web app's equivalent (`apps/web/app/auth/page.tsx:26-28`) which correctly calls `setTokens(data.accessToken, data.refreshToken)` before navigating.

**Impact:** Authentication in the extension is completely non-functional. Users can submit the login/register form, the API returns tokens, but the tokens are immediately discarded. The user remains anonymous.

**Fix:**
```tsx
// AuthToggle.tsx — loginMutation
const loginMutation = useMutation({
  mutationFn: async ({ email, password }: { email: string; password: string }) => {
    return apiClient.login(email, password);
  },
  onSuccess: async (data) => {
    // Store tokens in chrome.storage.session
    const { setTokens } = await import('../../../lib/storage');
    await setTokens(data.accessToken, data.refreshToken);
    setError(null);
    setShowForm(false);
    setEmailInput('');
    setPasswordInput('');
    onAuthChange();
  },
  // ...
});

// Apply the same fix to registerMutation
```

Alternatively, import `setTokens` at the top of the file and call it directly in `onSuccess`.

## Warnings

### WR-01: Product data lost when Chrome kills the background service worker

**File:** `apps/extension/entrypoints/background.ts:15`
**Issue:** `storedProductData` is a module-level `let` variable in the background service worker. Chrome can terminate service workers at any time (typically after 30 seconds of inactivity). When the service worker restarts, `storedProductData` resets to `null`. If the user extracts product data, then waits before opening the side panel, the data may be gone.

**Fix:** Persist product data to `chrome.storage.session` (or `chrome.storage.local`) instead of an in-memory variable. The `lib/storage.ts` module already demonstrates the pattern with `storage.defineItem`. Example:
```ts
const productDataItem = storage.defineItem<ExtractedProductData | null>('session:productData', {
  fallback: null,
});
```

### WR-02: Options page bypasses shared storage helper

**File:** `apps/extension/entrypoints/options/App.tsx:21-25`
**Issue:** The options page reads/writes `apiBaseUrl` directly via `chrome.storage.local.get/set`, while `lib/storage.ts` uses `wxt/storage`'s `storage.defineItem('local:apiBaseUrl')`. Both access the same underlying `chrome.storage.local` key, but this duplication means a future change to the storage key in `lib/storage.ts` would silently break the options page.

**Fix:** Import and use `getApiBaseUrl()` / `setApiBaseUrl()` from `../../lib/storage` instead of direct `chrome.storage.local` calls.

### WR-03: Hardcoded fallback API URL in side panel

**File:** `apps/extension/entrypoints/sidepanel/App.tsx:228`
**Issue:** When `apiClientRef.current` is null (before the async initialization completes), the `AuthToggle` component receives a fallback client hardcoded to `http://localhost:3000`. If the user has configured a different API base URL via the options page, this fallback ignores it.

**Fix:** Use `getApiBaseUrl()` to construct the fallback:
```tsx
const [fallbackBaseUrl, setFallbackBaseUrl] = useState('http://localhost:3000');
useEffect(() => { getApiBaseUrl().then(setFallbackBaseUrl); }, []);
// Then use fallbackBaseUrl in the AuthToggle props
```

### WR-04: Overly broad error suppression in content script

**File:** `apps/extension/entrypoints/fixture-detection.content/index.tsx:36-38`
**Issue:** The empty `catch` block swallows all errors from `extractProductFromFixture()`, not just the expected "No size chart found" error. If the DOM is not ready, or if a different unexpected error occurs, it is silently discarded with no diagnostic information.

**Fix:** Either catch only the specific error or log unexpected errors:
```ts
} catch (err) {
  if (err instanceof Error && err.message.includes('No size chart')) {
    // Expected — no size chart on this page
  } else {
    console.warn('[fit-extension] Extraction error:', err);
  }
}
```

### WR-05: Client-side auth guard does not check token expiry

**File:** `apps/web/app/(protected)/layout.tsx:20`
**Issue:** `isAuthenticated()` in `apps/web/lib/auth.ts:33-34` only checks whether an access token exists in localStorage — it does not decode or validate the JWT's `exp` claim. A user with an expired token will see the protected page render briefly before the API returns 401 and `onUnauthorized` redirects to `/auth`. This causes a flash of protected content and a confusing UX.

**Fix:** Decode the JWT and check `exp` before rendering:
```ts
export function isAuthenticated(): boolean {
  const token = getAccessToken();
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}
```

## Info

### IN-01: Unused state variable in ProfileSelector

**File:** `apps/extension/entrypoints/sidepanel/components/ProfileSelector.tsx:31`
**Issue:** `showNewProfile` state is declared and set (line 45) but never read. It is dead code.

**Fix:** Remove the `const [showNewProfile, setShowNewProfile] = useState(false)` declaration and the `setShowNewProfile(true)` call on line 45.

### IN-02: Edit page renders nothing when profile is not found

**File:** `apps/web/app/(protected)/profiles/[id]/edit/page.tsx:58`
**Issue:** `if (!profile) return null` renders a blank page when the profile fetch returns no data (e.g., profile deleted, invalid ID). A user-friendly message or redirect would be better.

**Fix:** Show a message or redirect:
```tsx
if (!profile) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <p>Profile not found.</p>
      <Button onClick={() => router.push('/profiles')}>Back to profiles</Button>
    </div>
  );
}
```

---

_Reviewed: 2026-08-18T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
