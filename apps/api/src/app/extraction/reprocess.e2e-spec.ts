import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { ExtractionCacheService, EXTRACTION_QUEUE, RedisMappingService } from '@fit/extraction-core';
import { PrismaService } from '@fit/db';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

/**
 * Reprocess + health e2e (07-05 / D-06/D-07/H2/H3).
 *
 * Three overrides keep the harness hermetic (compose-less):
 * 1. ExtractionCacheService → controllable mock recording invalidateByProductKey
 * 2. Queue token → stubbed { add: async () => ({ id: 'reprocess-test-job' }) }
 * 3. RedisMappingService → no-op stub (absorbs setJobProductKey without Redis)
 *
 * Fresh app per test for throttle bucket isolation (mirrors 07-01's isolation rule).
 */

async function hasDb(): Promise<boolean> {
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

const dbAvailable = await hasDb();

describe('Reprocess + health (e2e, 07-05)', () => {
  let app: INestApplication;
  let invalidateSpy: ReturnType<typeof vi.fn>;
  let addSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    invalidateSpy = vi.fn(async () => {});
    addSpy = vi.fn(async () => ({ id: 'reprocess-test-job' }));

    const noOpCache = {
      read: vi.fn(async () => null),
      write: vi.fn(async () => {}),
      invalidateByProductKey: invalidateSpy,
      readLatestByProductKey: vi.fn(async () => null),
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ExtractionCacheService)
      .useValue(noOpCache)
      .overrideProvider(getQueueToken(EXTRACTION_QUEUE))
      .useValue({ add: addSpy })
      .overrideProvider(RedisMappingService)
      .useValue({
        setJobProductKey: vi.fn(async () => {}),
        getJobProductKey: vi.fn(async () => null),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', { exclude: ['metrics'] });
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  function postReprocess(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/reprocess').send(payload);
  }

  it('Test A: invalidate + enqueue with (marketplace, url)', async () => {
    const res = await postReprocess({
      marketplace: 'temu',
      url: 'https://www.temu.com/goods.html?goods_id=12345',
    }).expect(200);

    expect(res.body.invalidated).toBe(true);
    expect(res.body.status).toBe('queued');
    expect(typeof res.body.jobId).toBe('string');
    expect(invalidateSpy).toHaveBeenCalledOnce();
    expect(addSpy).toHaveBeenCalledOnce();
  });

  it('Test B: productKey-only returns enqueued:false with url-required reason', async () => {
    const res = await postReprocess({ productKey: 'abc123' }).expect(200);

    expect(res.body.invalidated).toBe(true);
    expect(res.body.enqueued).toBe(false);
    expect(res.body.reason).toBe('url required to re-extract');
    expect(invalidateSpy).toHaveBeenCalledOnce();
    expect(addSpy).not.toHaveBeenCalled();
  });

  it('Test C: empty body → 422 VALIDATION_FAILED', async () => {
    const res = await postReprocess({}).expect(422);
    expect(res.body.error?.code).toBeDefined();
  });

  it('Test D: D-07 prohibition — no TTL sweep/pruning/negative-cache methods', () => {
    const proto = ExtractionCacheService.prototype as Record<string, unknown>;
    const ownMethods = Object.getOwnPropertyNames(proto);
    expect(ownMethods).not.toContain('pruneExpired');
    expect(ownMethods).not.toContain('sweepTtl');
    expect(ownMethods).not.toContain('setNegativeCache');
  });

  it('Test E: 21st reprocess call → 429 RATE_LIMITED (throttle)', async () => {
    for (let i = 0; i < 20; i++) {
      await postReprocess({ productKey: `key-${i}` }).expect(200);
    }
    const res = await postReprocess({ productKey: 'key-21' }).expect(429);
    expect(res.body.error?.code).toBe('RATE_LIMITED');
  });

  describe.skipIf(!dbAvailable)('Test F: /health Redis connectivity', () => {
    it('GET /v1/health returns 200 with redis field', async () => {
      const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
      expect(res.body.redis).toMatch(/^(up|down)$/);
      expect(res.body.status).toBe('ok');
      expect(res.body.db).toBe('up');
    });
  });
});
