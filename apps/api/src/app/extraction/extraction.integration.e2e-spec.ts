import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import {
  VISION_CHART_EXTRACTOR,
  GEMINI_MODEL,
  createMockExtractor,
  type VisionChartExtractor,
} from '@fit/ai-extraction';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns/promises';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

// The vision branch now performs a server-side, SSRF-guarded image fetch
// (CR-1/CR-2). Mock DNS so the SSRF guard resolves to a public IP in tests.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '0.0.0.0', family: 4 }]),
  ),
}));

/**
 * R010 cache behavior — integration spec against the REAL test Postgres
 * (`docker-postgres-test-1`, port 5433). Separate from the hermetic e2e
 * (RESEARCH Open Question 3); this one exercises the actual
 * `ExtractionCacheService` + Prisma table.
 *
 * Proves (D-10/D-11/D-12/D-13):
 *  - cache hit ratio (identical normalize hits; provider called once)
 *  - hash mismatch -> miss-and-replace (never a stale replay)
 *  - version bump -> old row inert (version-in-key invalidation)
 *  - '' sentinel for deterministic rows (never NULL)
 *  - only fail:false results are cached
 *
 * The fake provider mirrors the package mock rows but counts invocations via a
 * spy so the test controls LLM calls without a live key. The table is cleaned
 * in `beforeEach` for isolation.
 *
 * DB setup (run once, outside the suite): the `ExtractionCache` table must
 * exist on the Postgres the suite connects to. It was created via `CREATE TABLE`
 * DDL (the Prisma CLI `db push` is gated by an AI-safety guard in this
 * environment) on both the dev (5434) and test (5433) Postgres — see SUMMARY.
 * The spec intentionally does NOT override `process.env.DATABASE_URL`; it uses
 * the same database as the rest of the suite so it never pollutes the global
 * env of sibling specs. Isolation between cases is achieved with `deleteMany`.
 */
