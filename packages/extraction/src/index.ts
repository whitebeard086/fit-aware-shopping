/**
 * @fit/extraction — marketplace extraction adapters (ADR-006).
 *
 * Hosts the `MarketplaceExtractor` adapter interface, the
 * `RawProductData` contract, the `AdapterRegistry` dispatch, the
 * `PageContext` DOM abstraction, and the marketplace adapters
 * themselves (fixture first; Temu in Plan 2). Marketplace selectors
 * never leak into `packages/measurements` or `packages/fit-engine`.
 *
 * @packageDocumentation
 */

// Registry
export { AdapterRegistry, createRegistry } from './registry.js';

// Adapters
export { FixtureAdapter, FIXTURE_MARKETPLACE, EXTRACTION_METHOD_DOM, NO_SIZE_CHART } from './fixture/fixture.adapter.js';

// Types
export {
  EXTRACTOR_VERSION,
  type MarketplaceExtractor,
  type RawProductData,
  type ExtractorDiagnostic,
} from './types.js';

// DOM abstraction
export type { PageContext } from './page-context.js';