import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Module-level singleton registry (D-05 / Area D).
 *
 * ONE Registry shared by MetricsController, MetricsInterceptor, and every
 * counter incremented inside ExtractionService / ExtractionController.
 * Module scope executes once per process, so collectDefaultMetrics cannot
 * double-register across tests in the same vitest worker.
 *
 * Worker consequence (documented, not a bug): when the worker context
 * instantiates ExtractionService, its increments land in the WORKER
 * process's copy of this singleton and are NOT scraped by the API
 * /metrics endpoint. Accepted for API-first observability per D-05.
 */
export const registry = new Registry();

collectDefaultMetrics({ register: registry });

// ── HTTP request metrics (MetricsInterceptor) ────────────────────────────────

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests processed',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

export const httpRequestDurationSeconds = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
  registers: [registry],
});

// ── Extraction pipeline metrics (ExtractionService call sites) ───────────────

export const extractionTotal = new Counter({
  name: 'extraction_total',
  help: 'Total extraction requests processed',
  labelNames: ['method', 'marketplace', 'fail'] as const,
  registers: [registry],
});

export const extractionCacheHitsTotal = new Counter({
  name: 'extraction_cache_hits_total',
  help: 'Total extraction cache hits',
  registers: [registry],
});

export const extractionCacheMissesTotal = new Counter({
  name: 'extraction_cache_misses_total',
  help: 'Total extraction cache misses',
  registers: [registry],
});

// ── Async job metrics (ExtractionController.createJob) ───────────────────────

export const extractionJobsTotal = new Counter({
  name: 'extraction_jobs_total',
  help: 'Total async extraction jobs enqueued',
  labelNames: ['status'] as const,
  registers: [registry],
});
