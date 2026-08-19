# @fit/extraction

Marketplace extraction adapters for Fit-Aware Shopping (ADR-006).

This package hosts everything marketplace-specific: the
`MarketplaceExtractor` adapter interface, the `RawProductData` contract,
the `AdapterRegistry` (dual-mode dispatch, D-05), the `PageContext` DOM
abstraction, and the marketplace adapters themselves — the local
`FixtureAdapter` first, the Temu adapter next (Plan 2). Normalization
and fit scoring stay in `@fit/measurements` and `@fit/fit-engine`,
which never see a marketplace selector.

## Adapter contract

Every adapter implements:

```ts
interface MarketplaceExtractor {
  canHandle(url: string): boolean;
  extractProduct(page: PageContext): Promise<RawProductData>;
}
```

Adapters never touch `document`/`window` directly — they query a
`PageContext` (`url`, `querySelector`, `querySelectorAll`, `click`) so
the same code runs against the live page and against pruned fixtures
replayed in jsdom.

`RawProductData` matches `docs/EXTRACTION.md` verbatim and is the wire
shape the normalize endpoint (`POST /v1/extraction/normalize`, Plan 3)
accepts.

## Testing

```sh
nx test extraction      # jsdom fixture-adapter regression suite
nx lint extraction      # scope:extraction module-boundary gate
```

Tests run under jsdom with `runScripts: 'outside-only'` — page scripts
never execute (T-04-01).

## Capture & prune workflow

Real marketplace pages are captured manually in a browser (D-10) and
pruned into structural fixture HTML by `tools/prune-fixture.mjs`:

```sh
node tools/prune-fixture.mjs raw-fixtures/temu-shirt-1.html packages/extraction/src/__fixtures__/temu-shirt-1.html
# --slim strips the rawData JSON down to the keys the adapter reads
node tools/prune-fixture.mjs --slim raw-fixtures/temu-shirt-1.html packages/extraction/src/__fixtures__/temu-shirt-1-slim.html
```

The prune script strips scripts/trackers/styles/images/links/comments
while preserving the `window.rawData=` state carrier script. The Plan 2
capture workflow (owner capture gate, fixture headers with goods_id +
capture/prune dates) is documented there.