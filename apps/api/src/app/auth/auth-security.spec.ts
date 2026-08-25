import { HttpException, Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Unit gate for AuthSecurityService (07-02 / R012 boundary edge).
 *
 * ioredis is module-mocked with an in-memory fake so the lockout/denylist
 * semantics are hermetic; a passthrough switch restores the REAL ioredis class
 * for the unreachable-host bounded-resolution case (mirrors the jobs.e2e-spec
 * redisAvailable() style of proving against a live client where it matters).
 */
const state = vi.hoisted(() => ({
  behavior: null as {
    exists?: (...args: unknown[]) => Promise<unknown>;
    incr?: (...args: unknown[]) => Promise<unknown>;
    expire?: (...args: unknown[]) => Promise<unknown>;
    set?: (...args: unknown[]) => Promise<unknown>;
    del?: (...args: unknown[]) => Promise<unknown>;
  } | null,
  passthrough: false,
  RealRedis: null as (new (...args: unknown[]) => unknown) | null,
}));

vi.mock('ioredis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ioredis')>();
  state.RealRedis = actual.Redis as unknown as new (
    ...args: unknown[]
  ) => unknown;

  class FakeRedis {
    private readonly store = new Map<string, string>();

    constructor(_url?: string, _opts?: Record<string, unknown>) {
      // Passthrough mode hands construction to the REAL ioredis class so the
      // unreachable-host case exercises genuine client semantics.
      if (state.passthrough && state.RealRedis) {
        return new state.RealRedis(_url, _opts) as unknown as FakeRedis;
      }
    }

    on(_event: string, _cb: (...args: unknown[]) => void): void {
      // silent by design — mirrors the real client's error listener
    }

    async exists(key: string): Promise<number> {
      const o = state.behavior?.exists;
      if (o) return (await o.call(this, key)) as number;
      return this.store.has(key) ? 1 : 0;
    }

    async incr(key: string): Promise<number> {
      const o = state.behavior?.incr;
      if (o) return (await o.call(this, key)) as number;
      const next = Number(this.store.get(key) ?? '0') + 1;
      this.store.set(key, String(next));
      return next;
    }

    async expire(_key: string, _seconds: number): Promise<number> {
      const o = state.behavior?.expire;
      if (o) return (await o.call(this, _key, _seconds)) as number;
      return 1;
    }

    async set(...args: unknown[]): Promise<'OK'> {
      const o = state.behavior?.set;
      if (o) return (await o(...args)) as 'OK';
      const [key, value] = args as [string, string];
      this.store.set(key, value);
      return 'OK';
    }

    async del(...keys: string[]): Promise<number> {
      const o = state.behavior?.del;
      if (o) return (await o(...keys)) as number;
      let removed = 0;
      for (const k of keys) if (this.store.delete(k)) removed++;
      return removed;
    }
  }

  return { ...actual, Redis: FakeRedis as unknown as typeof actual.Redis };
});

const { AuthSecurityService, AUTH_SECURITY_REDIS_TIMEOUT_MS } = await import(
  './auth-security.service'
);

const WINDOW = 15 * 60;
const THRESHOLD = 5;

/** Mock Logger for AuthSecurityService constructor (WR-02). */
const mockLogger = {
  warn: vi.fn(),
  debug: vi.fn(),
  log: vi.fn(),
  error: vi.fn(),
} as unknown as Logger;

function captureError(p: Promise<void>): Promise<unknown> {
  return p.then(
    () => null,
    (err: unknown) => err,
  );
}

