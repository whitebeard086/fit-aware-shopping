# Extractor Versioning Policy

**Purpose:** Document the version constants that drive the version-in-key cache invalidation mechanism (Phase 5 D-10/D-13), when to bump each, and the manual escape hatch.

---

## Version Constants

| Constant | Location | Current Value | Scope |
|----------|----------|---------------|-------|
| `EXTRACTOR_VERSION` | `packages/extraction/src/types.ts` | `0.1.0` | Adapter output shape (TemuAdapter, future adapters) |
| `PARSER_VERSION` | `packages/measurements/src/lib/types.ts` | `1.0.0` | Deterministic chart-text parser (`normalizeChart`) |
| `ENGINE_VERSION` | `packages/types/src/lib/evaluation.ts` | `1.0.0` | Fit scoring engine (`fit-engine`) |
| `GEMINI_MODEL` | `packages/ai-extraction/src/provider.ts` | `gemini-3.6-flash` | Vision AI model used for image-chart extraction |

## Version-in-Key Cache Invalidation

The extraction cache key is a 4-part composite:

```
productKey + extractorVersion + parserVersion + aiModelVersion
```

Where `aiModelVersion` is `GEMINI_MODEL` for image-chart extractions or `''` (empty sentinel) for deterministic text extractions.

When any version constant changes, the cache key changes automatically — stale cached results are never replayed. New extractions use the new version and write to the new key.

## When to Bump

| Change | Constant to Bump | Rationale |
|--------|-----------------|-----------|
| Adapter output shape changes (e.g., new fields, different size label format) | `EXTRACTOR_VERSION` | Cached results have the old shape; re-extraction needed |
| Parser logic changes (e.g., new measurement types, different normalization) | `PARSER_VERSION` | Cached results were parsed with old logic |
| Scoring engine changes (e.g., new fit algorithm, different confidence calculation) | `ENGINE_VERSION` | Re-evaluation needed (note: engine version is NOT in the cache key — re-evaluation happens on read, not re-extraction) |
| Vision model change (e.g., different Gemini model) | `GEMINI_MODEL` | Image-chart extractions used the old model |

## Manual Escape Hatch: `/reprocess`

When a version bump leaves stale cached rows that the automatic invalidation doesn't catch (e.g., a bug in the version constant itself), use the `POST /v1/extraction/reprocess` endpoint:

```bash
# Invalidate + re-enqueue for a specific product
curl -X POST http://localhost:3000/v1/extraction/reprocess \
  -H 'Content-Type: application/json' \
  -d '{"marketplace": "temu", "url": "https://www.temu.com/goods.html?goods_id=12345"}'

# Invalidate only (no re-enqueue — worker needs a URL)
curl -X POST http://localhost:3000/v1/extraction/reprocess \
  -H 'Content-Type: application/json' \
  -d '{"productKey": "abc123def456"}'
```

## What NOT to Do

- **No TTL sweep:** Version-in-key invalidation is the primary mechanism. Adding a TTL sweep would create a second invalidation path that could conflict.
- **No row pruning:** Old version rows are harmless (they're never matched by new cache keys). Pruning adds complexity without benefit.
- **No LLM negative-cache/backoff:** The vision provider's rate limits are handled by the extraction pipeline's retry logic, not by a separate cache layer.

---

## Related

- `packages/extraction-core/src/extraction-cache.service.ts` — cache read/write with version-in-key
- `packages/extraction-core/src/extraction.service.ts` — cache key construction
- `apps/api/src/app/extraction/extraction.controller.ts` — `/reprocess` endpoint
- `docs/V1_DONE_MANUAL_CHECKLIST.md` — manual verification checklist
