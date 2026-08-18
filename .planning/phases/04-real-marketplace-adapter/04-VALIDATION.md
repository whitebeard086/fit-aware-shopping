---
phase: 4
slug: real-marketplace-adapter
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-18
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 via `@nx/vitest` (workspace standard) |
| **Config file** | `packages/extraction/vitest.config.mts` (new; jsdom environment, `@fit/*` source aliases — api-client pattern) |
| **Quick run command** | `nx test extraction` (per-commit) |
| **Full suite command** | `pnpm check` (`nx run-many -t typecheck build test lint`) + `nx test api` for the e2e |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run `nx test extraction`
- **After every plan wave:** Run `pnpm check`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | R008 | — | Fixture adapter regression (7 existing tests migrate) | unit | `nx test extraction` → `fixture.adapter.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 2 | R008 | T-04-02 | RawProductData extraction from pruned fixture (rawData path) — `temu.adapter.test.ts` | unit (jsdom) | `nx test extraction` → `temu.adapter.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-02 | 02 | 2 | R008 | — | `parseChartText` + `normalizeChart` chain over composed sizeDesc lines — `raw-data.test.ts` | unit | `nx test extraction` → `raw-data.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-03 | 02 | 2 | R008 | — | `canHandle` strict matcher + goods_id → externalId — `temu.adapter.test.ts` | unit | `nx test extraction` → `temu.adapter.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-04 | 02 | 2 | R008 | T-04-02 | DOM fallback + size-guide click ladder + image-only detection + rawAttributes population — `temu.adapter.test.ts` | unit (synthetic) | `nx test extraction` → `temu.adapter.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-05 | 02 | 2 | R008 | — | Determinism: same fixture → deep-equal output | unit | `nx test extraction` (determinism spec) | ❌ W0 | ⬜ pending |
| 04-02-06 | 02 | 2 | R008 | — | Zero selector leakage (module-boundary gate) | lint gate | `nx lint extraction` | ❌ W0 | ⬜ pending |
| 04-03-01 | 03 | 3 | R008 | T-04-02 | `POST /v1/extraction/normalize` accepts RawProductData, returns sizes + diagnostics + metadata; 200 `fail:true` chart-hard; 422 malformed | e2e | `nx test api` → `extraction.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 04-03-02 | 03 | 3 | R008 | — | Evaluate `normalizedSizes` variant ≡ inline-normalized FitEvaluation | e2e | `nx test api` → extend `fit.e2e-spec.ts` | ❌ W0 | ⬜ pending |
| 04-04-01 | 04 | 4 | R008 | — | Extension dual-mode dispatch + side panel marketplace-agnostic | unit/e2e | `nx test extension` | ❌ W0 | ⬜ pending |
| 04-04-02 | 04 | 4 | R008 | — | Live-driven evaluation ≡ fixture-driven evaluation (success criterion 4) | e2e/manual | fixture e2e + owner live-page check (manual) | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/extraction/vitest.config.mts` — jsdom environment + `@fit/*` aliases (api-client pattern)
- [ ] `packages/extraction/src/__fixtures__/*.html` — pruned real captures (owner `checkpoint:human-verify` — BLOCKING) + synthetic edge cases
- [ ] `packages/extraction/src/__fixtures__/temu-hoodie-shirt-1.expected.json` — expected RawProductData oracle
- [ ] `apps/api/src/app/extraction/extraction.e2e-spec.ts` — normalize endpoint e2e
- [ ] eslint.config.mjs — `scope:extraction` depConstraint (onlyDependOnLibsWithTags: ['scope:pure'])
- [ ] `nx sync` — extension tsconfig reference to `packages/extraction` (see 02-04 precedent)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live-driven evaluation ≡ fixture-driven evaluation | R008 (success criterion 4) | Live Temu pages are anti-bot-blocked; cannot be automated | Owner opens a real Temu shirt product page, runs Check My Fit, compares result to the equivalent fixture-driven evaluation |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending