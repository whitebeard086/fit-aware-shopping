# Phase 3: Extension Fixture Demo - Pattern Map

**Mapped:** 2026-08-17
**Files analyzed:** 48
**Analogs found:** 38 / 48

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `packages/api-client/src/client.ts` | service | request-response | `apps/api/src/app/auth/auth.service.ts` | role-match (server-side analog defines the contract this wraps) |
| `packages/api-client/src/auth.ts` | service | request-response | `apps/api/src/app/auth/auth.controller.ts` | exact (wraps these exact endpoints) |
| `packages/api-client/src/fit-profiles.ts` | service | CRUD | `apps/api/src/app/fit-profiles/fit-profiles.controller.ts` | exact (wraps these exact endpoints) |
| `packages/api-client/src/fit.ts` | service | request-response | `apps/api/src/app/fit/fit.controller.ts` | exact (wraps this exact endpoint) |
| `packages/api-client/src/errors.ts` | utility | request-response | `apps/api/src/app/common/errors/error-codes.ts` | exact (mirrors server error codes) |
| `packages/api-client/src/types.ts` | model | — | `packages/types/src/index.ts` + `packages/measurements/src/lib/types.ts` | exact (re-uses these domain types) |
| `packages/api-client/src/index.ts` | utility | — | `packages/types/src/index.ts` | exact (barrel export pattern) |
| `packages/api-client/package.json` | config | — | `packages/types/package.json` | exact (same package structure) |
| `packages/api-client/tsconfig.json` | config | — | `packages/types/tsconfig.json` | exact (same tsconfig pattern) |
| `packages/api-client/vitest.config.mts` | test | — | `apps/api/vitest.config.mts` | role-match (same vitest pattern, different root) |
| `apps/extension/entrypoints/background.ts` | service | event-driven | *No analog* | no-match (first browser extension) |
| `apps/extension/entrypoints/sidepanel/index.html` | component | request-response | *No analog* | no-match (WXT convention from docs) |
| `apps/extension/entrypoints/sidepanel/main.tsx` | component | request-response | *No analog* | no-match (WXT convention from docs) |
| `apps/extension/entrypoints/sidepanel/App.tsx` | component | request-response | *No analog* | no-match (first React side panel) |
| `apps/extension/entrypoints/sidepanel/components/*` | component | request-response | *No analog* | no-match (first extension UI components) |
| `apps/extension/entrypoints/fixture-detection.content/index.ts` | middleware | event-driven | *No analog* | no-match (first content script) |
| `apps/extension/entrypoints/fixture-detection.content/FloatingButton.tsx` | component | event-driven | *No analog* | no-match (first shadow DOM UI) |
| `apps/extension/entrypoints/fixture-detection.content/extract.ts` | utility | file-I/O | *No analog* | no-match (first DOM scraper) |
| `apps/extension/entrypoints/fixture-detection.content/style.css` | config | — | *No analog* | no-match (first Tailwind in shadow DOM) |
| `apps/extension/entrypoints/options/*` | component | request-response | *No analog* | no-match (first options page) |
| `apps/extension/lib/storage.ts` | utility | CRUD | *No analog* | no-match (first chrome.storage wrapper) |
| `apps/extension/lib/messaging.ts` | utility | event-driven | *No analog* | no-match (first extension messaging) |
| `apps/extension/lib/api-client.ts` | utility | — | `packages/api-client/src/index.ts` | exact (re-export pattern) |
| `apps/extension/wxt.config.ts` | config | — | *No analog* | no-match (WXT-specific config) |
| `apps/extension/package.json` | config | — | `apps/api/package.json` | role-match (Nx project config pattern) |
| `apps/extension/vitest.config.mts` | test | — | `apps/api/vitest.config.mts` | role-match (same vitest pattern) |
| `apps/web/app/layout.tsx` | component | request-response | *No analog* | no-match (first Next.js app) |
| `apps/web/app/page.tsx` | component | request-response | *No analog* | no-match (first Next.js page) |
| `apps/web/app/auth/page.tsx` | component | request-response | *No analog* | no-match (first auth page) |
| `apps/web/app/profiles/page.tsx` | component | CRUD | *No analog* | no-match (first profile list) |
| `apps/web/app/profiles/new/page.tsx` | component | CRUD | *No analog* | no-match (first profile create) |
| `apps/web/app/profiles/[id]/edit/page.tsx` | component | CRUD | *No analog* | no-match (first profile edit) |
| `apps/web/app/providers.tsx` | component | — | *No analog* | no-match (first QueryClientProvider) |
| `apps/web/components/ui/*` | component | — | *No analog* | no-match (shadcn/ui generated) |
| `apps/web/components/profile-form.tsx` | component | CRUD | *No analog* | no-match (first profile form) |
| `apps/web/components/profile-card.tsx` | component | CRUD | *No analog* | no-match (first profile card) |
| `apps/web/lib/api-client.ts` | utility | — | `packages/api-client/src/index.ts` | exact (re-export pattern) |
| `apps/web/lib/auth.ts` | utility | CRUD | *No analog* | no-match (first web JWT helpers) |
| `apps/web/next.config.ts` | config | — | *No analog* | no-match (first Next.js config) |
| `apps/web/package.json` | config | — | `apps/api/package.json` | role-match (Nx project config pattern) |
| `apps/web/vitest.config.mts` | test | — | `apps/api/vitest.config.mts` | role-match (same vitest pattern) |
| `docker/docker-compose.yml` | config | — | `docker/docker-compose.yml` | exact (modify existing) |
| `docker/fixture/Dockerfile` | config | file-I/O | `docker/api/Dockerfile` | role-match (same Docker pattern, simpler) |
| `docker/fixture/html/product/*.html` | config | file-I/O | *No analog* | no-match (fixture HTML is new) |
| `tsconfig.base.json` | config | — | `tsconfig.base.json` | exact (modify existing) |

