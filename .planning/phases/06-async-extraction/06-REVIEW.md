---
status: issues
phase: "06"
depth: standard
files_reviewed: 28
critical: 1
warning: 5
info: 4
total: 10
---

# Phase 06 (async-extraction) — Code Review Report

**Reviewed:** 2026-08-22
**Depth:** standard
**Files Reviewed:** 28
**Status:** issues

## Summary

This phase wires async extraction (BullMQ + worker + Playwright/TemuAdapter + Phase-5 cache fallback) across `apps/api`, `apps/worker`, and three `packages/*` modules. The code is well-structured and the SSRF-guarded image fetch (`fetchImageCapped`) is genuinely robust against DNS-rebinding/TOCTOU. However, one **critical SSRF** issue stands out: the worker performs a *real browser navigation* to **any** URL a client submits via `POST /v1/extraction/jobs`, with no host/marketplace allow-listing and no `canHandle` enforcement. Five warnings concern a cache-recovery correctness bug (productKey computed from two different URLs), a `finally` that can dereference an undefined browser, running the worker as root with `--no-sandbox`, and two robustness gaps in the Playwright path. Four info items cover test-reliability and minor quality issues.

---

## Critical Issues

### CR-1 (critical) — SSRF: worker navigates to arbitrary client-supplied URL (no host/marketplace allow-list, no `canHandle` check)

**Files:** `packages/extraction-core/src/jobs.dto.ts:10-24`, `apps/worker/src/app/extraction.processor.ts:39-45`, `apps/worker/src/app/playwright-extraction.ts:32-38`, `packages/extraction/src/temu/temu.adapter.ts:266` (extractProduct)

**Category:** security (SSRF)

`CreateJobDto` only validates `url` as *a well-formed URL* (`@IsUrl({ require_tld: false })`), so `http://127.0.0.1:1`, `http://169.254.169.254/...`, or `http://postgres:5432/...` all pass validation. The controller enqueues the job, and `ExtractionProcessor.process()` calls `this.playwright.extract(job.data.url, …)` **unconditionally** — it never checks `marketplace` against an allow-list and never calls `TemuAdapter.canHandle(url)` / `isTemuGoodsUrl(url)`. `PlaywrightExtraction.extract()` then issues `page.goto(url)` with a full headless Chromium against whatever host the client named.

Consequences:
- The worker will fetch content from internal/metadata endpoints and return extracted data to the same authenticated (or anonymous, since `@OptionalAuth`) caller — a textbook SSRF. The deliberately-included `jobs.e2e-spec.ts` "failed job" test (`url: 'http://127.0.0.1:1/never-reachable'`, line 223) even demonstrates the worker will happily navigate to a loopback address.
- Note the irony: `fetchImageCapped` (image-chart path) is carefully SSRF-guarded, but the *page* navigation — the more dangerous primitive — is unguarded.

**Fix:** Enforce a strict allow-list before the worker navigates. Either:
1. Validate `marketplace` against a known set and validate the URL host against the marketplace's expected domain(s) in `CreateJobDto` (e.g., `temu` ⇒ host ends with `.temu.com`), rejecting everything else with `422`; and/or
2. In `ExtractionProcessor.process()`, gate extraction with `if (!new TemuAdapter().canHandle(job.data.url)) { return <fail:true result or throw>; }`.

```ts
// jobs.dto.ts — restrict to known marketplace hosts
@Matches(/^https:\/\/([\w-]+\.)*temu\.com\//, { message: 'unsupported marketplace url' })
url!: string;
```
```ts
// extraction.processor.ts
const adapter = new TemuAdapter();
if (!adapter.canHandle(job.data.url)) {
  // fail closed: refuse to navigate to non-Temu URLs
  return { ...failResult, fail: true };
}
```

---

## Warnings

### WR-1 (warning) — Cache-recovery `productKey` mismatch breaks the "result never lost" guarantee

**Files:** `apps/api/src/app/extraction/extraction.controller.ts:56-59,70`, `packages/extraction-core/src/extraction.service.ts:37-40`, `apps/worker/src/app/normalize-mapper.ts:24`, `packages/extraction-core/src/redis-mapping.service.ts:24-30`

