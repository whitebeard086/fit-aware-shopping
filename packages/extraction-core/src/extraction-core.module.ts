import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { VISION_CHART_EXTRACTOR, createVisionExtractor } from '@fit/ai-extraction';
import { ExtractionService } from './extraction.service.js';
import { ExtractionCacheService } from './extraction-cache.service.js';
import { RedisMappingService } from './redis-mapping.service.js';

/**
 * Shared extraction orchestration module (Phase 6, D-01).
 *
 * Promoted out of `apps/api` so BOTH the API and the async worker import the
 * identical `ExtractionService` + `ExtractionCacheService` + `VISION_CHART_EXTRACTOR`
 * provider. Reusing the same module guarantees the Phase 5 cache-write path and
 * the normalize pipeline never diverge between the synchronous `/v1/extraction/
 * normalize` endpoint and the worker's async jobs.
 *
 * FINDING A: the `exports` array is REQUIRED. The API's ExtractionController
 * and the worker's ExtractionProcessor both inject `ExtractionService` (the
 * API also injects `ExtractionCacheService`), and any consumer needing the
 * `VISION_CHART_EXTRACTOR` token must resolve it — in NestJS an imported module
 * only exposes its providers to importers if they are listed in `exports`,
 * otherwise bootstrap throws "Nest can't resolve dependencies of
 * ExtractionController/ExtractionProcessor (?, ExtractionService)".
 */
@Module({
  imports: [PrismaModule],
  controllers: [],
  providers: [
    ExtractionService,
    ExtractionCacheService,
    RedisMappingService,
    {
      // Env-gated factory (D-15): returns the real Gemini provider when
      // GEMINI_API_KEY is present, or a fail-closed AI_UNAVAILABLE provider when
      // absent (no hang, no 5xx). e2e specs override this token with hermetic
      // mocks, so the production env-gating is what ships here.
      provide: VISION_CHART_EXTRACTOR,
      useFactory: () => createVisionExtractor(process.env.GEMINI_API_KEY),
    },
  ],
  exports: [ExtractionService, ExtractionCacheService, VISION_CHART_EXTRACTOR, RedisMappingService],
})
export class ExtractionCoreModule {}
