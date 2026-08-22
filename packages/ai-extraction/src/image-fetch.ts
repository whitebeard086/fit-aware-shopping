/**
 * Capped server-side image fetch (D-07 / 05-AI-SPEC §4 "Tool Use").
 *
 * The chart image is fetched server-side from `sizeChartImageUrl` (D-06) with:
 * - an SSRF guard (CR-2 / R012): only `https:` URLs are accepted and the
 *   resolved host IP must not be private/loopback/link-local/cloud-metadata;
 * - manual redirect following (max 5 hops) so each hop is re-validated against
 *   the SSRF guard — `redirect: 'manual'` is used deliberately because the
 *   default `follow` would let a redirect bypass the host check;
 * - a manual `AbortController` timeout (NOT `AbortSignal.timeout`, which can
 *   throw uncatchable exceptions mid-stream per nodejs/node#57360);
 * - a `content-length` short-circuit + streamed byte-count cap (5 MB default);
 * - an `image/*` content-type gate (case-insensitive);
 * - a non-200 / null-body -> `IMAGE_UNREADABLE` diagnostic (WR-2: fail closed
 *   on an empty body instead of returning a silent empty image).
 *
 * The helper NEVER hangs: the timer is always cleared in `finally`, and any
 * fetch rejection (including abort) or guard rejection becomes an
 * {@link ImageFetchError}.
 *
 * @packageDocumentation
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { type FetchedImage } from './provider.js';

/** Default maximum image size in bytes (D-07). */
export const DEFAULT_IMAGE_CAP_BYTES = 5 * 1024 * 1024;
/** Default fetch timeout in milliseconds (D-07). */
export const DEFAULT_IMAGE_TIMEOUT_MS = 10_000;
/** Maximum number of redirect hops followed (each hop re-validated). */
const MAX_REDIRECTS = 5;

/**
 * Error thrown when a chart image cannot be fetched or read (D-07/D-09).
 *
 * Carries the vision diagnostic code (`IMAGE_UNREADABLE` / `IMAGE_TOO_LARGE`)
 * so the caller can surface it without guessing.
 */
export class ImageFetchError extends Error {
  /** Diagnostic code (`IMAGE_UNREADABLE` | `IMAGE_TOO_LARGE`). */
  public readonly code: 'IMAGE_UNREADABLE' | 'IMAGE_TOO_LARGE';

  constructor(code: 'IMAGE_UNREADABLE' | 'IMAGE_TOO_LARGE', message: string) {
    super(message);
    this.name = 'ImageFetchError';
    this.code = code;
  }
}

/**
 * Reject non-`https:` URLs and URLs carrying credentials (an SSRF
 * obfuscation vector). Returns the parsed URL for the caller to read the
 * hostname. Throws {@link ImageFetchError} on any unsafe input.
 */
function assertSafeUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE invalid url');
  }
  if (parsed.protocol !== 'https:') {
    throw new ImageFetchError(
      'IMAGE_UNREADABLE',
      `IMAGE_UNREADABLE unsupported scheme ${parsed.protocol}`,
    );
  }
  if (parsed.username || parsed.password) {
    throw new ImageFetchError(
      'IMAGE_UNREADABLE',
      'IMAGE_UNREADABLE url contains credentials',
    );
  }
  return parsed;
}

/**
 * True when `ip` is a private/loopback/link-local/cloud-metadata address
 * (or an unparseable address, which fails safe). Covers IPv4, IPv4-mapped and
 * IPv4-compatible IPv6, and the relevant IPv6 ranges (ULA / link-local /
 * loopback / unspecified).
 */
function isPrivateIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0) return true; // 0.0.0.0/8 "this" network
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mapped) return isPrivateIp(mapped[1]); // IPv4-mapped IPv6
    const compat = lower.match(/^::(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (compat) return isPrivateIp(compat[1]); // IPv4-compatible IPv6 (deprecated)
    if (lower === '::' || lower === '::1' || lower === '0:0:0:0:0:0:0:1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(lower)) return true; // fe80::/10 link-local
    return false;
  }
  // Not a valid IP string — fail safe (block).
  return true;
}

/**
 * Resolve the host and reject private/loopback/link-local/metadata ranges
 * (CR-2). IP-literal hosts are checked directly; otherwise every resolved
 * address must be public. Throws {@link ImageFetchError} on any unsafe host.
 */
async function assertHostNotPrivate(hostname: string): Promise<void> {
  if (hostname === 'localhost') {
    throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE blocked host');
  }
  let addresses: string[];
  if (isIP(hostname)) {
    addresses = [hostname];
  } else {
    let result: { address: string; family: number }[];
    try {
      result = await lookup(hostname, { all: true });
    } catch {
      // DNS resolution failure — cannot safely determine the target.
      throw new ImageFetchError(
        'IMAGE_UNREADABLE',
        'IMAGE_UNREADABLE dns resolution failed',
      );
    }
    if (!result || result.length === 0) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE dns no address');
    }
    addresses = result.map((r) => r.address);
  }
  for (const addr of addresses) {
    if (isPrivateIp(addr)) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE private ip');
    }
  }
}

/**
 * Fetch a chart image with caps (D-07) and SSRF protection (CR-2).
 *
 * @param url - The `sizeChartImageUrl` to fetch.
 * @param capBytes - Maximum acceptable byte size (default 5 MB).
 * @param timeoutMs - Fetch timeout (default 10 s).
 * @returns The image as base64 with its MIME type.
 * @throws {ImageFetchError} on non-https scheme, private/loopback host,
 *   non-200, non-image content-type, over-cap bytes, empty body, or any
 *   fetch/timeout failure.
 */
export async function fetchImageCapped(
  url: string,
  capBytes: number = DEFAULT_IMAGE_CAP_BYTES,
  timeoutMs: number = DEFAULT_IMAGE_TIMEOUT_MS,
): Promise<FetchedImage> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = url;
    let res: Response | null = null;

    // Manual redirect following so every hop is re-validated by the SSRF
    // guard (the default `follow` would skip the host check on redirects).
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const parsed = assertSafeUrl(currentUrl);
      await assertHostNotPrivate(parsed.hostname);
      const r = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
      });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc) {
          throw new ImageFetchError(
            'IMAGE_UNREADABLE',
            'IMAGE_UNREADABLE redirect without location',
          );
        }
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      res = r;
      break;
    }
    if (!res) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE too many redirects');
    }

    if (!res.ok) {
      throw new ImageFetchError(
        'IMAGE_UNREADABLE',
        `IMAGE_UNREADABLE status ${res.status}`,
      );
    }

    const contentType = res.headers.get('content-type') ?? '';
    // WR-3: case-insensitive so 'Image/PNG', 'IMAGE/JPEG', etc. are accepted.
    if (!contentType.toLowerCase().startsWith('image/')) {
      throw new ImageFetchError(
        'IMAGE_UNREADABLE',
        'IMAGE_UNREADABLE not an image',
      );
    }

    const contentLength = Number(res.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > capBytes) {
      throw new ImageFetchError('IMAGE_TOO_LARGE', 'IMAGE_TOO_LARGE');
    }

    const reader = res.body?.getReader();
    // WR-2: a null/empty body must fail closed, not return an empty image.
    if (!reader) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE empty body');
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > capBytes) {
          try {
            await reader.cancel?.();
          } catch {
            /* best-effort: release the stream */
          }
          throw new ImageFetchError('IMAGE_TOO_LARGE', 'IMAGE_TOO_LARGE');
        }
        chunks.push(value);
      }
    }

    const buffer = Buffer.concat(chunks);
    // WR-2: an empty buffer (200 but no bytes) is not a valid image.
    if (buffer.length === 0) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE empty body');
    }
    return { base64: buffer.toString('base64'), mimeType: contentType.split(';')[0]! };
  } catch (err) {
    if (err instanceof ImageFetchError) throw err;
    // Fetch/abort/network failures all become IMAGE_UNREADABLE (never a hang,
    // never a 5xx — D-16).
    throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE request failed');
  } finally {
    clearTimeout(timer);
  }
}
