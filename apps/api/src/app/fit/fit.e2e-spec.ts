import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import { ENGINE_VERSION } from '@fit/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

/**
 * POST /v1/fit/evaluate (D-01/D-02/D-03/D-06/D-10) — Task 1 anonymous tracer.
 *
 * The extension's wire shape is StructuredSizeRow[] (sizeLabel + rows with
 * label/value/min/max/unit + raw fields) — D-01 precision: normalizeChart's
 * input, NOT the API_CONTRACT example's RawSizeRow shape.
 */

const CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'insufficient'] as const;
const MEASUREMENT_STATUSES = ['match', 'close', 'miss', 'unavailable'] as const;

/** Inline profile (D-06 anonymous path) — requirements in canonical cm. */
const inlineProfile = {
  name: 'E2E Regular Tee',
  garmentCategory: 'top',
  preferredFit: 'regular',
  unit: 'cm',
  requirements: [
    { type: 'chest', min: 95, max: 110, weight: 0.6, required: true },
    { type: 'length', target: 70, tolerance: 3, weight: 0.4, required: false },
  ],
};

/** Product metadata (OQ3: no productId — the API derives a stable id). */
const product = {
  marketplace: 'temu',
  url: 'https://www.temu.com/goods.html?goods_id=601193517091571',
  title: 'E2E Test Tee',
};

/** First 12 hex chars of sha256('temu:https://www.temu.com/goods.html?goods_id=601193517091571'). */
const derivedProductId = '7efac83616d2';

/**
 * 3-row chart mixing cm and 'in' rows. XL carries an unknown label ('wingspan')
 * so the normalization diagnostic flows into warnings[] (D-02 / OQ2).
 */
const mixedChart = [
  {
    sizeLabel: 'M',
    rows: [
      { label: 'chest', value: 100, unit: 'cm' },
      { label: 'length', value: 71, unit: 'cm' },
    ],
  },
  {
    sizeLabel: 'L',
    rows: [
      { label: 'chest', min: 40, max: 42, unit: 'in' }, // 101.6 - 106.68 cm
      { label: 'length', value: 29, unit: 'in' }, // 73.66 cm
    ],
  },
  {
    sizeLabel: 'XL',
    rows: [
      { label: 'chest', value: 112, unit: 'cm' },
      { label: 'length', value: 76, unit: 'cm' },
      { label: 'wingspan', value: 50, unit: 'cm' }, // UNKNOWN_LABEL -> D-02 warning
    ],
  },
];

/** Chart that normalizes to zero usable sizes (D-03): unknown label + missing unit. */
const garbageChart = [
  { sizeLabel: 'M', rows: [{ label: 'wingspan', value: 5, unit: 'cm' }] },
  { sizeLabel: 'L', rows: [{ label: 'chest', value: 100 }] },
];

/** Profile whose required measurement is absent from every size (D-03 boundary). */
const insufficientProfile = {
  name: 'Insufficient Shoulder Data',
  garmentCategory: 'top',
  preferredFit: 'regular',
  unit: 'cm',
  requirements: [{ type: 'shoulder', weight: 1, required: true }],
};

const chestOnlyChart = [{ sizeLabel: 'M', rows: [{ label: 'chest', value: 100, unit: 'cm' }] }];

describe('Fit evaluate (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  function postEvaluate(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/fit/evaluate').send(payload);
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

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Behavior 1: anonymous evaluate -> 200 FitEvaluation (D-01/D-06)', () => {
    it('POST /v1/fit/evaluate with an inline profile + mixed cm/in chart -> 200 with the full FitEvaluation shape', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: mixedChart,
      }).expect(200);

      const body = res.body as {
        productId: string;
        recommendedSize: string;
        score: number;
        confidence: string;
        measurements: { type: string; status: string; score?: number; weight: number }[];
        warnings: string[];
        engineVersion: string;
      };

      expect(body.productId).toBe(derivedProductId); // OQ3: derived id
      expect(body.recommendedSize).toBe('M');
      expect(typeof body.score).toBe('number');
      expect(body.score).toBeGreaterThanOrEqual(0);
      expect(body.score).toBeLessThanOrEqual(100);
      expect(CONFIDENCE_LEVELS).toContain(body.confidence);
      expect(body.measurements).toHaveLength(2);
      for (const m of body.measurements) {
        expect(['chest', 'length']).toContain(m.type);
        expect(MEASUREMENT_STATUSES).toContain(m.status);
        expect(typeof m.score).toBe('number');
        expect(typeof m.weight).toBe('number');
      }
      expect(body.warnings[0]).toMatch(/^Overall fit: /);
      // D-02: the unknown-label diagnostic on the XL row surfaces in warnings
      expect(body.warnings.some((w: string) => w.includes('UNKNOWN_LABEL'))).toBe(true);
      expect(body.engineVersion).toBe(ENGINE_VERSION);
    });

    it('a present-but-invalid Bearer token -> 401 on the @OptionalAuth() route (guard verifies present tokens)', async () => {
      await request(app.getHttpServer())
        .post('/v1/fit/evaluate')
        .set('Authorization', 'Bearer not-a-real-jwt')
        .send({ profile: inlineProfile, product, sizes: mixedChart })
        .expect(401);
    });
  });

  describe('Behavior 2: determinism (R002 boundary)', () => {
    it('two identical payloads return deep-equal FitEvaluations', async () => {
      const payload = { profile: inlineProfile, product, sizes: mixedChart };
      const first = await postEvaluate(payload).expect(200);
      const second = await postEvaluate(payload).expect(200);
      expect(second.body).toEqual(first.body);
    });
  });

  describe('Behavior 3: zero usable sizes -> 422 UNPARSEABLE_CHART (D-03)', () => {
    it('a chart whose rows all reject -> 422 structured error, not a 200 with warnings', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: garbageChart,
      }).expect(422);

      expect(res.body.error.code).toBe(ErrorCodes.UNPARSEABLE_CHART);
    });
  });

  describe('Behavior 4: insufficient-data stays a 200 (D-03 boundary)', () => {
    it('a profile whose required measurement is missing from every size -> 200 confidence insufficient, no recommendedSize', async () => {
      const res = await postEvaluate({
        profile: insufficientProfile,
        product,
        sizes: chestOnlyChart,
      }).expect(200);

      const body = res.body as {
        confidence: string;
        recommendedSize?: string;
        measurements: unknown[];
        engineVersion: string;
      };
      expect(body.confidence).toBe('insufficient');
      expect(body.recommendedSize).toBeUndefined();
      expect(body.measurements).toEqual([]);
      expect(body.engineVersion).toBe(ENGINE_VERSION);
    });
  });

  describe('D-10 statelessness', () => {
    it('evaluate writes nothing to Postgres (user/profile counts unchanged)', async () => {
      const usersBefore = await prisma.user.count();
      const profilesBefore = await prisma.fitProfile.count();

      await postEvaluate({ profile: inlineProfile, product, sizes: mixedChart }).expect(200);

      expect(await prisma.user.count()).toBe(usersBefore);
      expect(await prisma.fitProfile.count()).toBe(profilesBefore);
    });
  });
});
