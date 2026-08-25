import { INestApplication, Logger, type LoggerService } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  VISION_CHART_EXTRACTOR,
  type VisionChartExtractor,
  type VisionExtractionContext,
  type VisionExtractionResult,
  type VisionFailReason,
} from '@fit/ai-extraction';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns/promises';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ExtractionCacheService } from '@fit/extraction-core';
import type { ExtractionResultDto } from '@fit/extraction-core';
import { createValidationPipe } from '../common/validation-pipe';

// The vision branch now performs a server-side, SSRF-guarded image fetch
// (CR-1/CR-2). These e2e tests override the provider but not the network, so
// stub the global fetch with a valid (tiny) image and resolve DNS to a public
// IP. This keeps the suite hermetic while still exercising the real provider
// path (the mock/scriptable providers ignore the image bytes).
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '0.0.0.0', family: 4 }]),
  ),
}));

const PUBLIC_IP = '93.184.216.34';

// `vi.mocked(lookup).mockResolvedValue` resolves the `lookup` overload set to a
// single `LookupAddress`; the SSRF guard actually awaits an array. Cast to
// satisfy the type without changing runtime behavior.
type DnsLookupRet = Awaited<ReturnType<typeof lookup>>;

beforeAll(() => {
  vi.mocked(lookup).mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet);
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
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/**
 * Fail-closed e2e (R009 / D-09/D-14/D-15/D-16/D-17) — hermetic, no live LLM.
 *
 * Proves the safe-degradation contract end-to-end through the real controller +
 * service: no-key env-gating, provider-throws, budget exhaustion, bounded
 * duration, and fail:true-not-cached. Each case must return HTTP 200 with
 * fail:true and an explicit diagnostic code — never a 5xx, never a hang.
 */

/** Scriptable vision provider: returns/throws whatever the test dictates. */
function scriptableProvider(
  behavior: () => Promise<VisionExtractionResult>,
): VisionChartExtractor {
  return { extract: () => behavior() };
}

/** No-op cache so fail-closed behavior tests stay hermetic (no DB writes). */
const noOpCache = {
  read: vi.fn(async () => null),
  write: vi.fn(async () => {
    /* no-op: cache writes are not asserted in these tests */
  }),
};

/** Stateful cache mock that records writes so we can assert fail:true is never stored. */
function statefulCacheMock() {
  const store = new Map<string, ExtractionResultDto>();
  return {
    store,
    read: vi.fn(
      async (
        productKey: string,
        extractorVersion: string,
        parserVersion: string,
        aiModelVersion: string,
      ): Promise<ExtractionResultDto | null> => {
        const key = `${productKey}|${extractorVersion}|${parserVersion}|${aiModelVersion}`;
        return (store.get(key) as ExtractionResultDto) ?? null;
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
        store.set(key, result);
      },
    ),
  };
}

const imageChartRaw = (url: string) => ({
  marketplace: 'temu',
  url,
  title: 'Chart Shirt',
  extractionMethod: 'image-chart',
  extractorVersion: '0.1.0',
  sizeChartImageUrl: 'https://img.example/chart.png',
});

function postNormalize(app: INestApplication, payload: Record<string, unknown>) {
  return request(app.getHttpServer()).post('/v1/extraction/normalize').send(payload);
}

function buildApp(overrides: {
  provider?: VisionChartExtractor;
  cache?: unknown;
  deleteGeminiKey?: boolean;
}): Promise<INestApplication> {
  const moduleRef = Test.createTestingModule({ imports: [AppModule] });
  if (overrides.deleteGeminiKey) {
    delete process.env.GEMINI_API_KEY;
  }
  if (overrides.cache !== undefined) {
    moduleRef.overrideProvider(ExtractionCacheService).useValue(overrides.cache);
  }
  if (overrides.provider !== undefined) {
    moduleRef.overrideProvider(VISION_CHART_EXTRACTOR).useValue(overrides.provider);
  }
  return moduleRef.compile().then((ref) => {
    const app = ref.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    return app.init().then(() => app);
  });
}

describe('Fail-closed: no-key env-gating (D-15)', () => {
  let app: INestApplication;
  const savedKey = process.env.GEMINI_API_KEY;

  beforeAll(async () => {
    // Force the env-gated factory to produce the AI_UNAVAILABLE provider.
    app = await buildApp({ cache: noOpCache, deleteGeminiKey: true });
  });

  afterAll(async () => {
    try {
      await app.close();
    } finally {
      if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
      else delete process.env.GEMINI_API_KEY;
    }
  });

  it('image-chart -> 200 fail:true with AI_UNAVAILABLE diagnostic (no LLM call, bounded < 5s)', async () => {
    const start = Date.now();
    const res = await postNormalize(app, imageChartRaw('https://img.example/goods_nokey')).expect(200);
    const elapsed = Date.now() - start;

    const body = res.body as { fail: boolean; diagnostics: { code: string }[] };
    expect(body.fail).toBe(true);
    expect(body.diagnostics.some((d) => d.code === 'AI_UNAVAILABLE')).toBe(true);
    // No network/LLM happens, so the response is bounded well under 5s.
    expect(elapsed).toBeLessThan(5000);
  });
});

describe('Fail-closed: provider throws (D-16)', () => {
  let app: INestApplication;
  // NestJS ConsoleLogger binds console at module load, so stdout/console spies
  // are bypassed under vitest. Use the static Logger.overrideLogger to route
  // every Logger instance (including the service's) to a recorder.
  const recorder: { logs: string[] } & LoggerService = {
    logs: [],
    log: (message: unknown) => recorder.logs.push(String(message)),
    error: (message: unknown) => recorder.logs.push(String(message)),
    warn: (message: unknown) => recorder.logs.push(String(message)),
    debug: () => {
      /* debug logs are not asserted */
    },
    verbose: () => {
      /* verbose logs are not asserted */
    },
  };

  beforeAll(async () => {
    const throwingProvider = scriptableProvider(async () => {
      throw new Error('network down');
    });
    app = await buildApp({ cache: noOpCache, provider: throwingProvider });
    // NestJS bootstraps/reset the static logger instance during app.init(), so
    // the override must be installed AFTER buildApp (routing is read at log time,
    // not at service-construction time).
    Logger.overrideLogger(recorder as LoggerService);
  });

  afterAll(async () => {
    await app.close();
    Logger.overrideLogger(false);
  });

  it('provider throws -> 200 (NOT 500) with fail:true + diagnostic, bounded < 5s', async () => {
    const start = Date.now();
    const res = await postNormalize(app, imageChartRaw('https://img.example/goods_throw')).expect(200);
    const elapsed = Date.now() - start;

    const body = res.body as { fail: boolean; diagnostics: { code: string }[] };
    expect(body.fail).toBe(true);
    expect(body.diagnostics.some((d) => d.code === 'IMAGE_UNREADABLE')).toBe(true);
    expect(elapsed).toBeLessThan(5000);
  });

  it('emits a structured ai_fallback_used log line (no key, no image bytes)', async () => {
    const res = await postNormalize(app, imageChartRaw('https://img.example/goods_throw2')).expect(200);
    expect(res.body.fail).toBe(true);

    const logged = recorder.logs.find((line) => line.includes('ai_fallback_used'));
    expect(logged).toBeDefined();
    expect(logged).toContain('"event":"ai_fallback_used"');
    expect(logged).toContain('"success":false');
    expect(logged).toContain('"reason":"IMAGE_UNREADABLE"');
    // T-05-04b/T-05-04d: key and raw image never appear in the log line.
    expect(logged).not.toContain('GEMINI_API_KEY');
    expect(logged).not.toContain('base64');
  });
});

describe('Fail-closed: budget exhausted (D-14)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const exhaustedProvider = scriptableProvider(
      async (): Promise<VisionExtractionResult> => ({
        ok: false,
        reason: 'VALIDATION_EXHAUSTED' as VisionFailReason,
      }),
    );
    app = await buildApp({ cache: noOpCache, provider: exhaustedProvider });
  });

  afterAll(async () => {
    await app.close();
  });

  it('budget exhausted -> 200 fail:true with VALIDATION_EXHAUSTED diagnostic', async () => {
    const res = await postNormalize(app, imageChartRaw('https://img.example/goods_exhausted')).expect(200);
    const body = res.body as { fail: boolean; diagnostics: { code: string }[] };
    expect(body.fail).toBe(true);
    expect(body.diagnostics.some((d) => d.code === 'VALIDATION_EXHAUSTED')).toBe(true);
  });
});

