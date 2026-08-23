import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PARSER_VERSION } from '@fit/measurements';
import { VISION_CHART_EXTRACTOR, createMockExtractor } from '@fit/ai-extraction';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns/promises';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ExtractionCacheService } from '@fit/extraction-core';
import type { ExtractionResultDto } from '@fit/extraction-core';
import type { VisionChartExtractor } from '@fit/ai-extraction';
import { createValidationPipe } from '../common/validation-pipe';

// The vision branch now performs a server-side, SSRF-guarded image fetch
// (CR-1/CR-2). Mock DNS so the SSRF guard resolves to a public IP in tests.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '0.0.0.0', family: 4 }]),
  ),
}));

/**
 * POST /v1/extraction/normalize (D-11/D-13/D-14) — e2e suite.
 *
 * Accepts RawProductData (the content-script wire shape) and returns normalized
 * sizes + diagnostics + extraction metadata. Chart-hard (zero usable sizes)
 * returns 200 with fail:true (D-03 / RESEARCH Open Question 3); 422 is reserved
 * for DTO/validation failures (T-04-05 oversized, T-04-06 malformed).
 */

/** A valid RawProductData with composed "{size}: {measurements}" chart text. */
const validRaw = {
  marketplace: 'temu',
  externalId: '605728379136156',
  url: 'https://www.temu.com/goods.html?goods_id=605728379136156',
  title: 'Polo Shirt',
  price: 15421,
  currency: 'USD',
  rawSizeChart:
    'M: Chest: 100 cm, Length: 65 cm\nL: Chest: 104 cm, Length: 68 cm',
  extractionMethod: 'ssr-state',
  extractorVersion: '0.1.0',
};

/** rawSizeChart with only unknown labels -> zero usable sizes -> chart-hard (fail:true). */
const chartHardRaw = {
  ...validRaw,
  rawSizeChart: 'M: wingspan: 50 cm\nL: unknownthing: 3 in',
};

