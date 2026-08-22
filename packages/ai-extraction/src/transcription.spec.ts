import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { normalizeChart } from '@fit/measurements';
import type { GoogleGenAI } from '@google/genai';
import { toChartInput } from './to-chart-input.js';
import { validateVisionPayload, type SizeRowDto } from './validate.js';
import { extractWithRetry } from './gemini.js';
import type { FetchedImage, VisionExtractionContext } from './provider.js';

const here = dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(
  readFileSync(
    join(here, '__fixtures__', 'charts', 'valid-a', 'golden.json'),
    'utf-8',
  ),
);

const image: FetchedImage = { base64: 'AAAA', mimeType: 'image/png' };
const ctx: VisionExtractionContext = {
  marketplace: 'Temu',
  productTitle: "Men's Casual Shirt",
  categoryHint: 'shirt',
};

// Speed up the retry loop for the full-pipeline test.
vi.mock('./retry.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./retry.js')>();
  return { ...actual, sleep: async () => {} };
});

describe('toChartInput + normalizeChart — verbatim transcription (R009)', () => {
  it('(e) rawValue-only range "45-47" + chartUnit "cm" -> min 45 / max 47, no MISSING_UNIT', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] },
    ];
    const converted = toChartInput(rows, 'cm');
    const result = normalizeChart(converted);

    expect(result.fail).toBe(false);
    expect(result.diagnostics).toHaveLength(0);
    const m = result.sizes[0]!.measurements[0]!;
    expect(m.min).toBe(45);
    expect(m.max).toBe(47);
    expect(m.unit).toBe('cm');
  });

  it('no midpoint collapse: "45-47" yields a range, never value 46', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] },
    ];
    const converted = toChartInput(rows, 'cm');
    const result = normalizeChart(converted);
    const m = result.sizes[0]!.measurements[0]!;
    expect(m.min).toBe(45);
    expect(m.max).toBe(47);
    expect(m.value).toBeUndefined();
  });

  it('a bad model "repaired" midpoint (value:46) is NOT used — range branch wins', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47', value: 46 }] },
    ];
    const converted = toChartInput(rows, 'cm');
    const result = normalizeChart(converted);
    const m = result.sizes[0]!.measurements[0]!;
    expect(m.min).toBe(45);
    expect(m.max).toBe(47);
    // The pipeline never produces a collapsed 46cm single value.
    expect(m.value).toBeUndefined();
  });

  it('(f) rows with no row unit and no chartUnit are dropped with MISSING_UNIT', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] },
    ];
    const converted = toChartInput(rows); // no chartUnit
    const result = normalizeChart(converted);

    const missing = result.diagnostics.find((d) => d.code === 'MISSING_UNIT');
    expect(missing).toBeDefined();
    expect(missing!.severity).toBe('error');
    expect(result.sizes[0]!.measurements).toHaveLength(0);
  });

  it('(g) row-level unit "in" overrides chartUnit "cm" (toCm on that row only)', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '10', unit: 'in' }] },
      { sizeLabel: 'L', rows: [{ label: 'length', rawValue: '65' }] },
    ];
    const converted = toChartInput(rows, 'cm');
    const result = normalizeChart(converted);

    expect(result.fail).toBe(false);
    const chest = result.sizes[0]!.measurements.find((m) => m.type === 'chest')!;
    const length = result.sizes[1]!.measurements.find((m) => m.type === 'length')!;
    expect(chest.sourceUnit).toBe('in');
    expect(chest.value).toBe(25.4); // 10 in -> 25.4 cm
    expect(length.sourceUnit).toBe('cm');
    expect(length.value).toBe(65);
  });

  it('rawValue + rawLabel are preserved verbatim through normalization', () => {
    const rows: SizeRowDto[] = [
      { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] },
    ];
    const converted = toChartInput(rows, 'cm');
    const result = normalizeChart(converted);
    const m = result.sizes[0]!.measurements[0]!;
    expect(m.rawValue).toBe('45-47');
    expect(m.rawLabel).toBe('chest');
  });
});

describe('full pipeline (validate -> toChartInput -> normalizeChart) via extractWithRetry', () => {
  function makeClient(text: string) {
    const client = {
      models: {
        generateContent: vi.fn(async () => ({
          candidates: [{ finishReason: 'STOP' }],
          text,
        })),
      },
    };
    return client as unknown as GoogleGenAI;
  }

  it('golden fixture flows through with ranges preserved (no midpoint collapse)', async () => {
    const text = JSON.stringify(golden);
    const result = await extractWithRetry(makeClient(text), image, ctx);

    expect(result.ok).toBe(true);
    // Every usable row keeps its range; nothing is collapsed to a midpoint.
    for (const size of result.rows!) {
      for (const row of size.rows) {
        if (row.rawValue === '45-47' || row.rawValue === '48-50') {
          expect(row.min).toBeDefined();
          expect(row.max).toBeDefined();
          expect(row.value).toBeUndefined();
        }
      }
    }
    // normalizeChart accepts the fully-evidenced chart.
    const normalized = normalizeChart(result.rows!);
    expect(normalized.fail).toBe(false);
    expect(normalized.diagnostics).toHaveLength(0);
  });

  it('(R009) validateVisionPayload + toChartInput honor verbatim rawValue without unit flip', async () => {
    const payload = {
      chartUnit: 'cm',
      sizes: [
        { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] },
      ],
    };
    const layer2 = await validateVisionPayload(JSON.stringify(payload));
    expect(layer2.ok).toBe(true);
    const converted = toChartInput(layer2.rows!, layer2.chartUnit);
    // unit is 'cm' from chartUnit, NOT flipped to 'in'.
    expect(converted[0]!.rows[0]!.unit).toBe('cm');
    expect(converted[0]!.rows[0]!.min).toBe(45);
  });
});
