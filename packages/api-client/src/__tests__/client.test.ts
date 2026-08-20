import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApiClient } from '../client.js';
import { ApiError } from '../errors.js';
import type { RawSizeRow, StructuredSizeRow } from '@fit/measurements';

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

/** Helper to create a mock Response object. */
function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: { get: () => null }, // empty-body detection (client.ts Content-Length check)
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

describe('createApiClient', () => {
  let client: ReturnType<typeof createApiClient>;
  const mockGetAccessToken = vi.fn();
  const mockOnUnauthorized = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAccessToken.mockResolvedValue('test-token');
    client = createApiClient({
      baseUrl: 'http://localhost:3000',
      getAccessToken: mockGetAccessToken,
      onUnauthorized: mockOnUnauthorized,
    });
  });

  // --- Auth endpoints ---

  describe('register', () => {
    it('sends correct POST body and returns tokens', async () => {
      const tokens = { accessToken: 'access-123', refreshToken: 'refresh-456' };
      mockFetch.mockResolvedValueOnce(mockResponse(tokens));

      const result = await client.register('test@example.com', 'password123');

      expect(result).toEqual(tokens);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/auth/register',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
        }),
      );
    });
  });

  describe('login', () => {
    it('sends correct POST body and returns tokens', async () => {
      const tokens = { accessToken: 'access-789', refreshToken: 'refresh-012' };
      mockFetch.mockResolvedValueOnce(mockResponse(tokens));

      const result = await client.login('user@example.com', 'secret');

      expect(result).toEqual(tokens);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/auth/login',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: 'user@example.com', password: 'secret' }),
        }),
      );
    });
  });

  describe('refresh', () => {
    it('sends refresh token and returns new tokens', async () => {
      const tokens = { accessToken: 'new-access', refreshToken: 'new-refresh' };
      mockFetch.mockResolvedValueOnce(mockResponse(tokens));

      const result = await client.refresh('old-refresh-token');

      expect(result).toEqual(tokens);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/auth/refresh',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ refreshToken: 'old-refresh-token' }),
        }),
      );
    });
  });

  // --- Fit profile endpoints ---

  describe('listProfiles', () => {
    it('sends GET with Bearer token from getAccessToken', async () => {
      const profiles = [{ id: 'p1', userId: 'u1' }];
      mockFetch.mockResolvedValueOnce(mockResponse(profiles));

      const result = await client.listProfiles();

      expect(result).toEqual(profiles);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/fit-profiles',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
            'Content-Type': 'application/json',
          }),
        }),
      );
    });
  });

  describe('getProfile', () => {
    it('sends GET to /v1/fit-profiles/:id', async () => {
      const profile = { id: 'p1', userId: 'u1' };
      mockFetch.mockResolvedValueOnce(mockResponse(profile));

      const result = await client.getProfile('p1');

      expect(result).toEqual(profile);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/fit-profiles/p1',
        expect.any(Object),
      );
    });
  });

  describe('createProfile', () => {
    it('sends POST with profile data', async () => {
      const profile = { id: 'new-p', userId: 'u1' };
      mockFetch.mockResolvedValueOnce(mockResponse(profile));

      const data = { garmentCategory: 'shirt' as const, measurements: [] };
      const result = await client.createProfile(data as any);

      expect(result).toEqual(profile);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/fit-profiles',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(data),
        }),
      );
    });
  });

  describe('updateProfile', () => {
    it('sends PATCH with partial data', async () => {
      const profile = { id: 'p1', userId: 'u1' };
      mockFetch.mockResolvedValueOnce(mockResponse(profile));

      const result = await client.updateProfile('p1', { garmentCategory: 'pants' } as any);

      expect(result).toEqual(profile);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/fit-profiles/p1',
        expect.objectContaining({
          method: 'PATCH',
        }),
      );
    });
  });

  describe('deleteProfile', () => {
    it('returns the deleted FitProfile object (not void)', async () => {
      const deletedProfile = { id: 'p1', userId: 'u1', garmentCategory: 'shirt' };
      mockFetch.mockResolvedValueOnce(mockResponse(deletedProfile));

      const result = await client.deleteProfile('p1');

      expect(result).toEqual(deletedProfile);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/v1/fit-profiles/p1',
        expect.objectContaining({
          method: 'DELETE',
        }),
      );
    });
  });

  // --- Fit evaluation endpoints ---

  describe('evaluate', () => {
    it('with RawSizeRow[] sends converted StructuredSizeRow[] in request body', async () => {
      const evaluation = { recommendedSize: 'M', score: 85, confidence: 'high' };
      mockFetch.mockResolvedValueOnce(mockResponse(evaluation));

      const rawSizes: RawSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [{ label: 'Chest', min: 95, max: 100, unit: 'cm' }],
        },
      ];

      const result = await client.evaluate({
        product: { marketplace: 'temu', url: 'https://example.com/product/1' },
        sizes: rawSizes,
      });

      expect(result).toEqual(evaluation);

      // Verify the JSON body contains minUnit/maxUnit fields after conversion
      const callArgs = mockFetch.mock.calls[0];
      const body = JSON.parse(callArgs[1].body);
      // min and max are defined, so minUnit/maxUnit should be present with the unit value
      expect(body.sizes[0].rows[0].minUnit).toBe('cm');
      expect(body.sizes[0].rows[0].maxUnit).toBe('cm');
      expect(body.sizes[0].rows[0].min).toBe(95);
      expect(body.sizes[0].rows[0].max).toBe(100);
    });

    it('with StructuredSizeRow[] passes them through unchanged', async () => {
      const evaluation = { recommendedSize: 'L', score: 90, confidence: 'high' };
      mockFetch.mockResolvedValueOnce(mockResponse(evaluation));

      const structuredSizes: StructuredSizeRow[] = [
        {
          sizeLabel: 'L',
          rows: [
            { label: 'Waist', min: 80, max: 85, unit: 'cm', minUnit: 'cm', maxUnit: 'cm' },
          ],
        },
      ];

      const result = await client.evaluate({
        product: { marketplace: 'temu', url: 'https://example.com/product/2' },
        sizes: structuredSizes,
      });

      expect(result).toEqual(evaluation);

      // Verify the structured sizes are passed through as-is
      const callArgs = mockFetch.mock.calls[0];
      const body = JSON.parse(callArgs[1].body);
      expect(body.sizes[0].rows[0].minUnit).toBe('cm');
      expect(body.sizes[0].rows[0].maxUnit).toBe('cm');
    });

    it('with normalizedSizes skips conversion and sends normalizedSizes in the body (D-12)', async () => {
      const evaluation = { recommendedSize: 'M', score: 88, confidence: 'high' };
      mockFetch.mockResolvedValueOnce(mockResponse(evaluation));

      const result = await client.evaluate({
        product: { marketplace: 'temu', url: 'https://example.com/product/3' },
        normalizedSizes: [
          {
            label: 'M',
            measurements: [
              { type: 'chest', unit: 'cm', value: 100, sourceUnit: 'cm' },
            ],
          },
        ],
      });

      expect(result).toEqual(evaluation);

      const callArgs = mockFetch.mock.calls[0];
      const body = JSON.parse(callArgs[1].body);
      expect(body.normalizedSizes[0].measurements).toEqual([
        { type: 'chest', unit: 'cm', value: 100, sourceUnit: 'cm' },
      ]);
      expect(body.sizes).toBeUndefined();
      // POST /v1/fit/evaluate
      expect(callArgs[0]).toBe('http://localhost:3000/v1/fit/evaluate');
    });
  });

  // --- Extraction endpoints (D-11/D-14) ---

  describe('normalize', () => {
    it('POSTs RawProductData to /v1/extraction/normalize and returns NormalizeResult', async () => {
      const normalizeResult = {
        sizes: [],
        diagnostics: [],
        fail: true,
        extraction: {
          marketplace: 'temu',
          url: 'https://example.com/product/1',
          extractionMethod: 'ssr-state',
          extractorVersion: '0.1.0',
          parserVersion: '1.0.0',
        },
      };
      mockFetch.mockResolvedValueOnce(mockResponse(normalizeResult));

      const rawProductData = {
        marketplace: 'temu',
        externalId: '123',
        url: 'https://example.com/product/1',
        rawSizeChart: 'M: Chest: 100 cm',
        extractionMethod: 'ssr-state',
        extractorVersion: '0.1.0',
      };

      const result = await client.normalize(rawProductData);

      expect(result).toEqual(normalizeResult);
      const callArgs = mockFetch.mock.calls[0];
      expect(callArgs[0]).toBe('http://localhost:3000/v1/extraction/normalize');
      expect(JSON.parse(callArgs[1].body)).toEqual(rawProductData);
    });
  });

  // --- Error handling ---

  describe('error handling', () => {
    it('401 response triggers onUnauthorized callback and throws ApiError with code UNAUTHORIZED', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse({}, 401));

      try {
        await client.listProfiles();
        expect.unreachable('Should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect((e as ApiError).code).toBe('UNAUTHORIZED');
      }

      expect(mockOnUnauthorized).toHaveBeenCalled();
    });

    it('422 response with structured error throws ApiError with matching code', async () => {
      const errorBody = { code: 'VALIDATION_FAILED', message: 'Invalid input' };
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        json: () => Promise.resolve(errorBody),
      } as unknown as Response);

      try {
        await client.listProfiles();
        expect.unreachable('Should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect((e as ApiError).code).toBe('VALIDATION_FAILED');
        expect((e as ApiError).message).toBe('Invalid input');
      }
    });
  });

  // --- Anonymous calls ---

  describe('anonymous calls', () => {
    it('omits Authorization header when getAccessToken returns null', async () => {
      mockGetAccessToken.mockResolvedValueOnce(null);
      mockFetch.mockResolvedValueOnce(mockResponse([]));

      await client.listProfiles();

      const callArgs = mockFetch.mock.calls[0];
      const headers = callArgs[1].headers;
      expect(headers).not.toHaveProperty('Authorization');
    });
  });
});
