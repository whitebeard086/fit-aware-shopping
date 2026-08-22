import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './app/worker.module';

/**
 * Worker bootstrap (D-05): a headless NestJS ApplicationContext — no HTTP server.
 * The worker consumes the BullMQ `EXTRACTION_QUEUE` via `@Processor` and runs the
 * real Playwright + TemuAdapter + normalize + Phase 5 cache pipeline. Liveness is
 * the Redis/BullMQ connection (no HTTP port, unlike the API).
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  await app.init();
  // eslint-disable-next-line no-console
  console.log('[worker] extraction worker initialized');
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[worker] failed to start', err);
  process.exit(1);
});