describe('Extraction normalize (e2e)', () => {
  let app: INestApplication;

  // No-op cache so these normalization-behavior tests stay hermetic (no DB).
  const noOpCache = {
    read: vi.fn(async () => null),
    write: vi.fn(async () => {
      /* no-op: cache writes are not asserted in these tests */
    }),
  };

  function postNormalize(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ExtractionCacheService)
      .useValue(noOpCache)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('valid RawProductData -> 200 with sizes + diagnostics + extraction metadata (D-11/D-14)', async () => {
    const res = await postNormalize(validRaw).expect(200);

    const body = res.body as {
      sizes: unknown[];
      diagnostics: unknown[];
      fail: boolean;
      extraction: {
        marketplace: string;
        externalId: string;
        url: string;
        extractionMethod: string;
        extractorVersion: string;
        parserVersion: string;
        sizeChartImageUrl?: string;
      };
    };

    expect(body.fail).toBe(false);
    expect(body.sizes.length).toBeGreaterThan(0);
    expect(Array.isArray(body.diagnostics)).toBe(true);
    // Extraction metadata echoed back for the extension (D-14)
    expect(body.extraction.marketplace).toBe('temu');
    expect(body.extraction.externalId).toBe('605728379136156');
    expect(body.extraction.url).toBe(validRaw.url);
    expect(body.extraction.extractionMethod).toBe('ssr-state');
    expect(body.extraction.extractorVersion).toBe('0.1.0');
    expect(body.extraction.parserVersion).toBe(PARSER_VERSION);
  });

  it('chart-hard (zero usable sizes) -> 200 with fail:true, NOT 422 (D-03 / OQ3)', async () => {
    const res = await postNormalize(chartHardRaw).expect(200);

    const body = res.body as {
      sizes: { measurements: unknown[] }[];
      fail: boolean;
      diagnostics: unknown[];
    };
    expect(body.fail).toBe(true);
    // fail:true => no size carries usable measurements (normalizeChart still
    // returns the size shells with empty measurement arrays).
    expect(body.sizes.every((s) => s.measurements.length === 0)).toBe(true);
    expect(Array.isArray(body.diagnostics)).toBe(true);
  });

  it('empty-string rawSizeChart -> 200 with fail:true (consistent with missing chart)', async () => {
    const res = await postNormalize({ ...validRaw, rawSizeChart: '' }).expect(200);
    const body = res.body as { fail: boolean; sizes: unknown[] };
    expect(body.fail).toBe(true);
    expect(body.sizes).toEqual([]);
  });

  it('malformed payload (missing marketplace) -> 422 VALIDATION_FAILED (T-04-06)', async () => {
    const { marketplace: _omit, ...missing } = validRaw;
    const res = await postNormalize(missing).expect(422);
    expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('oversized rawSizeChart (> 10,000 chars) -> 422 VALIDATION_FAILED (T-04-05)', async () => {
    const res = await postNormalize({
      ...validRaw,
      rawSizeChart: 'M: Chest: 100 cm\n'.repeat(2000), // ~38,000 chars
    }).expect(422);
    expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });
});

/**
 * Phase 5 tracer: inline vision-fallback happy path (05-01).
 *
 * Proves the architecture end-to-end with a stateful in-memory cache mock and
 * the package's mock vision provider (no real LLM / network). The cache
 * service and the VISION_CHART_EXTRACTOR token are both overridden so the test
 * is hermetic and counts provider invocations exactly.
 */
describe('Extraction vision fallback (e2e, 05-01)', () => {
  let app: INestApplication;
  let mockProvider: VisionChartExtractor;
  let extractSpy: ReturnType<typeof vi.spyOn>;
  let cacheStore: Map<string, ExtractionResultDto>;
  let cacheRead: ReturnType<typeof vi.fn>;
  let cacheWrite: ReturnType<typeof vi.fn>;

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

  beforeAll(async () => {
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

    cacheStore = new Map<string, ExtractionResultDto>();
    const mockCache = {
      read: vi.fn(
        async (
          productKey: string,
          extractorVersion: string,
          parserVersion: string,
          aiModelVersion: string,
        ): Promise<ExtractionResultDto | null> => {
          const key = `${productKey}|${extractorVersion}|${parserVersion}|${aiModelVersion}`;
          return (cacheStore.get(key) as ExtractionResultDto) ?? null;
        },
      ),
      write: vi.fn(
        async (
          productKey: string,
          extractorVersion: string,
          parserVersion: string,
          aiModelVersion: string,
          _rawInputHash: string,
          result: ExtractionResultDto,
        ): Promise<void> => {
          const key = `${productKey}|${extractorVersion}|${parserVersion}|${aiModelVersion}`;
          cacheStore.set(key, result);
        },
      ),
    };
    cacheRead = mockCache.read;
    cacheWrite = mockCache.write;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ExtractionCacheService)
      .useValue(mockCache)
      .overrideProvider(VISION_CHART_EXTRACTOR)
      .useValue(mockProvider)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('image-chart -> vision fallback -> 200 fail:false with sizes + aiModelVersion', async () => {
    const res = await postNormalize(imageChartRaw).expect(200);
    const body = res.body as {
      sizes: unknown[];
      fail: boolean;
      extraction: { aiModelVersion: string };
    };
    expect(body.fail).toBe(false);
    expect(body.sizes.length).toBeGreaterThan(0);
    expect(body.extraction.aiModelVersion).toBe('gemini-3.6-flash');
    // First call is a cache miss -> provider ran exactly once.
    expect(extractSpy).toHaveBeenCalledTimes(1);
    expect(cacheWrite).toHaveBeenCalledTimes(1);
  });

  it('repeat identical image-chart -> cache hit (cachedAt) without re-invoking provider', async () => {
    const res = await postNormalize(imageChartRaw).expect(200);
    const body = res.body as {
      fail: boolean;
      extraction: { cachedAt: string };
    };
    expect(body.fail).toBe(false);
    expect(typeof body.extraction.cachedAt).toBe('string');
    expect(body.extraction.cachedAt.length).toBeGreaterThan(0);
    // Second identical call hit the cache -> provider still invoked only once.
    expect(extractSpy).toHaveBeenCalledTimes(1);
    expect(cacheRead).toHaveBeenCalledTimes(2);
  });

  it('plain text-chart -> 200 fail:false and provider never invoked', async () => {
    const res = await postNormalize(textChartRaw).expect(200);
    const body = res.body as { fail: boolean; sizes: unknown[] };
    expect(body.fail).toBe(false);
    expect(body.sizes.length).toBeGreaterThan(0);
    // Deterministic path: provider still invoked only once (from the vision tests).
    expect(extractSpy).toHaveBeenCalledTimes(1);
  });
});