**Category:** bug (correctness / data-recovery)

The controller computes `productKey = sha256(\`${marketplace}:${url}\`).slice(0,12)` from the **client-submitted** `url` and stores it via `redisMapping.setJobProductKey(job.id, productKey)`. But the Phase-5 cache row is written by `ExtractionService.normalize`, which computes `productKey` from the **worker-derived** `dto.url` — and `normalize-mapper` sets `dto.url = raw.url`, where `raw.url = page.url()`, i.e. the **post-redirect / post-JS-navigation** final URL.

For Temu this routinely differs from the submitted URL (Temu appends tracking params client-side, and any redirect changes `page.url()`). When the BullMQ job is later evicted and `GET /v1/extraction/jobs/:id` falls back to `readLatestByProductKey(getJobProductKey(clientKey))`, the lookup uses the *client* key while the cache row was written under the *server* key → no match → `JOB_NOT_FOUND`, even though the result is cached. This directly violates R011/D-03 ("a finished result is NEVER lost").

**Fix:** Make the mapping key authoritative and consistent. The cleanest fix is to have the **worker** (which knows the real `productKey` after `normalize`) write the `jobId → productKey` mapping, instead of the controller guessing from the client URL. E.g. in `ExtractionProcessor.process()` after `normalize` returns, persist the `productKey` that `normalize`/`computeRawInputHash` actually used (expose it from `normalize` or recompute from the same `url`). Alternatively, have `getJob` recover by re-deriving the key from the job's stored `url` payload rather than a separate mapping.

### WR-2 (warning) — `playwright-extraction.ts` `finally` dereferences `browser` that may be `undefined`

**Files:** `apps/worker/src/app/playwright-extraction.ts:32-72`

**Category:** bug (exception handling)

```ts
const browser: Browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  ...
} finally {
  await browser.close();   // browser may be undefined if launch() threw
}
```

If `chromium.launch()` throws (no Chromium binary installed, sandbox/permission error), `browser` is never assigned, and the `finally` block executes `browser.close()` → `TypeError: Cannot read properties of undefined`, which **masks the original launch error** and produces a confusing stack. The job then "fails" for the wrong reason and retries pointlessly.

**Fix:** Guard the close:
```ts
} finally {
  if (browser) await browser.close();
}
```

### WR-3 (warning) — Worker runs as root with `--no-sandbox`

**Files:** `apps/worker/src/app/playwright-extraction.ts:27-30` (in-code comment acknowledging it; root cause in `docker/worker/Dockerfile`, referenced but outside the 28-file set)

**Category:** security / quality

The code comment explicitly states: *"the worker container … runs as root with NO non-root USER directive, so Chromium requires `--no-sandbox`"*. Running a headless browser as root with `--no-sandbox` removes Chromium's primary sandbox defense; combined with the SSRF in CR-1 (the browser fetches attacker-chosen URLs), this widens the blast radius of a compromised renderer to full container root.

**Fix:** Add a non-root `USER` in `docker/worker/Dockerfile` (e.g. create a `playwright` user, `chown` the app dir, run as that user) and drop `--no-sandbox`, relying on `--disable-dev-shm-usage` + a seccomp profile. If root remains temporarily required, at minimum document the deviation and limit network egress.

### WR-4 (warning) — `page.goto(..., { waitUntil: 'networkidle' })` can hang/timeout

**Files:** `apps/worker/src/app/playwright-extraction.ts:38`

**Category:** bug (robustness)

`waitUntil: 'networkidle'` resolves only after 500 ms of no network activity. Many e-commerce pages (Temu included) keep long-poll/analytics connections open, so `networkidle` may never fire and the navigation hits Playwright's default 30 s timeout, throwing and failing the job (and triggering retries). This is a flaky, environment-dependent failure mode for an otherwise-deterministic pipeline.

**Fix:** Use `waitUntil: 'domcontentloaded'` (or `'load'`) plus an explicit `timeout` and a capped wait for the size-chart selector, e.g.:
```ts
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
await page.waitForSelector(CHART_SELECTOR, { timeout: 10_000 }).catch(() => {});
```

