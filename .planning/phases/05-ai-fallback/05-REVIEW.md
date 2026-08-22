---
phase: 05-ai-fallback
reviewed: 2026-08-22T00:00:00Z
depth: standard
files_reviewed: 19
files_reviewed_list:
  - packages/ai-extraction/src/image-fetch.ts
  - packages/ai-extraction/src/image-fetch.spec.ts
  - apps/api/src/app/extraction/extraction.service.ts
  - packages/ai-extraction/src/provider.ts
  - packages/ai-extraction/src/diagnostics.ts
  - packages/ai-extraction/src/index.ts
  - packages/ai-extraction/src/validate.ts
  - packages/ai-extraction/src/vision-schema.ts
  - packages/ai-extraction/src/retry.ts
  - packages/ai-extraction/src/mock.ts
  - packages/api-client/src/types.ts
  - packages/db/prisma/schema.prisma
  - apps/api/src/app/extraction/fail-closed.spec.ts
  - apps/api/src/app/extraction/extraction.e2e-spec.ts
  - apps/api/src/app/extraction/extraction.integration.e2e-spec.ts
  - apps/api/src/app/extraction/extraction.controller.ts
  - apps/api/src/app/extraction/extraction-cache.service.ts
  - apps/api/src/app/extraction/dto/extraction-result.dto.ts
  - apps/api/src/app/extraction/extraction.module.ts
findings:
  critical: 0
  blocker: 0
  warning: 0
  info: 3
  total: 3
status: issues_found
---

# Phase 05: Code Review Report (re-review iteration 3)

**Reviewed:** 2026-08-22T00:00:00Z
**Depth:** standard
**Files Reviewed:** 19
**Status:** issues_found (0 critical / 0 warning; 3 info — all reported fixes VERIFIED, residual items are low-severity quality notes, no SSRF bypass or fail-open behavior found)

## Summary

This re-review focused on the four reportedly-fixed items (CR-01 DNS-rebinding pin, WR-02 IPv6/private coverage, WR-01 preserved `ImageFetchError.code`, IN-01 pin test) plus a sweep for new SSRF bypasses (decimal/hex/zero-padded IPs, IPv6 forms, redirect tricks, residual rebinding, fail-open, error-handling regressions) and test hermeticity.

**All four fixes are correctly and completely implemented.** I traced the undici integration: `buildPinnedDispatcher` returns an `Agent` whose `connect.lookup` ignores the runtime hostname and returns the validated `{address, family}` objects; undici forwards that `connect` option into `net.connect`, and Node's `net` honors the array-of-`{address,family}` shape (identical to `dns.lookup({all:true})`). The pin is therefore functionally effective, not merely fail-closed. Every redirect hop rebuilds and re-pins the dispatcher, and the SSRF guard re-validates each hop.

No new critical/warning issues were found. Three INFO-level quality/robustness notes remain (none block shipping).

## Verified Fixes

- **CR-01 (DNS-rebinding TOCTOU SSRF)** — `image-fetch.ts:164-179` builds an undici `Agent` whose `connect.lookup` returns the exact validated addresses and ignores the hostname; the guard resolves once (`assertHostNotPrivate`) and the socket is pinned to that address (lines 214-222). Confirmed via undici `agent.js`/`connect.js`/`client.js` that the `connect.lookup` reaches `net.connect` and is honored. Each redirect hop re-resolves + re-pins (no residual rebinding window).
- **WR-02 (IPv6 / private coverage)** — `isPrivateIp` (`image-fetch.ts:98-108`) delegates to `ipaddr.process(ip).range() !== 'unicast'`, failing safe on unparseable/loopback/private/linkLocal/uniqueLocal/unspecified/multicast/reserved and IPv4-mapped forms. Confirmed coverage for `127.0.0.1`, `10/172.16/192.168`, `169.254.169.254`, `::1`, `fe80::`, `fd00::`, and `::ffff:127.0.0.1`.
- **WR-01 (preserve `ImageFetchError.code`)** — `extraction.service.ts:134` sets `visionReason = err instanceof ImageFetchError ? err.code : 'IMAGE_UNREADABLE'`, so `IMAGE_TOO_LARGE` now propagates to the diagnostic instead of collapsing to `IMAGE_UNREADABLE`. `ImageFetchError.code` is `'IMAGE_UNREADABLE' | 'IMAGE_TOO_LARGE'`, both valid `VisionFailReason`.
- **IN-01 (pin test)** — `image-fetch.spec.ts:273-317` mocks undici `Agent` to capture the pinned `connect.lookup` and asserts it returns the validated `PUBLIC_IP` even when invoked with an attacker-controlled hostname. Test is correct and meaningful.

