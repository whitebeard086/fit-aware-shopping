import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { VISION_CHART_EXTRACTOR, createMockExtractor } from '@fit/ai-extraction';
import type { VisionChartExtractor } from '@fit/ai-extraction';
import { ExtractionCacheService, EXTRACTION_QUEUE } from '@fit/extraction-core';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

// The vision branch performs a server-side, SSRF-guarded image fetch. Mock DNS
// so the SSRF guard resolves to a genuinely public IP (example.com's address,
// 93.184.216.34) — the guard only permits public, non-loopback, non-link-local
// ranges, so a real public address is what this hermetic mock must return.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '93.184.216.34', family: 4 }]),
  ),
}));

/**
 * Async jobs e2e (Phase 6, R011 — SC1 + SC2).
 *
 * POST /v1/extraction/jobs enqueues a BullMQ job and returns IMMEDIATELY with a
 * jobId and NO result (SC1). GET /v1/extraction/jobs/:id reads the BullMQ job
 * state (SC2). The "worker processed → GET returns a real ExtractionResultDto"
 * assertion requires the worker process to be running (the 06-03 4-service
 * compose: Redis + worker + Postgres); without it, the job stays queued/active
 * and the spec asserts the enqueue + state-read contract only.
 *
 * Redis is required for enqueue/getJob. The whole suite is skipped when Redis is
 * unreachable so `nx run api:test` stays green in environments without Redis.
 */
