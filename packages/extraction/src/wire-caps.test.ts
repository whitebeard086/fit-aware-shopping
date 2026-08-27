/**
 * Unit tests for the wire-cap helpers (debug session
 * normalize-422-live-temu).
 *
 * These pin EXACT cap-boundary behavior: values at the cap pass, cap+1 is
 * clamped — mirroring class-validator @MaxLength on NormalizeDto so adapter
 * output can never be hard-rejected with 422 VALIDATION_FAILED again.
 *
 * @packageDocumentation
 */
import { describe, it, expect } from 'vitest';
import { WIRE_CAPS, clampWireString, fitWireUrl } from './wire-caps.js';

describe('WIRE_CAPS', () => {
  it('mirrors NormalizeDto @MaxLength constraints exactly', () => {
    // Keep in sync with packages/extraction-core/src/dto/normalize.dto.ts.
    expect(WIRE_CAPS).toEqual({
      marketplace: 32,
      externalId: 64,
      url: 512,
      title: 256,
      currency: 8,
      rawSizeChart: 10_000,
      extractorVersion: 32,
    });
  });
});

describe('clampWireString', () => {
  it('returns strings at or under the cap unchanged', () => {
    expect(clampWireString('', 5)).toBe('');
    expect(clampWireString('abcde', 5)).toBe('abcde');
  });

  it('truncates over-cap strings to exactly the cap (prefix kept)', () => {
    expect(clampWireString('abcdef', 5)).toBe('abcde');
    expect(clampWireString('x'.repeat(257), WIRE_CAPS.title)).toHaveLength(256);
  });
});

describe('fitWireUrl', () => {
  it('passes URLs at or under the cap through verbatim (tracking params preserved)', () => {
    const url =
      'https://www.temu.com/ca/tote-bag-g-601101223241730.html?_bg_fs=1&goods_id=601101223241730';
    expect(fitWireUrl(url, WIRE_CAPS.url)).toBe(url);
  });

  it('uses the canonical builder when the URL exceeds the cap', () => {
    const longUrl = `https://www.temu.com/ca/tote-bag-g-601101223241730.html?pad=${'q'.repeat(600)}`;
    const canonical = 'https://www.temu.com/goods.html?goods_id=601101223241730';
    expect(fitWireUrl(longUrl, WIRE_CAPS.url, () => canonical)).toBe(canonical);
  });

  it('falls back to query/hash-stripped origin+pathname when no canonical form exists', () => {
    const longUrl = `https://www.temu.com/ca/tote-bag-g-601101223241730.html?pad=${'q'.repeat(600)}`;
    expect(fitWireUrl(longUrl, WIRE_CAPS.url)).toBe(
      'https://www.temu.com/ca/tote-bag-g-601101223241730.html',
    );
  });

  it('hard-clamps as a last resort for unparseable over-cap input', () => {
    const garbage = `${'z'.repeat(600)}`;
    const result = fitWireUrl(garbage, WIRE_CAPS.url);
    expect(result).toHaveLength(WIRE_CAPS.url);
  });

  it('never returns anything over the cap, even pathologically long paths', () => {
    const pathological = `https://www.temu.com/${'s/'.repeat(400)}g-1.html?pad=${'q'.repeat(900)}`;
    // Canonical form available → identity preserved.
    expect(
      fitWireUrl(pathological, WIRE_CAPS.url, () => 'https://www.temu.com/goods.html?goods_id=1'),
    ).toBe('https://www.temu.com/goods.html?goods_id=1');
    // No canonical form → query-stripped href is STILL over cap (huge
    // pathname) → final hard clamp guarantees the cap holds.
    expect(fitWireUrl(pathological, WIRE_CAPS.url)).toHaveLength(WIRE_CAPS.url);
  });
});
