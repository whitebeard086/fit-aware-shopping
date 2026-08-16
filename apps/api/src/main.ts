import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { AllExceptionsFilter } from './app/common/filters/all-exceptions.filter';

function corsOrigins() {
  const allowed = new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  return (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin || origin.startsWith('chrome-extension://') || allowed.has(origin)) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  };
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: 422,
    }),
  );
  const httpAdapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
  app.enableCors({ origin: corsOrigins() });
  const port = process.env.PORT || 3000;
  await app.listen(port);
}
bootstrap();