## Narrative Findings (AI reviewer)

### IN-01: Redirect loop follows one more hop than documented (off-by-one, harmless)

**File:** `packages/ai-extraction/src/image-fetch.ts:38,209`
**Issue:** `MAX_REDIRECTS = 5` but the loop is `for (let hop = 0; hop <= MAX_REDIRECTS; hop++)`, i.e. 6 iterations. The code follows up to **6** redirects before throwing `IMAGE_UNREADABLE too many redirects`, contradicting the comment "Maximum number of redirect hops followed (each hop re-validated)" which implies 5. Each hop is re-validated against the SSRF guard, so this is not a security issue, but the behavior does not match the documented bound.
**Fix:** Change the condition to `hop < MAX_REDIRECTS` (so the original request plus up to 5 redirects = 6 fetches, erroring on the 6th redirect response), or update the comment to state 6.

```ts
for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
```

### IN-02: Degradation block after the catch is not wrapped — latent D-16 risk

**File:** `apps/api/src/app/extraction/extraction.service.ts:144-176`
**Issue:** The `try/catch` (lines 97-142) intentionally swallows all vision-branch errors so a 5xx never escapes (D-16). However `applyVisionFailure`, `computeConfidence`, `warningDiagnostic`, and `aiFallbackLogLine` run *after* the catch, outside its protection. Current code paths cannot throw (every `reason` is a valid `VisionFailReason` present in the diagnostic maps, and `finalResult.sizes` always exists), so this is not a live bug — but any future change (e.g. a new `VisionFailReason` not added to `VISION_DIAGNOSTIC_MESSAGES`, or `computeConfidence` receiving a shape missing `sizes`/`measurements`) would surface a 5xx and violate D-16.
**Fix:** Defensive — wrap the post-catch degradation + logging in a try/catch that maps any unexpected error to a fail-closed `IMAGE_UNREADABLE` (or assert the maps are exhaustive).

```ts
try {
  if (visionReason) {
    finalResult = this.applyVisionFailure(finalResult, visionReason);
  } else {
    // ... success path ...
  }
  this.logger.log(this.aiFallbackLogLine(...));
} catch {
  finalResult = this.applyVisionFailure(finalResult, 'IMAGE_UNREADABLE');
}
```

### IN-03: Test DNS mock defaults to `0.0.0.0`, a non-routable address that the guard itself blocks

**File:** `packages/ai-extraction/src/image-fetch.spec.ts:32-36` (and mirrored in `fail-closed.spec.ts:25-29`, `extraction.e2e-spec.ts:19-23`, `extraction.integration.e2e-spec.ts:20-24`)
**Issue:** The `vi.mock('node:dns/promises', ...)` factory defaults `lookup` to resolve to `0.0.0.0`. `isPrivateIp('0.0.0.0')` returns `true` (range `unspecified` ≠ `unicast`), so the SSRF guard would *block* it. The happy-path tests only pass because `beforeAll` overrides the mock to a real public IP (`93.184.216.34`). If any future test in these files runs before `beforeAll` or forgets the override (e.g. a new test added in the first `describe` block of `image-fetch.spec.ts`, which has no per-test override and relies solely on `beforeAll`), it would fail with `IMAGE_UNREADABLE private ip` for the wrong reason — a hermeticity trap that produces confusing failures rather than exercising the happy path.
**Fix:** Default the module-level mock to the public IP directly, so the "allowed" path is the default and overrides select the "blocked" cases:

```ts
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '93.184.216.34', family: 4 }]),
  ),
}));
```

---

_Reviewed: 2026-08-22T00:00:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
