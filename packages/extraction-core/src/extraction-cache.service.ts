import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService, Prisma } from '@fit/db';
import type { ExtractionResultDto } from './dto/extraction-result.dto.js';

/**
 * Runtime shape guard for cached ExtractionResultDto values.
 * Validates all critical invariants: `sizes` is an array, `fail` is a boolean,
 * `diagnostics` is an array, and `extraction` is an object. Corrupted or
 * schema-mismatched JSON returns `false` (cache miss).
 */
function isExtractionResultDto(val: unknown): val is ExtractionResultDto {
  return (
    typeof val === 'object' &&
    val !== null &&
    'sizes' in val &&
    Array.isArray((val as Record<string, unknown>).sizes) &&
    'fail' in val &&
    typeof (val as Record<string, unknown>).fail === 'boolean' &&
    'diagnostics' in val &&
    Array.isArray((val as Record<string, unknown>).diagnostics) &&
    'extraction' in val &&
    typeof (val as Record<string, unknown>).extraction === 'object'
  );
}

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
 *
 * Promoted into @fit/extraction-core (Phase 6) so the API and the worker share
 * the identical cache-write path (D-01/D-03).
 */
@Injectable()
export class ExtractionCacheService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lookup by the 4-part composite key, hash-verified (D-10).
   *
   * A stored row whose `rawInputHash` differs from the requested one is treated
   * as a MISS (return `null`) — the caller recomputes and `write` replaces the
   * stale row. This is the miss-and-replace guarantee: a changed chart input
   * never replays a stale cached result. The hash is part of the hit test
   * because the composite key does not include the chart body (only its hash).
   */
  async read(
    productKey: string,
    extractorVersion: string,
    parserVersion: string,
    aiModelVersion: string,
    rawInputHash: string,
  ): Promise<ExtractionResultDto | null> {
    const row = await this.prisma.extractionCache.findFirst({
      where: { productKey, extractorVersion, parserVersion, aiModelVersion, rawInputHash },
    });
    if (!row) return null;
    if (!isExtractionResultDto(row.result)) return null;
    return row.result;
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

  /**
   * Recover the newest cached result for a productKey (R011 SC3 / D-03).
   *
   * Used by GET /v1/extraction/jobs/:id when the BullMQ job has been evicted:
   * the Phase 5 cache row outlives the job, so a completed result is never lost.
   * Only `fail:false` rows are ever written (D-11), so the newest row is the
   * canonical cached result for that product.
   *
   * NOTE: Unlike read(), this method does NOT verify rawInputHash. The fallback
   * is best-effort — the BullMQ job was already evicted, so the newest row is
   * the best available result. A hash mismatch means the chart changed since
   * extraction; the caller should consider re-enqueuing via /reprocess.
   */
  async readLatestByProductKey(productKey: string): Promise<ExtractionResultDto | null> {
    const row = await this.prisma.extractionCache.findFirst({
      where: { productKey },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) return null;
    if (!isExtractionResultDto(row.result)) return null;
    return row.result;
  }

  /**
   * Invalidate ALL cached rows for a productKey (D-06 / Area E).
   *
   * deleteMany (not delete) — a single productKey may have multiple version
   * rows (D-10). The reprocess escape hatch calls this before re-enqueuing
   * so the worker's fresh result replaces every stale version.
   */
  async invalidateByProductKey(productKey: string): Promise<void> {
    await this.prisma.extractionCache.deleteMany({ where: { productKey } });
  }
}