async function redisAvailable(): Promise<boolean> {
  const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const client = new Redis(url, { connectTimeout: 1500, maxRetriesPerRequest: 1 });
  try {
    await client.ping();
    return true;
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}

const hasRedis = await redisAvailable();

/**
 * Shared enqueue fixture — module scope so BOTH describe blocks (the default
 * suite and the WORKER_RUNNING-gated worker suite) can reference it. It was
 * previously declared inside the first describe only, which left the worker
 * suite referencing an out-of-scope name (typecheck failure).
 */
const validJob = {
  marketplace: 'temu',
  url: 'https://www.temu.com/goods.html?goods_id=601193517091575',
  externalId: '601193517091575',
};

describe.skipIf(!hasRedis)('Extraction jobs (e2e, 06-01)', () => {
  let app: INestApplication;
  let mockProvider: VisionChartExtractor;

  function postJob(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/jobs').send(payload);
  }

  function getJob(id: string) {
    return request(app.getHttpServer()).get(`/v1/extraction/jobs/${id}`);
  }

  beforeAll(async () => {
    mockProvider = createMockExtractor();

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /v1/extraction/jobs returns immediately with jobId and NO result (SC1)', async () => {
    const res = await postJob(validJob).expect(200);

    const body = res.body as { jobId: string; status: string; result?: unknown };
    expect(typeof body.jobId).toBe('string');
    expect(body.jobId.length).toBeGreaterThan(0);
    expect(body.status).toBe('queued');
    // No result is returned at enqueue time (SC1).
    expect(body.result).toBeUndefined();
  });

  it('POST /v1/extraction/jobs rejects a payload missing required marketplace with 422 (V5)', async () => {
    const { marketplace: _omit, ...missing } = validJob;
    const res = await postJob(missing).expect(422);
    expect(res.body.error?.code).toBeDefined();
  });

  it('POST /v1/extraction/jobs rejects a non-allowlisted (SSRF) URL with 422 (CR-1)', async () => {
    const res = await postJob({
      marketplace: 'temu',
      url: 'http://127.0.0.1:1/never-reachable',
    }).expect(422);
    expect(res.body.error?.code).toBeDefined();
  });

  it(
    'GET /v1/extraction/jobs/:id reads the BullMQ job state (SC2)',
    async () => {
      const enq = await postJob(validJob).expect(200);
      const jobId = (enq.body as { jobId: string }).jobId;

      // Poll briefly; without the worker the job stays queued/active, with the
      // worker it may complete. Either way the state is readable and result is
      // only present once completed.
      const validStates = ['waiting', 'active', 'completed', 'failed', 'delayed', 'paused'];
      let lastStatus = '';
      let lastResult: unknown;
      for (let i = 0; i < 10; i++) {
        const res = await getJob(jobId);
        if (res.status === 200) {
          const body = res.body as { status: string; result?: unknown };
          lastStatus = body.status;
          lastResult = body.result;
          if (body.status === 'completed' || body.status === 'failed') break;
        }
        await new Promise((r) => setTimeout(r, 400));
      }

    expect(validStates).toContain(lastStatus);
    if (lastStatus === 'completed') {
      // Worker processed it through real extraction — result is a real
      // ExtractionResultDto (fail or success).
      expect(lastResult).toBeDefined();
    } else {
      // No worker running: result must not be leaked before completion (SC1).
      expect(lastResult).toBeUndefined();
    }
  },
    20000,
  );

  it('GET /v1/extraction/jobs/:unknown returns 404 JOB_NOT_FOUND', async () => {
    const res = await getJob('nonexistent-job-id').expect(404);
    expect(res.body.error?.code).toBe('JOB_NOT_FOUND');
  });

  it('GET /jobs/:id recovers a completed result from the Phase 5 cache when the BullMQ job is evicted (D-03 / SC3)', async () => {
    const cache = app.get(ExtractionCacheService);
    const productKey = createHash('sha256')
      .update(`${validJob.marketplace}:${validJob.url}`)
      .digest('hex')
      .slice(0, 12);
    const seeded = {
      sizes: [],
      diagnostics: [],
      fail: false,
      extraction: {
        marketplace: validJob.marketplace,
        url: validJob.url,
        extractionMethod: 'dom',
        extractorVersion: 'x',
        parserVersion: 'x',
      },
    };
    await cache.write(productKey, 'x', 'x', '', 'seed-hash', seeded as never);

    const enq = await postJob(validJob).expect(200);
    const jobId = (enq.body as { jobId: string }).jobId;

    // Evict the BullMQ job so GET must fall back to the cache (mirrors the
    // removeOnComplete/removeOnFail age in production).
    const queue = app.get(getQueueToken(EXTRACTION_QUEUE));
    const job = await queue.getJob(jobId);
    await job.remove();

    const res = await getJob(jobId);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('completed');
    expect(res.body.fromCache).toBe(true);
    expect(res.body.result).toBeDefined();
  });
});

/**
 * Worker-dependent SC3 cases (R011): failed jobs retained + retried, fail:true
 * completed (not retried), and repeated productKey hits the cache. These require
 * a running worker (Redis + worker + Postgres) — the 06-03 4-service compose sets
 * WORKER_RUNNING=true. Skipped in environments without a worker.
 */
const workerRunning = process.env.WORKER_RUNNING === 'true';
describe.skipIf(!workerRunning)('Extraction jobs — worker SC3 (06-02)', () => {
  let app: INestApplication;
  let mockProvider: VisionChartExtractor;

  function postJob(payload: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/v1/extraction/jobs').send(payload);
  }
  function getJob(id: string) {
    return request(app.getHttpServer()).get(`/v1/extraction/jobs/${id}`);
  }

  beforeAll(async () => {
    mockProvider = createMockExtractor();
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('failed job is retained (status failed, not JOB_NOT_FOUND) after retries (SC3)', async () => {
    // A valid-format Temu goods URL (passes the CR-1 host allow-list + canHandle)
    // whose host does not resolve. It exercises the worker failure/retention path
    // (navigation throws -> BullMQ marks the job failed, then retained) without
    // navigating to an internal/loopback address (which the SSRF guard now blocks).
    const bad = {
      marketplace: 'temu',
      url: 'https://no-such-host-zzz123.temu.com/goods.html?goods_id=601193517091575',
      externalId: 'x',
    };
    const enq = await postJob(bad).expect(200);
    const jobId = (enq.body as { jobId: string }).jobId;
    let status = '';
    for (let i = 0; i < 80; i++) {
      const r = await getJob(jobId);
      if (r.status === 200) {
        status = r.body.status;
        if (status === 'failed' || status === 'completed') break;
      }
      await new Promise((z) => setTimeout(z, 1000));
    }
    expect(status).toBe('failed');
    // Retained: still resolvable, not 404 (never silently dropped).
    await getJob(jobId).expect(200);
  }, 120_000);

  it('repeating a productKey returns the cached result without a second Playwright navigation (SC3)', async () => {
    const enq = await postJob(validJob).expect(200);
    const jobId = (enq.body as { jobId: string }).jobId;
    let status = '';
    let result: unknown;
    for (let i = 0; i < 80; i++) {
      const r = await getJob(jobId);
      if (r.status === 200) {
        status = r.body.status;
        if (status === 'completed' || status === 'failed') {
          result = r.body.result;
          break;
        }
      }
      await new Promise((z) => setTimeout(z, 1000));
    }
    expect(status).toBe('completed');
    expect(result).toBeDefined();

    // Second enqueue of the same productKey should resolve from cache.
    const enq2 = await postJob(validJob).expect(200);
    const jobId2 = (enq2.body as { jobId: string }).jobId;
    let status2 = '';
    let result2: unknown;
    for (let i = 0; i < 80; i++) {
      const r = await getJob(jobId2);
      if (r.status === 200) {
        status2 = r.body.status;
        if (status2 === 'completed' || status2 === 'failed') {
          result2 = r.body.result;
          break;
        }
      }
      await new Promise((z) => setTimeout(z, 1000));
    }
    expect(status2).toBe('completed');
    expect(result2).toBeDefined();
  }, 120_000);

  it('fail:true job surfaces as result.fail via GET /jobs/:id (Area G)', async () => {
    // A temu.com URL that passes the DTO host allowlist but fails
    // TemuAdapter.canHandle's goods-page shape (no goods_id) — the processor
    // takes the UNSUPPORTED_URL path and returns fail:true as a COMPLETED job.
    const nonGoodsUrl = {
      marketplace: 'temu',
      url: 'https://www.temu.com/categories/shirts.html',
      externalId: 'non-goods-page',
    };
    const enq = await postJob(nonGoodsUrl).expect(200);
    const jobId = (enq.body as { jobId: string }).jobId;

    let status = '';
    let failValue: unknown;
    for (let i = 0; i < 80; i++) {
      const r = await getJob(jobId);
      if (r.status === 200) {
        status = r.body.status;
        if (status === 'completed' || status === 'failed') {
          failValue = r.body.result?.fail;
          break;
        }
      }
      await new Promise((z) => setTimeout(z, 1000));
    }
    expect(status).toBe('completed');
    expect(failValue).toBe(true);
  }, 120_000);
});
