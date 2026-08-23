import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { OptionalAuth } from '../auth/auth.guard';
import { StructuredThrottlerGuard } from '../common/guards/structured-throttler.guard';
import { EvaluateDto } from './dto/evaluate.dto';
import { FitService } from './fit.service';

interface EvaluateRequest extends Request {
  /**
   * Populated by the @OptionalAuth() guard branch when a valid Bearer token was
   * present; undefined for anonymous calls (D-06: the service is the
   * enforcement point for the fitProfileId path).
   */
  user?: { sub: string };
}

/**
 * /v1/fit/evaluate (D-01..D-06/D-10). @OptionalAuth() — NOT @Public(): the
 * guard admits anonymous calls with request.user unset, but a present Bearer
 * token is still verified. The controller is a thin pass-through — no
 * fit-scoring logic here (handoff: controllers must not contain fit algorithms).
 */
@Controller('fit')
export class FitController {
  constructor(private readonly fitService: FitService) {}

  // Rate limiting (D-02/D-03): method-level guard so the global AuthGuard
  // (APP_GUARD) runs FIRST and populates req.user.sub for hybrid keying.
  @Post('evaluate')
  @OptionalAuth()
  // 200, not Nest's POST default 201: evaluate is a stateless read-only
  // computation (D-10) — nothing is created; API_CONTRACT and the e2e expect 200.
  @HttpCode(200)
  @UseGuards(StructuredThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  evaluate(@Body() dto: EvaluateDto, @Req() req: EvaluateRequest) {
    return this.fitService.evaluate(dto, req.user?.sub);
  }
}