## Pattern Assignments

### `packages/api-client/src/client.ts` (service, request-response)

**Analog:** `apps/api/src/app/auth/auth.service.ts` (defines the token contract) + `apps/api/src/app/common/errors/error-codes.ts` (error codes to mirror)

**Package structure pattern** — copy from `packages/types/package.json` (lines 1-19):
```json
{
  "name": "@fit/api-client",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    "./package.json": "./package.json",
    ".": {
      "@fit/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  },
  "dependencies": {}
}
```
Source: `packages/types/package.json`

**Core fetch wrapper pattern** — from RESEARCH.md Pattern 4 (lines 366-446), adapted to match the API's actual error response shape:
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
  // ... methods delegate to request<T>()
}

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}
```

**Error code alignment** — mirror from `apps/api/src/app/common/errors/error-codes.ts` (lines 1-10):
```typescript
// The API returns these error codes; the api-client surfaces them via ApiError.code:
// VALIDATION_FAILED | UNPARSEABLE_CHART | EMAIL_TAKEN | INVALID_CREDENTIALS
// PROFILE_NOT_FOUND | NOT_OWNER | AUTH_REQUIRED
```

---

### `packages/api-client/src/auth.ts` (service, request-response)

**Analog:** `apps/api/src/app/auth/auth.controller.ts`

**Auth endpoints pattern** — wraps these exact routes from `apps/api/src/app/auth/auth.controller.ts` (lines 13-36):
```typescript
// POST /v1/auth/register → { email, password } → { accessToken, refreshToken }
// POST /v1/auth/login    → { email, password } → { accessToken, refreshToken }
// POST /v1/auth/refresh  → { refreshToken }    → { accessToken, refreshToken }
```

The auth controller shows all three endpoints are `@Public()` (no Bearer required), return `{ accessToken, refreshToken }`, and use email+password for register/login.

---

### `packages/api-client/src/fit-profiles.ts` (service, CRUD)

**Analog:** `apps/api/src/app/fit-profiles/fit-profiles.controller.ts`

**CRUD endpoints pattern** — wraps these exact routes from `apps/api/src/app/fit-profiles/fit-profiles.controller.ts` (lines 17-59):
```typescript
// GET    /v1/fit-profiles      → FitProfile[]           (JWT required)
// POST   /v1/fit-profiles      → FitProfile             (JWT required, body: CreateProfileDto)
// GET    /v1/fit-profiles/:id  → FitProfile             (JWT required, ownership enforced)
// PATCH  /v1/fit-profiles/:id  → FitProfile             (JWT required, ownership enforced)
// DELETE /v1/fit-profiles/:id  → FitProfile             (JWT required, ownership enforced, returns 200)
```

**Request body shape** — from `apps/api/src/app/fit-profiles/dto/create-profile.dto.ts` (lines 97-117):
```typescript
// CreateProfileDto shape:
// {
//   name: string (max 100),
//   garmentCategory: 'top' | 'bottom',
//   preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized',
//   unit: 'cm' | 'in',
//   requirements: MeasurementRequirementDto[]  (min 1 item)
// }
```

**Domain type** — from `packages/types/src/lib/profile.ts` (lines 11-19):
```typescript
export type FitProfile = {
  id: string;
  userId: string;
  name: string;
  garmentCategory: 'top' | 'bottom';
  preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized';
  unit: 'cm' | 'in';
  requirements: MeasurementRequirement[];
};
```

---

### `packages/api-client/src/fit.ts` (service, request-response)

**Analog:** `apps/api/src/app/fit/fit.controller.ts`

**Evaluate endpoint pattern** — wraps from `apps/api/src/app/fit/fit.controller.ts` (lines 22-34):
```typescript
// POST /v1/fit/evaluate → FitEvaluation
// @OptionalAuth() — works with or without JWT
// XOR constraint: exactly one of fitProfileId OR profile (inline) must be provided
// Returns 200 (not 201) — stateless computation
```

**Request body shape** — from `apps/api/src/app/fit/dto/evaluate.dto.ts` (lines 73-96):
```typescript
// EvaluateDto shape:
// {
//   fitProfileId?: string,     // XOR with profile
//   profile?: InlineProfileDto, // XOR with fitProfileId (same shape as CreateProfileDto)
//   product: ProductMetaDto,    // required: { productId?, marketplace, url, title? }
//   sizes: StructuredSizeRowDto[] // required: 1-50 items
// }
```

**Response type** — from `packages/types/src/lib/evaluation.ts` (lines 55-63):
```typescript
export type FitEvaluation = {
  productId: string;
  recommendedSize?: string;
  score?: number;
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  measurements: MeasurementEvaluation[];
  warnings: string[];
  engineVersion: string;
};
```

---

### `packages/api-client/src/errors.ts` (utility, request-response)

**Analog:** `apps/api/src/app/common/errors/error-codes.ts`

**Error type pattern** — mirror the server's error response structure:
```typescript
// Server error response shape (from NestJS exception filters + error-codes.ts):
// { "code": "VALIDATION_FAILED" | "EMAIL_TAKEN" | "INVALID_CREDENTIALS" | ..., "message": "..." }

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