describe('AuthSecurityService (unit)', () => {
  beforeEach(() => {
    state.behavior = null;
    state.passthrough = false;
  });

  afterEach(() => {
    state.behavior = null;
    state.passthrough = false;
  });

  describe('lockout threshold boundary (R012)', () => {
    it('records failure N silently and throws structured 429 only on N+1', async () => {
      const svc = new AuthSecurityService(mockLogger);
      for (let i = 0; i < THRESHOLD; i++) {
        await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
      }
      const err = (await captureError(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD))) as HttpException;
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(429);
      expect((err.getResponse() as { code: string }).code).toBe('RATE_LIMITED');
    });

    it('clearFailures resets BOTH the counter and the lock', async () => {
      const svc = new AuthSecurityService(mockLogger);
      for (let i = 0; i < THRESHOLD; i++) {
        await svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD);
      }
      await svc.clearFailures('acct', 'a@b.c');
      await expect(svc.isLocked('acct', 'a@b.c')).resolves.toBe(false);
      await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
    });

    it('ip failures are independent of acct failures at the boundary', async () => {
      const svc = new AuthSecurityService(mockLogger);
      for (let i = 0; i < THRESHOLD; i++) {
        await svc.recordFailure('ip', '10.0.0.1', WINDOW, THRESHOLD);
      }
      // ip locked...
      const err = (await captureError(svc.recordFailure('ip', '10.0.0.1', WINDOW, THRESHOLD))) as HttpException;
      expect(err.getStatus()).toBe(429);
      // ...but acct is untouched.
      await expect(svc.isLocked('acct', 'a@b.c')).resolves.toBe(false);
      await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
    });

    it('pre-check contract: isLocked flips false -> true once the lock exists', async () => {
      const svc = new AuthSecurityService(mockLogger);
      await expect(svc.isLocked('acct', 'a@b.c')).resolves.toBe(false);
      for (let i = 0; i < THRESHOLD; i++) {
        await svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD);
      }
      await expect(svc.isLocked('acct', 'a@b.c')).resolves.toBe(true);
    });
  });

  describe('refresh denylist', () => {
    it('revoke marks the jti revoked; unrelated jti stays clean', async () => {
      const svc = new AuthSecurityService(mockLogger);
      await expect(svc.isRevoked('jti-1')).resolves.toBe(false);
      await svc.revoke('jti-1', 100);
      await expect(svc.isRevoked('jti-1')).resolves.toBe(true);
      await expect(svc.isRevoked('jti-other')).resolves.toBe(false);
    });
  });

  describe('fail-open degradation (bounded latency, never hangs)', () => {
    it('resolves without throwing when Redis commands REJECT', async () => {
      state.behavior = {
        exists: () => Promise.reject(new Error('connection down')),
      };
      const svc = new AuthSecurityService(mockLogger);
      await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
      await expect(svc.isLocked('acct', 'a@b.c')).resolves.toBe(false);
      await expect(svc.isRevoked('jti-1')).resolves.toBe(false);
    });

    it('resolves via the timeout wrapper when a command NEVER settles', async () => {
      state.behavior = {
        incr: () =>
          new Promise<never>(() => {
            // intentionally never settles — proves the timeout wrapper fires
          }),
      };
      const svc = new AuthSecurityService(mockLogger);
      const t0 = Date.now();
      await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
      const elapsed = Date.now() - t0;
      expect(elapsed).toBeGreaterThanOrEqual(AUTH_SECURITY_REDIS_TIMEOUT_MS - 50);
      expect(elapsed).toBeLessThan(3 * AUTH_SECURITY_REDIS_TIMEOUT_MS);
    });

    it('late-rejecting loser promises do not become unhandled rejections', async () => {
      // Rejects LONG after the wrapper's 1s timer wins — proves the loser-promise
      // no-op catch contract (vitest fails the run on unhandled rejections).
      state.behavior = {
        set: () =>
          new Promise((_resolve, reject) => {
            setTimeout(() => reject(new Error('late failure')), 5_000);
          }),
      };
      const svc = new AuthSecurityService(mockLogger);
      const t0 = Date.now();
      await expect(svc.revoke('jti-late', 100)).resolves.toBeUndefined();
      expect(Date.now() - t0).toBeLessThan(3 * AUTH_SECURITY_REDIS_TIMEOUT_MS);
    });
  });

  describe('real ioredis vs unreachable host (authors Task 1 bounded-latency criterion)', () => {
    it('recordFailure/isRevoked resolve WITHOUT throwing within ~3.5s', async () => {
      const prevUrl = process.env.REDIS_URL;
      process.env.REDIS_URL = 'redis://127.0.0.1:1';
      state.passthrough = true;
      try {
        const svc = new AuthSecurityService(mockLogger);
        const t0 = Date.now();
        await expect(svc.recordFailure('acct', 'a@b.c', WINDOW, THRESHOLD)).resolves.toBeUndefined();
        await expect(svc.isRevoked('jti-1')).resolves.toBe(false);
        expect(Date.now() - t0).toBeLessThan(3_500);
      } finally {
        if (prevUrl === undefined) delete process.env.REDIS_URL;
        else process.env.REDIS_URL = prevUrl;
      }
    }, 10_000);
  });
});
