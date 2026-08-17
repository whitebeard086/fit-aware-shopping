# Phase 3: Extension Fixture Demo - Context

**Gathered:** 2026-08-17
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers the end-to-end "Check My Fit" loop against fixture data: a WXT + React browser extension that detects supported product pages (fixture HTML served by a Docker Compose fixture server), shows a floating "Check My Fit" button, and renders the full fit evaluation in a side panel — plus a Next.js web app for account/profile management. Both surfaces call the Phase 2 API (fit-profile CRUD + evaluate). R005 (extension detects pages, Check My Fit, renders recommendation, fit logic never client-side) and R007 (profile editing from web app and extension side panel against the same API). Real marketplace extraction is Phase 4; AI fallback is Phase 5.

</domain>

<decisions>
## Implementation Decisions

### Extension page detection
- **D-01:** Product page detection uses a **fixture server (Docker Compose service) serving static HTML** at known URLs. The content script activates via **manifest URL patterns** (`matches: ['http://localhost:<fixture-port>/product/*']`). Phase 4 swaps fixture URLs for real Temu URLs with zero detection-mechanism changes. — **Reversibility:** reversible — URL patterns are a manifest config; swapping targets is a one-line change.
- **D-02:** Fixture product data is **static HTML with size chart tables**. The content script reads product info (title, size chart) from the DOM — exercising the same DOM-reading path Phase 4 will use with real Temu pages. Phase 4 only changes the selectors, not the extraction architecture. — **Reversibility:** reversible — selectors are isolated per marketplace adapter (ADR-006).
- **D-03:** The fixture server runs as a **Docker Compose service** alongside api + postgres. Keeps the "everything in Docker" pattern from Phase 2 (R013).

### Extension UI & result display
- **D-04:** The extension uses a **side panel** (Chrome Side Panel API) for the full fit result and profile editing. The content script injects a **floating button** (fixed-position, bottom-right) on the product page that opens the side panel. — **Reversibility:** reversible — side panel vs popup is a manifest config change; floating button is isolated content-script code.
- **D-05:** The fit result is rendered as a **full evaluation card**: recommended size (prominent), fit score bar, per-measurement match/partial/miss indicators, warnings list, and confidence badge. Maps directly to `FitEvaluation` fields from `@fit/types`.
- **D-06:** Extension UI uses **Tailwind CSS** — consistent with the web app (also Tailwind-based), utility-first for fast iteration.

### Extension auth & API communication
- **D-07:** **Hybrid auth** — anonymous evaluation works out of the box (inline profile sent with evaluate call, per Phase 2 D-06). The side panel has an optional "Sign In" for users who want server-side profile persistence. Matches R006's dual path exactly. — **Reversibility:** reversible — auth mode is a UI/state concern; the API contract already supports both paths.
- **D-08:** A **shared `packages/api-client`** package provides typed methods for all API endpoints (`/v1/fit-profiles`, `/v1/fit/evaluate`, `/v1/auth`). Both the extension and web app import it. Ensures consistent API usage and a single place to update when the contract changes. — **Reversibility:** costly — reverting to per-app clients means duplicating and diverging API call code across two apps.
- **D-09:** JWT stored in **`chrome.storage.session`** (in-memory, cleared on browser close). Short-lived access token only. Simple and secure for localhost V1. — **Reversibility:** reversible — switching to `storage.local` or cookies is a storage-layer change; the API client's auth header logic stays the same.
- **D-10:** API base URL is **configurable** (via extension options page or settings). Defaults to `http://localhost:3000` but can be changed without rebuilding. — **Reversibility:** reversible — config key rename at most.

### Web app structure & profile UI
- **D-11:** Web app uses **Next.js App Router** (`app/` directory, React Server Components). Route segments: `/` (landing), `/auth` (combined login/register), `/profiles` (list), `/profiles/new` (create), `/profiles/[id]/edit` (edit). — **Reversibility:** costly — migrating from App Router to Pages Router later requires rewriting all route files and data-fetching patterns.
- **D-12:** Authentication uses a **combined `/auth` page** with toggle between login and register forms. After login, JWT stored in browser storage; api-client handles auth headers. — **Reversibility:** reversible — auth page layout is UI-only; the API contract (`/v1/auth/register`, `/v1/auth/login`) is unchanged.
- **D-13:** Profile management uses **list + detail pages**: `/profiles` shows cards (profile name, garment type, preferred fit); click to view/edit; "New Profile" button to create. Standard CRUD pattern. — **Reversibility:** reversible — page structure is UI-only.
- **D-14:** Web app uses **shadcn/ui + Tailwind** for pre-built accessible components (buttons, inputs, cards, forms) on top of Tailwind. Polished look with minimal custom CSS. — **Reversibility:** costly — replacing shadcn/ui components across all pages after build-out is a significant rewrite; choosing now locks the component library.

