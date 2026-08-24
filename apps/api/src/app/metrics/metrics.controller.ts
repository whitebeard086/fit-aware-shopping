import { Controller, Get, Header } from '@nestjs/common';
import { registry } from '@fit/extraction-core';
import { Public } from '../auth/auth.guard';

/**
 * Prometheus scrape endpoint (D-05 / Area D).
 *
 * Unprefixed — setGlobalPrefix('v1', { exclude: ['metrics'] }) in main.ts
 * ensures Prometheus scrapes /metrics, not /v1/metrics. Marked @Public() so
 * the global fail-closed AuthGuard does not block the scraper (Pitfall 4).
 */
@Controller('metrics')
export class MetricsController {
  @Public()
  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async scrape(): Promise<string> {
    return registry.metrics();
  }
}
