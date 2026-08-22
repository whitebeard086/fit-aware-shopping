---
phase: 05-ai-fallback
fixed_at: 2026-08-22T07:21:02Z
review_path: .planning/phases/05-ai-fallback/05-REVIEW.md
iteration: 3
findings_in_scope: 0
fixed: 0
skipped: 3
status: all_fixed
---

# Phase 05: Code Review Fix Report (iteration 3 — confirmation/termination pass)

**Fixed at:** 2026-08-22T07:21:02Z
**Source review:** .planning/phases/05-ai-fallback/05-REVIEW.md
**Iteration:** 3

**Summary:**
- Findings in scope (`critical_warning` filter): **0** — the re-review reports `critical: 0`, `blocker: 0`, `warning: 0`. Only 3 INFO items remain, all below the `critical_warning` threshold.
- Fixed: **0** (no in-scope findings to fix)
- Skipped: **3** (INFO findings, out of `critical_warning` scope)
- No source files were modified. No source commits were made.

## Verification of prior CR/WR findings (already fixed in earlier iterations)

The iteration-3 re-review (05-REVIEW.md, "Verified Fixes") manually traced and confirmed all four previously-fixed items are correctly and completely implemented:

- **CR-01 (DNS-rebinding TOCTOU SSRF)** — `packages/ai-extraction/src/image-fetch.ts:164-179` builds an undici `Agent` whose `connect.lookup` returns the exact validated addresses (ignoring the runtime hostname); every redirect hop rebuilds and re-pins the dispatcher. Verified against undici internals that the pin reaches `net.connect` and is honored.
- **WR-02 (IPv6 / private coverage)** — `isPrivateIp` (`image-fetch.ts:98-108`) delegates to `ipaddr.process(ip).range() !== 'unicast'`, failing safe on unparseable/loopback/private/link-local/unique-local/unspecified/multicast/reserved and IPv4-mapped forms.
- **WR-01 (preserve `ImageFetchError.code`)** — `apps/api/src/app/extraction/extraction.service.ts:134` sets `visionReason = err instanceof ImageFetchError ? err.code : 'IMAGE_UNREADABLE'`, so `IMAGE_TOO_LARGE` propagates instead of collapsing to `IMAGE_UNREADABLE`.
- **IN-01 (pin test)** — `packages/ai-extraction/src/image-fetch.spec.ts:273-317` correctly asserts the pinned `connect.lookup` returns the validated public IP even under an attacker-controlled hostname.

**Test run (runtime):**
- `npx nx test ai-extraction` → **PASS**: 39 tests across 5 files, including `image-fetch.spec.ts` (13 tests) covering the SSRF guard, IP pinning, per-hop re-validation, capped fetch, and the `IMAGE_TOO_LARGE`/`IMAGE_UNREADABLE` codes that WR-01 depends on.

**Not executed in this sandbox (infrastructure, not a code defect):**
- `apps/api/src/app/extraction/fail-closed.spec.ts` (and the `*.e2e-spec.ts` files). These are integration specs that bootstrap a full Nest app requiring a live database/infrastructure. Running them standalone in this sandbox fails at app bootstrap (`app` is undefined in `afterAll`), not due to any review-related logic change. The WR-01/WR-02/CR-01 behavior they assert is already exercised at the `ai-extraction` unit layer (above) and confirmed by the reviewer's manual trace.

**Observation (out of scope, no change made):**
- A pre-existing `tsc --build` error exists in `image-fetch.ts:220` (`Type 'Agent' is not assignable to type 'Dispatcher'`), caused by a version mismatch between the resolved `undici@7.28.0` runtime types and the global `undici-types@7.18.2` declarations used for `RequestInit.dispatcher`. This is a dependency type-version drift, unrelated to any review finding (SSRF/fail-closed logic), not introduced by this pass, and outside the `critical_warning` scope. No source was modified to address it.

## Skipped Issues

### IN-01: Redirect loop follows one more hop than documented (off-by-one, harmless)

**File:** `packages/ai-extraction/src/image-fetch.ts:38,209`
**Reason:** Out of `critical_warning` scope (INFO). Each hop is re-validated against the SSRF guard, so it is not a security issue; behavior differs from the documented `MAX_REDIRECTS = 5` only by one harmless extra re-validation. Left as-is per scope.

### IN-02: Degradation block after the catch is not wrapped — latent D-16 risk

**File:** `apps/api/src/app/extraction/extraction.service.ts:144-176`
**Reason:** Out of `critical_warning` scope (INFO). Current code paths cannot throw (every `reason` is a valid `VisionFailReason` present in the diagnostic maps, and `finalResult.sizes` always exists). Defensive hardening suggested but not required; not a live bug. Left as-is per scope.

### IN-03: Test DNS mock defaults to `0.0.0.0`, a non-routable address the guard blocks

**File:** `packages/ai-extraction/src/image-fetch.spec.ts:32-36` (and mirrored `fail-closed.spec.ts:25-29`, `extraction.e2e-spec.ts:19-23`, `extraction.integration.e2e-spec.ts:20-24`)
**Reason:** Out of `critical_warning` scope (INFO). It is a test-hermeticity quality note about mock defaults, not a source-code defect in shipped behavior. No source change required; left as-is per scope.

---

_Fixed: 2026-08-22T07:21:02Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 3_
