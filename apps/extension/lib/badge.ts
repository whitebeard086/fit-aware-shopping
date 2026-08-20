/**
 * Marketplace badge label derivation (04-UI-SPEC.md Q4).
 *
 * The badge is derived from the extracted `data.marketplace` field, never
 * hardcoded. Known marketplaces get their display label; unknown values
 * fall back to the raw marketplace string (future-proof for Phase 5).
 */
export const BADGE_LABELS: Record<string, string> = {
  temu: 'Temu',
  fixture: 'Fixture',
};

export function getMarketplaceBadgeLabel(marketplace: string): string {
  return BADGE_LABELS[marketplace] ?? marketplace;
}