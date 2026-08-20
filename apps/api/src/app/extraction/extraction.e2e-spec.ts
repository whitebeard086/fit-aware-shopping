import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PARSER_VERSION } from '@fit/measurements';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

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

  function postNormalize(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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
