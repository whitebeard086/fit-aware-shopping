import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { ExtractionCoreModule, EXTRACTION_QUEUE } from '@fit/extraction-core';
import { BullModule } from '@nestjs/bullmq';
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
    ExtractionCoreModule,
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL ?? 'redis://redis:6379',
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      },
    }),
    BullModule.registerQueue({ name: EXTRACTION_QUEUE }),
  ],
  providers: [ExtractionProcessor, PlaywrightExtraction],
})
export class WorkerModule {}
