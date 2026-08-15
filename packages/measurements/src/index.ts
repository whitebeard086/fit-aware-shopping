/**
 * @fit/measurements — canonical normalization of seller size-chart data.
 *
 * Structured raw rows normalize to canonical cm measurements with
 * per-row diagnostics and a fail flag (D-12/D-13). A tolerant string
 * parser accepts R003-style chart text as a second input path (D-11).
 *
 * Transcribed from `docs/DATA_MODEL.md` ("Units", "Example normalized data")
 * and `docs/EXTRACTION.md`. Zero runtime dependencies (ADR-004).
 *
 * @packageDocumentation
 */

// Types
export type {
  RawMeasurementRow,
  RawSizeRow,
  StructuredSizeRow,
  NormalizedMeasurement,
  NormalizedSize,
  Diagnostic,
  NormalizeResult,
} from './lib/types.js';
export { PARSER_VERSION } from './lib/types.js';

// Conversion
export { IN_TO_CM_HUNDREDTHS, toCmHundredths, toCm, round2 } from './lib/convert.js';

// Labels
export { resolveLabel, KNOWN_LABEL_KEYS } from './lib/labels.js';

// Diagnostics
export {
  UNKNOWN_LABEL,
  MISSING_UNIT,
  MIXED_UNIT_RANGE,
  NON_POSITIVE_VALUE,
  MIN_GT_MAX,
  UNPARSEABLE_VALUE,
  EMPTY_CHART,
  errorDiagnostic,
  warningDiagnostic,
  infoDiagnostic,
} from './lib/diagnostics.js';

// Normalization
export { normalizeChart } from './lib/normalize.js';

// Parser
export { parseChartText } from './lib/parse.js';
