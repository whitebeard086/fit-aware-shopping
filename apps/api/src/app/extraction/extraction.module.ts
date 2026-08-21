import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { VISION_CHART_EXTRACTOR, createMockExtractor } from '@fit/ai-extraction';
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
      // Tracer: the real env-gated Gemini provider is wired in 05-02. The e2e
      // overrides this token, so the tracer proves the seam end-to-end with a
      // no-network mock. 05-02 replaces this with createGeminiExtractor when
      // GEMINI_API_KEY is present. (D-15)
      provide: VISION_CHART_EXTRACTOR,
      useFactory: () => createMockExtractor(),
    },
  ],
})
export class ExtractionModule {}
