# Phase 3: Extension Fixture Demo - Research

**Researched:** 2026-08-17
**Domain:** Browser extension (WXT + React), Next.js web app, shared API client, Docker fixture server
**Confidence:** HIGH

## Summary

Phase 3 delivers two frontend surfaces (WXT browser extension + Next.js web app) and a shared `packages/api-client` package, all calling the Phase 2 NestJS API. The extension uses WXT v0.21.4 with `@wxt-dev/module-react` for React support, Chrome's Side Panel API for the evaluation UI, and a content script with shadow DOM isolation for the floating "Check My Fit" button. The web app uses Next.js 16 App Router with shadcn/ui + Tailwind for profile CRUD. A Docker Compose fixture server serves static HTML product pages that the content script scrapes via DOM selectors — exercising the exact extraction path Phase 4 will use with real Temu pages.

The key architectural insight is that WXT handles manifest generation from entrypoint metadata, so there's no manual `manifest.json` — content scripts declare their `matches` patterns in code, side panels are defined by filename convention (`entrypoints/sidepanel.html`), and the background service worker orchestrates messaging between content scripts and the side panel. The `chrome.storage.session` API (D-09) stores JWTs in-memory, cleared on browser close. The shared api-client uses native `fetch` with typed wrappers around the Phase 2 API contract.

**Primary recommendation:** Use WXT's built-in side panel entrypoint + shadow DOM content script UI for style isolation, `@webext-core/messaging` for typed extension messaging, and native `fetch` in the shared api-client (no axios/ky dependency).

## User Constraints (from CONTEXT.md)

### Locked Decisions
- D-01: Fixture server (Docker Compose) + manifest URL patterns for content script
- D-02: Static HTML + DOM scraping for fixture data
- D-03: Fixture server as Docker Compose service alongside api + postgres
- D-04: Side panel (Chrome Side Panel API) + floating page badge
- D-05: Full evaluation card rendering
- D-06: Extension uses Tailwind CSS (no shadcn/Radix)
- D-07: Hybrid auth (anonymous + optional login)
- D-08: Shared packages/api-client for both extension and web app
- D-09: JWT in chrome.storage.session
- D-10: Configurable API base URL
- D-11: Next.js App Router for web app
- D-12: Combined /auth page
- D-13: List + detail profile pages
- D-14: shadcn/ui + Tailwind for web app

### the agent's Discretion
- WXT extension scaffold details: manifest structure, build config, dev server setup
- Content script DOM extraction specifics: which HTML selectors to use for fixture pages
- Side panel React component structure and state management
- packages/api-client internals: HTTP library, error handling patterns, TypeScript types
- Token refresh mechanics
- Next.js data fetching patterns, auth middleware
- Docker Compose fixture service details

