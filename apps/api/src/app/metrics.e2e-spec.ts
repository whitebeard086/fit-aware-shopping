import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { ExtractionCacheService, EXTRACTION_QUEUE, RedisMappingService } from '@fit/extraction-core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { createValidationPipe } from './common/validation-pipe';

/**
 * Prometheus /metrics e2e (07-04 / D-05 / R012 SC3).
 *
 * Three overrides keep the harness hermetic (compose-less):
 * 1. ExtractionCacheService → no-op mock (cache read always misses)
 * 2. Queue token → stubbed { add: async () => ({ id: 'metrics-test-job' }) }
 * 3. RedisMappingService → no-op stub (absorbs setJobProductKey without Redis)
 *
 * The harness MUST call setGlobalPrefix('v1', { exclude: ['metrics'] }) to
 * mirror the production prefix exclusion — without it, @Controller('metrics')
 * mounts at /v1/metrics and every unprefixed GET /metrics assertion returns 404.
 */
const noOpCache = {
  read: vi.fn(async () => null),
  write: vi.fn(async () => {}),
};

const stubQueue = {
  add: vi.fn(async () => ({ id: 'metrics-test-job' })),
};

const stubRedisMapping = {
  setJobProductKey: vi.fn(async () => {}),
  getJobProductKey: vi.fn(async () => null),
};

describe('Prometheus /metrics (e2e, 07-04)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ExtractionCacheService)
      .useValue(noOpCache)
      .overrideProvider(getQueueToken(EXTRACTION_QUEUE))
      .useValue(stubQueue)
      .overrideProvider(RedisMappingService)
      .useValue(stubRedisMapping)
      .compile();

    app = moduleRef.createNestApplication();
    // Prefix exclusion mirrors production main.ts — /metrics is unprefixed.
    app.setGlobalPrefix('v1', { exclude: ['metrics'] });
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const METRIC_NAMES = [
    'http_requests_total',
    'http_request_duration_seconds',
    'extraction_total',
    'extraction_cache_hits_total',
    'extraction_cache_misses_total',
    'extraction_jobs_total',
  ];

  it('Test A: GET /metrics returns 200 with all six metric families', async () => {
    const res = await request(app.getHttpServer()).get('/metrics').expect(200);

    expect(res.headers['content-type']).toMatch(/text\/plain/);
    for (const name of METRIC_NAMES) {
      expect(res.text).toContain(name);
    }
  });

  it('Test B: counters increment after normalize + job enqueue', async () => {
    // Trigger a normalize (cache miss → extraction_total + cache_misses increment)
    await request(app.getHttpServer())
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

    // Trigger a job enqueue (extraction_jobs_total{status="queued"} increments)
    await request(app.getHttpServer())
      .post('/v1/extraction/jobs')
      .send({
        marketplace: 'temu',
        url: 'https://www.temu.com/goods.html?goods_id=67890',
      })
      .expect(200);

    const res = await request(app.getHttpServer()).get('/metrics').expect(200);
    const body = res.text;

    // extraction_total should have at least one increment (may have labels)
    const extractionTotalLines = body.split('\n').filter((l) => l.startsWith('extraction_total'));
    expect(extractionTotalLines.length).toBeGreaterThanOrEqual(1);
    const extractionTotalValue = extractionTotalLines.reduce((sum, l) => sum + Number(l.split(' ')[1] ?? '0'), 0);
    expect(extractionTotalValue).toBeGreaterThanOrEqual(1);

    // extraction_cache_misses_total should have incremented (no-op cache = miss)
    const cacheMissLine = body.split('\n').find((l) => l.startsWith('extraction_cache_misses_total'));
    expect(cacheMissLine).toBeDefined();
    expect(Number(cacheMissLine!.split(' ')[1])).toBeGreaterThanOrEqual(1);

    // extraction_jobs_total{status="queued"} should have incremented
    expect(body).toContain('extraction_jobs_total{status="queued"}');
    const jobsLine = body
      .split('\n')
      .find((l) => l.startsWith('extraction_jobs_total{status="queued"}'));
    expect(jobsLine).toBeDefined();
    expect(Number(jobsLine!.split(' ')[1])).toBeGreaterThanOrEqual(1);
  });

  it('Test C: GET /metrics returns 200 without Authorization (proves @Public())', async () => {
    const res = await request(app.getHttpServer())
      .get('/metrics')
      .expect(200);

    expect(res.text).toContain('http_requests_total');
  });
});
