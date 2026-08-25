import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { ExtractionCoreModule, EXTRACTION_QUEUE } from '@fit/extraction-core';
import { BullModule } from '@nestjs/bullmq';
import { LoggerModule } from 'nestjs-pino';
import { TemuAdapter } from '@fit/extraction';
import { ExtractionProcessor } from './extraction.processor';
import { PlaywrightExtraction } from './playwright-extraction';

/**
 * Worker module (D-01/D-05).
 *
 * Reuses the SHARED `ExtractionCoreModule` (so normalize + cache read/write hit
 * the identical code path as the synchronous `/v1/extraction/normalize`
 * endpoint) and the SHARED BullMQ connection config (maxRetriesPerRequest: null
 * is REQUIRED on the worker connection, Pitfall 1). `PlaywrightExtraction` is a
 * registered provider because `ExtractionProcessor` injects it — otherwise Nest
 * throws "Nest can't resolve dependencies of ExtractionProcessor (?, PlaywrightExtraction)"
 * at app.init() (FINDING A).
 */
@Module({
  imports: [
    PrismaModule,
    // Structured logging (D-04): REQUIRED here (not just in the API) because the
    // worker is a headless ApplicationContext — pino only works if the module is
    // imported AND the Logger is injected (Pitfall 3). Plain JSON to stdout, no
    // transport target configured (same rationale as AppModule).
    LoggerModule.forRoot({ pinoHttp: { level: 'info' } }),
    ExtractionCoreModule,
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL ?? 'redis://redis:6379',
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      },
      // Env-configurable retry/backoff + retention (D-04 / R011 SC3). Identical
      // to apps/api so enqueued + processed jobs share the same policy.
      defaultJobOptions: {
        attempts: Math.max(1, Number(process.env.EXTRACTION_JOB_ATTEMPTS) || 3),
        backoff: { type: 'exponential', delay: Math.max(100, Number(process.env.EXTRACTION_JOB_BACKOFF_MS) || 5000) },
        removeOnComplete: { age: 86_400 },
        removeOnFail: { age: 86_400 },
      },
    }),
    BullModule.registerQueue({ name: EXTRACTION_QUEUE }),
  ],
  providers: [ExtractionProcessor, PlaywrightExtraction, TemuAdapter],
})
export class WorkerModule {}