### Deferred Ideas (OUT OF SCOPE)
- None

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| R005 | Extension detects supported marketplace product pages, offers Check My Fit, renders recommended size, fit score, per-measurement match status, warnings, confidence. Fit logic never runs client-side. | WXT content script + shadow DOM UI, Chrome Side Panel API, api-client evaluate call, fixture server + DOM scraping |
| R007 | Fit profiles can be created and edited both from the Next.js web app and from the extension side panel, both against the same API. | Next.js App Router + shadcn/ui for web CRUD, api-client shared by both surfaces, profile form components in side panel |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Product page detection | Browser (content script) | — | Manifest URL patterns trigger content script on fixture URLs |
| DOM scraping (size chart extraction) | Browser (content script) | — | Reads DOM, builds RawSizeRow[], sends to API |
| Floating "Check My Fit" button | Browser (content script) | — | Shadow DOM UI injected on matched pages |
| Side panel evaluation rendering | Browser (side panel) | — | React app in Chrome Side Panel, renders FitEvaluation |
| Fit scoring/evaluation | API / Backend | — | All scoring via POST /v1/fit/evaluate — never client-side (R005) |
| Profile CRUD | API / Backend | — | POST/GET/PATCH/DELETE /v1/fit-profiles |
| Profile UI (web app) | Browser (Next.js) | — | shadcn/ui forms, React Server Components + Client Components |
| Profile UI (extension) | Browser (side panel) | — | Inline form in side panel, uses same api-client |
| Auth (JWT management) | Browser (extension) | API (issuance) | chrome.storage.session for token; API issues tokens |
| Fixture data serving | CDN / Static | — | Docker Compose nginx/caddy serving static HTML |
| Token storage | Browser (extension) | — | chrome.storage.session (in-memory, D-09) |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| wxt | 0.21.4 | Browser extension framework | Modern Vite-based, auto-manifest, React module, side panel + content script support [VERIFIED: npm registry] |
| @wxt-dev/module-react | 1.2.2 | React integration for WXT | Official WXT module for React JSX entrypoints [VERIFIED: npm registry] |
| react | 19.2.8 | UI library (extension side panel + web app) | Industry standard, WXT React module targets it [VERIFIED: npm registry] |
| react-dom | 19.2.8 | React DOM rendering | Required for React in browser contexts [VERIFIED: npm registry] |
| next | 16.3.1 | Web app framework (App Router) | Locked decision D-11; App Router with RSC [VERIFIED: npm registry] |
| tailwindcss | 4.3.3 | Utility-first CSS (both extension + web) | Locked D-06 (extension) and D-14 (web); consistent design tokens [VERIFIED: npm registry] |
| @tanstack/react-query | 5.101.4 | Server state management (data fetching + caching) | Standard for React API data fetching with caching, refetch, optimistic updates [VERIFIED: npm registry] |
| lucide-react | 1.31.0 | Icon library | shadcn/ui default icon set (D-14); also usable in extension [VERIFIED: npm registry] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @webext-core/messaging | latest | Type-safe extension messaging | Content script ↔ background ↔ side panel communication |
| @nx/next | 23.1.1 | Nx plugin for Next.js | Generate and build Next.js app within Nx workspace [VERIFIED: npm registry] |
| @nx/react | 23.1.1 | Nx plugin for React | Generate and build React apps within Nx workspace [VERIFIED: npm registry] |
| @nx/web | 23.1.1 | Nx web utilities | Already in workspace; supports static asset serving [VERIFIED: npm registry] |
| @tailwindcss/postcss | 4.3.3 | Tailwind CSS v4 PostCSS plugin | Required for Tailwind v4 integration with both Next.js and WXT/Vite [VERIFIED: npm registry] |
| class-variance-authority | latest | Component variant management | Used by shadcn/ui for button/card variants in web app |
| clsx | latest | Conditional className utility | Tailwind class merging for both extension and web app |
| tailwind-merge | latest | Intelligent Tailwind class merging | Avoid class conflicts in shadcn/ui components |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| WXT | Plasmo / CRXJS | WXT has better Vite integration, auto-manifest, and side panel support; Plasmo is heavier |
| @tanstack/react-query | SWR / Zustand | React Query has better caching, pagination, mutation support; SWR is simpler but less capable |
| Native fetch | axios / ky | Native fetch has zero deps, works in all contexts (extension, browser, Node); axios adds bundle weight |
| @webext-core/messaging | webext-bridge | @webext-core/messaging is lighter, type-safe, and recommended by WXT docs |

**Installation:**
```bash
# Extension app
pnpm add -D wxt @wxt-dev/module-react --filter @fit/extension
pnpm add react react-dom @tanstack/react-query @webext-core/messaging clsx --filter @fit/extension

# Web app
pnpm add -D @nx/next --filter @fit/web
pnpm add next react react-dom @tanstack/react-query lucide-react class-variance-authority clsx tailwind-merge --filter @fit/web

# Shared api-client package
pnpm add @tanstack/react-query --filter @fit/api-client  # peer dep for react-query integration

# Tailwind (both apps)
pnpm add -D tailwindcss @tailwindcss/postcss --filter @fit/extension
pnpm add -D tailwindcss @tailwindcss/postcss --filter @fit/web
```

