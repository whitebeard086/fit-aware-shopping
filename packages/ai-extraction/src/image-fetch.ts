/**
 * Capped server-side image fetch (D-07 / 05-AI-SPEC §4 "Tool Use").
 *
 * The chart image is fetched server-side from `sizeChartImageUrl` (D-06) with:
 * - an SSRF guard (CR-2 / R012): only `https:` URLs are accepted and the
 *   resolved host IP must not be private/loopback/link-local/cloud-metadata;
 * - manual redirect following (max 5 hops) so each hop is re-validated against
 *   the SSRF guard — `redirect: 'manual'` is used deliberately because the
 *   default `follow` would let a redirect bypass the host check;
 * - the resolved + validated IP is PINNED to the socket via an undici
 *   dispatcher (`connect.lookup`) on every hop, so `fetch`'s independent DNS
 *   resolution cannot rebind to an internal target (CR-01 / DNS-rebinding
 *   TOCTOU);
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
import { Agent } from 'undici';
import ipaddr from 'ipaddr.js';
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
 * True when `ip` is NOT a publicly-routable unicast address. Anything
 * unparseable, loopback, private, link-local, unique-local, reserved,
 * multicast, or an IPv4-mapped / IPv4-compatible form resolving to a
 * non-public address fails safe (returns `true` == "treat as
 * private/blocked").
 *
 * Classification is delegated to `ipaddr.js`, which canonicalizes every
 * textual IPv6 form — including the full `0:0:0:0:0:ffff:7f00:1` IPv4-mapped
 * spelling and the `198.18.0.0/15` (benchmarking), `240.0.0.0/4` (reserved)
 * and `224.0.0.0/4` (multicast) ranges — that the previous hand-rolled octet
 * check missed (WR-02). Only the `unicast` range (globally routable) is
 * allowed; everything else is blocked.
 */
function isPrivateIp(ip: string): boolean {
  try {
    // `process` collapses IPv4-mapped / IPv4-compatible IPv6 addresses to the
    // embedded IPv4 before `range()` is computed, so every textual
    // representation of an internal IPv4 is normalized and caught.
    return ipaddr.process(ip).range() !== 'unicast';
  } catch {
    // Unparseable address — fail safe (block).
    return true;
  }
}

/**
 * Resolve the host and reject private/loopback/link-local/metadata/reserved
 * ranges (CR-2 / WR-02). IP-literal hosts are checked directly; otherwise
 * every resolved address must be public. Returns the validated addresses so the
 * caller can PIN the outbound connection to them (CR-01: prevents a second,
 * unvalidated DNS resolution / rebinding inside `fetch`).
 * Throws {@link ImageFetchError} on any unsafe host.
 */
async function assertHostNotPrivate(
  hostname: string,
): Promise<{ address: string; family: number }[]> {
  if (hostname === 'localhost') {
    throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE blocked host');
  }
  let addresses: { address: string; family: number }[];
  if (isIP(hostname)) {
    // IP-literal: validate directly, no DNS resolution needed.
    if (isPrivateIp(hostname)) {
      throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE private ip');
    }
    addresses = [{ address: hostname, family: isIP(hostname) }];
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
    for (const r of result) {
      if (isPrivateIp(r.address)) {
        throw new ImageFetchError('IMAGE_UNREADABLE', 'IMAGE_UNREADABLE private ip');
      }
    }
    addresses = result;
  }
  return addresses;
}

/**
 * Build an undici `Agent` that pins the outbound TCP connection to the
 * already-validated `addresses`, ignoring whatever the runtime hostname would
 * otherwise resolve to. This is the core fix for the DNS-rebinding TOCTOU hole
 * (CR-01): `fetch` performs its own DNS resolution when connecting, so a second
 * lookup could return a different (internal) IP than the one the guard
 * validated. By supplying a custom `connect.lookup` we force the socket to use
 * the exact validated address(es) on EVERY hop, including each redirect.
 */
function buildPinnedDispatcher(
  addresses: { address: string; family: number }[],
): Agent {
  return new Agent({
    connect: {
      // Ignore the runtime hostname entirely; return the validated addresses
      // directly so no DNS is performed at connect time.
      lookup: (_hostname, _opts, cb) => {
        cb(
          null,
          addresses.map((a) => ({ address: a.address, family: a.family })),
        );
      },
    },
  });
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
  // Pinned dispatchers created per hop; closed after the response body is
  // fully consumed (see `finally`).
  const dispatchers: Agent[] = [];

  try {
    let currentUrl = url;
    let res: Response | null = null;

    // Manual redirect following so every hop is re-validated by the SSRF
    // guard (the default `follow` would skip the host check on redirects).
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const parsed = assertSafeUrl(currentUrl);
      // Resolve + validate the host ONCE, then PIN the socket to that exact
      // address(es) so `fetch`'s independent DNS re-resolution cannot rebind
      // to an internal target (CR-01 / DNS-rebinding TOCTOU).
      const addresses = await assertHostNotPrivate(parsed.hostname);
      const dispatcher = buildPinnedDispatcher(addresses);
      dispatchers.push(dispatcher);
      const init: RequestInit & { dispatcher?: unknown } = {
        signal: controller.signal,
        redirect: 'manual',
        // Cast silences a transitive undici/undici-types version-skew type error
        // (Agent vs Dispatcher). Runtime value is unchanged. Fixes the
        // ai-extraction build so downstream consumers (worker) can build/test.
        dispatcher: dispatcher as never,
      };
      const r = await fetch(currentUrl, init);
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
    // Release the pinned dispatcher sockets (best-effort). By the time we
    // reach `finally` the response body has been fully read, so closing is
    // safe and does not truncate a stream.
    for (const d of dispatchers) {
      try {
        d.close();
      } catch {
        /* ignore close errors */
      }
    }
    clearTimeout(timer);
  }
}
