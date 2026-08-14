import type { SizeMeasurement } from './measurement.js';

/**
 * A product listing as it appears on a marketplace.
 *
 * Transcribed 1:1 from docs/DATA_MODEL.md ("Product"). `sourceData` carries the
 * raw extraction payload (untyped by design — its shape is owned by the
 * extractor, packages/measurements in S02, and must never constrain this type).
 */
export type Product = {
  id: string;
  marketplace: string;
  externalId?: string;
  url: string;
  title: string;
  category?: string;
  brand?: string;
  seller?: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
  sourceData?: unknown;
};

/**
 * A single size entry of a product with its normalized measurements.
 *
 * Transcribed 1:1 from docs/DATA_MODEL.md ("Product size"). `source` records
 * how the measurements were extracted ("text" | "table" | "image" | "llm") and
 * `extractionConfidence` how certain the extraction was — both persist for
 * audit and reprocessing (docs/DATA_MODEL.md, "Persistence guidance").
 */
export type ProductSize = {
  id: string;
  productId: string;
  label: string;
  measurements: SizeMeasurement[];
  source: 'text' | 'table' | 'image' | 'llm';
  extractionConfidence?: number;
};
