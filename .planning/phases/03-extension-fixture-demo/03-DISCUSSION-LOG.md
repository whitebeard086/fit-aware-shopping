# Phase 3: Extension Fixture Demo - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-17
**Phase:** 03-Extension Fixture Demo
**Areas discussed:** Extension page detection, Extension UI & result display, Extension auth & API communication, Web app structure & profile UI

---

## Extension Page Detection

| Option | Description | Selected |
|--------|-------------|----------|
| Fixture server + URL match | Small static server serves fake product pages at known URLs; content script matches those URLs. Phase 4 swaps fixture URLs for real Temu URLs. | ✓ |
| URL pattern matching only | Content script matches specific URL patterns. Fixture data is embedded in the extension or served from a simple test page. | |
| Hardcoded fixture trigger | Check My Fit button appears on any page or a specific local HTML file. Simplest for demo but doesn't exercise detection. | |

**User's choice:** Fixture server + URL match

| Option | Description | Selected |
|--------|-------------|----------|
| Docker Compose service | Add a 'fixture' service to the existing docker-compose.yml serving static HTML at known URLs. Keeps the 'everything in Docker' pattern from Phase 2. | ✓ |
| Standalone dev script | A standalone script (e.g., pnpm dev:fixture) that serves fixture HTML on a port. Lighter weight, no Docker needed. | |
| Local HTML files | Open local HTML files directly (file:// protocol). Simplest, but content scripts have restrictions on file:// in some browsers. | |

**User's choice:** Docker Compose service

| Option | Description | Selected |
|--------|-------------|----------|
| Static HTML + DOM scraping | Static HTML files with hardcoded product data (title, size chart table). Extension content script reads the DOM. Phase 4 replaces DOM reading with Temu selectors. | ✓ |
| JSON fixture files | JSON fixture files served by the fixture server. Extension fetches JSON instead of reading DOM. Simpler but skips the DOM-reading path Phase 4 needs. | |
| HTML + JSON hybrid | Both: HTML page for realistic demo + a JSON endpoint the extension can use as fallback. More code but flexible. | |

**User's choice:** Static HTML + DOM scraping

| Option | Description | Selected |
|--------|-------------|----------|
| Manifest URL patterns | Content script declares URL patterns in manifest (matches: ['http://localhost:3001/product/*']). WXT handles this via webextension-polyfill. Standard approach. | ✓ |
| DOM marker detection | Content script runs on all pages but checks DOM for a marker (data attribute, meta tag) before activating. More flexible but runs on every page. | |

**User's choice:** Manifest URL patterns

---

## Extension UI & Result Display

| Option | Description | Selected |
|--------|-------------|----------|
| Side panel + page badge | Side panel for full result + profile editing. Content script injects a small 'Check My Fit' badge on the page that opens the panel. Best of both worlds. | ✓ |
| Inline overlay | Floating widget injected into the product page DOM with the result. Feels integrated but fragile. | |
| Popup only | Extension popup on toolbar icon click. Simplest but requires leaving page context. | |

**User's choice:** Side panel + page badge

| Option | Description | Selected |
|--------|-------------|----------|
| Full evaluation card | Recommended size (large), fit score bar, per-measurement match/partial/miss indicators, warnings, confidence badge. Maps directly to FitEvaluation fields. | ✓ |
| Minimal (size + score only) | Just the recommended size and score. Simpler, but doesn't showcase the engine's explainability. | |
| Size + expandable details | Recommended size + expandable details. Default view is clean; user clicks to see per-measurement breakdown. | |

**User's choice:** Full evaluation card

| Option | Description | Selected |
|--------|-------------|----------|
| Tailwind CSS | Tailwind CSS in the extension. Consistent with Next.js web app (which will also use Tailwind). Fast to build, utility-first. | ✓ |
| CSS Modules / plain CSS | CSS Modules or plain CSS. No build-time dependency. Lighter extension bundle. | |
| CSS-in-JS | Styled-components or Emotion. CSS-in-JS for component-scoped styles. Heavier bundle. | |

**User's choice:** Tailwind CSS

| Option | Description | Selected |
|--------|-------------|----------|
| Floating button | Small fixed-position button (e.g., bottom-right corner) with the extension logo. Clicking opens the side panel. Non-intrusive. | ✓ |
| Inline banner near product | Inline banner injected near the product title or size chart. More contextual but requires DOM knowledge. | |
| Size chart highlight | Highlight the size chart element on the page with a subtle border/glow. Clicking opens side panel. | |

**User's choice:** Floating button

---

## Extension Auth & API Communication

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid (anonymous + optional login) | Anonymous evaluation works out of the box; optional 'Sign In' in side panel for server-side profile persistence. Matches R006 dual path exactly. | ✓ |
| Anonymous-only | No auth in Phase 3. Profile stored locally in extension storage. Simplest but doesn't exercise auth. | |
| Full auth flow | Login/register required in side panel. JWT stored and sent with all API calls. Full auth from day one. | |

**User's choice:** Hybrid (anonymous + optional login)

| Option | Description | Selected |
|--------|-------------|----------|
| Shared api-client package | Shared API client package (packages/api-client) with typed methods for each endpoint. Both extension and web app import it. Ensures consistent API usage. | ✓ |
| Per-app API clients | Each app (extension, web) has its own API client code. Independent but risks divergence. | |
| Auto-generated from OpenAPI | Auto-generated client from OpenAPI/Swagger spec. Type-safe but requires spec-first workflow. | |

**User's choice:** Shared api-client package

| Option | Description | Selected |
|--------|-------------|----------|
| storage.session | Chrome storage.session (in-memory, cleared on browser close). Short-lived access token only. Simple and secure for localhost V1. | ✓ |
| storage.local (persistent) | Chrome storage.local (persistent across browser restarts). Access + refresh token stored. More complex but survives restarts. | |
| HttpOnly cookie | HttpOnly cookie set by the API. Most secure (not accessible to JS) but requires CORS + credentials config on the API. | |

**User's choice:** storage.session

| Option | Description | Selected |
|--------|-------------|----------|
| Hardcoded localhost | Hardcoded localhost:3000 (or whatever the API port is). Simple for V1; change in one place when needed. | |
| Configurable URL | Configurable via extension options page or environment variable. More flexible but extra UI/code for V1. | ✓ |
| Auto-detect from page | Auto-detect from the fixture page URL (same host, different port). Clever but fragile. | |

**User's choice:** Configurable URL

---

## Web App Structure & Profile UI

| Option | Description | Selected |
|--------|-------------|----------|
| Next.js App Router | App Router (app/ directory), React Server Components, modern Next.js pattern. Establishes patterns for future phases. | ✓ |
| Next.js Pages Router | Pages Router (pages/ directory), classic SPA-like pattern. Simpler but legacy direction. | |
| Minimal scaffold | Minimal scaffold with just enough for profile CRUD. Fastest but doesn't establish patterns. | |

**User's choice:** Next.js App Router

| Option | Description | Selected |
|--------|-------------|----------|
| Separate login/register pages | Dedicated /login and /register pages. Standard pattern; clear separation. JWT stored in browser storage after login. | |
| Combined auth page | Single /auth page with toggle between login and register. Fewer routes but slightly more complex form state. | ✓ |
| Modal-based auth | Modal/dialog-based auth (no dedicated page). Stays on the current page. Modern but more complex state management. | |

**User's choice:** Combined auth page

| Option | Description | Selected |
|--------|-------------|----------|
| List + detail pages | List view (/profiles) with cards showing profile name + garment type. Click to edit. 'New Profile' button. Standard CRUD. | ✓ |
| Dashboard with inline editing | Single-page dashboard with all profiles visible + inline editing. More complex but fewer page transitions. | |
| Wizard-style creation | Wizard-style creation (step-by-step: garment type → measurements → save). Guided but more pages/routes. | |

**User's choice:** List + detail pages

| Option | Description | Selected |
|--------|-------------|----------|
| Tailwind CSS | Tailwind CSS. Consistent with the extension (also Tailwind). Utility-first, fast to build CRUD UI. | |
| shadcn/ui + Tailwind | Pre-built accessible components (buttons, inputs, cards) on top of Tailwind. Polished look with less custom CSS. | ✓ |
| CSS Modules / plain CSS | CSS Modules or plain CSS. No Tailwind dependency. Lighter but slower to build. | |

**User's choice:** shadcn/ui + Tailwind

---

## The agent's Discretion

- WXT extension scaffold details: manifest structure, build config, dev server setup.
- Content script DOM extraction specifics: which HTML selectors to use for fixture pages.
- Side panel React component structure and state management.
- `packages/api-client` internals: HTTP library, error handling patterns, TypeScript types.
- Token refresh mechanics — keep simple for localhost V1.
- Next.js data fetching patterns (Server Components vs Client Components for profile pages), auth middleware.
- Docker Compose fixture service details (image, port, static file serving approach).

## Deferred Ideas

None — discussion stayed within phase scope.
