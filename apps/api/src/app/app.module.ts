import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { PrismaModule } from '@fit/db';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { ExtractionModule } from './extraction/extraction.module';
import { FitModule } from './fit/fit.module';
import { FitProfilesModule } from './fit-profiles/fit-profiles.module';
import { HealthController } from './health/health.controller';
import { MetricsModule } from './metrics/metrics.module';

/**
 * Hybrid rate-limit keying (D-03): authenticated callers are keyed by their JWT
 * subject (`req.user.sub`, populated by the global AuthGuard which runs before
 * the method-level StructuredThrottlerGuard), anonymous callers by IP. Behind
 * localhost all anonymous traffic shares 127.0.0.1 — accepted for the
 * single-user V1 (D-03).
 *
 * NOTE: @nestjs/throttler v6 passes (req, context) to getTracker — verified
 * against the installed 6.5.0 source (the plan sketch assumed a bare
 * ExecutionContext).
 */
const hybridTracker = (req: Record<string, unknown>): string =>
  ((req.user as { sub?: string } | undefined)?.sub ??
    (req.ip as string | undefined) ??
    'anon');

@Module({
  // ConfigModule must precede the rest: it loads .env into process.env before
  // JwtModule.register reads JWT_SECRET at module-evaluation time.
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Structured logging (D-04): plain pino JSON to stdout in ALL environments.
    // NO transport target configured on purpose — pino loads transports in a
    // worker thread, so an undeclared target (e.g. pino-pretty) crashes
    // bootstrap at runtime where typecheck/lint cannot catch it. Pipe through
    // `npx pino-pretty` outside the workspace for pretty output.
    LoggerModule.forRoot({ pinoHttp: { level: 'info' } }),
    // Rate limiting (D-02): 20 requests per minute per tracker key on the
    // expensive endpoints that carry method-level @UseGuards(StructuredThrottlerGuard).
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 20 }],
      getTracker: hybridTracker,
    }),
    PrismaModule,
    AuthModule,
    FitProfilesModule,
    FitModule,
    ExtractionModule,
    MetricsModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global fail-closed guard: every route requires a valid Bearer token unless
    // marked @Public() (register/login/refresh/health). No route can be left
    // unguarded by omission.
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}