import { Controller, Get, INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import * as argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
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
  let jwtService: JwtService;

  // Fixture-first: run-scoped identities so leftover rows from prior runs never collide.
  const runId = Date.now();
  const credentials = {
    email: `auth-tracer-${runId}@example.com`,
    password: 'correct-horse-battery',
  };
  const dupUpper = 'AUTH-TRACER-UPPER@example.com';
  const dupLower = 'auth-tracer-upper@example.com';
  const unknownEmail = `auth-unknown-${runId}@example.com`;
  const fixtureEmails = [credentials.email, dupUpper.toLowerCase(), dupLower.toLowerCase(), unknownEmail];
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
    jwtService = app.get(JwtService);
    await prisma.user.deleteMany({ where: { email: { in: fixtureEmails } } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: fixtureEmails } } });
    await app.close();
  });

  describe('register -> login -> refresh (happy path)', () => {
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

  describe('negative paths (hardening)', () => {
    it('duplicate email -> 409 EMAIL_TAKEN after lowercase normalization', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ email: dupUpper, password: 'fixture-pass-123' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ email: dupLower, password: 'fixture-pass-123' })
        .expect(409);
      expect(res.body.error.code).toBe(ErrorCodes.EMAIL_TAKEN);
    });

    it('wrong password and unknown email -> 401 with identical error bodies (no enumeration)', async () => {
      const wrongPw = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: credentials.email, password: 'wrong-password-1' })
        .expect(401);
      const unknown = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: unknownEmail, password: 'wrong-password-1' })
        .expect(401);

      expect(wrongPw.body.statusCode).toBe(401);
      expect(unknown.body.statusCode).toBe(401);
      // Identical error payload (timestamp/path envelopes differ per request by design).
      expect(wrongPw.body.error).toEqual(unknown.body.error);
      expect(wrongPw.body.error.code).toBe(ErrorCodes.INVALID_CREDENTIALS);
    });

    it('malformed register/login DTOs -> 422 VALIDATION_FAILED', async () => {
      const badEmail = await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ email: 'not-an-email', password: 'password-123' })
        .expect(422);
      expect(badEmail.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);

      const shortPw = await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ email: `auth-short-${runId}@example.com`, password: 'short' })
        .expect(422);
      expect(shortPw.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);

      const badLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: 'not-an-email', password: 'password-123' })
        .expect(422);
      expect(badLogin.body.error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    });

    it('guarded route rejects garbage, expired, and missing tokens -> 401', async () => {
      await request(app.getHttpServer())
        .get('/v1/test-protected')
        .set('Authorization', 'Bearer garbage.token.value')
        .expect(401);

      const expired = await jwtService.signAsync({ sub: 'x' }, { expiresIn: '-1s' });
      await request(app.getHttpServer())
        .get('/v1/test-protected')
        .set('Authorization', `Bearer ${expired}`)
        .expect(401);

      await request(app.getHttpServer()).get('/v1/test-protected').expect(401);
    });

    it('refresh rejects access tokens and tokens without the refresh claim -> 401', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: accessToken })
        .expect(401);

      const noType = await jwtService.signAsync(
        { sub: 'x' },
        { secret: process.env.REFRESH_TOKEN_SECRET!, expiresIn: '7d' },
      );
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: noType })
        .expect(401);
    });
  });
});