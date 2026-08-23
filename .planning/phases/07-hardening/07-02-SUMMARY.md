---
phase: 07-hardening
plan: 02
subsystem: api
tags: [auth, redis, ioredis, lockout, jwt, refresh-token-rotation, denylist, vitest]

# Dependency graph
requires:
  - phase: 02-api
    provides: AuthService (register/login/refresh + signTokens rotation), AuthController routes, INVALID_CREDENTIALS enumeration-invariant envelope
  - phase: 07-plan-01
    provides: ErrorCodes.RATE_LIMITED and ErrorCodes.TOKEN_REVOKED constants (declared by the 07-01 tracer)
  - phase: 06-async-extraction
    provides: RedisMappingService as the repo's canonical ioredis client pattern (mirrored, deliberately deviated)
provides:
  - AuthSecurityService — Redis-backed lockout counters (fail:<scope>:<key> / lockout:<scope>:<key>) + refresh denylist (denylist:<jti>)
  - Entry pre-check lockout gate on register/login (429 RATE_LIMITED BEFORE argon2id verification; O(1) Redis reads when locked)
  - Refresh-token replay revocation: consumed jti denylisted with TTL = exact remaining lifetime (exp − now); replay → 401 TOKEN_REVOKED
  - Bounded-latency fail-open Redis degradation pattern (enableOfflineQueue:false + withTimeout(1s) loser-promise-safe wrapper) reusable by later plans (07-05 health probe)
  - apps/api/src/app/auth/auth-security.spec.ts — R012 boundary gate (threshold N/N+1, denylist replay, fail-open)
