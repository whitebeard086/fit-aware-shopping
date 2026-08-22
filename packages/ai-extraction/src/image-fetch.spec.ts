import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { lookup } from 'node:dns/promises';
import { fetchImageCapped, ImageFetchError } from './image-fetch.js';

// Capture the pinned `connect.lookup` that `buildPinnedDispatcher` hands to the
// undici Agent, so the rebinding test (IN-01) can prove the socket target is the
// validated IP and NOT whatever the runtime hostname would re-resolve to.
const mockState = vi.hoisted(() => ({
  pinnedLookup:
    null as
      | ((hostname: string, opts: unknown, cb: (err: Error | null, addr: unknown) => void) => void)
      | null,
}));

vi.mock('undici', async () => {
  const actual = (await vi.importActual('undici')) as any;
  return {
    ...actual,
    // Thin subclass that records the pinned lookup without changing behavior.
    Agent: class extends actual.Agent {
      constructor(opts: { connect?: { lookup?: typeof mockState.pinnedLookup } }) {
        super(opts);
        if (opts?.connect?.lookup) mockState.pinnedLookup = opts.connect.lookup;
      }
    },
  };
});

// The SSRF guard resolves the host via dns.lookup; mock it so the suite stays
// hermetic (no real DNS) and every host defaults to a public IP. Individual
// tests override the resolution to exercise the private-IP rejection (CR-2).
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn((): Promise<{ address: string; family: number }[]> =>
    Promise.resolve([{ address: '0.0.0.0', family: 4 }]),
  ),
}));

const URL = 'https://example.com/chart.png';
const PUBLIC_IP = '93.184.216.34';

// `vi.mocked(lookup).mockResolvedValue` resolves the `lookup` overload set to a
// single `LookupAddress`; the SSRF guard actually awaits an array. Cast the
// mock value to satisfy the type without changing runtime behavior.
type DnsLookupRet = Awaited<ReturnType<typeof lookup>>;

beforeAll(() => {
  vi.mocked(lookup).mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(lookup).mockReset();
  vi.mocked(lookup).mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet);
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

describe('fetchImageCapped SSRF guard (CR-2)', () => {
  it('rejects non-https schemes', async () => {
    await expect(fetchImageCapped('http://example.com/chart.png')).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });

  it('rejects urls carrying credentials', async () => {
    await expect(
      fetchImageCapped('https://user:pass@example.com/chart.png'),
    ).rejects.toMatchObject({ code: 'IMAGE_UNREADABLE' });
  });

  it('rejects private/loopback/link-local IP hosts', async () => {
    await expect(fetchImageCapped('https://127.0.0.1/chart.png')).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
    await expect(fetchImageCapped('https://10.0.0.5/chart.png')).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
    await expect(fetchImageCapped('https://169.254.169.254/chart.png')).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });

  it('blocks hosts that resolve to a private IP (DNS-rebinding class)', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '192.168.1.1', family: 4 }] as unknown as DnsLookupRet);
    vi.stubGlobal('fetch', vi.fn());
    await expect(
      fetchImageCapped('https://internal.cdn.example/chart.png'),
    ).rejects.toMatchObject({ code: 'IMAGE_UNREADABLE' });
  });

  it('allows a public https host and proceeds to the fetch', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet);
    const body = new Uint8Array([1, 2, 3]);
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: body })
        .mockResolvedValue({ done: true }),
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

  it('re-validates every redirect hop against the SSRF guard', async () => {
    // First hop resolves public; it redirects to a private host, which must
    // be blocked instead of followed.
    vi.mocked(lookup)
      .mockResolvedValueOnce([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet)
      .mockResolvedValueOnce([{ address: '10.0.0.9', family: 4 }] as unknown as DnsLookupRet);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        ({
          ok: true,
          status: 302,
          statusText: 'Found',
          headers: {
            get: (k: string) =>
              k === 'location' ? 'https://10.0.0.9/secret.png' : null,
          },
          body: null,
        }) as unknown as Response,
      ),
    );
    await expect(fetchImageCapped(URL)).rejects.toMatchObject({
      code: 'IMAGE_UNREADABLE',
    });
  });
});

describe('CR-01 DNS-rebinding pinning (IN-01)', () => {
  it('pins the socket to the validated IP regardless of the runtime hostname', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as unknown as DnsLookupRet);
    const body = new Uint8Array([1, 2, 3]);
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: body })
        .mockResolvedValue({ done: true }),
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

    // A dispatcher (undici Agent) was constructed for the request.
    expect(typeof mockState.pinnedLookup).toBe('function');

    // CR-01: even if `fetch` were to (incorrectly) re-resolve the hostname at
    // connect time, our pinned `connect.lookup` ignores it and returns the
    // VALIDATED public IP — it must NOT rebound to an attacker-controlled IP.
    const pinned = await new Promise<unknown>((resolve, reject) => {
      try {
        mockState.pinnedLookup!(
          'rebinding.attacker.example',
          {},
          (_err: Error | null, addr: unknown) => resolve(addr),
        );
      } catch (e) {
        reject(e);
      }
    });
    expect(Array.isArray(pinned)).toBe(true);
    expect((pinned as { address: string; family: number }[])[0]!.address).toBe(PUBLIC_IP);
  });
});
