/**
 * Adapter registry — dual-mode dispatch foundation (D-05).
 *
 * The content script asks the registry `canHandle(url)` to decide
 * whether to show Check My Fit and which adapter runs; `resolve(url)`
 * returns the first matching adapter. Fixture and Temu adapters both
 * register here; the URL predicates are pure and unit-testable without
 * a browser.
 *
 * @packageDocumentation
 */

import type { MarketplaceExtractor } from './types.js';

/**
 * Registry of registered marketplace adapters.
 */
export class AdapterRegistry {
  private readonly adapters: MarketplaceExtractor[] = [];

  /**
   * Register an adapter. Later registrations win ties (first match wins
   * in `resolve`).
   */
  register(adapter: MarketplaceExtractor): void {
    this.adapters.push(adapter);
  }

  /**
   * True when any registered adapter's `canHandle` returns true for `url`.
   */
  canHandle(url: string): boolean {
    return this.adapters.some((adapter) => adapter.canHandle(url));
  }

  /**
   * Resolve the first adapter that can handle `url`, or null if none.
   */
  resolve(url: string): MarketplaceExtractor | null {
    return this.adapters.find((adapter) => adapter.canHandle(url)) ?? null;
  }
}

/**
 * Create an empty adapter registry.
 */
export function createRegistry(): AdapterRegistry {
  return new AdapterRegistry();
}