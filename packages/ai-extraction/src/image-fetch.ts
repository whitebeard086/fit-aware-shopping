/**
 * Capped server-side image fetch (D-07 / 05-AI-SPEC §4 "Tool Use").
 *
 * The chart image is fetched server-side from `sizeChartImageUrl` (D-06) with:
 * - a manual `AbortController` timeout (NOT `AbortSignal.timeout`, which can throw
 *   uncatchable exceptions mid-stream per nodejs/node#57360),
 * - a `content-length` short-circuit + streamed byte-count cap (5 MB default),
 * - an `image/*` content-type gate,
 * - a non-200 -> `IMAGE_UNREADABLE` diagnostic.
 *
 * The helper NEVER hangs: the timer is always cleared in `finally`, and any
 * fetch rejection (including abort) becomes an {@link ImageFetchError}.
 *
 * @packageDocumentation
 */
import { type FetchedImage } from './provider.js';

/** Default maximum image size in bytes (D-07). */
export const DEFAULT_IMAGE_CAP_BYTES = 5 * 1024 * 1024;
/** Default fetch timeout in milliseconds (D-07). */
export const DEFAULT_IMAGE_TIMEOUT_MS = 10_000;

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
 * Fetch a chart image with caps (D-07).
 *
 * @param url - The `sizeChartImageUrl` to fetch.
 * @param capBytes - Maximum acceptable byte size (default 5 MB).
 * @param timeoutMs - Fetch timeout (default 10 s).
 * @returns The image as base64 with its MIME type.
 * @throws {ImageFetchError} on non-200, non-image content-type, over-cap bytes,
 *   or any fetch/timeout failure.
 */
export async function fetchImageCapped(
  url: string,
  capBytes: number = DEFAULT_IMAGE_CAP_BYTES,
  timeoutMs: number = DEFAULT_IMAGE_TIMEOUT_MS,
): Promise<FetchedImage> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow' });

    if (!res.ok) {
      throw new ImageFetchError(
        'IMAGE_UNREADABLE',
        `IMAGE_UNREADABLE status ${res.status}`,
      );
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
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
    const chunks: Uint8Array[] = [];
    let total = 0;

    if (reader) {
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
    }

    const buffer = Buffer.concat(chunks);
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
