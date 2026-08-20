---
phase: 05
slug: ai-fallback
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-20
---

# Phase 05 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ~4.1.0 (workspace via `@nx/vitest`); supertest for API e2e; `fast-check` for property tests |
| **Config file** | `apps/api/vitest.config.mts` (existing); new `packages/ai-extraction/vitest.config.mts` (Wave 0) |
| **Quick run command** | `pnpm --filter @fit/ai-extraction test` (unit); `pnpm --filter @fit/api test` (e2e) |
| **Full suite command** | `pnpm check` (nx run-many -t typecheck build test lint) |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm --filter @fit/ai-extraction test` + `pnpm --filter @fit/api test` (affected projects)
- **After every plan wave:** Run `pnpm check`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 05-01-01 | 01 | 1 | R009 | T-05-02 / T-05-03 | Vision trigger fires on `extractionMethod==='image-chart'` and on `fail:true` + `sizeChartImageUrl` (D-03); strict schema validation rejects fabricated cells | unit (mocked provider) | `pnpm --filter @fit/api test` | ❌ W0 | ⬜ pending |
| 05-01-02 | 01 | 1 | R009 | T-05-04 / T-05-05 | Invalid/ambiguous model output rejected; repair-prompt retry; 3-attempt cap → `fail:true` (D-14) | unit | `pnpm --filter @fit/ai-extraction test` | ❌ W0 | ⬜ pending |
| 05-02-01 | 02 | 2 | R010 | T-05-06 | Cache key = productKey + extractorVersion + parserVersion + aiModelVersion (`''` sentinel for deterministic rows) | unit | `pnpm --filter @fit/api test` | ❌ W0 | ⬜ pending |
| 05-02-02 | 02 | 2 | R010 | T-05-06 | Repeat evaluation → cache hit, LLM called once, `cachedAt` present (D-12); `rawInputHash` mismatch → miss-and-replace (D-10) | integration (real test DB) | `pnpm --filter @fit/api test` | ❌ W0 | ⬜ pending |
| 05-02-03 | 02 | 2 | R010 | T-05-06 | Version bump → different key → recompute; old rows inert (D-13); only `fail:false` cached (D-11) | unit + integration | `pnpm --filter @fit/api test` | ❌ W0 | ⬜ pending |
| 05-03-01 | 03 | 2 | R009 | T-05-01 | Env-gated: no `GEMINI_API_KEY` → `200 fail:true` + "AI fallback unavailable", no hang (D-15); network/429/5xx → `200 fail:true`, never 5xx (D-16) | unit + e2e | `pnpm --filter @fit/api test` | ❌ W0 | ⬜ pending |
| 05-03-02 | 03 | 2 | R009 | T-05-07 | Image fetch caps: timeout, byte cap, non-`image/*`, non-200 → clean `IMAGE_UNREADABLE`-class diagnostic (D-07/D-09) | unit | `pnpm --filter @fit/ai-extraction test` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/ai-extraction/vitest.config.mts` + package test scaffold — new package has no test config yet
- [ ] `packages/ai-extraction/src/mock.ts` — the mock `VisionChartExtractor` (D-15) must exist before service/e2e tests are written
- [ ] `apps/api/src/app/extraction/extraction-cache.service.spec.ts` — cache keying/hash unit tests
- [ ] `apps/api/src/app/extraction/extraction.service.spec.ts` — vision-branch orchestration with mocked provider+cache
- [ ] Image fixture for vision tests — the Phase 4 fixture set has no image-only chart *image*; add a small fixture image
- [ ] Migration applied to `docker-postgres-test-1` before cache integration tests run

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live Gemini smoke: real image-only chart → valid extraction via `GEMINI_API_KEY` | R009 | Requires a live LLM key + real marketplace chart; automated suite uses the mock provider (D-15) | Add `GEMINI_API_KEY` to `.env`, run the normalize e2e against a real image-only fixture, confirm `aiModelVersion` + `extractionConfidence` present and `extractionMethod` stays `image-chart` |
| `@google/genai` package legitimacy seam verdict | R009 | SUS verdict due to fresh publish date — human verification required | Confirm package ownership/legitimacy before live smoke; record in plan `checkpoint:human-verify` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** {pending / approved YYYY-MM-DD}