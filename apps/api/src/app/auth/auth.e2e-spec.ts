import { Controller, Get, INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import * as argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';

/**
 * Minimal guarded route declared inside the auth test module. Deliberately NOT
 * @Public() so the global APP_GUARD covers it. Single-segment controller: the
 * 'v1' prefix comes from the global prefix applied below (parity with main.ts).
 */
@Controller('test-protected')
class TestProtectedController {
  @Get()
  check() {
    return { ok: true };
  }
}

/** Recursively asserts no response body key is (or contains) a password-hash field. */
function expectNoPasswordHashField(body: unknown): void {
  if (Array.isArray(body)) {
    for (const item of body) expectNoPasswordHashField(item);
    return;
  }
  if (body !== null && typeof body === 'object') {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      expect(key.toLowerCase()).not.toContain('passwordhash');
      expectNoPasswordHashField(value);
    }
  }
}

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  // Fixture-first: run-scoped identity so leftover rows from prior runs never collide.
  const runId = Date.now();
  const credentials = {
    email: `auth-tracer-${runId}@example.com`,
    password: 'correct-horse-battery',
  };
  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestProtectedController],
    }).compile();

    app = moduleRef.createNestApplication();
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
    await app.init();

    prisma = app.get(PrismaService);
    await prisma.user.deleteMany({ where: { email: credentials.email } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: credentials.email } });
    await app.close();
  });

  it('register: 201 with a token pair and stores an argon2id hash (never the plaintext)', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send(credentials)
      .expect(201);

    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('refreshToken');
    expectNoPasswordHashField(res.body);

    // Behavior 1: the stored passwordHash is an argon2id hash, not the plaintext.
    const row = await prisma.user.findUnique({ where: { email: credentials.email } });
    expect(row).not.toBeNull();
    expect(row!.passwordHash).not.toBe(credentials.password);
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(argon2.verify(row!.passwordHash, credentials.password)).resolves.toBe(true);
  });

  it('login: 200 with a fresh token pair for valid credentials', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send(credentials)
      .expect(200);

    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expectNoPasswordHashField(res.body);

    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;
  });

  it('refresh: 200 with a NEW access+refresh pair (different accessToken)', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.accessToken).not.toBe(accessToken);
    expect(res.body.refreshToken).toBeTruthy();
    expectNoPasswordHashField(res.body);
  });

  it('protected route: 401 without a token, 200 with the valid access token', async () => {
    await request(app.getHttpServer()).get('/v1/test-protected').expect(401);

    const res = await request(app.getHttpServer())
      .get('/v1/test-protected')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body).toEqual({ ok: true });
  });
});