### WR-5 (warning) — Playwright `page.click(\`text=…\`)` strict-mode can throw and fail the job

**Files:** `apps/worker/src/app/playwright-extraction.ts:57-65` (line 62)

**Category:** bug (robustness)

```ts
await page.click(`text=${JSON.stringify(text)}`);
```

`text="Size guide"` is not unique on a real Temu page (multiple elements can contain that string), and Playwright's strict locator mode throws if more than one element matches. That throw propagates out of `click`, is caught by `ExtractionProcessor.process()`'s `catch`, and the job is marked **failed → retried**, even though a non-fatal reveal fallback would have sufficed. The jsdom unit spec sidesteps this by simulating the click manually, so it never exercises the real strict-mode path.

**Fix:** Scope the click to the specific element located in the DOM, e.g. pass the matched element's selector or use a more specific locator; wrap the click in a `catch` so a failed reveal degrades to `dom`/`ssr-state` rather than failing the whole job.

---

## Info

### INFO-1 (info) — e2e mock `lookup` returns `0.0.0.0`, which the SSRF guard *blocks* (comment contradicts behavior)

**Files:** `apps/api/src/app/extraction/jobs.e2e-spec.ts:17-23`

**Category:** quality (test reliability / misleading)

The comment claims the mock makes "the SSRF guard resolve to a public IP," but it returns `{ address: '0.0.0.0', family: 4 }`. `isPrivateIp('0.0.0.0')` → `ipaddr.process('0.0.0.0').range()` is `'unspecified'` (≠ `'unicast'`) → **blocked**. So any code path that actually invokes `fetchImageCapped` in this suite would *fail closed*, not succeed — the mock does not demonstrate what the comment claims. (It happens not to be exercised by these `dom`-method job tests, so the gap is latent, but the misleading setup will confuse future maintainers.)

**Fix:** Either change the mock to a genuinely public IP (e.g. `93.184.216.34` / a documentation address) or correct the comment to state the guard is expected to block `0.0.0.0`.

### INFO-2 (info) — Duplicate image-chart URL detection logic in `TemuAdapter`

**Files:** `packages/extraction/src/temu/temu.adapter.ts:148-153` and `334-341`

**Category:** quality (duplication)

`findSizeGuideImageUrl(rawData)` is invoked both inside `composeSizeChart` (the rawData pass) and again after the click-reveal ladder. The two branches can each set `sizeChartImageUrl`/`extractionMethod = 'image-chart'`; the second call is effectively redundant with the first. Minor, but it's copy-paste logic that can drift.

**Fix:** Compute the image URL once (e.g. hoist the `rawData?.store?.sizeGuide?.show === 1` image detection above the ladder) and reuse the result.

### INFO-3 (info) — `JobStatusDto` uses a `.ts` lazy import, inconsistent with the rest of the package

**Files:** `packages/extraction-core/src/jobs.dto.ts:41`

**Category:** quality (consistency / portability)

```ts
result?: import('./dto/extraction-result.dto.ts').ExtractionResultDto;
```

Every other import in this package and its consumers uses the `.js` extension (NodeNext/bundler convention). The bare `.ts` specifier works under `tsc`/`vitest` but will break under runtimes/bundlers that resolve by emitted `.js` paths. Use the `.js` extension for consistency:
```ts
result?: import('./dto/extraction-result.dto.js').ExtractionResultDto;
```

### INFO-4 (info) — `docker-compose.yml` worker has no restart policy

**Files:** `docker/docker-compose.yml:54-75`

**Category:** quality (operational robustness)

The `worker` service has neither `restart: unless-stopped` nor a supervisor. If the worker process crashes (e.g. an unhandled error in the Playwright path, or the WR-2 masked-launch failure), the BullMQ queue silently stalls with no auto-recovery, and no alert is raised. The API and redis declare healthchecks but the worker's only healthcheck is a redis ping, which stays green even if the processor is dead.

**Fix:** Add `restart: unless-stopped` (or a process supervisor) and consider a liveness probe that reflects processor activity, not just Redis connectivity.

---

_Reviewed: 2026-08-22_
_Reviewer: gsd-code-reviewer (standard depth)_