### The agent's Discretion
- WXT extension scaffold details: manifest structure, build config, dev server setup.
- Content script DOM extraction specifics: which HTML selectors to use for fixture pages (the fixture HTML is being built in this phase).
- Side panel React component structure and state management (React Query/SWR for API data fetching, Zustand/Jotai for local state, or plain React state).
- `packages/api-client` internals: HTTP library (fetch wrapper, ky, axios), error handling patterns, TypeScript types.
- Token refresh mechanics (when to refresh, how to handle 401 responses) — keep simple for localhost V1.
- Next.js data fetching patterns (Server Components vs Client Components for profile pages), auth middleware.
- Docker Compose fixture service details (image, port, static file serving approach).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### API contract (Phase 2 output — the API these apps call)
- `docs/API_CONTRACT.md` — route shapes (`/v1/fit-profiles*`, `/v1/fit/evaluate`, `/v1/auth`), request/response contracts, API principles.
- `docs/ARCHITECTURE.md` — Extension responsibilities (§5), Web responsibilities (§5), data flow (§7), security (§9). System context diagram (§1-2) shows extension/web/API relationship.
- `.planning/phases/02-api/02-CONTEXT.md` — Phase 2 decisions: D-01 (raw rows in, evaluate normalizes internally), D-04/D-05 (auth endpoints, access+refresh JWT), D-06 (ownership enforcement), D-07 (JSON column for profile requirements).

### Data model & types (shared by extension, web, and API)
- `docs/DATA_MODEL.md` — FitProfile, Product, ProductSize, FitEvaluation, MeasurementEvaluation shapes. The extension renders FitEvaluation; the web app manages FitProfile.
- `packages/types/src/**` — `@fit/types`: FitProfile, FitEvaluation, Product, ProductSize — TypeScript types both apps consume via the api-client.

### Extension architecture
- `docs/ARCHITECTURE.md` §5 (Extension responsibilities) — owns page detection, safe page data reading, extraction invocation, recommendation display. Does NOT own scoring, persistence, or AI calls.
- `docs/DECISIONS.md` — ADR-001 (browser-first, WXT + React), ADR-006 (marketplace adapter isolation — selectors never leak).

### Project planning
- `.planning/PROJECT.md` — constraints (R005 extension detects + renders, R007 profile editing from both surfaces, R013 Docker Compose local, R020 anti-feature: no LLM fit decisions), Key Decisions table.
- `.planning/REQUIREMENTS.md` — R005 (extension Check My Fit loop), R007 (profile CRUD from web + extension).
- `.planning/ROADMAP.md` §Phase 3 — goal, success criteria (4 items), dependency (Phase 2).

### Existing code (Phase 1 + 2 packages the apps consume)
- `packages/types/src/**` — `@fit/types`: domain types (FitProfile, FitEvaluation, Product, etc.) — api-client wraps these.
- `packages/measurements/src/lib/types.ts` — `RawSizeRow`/`RawMeasurementRow` — the evaluate request input contract (Phase 2 D-01). The extension sends these; the api-client types them.
- `packages/fit-engine/src/lib/evaluate.ts` — `evaluate()` — the API calls this; the extension never imports it directly (fit logic never runs client-side, R005).
- `apps/api/src/app/` — NestJS API structure (auth/, fit-profiles/, fit/, health/ modules) — the apps call these endpoints.
- `packages/db/` — Prisma schema — defines FitProfile/User persistence shape the api-client interacts with via the API.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `@fit/types` (`packages/types`): FitProfile, FitEvaluation, Product, ProductSize — the api-client package wraps these types for API calls; both extension and web app consume them.
- `@fit/measurements` (`packages/measurements`): `RawSizeRow` type — the extension content script builds these from DOM scraping; the api-client sends them to `/v1/fit/evaluate`.
- `apps/api` (NestJS): fully implemented auth (register/login/refresh), fit-profile CRUD, evaluate endpoint, health check — the apps call these existing endpoints.
- Docker Compose (`docker/`): api + postgres services already defined — fixture server is a new service addition.

### Established Patterns
- Nx 23 + pnpm monorepo with `@fit/*` workspace scope — new apps (`apps/extension`, `apps/web`) and package (`packages/api-client`) follow the same generator pattern (`nx g`) and tsconfig paths.
- Pure-package discipline: domain packages have zero runtime deps; apps import via tsconfig paths. The api-client is a shared utility (not pure — it has HTTP deps), so it gets `scope:app` tag.
- Vitest via `@nx/vitest` for testing; ESLint 10 flat config; Prettier for formatting.
- Module-boundary gate (`@nx/enforce-module-boundaries`) with `scope:pure`/`scope:app` tags — new apps must be tagged `scope:app`.

### Integration Points
- New apps `apps/extension` (WXT + React) and `apps/web` (Next.js) must appear in `tsconfig.base.json` paths and `pnpm-workspace.yaml`.
- New package `packages/api-client` must appear in `tsconfig.base.json` paths; both apps import it.
- Docker Compose gains a fixture service (static HTML server on a known port); content script manifest matches that port.
- Extension targets localhost API (R013); web app also targets localhost API. CORS config on the API must allow both origins.
- The api-client is the single integration point with the API — both apps go through it, never call fetch/axios directly.

</code_context>

<specifics>
## Specific Ideas

- "Extension sends what's on the page" (Phase 2 D-01 principle) — the content script reads the DOM, builds `RawSizeRow[]`, sends to the API via api-client. The extension never normalizes or scores.
- Success criterion #4 (R005): anonymous evaluation works end-to-end from the extension without a saved profile — the hybrid auth (D-07) ensures this path works without login.
- The floating button + side panel pattern (D-04) keeps the extension non-intrusive on the product page while providing full functionality in the panel.
- shadcn/ui + Tailwind (D-14) for the web app gives a polished CRUD experience for profile management with minimal custom CSS.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope.

</deferred>

---

*Phase: 3-Extension Fixture Demo*
*Context gathered: 2026-08-17*