affects: [07-05-reprocess (reuses fail-open client pattern for /health Redis ping), verify-work (R012 auth coverage)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Dedicated ioredis client with enableOfflineQueue:false + bounded retryStrategy + connectTimeout — commands REJECT while disconnected instead of queueing forever (fail-open requires bounded latency)"
    - "withTimeout(ms) Promise.race wrapper with loser-promise no-op catch (void p.catch(() => {})) so late rejections never become unhandled rejections (Node ≥15 crash vector)"
    - "Entry pre-check isLocked gate before credential hashing — lockouts cost O(1) Redis reads"
    - "vi.mock('ioredis') in-memory fake with passthrough switch to the REAL class for unreachable-host bounded-latency authoring"

key-files:
  created:
    - apps/api/src/app/auth/auth-security.service.ts
    - apps/api/src/app/auth/auth-security.spec.ts
  modified:
    - apps/api/src/app/auth/auth.module.ts
    - apps/api/src/app/auth/auth.service.ts
    - apps/api/src/app/auth/auth.controller.ts

key-decisions:
  - "Deliberate deviation from the RedisMappingService mirror: maxRetriesPerRequest:null exists for BullMQ blocking commands and would make Redis-down ops hang forever, defeating try/catch fail-open — this client uses enableOfflineQueue:false + retryStrategy(times>2→null) + connectTimeout:2000 + withTimeout(1000ms)"
  - "Success during an active lock clears the lock early (clearFailures deletes BOTH counter and lock) — single-user V1 favors legitimate-user recovery over strict lock persistence; account-lock victim DoS accepted per D-01 discretion (T-07-02-04)"
  - "Refresh tokens missing jti/exp claims are rejected as INVALID_REFRESH_TOKEN — exact-TTL denylist computation needs both claims; tokens signed since Phase 2 always carry jti"
  - "Lockout defaults fixed at planner discretion: threshold 5 failures / 15-minute window, applied per-account-email AND per-IP independently"

patterns-established:
  - "Bounded-latency fail-open degradation contract: reject fast offline → timeout wrapper → warn + safe default; NEVER throw 500 from a security side-channel"
  - "Structured 429 reuse: auth lockout throws the same { code: 'RATE_LIMITED' } shape as the throttler guard"

requirements-completed: []  # R012 declared by plans 07-01..07-06; shared-ID gate keeps it open until the LAST declaring plan finishes

coverage:
  - id: A1
    description: "Brute-force lockout on register/login: blocked after threshold with structured 429, identical for unknown-email vs wrong-password (no enumeration)"
    requirement: R012
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#records failure N silently and throws structured 429 only on N+1"
        status: pass
      - kind: other
        ref: "INVALID_CREDENTIALS constant untouched (byte-identical envelope both failure paths — read apps/api/src/app/auth/auth.service.ts)"
        status: pass
    human_judgment: false
  - id: A2
    description: "Exact boundary semantics: failure N recorded without error, failure N+1 rejected 429 RATE_LIMITED, success clears counter AND active lock"
    requirement: R012
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#clearFailures resets BOTH the counter and the lock"
        status: pass
    human_judgment: false
  - id: A3
    description: "Entry pre-check: locked key short-circuits register/login BEFORE argon2id verification (isLocked contract asserted)"
    requirement: R012
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#pre-check contract: isLocked flips false -> true once the lock exists"
        status: pass
      - kind: other
        ref: "assertNotLocked() called before passwordHasher.hash/verify in register/login (code inspection)"
        status: pass
    human_judgment: false
  - id: A4
    description: "Refresh-token rotation revocation: consumed jti denylisted with TTL = exp − now; replay returns 401 TOKEN_REVOKED"
    requirement: R012
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#revoke marks the jti revoked; unrelated jti stays clean"
        status: pass
      - kind: unit
        ref: "AuthService.refresh denylist check ordered BEFORE signTokens (code inspection — order IS the replay protection)"
        status: pass
    human_judgment: false
  - id: A5
    description: "Bounded-latency fail-open: Redis outage resolves within ~1s/op (reject or timeout), never hangs, no unhandled rejections; real client vs closed port resolves within ~3.5s"
    requirement: R012
    verification:
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#resolves without throwing when Redis commands REJECT"
        status: pass
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#resolves via the timeout wrapper when a command NEVER settles (1007ms measured)"
        status: pass
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#late-rejecting loser promises do not become unhandled rejections"
        status: pass
      - kind: unit
        ref: "apps/api/src/app/auth/auth-security.spec.ts#real ioredis vs unreachable host (redis://127.0.0.1:1, <3.5s bound)"
        status: pass
    human_judgment: false

duration: 52 min
completed: 2026-08-23
---

# Phase 7 Plan 02: Auth Hardening Summary

Redis-backed brute-force lockout (per-account + per-IP, structured 429, entry pre-check before argon2id) plus refresh-token rotation with `jti` denylist revocation at exact remaining TTL — all failing open under bounded latency when Redis is down.

## Accomplishments

- **AuthSecurityService** (`auth-security.service.ts`): dedicated ioredis client (`enableOfflineQueue:false`, `lazyConnect`, `connectTimeout:2000`, bounded `retryStrategy`, silent `'error'` listener) exposing `recordFailure` / `isLocked` / `clearFailures` / `revoke` / `isRevoked` over one key scheme (`fail:<scope>:<key>`, `lockout:<scope>:<key>`, `denylist:<jti>`).
- **Wiring** (`auth.service.ts`, `auth.controller.ts`): `login(email, password, ip?)` / `register(email, password, ip?)` with `@Req()` IP threading; entry pre-check throwing 429 `RATE_LIMITED` before any hash work; failures/clears recorded on both acct+ip keys; `refresh` checks the denylist before `signTokens` and denylists the consumed `jti` for exactly `exp − now`.
- **Unit gate** (`auth-security.spec.ts`): 9 tests — threshold boundary (N silent / N+1 throws), ip↔acct independence, pre-check flip, success-clears-lock, denylist replay, rejecting fake, forever-pending fake (timeout wrapper fires ~1007ms), late-rejecting loser promise (no unhandled rejection), and a REAL client against `redis://127.0.0.1:1` resolving well inside the 3.5s bound.

## Deviations from Plan

- **[Rule 3 - Blocker] ESLint no-empty-function rejected the two mandated no-op callbacks** — Found during: Task 1 | Issue: `this.client.on('error', () => {})` and `void p.catch(() => {})` failed `@typescript-eslint/no-empty-function` (api:lint gate red). | Fix: added explanatory comment bodies inside each callback (the rule ignores functions containing comments) — semantics unchanged, intent documented in-code. | Files modified: `auth-security.service.ts` | Verification: `npx nx run api:lint` green | Commit: e315eb6.
- **[Rule 2 - Missing critical] Missing-jti/exp refresh guard added** — Found during: Task 2 | Issue: plan's exact-TTL computation (`exp − now`) and revoke need `jti` + `exp`; a malformed/legacy token lacking either would compute `NaN` TTL or denylist an undefined key. | Fix: treat missing `jti`/numeric `exp` as `INVALID_REFRESH_TOKEN` (same envelope as other invalid refresh paths; no information leak). | Files modified: `auth.service.ts` | Verification: typecheck + existing behavior preserved for well-formed tokens | Commit: aa85b9d.
- **Verify command equivalent**: `npx nx test api -- <file>` does not forward file filters through the Nx executor (established in 07-01); direct `npx vitest run apps/api/src/app/auth/auth-security.spec.ts` used as the equivalent gate (exit 0).

**Total deviations:** 3 auto-fixed (2 rule-based fixes, 1 established tooling equivalent). **Impact:** none on plan intent — lockout/denylist/fail-open contracts delivered exactly as specified.

## Authentication Gates

None encountered.

## Issues Encountered

None — all gates passed first try after the lint fix above.

## Self-Check: PASSED

- Key files verified on disk: `auth-security.service.ts`, `auth-security.spec.ts` exist; module/service/controller edits in place.
- Commits: e315eb6 (Task 1), aa85b9d (Task 2), c82b794 (Task 3).
- Acceptance criteria re-run: 9/9 unit tests pass; `npx nx run api:lint` ✓; `npx nx run api:typecheck` ✓.
- Plan `<verification>` block: spec exit 0 ✓, lint ✓, typecheck ✓.

## Next Phase Readiness

Ready for 07-03 (pino structured logging — independent area; note `console.warn` in AuthSecurityService is intentionally NOT pino-wired since this service must log even if logging infra fails; 07-03 may optionally route it via pino fallback).
