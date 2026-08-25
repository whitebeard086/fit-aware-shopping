import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { ExtractionCoreModule } from '@fit/extraction-core';
import { BullModule } from '@nestjs/bullmq';
import { EXTRACTION_QUEUE } from '@fit/extraction-core';
import { ExtractionController } from './extraction.controller';

@Module({
  // PrismaModule provides the single PrismaService the cache service injects.
  // ExtractionCoreModule provides ExtractionService + ExtractionCacheService +
  // the VISION_CHART_EXTRACTOR token (shared with the worker, D-01/D-03) — the
  // local providers that used to live here have been promoted to @fit/extraction-core.
  imports: [
    PrismaModule,
    ExtractionCoreModule,
    // Shared BullMQ connection: maxRetriesPerRequest: null is REQUIRED so the
    // worker's blocking commands don't fail (Pitfall 1). REDIS_URL carries the
    // redis:// scheme (Pitfall 3).
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL ?? 'redis://redis:6379',
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      },
      // Env-configurable retry/backoff + retention (D-04 / R011 SC3). Identical
      // in apps/worker so enqueued jobs and processed jobs share the same policy.
      defaultJobOptions: {
        attempts: Math.max(1, Number(process.env.EXTRACTION_JOB_ATTEMPTS) || 3),
        backoff: { type: 'exponential', delay: Math.max(100, Number(process.env.EXTRACTION_JOB_BACKOFF_MS) || 5000) },
        removeOnComplete: { age: 86_400 },
        removeOnFail: { age: 86_400 },
      },
    }),
    BullModule.registerQueue({ name: EXTRACTION_QUEUE }),
  ],
  controllers: [ExtractionController],
  providers: [],
})
export class ExtractionModule {}
