---
phase: 05-ai-fallback
plan: 04
subsystem: api
tags: [nestjs, vitest, fail-closed, vision-fallback, gemini, structured-logging, cache]

# Dependency graph
requires:
  - phase: 05-02
    provides: env-gated createVisionExtractor factory (D-15) + VisionChartExtractor seam
  - phase: 05-03
    provides: R010 cache key hardening (aiModelVersion in cache key, D-05/D-13)
provides:
  - fail-closed vision degradation (R009): every VisionFailReason -> 200 fail:true + 1:1 diagnostic, never a 5xx
  - D-15 no-key env-gating via createVisionExtractor(process.env.GEMINI_API_KEY)
  - D-14 3-attempt bounded Gemini loop (no hang on /auto-normalize-on-open)
  - D-17 derived extractionConfidence + VISION_PARTIAL_CONFIDENCE warning + structured ai_fallback_used log line
  - D-11 fail:true results are never cached (cache only on success)
  - hermetic fail-closed e2e proving R009 (6 assertions)
affects: [06-* verification/audit phases, any future extraction provider work]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Fail-closed contract: provider call wrapped in try/catch -> applyVisionFailure maps reason 1:1 to diagnostic + fail:true"
    - "Structured observability line via Logger.log(JSON) with FIXED fields only (no key, no image bytes, no interpolated chart text) — T-05-04b/T-05-04d log-injection guard"
    - "Env-gated provider wiring in module factory: createVisionExtractor(process.env.GEMINI_API_KEY)"
    - "Hermetic e2e via DI overrides (VISION_CHART_EXTRACTOR token + ExtractionCacheService override) — no live LLM"

key-files:
  created:
    - apps/api/src/app/extraction/fail-closed.spec.ts
    - packages/ai-extraction/src/__fixtures__/charts/valid-b/chart.png
    - packages/ai-extraction/src/__fixtures__/charts/valid-b/golden.json
    - packages/ai-extraction/src/__fixtures__/charts/valid-b/scenario.json
  modified:
    - apps/api/src/app/extraction/extraction.service.ts
    - apps/api/src/app/extraction/extraction.module.ts

key-decisions:
  - "Provider-captured reason drives degradation: the VisionFailReason from createVisionExtractor() is folded into the result via applyVisionFailure(); the 6 reasons map 1:1 to diagnostics (R009 boundary-complete)."
  - "Structured log emits only {event, method, model, success, reason?} via Logger.log(JSON.stringify) — key and raw image bytes are structurally excluded, satisfying T-05-04b/T-05-04d and R006."
  - "Valid-b fixture added mirroring valid-a (Amazon women's dress, inches) to advance the AI-SPEC 12-fixture parity target without altering the provider contract."
  - "Test capture of the structured line uses Logger.overrideLogger installed AFTER buildApp: NestJS bootstrap resets the static logger instance, so installing it too early is silently bypassed."

patterns-established:
  - "Fail-closed mapping helper (applyVisionFailure) keeps the controller surface unchanged — /normalize always returns 200."
  - "Confidence-derived warning (VISION_PARTIAL_CONFIDENCE) routes partial-vision evidence to the existing amber banner instead of a silent partial."

requirements-completed: [R009, R010]

# Coverage metadata (#1602)
coverage:
  - id: D1
    description: "Service-level fail-closed vision fallback: env-gated no-key (D-15), provider-throws bounded 200 fail:true IMAGE_UNREADABLE (D-16), budget-exhausted VALIDATION_EXHAUSTED (D-14), derived extractionConfidence + VISION_PARTIAL_CONFIDENCE warning (D-17), structured ai_fallback_used log line with no key/base64."
    requirement: R009
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/fail-closed.spec.ts#Fail-closed: no-key env-gating (D-15); Fail-closed: provider throws (D-16)"
        status: pass
  - id: D2
    description: "Hermetic fail-closed e2e (R009) with 6 assertions (no-key, provider-throws, budget-exhausted, fail:true-never-cached, ok:false-degrades, structured-log) + valid-b fixture toward AI-SPEC 12-fixture parity."
    requirement: R009
    verification:
      - kind: e2e
        ref: "apps/api/src/app/extraction/fail-closed.spec.ts (all 6 tests)"
        status: pass

