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
export {
  TemuAdapter,
  isTemuGoodsUrl,
  TEMU_MARKETPLACE,
  EXTRACTION_METHOD_SSR_STATE,
  EXTRACTION_METHOD_DOM_REVEAL,
  EXTRACTION_METHOD_IMAGE_CHART,
  PRICE_MISSING,
  SIZE_CHART_MISSING,
} from './temu/temu.adapter.js';

// Temu embedded-state parser + store-owned types
export { parseRawDataScript, type TemuRawData, type TemuSku, type TemuGoods } from './temu/raw-data.js';

// Types
export {
  EXTRACTOR_VERSION,
  type MarketplaceExtractor,
  type RawProductData,
  type ExtractorDiagnostic,
} from './types.js';

// DOM abstraction
export type { PageContext } from './page-context.js';