describe('Fail-closed: fail:true is never cached (D-11)', () => {
  let app: INestApplication;
  let cache: ReturnType<typeof statefulCacheMock>;
  let extractSpy: ReturnType<
    typeof vi.fn<(_image: unknown, _ctx: VisionExtractionContext) => Promise<VisionExtractionResult>>
  >;
  let provider: VisionChartExtractor;

  const url = 'https://img.example/goods_notcached';

  beforeAll(async () => {
    cache = statefulCacheMock();
    extractSpy = vi.fn<(_image: unknown, _ctx: VisionExtractionContext) => Promise<VisionExtractionResult>>();
    provider = {
      extract: (_image, _ctx) => {
        extractSpy(_image, _ctx);
        return Promise.resolve({
          ok: false,
          reason: 'AI_UNAVAILABLE' as VisionFailReason,
        });
      },
    };
    app = await buildApp({ cache, provider });
  });

  afterAll(async () => {
    await app.close();
  });

  it('two identical fail:true calls re-run the provider (cache stored nothing)', async () => {
    const r1 = await postNormalize(app, imageChartRaw(url)).expect(200);
    const r2 = await postNormalize(app, imageChartRaw(url)).expect(200);
    expect(r1.body.fail).toBe(true);
    expect(r2.body.fail).toBe(true);
    // Provider invoked on both calls — the fail:true result was never cached.
    expect(extractSpy).toHaveBeenCalledTimes(2);
    // The cache write mock was never called with a fail:true result (D-11).
    expect(cache.write).not.toHaveBeenCalled();
  });
});

describe('Fail-closed: provider returns ok:false reason degrades safely (D-16)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const oddProvider = scriptableProvider(
      async (): Promise<VisionExtractionResult> => ({
        ok: false,
        reason: 'IMAGE_UNREADABLE' as VisionFailReason,
      }),
    );
    app = await buildApp({ cache: noOpCache, provider: oddProvider });
  });

  afterAll(async () => {
    await app.close();
  });

  it('ok:false with IMAGE_UNREADABLE reason -> 200 fail:true + matching diagnostic', async () => {
    const res = await postNormalize(app, imageChartRaw('https://img.example/goods_odd')).expect(200);
    const body = res.body as { fail: boolean; diagnostics: { code: string }[] };
    expect(body.fail).toBe(true);
    expect(body.diagnostics.some((d) => d.code === 'IMAGE_UNREADABLE')).toBe(true);
  });
});
