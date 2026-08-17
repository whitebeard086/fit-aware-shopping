---
phase: 3
slug: extension-fixture-demo
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-17
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1 (via @nx/vitest) |
| **Config file** | Per-project vitest.config.mts |
| **Quick run command** | `pnpm nx test <affected-project>` |
| **Full suite command** | `pnpm nx run-many -t test` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm nx test <affected-project>`
- **After every plan wave:** Run `pnpm nx run-many -t test`
- **Before `/gsd-verify-work`:** Full suite green + manual E2E check (extension on fixture page)
- **Max feedback latency:** ~30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 0 | R005 | — | N/A | unit | `pnpm nx test extension -- --testPathPattern=extract` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 0 | R005 | — | N/A | unit | `pnpm nx test api-client -- --testPathPattern=fit` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 0 | R005 | T-3-01 | Shadow DOM isolation; no innerHTML with untrusted data | integration | Manual import audit | ❌ W0 | ⬜ pending |
| 03-02-01 | 02 | 1 | R007 | — | N/A | unit | `pnpm nx test web -- --testPathPattern=profile` | ❌ W0 | ⬜ pending |
| 03-02-02 | 02 | 1 | R007 | — | N/A | unit | `pnpm nx test extension -- --testPathPattern=profile` | ❌ W0 | ⬜ pending |
| 03-02-03 | 02 | 1 | R007 | T-3-02 | JWT in chrome.storage.session; no localStorage | integration | Manual E2E verification | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/extension/vitest.config.mts` — extension test config
- [ ] `apps/web/vitest.config.mts` — web app test config
- [ ] `packages/api-client/vitest.config.mts` — api-client test config
- [ ] `packages/api-client/src/__tests__/` — api-client unit tests
- [ ] WXT + React deps for extension; Next.js + shadcn for web

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Fit logic never runs in browser | R005 | Import audit — must verify no @fit/fit-engine or @fit/measurements imports in extension | `grep -r "@fit/fit-engine\|@fit/measurements" apps/extension/` — should return nothing |
| Both surfaces hit same API | R007 | E2E flow — create profile in web app, use it in extension | Create profile via web app, open fixture page, click Check My Fit, verify same profile available |
| Chrome Side Panel opens from floating button | R005 | Requires real browser | Install extension, open fixture page, click floating button, verify side panel opens |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