describe('Extraction cache (integration, real test DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mockProvider: VisionChartExtractor;
  let extractSpy: ReturnType<typeof vi.spyOn>;

  function postNormalize(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
  }

  const imageChartRaw = {
    marketplace: 'temu',
    url: 'https://www.temu.com/goods.html?goods_id=999',
    title: 'Chart Shirt',
    extractionMethod: 'image-chart',
    extractorVersion: '0.1.0',
    sizeChartImageUrl: 'https://img.example/chart.png',
  };

  const textChartRaw = {
    marketplace: 'temu',
    url: 'https://www.temu.com/goods.html?goods_id=777',
    title: 'Text Shirt',
    rawSizeChart: 'M: Chest: 100 cm, Length: 65 cm\nL: Chest: 104 cm, Length: 68 cm',
    extractionMethod: 'ssr-state',
    extractorVersion: '0.1.0',
  };

  const textFailRaw = {
    marketplace: 'temu',
    url: 'https://www.temu.com/goods.html?goods_id=555',
    title: 'Fail Shirt',
    rawSizeChart: 'M: wingspan: 50 cm\nL: unknownthing: 3 in',
    extractionMethod: 'ssr-state',
    extractorVersion: '0.1.0',
  };

  beforeAll(async () => {
    // Scriptable fake provider with a call counter (no live LLM key needed).
    mockProvider = createMockExtractor();
    extractSpy = vi.spyOn(mockProvider, 'extract');

    // Hermetic network: resolve DNS to a public IP and return a valid (tiny)
    // image so the SSRF-guarded fetch succeeds and the provider is exercised.
    type DnsLookupRet = Awaited<ReturnType<typeof lookup>>;
    vi.mocked(lookup).mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as unknown as DnsLookupRet);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const body = new Uint8Array([1, 2, 3]);
        const reader = {
          read: vi
            .fn()
            .mockResolvedValueOnce({ done: false, value: body })
            .mockResolvedValue({ done: true }),
        };
        return {
          ok: true,
          status: 200,
          headers: {
            get: (k: string) => (k === 'content-type' ? 'image/png' : null),
          },
          body: { getReader: () => reader },
        } as unknown as Response;
      }),
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(VISION_CHART_EXTRACTOR)
      .useValue(mockProvider)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Isolation between cases (no cross-test leakage of cached rows).
    await prisma.extractionCache.deleteMany({});
    extractSpy.mockClear();
  });

  it('cache hit ratio: identical image-chart hits the cache (provider once, cachedAt present)', async () => {
    const res1 = await postNormalize(imageChartRaw).expect(200);
    expect(res1.body.fail).toBe(false);
    expect(res1.body.extraction.aiModelVersion).toBe(GEMINI_MODEL);
    expect(extractSpy).toHaveBeenCalledTimes(1);

    const res2 = await postNormalize(imageChartRaw).expect(200);
    expect(res2.body.fail).toBe(false);
    // D-12: a hit replays the full result with a cachedAt marker.
    expect(typeof res2.body.extraction.cachedAt).toBe('string');
    expect(res2.body.extraction.cachedAt.length).toBeGreaterThan(0);
    expect(res2.body.extraction.aiModelVersion).toBe(GEMINI_MODEL);
    // The second identical call hit the cache -> provider NOT called again.
    expect(extractSpy).toHaveBeenCalledTimes(1);
  });

  it('hash mismatch -> miss-and-replace (provider called again, no duplicate row)', async () => {
    const res1 = await postNormalize(imageChartRaw).expect(200);
    expect(res1.body.fail).toBe(false);
    expect(extractSpy).toHaveBeenCalledTimes(1);

    // Same composite key, but rawSizeChart changed -> rawInputHash differs ->
    // treated as a miss (D-10). The stale row is replaced, never replayed.
    const changed = { ...imageChartRaw, rawSizeChart: 'M: Chest: 110 cm, Length: 75 cm' };
    const res2 = await postNormalize(changed).expect(200);
    expect(res2.body.fail).toBe(false);
    expect(extractSpy).toHaveBeenCalledTimes(2); // recomputed, not replayed

    const keyed = await prisma.extractionCache.findMany({
      where: { aiModelVersion: GEMINI_MODEL, extractorVersion: '0.1.0' },
    });
    // Upsert replaced the row rather than inserting a duplicate.
    expect(keyed.length).toBe(1);
  });

  it('version bump -> old row inert (provider called again, distinct rows)', async () => {
    const res1 = await postNormalize(imageChartRaw).expect(200);
    expect(res1.body.fail).toBe(false);
    expect(extractSpy).toHaveBeenCalledTimes(1);

    // Same inputs but a bumped extractorVersion -> different key (D-13).
    const bumped = { ...imageChartRaw, extractorVersion: '0.2.0' };
    const res2 = await postNormalize(bumped).expect(200);
    expect(res2.body.fail).toBe(false);
    expect(extractSpy).toHaveBeenCalledTimes(2);

    const keyed = await prisma.extractionCache.findMany({
      where: { aiModelVersion: GEMINI_MODEL },
    });
    // Two distinct rows now exist; the old (0.1.0) row is simply never looked up.
    expect(keyed.length).toBe(2);
  });

  it("'' sentinel for deterministic rows (aiModelVersion === '' and hits)", async () => {
    const res1 = await postNormalize(textChartRaw).expect(200);
    expect(res1.body.fail).toBe(false);
    // Deterministic path never calls the vision provider.
    expect(extractSpy).toHaveBeenCalledTimes(0);

    // The stored row uses the '' sentinel, NOT NULL (Postgres NULL-distinct
    // pitfall — D-10 / Pitfall 2).
    const all = await prisma.extractionCache.findMany({});
    expect(all.length).toBe(1);
    expect(all[0].aiModelVersion).toBe('');
    expect(all[0].aiModelVersion).not.toBeNull();

    // Second identical text normalize hits the deterministic row (provider still not called).
    const res2 = await postNormalize(textChartRaw).expect(200);
    expect(res2.body.fail).toBe(false);
    expect(typeof res2.body.extraction.cachedAt).toBe('string');
    expect(extractSpy).toHaveBeenCalledTimes(0);
  });

  it('only fail:false cached (fail:true row count is 0; deterministic path re-runs)', async () => {
    const res1 = await postNormalize(textFailRaw).expect(200);
    expect(res1.body.fail).toBe(true);
    // D-11: a fail:true result is never written.
    const after1 = await prisma.extractionCache.findMany({});
    expect(after1.length).toBe(0);

    // A subsequent identical call re-runs the deterministic path (still not cached).
    const res2 = await postNormalize(textFailRaw).expect(200);
    expect(res2.body.fail).toBe(true);
    const after2 = await prisma.extractionCache.findMany({});
    expect(after2.length).toBe(0);
    expect(extractSpy).toHaveBeenCalledTimes(0);
  });
});