// Known error codes from apps/api/src/app/common/errors/error-codes.ts (lines 1-10):
export const API_ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNPARSEABLE_CHART: 'UNPARSEABLE_CHART',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  PROFILE_NOT_FOUND: 'PROFILE_NOT_FOUND',
  NOT_OWNER: 'NOT_OWNER',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
} as const;
```

---

### `packages/api-client/src/types.ts` (model, —)

**Analog:** `packages/types/src/index.ts` + `packages/measurements/src/lib/types.ts`

**Type re-export pattern** — from `packages/types/src/index.ts` (lines 9-21) and `packages/measurements/src/index.ts` (lines 15-23):
```typescript
// Re-export domain types used in API request/response signatures
export type { FitProfile, FitEvaluation, MeasurementEvaluation } from '@fit/types';
export type { RawSizeRow, RawMeasurementRow, StructuredSizeRow } from '@fit/measurements';

// API-specific request/response types not in domain model:
export type AuthTokens = { accessToken: string; refreshToken: string };
export type EvaluateRequest = { /* ... */ };
export type ProductMeta = { marketplace: string; url: string; title?: string; productId?: string };
```

---

### `packages/api-client/src/index.ts` (utility, —)

**Analog:** `packages/types/src/index.ts`

**Barrel export pattern** — from `packages/types/src/index.ts` (lines 1-21):
```typescript
/**
 * @fit/api-client — typed HTTP client for the Fit API.
 * Both the extension and web app import from this package.
 */