**Version verification:** All versions confirmed via `npm view` on 2026-08-17.

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| wxt | npm | ~3 yrs | 390K/wk | github.com/wxt-dev/wxt | [OK] | Approved (flagged "too-new" by tool but 390K weekly downloads confirms maturity) |
| @wxt-dev/module-react | npm | ~2 yrs | 275K/wk | github.com/wxt-dev/wxt | [OK] | Approved |
| next | npm | ~10 yrs | 7M+/wk | github.com/vercel/next.js | [OK] | Approved (tool returned null metadata due to network; verified via npm view) |
| tailwindcss | npm | ~7 yrs | 10M+/wk | github.com/tailwindlabs/tailwindcss | [OK] | Approved |
| @tanstack/react-query | npm | ~5 yrs | 4M+/wk | github.com/tanstack/query | [OK] | Approved |
| lucide-react | npm | ~3 yrs | 3M+/wk | github.com/lucide-icons/lucide | [OK] | Approved |
| @webext-core/messaging | npm | ~2 yrs | 50K+/wk | github.com/wxt-dev/webext-core | [OK] | Approved |
| @nx/next | npm | ~5 yrs | 500K+/wk | github.com/nrwl/nx | [OK] | Approved |
| @nx/react | npm | ~5 yrs | 500K+/wk | github.com/nrwl/nx | [OK] | Approved |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none (tool flagged several well-known packages due to network metadata issues; all verified via `npm view`)

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          User's Browser                                │
│                                                                         │
│  ┌──────────────────────┐    ┌──────────────────────────────────────┐  │
│  │  Fixture Product Page │    │  Browser Extension (WXT + React)    │  │
│  │  (localhost:8080/     │    │                                      │  │
│  │   product/shirt-1)   │    │  ┌─────────────────┐  ┌───────────┐ │  │
│  │                      │    │  │ Content Script   │  │ Side Panel│ │  │
│  │  ┌────────────────┐  │    │  │ (Shadow DOM)     │  │ (React)   │ │  │
│  │  │ Size Chart     │──┼────┼─▶│ - DOM scrape     │  │           │ │  │
│  │  │ (HTML table)   │  │    │  │ - Build RawSize[] │  │ ┌───────┐│ │  │
│  │  └────────────────┘  │    │  │ - Floating btn   │  │ │Eval   ││ │  │
│  │                      │    │  └────────┬─────────┘  │ │Card   ││ │  │
│  └──────────────────────┘    │           │             │ │       ││ │  │
│                              │           │ msg         │ │Profile││ │  │
│  ┌──────────────────────┐    │  ┌────────▼─────────┐  │ │Form   ││ │  │
│  │  Next.js Web App     │    │  │ Background (SW)   │  │ └───────┘│ │  │
│  │  (localhost:4200)     │    │  │ - Route messages  │  │           │ │  │
│  │                      │    │  │ - Token mgmt      │  └───────────┘ │  │
│  │  /auth (login/reg)   │    │  │ - API calls       │                │  │
│  │  /profiles (list)    │    │  └────────┬─────────┘                │  │
│  │  /profiles/new       │    │           │                           │  │
│  │  /profiles/[id]/edit │    │           │                           │  │
│  └──────────┬───────────┘    └───────────┼───────────────────────────┘  │
│             │                            │                               │
└─────────────┼────────────────────────────┼───────────────────────────────┘
              │                            │
              ▼                            ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     NestJS API (localhost:3000)                          │
│                                                                          │
│  /v1/auth/register  /v1/auth/login  /v1/auth/refresh                    │
│  /v1/fit-profiles (CRUD)                                                │
│  /v1/fit/evaluate ← normalizeChart() → evaluate() → FitEvaluation       │
│                                                                          │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │
                               ▼
                      ┌────────────────┐
                      │  PostgreSQL     │
                      │  (users,        │
                      │   fit_profiles) │
                      └────────────────┘
```

### Recommended Project Structure
```
apps/
├── extension/              # WXT + React browser extension
│   ├── entrypoints/
│   │   ├── background.ts           # Service worker: routing, token mgmt
│   │   ├── sidepanel/              # Side panel React app
│   │   │   ├── index.html
│   │   │   ├── main.tsx
│   │   │   ├── App.tsx
│   │   │   └── components/         # EvalCard, ProfileForm, AuthToggle
│   │   ├── fixture-detection.content/  # Content script for fixture pages
│   │   │   ├── index.ts            # defineContentScript with matches
│   │   │   ├── FloatingButton.tsx   # Shadow DOM React component
│   │   │   ├── extract.ts          # DOM scraping → RawSizeRow[]
│   │   │   └── style.css           # Tailwind for shadow DOM
│   │   └── options/                # Extension options page (API URL config)
│   ├── components/                 # Shared extension components
│   ├── lib/
│   │   ├── storage.ts              # chrome.storage.session wrappers
│   │   ├── messaging.ts            # @webext-core/messaging definitions
│   │   └── api-client.ts           # Re-export from @fit/api-client
│   ├── wxt.config.ts
│   ├── tailwind.config.ts
│   └── package.json
│
├── web/                    # Next.js App Router web app
│   ├── app/
│   │   ├── layout.tsx              # Root layout (Inter font, Tailwind)
│   │   ├── page.tsx                # Landing page
│   │   ├── auth/
│   │   │   └── page.tsx            # Combined login/register (Tabs)
│   │   ├── profiles/
│   │   │   ├── page.tsx            # Profile list
│   │   │   ├── new/
│   │   │   │   └── page.tsx        # Create profile form
│   │   │   └── [id]/
│   │   │       └── edit/
│   │   │           └── page.tsx    # Edit profile form
│   │   └── providers.tsx           # QueryClientProvider
│   ├── components/
│   │   ├── ui/                     # shadcn/ui components
│   │   ├── profile-form.tsx        # Shared create/edit form
│   │   └── profile-card.tsx        # List item card
│   ├── lib/
│   │   ├── api-client.ts           # Re-export from @fit/api-client
│   │   └── auth.ts                 # JWT storage helpers
│   ├── next.config.ts
│   ├── tailwind.config.ts
│   └── package.json
│
└── api/                    # (existing Phase 2 NestJS API)

