import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ExtractionCacheService } from '@fit/extraction-core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { createValidationPipe } from './common/validation-pipe';

/**
 * REQ-V1-DONE automated gate (07-06 / R012 SC1/SC5).
 *
 * The scripted API-level V1-done e2e: register → login → create profile →
 * normalize → evaluate → assert recommended size + why + confidence, plus a
 * safe insufficient-data case.
 *
 * GATED behind describe.skipIf(!hasDb) because register/login/profile all
 * hit the real Prisma client. Skipping the WHOLE spec when Postgres is
 * absent is deliberate: the normalize/evaluate legs alone would not satisfy
 * REQ-V1-DONE's profile leg.
 */

async function checkDb(): Promise<boolean> {
  try {
    const { PrismaClient } = await import('@prisma/client');
    const client = new PrismaClient();
    await client.$queryRaw`SELECT 1`;
    await client.$disconnect();
    return true;
  } catch {
    return false;
  }
}

const hasDb = await checkDb();

describe.skipIf(!hasDb)('V1-done e2e gate (REQ-V1-DONE, 07-06)', () => {
  let app: INestApplication;
  let token: string;
  let profileId: string;

  const noOpCache = {
    read: vi.fn(async () => null),
    write: vi.fn(async () => {}),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ExtractionCacheService)
      .useValue(noOpCache)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', { exclude: ['metrics'] });
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();

    // Step 1: Register + login → Bearer token. Create fit profile.
    const email = `v1done-${Date.now()}@test.local`;
    const password = 'V1DoneTest!234';

    await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email, password })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ email, password })
      .expect(200);

    token = loginRes.body.accessToken;

    const profileRes = await request(app.getHttpServer())
      .post('/v1/fit-profiles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        heightCm: 175,
        weightKg: 70,
        bodyType: 'athletic',
        fitPreference: 'regular',
        measurements: {
          chestCm: 96,
          waistCm: 80,
          hipCm: 98,
          shoulderCm: 44,
          armLengthCm: 64,
          inseamCm: 82,
        },
      })
      .expect(201);

    profileId = profileRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Step 2: normalize valid shirt → fail:false with sizes + confidence', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/extraction/normalize')
      .send({
        marketplace: 'temu',
        externalId: '605728379136156',
        url: 'https://www.temu.com/goods.html?goods_id=605728379136156',
        title: 'Polo Shirt',
        price: 15421,
        currency: 'USD',
        rawSizeChart: 'M: Chest: 100 cm, Length: 65 cm\nL: Chest: 104 cm, Length: 68 cm',
        extractionMethod: 'ssr-state',
        extractorVersion: '0.1.0',
      })
      .expect(200);

    expect(res.body.fail).toBe(false);
    expect(res.body.sizes.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.extraction.extractionConfidence).toBe('number');

    // Step 3: evaluate with fitProfileId → recommended size + why + confidence
    const evalRes = await request(app.getHttpServer())
      .post('/v1/fit/evaluate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        product: {
          id: 'v1done-test-product',
          title: 'Polo Shirt',
          url: 'https://www.temu.com/goods.html?goods_id=605728379136156',
          marketplace: 'temu',
          sizes: res.body.sizes.map((s: { label: string }) => ({
            label: s.label,
            measurements: [],
          })),
        },
        fitProfileId,
        normalizedSizes: res.body.sizes,
      })
      .expect(200);

    expect(evalRes.body.recommendedSize).toBeDefined();
    expect(typeof evalRes.body.recommendedSize).toBe('string');
    expect(Array.isArray(evalRes.body.measurements)).toBe(true);
    for (const m of evalRes.body.measurements) {
      expect(m.status).toBeDefined();
    }
    expect(['high', 'medium', 'low']).toContain(evalRes.body.confidence);
    expect(Array.isArray(evalRes.body.warnings)).toBe(true);
  });

  it('Step 4: insufficient-data → safe result (no invented recommendation)', async () => {
    // First: malformed chart normalize returns fail:true
    const normRes = await request(app.getHttpServer())
      .post('/v1/extraction/normalize')
      .send({
        marketplace: 'temu',
        externalId: 'malformed-test',
        url: 'https://www.temu.com/goods.html?goods_id=malformed',
        title: 'Bad Chart',
        price: 1000,
        currency: 'USD',
        rawSizeChart: 'M: wingspan: 50 cm\nL: unknownthing: 3 in',
        extractionMethod: 'ssr-state',
        extractorVersion: '0.1.0',
      })
      .expect(200);

    expect(normRes.body.fail).toBe(true);

    // Then: inline-sizes evaluate with malformed rows → 422 UNPARSEABLE_CHART
    const evalRes = await request(app.getHttpServer())
      .post('/v1/fit/evaluate')
      .send({
        product: {
          id: 'v1done-insufficient',
          title: 'Bad Chart',
          url: 'https://www.temu.com/goods.html?goods_id=malformed',
          marketplace: 'temu',
          sizes: [],
        },
        profile: {
          heightCm: 175,
          weightKg: 70,
          bodyType: 'athletic',
          fitPreference: 'regular',
          measurements: {
            chestCm: 96,
            waistCm: 80,
            hipCm: 98,
            shoulderCm: 44,
            armLengthCm: 64,
            inseamCm: 82,
          },
        },
        sizes: [
          {
            label: 'M',
            measurements: [
              { type: 'wingspan', value: 50, unit: 'cm' },
            ],
          },
        ],
      })
      .expect(422);

    expect(evalRes.body.error?.code).toBe('UNPARSEABLE_CHART');
    expect(evalRes.body.recommendedSize).toBeUndefined();
  });
});
