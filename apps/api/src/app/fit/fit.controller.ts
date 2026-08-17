import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { OptionalAuth } from '../auth/auth.guard';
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

  @Post('evaluate')
  @OptionalAuth()
  // 200, not Nest's POST default 201: evaluate is a stateless read-only
  // computation (D-10) — nothing is created; API_CONTRACT and the e2e expect 200.
  @HttpCode(200)
  evaluate(@Body() dto: EvaluateDto, @Req() req: EvaluateRequest) {
    return this.fitService.evaluate(dto, req.user?.sub);
  }
}
