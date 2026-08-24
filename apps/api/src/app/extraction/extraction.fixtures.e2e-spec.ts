import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { VISION_CHART_EXTRACTOR, createMockExtractor } from '@fit/ai-extraction';
import { ExtractionCacheService } from '@fit/extraction-core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

/**
 * Extraction fixture regression suite (07-06 / R012 SC4).
 *
 * Table-driven cases against POST /v1/extraction/normalize catching
 * adapter/parser/mixed-units/malformed/incomplete/image-only drift before
 * users. All cases use chart TEXT embedded in the spec (the API consumes
 * text, not HTML — HTML fixtures belong to the deferred worker/Playwright path).
 */

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '93.184.216.34', family: 4 }]),
  ),
}));

const BASE = {
  marketplace: 'temu',
  externalId: '605728379136156',
  url: 'https://www.temu.com/goods.html?goods_id=605728379136156',
  title: 'Test Shirt',
  price: 1000,
  currency: 'USD',
  extractionMethod: 'ssr-state',
  extractorVersion: '0.1.0',
};

interface FixtureCase {
  name: string;
  rawSizeChart: string;
  extractionMethod?: string;
  sizeChartImageUrl?: string;
  expectFail: boolean;
  expectMinSizes: number;
  expectDiagCode?: string;
}

const FIXTURES: FixtureCase[] = [
  {
    name: 'normal shirt (2 sizes, 2 measurements each)',
    rawSizeChart: 'M: Chest: 100 cm, Length: 65 cm\nL: Chest: 104 cm, Length: 68 cm',
    expectFail: false,
    expectMinSizes: 2,
  },
  {
    name: 'mixed units (in + cm) normalizes without fail',
    rawSizeChart: 'M: Chest: 39 in, Length: 65 cm\nL: Chest: 41 in, Length: 68 cm',
    expectFail: false,
    expectMinSizes: 2,
  },
  {
    name: 'malformed (only unknown labels) → fail:true',
    rawSizeChart: 'M: wingspan: 50 cm\nL: unknownthing: 3 in',
    expectFail: true,
    expectMinSizes: 0,
  },
  {
    name: 'incomplete (no parseable measurements) → fail:true',
    rawSizeChart: 'M: \nL: ',
    expectFail: true,
    expectMinSizes: 0,
  },
];

describe('Extraction fixture regression (e2e, 07-06)', () => {
  let app: INestApplication;

  const noOpCache = {
    read: vi.fn(async () => null),
    write: vi.fn(async () => {}),
  };

  function postNormalize(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
  }

  beforeAll(async () => {
    // Stub fetch so the SSRF-guarded image fetch succeeds with a valid tiny image.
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

  for (const fixture of FIXTURES) {
    it(fixture.name, async () => {
      const res = await postNormalize({
        ...BASE,
        rawSizeChart: fixture.rawSizeChart,
        extractionMethod: fixture.extractionMethod ?? BASE.extractionMethod,
      }).expect(200);

      expect(res.body.fail).toBe(fixture.expectFail);
      expect(res.body.sizes.length).toBeGreaterThanOrEqual(fixture.expectMinSizes);

      if (fixture.expectDiagCode) {
        const codes = (res.body.diagnostics as Array<{ code: string }>).map((d) => d.code);
        expect(codes).toContain(fixture.expectDiagCode);
      }
    });
  }

  it('image-only (vision mock) → fail:false with aiModelVersion', async () => {
    const mockProvider = createMockExtractor();

    // Override the vision provider for this test only
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ExtractionCacheService)
      .useValue(noOpCache)
      .overrideProvider(VISION_CHART_EXTRACTOR)
      .useValue(mockProvider)
      .compile();

    const visionApp = moduleRef.createNestApplication();
    visionApp.setGlobalPrefix('v1');
    visionApp.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = visionApp.get(HttpAdapterHost);
    visionApp.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await visionApp.init();

    try {
      const res = await request(visionApp.getHttpServer())
        .post('/v1/extraction/normalize')
        .send({
          ...BASE,
          extractionMethod: 'image-chart',
          sizeChartImageUrl: 'https://img.temu.com/chart.png',
          rawSizeChart: undefined,
        })
        .expect(200);

      expect(res.body.fail).toBe(false);
      expect(res.body.sizes.length).toBeGreaterThanOrEqual(1);
      expect(res.body.extraction.aiModelVersion).toBeDefined();
    } finally {
      await visionApp.close();
    }
  });
});
