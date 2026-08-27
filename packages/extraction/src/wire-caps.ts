/**
 * Wire-cap helpers — adapter-side clamping to the normalize endpoint's ASVS
 * V5 payload caps (T-04-05..07).
 *
 * The API rejects over-cap strings with 422 VALIDATION_FAILED at the
 * ValidationPipe (NormalizeDto @MaxLength) BEFORE the engine runs. Adapters
 * read untrusted live-page strings (titles, hrefs with tracking queries,
 * composed chart text), so they MUST emit values that fit inside the same
 * caps or real marketplace data gets hard-rejected where synthetic fixtures
 * never did (debug session normalize-422-live-temu).
 *
 * These constants MIRROR `packages/extraction-core/src/dto/normalize.dto.ts`.
 * Keep them in sync — the adapter boundary tests pin exact cap behavior on
 * both sides.
 *
 * @packageDocumentation
 */

/** Payload caps mirrored from NormalizeDto (normalize.dto.ts). */
export const WIRE_CAPS = {
  /** NormalizeDto.marketplace @MaxLength(32). */
  marketplace: 32,
  /** NormalizeDto.externalId @MaxLength(64). */
  externalId: 64,
  /** NormalizeDto.url / sizeChartImageUrl @MaxLength(512). */
  url: 512,
  /** NormalizeDto.title @MaxLength(256). */
  title: 256,
  /** NormalizeDto.currency @MaxLength(8). */
  currency: 8,
  /** NormalizeDto.rawSizeChart @MaxLength(10_000). */
  rawSizeChart: 10_000,
  /** NormalizeDto.extractorVersion @MaxLength(32). */
  extractorVersion: 32,
} as const;

/**
 * Clamp a string to a wire cap (UTF-16 code units, matching class-validator
 * MaxLength semantics which use String.length). Empty/short inputs pass
 * through unchanged; truncation is deterministic (prefix kept).
 */
export function clampWireString(value: string, cap: number): string {
  return value.length <= cap ? value : value.slice(0, cap);
}

/**
 * Fit a page URL inside the url cap without losing product identity:
 *
 *   1. Under the cap → returned verbatim (tracking params preserved).
 *   2. Over the cap → `buildCanonical()` supplies an identity-preserving
 *      short form (Temu: canonical goods.html?goods_id=<id>).
 *   3. No canonical form available → query/hash stripped (origin+pathname);
 *      live Temu slugs cannot approach 512 chars, so this stays under cap.
 *   4. Last resort (unparseable URL): hard clamp — still a string, still
 *      ≤cap; validity is best-effort at this point.
 *
 * Returns a URL guaranteed to satisfy NormalizeDto.url @MaxLength(512)
 * while keeping the most specific identity available.
 */
export function fitWireUrl(
  rawUrl: string,
  cap: number = WIRE_CAPS.url,
  buildCanonical?: () => string | undefined,
): string {
  if (rawUrl.length <= cap) return rawUrl;

  const canonical = buildCanonical?.();
  if (canonical && canonical.length <= cap) return canonical;

  try {
    const stripped = new URL(rawUrl);
    stripped.search = '';
    stripped.hash = '';
    const href = stripped.href;
    if (href.length <= cap) return href;
  } catch {
    // Unparseable — fall through to the hard clamp.
  }
  return clampWireString(rawUrl, cap);
}
