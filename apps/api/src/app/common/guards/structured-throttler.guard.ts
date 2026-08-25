import { ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { ThrottlerLimitDetail } from '@nestjs/throttler';
import { ErrorCodes } from '../errors/error-codes';

/**
 * Throttler guard that emits a STRUCTURED 429 instead of the library's plain
 * string `ThrottlerException` (D-02 / T-07-01-03).
 *
 * The default exception's response is a bare string, so the global
 * `AllExceptionsFilter` would wrap it as `{ error: 'string' }` — losing the
 * machine-readable error code the extension and web app key on. Overriding
 * `throwThrottlingException` (@nestjs/throttler v6 API — verified against the
 * installed 6.5.0 source; the v4-era name was `throwThrottlerException`) with a
 * structured `HttpException` makes the envelope carry
 * `{ statusCode: 429, error: { code, message, retryAfter }, timestamp, path }`.
 *
 * Applied via method-level @UseGuards on the three expensive endpoints only
 * (normalize / jobs / evaluate) so it runs AFTER the global AuthGuard
 * (`APP_GUARD`) and `getTracker` in AppModule can read `req.user.sub` for
 * hybrid per-user/per-IP keying (D-03).
 */
@Injectable()
export class StructuredThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    throw new HttpException(
      {
        code: ErrorCodes.RATE_LIMITED,
        message: 'Rate limit exceeded',
        // HTTP Retry-After semantics are SECONDS; the throttler ttl is ms.
        // Conservative: always returns the full window. The throttler v6 API
        // does not expose per-key time-to-reset, so we overestimate rather
        // than underestimate (safe for clients, technically imprecise).
        retryAfter: Math.ceil(throttlerLimitDetail.ttl / 1000),
      },
      429,
    );
  }
}
