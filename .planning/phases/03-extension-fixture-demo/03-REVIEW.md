---
phase: 03-extension-fixture-demo
reviewed: 2026-08-18T12:00:00Z
depth: standard
files_reviewed: 68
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
  critical: 0
  warning: 5
  info: 4
  total: 9
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-08-18T12:00:00Z
**Depth:** standard
**Files Reviewed:** 68
**Status:** issues_found

## Summary

Reviewed the full Phase 3 implementation spanning the Chrome extension (content script, background worker, side panel, options page), the web app (auth, profiles CRUD, UI components), the shared `@fit/api-client` package, Docker fixture infrastructure, and the API entry point.

The implementation is well-structured with clear separation of concerns, typed messaging protocols, and consistent use of the shared api-client package. The shadow DOM isolation for the content script, session-only token storage, and transparent token refresh flow are all correctly implemented.

However, several logic bugs were found in numeric input handling (falsy zero, NaN propagation), a fragile runtime type guard in the api-client, an unreliable auth redirect pattern in the protected layout, and dead state in the profile selector. No security vulnerabilities were identified — the threat model is appropriate for v1 localhost-only scope.

## Warnings

### WR-01: `parseFloat(...) || 1` silently converts weight=0 to weight=1

**File:** `apps/web/components/profile-form.tsx:149` and `apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx:87`
**Issue:** Both ProfileForm components use `parseFloat(row.weight) || 1` to default the weight. Since `0` is falsy in JavaScript, a user-entered weight of `0` is silently overridden to `1`. Weight=0 is a valid value (meaning "de-prioritize this measurement") and should not be coerced.
**Fix:**
```typescript
// apps/web/components/profile-form.tsx:149
const parsedWeight = parseFloat(row.weight);
weight: Number.isFinite(parsedWeight) ? parsedWeight : 1,

// apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx:87
const parsedWeight = parseFloat(r.weight);
weight: Number.isFinite(parsedWeight) ? parsedWeight : 1,
```

### WR-02: Whitespace-only numeric input produces NaN sent to API

**File:** `apps/web/components/profile-form.tsx:145-148` and `apps/extension/entrypoints/sidepanel/components/ProfileForm.tsx:83-86`
**Issue:** The guard `row.min ? parseFloat(row.min) : undefined` passes for whitespace-only strings like `'  '` (truthy), but `parseFloat('  ')` returns `NaN`. `JSON.stringify(NaN)` produces `null`, so `{min: NaN}` becomes `{"min":null}` on the wire. The API may reject this or silently accept null where a number was expected.
**Fix:**
```typescript
function parseOptionalNumber(s: string): number | undefined {
  const trimmed = s.trim();
  if (trimmed === '') return undefined;
  const n = parseFloat(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

// Then use:
min: parseOptionalNumber(row.min),
max: parseOptionalNumber(row.max),
target: parseOptionalNumber(row.target),
tolerance: parseOptionalNumber(row.tolerance),
```

### WR-03: `redirect()` called inside `useEffect` is an unreliable navigation pattern

**File:** `apps/web/app/(protected)/layout.tsx:22-26`
**Issue:** `redirect('/auth')` from `next/navigation` works by throwing a `NEXT_REDIRECT` error that the framework catches during rendering or in Server Actions. When called inside a `useEffect` callback, the throw occurs in an async microtask where Next.js's error-catching mechanism may not intercept it, potentially resulting in an unhandled promise rejection rather than a navigation. The protected content could flash or the redirect could silently fail.
**Fix:**
```tsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace('/auth');
    } else {
      setChecked(true);
    }
  }, [router]);

  if (!checked) return null;
  return <>{children}</>;
}
```

### WR-04: `isRawSizeRow` type guard uses `in` operator which is fragile for manually constructed objects

**File:** `packages/api-client/src/fit.ts:23-31`
**Issue:** The `isRawSizeRow` function distinguishes Raw from Structured size rows by checking `!('minUnit' in firstMeasurement)`. The `in` operator checks for property existence, not value. If a consumer passes a manually constructed `StructuredSizeRow` that omits `minUnit`/`maxUnit` keys (e.g., `{label: 'Chest', min: 80, max: 85, unit: 'cm'}` without `minUnit`/`maxUnit`), the guard incorrectly classifies it as `RawSizeRow` and runs it through `rawToStructured` again. While the double-conversion is mostly a no-op for the data values, it adds unnecessary processing and indicates a type-safety gap.
**Fix:** Use a more robust discriminator, such as checking for a known RawSizeRow-only field combination, or require consumers to always tag their input:
```typescript
function isRawSizeRow(
  sizes: EvaluateInput['sizes'],
): sizes is import('@fit/measurements').RawSizeRow[] {
  if (sizes.length === 0) return false;
  const firstRow = sizes[0];
  if (!firstRow.rows || firstRow.rows.length === 0) return false;
  const firstMeasurement = firstRow.rows[0] as Record<string, unknown>;
  // Structured rows always have 'unit' AND either 'minUnit'/'maxUnit' keys
  // OR were produced by rawToStructured which always sets those keys.
  // Fall back to checking if 'value' XOR 'min'/'max' pattern matches Raw shape.
  const hasValueKey = 'value' in firstMeasurement;
  const hasMinMaxKeys = 'min' in firstMeasurement || 'max' in firstMeasurement;
  const hasUnitKeys = 'minUnit' in firstMeasurement || 'maxUnit' in firstMeasurement;
  // Raw rows have value/min/max + unit but NOT minUnit/maxUnit
  return (hasValueKey || hasMinMaxKeys) && !hasUnitKeys;
}
```

