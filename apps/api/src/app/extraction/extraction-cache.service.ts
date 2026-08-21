import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService, Prisma } from '@fit/db';
import type { ExtractionResultDto } from './dto/extraction-result.dto';

/**
 * Stable hash of the chart-relevant raw inputs only (D-10 / Pitfall 6).
 *
 * Excludes volatile fields (title/price/attributes) so a repeat evaluation
 * with an identical chart produces the same hash and hits the cache instead of
 * re-calling the LLM. Follows the Phase 4 `raw-data.ts` precedent (stable
 * serialization, no volatile fields).
 */
export function computeRawInputHash(
  rawSizeChart?: string,
  sizeChartImageUrl?: string,
): string {
  const stable = JSON.stringify({
    rawSizeChart: rawSizeChart ?? '',
    sizeChartImageUrl: sizeChartImageUrl ?? '',
  });
  return createHash('sha256').update(stable).digest('hex');
}

/**
 * Postgres-backed normalized-chart cache (R010 / D-10/D-11/D-12).
 *
 * Keyed by the 4-part composite (productKey + extractor + parser + model
 * versions) with the `''` sentinel for deterministic rows. Only `fail:false`
 * results are written (D-11). `read` returns the full stored
 * ExtractionResultDto for replay (D-12); the caller is responsible for
 * verifying the rawInputHash on hit.
 */
@Injectable()
export class ExtractionCacheService {
  constructor(private readonly prisma: PrismaService) {}

  async read(
    productKey: string,
    extractorVersion: string,
    parserVersion: string,
    aiModelVersion: string,
  ): Promise<ExtractionResultDto | null> {
    const row = await this.prisma.extractionCache.findFirst({
      where: { productKey, extractorVersion, parserVersion, aiModelVersion },
    });
    if (!row) return null;
    return row.result as unknown as ExtractionResultDto;
  }

  async write(
    productKey: string,
    extractorVersion: string,
    parserVersion: string,
    aiModelVersion: string,
    rawInputHash: string,
    result: ExtractionResultDto,
  ): Promise<void> {
    await this.prisma.extractionCache.upsert({
      where: {
        productKey_extractorVersion_parserVersion_aiModelVersion: {
          productKey,
          extractorVersion,
          parserVersion,
          aiModelVersion,
        },
      },
      update: { rawInputHash, result: result as unknown as Prisma.InputJsonValue, createdAt: new Date() },
      create: {
        productKey,
        extractorVersion,
        parserVersion,
        aiModelVersion,
        rawInputHash,
        result: result as unknown as Prisma.InputJsonValue,
      },
    });
  }
}
