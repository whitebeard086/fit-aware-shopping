# V1 Software Architecture

## 1. System context

The system has four major runtime surfaces:

- Extension: runs in the user's browser and integrates with the marketplace product page.
- Web: manages account/body profile/settings and later can show saved results.
- API: owns business logic, persistence, authentication, and orchestration.
- Worker: performs asynchronous extraction and AI fallback work.

External systems:
- Marketplace website
- LLM/vision provider
- PostgreSQL
- Redis
- optional object storage

## 2. High-level diagram

```mermaid
flowchart TB
    U[User]

    subgraph Browser[User Browser]
        EXT[WXT + React Browser Extension]
        WEB[Next.js Web App]
        MARKET[Marketplace Product Page]
    end

    subgraph Backend[Application Backend]
        API[NestJS API]
        FIT[Pure TypeScript Fit Engine]
        MEAS[Measurement Parser / Normalizer]
        QUEUE[BullMQ]
        WORKER[Node Worker]
        PW[Playwright Extraction]
        AI[Vision-capable LLM Adapter]
    end

    subgraph Data[Data Layer]
        PG[(PostgreSQL)]
        REDIS[(Redis)]
        OBJ[(S3-compatible Object Storage)]
    end

    U --> MARKET
    U --> WEB
    MARKET --> EXT

    EXT --> API
    WEB --> API

    API --> FIT
    API --> MEAS
    API --> PG
    API --> QUEUE

    QUEUE --> REDIS
    REDIS --> WORKER
    WORKER --> PW
    WORKER --> AI
    WORKER --> MEAS
    WORKER --> PG
    WORKER --> OBJ

    PW --> MARKET
```

## 3. V1 sequence

```mermaid
sequenceDiagram
    actor User
    participant Market as Marketplace Page
    participant Ext as Browser Extension
    participant API as NestJS API
    participant Extract as Extraction Layer
    participant AI as Vision LLM
    participant Fit as Fit Engine
    participant DB as PostgreSQL

    User->>Market: Open product
    Market-->>Ext: DOM/product context
    User->>Ext: Click "Check My Fit"
    Ext->>API: Product metadata + raw size-chart data

    API->>Extract: Parse and normalize

    alt Text/table extraction succeeds
        Extract-->>API: Canonical measurements
    else Difficult or image chart
        Extract->>AI: Chart image/text
        AI-->>Extract: Structured measurements
        Extract-->>API: Canonical measurements
    end

    API->>DB: Store/cache normalized chart
    API->>Fit: User profile + product measurements
    Fit-->>API: Score + recommended size + diagnostics + confidence
    API-->>Ext: Fit result
    Ext-->>User: Recommendation
```

## 4. Monorepo

```text
/
├── apps/
│   ├── api/
│   ├── web/
│   ├── extension/
│   └── worker/
│
├── packages/
│   ├── db/
│   ├── fit-engine/
│   ├── measurements/
│   ├── types/
│   └── config/
│
├── docker/
├── docs/
├── package.json
├── pnpm-workspace.yaml
└── nx.json
```

## 5. Responsibilities

### Extension
Owns:
- detecting supported marketplace product pages
- reading safe page data
- invoking product extraction
- displaying recommendation
- handling user interaction
- sending only required data to backend

Does not own:
- canonical scoring rules
- persistence
- AI provider calls
- marketplace-wide indexing

### Web
Owns:
- account UI
- body profile
- fit preferences
- saved products/results later

### API
Owns:
- authentication
- user/profile APIs
- product extraction orchestration
- persistence
- fit evaluation endpoint
- cache lookup
- job creation

### Worker
Owns:
- asynchronous page extraction
- Playwright work
- image acquisition
- AI fallback
- retry/backoff
- normalization jobs

### Fit engine
Owns:
- unit-independent normalized comparison
- measurement weights
- tolerance
- scoring
- recommendation selection
- explainable diagnostics

It must not import NestJS, Prisma, Redis, Playwright, browser APIs, or an LLM SDK.

## 6. Extraction boundary

Use an adapter interface conceptually like:

```ts
interface MarketplaceExtractor {
  canHandle(url: string): boolean;
  extractProduct(input: PageContext): Promise<RawProductData>;
}
```

Marketplace-specific code produces raw data.

The measurement package converts raw data into a canonical representation.

The fit engine only sees canonical data.

This prevents Temu-specific assumptions from spreading through the application.

## 7. Data flow

```text
Marketplace DOM
    |
    v
RawProductData
    |
    v
Measurement Parser
    |
    v
Canonical ProductSizeMeasurements
    |
    v
Fit Engine + User FitProfile
    |
    v
FitEvaluation
```

## 8. Failure handling

Examples:
- no size chart -> return "insufficient data"
- chart image unreadable -> offer AI extraction
- ambiguous unit -> do not guess silently
- missing sleeve measurement -> score available dimensions and lower confidence
- marketplace DOM changed -> extraction diagnostic, not a fake result
- AI returns invalid schema -> validate and reject/retry
- stale cached data -> refresh according to policy

## 9. Security

- Never expose LLM provider credentials to the extension.
- Authenticate API requests.
- Validate extension payloads.
- Sanitize raw marketplace data before persistence/rendering.
- Treat marketplace HTML as untrusted input.
- Enforce request/job rate limits.
- Keep user body profiles private.
- Do not store unnecessary page data.

## 10. Observability

V1 should at least log:
- marketplace adapter
- extraction success/failure
- extraction method
- parser version
- normalized measurement completeness
- fit engine version
- confidence
- AI fallback usage
- job duration/failure reason

Do not log sensitive user profile values unnecessarily.