### WR-05: Empty table cells produce measurement rows with no numeric values

**File:** `apps/extension/entrypoints/fixture-detection.content/extract.ts:44-61`
**Issue:** When a table cell is empty (e.g., `<td></td>`), `raw` is `''`. Neither `rangeMatch` nor `valueMatch` succeeds, so the spread produces `{}` — the resulting `RawMeasurementRow` has `label`, `rawLabel`, `rawValue: ''`, and `unit: 'cm'` but no `value`, `min`, or `max`. This valueless row is sent to the background and eventually to the API, which may reject it or produce incorrect evaluations.
**Fix:** Filter out measurements with no parseable numeric value:
```typescript
const rows: RawMeasurementRow[] = cells.slice(1).map((cell, i) => {
  const raw = cell.textContent?.trim() ?? '';
  const rangeMatch = raw.match(/^([\d.]+)-([\d.]+)/);
  const valueMatch = raw.match(/^([\d.]+)/);
  const hasInches = raw.includes('"') || raw.includes('\u2033');

  // Skip cells with no parseable numeric content
  if (!rangeMatch && !valueMatch) return null;

  return {
    label: headers[i] ?? `measurement_${i}`,
    rawLabel: headers[i],
    rawValue: raw,
    ...(rangeMatch
      ? { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]) }
      : { value: parseFloat(valueMatch[1]) }),
    unit: hasInches ? 'in' : 'cm',
  };
}).filter((r): r is RawMeasurementRow => r !== null);
```

## Info

### IN-01: Unused `showNewProfile` state in ProfileSelector

**File:** `apps/extension/entrypoints/sidepanel/components/ProfileSelector.tsx:31`
**Issue:** `const [showNewProfile, setShowNewProfile] = useState(false)` — `showNewProfile` is set to `true` on line 45 but never read anywhere. This is dead state that adds unnecessary re-renders.
**Fix:** Remove the unused state variable, or use it to conditionally render inline form UI if that was the original intent.

### IN-02: Headers type assertion in api-client could fail with non-plain-object headers

**File:** `packages/api-client/src/client.ts:42`
**Issue:** `...(init?.headers as Record<string, string> | undefined)` casts `HeadersInit` (which can be a `Headers` instance, `[string, string][]`, or `Record<string, string>`) to `Record<string, string>`. Spreading a `Headers` instance or array of tuples into an object does not produce the expected key-value pairs. All current callers pass plain objects, so this is not a runtime bug today, but it's a type-safety gap.
**Fix:** Normalize headers before spreading:
```typescript
function normalizeHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    return Object.fromEntries(headers.entries());
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return headers as Record<string, string>;
}
```

### IN-03: Web auth page shows generic error for all login/register failures

**File:** `apps/web/app/auth/page.tsx:30-31,42-43`
**Issue:** Both `onError` handlers display the same generic message regardless of the API error code. The extension's `AuthToggle.tsx` correctly differentiates `INVALID_CREDENTIALS` and `EMAIL_TAKEN` with specific messages. The web app should do the same for consistent UX.
**Fix:**
```typescript
onError: (err: ApiError) => {
  if (err.code === 'INVALID_CREDENTIALS') {
    setError('Invalid email or password. Please try again.');
  } else if (err.code === 'EMAIL_TAKEN') {
    setError('An account with this email already exists.');
  } else {
    setError('Something went wrong. Please check your connection and try again.');
  }
},
```

### IN-04: Race condition — `fallbackBaseUrl` used before async load completes

**File:** `apps/extension/entrypoints/sidepanel/App.tsx:116,125,228`
**Issue:** `fallbackBaseUrl` is initialized to `'http://localhost:3000'` and asynchronously updated from `getApiBaseUrl()` on line 125. On the first render, the `AuthToggle` receives a fallback apiClient using the default URL (line 228). If the user has configured a custom API URL, the initial `AuthToggle` client points to the wrong server. The issue self-corrects after the async load completes and triggers a re-render, but the first interaction attempt could hit the wrong endpoint.
**Fix:** Defer rendering the `AuthToggle` until `fallbackBaseUrl` is loaded, or initialize `apiClientRef` synchronously with the default and update it when the real URL loads.

---

_Reviewed: 2026-08-18T12:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