export { createApiClient, type ApiClientConfig } from './client.js';
export { ApiError, API_ERROR_CODES } from './errors.js';
export type { AuthTokens, EvaluateRequest, ProductMeta } from './types.js';
// Re-export domain types for convenience
export type { FitProfile, FitEvaluation } from '@fit/types';
```

---

### `packages/api-client/package.json` (config, —)

**Analog:** `packages/types/package.json`

**Exact copy pattern** — from `packages/types/package.json` (lines 1-19), changing only `name` and adding deps:
```json
{
  "name": "@fit/api-client",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    "./package.json": "./package.json",
    ".": {
      "@fit/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  },
  "dependencies": {
    "@fit/types": "workspace:*",
    "@fit/measurements": "workspace:*"
  }
}
```

---

### `packages/api-client/tsconfig.json` (config, —)

**Analog:** `packages/types/tsconfig.json`

**Exact copy** — from `packages/types/tsconfig.json` (lines 1-13):
```json
{
  "extends": "../../tsconfig.base.json",
  "files": [],
  "include": [],
  "references": [
    { "path": "./tsconfig.lib.json" },
    { "path": "./tsconfig.spec.json" }
  ]
}
```

**tsconfig.lib.json** — from `packages/types/tsconfig.lib.json` (lines 1-28), same pattern.

---

### `packages/api-client/vitest.config.mts` (test, —)

**Analog:** `apps/api/vitest.config.mts`

**Vitest config pattern** — from `apps/api/vitest.config.mts` (lines 1-36):
```typescript
import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const apiClientDir = import.meta.dirname;

export default defineConfig(() => ({
  root: apiClientDir,
  cacheDir: '../../node_modules/.vite/packages/api-client',
  resolve: {
    alias: {
      '@fit/types': resolve(apiClientDir, '../../packages/types/src/index.ts'),
      '@fit/measurements': resolve(apiClientDir, '../../packages/measurements/src/index.ts'),
    },
  },
  test: {
    name: 'api-client',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
```

---

### `apps/extension/package.json` (config, —)

**Analog:** `apps/api/package.json`

**Nx project config pattern** — from `apps/api/package.json` (lines 5-88). The extension needs a similar `nx` block but with WXT-specific build commands:
```json
{
  "name": "@fit/extension",
  "version": "0.0.1",
  "private": true,
  "nx": {
    "targets": {
      "build": {
        "executor": "nx:run-commands",
        "options": { "command": "wxt build", "cwd": "apps/extension" }
      },
      "serve": {
        "continuous": true,
        "executor": "nx:run-commands",
        "options": { "command": "wxt", "cwd": "apps/extension" }
      },
      "test": {
        "executor": "@nx/vitest:test",
        "options": { "config": "apps/extension/vitest.config.mts" }
      }
    },
    "tags": ["scope:app"]
  },
  "dependencies": {
    "@fit/api-client": "workspace:*",
    "@fit/types": "workspace:*",
    "@fit/measurements": "workspace:*"
  }
}
```

**Module boundary tag** — from `eslint.config.mjs` (line 37): new apps must have `"tags": ["scope:app"]`.

---

### `apps/web/package.json` (config, —)

**Analog:** `apps/api/package.json`

**Same Nx project pattern** as extension, but with Next.js build commands:
```json
{
  "name": "@fit/web",
  "version": "0.0.1",
  "private": true,
  "nx": {
    "targets": {
      "build": { "executor": "@nx/next:build", "options": { "projectRoot": "apps/web" } },
      "serve": { "executor": "@nx/next:server", "options": { "buildTarget": "@fit/web:build" } },
      "test": {
        "executor": "@nx/vitest:test",
        "options": { "config": "apps/web/vitest.config.mts" }
      }
    },
    "tags": ["scope:app"]
  },
  "dependencies": {
    "@fit/api-client": "workspace:*",
    "@fit/types": "workspace:*"
  }
}
```

---

### `apps/web/vitest.config.mts` and `apps/extension/vitest.config.mts` (test, —)

**Analog:** `apps/api/vitest.config.mts`

**Same pattern** — from `apps/api/vitest.config.mts` (lines 1-36), changing `root`, `cacheDir`, `name`, and `alias` entries.

---

### `docker/docker-compose.yml` (config, —)

**Analog:** `docker/docker-compose.yml` (existing file to modify)

**Add fixture service** — existing pattern from `docker/docker-compose.yml` (lines 1-41):
```yaml
# Add to existing docker-compose.yml after the 'api' service:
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

---

### `docker/fixture/Dockerfile` (config, file-I/O)

**Analog:** `docker/api/Dockerfile`

**Simpler Dockerfile pattern** — from `docker/api/Dockerfile` (lines 1-55), but much simpler (nginx only, no build step):
```dockerfile
FROM nginx:alpine
COPY html/ /usr/share/nginx/html/
EXPOSE 80
```

Alternatively, skip the Dockerfile entirely and use the inline `image: nginx:alpine` with volume mount in docker-compose.yml (as shown in the docker-compose analog above).

---

### `tsconfig.base.json` (config, —)

**Analog:** `tsconfig.base.json` (existing file to modify)

**Path alias pattern** — from `tsconfig.base.json` (lines 22-24):
```json
{
  "compilerOptions": {
    "paths": {
      "@fit/*": ["./packages/*/src/index.ts"]
    }
  }
}
```

The existing wildcard `@fit/*` already covers `@fit/api-client` since it will be at `packages/api-client/src/index.ts`. **No change needed** to tsconfig.base.json for the api-client package. The `apps/*` are already covered by `pnpm-workspace.yaml` globs.

---

## Shared Patterns

### Nx Monorepo Package Structure
**Source:** `packages/types/package.json` + `packages/types/tsconfig.json` + `packages/types/tsconfig.lib.json`
**Apply to:** `packages/api-client` (all config files)

The workspace uses a consistent pattern for packages:
- `package.json` with `@fit/source` custom condition in exports
- `tsconfig.json` extending `../../tsconfig.base.json` with references to lib/spec
- `tsconfig.lib.json` with `rootDir: src`, `outDir: dist`
- No `project.json` needed — `@nx/js/typescript` plugin auto-detects

### Nx App Project Configuration
**Source:** `apps/api/package.json` (lines 5-88)
**Apply to:** `apps/extension/package.json`, `apps/web/package.json`

All apps use inline `nx` config in `package.json` (no separate `project.json`):
- `"tags": ["scope:app"]` — required by module boundary gate (`eslint.config.mjs` line 37)
- Build/serve/test targets defined in `nx.targets`
- `@nx/vitest:test` executor for testing with config path

### Module Boundary Enforcement
**Source:** `eslint.config.mjs` (lines 17-43)
**Apply to:** All new files

```javascript
// New apps/packages must follow these constraints:
// scope:app (extension, web, api) can depend on: scope:pure, scope:app, scope:infra
// scope:pure (types, measurements, fit-engine) can ONLY depend on: scope:pure
// @fit/api-client should be tagged scope:app (it has HTTP runtime deps)
```

### Vitest Configuration
**Source:** `apps/api/vitest.config.mts` (lines 1-36)
**Apply to:** All new `vitest.config.mts` files

```typescript
// Consistent pattern across workspace:
// - import.meta.dirname for root
// - cacheDir in node_modules/.vite/<project-path>
// - resolve.alias for @fit/* workspace packages
// - environment: 'node' (or 'jsdom' for web/extension)
// - include: ['{src,tests}/**/*.{test,spec}.{ts,tsx}']
```

### Docker Compose Service Pattern
**Source:** `docker/docker-compose.yml` (lines 1-41)
**Apply to:** Fixture service addition

```yaml
# Every service follows this pattern:
# - image or build context
# - environment variables (with ${VAR:-default} syntax)
# - ports mapping
# - healthcheck with test/interval/timeout/retries
# - depends_on with condition: service_healthy (when needed)
```

### API Error Response Shape
**Source:** `apps/api/src/app/common/errors/error-codes.ts` (lines 1-10)
**Apply to:** `packages/api-client/src/errors.ts`, all API-calling code

```typescript
// The API returns errors as: { "code": string, "message": string }
// Known codes: VALIDATION_FAILED | UNPARSEABLE_CHART | EMAIL_TAKEN |
//   INVALID_CREDENTIALS | PROFILE_NOT_FOUND | NOT_OWNER | AUTH_REQUIRED
// The api-client wraps these in ApiError(code, message)
```

### JWT Auth Flow
**Source:** `apps/api/src/app/auth/auth.service.ts` (lines 91-103)
**Apply to:** Extension storage, web auth helpers, api-client auth headers

```typescript
// API returns { accessToken, refreshToken } from register/login/refresh
// accessToken: short-lived, for Bearer auth on every request
// refreshToken: 7-day expiry, for token rotation
// Extension: store in chrome.storage.session (D-09, in-memory)
// Web app: store in browser storage (localStorage or sessionStorage)
// api-client: getAccessToken() callback provides the token for Bearer header
```

### Workspace Path Aliases
**Source:** `tsconfig.base.json` (lines 22-24)
**Apply to:** All new files importing workspace packages

```json
// "@fit/*": ["./packages/*/src/index.ts"]
// This wildcard already covers @fit/api-client, @fit/types, @fit/measurements, @fit/fit-engine, @fit/db
// No tsconfig changes needed for new packages under packages/
```

---

## No Analog Found

Files with no close match in the codebase (planner should use RESEARCH.md patterns instead):

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `apps/extension/entrypoints/background.ts` | service | event-driven | First browser extension in project; use WXT docs Pattern 3 (RESEARCH.md lines 340-358) |
| `apps/extension/entrypoints/sidepanel/*` | component | request-response | First React side panel; use WXT docs Pattern 2 (RESEARCH.md lines 311-337) |
| `apps/extension/entrypoints/fixture-detection.content/*` | middleware | event-driven | First content script; use WXT docs Pattern 1 (RESEARCH.md lines 273-308) |
| `apps/extension/lib/storage.ts` | utility | CRUD | First chrome.storage wrapper; use WXT storage Pattern 5 (RESEARCH.md lines 449-473) |
| `apps/extension/lib/messaging.ts` | utility | event-driven | First extension messaging; use @webext-core/messaging from RESEARCH.md |
| `apps/extension/wxt.config.ts` | config | — | First WXT config; use WXT docs configuration reference |
| `apps/web/app/**` | component | CRUD/request-response | First Next.js app; use Next.js App Router conventions + shadcn/ui patterns from RESEARCH.md |
| `apps/web/components/ui/*` | component | — | shadcn/ui generated components; use `npx shadcn@latest init` + `npx shadcn@latest add` |
| `apps/web/components/profile-form.tsx` | component | CRUD | First profile form; RESEARCH.md Pattern 4 (api-client) + shadcn/ui form pattern |
| `apps/web/components/profile-card.tsx` | component | CRUD | First profile card; shadcn/ui Card component pattern |
| `apps/web/lib/auth.ts` | utility | CRUD | First web JWT helper; browser localStorage pattern |
| `apps/web/next.config.ts` | config | — | First Next.js config; standard Next.js configuration |
| `docker/fixture/html/product/*.html` | config | file-I/O | Fixture HTML is new; use RESEARCH.md Pattern 6 (lines 494-511) |

---

## Metadata

**Analog search scope:** `apps/api/src/`, `packages/types/`, `packages/measurements/`, `packages/fit-engine/`, `docker/`, root config files
**Files scanned:** 25+
**Pattern extraction date:** 2026-08-17
