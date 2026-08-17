import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@fit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { ErrorCodes } from '../common/errors/error-codes';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { createValidationPipe } from '../common/validation-pipe';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Fixture-first: run-scoped identities so leftover rows from prior runs never collide
// (the auth e2e convention). Profiles cascade-delete with their user.
const runId = Date.now();

/**
 * Fit-profile CRUD (R001) e2e against fit_test. Behaviors pinned:
 * - create -> read round-trip with UUID id (D-08)
 * - D-09: 'in' display-unit payloads stored/read back as canonical cm; unit stays display-only
 * - D-06: cross-user access fail-closed 404 PROFILE_NOT_FOUND (findFirst({ id, userId }))
 * - guard: no token -> 401 (02-02 AuthGuard, no @Public() on these routes)
 */
describe('FitProfiles (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const userA = { email: `fit-profile-a-${runId}@example.com`, password: 'correct-horse-battery' };
  const userB = { email: `fit-profile-b-${runId}@example.com`, password: 'correct-horse-battery' };
  const fixtureEmails = [userA.email, userB.email];

  /** D-09 fixture: display unit 'in' with inch requirement values. */
  const inchProfile = {
    name: 'Slim Tee Preference',
    garmentCategory: 'top',
    preferredFit: 'slim',
    unit: 'in',
    requirements: [
      { type: 'chest', min: 30, max: 40, weight: 0.8, required: true },
      { type: 'length', target: 25, tolerance: 1.5, weight: 0.2, required: false },
    ],
  };

  /** Expected canonical cm via @fit/measurements toCm: 30->76.2, 40->101.6, 25->63.5, 1.5->3.81. */
  const canonicalRequirements = [
    { type: 'chest', min: 76.2, max: 101.6, weight: 0.8, required: true },
    { type: 'length', target: 63.5, tolerance: 3.81, weight: 0.2, required: false },
  ];

  let accessTokenA: string;
  let accessTokenB: string;
  let profileId: string;

  async function createProfile(token: string, payload: Record<string, unknown>) {
    const res = await request(app.getHttpServer())
      .post('/v1/fit-profiles')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)
      .expect(201);
    return res.body;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(createValidationPipe());
    const httpAdapterHost = app.get(HttpAdapterHost);
    app.useGlobalFilters(new AllExceptionsFilter(httpAdapterHost));
    await app.init();

    prisma = app.get(PrismaService);
    await prisma.user.deleteMany({ where: { email: { in: fixtureEmails } } });

    await request(app.getHttpServer()).post('/v1/auth/register').send(userA).expect(201);
    await request(app.getHttpServer()).post('/v1/auth/register').send(userB).expect(201);
    const loginA = await request(app.getHttpServer()).post('/v1/auth/login').send(userA).expect(200);
    const loginB = await request(app.getHttpServer()).post('/v1/auth/login').send(userB).expect(200);
    accessTokenA = loginA.body.accessToken;
    accessTokenB = loginB.body.accessToken;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: fixtureEmails } } });
    await app.close();
  });

  describe('create + read round-trip (Behavior 1)', () => {
    it('POST /v1/fit-profiles -> 201 with a UUID id; GET /:id returns the same profile', async () => {
      const created = await createProfile(accessTokenA, inchProfile);

      expect(created.id).toMatch(UUID_RE);
      expect(created.userId).toBeTruthy();
      profileId = created.id;

      const fetched = await request(app.getHttpServer())
        .get(`/v1/fit-profiles/${profileId}`)
        .set('Authorization', `Bearer ${accessTokenA}`)
        .expect(200);

      expect(fetched.body.id).toBe(profileId);
      expect(fetched.body.name).toBe(inchProfile.name);
      expect(fetched.body.garmentCategory).toBe('top');
      expect(fetched.body.preferredFit).toBe('slim');
    });
  });

  describe('D-09 cm canonicalization (Behavior 3)', () => {
    it("unit 'in' payload is stored/read back with canonical cm values; the unit field stays 'in'", async () => {
      const created = await createProfile(accessTokenA, inchProfile);

      expect(created.unit).toBe('in');
      expect(created.requirements).toEqual(canonicalRequirements);

      const fetched = await request(app.getHttpServer())
        .get(`/v1/fit-profiles/${created.id}`)
        .set('Authorization', `Bearer ${accessTokenA}`)
        .expect(200);

      expect(fetched.body.unit).toBe('in');
      expect(fetched.body.requirements).toEqual(canonicalRequirements);
    });
  });

  describe('ownership (Behavior 2 - D-06 fail-closed)', () => {
    it('GET /:id for another user profile -> 404 PROFILE_NOT_FOUND (consistent with not-found)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fit-profiles/${profileId}`)
        .set('Authorization', `Bearer ${accessTokenB}`)
        .expect(404);

      expect(res.body.error.code).toBe(ErrorCodes.PROFILE_NOT_FOUND);
    });

    it('GET /v1/fit-profiles lists ONLY the caller profiles', async () => {
      const listA = await request(app.getHttpServer())
        .get('/v1/fit-profiles')
        .set('Authorization', `Bearer ${accessTokenA}`)
        .expect(200);

      expect(Array.isArray(listA.body)).toBe(true);
      expect(listA.body.length).toBeGreaterThan(0);
      expect(listA.body.map((p: { id: string }) => p.id)).toContain(profileId);
      for (const profile of listA.body) {
        expect(profile.userId).toBeTruthy();
      }

      const listB = await request(app.getHttpServer())
        .get('/v1/fit-profiles')
        .set('Authorization', `Bearer ${accessTokenB}`)
        .expect(200);
      expect(listB.body).toEqual([]);
    });
  });

  describe('guard (Behavior 4)', () => {
    it('GET /v1/fit-profiles and GET /:id without a token -> 401', async () => {
      await request(app.getHttpServer()).get('/v1/fit-profiles').expect(401);
      await request(app.getHttpServer()).get('/v1/fit-profiles/some-id').expect(401);
    });
  });
});
