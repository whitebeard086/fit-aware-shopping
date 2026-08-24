import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { AllExceptionsFilter } from './app/common/filters/all-exceptions.filter';
import { createValidationPipe } from './app/common/validation-pipe';

function corsOrigins() {
  const isDev = process.env.NODE_ENV !== 'production';
  const allowed = new Set(
    isDev
      ? ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:4200']
      : (process.env.CORS_ALLOWED_ORIGINS ?? '').split(',').filter(Boolean),
  );
  // Validate against known extension IDs to prevent any installed extension from accessing the API
  // NOTE: When CORS_ALLOWED_EXTENSION_IDS is empty (default), ALL chrome-extension://
  // origins are rejected in dev mode. Only explicitly listed extension IDs are allowed.
  const ALLOWED_EXTENSION_IDS = new Set(
    (process.env.CORS_ALLOWED_EXTENSION_IDS ?? '').split(',').filter(Boolean),
  );
  return (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin || allowed.has(origin)) {
      cb(null, true);
    } else if (isDev && origin.startsWith('chrome-extension://')) {
      const extId = origin.replace('chrome-extension://', '').replace(/\/$/, '');
      cb(null, ALLOWED_EXTENSION_IDS.has(extId));
    } else {
      cb(null, false);
    }
  };
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1', { exclude: ['metrics'] });
  app.useGlobalPipes(createValidationPipe());
  const httpAdapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
  app.enableCors({ origin: corsOrigins() });
  const port = process.env.PORT || 3000;
  await app.listen(port);
}
bootstrap();
