import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from '@fit/db';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { ExtractionModule } from './extraction/extraction.module';
import { FitModule } from './fit/fit.module';
import { FitProfilesModule } from './fit-profiles/fit-profiles.module';
import { HealthController } from './health/health.controller';

@Module({
  // ConfigModule must precede the rest: it loads .env into process.env before
  // JwtModule.register reads JWT_SECRET at module-evaluation time.
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    FitProfilesModule,
    FitModule,
    ExtractionModule,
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