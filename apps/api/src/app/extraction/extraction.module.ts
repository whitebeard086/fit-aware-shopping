import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { VISION_CHART_EXTRACTOR, createVisionExtractor } from '@fit/ai-extraction';
import { ExtractionController } from './extraction.controller';
import { ExtractionService } from './extraction.service';
import { ExtractionCacheService } from './extraction-cache.service';

@Module({
  // PrismaModule provides the single PrismaService the cache service injects.
  imports: [PrismaModule],
  controllers: [ExtractionController],
  providers: [
    ExtractionService,
    ExtractionCacheService,
    {
      // Env-gated factory (D-15): returns the real Gemini provider when
      // GEMINI_API_KEY is present, or a fail-closed AI_UNAVAILABLE provider when
      // absent (no hang, no 5xx). e2e specs override this token with hermetic
      // mocks, so the production env-gating is what ships here.
      provide: VISION_CHART_EXTRACTOR,
      useFactory: () => createVisionExtractor(process.env.GEMINI_API_KEY),
    },
  ],
})
export class ExtractionModule {}