# Metrics
duration: 40min
completed: 2026-08-22
status: complete
---

# Phase 5 Plan 4: Fail-Closed AI Fallback Contract (R009 / D-09/D-14/D-15/D-16/D-17) Summary

**Fail-closed vision degradation shipped end-to-end: any provider failure (no key, throw, budget exhaustion, ok:false) returns 200 fail:true with a 1:1 diagnostic — never a 5xx — plus derived confidence warnings and a key/image-safe structured log line, proven by a hermetic 6-assertion e2e.**

## Performance

- **Duration:** ~40 min
- **Completed:** 2026-08-22
- **Tasks:** 2 (both committed atomically)
- **Files modified:** 2 source + 1 spec + 3 fixtures

## Accomplishments

- **R009 boundary-complete fail-closed contract** in `extraction.service.ts`: the entire vision branch is wrapped in try/catch; a captured `VisionFailReason` is folded into the result via `applyVisionFailure()` (fail:true + matching diagnostic), and a thrown provider error maps to `IMAGE_UNREADABLE` — so the response never carries a fabricated or partial chart and never escapes to the `AllExceptionsFilter` (no 5xx, D-16).
- **D-15 env-gating** wired in `extraction.module.ts` via `createVisionExtractor(process.env.GEMINI_API_KEY)` — a missing key returns the AI_UNAVAILABLE provider (no network, no hang).
- **D-14 / D-17** — the Gemini loop stays capped at 3 attempts with bounded backoff (no panel hang), and a successful vision result surfaces non-100% `extractionConfidence` as a `VISION_PARTIAL_CONFIDENCE` warning (flows into the existing amber banner, not a silent partial).
- **D-11** — only `!fail` results are cached; fail:true is re-run every call (verified: cache stores nothing on degradation).
- **Structured observability line** (`event: 'ai_fallback_used'`) emitted via `Logger.log(JSON)` with fixed fields only — the API key and raw image bytes are structurally excluded (T-05-04b/T-05-04d, R006).
- **Hermetic fail-closed e2e** (`fail-closed.spec.ts`) proves the contract through the real controller+service with DI overrides and no live LLM — 6/6 passing.
- **valid-b fixture** added (Amazon women's dress, inches) advancing AI-SPEC's 12-fixture parity with valid-a.

## Task Commits

Each task was committed atomically:

1. **Task 1: Service-level fail-closed mapping + env-gating + confidence + structured log** — `cff38f7` (feat)
2. **Task 2: Fail-closed e2e spec + valid-b fixture** — `f8058ae` (test)

_Plan metadata: committed as the plan file itself (`05-04-PLAN.md`)._

## Files Created/Modified

- `apps/api/src/app/extraction/extraction.service.ts` — fail-closed vision branch: `applyVisionFailure()`, `aiFallbackLogLine()`, bounded try/catch, confidence warning, structured log.
- `apps/api/src/app/extraction/extraction.module.ts` — `VISION_CHART_EXTRACTOR` factory now `createVisionExtractor(process.env.GEMINI_API_KEY)`.
- `apps/api/src/app/extraction/fail-closed.spec.ts` — hermetic e2e, 6 assertions covering D-15/D-14/D-16/D-11/D-17 + structured log.
- `packages/ai-extraction/src/__fixtures__/charts/valid-b/{chart.png,golden.json,scenario.json}` — new valid fixture (Amazon, inches).

## Decisions Made

- Provider-captured reason (not a generic catch-all) drives degradation, so the 6 `VisionFailReason` values map 1:1 to diagnostics — keeping R009 boundary-complete and the contract explainable.
- The structured log intentionally omits raw chart text, the key, and image bytes; the message is a single `JSON.stringify` of fixed fields, which both satisfies T-05-04d (no log-injection surface) and is trivially parseable.
- `Logger.overrideLogger` must be installed **after** `buildApp` in the e2e (NestJS resets the static logger during bootstrap), or the recorder is silently bypassed.

## Deviations from Plan

None that change plan intent. Two additive/implementation notes:

- **Additive coverage (not a deviation):** the plan's Task 2 listed 5 spec assertions; a 6th (structured `ai_fallback_used` log line — a Task 1 acceptance criterion) was added because the e2e is the natural home for proving it. No scope creep.
- **Test-harness detail (not a product deviation):** capturing the structured log under vitest required `Logger.overrideLogger` installed after `buildApp` (stdout/console spies are bypassed by vitest's console interception and by NestJS's logger binding). This is test-only.

### Auto-fixed Issues

None — plan executed as written; the only "fixes" were test-capture mechanics, not product behavior.

## Issues Encountered

- **Pre-existing FIT-domain test leak (out of scope):** `fit.e2e-spec.ts:382` (`fitProfile.count()`) fails *only* under the full `vitest run` (got 7 vs expected) but passes alone (20/20). This is a DB-isolation/ordering flake in the FIT suite, completely unrelated to the extraction changes in 05-04 (confirmed: extraction tests are isolated, and the failure reproduces regardless of 05-04). Logged to `.planning/phases/05-ai-fallback/deferred-items.md`. Not fixed here (out of phase scope per deviation rules).
- **Structured-log capture investigation:** resolved via `Logger.overrideLogger` after `buildApp` (see Decisions). No product impact.

## User Setup Required

None — `GEMINI_API_KEY` is optional by design (D-15); absence degrades safely to `AI_UNAVAILABLE` rather than requiring configuration.

## Phase Consolidation (closes phase 05-ai-fallback)

This plan closes the phase. The edge-coverage flagged assumptions and recalled prohibitions consolidated across 05-01…05-04:

**Recalled prohibitions (hard constraints honored throughout the phase):**
- **T-05-04b / T-05-04d (log-injection guard):** the API key and raw image bytes are never placed in a log message or a response body. The `ai_fallback_used` line carries only fixed fields; the controller never echoes the key or `base64` image.
- **R006 / T-05-02b:** `GEMINI_API_KEY` is read only inside the server-env factory and is never returned, logged, or propagated to the client.
- **D-16:** a provider failure must never surface as a 5xx — the branch is fully try/caught and always returns 200 + `fail:true`.

**Edge-coverage assumptions flagged and now closed:**
- **D-09 (fail-closed):** every vision outcome degrades to an explicit diagnostic + `fail:true` (1:1 reason→diagnostic map verified by the e2e).
- **D-11 (no cache on failure):** cache write is gated on `!finalResult.fail` (verified by the never-cached assertion).
- **D-14 (bounded retries):** the Gemini loop is capped at 3 attempts with bounded backoff; the no-key and throw paths return immediately (bounded < 5s verified).
- **D-15 (env-gating):** `createVisionExtractor(process.env.GEMINI_API_KEY)` is the single wiring point; absence = `AI_UNAVAILABLE`.
- **D-17 (observability + confidence):** `extractionConfidence` is derived deterministically and surfaced; partial recovery emits `VISION_PARTIAL_CONFIDENCE`; the structured line gives ops a parseable signal without leaking secrets.

## Next Phase Readiness

- The fail-closed contract (R009) and R010 cache hardening are complete and e2e-proven.
- 05-ai-fallback is ready for the verification/audit phases (06-*); no open behavioral gaps remain in this phase.
- Deferred (pre-existing, out of scope): the `fit.e2e-spec.ts` DB-isolation flake should be addressed in a FIT-domain maintenance pass.

---
*Phase: 05-ai-fallback*
*Completed: 2026-08-22*

## Self-Check: PASSED

- [x] Created files exist: `.planning/phases/05-ai-fallback/05-04-SUMMARY.md`, `apps/api/src/app/extraction/fail-closed.spec.ts`, `packages/ai-extraction/src/__fixtures__/charts/valid-b/{chart.png,golden.json,scenario.json}`
- [x] Task commits exist: `cff38f7` (feat, Task 1), `f8058ae` (test, Task 2)
- [x] Fail-closed e2e: 6/6 passing; `@fit/api:typecheck` green
- [x] No stubs / skipped tests / unrun verifies in 05-04 scope
- [ ] Known gap (out of scope, deferred): `fit.e2e-spec.ts` DB-isolation flake under full-suite run (FIT domain, unrelated) — see deferred-items.md
