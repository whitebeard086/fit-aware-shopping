# @fit/types

Canonical domain model for the fit-aware shopping workspace, transcribed 1:1
from `docs/DATA_MODEL.md` with no redesign. This package is the single source
of truth for the domain vocabulary: `MeasurementType`, `MeasurementRequirement`,
`FitProfile`, `Product`, `ProductSize`, `SizeMeasurement`, `FitEvaluation`, and
`MeasurementEvaluation`.

**Zero runtime dependencies.** The package is pure TypeScript (types plus two
constants) and imports nothing at runtime. The `scope:pure` module boundary tag
makes this enforceable by lint (`@nx/enforce-module-boundaries`); the ADR-004
rule that the fit engine imports no infra/LLM/db code is enforced from the
first commit.

## Conventions

### engineVersion

`ENGINE_VERSION = "1.0.0"` — semver string recorded on every `FitEvaluation`
via the `engineVersion` field. Bump it on ANY change to scoring semantics
(weights, tolerances, thresholds, algorithms), independent of the npm package
version, so past recommendations can be reproduced or re-scored.

It is distinct from `parserVersion` (owned by `packages/measurements` in S02):
the parser version tracks chart extraction/normalization changes, the engine
version tracks scoring changes. Keeping them separate is what lets us tell
"the parser read the chart differently" from "the engine scored differently".

### Canonical unit

`CANONICAL_UNIT = "cm"` — the single internal unit for normalized measurement
values (docs/DATA_MODEL.md "Units"). Conversion happens at ingestion time in
`packages/measurements`; source unit and raw representation are always
preserved on `SizeMeasurement` (`unit`, `rawLabel`, `rawValue`) for audit.

## Development

```sh
pnpm exec nx typecheck types   # typecheck
pnpm exec nx build types       # tsc build (dist/)
pnpm exec nx lint types        # eslint
pnpm exec nx test types        # vitest
```
