import { HttpException, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { Logger } from 'nestjs-pino';
import { ErrorCodes } from '../common/errors/error-codes';

/**
 * Bounded-latency budget for every Redis op (D-01 / T-07-02-03): commands must
 * resolve or reject within this window — never hang — so a Redis outage degrades
 * open instead of wedging the auth flow or self-DoSing with 500s.
 */
export const AUTH_SECURITY_REDIS_TIMEOUT_MS = 1000;

/** Lockout defaults (planner discretion per D-01): 5 failures per 15-minute window. */
export const AUTH_LOCKOUT_THRESHOLD = 5;
export const AUTH_LOCKOUT_WINDOW_SEC = 15 * 60;

/** One key scheme throughout: `<scope>` is `acct` (email) or `ip`. */
type AuthScope = 'acct' | 'ip';

/**
 * Redis-backed brute-force lockout counters + refresh-token denylist (D-01).
 *
 * The client here is DELIBERATELY NOT a verbatim mirror of RedisMappingService:
 * that service's `maxRetriesPerRequest: null` exists for BullMQ BLOCKING
 * commands, which this service never issues. Under that option, commands issued
 * while Redis is unreachable QUEUE INDEFINITELY instead of rejecting —
 * `await incr(...)` would hang forever, try/catch fail-open would never fire.
 * Hence this client REJECTS fast while disconnected (`enableOfflineQueue: false`),
 * bounds reconnect churn (`retryStrategy` + `connectTimeout`), and wraps every
 * op in {@link withTimeout} as belt-and-braces for half-open socket states.
 */
@Injectable()
export class AuthSecurityService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor(private readonly logger: Logger) {
    this.client = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379', {
      enableReadyCheck: false,
      lazyConnect: true,
      connectTimeout: 2000,
      enableOfflineQueue: false,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 250, 500)),
    });
    // Unreachable-host error events must never surface as unhandled exceptions.
    this.client.on('error', (err) => {
      this.logger.debug(
        { event: 'auth_redis_connection_error', message: err.message },
        'auth security redis connection error (fail-open)',
      );
    });
  }

  onModuleDestroy() {
    this.client.disconnect();
  }

  /**
   * Record a failed attempt. When the key is already locked this throws the
   * structured 429; otherwise it increments the counter and locks at threshold.
   * On Redis failure: fail OPEN (warn, no throw) — never a self-DoS 500.
   */
  async recordFailure(
    scope: AuthScope,
    key: string,
    windowSec: number,
    threshold: number,
  ): Promise<void> {
    const lockKey = `lockout:${scope}:${key}`;
    const failKey = `fail:${scope}:${key}`;
    try {
      if ((await this.withTimeout(this.client.exists(lockKey))) === 1) {
        throw new HttpException(
          { code: ErrorCodes.RATE_LIMITED, message: 'Too many attempts, try later' },
          429,
        );
      }
      const count = await this.withTimeout(this.client.incr(failKey));
      await this.withTimeout(this.client.expire(failKey, windowSec));
      if (count >= threshold) {
        await this.withTimeout(this.client.set(lockKey, '1', 'EX', windowSec));
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.warn('recordFailure', error);
    }
  }

  /** Cheap existence check used as the register/login ENTRY PRE-CHECK (O(1) reads, no argon2 cost). */
  async isLocked(scope: AuthScope, key: string): Promise<boolean> {
    try {
      return (await this.withTimeout(this.client.exists(`lockout:${scope}:${key}`))) === 1;
    } catch (error) {
      this.warn('isLocked', error);
      return false;
    }
  }

  /**
   * Clear BOTH the failure counter and the lock. DOCUMENTED DECISION: a correct-
   * password success during an active lock clears the lock early — single-user
   * V1 favors legitimate-user recovery over strict lock persistence.
   */
  async clearFailures(scope: AuthScope, key: string): Promise<void> {
    try {
      await this.withTimeout(this.client.del(`fail:${scope}:${key}`, `lockout:${scope}:${key}`));
    } catch (error) {
      this.warn('clearFailures', error);
    }
  }

  /** Denylist a consumed refresh-token jti until its exact remaining lifetime expires. */
  async revoke(jti: string, ttlSec: number): Promise<void> {
    try {
      await this.withTimeout(this.client.set(`denylist:${jti}`, '1', 'EX', ttlSec));
    } catch (error) {
      this.warn('revoke', error);
    }
  }

  /** True when the jti was revoked and its denylist entry has not expired yet. */
  async isRevoked(jti: string): Promise<boolean> {
    try {
      return (await this.withTimeout(this.client.exists(`denylist:${jti}`))) === 1;
    } catch (error) {
      this.warn('isRevoked', error);
      return false;
    }
  }

  /**
   * Race p against a hard timer. LOSER-PROMISE HANDLING IS PART OF THE CONTRACT:
   * before racing, attach a side-effect no-op catch to p (`void p.catch`) while
   * keeping p ITSELF in the race (the discarded branch only installs a rejection
   * handler; race semantics are unchanged), so a command that REJECTS LATE —
   * after the timer already won — has a handler and never becomes an unhandled
   * promise rejection (Node ≥15 treats those as process crashes).
   */
  private withTimeout<T>(p: Promise<T>, ms: number = AUTH_SECURITY_REDIS_TIMEOUT_MS): Promise<T> {
    void p.catch(() => {
      // loser-promise no-op catch — a late rejection must never be unhandled
    });
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`auth-security: redis op timed out after ${ms}ms`)),
          ms,
        );
        timer.unref();
      }),
    ]);
  }

  private warn(method: string, error: unknown): void {
    this.logger.warn(
      { event: 'auth_security_degraded', method, message: error instanceof Error ? error.message : String(error) },
      'auth security degraded open',
    );
  }
}
