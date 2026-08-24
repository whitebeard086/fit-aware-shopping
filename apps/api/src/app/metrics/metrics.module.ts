import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MetricsController } from './metrics.controller';
import { MetricsInterceptor } from '../common/interceptors/metrics.interceptor';

/**
 * Metrics module (D-05 / Area D).
 *
 * Provides the MetricsInterceptor as APP_INTERCEPTOR (global within the API)
 * and registers the MetricsController. The shared Registry singleton lives in
 * packages/extraction-core/src/metrics.ts — both the controller and the
 * interceptor import counters directly from there (module-level identity
 * guarantees they write to the same registry the controller scrapes).
 */
@Module({
  controllers: [MetricsController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: MetricsInterceptor }],
})
export class MetricsModule {}
