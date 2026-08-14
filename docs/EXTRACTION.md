# V1 Product and Size-Chart Extraction

## Principle

Separate extraction from normalization and scoring.

### Layer 1: marketplace extraction
Find product and chart data on the current page.

### Layer 2: normalization
Map arbitrary seller terminology/units into canonical measurement types.

### Layer 3: validation
Reject malformed or ambiguous measurements.

### Layer 4: fit evaluation
Pass only validated canonical data to the fit engine.

## Extraction priority

Use the cheapest/reliable source first:

1. structured product data already present in the page
2. visible HTML text/table
3. DOM interaction to reveal size chart
4. image capture of size chart
5. vision-capable LLM fallback

Do not use an LLM if deterministic extraction succeeds.

## Marketplace adapter

Conceptual interface:

```ts
interface MarketplaceExtractor {
  canHandle(url: string): boolean;

  extractProduct(
    page: PageContext
  ): Promise<RawProductData>;
}
```

Keep selectors and marketplace-specific logic inside the adapter.

## Raw data

Preserve enough source information to debug:

```ts
type RawProductData = {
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
```

## Normalization

Canonical mappings should be data-driven where practical.

Examples:

```text
bust
chest
chest width
=> chest

across shoulder
shoulder width
=> shoulder

body length
shirt length
length
=> length

arm length
sleeve length
=> sleeve
```

Do not assume "chest width" always means the same physical measurement as chest circumference. Capture source semantics and transform only when the physical meaning is known.

## LLM fallback

Use structured output validation.

The model should be asked to:
- identify rows/columns
- map labels to canonical measurements
- preserve units
- return null for unreadable values
- never invent values

The application must validate the model output.

An LLM result should include an extraction confidence/diagnostic, but the final fit score still comes from the deterministic engine.

## Caching

Cache normalized charts keyed by a stable marketplace/product/variant identifier where possible.

Store:
- raw input hash
- normalized output
- extractor version
- parser version
- AI model/version if used
- timestamp

If extraction code changes, cached data can be invalidated/reprocessed.

## Test fixtures

Create local fixtures for:
- normal HTML size table
- size chart hidden behind interaction
- chart with inches
- chart with centimeters
- chart with mixed labels
- image-only chart
- incomplete chart
- malformed chart

The extension and parser should be tested against fixtures before relying on live marketplace pages.