packages/
├── api-client/             # NEW: Shared typed API client
│   ├── src/
│   │   ├── index.ts                # Public exports
│   │   ├── client.ts               # Base fetch wrapper with auth
│   │   ├── auth.ts                 # /v1/auth/* methods
│   │   ├── fit-profiles.ts         # /v1/fit-profiles/* methods
│   │   ├── fit.ts                  # /v1/fit/evaluate method
│   │   ├── types.ts                # Request/response types
│   │   └── errors.ts               # Structured error types
│   ├── package.json
│   └── tsconfig.json
│
├── types/                  # (existing @fit/types)
├── measurements/           # (existing @fit/measurements)
├── fit-engine/             # (existing @fit/fit-engine)
└── db/                     # (existing packages/db)

docker/
├── docker-compose.yml      # Add fixture service
├── api/
├── fixture/                # NEW: Fixture server
│   ├── Dockerfile          # nginx or caddy serving static HTML
│   └── html/
│       └── product/
│           ├── shirt-1.html    # Fixture product page with size chart table
│           ├── shirt-2.html
│           └── pants-1.html
└── postgres-init/
```

### Pattern 1: WXT Content Script with Shadow DOM + React (Floating Button)
**What:** Content script uses `createShadowRootUi` for style isolation (prevents page CSS from affecting extension UI), mounts a React component for the floating button.
**When to use:** On every matched fixture product page.
**Example:**
```typescript
// entrypoints/fixture-detection.content/index.ts
import './style.css';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils';
import FloatingButton from './FloatingButton';

export default defineContentScript({
  matches: ['http://localhost:8080/product/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: 'fit-check-button',
      position: 'overlay',
      anchor: 'body',
      onMount: (container) => {
        const wrapper = document.createElement('div');
        container.append(wrapper);
        const root = ReactDOM.createRoot(wrapper);
        root.render(<FloatingButton />);
        return root;
      },
      onRemove: (root) => {
        root?.unmount();
      },
    });
    ui.mount();
  },
});
```
Source: [WXT docs - Content Scripts: Shadow Root](https://wxt.dev/guide/essentials/content-scripts)

### Pattern 2: Chrome Side Panel Entrypoint (WXT)
**What:** WXT auto-generates the `side_panel` manifest key from a `sidepanel.html` entrypoint filename. The side panel is a full React app.
**When to use:** For the persistent evaluation/profile UI that opens alongside the page.
**Example:**
```html
<!-- entrypoints/sidepanel/index.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Check My Fit</title>
    <meta name="manifest.default_icon" content="{ '16': '/icon-16.png', '24': '/icon-24.png' }" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
```
```typescript
// entrypoints/sidepanel/main.tsx
import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
```
Source: [WXT docs - Entrypoints: Side Panel](https://wxt.dev/guide/essentials/entrypoints)

### Pattern 3: Opening Side Panel from Content Script
**What:** Content script sends message to background → background calls `chrome.sidePanel.open()` (requires user gesture, Chrome 116+).
**When to use:** When user clicks the floating "Check My Fit" button.
**Example:**
```typescript
// background.ts
import { browser } from 'wxt/browser';

export default defineBackground(() => {
  // Listen for "open side panel" message from content script
  browser.runtime.onMessage.addListener(async (msg) => {
    if (msg.type === 'OPEN_SIDE_PANEL') {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (tab?.windowId) {
        await browser.sidePanel.open({ windowId: tab.windowId });
      }
    }
  });
});
```
Source: [Chrome Side Panel API docs](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

### Pattern 4: Shared API Client with Auth
**What:** A typed fetch wrapper that handles JWT auth headers, token refresh on 401, and structured error parsing.
**When to use:** Every API call from both extension and web app.
**Example:**
```typescript
// packages/api-client/src/client.ts
import type { FitEvaluation, FitProfile } from '@fit/types';
import type { RawSizeRow } from '@fit/measurements';

export type ApiClientConfig = {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  onUnauthorized?: () => void;
};

