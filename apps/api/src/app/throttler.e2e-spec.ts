import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import { ExtractionCacheService } from '@fit/extraction-core';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { ErrorCodes } from './common/errors/error-codes';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { createValidationPipe } from './common/validation-pipe';

/**
 * Rate limiting e2e gate (Phase 7, R012 SC2 — D-02/D-03).
 *
 * Proves the tracer end-to-end: the three expensive endpoints reject excess
 * traffic with a STRUCTURED 429 ({ error: { code: 'RATE_LIMITED', retryAfter } })
 * and authenticated vs anonymous callers use DISTINCT buckets (hybrid keying).
 *
 * ISOLATION RULE (review fix — shared-throttler-store ordering flake): every
 * test builds its OWN TestingModule/app instance in beforeEach and closes it in
 * afterEach. The @nestjs/throttler v6 default store (ThrottlerStorageService)
 * lives INSIDE the app instance, so a fresh app means an empty bucket — no test
 * depends on execution order.
 */

/** Connectivity probe mirroring redisAvailable() in jobs.e2e-spec.ts: the
 *  register/login flow in the keying test needs LIVE Postgres, so the whole
 *  describe skips cleanly (instead of failing) when the DB is unreachable. */
async function postgresAvailable(): Promise<boolean> {
  let probe: PrismaService | undefined;
  try {
    probe = new PrismaService();
    await Promise.race([
      probe.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (probe) {
      await Promise.race([
        probe.$disconnect(),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]).catch(() => undefined);
    }
  }
}

const hasDb = await postgresAvailable();

/** Fresh app per test — standard AppModule harness (parity invariant) with a
 *  no-op cache so normalize stays hermetic (no DB reads/writes). */
async function buildThrottleApp(): Promise<INestApplication> {
  const noOpCache = {
    read: vi.fn(async () => null),
    write: vi.fn(async () => {
      /* no-op: cache writes are irrelevant to rate limiting */
    }),
  };
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ExtractionCacheService)
    .useValue(noOpCache)
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(createValidationPipe());
  const httpAdapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
  await app.init();
  return app;
}

/** Valid RawProductData (text chart → deterministic path; no vision/network). */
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

interface ThrottleErrorBody {
  statusCode: number;
  error: { code: string; message: string; retryAfter: number };
}

describe('Rate-limit boundary (e2e, 07-01): POST /v1/extraction/normalize', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await buildThrottleApp();
  });

  afterEach(async () => {
    if (app) await app.close();
  });

  function postNormalize(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
  }

  it(
    'requests 1..20 succeed; request 21 is the FIRST 429 with code RATE_LIMITED and integer-seconds retryAfter ≤ 60 (budget boundary)',
    async () => {
      for (let i = 0; i < 20; i++) {
        await postNormalize(validRaw).expect(200);
      }

      const res = await postNormalize(validRaw).expect(429);
      const body = res.body as ThrottleErrorBody;
      expect(body.statusCode).toBe(429);
      expect(body.error.code).toBe(ErrorCodes.RATE_LIMITED);
      expect(body.error.message).toBe('Rate limit exceeded');
      // HTTP Retry-After semantics: positive integer SECONDS (ttl is 60_000ms).
      expect(Number.isInteger(body.error.retryAfter)).toBe(true);
      expect(body.error.retryAfter).toBeGreaterThan(0);
      expect(body.error.retryAfter).toBeLessThanOrEqual(60);
    },
    120_000,
  );

  it(
    'legit traffic is NOT blocked: a single call under the limit returns 200 fail:false in its own fresh bucket',
    async () => {
      const res = await postNormalize(validRaw).expect(200);
      const body = res.body as { fail: boolean; sizes: unknown[] };
      expect(body.fail).toBe(false);
      expect(body.sizes.length).toBeGreaterThan(0);
    },
    30_000,
  );
});

/**
 * Hybrid keying (D-03) on POST /v1/fit/evaluate: anonymous callers share the
 * per-IP bucket (127.0.0.1 behind localhost — accepted for single-user V1),
 * authenticated callers are keyed by their JWT subject. INFRA-GATED (review
 * fix): register/login need live Postgres, hence describe.skipIf(!hasDb).
 *
 * Run-scoped identity so leftover rows from prior runs never collide
 * (the 02-02/02-03 convention).
 */
const runId = Date.now();
const throttleUser = { email: `throttle-eval-${runId}@example.com`, password: 'correct-horse-battery' };

/** Minimal inline-profile evaluate fixtures (mirror fit.e2e-spec.ts shapes). */
const inlineProfile = {
  name: 'Throttle E2E Tee',
  garmentCategory: 'top',
  preferredFit: 'regular',
  unit: 'cm',
  requirements: [
    { type: 'chest', min: 95, max: 110, weight: 0.6, required: true },
    { type: 'length', target: 70, tolerance: 3, weight: 0.4, required: false },
  ],
};
const evaluateProduct = {
  marketplace: 'temu',
  url: 'https://www.temu.com/goods.html?goods_id=601193517091571',
  title: 'Throttle E2E Product',
};
const evaluateSizes = [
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
      { label: 'chest', value: 106, unit: 'cm' },
      { label: 'length', value: 74, unit: 'cm' },
    ],
  },
];
const evaluatePayload = { profile: inlineProfile, product: evaluateProduct, sizes: evaluateSizes };

describe.skipIf(!hasDb)(
  'Rate-limit hybrid keying (e2e, 07-01): POST /v1/fit/evaluate (D-03)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let accessToken: string;

    beforeEach(async () => {
      app = await buildThrottleApp();
      prisma = app.get(PrismaService);
    });

    afterEach(async () => {
      if (app) await app.close();
    });

    function postEvaluate(token?: string) {
      const req = request(app.getHttpServer()).post('/v1/fit/evaluate');
      if (token) req.set('Authorization', `Bearer ${token}`);
      return req.send(evaluatePayload);
    }

    it(
      'the anonymous (IP) bucket exhausts at request 21 while an authenticated caller keys a DISTINCT bucket by JWT sub',
      async () => {
        // Live register/login flow (real PrismaService — NO override here).
        await prisma.user.deleteMany({ where: { email: throttleUser.email } });
        await request(app.getHttpServer())
          .post('/v1/auth/register')
          .send(throttleUser)
          .expect(201);
        const login = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send(throttleUser)
          .expect(200);
        accessToken = login.body.accessToken as string;
        expect(typeof accessToken).toBe('string');

        // Anonymous: requests 1..20 succeed, request 21 -> structured 429.
        for (let i = 0; i < 20; i++) {
          await postEvaluate().expect(200);
        }
        const anonRes = await postEvaluate().expect(429);
        expect((anonRes.body as ThrottleErrorBody).error.code).toBe(ErrorCodes.RATE_LIMITED);

        // Authenticated: if keying were IP-only, call #1 would already be 429
        // (the IP bucket was just exhausted). 20 successes prove the sub-keyed
        // bucket started empty; #21 proves IT enforces its own limit too.
        for (let i = 0; i < 20; i++) {
          await postEvaluate(accessToken).expect(200);
        }
        const authRes = await postEvaluate(accessToken).expect(429);
        const authBody = authRes.body as ThrottleErrorBody;
        expect(authBody.error.code).toBe(ErrorCodes.RATE_LIMITED);
        expect(Number.isInteger(authBody.error.retryAfter)).toBe(true);

        // Cleanup (run-scoped identity; profiles cascade with the user).
        await prisma.user.deleteMany({ where: { email: throttleUser.email } });
      },
      180_000,
    );
  },
);
