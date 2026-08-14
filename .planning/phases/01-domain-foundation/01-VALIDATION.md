---
phase: 1
slug: domain-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-14
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 (via @nx/vitest 23.1.1) + fast-check 4.9.0 (property tests) |
| **Config file** | per-package `vitest.config.mts` (T02 pattern: `environment: 'node'`, include `{src,tests}/**/*.{test,spec}.*`) |
| **Quick run command** | `pnpm exec nx test fit-engine` / `pnpm exec nx test measurements` |
| **Full suite command** | `pnpm exec nx run-many -t typecheck build test lint` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm exec nx test <changed-pkg>`
- **After every plan wave:** Run `pnpm exec nx run-many -t typecheck build test lint`
- **Before `/gsd-verify-work`:** Full suite must be green; demo script run twice with byte-identical output
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| Wave 0 setup | — | 0 | R002/R003/R004 | T-1-01 | N/A — test infra | — | `pnpm add -D fast-check` + smoke specs | ❌ W0 | ⬜ pending |
| S02 convert | 01 | 1 | R003 | — | unit exactness, no silent unit inference | unit+property | `pnpm exec nx test measurements` | ❌ W0 | ⬜ pending |
| S02 normalize | 01 | 1 | R003 | T-1-01 (ReDoS) | per-row rejection w/ diagnostics | unit | `pnpm exec nx test measurements` | ❌ W0 | ⬜ pending |
| S03 scoring | 02 | 2 | R002 | — | deterministic, no random/network | unit+property | `pnpm exec nx test fit-engine` | ❌ W0 | ⬜ pending |
| S04 confidence | 03 | 3 | R004 | — | unavailable never silent match | unit | `pnpm exec nx test fit-engine` | ❌ W0 | ⬜ pending |
| S05 hardening | 04 | 4 | R002/R003/R004 | T-1-01..04 | ADR-004 isolation proof | integration | `pnpm exec nx lint fit-engine measurements` + demo | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/types/src/lib/smoke.spec.ts` — tiny spec so `nx test types` stops failing with "No test files found"
- [ ] `packages/fit-engine/src/lib/*.spec.ts` — FIT_ENGINE.md 13-area matrix + determinism/monotonicity properties + smoke spec
- [ ] `packages/measurements/src/lib/*.spec.ts` — convert/labels/normalize/parse unit + property tests
- [ ] `eslint.config.mjs` — T03 module-boundary gate (banned infra imports into scope:pure)
- [ ] Root devDep install: `pnpm add -D fast-check`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Demo script prints complete FitEvaluation with no infra running | R002 | Script execution is an observable end-to-end proof | Run `node tools/demo.mjs` twice; output byte-identical; no browser/API/DB/Redis/Playwright/LLM running |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
