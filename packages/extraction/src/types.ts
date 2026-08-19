/**
 * Core types for the marketplace extraction layer (ADR-006).
 *
 * The `RawProductData` contract is verbatim from `docs/EXTRACTION.md`
 * (lines 52-66) and is the wire shape the normalize endpoint (D-11) and
 * the extension message protocol accept. The `MarketplaceExtractor`
 * interface is the adapter contract every marketplace adapter
 * (fixture first, Temu next) implements — selectors and marketplace
 * specifics never leak past this boundary.
 *
 * @packageDocumentation
 */

import type { PageContext } from './page-context.js';
import type { Diagnostic } from '@fit/measurements';

/**
 * Version identifier for marketplace extractors.
 *
 * Mirrors the `PARSER_VERSION` pattern in `packages/measurements` — a
 * distinct version stream from the parser/engine so Phase 5 cache keys
 * (R010) and Phase 7 adapter versioning can distinguish extractor
 * regressions from parser regressions (D-13).
 */
export const EXTRACTOR_VERSION = '0.1.0' as const;

/**
 * Raw product data extracted from a marketplace page (docs/EXTRACTION.md).
 *
 * Raw strings/attributes only — normalization happens downstream in the
 * API (D-11/D-12). `rawSizeChart` is chart text in the `parseChartText`
 * line format so the existing `@fit/measurements` parser consumes it
 * unchanged; `rawAttributes` carries the raw source for the ADR-009
 * audit trail and the R010 raw-input hash.
 */
export type RawProductData = {
  marketplace: string;
  externalId?: string;
  url: string;
  title?: string;
  price?: number;
  currency?: string;

  rawSizeChart?: string;
  sizeChartImageUrl?: string;
  rawAttributes?: Record<string, unknown>;

  extractionMethod: string;
  extractorVersion: string;
};

/**
 * A diagnostic entry describing a problem during extraction.
 *
 * Reuses the `Diagnostic` shape from `@fit/measurements` (code,
 * severity, message, optional rowRef) so extraction and normalization
 * diagnostics flow through the same reporting contract (D-14).
 */
export type ExtractorDiagnostic = Diagnostic;

/**
 * Marketplace adapter contract (ADR-006, docs/EXTRACTION.md).
 *
 * Implementations keep ALL marketplace-specific selectors and parsing
 * logic inside the adapter. `extractProduct` is async per
 * docs/EXTRACTION.md + ARCHITECTURE.md §6 — adapters resolve after their
 * synchronous DOM reads, which keeps jsdom fixture replay working.
 */
export type MarketplaceExtractor = {
  /**
   * Whether this adapter can extract from the given page URL.
   */
  canHandle(url: string): boolean;

  /**
   * Extract raw product data from the page described by `page`.
   *
   * @param page - DOM abstraction over the live page (content script
   *               supplies the real document; jsdom replays fixtures).
   * @returns RawProductData for the normalize endpoint.
   * @throws When a hard requirement (e.g. the size chart) is missing.
   */
  extractProduct(page: PageContext): Promise<RawProductData>;
};