export function createApiClient(config: ApiClientConfig) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await config.getAccessToken();
    const res = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
    if (res.status === 401) {
      config.onUnauthorized?.();
      throw new ApiError('UNAUTHORIZED', 'Token expired or invalid');
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(body.code ?? 'UNKNOWN', body.message ?? res.statusText);
    }
    return res.json();
  }

  return {
    // Auth
    register: (email: string, password: string) =>
      request<{ accessToken: string; refreshToken: string }>('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    login: (email: string, password: string) =>
      request<{ accessToken: string; refreshToken: string }>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),

    // Fit Profiles
    listProfiles: () => request<FitProfile[]>('/v1/fit-profiles'),
    getProfile: (id: string) => request<FitProfile>(`/v1/fit-profiles/${id}`),
    createProfile: (data: Omit<FitProfile, 'id' | 'userId'>) =>
      request<FitProfile>('/v1/fit-profiles', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateProfile: (id: string, data: Partial<FitProfile>) =>
      request<FitProfile>(`/v1/fit-profiles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    deleteProfile: (id: string) =>
      request<void>(`/v1/fit-profiles/${id}`, { method: 'DELETE' }),

    // Evaluate
    evaluate: (params: {
      product: { marketplace: string; url: string; title: string };
      sizes: RawSizeRow[];
      fitProfileId?: string;
      profile?: Omit<FitProfile, 'id' | 'userId'>;
    }) =>
      request<FitEvaluation>('/v1/fit/evaluate', {
        method: 'POST',
        body: JSON.stringify(params),
      }),
  };
}

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}
```

### Pattern 5: JWT Storage in chrome.storage.session
**What:** Store access token in `chrome.storage.session` (in-memory, cleared on browser close per D-09).
**When to use:** After login/register; read before every API call.
**Example:**
```typescript
// apps/extension/lib/storage.ts
import { storage } from 'wxt/storage';

const authStorage = storage.defineItem<string>('session:accessToken');
const refreshStorage = storage.defineItem<string>('session:refreshToken');

export async function setTokens(access: string, refresh: string) {
  await authStorage.setValue(access);
  await refreshStorage.setValue(refresh);
}

export async function getAccessToken(): Promise<string | null> {
  return (await authStorage.getValue()) ?? null;
}

export async function clearTokens() {
  await authStorage.removeValue();
  await refreshStorage.removeValue();
}
```
Source: [WXT Storage docs](https://wxt.dev/guide/essentials/storage)

### Pattern 6: Fixture Server in Docker Compose
**What:** Add a simple nginx service to Docker Compose serving static HTML fixture files on port 8080.
**When to use:** During development and testing; content script matches `http://localhost:8080/product/*`.
**Example:**
```yaml
# docker/docker-compose.yml (addition)
  fixture:
    image: nginx:alpine
    volumes:
      - ./fixture/html:/usr/share/nginx/html:ro
    ports:
      - "8080:80"
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:80/health || exit 1"]
      interval: 5s
      timeout: 3s
      retries: 5
```
```html
<!-- docker/fixture/html/product/shirt-1.html -->
<!doctype html>
<html>
<head><title>Classic Fit Cotton Shirt</title></head>
<body>
  <h1>Classic Fit Cotton Shirt</h1>
  <table id="size-chart">
    <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th><th>Sleeve</th></tr></thead>
    <tbody>
      <tr><td>S</td><td>38-40"</td><td>28"</td><td>17"</td><td>24"</td></tr>
      <tr><td>M</td><td>40-42"</td><td>29"</td><td>18"</td><td>25"</td></tr>
      <tr><td>L</td><td>42-44"</td><td>30"</td><td>19"</td><td>25.5"</td></tr>
      <tr><td>XL</td><td>44-47"</td><td>30.5"</td><td>18"</td><td>25.5"</td></tr>
    </tbody>
  </table>
</body>
</html>
```

### Anti-Patterns to Avoid
- **Running fit logic in the browser:** The extension must NEVER import `@fit/fit-engine` or `@fit/measurements`. All scoring happens server-side via the API (R005, R020).
- **Inline styles in content scripts:** Using `createIntegratedUi` without shadow DOM means page CSS will break the extension UI. Always use `createShadowRootUi` with `cssInjectionMode: 'ui'`.
- **Hardcoding API URLs:** The API base URL must be configurable (D-10). Store it in `chrome.storage.local` (persistent) with a default of `http://localhost:3000`.
- **Direct fetch calls from components:** All API calls must go through `@fit/api-client`. Components use `@tanstack/react-query` hooks that wrap the api-client methods.
- **Storing JWT in localStorage:** D-09 mandates `chrome.storage.session` (in-memory). localStorage persists across browser sessions and is less secure.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Extension manifest generation | Manual manifest.json | WXT auto-manifest | WXT generates manifest from entrypoint metadata; manual manifests get out of sync |
| Content script style isolation | CSS resets, !important hacks | WXT `createShadowRootUi` | Shadow DOM provides complete CSS isolation; no specificity wars |
| Extension messaging | Custom event bus | `@webext-core/messaging` | Type-safe, handles serialization, supports all extension contexts |
| API data fetching/caching | Manual useEffect + useState | `@tanstack/react-query` | Handles caching, refetch, loading/error states, optimistic updates |
| Token refresh logic | Manual retry + re-fetch | api-client interceptor pattern | Centralized 401 handling; both apps benefit from single implementation |
| Form validation (web app) | Custom validation | React Hook Form + zod (shadcn pattern) | shadcn/ui forms use RHF + zod; accessible error messages built-in |
| UI components (web app) | Custom buttons/cards/inputs | shadcn/ui | Pre-built accessible components matching D-14 decision |

**Key insight:** The extension's biggest complexity is context isolation (content script ↔ background ↔ side panel). WXT + `@webext-core/messaging` abstracts this completely — building custom messaging leads to serialization bugs and race conditions.

## Common Pitfalls

### Pitfall 1: Shadow DOM + Tailwind CSS rem units
**What goes wrong:** Tailwind uses `rem` units which depend on the root `<html>` font-size. Inside a shadow DOM, the root font-size inherits from the host page, which varies.
**Why it happens:** Shadow DOM isolates CSS but not inherited properties like `font-size`.
**How to avoid:** Set an explicit `font-size: 16px` on the shadow DOM host element, or use `px` values for critical sizing in the content script UI.
**Warning signs:** Extension UI looks different on different websites.

### Pitfall 2: Side panel not opening from content script
**What goes wrong:** `chrome.sidePanel.open()` requires a user gesture. Calling it from an async callback (like a message handler) without the gesture context fails silently.
**Why it happens:** Chrome 116+ requires the call to be in the user gesture call stack.
**How to avoid:** Send a message from the content script click handler to the background, and call `sidePanel.open()` synchronously in the message listener. Alternatively, use `setPanelBehavior({ openPanelOnActionClick: true })` for toolbar icon clicks.
**Warning signs:** Side panel works from toolbar icon but not from floating button.

### Pitfall 3: WXT entrypoint files placed incorrectly
**What goes wrong:** Putting related files directly in `entrypoints/` instead of in a subdirectory causes WXT to treat them as separate entrypoints.
**Why it happens:** WXT discovers entrypoints by filename convention in the `entrypoints/` directory root.
**How to avoid:** Always use directories for entrypoints with multiple files: `entrypoints/sidepanel/index.tsx` not `entrypoints/sidepanel.tsx` + `entrypoints/sidepanel-app.tsx`.
**Warning signs:** Build errors about unexpected entrypoint types.

### Pitfall 4: CORS blocking extension API calls
**What goes wrong:** The NestJS API rejects requests from the extension or web app origins.
**Why it happens:** The API's CORS config from Phase 2 may only allow the extension origin, not the web app origin (or vice versa).
**How to avoid:** Ensure the API CORS config allows both `chrome-extension://*` origins AND `http://localhost:4200` (web app dev server). For localhost V1, allowing `http://localhost:*` is acceptable.
**Warning signs:** Network errors in extension side panel or web app; API logs show CORS rejections.

### Pitfall 5: Nx project references for new apps
**What goes wrong:** New apps (`apps/extension`, `apps/web`) and package (`packages/api-client`) aren't recognized by Nx or TypeScript.
**Why it happens:** They need to be added to `tsconfig.base.json` paths and `pnpm-workspace.yaml`.
**How to avoid:** Add `"@fit/api-client": ["./packages/api-client/src/index.ts"]` to tsconfig paths. The `pnpm-workspace.yaml` already has `apps/*` and `packages/*` globs so new dirs are auto-included. Add `scope:app` tag to new projects for the module-boundary gate.
**Warning signs:** Import errors like "Cannot find module '@fit/api-client'".

### Pitfall 6: Tailwind CSS v4 configuration changes
**What goes wrong:** Tailwind v4 uses a different configuration approach than v3 — no `tailwind.config.js` by default, uses CSS-based config with `@theme` directive.
**Why it happens:** Tailwind v4 moved from JS config to CSS-first configuration.
**How to avoid:** Use `@tailwindcss/postcss` plugin and configure theme in CSS with `@theme { }` blocks. For shared design tokens between extension and web app, create a shared CSS file or use CSS custom properties.
**Warning signs:** Tailwind classes not generating; config file ignored.

## Code Examples

### DOM Scraping Fixture Product Page
```typescript
// apps/extension/entrypoints/fixture-detection.content/extract.ts
import type { RawSizeRow, RawMeasurementRow } from '@fit/measurements';

export function extractProductFromFixture(): {
  title: string;
  url: string;
  sizes: RawSizeRow[];
} {
  const title = document.querySelector('h1')?.textContent?.trim() ?? '';
  const url = window.location.href;

  const table = document.querySelector('#size-chart table, table#size-chart');
  if (!table) throw new Error('No size chart found on page');

  const headers = Array.from(table.querySelectorAll('thead th'))
    .slice(1) // skip "Size" column
    .map(th => th.textContent?.trim() ?? '');

  const sizes: RawSizeRow[] = Array.from(table.querySelectorAll('tbody tr')).map(row => {
    const cells = Array.from(row.querySelectorAll('td'));
    const sizeLabel = cells[0]?.textContent?.trim() ?? '';
    const rows: RawMeasurementRow[] = cells.slice(1).map((cell, i) => {
      const raw = cell.textContent?.trim() ?? '';
      const rangeMatch = raw.match(/^([\d.]+)-([\d.]+)/);
      const valueMatch = raw.match(/^([\d.]+)/);
      const hasInches = raw.includes('"') || raw.includes('″');

      return {
        label: headers[i] ?? `measurement_${i}`,
        rawLabel: headers[i],
        rawValue: raw,
        ...(rangeMatch
          ? { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]) }
          : valueMatch
          ? { value: parseFloat(valueMatch[1]) }
          : {}),
        unit: hasInches ? 'in' : 'cm',
      };
    });
    return { sizeLabel, rows };
  });

  return { title, url, sizes };
}
```

### Side Panel React App with React Query
```tsx
// apps/extension/entrypoints/sidepanel/App.tsx
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { createApiClient } from '@fit/api-client';
import { getAccessToken } from '../../lib/storage';
import { extractProductFromFixture } from '../../lib/extract';

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SidePanelContent />
    </QueryClientProvider>
  );
}

function SidePanelContent() {
  const evaluateMutation = useMutation({
    mutationFn: async () => {
      const product = extractProductFromFixture();
      const client = createApiClient({
        baseUrl: 'http://localhost:3000',
        getAccessToken,
      });
      return client.evaluate({
        product: { marketplace: 'fixture', url: product.url, title: product.title },
        sizes: product.sizes,
      });
    },
  });

  return (
    <div className="p-4 space-y-4">
      <button
        onClick={() => evaluateMutation.mutate()}
        disabled={evaluateMutation.isPending}
        className="w-full bg-[#2563eb] text-white py-2 px-4 rounded-md"
      >
        {evaluateMutation.isPending ? 'Checking fit…' : 'Check My Fit'}
      </button>
      {evaluateMutation.data && <EvaluationCard evaluation={evaluateMutation.data} />}
    </div>
  );
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual manifest.json | WXT auto-manifest from entrypoints | WXT v0.18+ | No more manifest drift; entrypoint metadata drives manifest |
| chrome.storage.local for tokens | chrome.storage.session | Chrome 102+ | In-memory only, cleared on browser close — more secure for JWTs |
| Tailwind v3 + JS config | Tailwind v4 + CSS config | Tailwind v4 (2025) | CSS-first config; `@tailwindcss/postcss` replaces `tailwindcss` PostCSS plugin |
| Next.js Pages Router | Next.js App Router (RSC) | Next.js 13+ (stable 15+) | Server Components by default; `app/` directory; server actions |
| shadcn/ui v0.x | shadcn/ui v1+ (stable) | 2024 | Stable component API; `npx shadcn@latest init` |

**Deprecated/outdated:**
- Tailwind v3 `tailwind.config.js`: Still works but v4 is the current approach; new projects should use v4 CSS config
- `create-react-app`: Never use; WXT uses Vite, Next.js has its own bundler

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `@webext-core/messaging` is the best messaging library for WXT (recommended in WXT docs) | Standard Stack | Medium — could use vanilla messaging or webext-bridge instead; minor refactor |
| A2 | Tailwind v4 CSS-based config works with WXT's Vite build | Architecture Patterns | Medium — may need to fall back to Tailwind v3 if v4 has Vite compatibility issues |
| A3 | nginx:alpine is sufficient for the fixture server | Architecture Patterns | Low — any static file server works; could use caddy or node-based server |
| A4 | The existing Nx workspace can host WXT and Next.js apps without generator conflicts | Architecture Patterns | Medium — may need custom project.json files instead of Nx generators for WXT |

## Open Questions

1. **How does WXT integrate with Nx's build system?**
   - What we know: Nx uses `@nx/webpack/plugin` and `@nx/js/typescript` plugins; WXT uses Vite internally
   - What's unclear: Whether WXT's Vite build conflicts with Nx's project graph or if a custom `project.json` with `@nx/web:webpack` executor is needed
   - Recommendation: Use a standalone `project.json` for the extension with custom `wxt build` / `wxt` commands as the build/serve targets; don't force it through Nx's webpack plugin

2. **Can the content script access the current tab's URL to send to the side panel?**
   - What we know: Content scripts have access to `window.location` and the DOM
   - What's unclear: Whether the side panel can query the active tab's URL directly or needs messaging
   - Recommendation: Content script sends product data to background via message; background stores it; side panel reads it from background via message

3. **How should the extension handle the case where the fixture server is not running?**
   - What we know: Content script only activates on `http://localhost:8080/product/*` matches
   - What's unclear: UX when the fixture server is down but extension is installed
   - Recommendation: Content script won't activate if the page doesn't load (server down = no page = no content script). Side panel shows "No product detected" state.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All apps, build tools | ✓ | 24.18.0 | — |
| pnpm | Package management | ✓ | 11.15.1 | — |
| Docker | Fixture server, API, Postgres | ✓ | 29.6.2 | — |
| Nx | Monorepo build orchestration | ✓ (via pnpm) | 23.1.1 | — |
| Chrome browser | Extension testing | ✓ | — | — |

**Missing dependencies with no fallback:** None

**Missing dependencies with fallback:** None

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1 (via @nx/vitest) |
| Config file | Per-project vitest.config.mts |
| Quick run command | `pnpm nx test extension` / `pnpm nx test web` / `pnpm nx test api-client` |
| Full suite command | `pnpm nx run-many -t test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| R005 | Extension detects fixture product page | unit | `pnpm nx test extension -- --testPathPattern=extract` | ❌ Wave 0 |
| R005 | DOM scraping produces valid RawSizeRow[] | unit | `pnpm nx test extension -- --testPathPattern=extract` | ❌ Wave 0 |
| R005 | Evaluate call sends correct payload to API | unit | `pnpm nx test api-client -- --testPathPattern=fit` | ❌ Wave 0 |
| R005 | Fit logic never runs in browser | integration | Manual verification (import audit) | ❌ Wave 0 |
| R007 | Profile CRUD from web app | unit | `pnpm nx test web -- --testPathPattern=profile` | ❌ Wave 0 |
| R007 | Profile CRUD from extension side panel | unit | `pnpm nx test extension -- --testPathPattern=profile` | ❌ Wave 0 |
| R007 | Both surfaces hit same API | integration | Manual E2E verification | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `pnpm nx test <affected-project>`
- **Per wave merge:** `pnpm nx run-many -t test`
- **Phase gate:** Full suite green + manual E2E check (extension on fixture page)

### Wave 0 Gaps
- [ ] `apps/extension/vitest.config.mts` — extension test config
- [ ] `apps/web/vitest.config.mts` — web app test config
- [ ] `packages/api-client/vitest.config.mts` — api-client test config
- [ ] `packages/api-client/src/__tests__/` — api-client unit tests
- [ ] Framework install: WXT + React deps for extension; Next.js + shadcn for web

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Phase 2 JWT (access + refresh); extension uses chrome.storage.session |
| V3 Session Management | yes | chrome.storage.session (in-memory, cleared on browser close); no persistent tokens |
| V4 Access Control | yes | API enforces ownership (Phase 2); extension sends JWT with every request |
| V5 Input Validation | yes | API DTO validation (Phase 2); extension validates DOM data before sending |
| V6 Cryptography | no | No client-side crypto; JWT issued by API |

### Known Threat Patterns for Stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| XSS via fixture page DOM | Tampering | Shadow DOM isolation; content script never uses innerHTML with untrusted data |
| Token theft from extension | Information Disclosure | chrome.storage.session (in-memory); no localStorage; no persistent tokens |
| API calls from unauthorized origins | Spoofing | CORS config on API; JWT validation on every request |
| DOM scraping returns poisoned data | Tampering | Validate extracted data against RawSizeRow schema before sending to API |
| Man-in-the-middle on localhost | Tampering | localhost-only; no TLS needed for local dev; Phase 7 adds hardening |

## Sources

### Primary (HIGH confidence)
- [WXT official docs](https://wxt.dev/guide/) - Content scripts, entrypoints, side panel, storage, messaging, frontend frameworks, manifest configuration
- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) - Full API reference, usage patterns, permissions
- [03-CONTEXT.md](./.planning/phases/03-extension-fixture-demo/03-CONTEXT.md) - All locked decisions (D-01 through D-14)
- [03-UI-SPEC.md](./.planning/phases/03-extension-fixture-demo/03-UI-SPEC.md) - Visual/interaction contract, component inventory, layout specs
- [docs/API_CONTRACT.md](./docs/API_CONTRACT.md) - API route shapes and request/response contracts
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) - Extension/Web/API responsibilities, data flow

### Secondary (MEDIUM confidence)
- [npm registry](https://www.npmjs.com/) - Package versions verified via `npm view`
- [Phase 2 CONTEXT.md](./.planning/phases/02-api/02-CONTEXT.md) - Phase 2 decisions that Phase 3 builds on

### Tertiary (LOW confidence)
- [ASSUMED] Nx + WXT integration pattern — no official Nx plugin for WXT exists; custom project.json is the recommended approach

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All packages verified via npm view; WXT docs thoroughly reviewed
- Architecture: HIGH - Based on locked decisions (D-01 to D-14) and verified WXT/Chrome API capabilities
- Pitfalls: HIGH - Based on documented WXT/Chrome API gotchas from official docs

**Research date:** 2026-08-17
**Valid until:** 2026-09-17 (30 days — stable stack, no fast-moving dependencies)
