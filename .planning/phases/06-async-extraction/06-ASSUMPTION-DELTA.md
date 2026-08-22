# Phase 6 — Assumption-Delta (Checkpoint 2)

**Pluralization detected:** The async worker is a **second extraction path** alongside the existing synchronous `POST /v1/extraction/normalize` path. Both paths require the *same* extraction orchestration (`ExtractionService` + `ExtractionCacheService` + `VISION_CHART_EXTRACTOR` factory + cache write). This is a genuine pluralization of the extraction capability (sync path + async worker path), so a `promote` / `add-alongside` / `no-change` decision MUST be recorded per the checkpoint.

## Decision: PROMOTE

**Promote** the synchronous extraction orchestration into a **new scope:app library `@fit/extraction-core`**, imported by both `apps/api` and `apps/worker`.

| Option | Considered | Verdict |
|--------|-----------|---------|
| `promote` (chosen) | Extract `ExtractionService`, `ExtractionCacheService`, `VISION_CHART_EXTRACTOR` factory, `EXTRACTION_QUEUE` const, and the `NormalizeDto`/`ExtractionResultDto`/`CreateJobDto`/`JobStatusDto` DTOs into `@fit/extraction-core` (scope:app). Both apps import it. | **SELECTED** — only boundary-compliant reuse path (RESEARCH Pattern 2 / Pitfall 4). Guarantees identical cache keys across API + worker (D-01/D-03). |
| `add-alongside` | Keep `ExtractionService` in `apps/api` AND duplicate a copy in `apps/worker`. | REJECTED — forks the cache-write path; violates D-01/D-03 (divergent cache keys). Explicit anti-pattern in RESEARCH §Anti-Patterns. |
| `no-change` | Leave `ExtractionService` in `apps/api`; have the worker import it. | REJECTED — hard module-boundary violation: `scope:app` (worker) cannot depend on `apps/*` (Pitfall 4, eslint `depConstraints` line 42). Also `packages/extraction` (scope:extraction) cannot host the service (it may only depend on scope:pure). |

## Boundary constraints enforced by PROMOTE
- `@fit/extraction-core` tagged `scope:app` → may depend on `scope:pure` (`@fit/types`,`@fit/measurements`,`@fit/fit-engine`), `scope:app` (`@fit/ai-extraction`), `scope:infra` (`@fit/db`), `scope:extraction` (`@fit/extraction`). ✅
- `apps/worker` (scope:app) imports `@fit/extraction-core`, `@fit/extraction`, `@fit/ai-extraction`, `@fit/db` — NEVER `apps/api`. ✅
- `ExtractionService` is NOT hosted in `packages/extraction` (would violate scope:extraction → scope:infra ban). ✅

## Reversibility
`reversible` — the promotion is a mechanical code-move with re-pointed imports; the `/normalize` route behavior is byte-for-byte preserved (SC4). Reverting means moving the files back and re-adding local providers.
