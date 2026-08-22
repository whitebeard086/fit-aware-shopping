/**
 * Vision chart JSON Schema — the single source of truth for the LLM output shape.
 *
 * This is the `responseJsonSchema` handed to `@google/genai` (ADR-005 / 05-AI-SPEC §3).
 * It is deliberately a *subset* of JSON Schema that the SDK converts reliably:
 * `type` / `properties` / `required` / `items` / `enum` / `minimum` / `maximum`
 * / `description` / `additionalProperties`. No `anyOf` / `oneOf` (union types
 * convert unreliably — production guidance). The matching class-validator DTO in
 * `validate.ts` MUST keep the same shape so the model is validated against the
 * contract it was instructed with (05-02 key_links).
 *
 * `rawValue` is REQUIRED (the verbatim anchor) — the R009 "never fabricate"
 * guarantee depends on it. Numeric fields are optional and only filled when
 * clearly readable. `chartUnit` is optional and transcribed ONLY when the chart
 * itself declares a unit; it is chart-stated evidence, never inferred.
 *
 * @packageDocumentation
 */
export const visionChartJsonSchema = {
  type: 'object',
  properties: {
    chartUnit: {
      type: 'string',
      enum: ['cm', 'in'],
      description:
        'Unit declared by the CHART ITSELF (e.g. a "Size Chart (cm)" / "尺码表（厘米）" ' +
        'header). Transcribe ONLY when the chart explicitly states a unit. ' +
        'NEVER infer a unit from the marketplace or category.',
    },
    sizes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sizeLabel: {
            type: 'string',
            description: 'Size label exactly as printed on the chart (e.g. "S", "M", "XL").',
          },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: {
                  type: 'string',
                  description:
                    'Measurement label exactly as printed (e.g. "Chest", "胸围", "S(4)"). ' +
                    'Transcribe verbatim; do NOT rename to a canonical name.',
                },
                rawValue: {
                  type: 'string',
                  description:
                    'Value text exactly as printed (e.g. "45-47", "胸围"). This is the ' +
                    'verbatim anchor — NEVER round, midpoint-collapse, unit-convert, or ' +
                    'correct it. Ranges stay as printed.',
                },
                value: {
                  type: 'number',
                  minimum: 1,
                  maximum: 500,
                  description:
                    'Numeric value ONLY when clearly readable as a single value. Otherwise omit.',
                },
                min: {
                  type: 'number',
                  minimum: 1,
                  maximum: 500,
                  description:
                    'Lower bound of a range ONLY when clearly readable. Otherwise omit.',
                },
                max: {
                  type: 'number',
                  minimum: 1,
                  maximum: 500,
                  description:
                    'Upper bound of a range ONLY when clearly readable. Otherwise omit.',
                },
                unit: {
                  type: 'string',
                  enum: ['cm', 'in'],
                  description:
                    'Unit for THIS ROW ONLY when printed next to the value. Otherwise omit.',
                },
              },
              required: ['label', 'rawValue'],
            },
          },
        },
        required: ['sizeLabel', 'rows'],
      },
    },
  },
  required: ['sizes'],
} as const;

/** Chart-stated unit that the schema allows (mirrors the enum above). */
export type ChartUnit = 'cm' | 'in';
