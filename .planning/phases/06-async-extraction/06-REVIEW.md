---
status: issues
phase: "06"
depth: standard
files_reviewed: 10
files_reviewed_list:
  - apps/api/src/app/extraction/extraction.controller.ts
  - packages/extraction-core/src/dto/extraction-result.dto.ts
  - apps/worker/src/app/extraction.processor.ts
  - packages/extraction-core/src/extraction-cache.service.ts
  - apps/worker/src/app/playwright-extraction.ts
  - docker/docker-compose.yml
  - packages/ai-extraction/src/image-fetch.ts
  - packages/extraction/src/temu/temu.adapter.ts
  - packages/extraction-core/src/jobs.dto.ts
  - docker/worker/Dockerfile
critical: 0
warning: 0
info: 3
total: 3
---

# Phase 06 (async-extraction) — Re-Review Report (Iteration 3, final)

**Reviewed:** 2026-08-23
**Depth:** standard
**Files Reviewed:** 10
**Status:** issues (all 6 fixed findings confirmed resolved; no critical/warning regressions; 3 minor info-level observations remain — see Info section)

## Summary

Automated re-review (iteration 3, final pass) of the 10 in-scope source files. All six previously-fixed findings — **CR-1** (SSRF allow-list + worker-side `canHandle` guard), **WR-1** (cache-recovery key mismatch), **WR-2** (`finally` undefined-browser TDZ), **WR-3** (root worker user), **WR-4** (`networkidle` hang), and **WR-5** (strict-mode click throw) — are confirmed still resolved in the current code, and no new bugs, security vulnerabilities, or critical/warning-quality regressions were introduced.

Additionally, one of the four prior info items — **IN-03** (the `UNSUPPORTED_URL` fail payload omitting required `ExtractionMetaDto` fields) — has since been resolved in the current code: the payload now includes `extractorVersion: ''` and `parserVersion: ''`, satisfying the `@IsString()` contract. This leaves **three** outstanding info-level observations (IN-01, IN-02, IN-04), all non-blocking and out of auto-fix scope.

Net current state: 0 critical, 0 warning, 3 info.

## Verification of the 6 Fixed Findings (all RESOLVED)

### CR-1 (SSRF) — RESOLVED ✅
- `packages/extraction-core/src/jobs.dto.ts:27-69` — `CreateJobDto.url` is rejected at the API boundary (422) unless it is `https:` and its host matches `MARKETPLACE_URL_ALLOWLIST` (`temu → ['.temu.com']`). Non-allow-listed `marketplace` values also fail (no allow-list entry).
- `apps/worker/src/app/extraction.processor.ts:49-74` — `process()` builds `new TemuAdapter()` and, when `!adapter.canHandle(job.data.url)`, returns a completed `fail:true` (`UNSUPPORTED_URL`) result **before** any `this.playwright.extract(...)` / browser launch. `canHandle` → `isTemuGoodsUrl` enforces `host ∈ {temu.com, *.temu.com}` + path `/goods.html` + numeric `goods_id`. No browser is ever pointed at a non-allow-listed host.

### WR-1 (cache-recovery key mismatch) — RESOLVED ✅
`extraction.processor.ts:82-95` — after `normalize`, the worker recomputes `realProductKey = sha256(\`${raw.marketplace}:${raw.url}\`)` from the worker-derived (`page.url()`, post-redirect) values and overwrites the `jobId→productKey` mapping via `redisMapping.setJobProductKey(job.id, realProductKey)`. This matches the key `ExtractionService.normalize` uses to write the Phase-5 cache row, so `GET /v1/extraction/jobs/:id` cache-fallback (`extraction-cache.service.ts:102` `readLatestByProductKey`) now resolves the cached result. `job.id` is guarded against `undefined`.

### WR-2 (undefined `browser` in `finally`) — RESOLVED ✅
`playwright-extraction.ts:46` declares `let browser: Browser | undefined;` with `chromium.launch()` inside `try`; `finally:99` guards `if (browser) await browser.close();`. A launch failure no longer masks the original error with a TDZ `ReferenceError`.

### WR-3 (worker ran as root) — RESOLVED ✅
`docker/worker/Dockerfile:41-81` — adds `playwright` group/user (`addgroup -S playwright && adduser -S playwright -G playwright`), `chown -R playwright:playwright /app`, `ENV HOME=/home/playwright`, and `USER playwright` before `CMD`. docker-compose.yml has no `user:` override, so the Dockerfile `USER` stands.

### WR-4 (`networkidle` hang) — RESOLVED ✅
`playwright-extraction.ts:57-60` — `page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })` followed by a bounded, non-fatal `waitForSelector(CHART_SELECTOR, { timeout: 10_000 }).catch(() => {})`. No `networkidle` wait.

### WR-5 (strict-mode click throw) — RESOLVED ✅
`playwright-extraction.ts:85-89` — reveal click uses `page.getByText(text, { exact: true }).first().click({ timeout: 5_000 })` (first-match scoped, strict mode suppressed) inside `try/catch`; a failed reveal degrades to re-reading the DOM and does not fail the job.

## Prior Info Items

### IN-03 — RESOLVED in current code ✅
`extraction.processor.ts:66-72` — the `UNSUPPORTED_URL` `extraction` payload now includes `extractorVersion: ''` and `parserVersion: ''`, satisfying the required `@IsString()` fields of `ExtractionMetaDto`. No longer an open item.

## Info

### IN-01: Size-chart selector string duplicated between worker and adapter
**File:** `apps/worker/src/app/playwright-extraction.ts:28` and `packages/extraction/src/temu/temu.adapter.ts:49`
**Issue:** `CHART_SELECTOR = 'table, [class*="sizeGuide"], [class*="size-guide"]'` is defined identically in both files. Drift risk if the selector ever changes.
**Fix:** Hoist the selector to a shared constant in `@fit/extraction` and import it in both places.

### IN-02: `ctx.url` captured once and not refreshed after a click-reveal navigation
**File:** `apps/worker/src/app/playwright-extraction.ts:66`
**Issue:** `ctx.url` is set to `page.url()` once after initial navigation. `ctx.refresh()` (lines 68-71) only re-parses the DOM document, not the URL, so a click that triggers an SPA route change would leave `ctx.url` stale and `TemuAdapter.extractProduct` would derive `externalId` (`goodsIdFromUrl`) from the pre-click URL. Low risk (Temu size-guide reveal is typically an in-page modal/accordion, not a navigation) and pre-existing — not introduced by the 6 fixes.
**Fix:** Re-read `page.url()` inside `ctx.refresh()` and expose it as the current `url`.

### IN-04: Redirect-following is not pinned to the allow-list (residual SSRF hardening)
**File:** `apps/worker/src/app/playwright-extraction.ts:57`
**Issue:** `page.goto(url)` follows server-side redirects automatically. The allow-list only constrains the client-submitted host (`*.temu.com`); a malicious/open-redirect response from an allow-listed host could navigate the headless browser to an arbitrary (e.g. internal) host. This is an accepted trade-off of host-allowlisting (the original CR-1 fix deliberately chose it) and is contained by the browser only ever being reachable from a vetted marketplace origin, but it remains a defense-in-depth gap.
**Fix (optional):** After `goto`, re-validate `page.url()` against `isTemuGoodsUrl`/`MARKETPLACE_URL_ALLOWLIST` and abort navigation if the post-redirect host leaves the allow-list.

---

_Reviewed: 2026-08-23T00:00:00Z_
_Reviewer: the agent (gsd-code-reviewer) — re-review iteration 3 (final)_
_Depth: standard_
