import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import { ENGINE_VERSION } from '@fit/types';
import { normalizeChart } from '@fit/measurements';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

/**
 * POST /v1/fit/evaluate (D-01/D-02/D-03/D-06/D-10) — full e2e suite.
 *
 * Task 1: anonymous tracer (Behaviors 1-4 + D-02 + D-10).
 * Task 2: fitProfileId path + XOR edge cases + payload-size guards.
 *
 * The extension's wire shape is StructuredSizeRow[] (sizeLabel + rows with
 * label/value/min/max/unit + raw fields) — D-01 precision: normalizeChart's
 * input, NOT the API_CONTRACT example's RawSizeRow shape.
 */

const CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'insufficient'] as const;
const MEASUREMENT_STATUSES = ['match', 'close', 'miss', 'unavailable'] as const;

// Run-scoped fixture identities so leftover rows from prior runs never collide
// (the 02-02/02-03 convention). Profiles cascade-delete with their user.
const runId = Date.now();
const userA = { email: `fit-eval-a-${runId}@example.com`, password: 'correct-horse-battery' };
const userB = { email: `fit-eval-b-${runId}@example.com`, password: 'correct-horse-battery' };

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
  let accessTokenA: string;
  let accessTokenB: string;
  let profileIdA: string;

  function postEvaluate(payload: Record<string, unknown>, token?: string) {
    const req = request(app.getHttpServer()).post('/v1/fit/evaluate');
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send(payload);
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

    // Task 2 fixture setup: register two users, login both, create a profile for A.
    // Run-scoped emails so leftover rows from prior runs never collide.
    await prisma.user.deleteMany({ where: { email: { in: [userA.email, userB.email] } } });
    await request(app.getHttpServer()).post('/v1/auth/register').send(userA).expect(201);
    await request(app.getHttpServer()).post('/v1/auth/register').send(userB).expect(201);
    const loginA = await request(app.getHttpServer()).post('/v1/auth/login').send(userA).expect(200);
    const loginB = await request(app.getHttpServer()).post('/v1/auth/login').send(userB).expect(200);
    accessTokenA = loginA.body.accessToken;
    accessTokenB = loginB.body.accessToken;

    const created = await request(app.getHttpServer())
      .post('/v1/fit-profiles')
      .set('Authorization', `Bearer ${accessTokenA}`)
      .send(inlineProfile)
      .expect(201);
    profileIdA = created.body.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [userA.email, userB.email] } } });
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

  /**
   * Task 2: fitProfileId path + DTO/XOR edge cases + payload-size DoS guards.
   * Implementation is already in place from Task 1 (FitService D-06 gate,
   * getOwnedProfile fail-closed ownership, IsXor constraint, DTO size caps).
   * These tests pin the behaviors end-to-end.
   */

  describe('Task 2 Behavior 1: fitProfileId + valid owner token -> 200 (D-06)', () => {
    it('saved-profile evaluate returns identical results to the same inline profile', async () => {
      const inlineRes = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: mixedChart,
      }).expect(200);

      const savedRes = await postEvaluate(
        { fitProfileId: profileIdA, product, sizes: mixedChart },
        accessTokenA,
      ).expect(200);

      // Same engine, same profile content, same chart -> byte-identical outcome
      // (the saved profile's canonical-cm requirements match the inline cm payload).
      expect(savedRes.body).toEqual(inlineRes.body);
    });
  });

  describe('Task 2 Behavior 2: fitProfileId auth/ownership (D-06 fail-closed)', () => {
    it('fitProfileId + no token -> 401 AUTH_REQUIRED (service gate, since @OptionalAuth admits the anonymous request)', async () => {
      const res = await postEvaluate({
        fitProfileId: profileIdA,
        product,
        sizes: mixedChart,
      }).expect(401);
      expect(res.body.error.code).toBe(ErrorCodes.AUTH_REQUIRED);
    });

    it("fitProfileId + another user's token -> 404 PROFILE_NOT_FOUND (fail-closed: findFirst({ id, userId }) returns null)", async () => {
      const res = await postEvaluate(
        { fitProfileId: profileIdA, product, sizes: mixedChart },
        accessTokenB,
      ).expect(404);
      expect(res.body.error.code).toBe(ErrorCodes.PROFILE_NOT_FOUND);
    });

    it('fitProfileId + unknown id + owner token -> 404 PROFILE_NOT_FOUND (consistent with not-owner)', async () => {
      const unknownId = '00000000-0000-4000-8000-000000000000';
      const res = await postEvaluate(
        { fitProfileId: unknownId, product, sizes: mixedChart },
        accessTokenA,
      ).expect(404);
      expect(res.body.error.code).toBe(ErrorCodes.PROFILE_NOT_FOUND);
    });
  });

  describe('Task 2 Behavior 3: XOR validation (research Pitfall 4)', () => {
    it('both fitProfileId AND profile -> 422 VALIDATION_FAILED', async () => {
      const res = await postEvaluate(
        { fitProfileId: profileIdA, profile: inlineProfile, product, sizes: mixedChart },
        accessTokenA,
      ).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect(res.body.error.message).toEqual(
        expect.arrayContaining([expect.stringMatching(/exactly one of/)]),
      );
    });

    it('neither fitProfileId nor profile -> 422 VALIDATION_FAILED', async () => {
      const res = await postEvaluate({ product, sizes: mixedChart }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });
  });

  describe('Task 2 Behavior 4: payload-size DoS guards (T-02-07, ASVS V5)', () => {
    it('sizes > 50 -> 422 VALIDATION_FAILED (@ArrayMaxSize(50))', async () => {
      const oversizedSizes = Array.from({ length: 51 }, (_, i) => ({
        sizeLabel: `S${i}`,
        rows: [{ label: 'chest', value: 100, unit: 'cm' }],
      }));
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: oversizedSizes,
      }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });

    it('rows per size > 20 -> 422 VALIDATION_FAILED (@ArrayMaxSize(20))', async () => {
      const oversizedRows = Array.from({ length: 21 }, (_, i) => ({
        label: 'chest',
        value: 100 + i,
        unit: 'cm',
      }));
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: [{ sizeLabel: 'M', rows: oversizedRows }],
      }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });

    it('sizeLabel > 64 chars -> 422 VALIDATION_FAILED (@MaxLength(64))', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: [{ sizeLabel: 'M'.repeat(65), rows: [{ label: 'chest', value: 100, unit: 'cm' }] }],
      }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });

    it('product url > 512 chars -> 422 VALIDATION_FAILED (@MaxLength(512))', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product: { ...product, url: `https://example.com/${'x'.repeat(500)}` },
        sizes: mixedChart,
      }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });
  });

  describe('Task 2 D-10 statelessness on the authed path', () => {
    it('authenticated fitProfileId evaluate writes nothing to Postgres', async () => {
      const usersBefore = await prisma.user.count();
      const profilesBefore = await prisma.fitProfile.count();

      await postEvaluate(
        { fitProfileId: profileIdA, product, sizes: mixedChart },
        accessTokenA,
      ).expect(200);

      expect(await prisma.user.count()).toBe(usersBefore);
      expect(await prisma.fitProfile.count()).toBe(profilesBefore);
    });
  });

  describe('Task 3: normalizedSizes variant (D-12)', () => {
    // normalizeChart is deterministic — the pre-normalized sizes sent as
    // normalizedSizes are exactly what the API would produce inline.
    const normalizedSizes = normalizeChart(mixedChart as never).sizes;

    it('evaluate with normalizedSizes -> 200, deep-equal to the same chart via inline sizes (success criterion 4)', async () => {
      const inlineRes = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: mixedChart,
      }).expect(200);

      const normalizedRes = await postEvaluate({
        profile: inlineProfile,
        product,
        normalizedSizes,
      }).expect(200);

      expect(normalizedRes.body).toEqual(inlineRes.body);
    });

    it('both sizes AND normalizedSizes -> 422 VALIDATION_FAILED (XOR)', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
        sizes: mixedChart,
        normalizedSizes,
      }).expect(422);

      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect(res.body.error.message).toEqual(
        expect.arrayContaining([expect.stringMatching(/exactly one of sizes, normalizedSizes/)]),
      );
    });

    it('neither sizes nor normalizedSizes -> 422 VALIDATION_FAILED (XOR)', async () => {
      const res = await postEvaluate({
        profile: inlineProfile,
        product,
      }).expect(422);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });
  });
});
