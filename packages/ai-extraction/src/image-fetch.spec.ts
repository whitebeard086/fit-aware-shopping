import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchImageCapped, ImageFetchError } from './image-fetch.js';

const URL = 'https://example.com/chart.png';

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakeResponse(overrides: {
  ok?: boolean;
  status?: number;
  contentType?: string;
  contentLength?: string | null;
  body?: { getReader: () => { read: () => Promise<{ done: boolean; value?: Uint8Array }> } } | null;
}): Response {
  const headers = {
    get: (k: string) => {
      if (k === 'content-type') return overrides.contentType ?? '';
      if (k === 'content-length') return overrides.contentLength ?? null;
      return null;
    },
  };
  return {
    ok: overrides.ok ?? true,
    status: overrides.status ?? 200,
    headers,
    body: overrides.body ?? null,
  } as unknown as Response;
}

describe('fetchImageCapped (D-07)', () => {
  it('non-200 response throws IMAGE_UNREADABLE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fakeResponse({ ok: false, status: 404 })),
    );
    await expect(fetchImageCapped(URL)).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });

  it('non-image content-type throws IMAGE_UNREADABLE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse({ ok: true, status: 200, contentType: 'text/html' }),
      ),
    );
    await expect(fetchImageCapped(URL)).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });

  it('content-length over the cap throws IMAGE_TOO_LARGE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse({
          ok: true,
          status: 200,
          contentType: 'image/png',
          contentLength: '999999999',
        }),
      ),
    );
    await expect(fetchImageCapped(URL, 5 * 1024 * 1024)).rejects.toMatchObject({
      code: 'IMAGE_TOO_LARGE',
    });
  });

  it('streamed bytes over the cap throws IMAGE_TOO_LARGE', async () => {
    const chunk = new Uint8Array(1000);
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: chunk })
        .mockResolvedValueOnce({ done: false, value: chunk })
        .mockResolvedValueOnce({ done: true }),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse({
          ok: true,
          status: 200,
          contentType: 'image/png',
          body: { getReader: () => reader },
        }),
      ),
    );
    await expect(fetchImageCapped(URL, 1500)).rejects.toMatchObject({
      code: 'IMAGE_TOO_LARGE',
    });
  });

  it('a valid small image returns base64 + mimeType', async () => {
    const body = new Uint8Array([1, 2, 3]);
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: body })
        .mockResolvedValueOnce({ done: true }),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse({
          ok: true,
          status: 200,
          contentType: 'image/png',
          body: { getReader: () => reader },
        }),
      ),
    );
    const result = await fetchImageCapped(URL, 5 * 1024 * 1024);
    expect(result.mimeType).toBe('image/png');
    expect(result.base64).toBe(Buffer.from([1, 2, 3]).toString('base64'));
  });

  it('timeout does not hang: abort converts to IMAGE_UNREADABLE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, opts?: { signal?: AbortSignal }) => {
        return new Promise<Response>((_resolve, reject) => {
          opts?.signal?.addEventListener?.('abort', () =>
            reject(new Error('aborted')),
          );
        });
      }),
    );
    await expect(fetchImageCapped(URL, 5 * 1024 * 1024, 10)).rejects.toBeInstanceOf(
      ImageFetchError,
    );
    await expect(fetchImageCapped(URL, 5 * 1024 * 1024, 10)).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });
});
