/**
 * Unit tests for marketplace badge label derivation (Q4).
 *
 * The badge must derive from `data.marketplace` and never hardcode the
 * display label in the component.
 */
import { describe, it, expect } from 'vitest';
import { getMarketplaceBadgeLabel, BADGE_LABELS } from './badge';

describe('getMarketplaceBadgeLabel', () => {
  it('derives Temu from marketplace "temu"', () => {
    expect(getMarketplaceBadgeLabel('temu')).toBe('Temu');
  });

  it('derives Fixture from marketplace "fixture"', () => {
    expect(getMarketplaceBadgeLabel('fixture')).toBe('Fixture');
  });

  it('falls back to the raw value for unknown marketplaces (future adapters)', () => {
    expect(getMarketplaceBadgeLabel('amazon')).toBe('amazon');
    expect(getMarketplaceBadgeLabel('')).toBe('');
  });

  it('BADGE_LABELS only contains known marketplaces (never hardcoded per-host)', () => {
    expect(Object.keys(BADGE_LABELS).sort()).toEqual(['fixture', 'temu']);
  });
});