import { describe, it, expect } from 'vitest';
import { normalizeChart } from './normalize.js';
import type { StructuredSizeRow } from './types.js';

describe('normalizeChart', () => {
  describe('happy path', () => {
    it('normalizes a single row with inches range to canonical cm', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'XL',
          rows: [
            {
              label: 'bust',
              min: 45,
              max: 47,
              unit: 'in',
              rawLabel: 'Bust',
              rawValue: '45-47"',
            },
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);
      expect(result.sizes).toHaveLength(1);

      const size = result.sizes[0]!;
      expect(size.label).toBe('XL');
      expect(size.measurements).toHaveLength(1);

      const chest = size.measurements[0]!;
      expect(chest.type).toBe('chest');
      expect(chest.unit).toBe('cm');
      expect(chest.min).toBe(114.3);
      expect(chest.max).toBe(119.38);
      expect(chest.sourceUnit).toBe('in');
      expect(chest.rawLabel).toBe('Bust');
      expect(chest.rawValue).toBe('45-47"');
    });

    it('normalizes a single value with inches to canonical cm', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'XL',
          rows: [
            {
              label: 'length',
              value: 30.5,
              unit: 'in',
              rawLabel: 'Length',
              rawValue: '30.5"',
            },
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);

      const length = result.sizes[0]!.measurements[0]!;
      expect(length.type).toBe('length');
      expect(length.unit).toBe('cm');
      expect(length.value).toBe(77.47);
    });

    it('cm input passes through unchanged (round2 passthrough)', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [
            {
              label: 'chest',
              value: 100,
              unit: 'cm',
              rawLabel: 'Chest',
              rawValue: '100cm',
            },
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);

      const chest = result.sizes[0]!.measurements[0]!;
      expect(chest.type).toBe('chest');
      expect(chest.unit).toBe('cm');
      expect(chest.value).toBe(100);
      expect(chest.sourceUnit).toBe('cm');
    });

    it('normalizes a full R003-style row with multiple measurements', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'XL',
          rows: [
            { label: 'bust', min: 45, max: 47, unit: 'in', rawLabel: 'Bust', rawValue: '45-47"' },
            { label: 'length', value: 30.5, unit: 'in', rawLabel: 'Length', rawValue: '30.5"' },
            { label: 'shoulder', value: 18, unit: 'in', rawLabel: 'Shoulder', rawValue: '18"' },
            { label: 'sleeve', value: 25.5, unit: 'in', rawLabel: 'Sleeve', rawValue: '25.5"' },
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);
      expect(result.sizes).toHaveLength(1);

      const size = result.sizes[0]!;
      expect(size.measurements).toHaveLength(4);

      const chest = size.measurements.find((m) => m.type === 'chest')!;
      expect(chest.min).toBe(114.3);
      expect(chest.max).toBe(119.38);

      const length = size.measurements.find((m) => m.type === 'length')!;
      expect(length.value).toBe(77.47);

      const shoulder = size.measurements.find((m) => m.type === 'shoulder')!;
      expect(shoulder.value).toBe(45.72);

      const sleeve = size.measurements.find((m) => m.type === 'sleeve')!;
      expect(sleeve.value).toBe(64.77);
    });
  });

  describe('rejection matrix (D-12/D-13)', () => {
    it('Test 1: row without unit → MISSING_UNIT error; sibling row still normalizes', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'L',
          rows: [
            { label: 'chest', value: 100, unit: 'cm' }, // valid
            { label: 'length', value: 30.5 },            // missing unit
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.sizes).toHaveLength(1);
      expect(result.sizes[0]!.measurements).toHaveLength(1); // only chest normalized
      expect(result.sizes[0]!.measurements[0]!.type).toBe('chest');

      const missingUnitDiag = result.diagnostics.find(
        (d) => d.code === 'MISSING_UNIT',
      );
      expect(missingUnitDiag).toBeDefined();
      expect(missingUnitDiag!.severity).toBe('error');
      expect(missingUnitDiag!.rowRef).toBe('L:length');
    });

    it('Test 2: range with mixed units → MIXED_UNIT_RANGE error', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'XL',
          rows: [
            {
              label: 'chest',
              min: 45,
              max: 47,
              unit: 'in',
              minUnit: 'cm',   // min in cm
              maxUnit: 'in',   // max in inches
              rawLabel: 'Bust',
              rawValue: '45 cm - 47 in',
            },
          ],
        },
        {
          sizeLabel: 'L',
          rows: [
            { label: 'chest', value: 100, unit: 'cm' }, // valid sibling
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false); // L still normalizes
      expect(result.sizes).toHaveLength(2);
      expect(result.sizes[0]!.measurements).toHaveLength(0); // XL chest rejected
      expect(result.sizes[1]!.measurements).toHaveLength(1); // L chest normalized

      const mixedDiag = result.diagnostics.find(
        (d) => d.code === 'MIXED_UNIT_RANGE',
      );
      expect(mixedDiag).toBeDefined();
      expect(mixedDiag!.severity).toBe('error');
      expect(mixedDiag!.rowRef).toBe('XL:chest');
    });

    it('Test 3: unknown label → UNKNOWN_LABEL error; other rows continue', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [
            { label: 'chest', value: 100, unit: 'cm' },   // valid
            { label: 'mystery_dim', value: 50, unit: 'cm' }, // unknown label
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.sizes).toHaveLength(1);
      expect(result.sizes[0]!.measurements).toHaveLength(1); // only chest
      expect(result.sizes[0]!.measurements[0]!.type).toBe('chest');

      const unknownDiag = result.diagnostics.find(
        (d) => d.code === 'UNKNOWN_LABEL',
      );
      expect(unknownDiag).toBeDefined();
      expect(unknownDiag!.severity).toBe('error');
      expect(unknownDiag!.rowRef).toBe('M:mystery_dim');
    });

    it('Test 4a: value <= 0 → NON_POSITIVE_VALUE error', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'S',
          rows: [{ label: 'chest', value: 0, unit: 'cm' }],
        },
      ];

      const result = normalizeChart(rows);

      const diag = result.diagnostics.find(
        (d) => d.code === 'NON_POSITIVE_VALUE',
      );
      expect(diag).toBeDefined();
      expect(diag!.severity).toBe('error');
      expect(result.sizes[0]!.measurements).toHaveLength(0);
    });

    it('Test 4b: negative value → NON_POSITIVE_VALUE error', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'S',
          rows: [{ label: 'chest', value: -5, unit: 'cm' }],
        },
      ];

      const result = normalizeChart(rows);

      const diag = result.diagnostics.find(
        (d) => d.code === 'NON_POSITIVE_VALUE',
      );
      expect(diag).toBeDefined();
    });

    it('Test 4c: min > max → MIN_GT_MAX error', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'L',
          rows: [
            { label: 'chest', min: 50, max: 40, unit: 'cm' },
          ],
        },
      ];

      const result = normalizeChart(rows);

      const diag = result.diagnostics.find(
        (d) => d.code === 'MIN_GT_MAX',
      );
      expect(diag).toBeDefined();
      expect(diag!.severity).toBe('error');
      expect(result.sizes[0]!.measurements).toHaveLength(0);
    });

    it('Test 5a: fail flag false when at least one size normalizes', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [{ label: 'chest', value: 100, unit: 'cm' }],
        },
      ];

      const result = normalizeChart(rows);
      expect(result.fail).toBe(false);
    });

    it('Test 5b: fail flag true when zero sizes usable', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'M',
          rows: [{ label: 'chest', value: -10, unit: 'cm' }], // rejected
        },
      ];

      const result = normalizeChart(rows);
      expect(result.fail).toBe(true);
      expect(result.sizes).toHaveLength(1);
      expect(result.sizes[0]!.measurements).toHaveLength(0);
    });

    it('Test 5c: fail flag true on empty chart + EMPTY_CHART diagnostic', () => {
      const result = normalizeChart([]);

      expect(result.fail).toBe(true);
      expect(result.sizes).toHaveLength(0);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]!.code).toBe('EMPTY_CHART');
    });

    it('Test 6: single-size chart normalizes with no EMPTY_CHART diagnostic', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'S',
          rows: [{ label: 'chest', value: 90, unit: 'cm' }],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);
      expect(result.sizes).toHaveLength(1);
    });

    it('Test 6b: null input → throws TypeError', () => {
      // @ts-expect-error - testing null input
      expect(() => normalizeChart(null)).toThrow(TypeError);
    });

    it('Test 6c: non-array input → throws TypeError', () => {
      // @ts-expect-error - testing non-array input
      expect(() => normalizeChart('not an array')).toThrow(TypeError);
    });

    it('Test 7: rawLabel/rawValue/sourceUnit retained on every accepted measurement (ADR-009)', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'XL',
          rows: [
            {
              label: 'bust',
              min: 45,
              max: 47,
              unit: 'in',
              rawLabel: 'Bust',
              rawValue: '45-47"',
            },
            {
              label: 'length',
              value: 30.5,
              unit: 'in',
              rawLabel: 'Length',
              rawValue: '30.5"',
            },
          ],
        },
      ];

      const result = normalizeChart(rows);

      for (const m of result.sizes[0]!.measurements) {
        expect(m.sourceUnit).toBeDefined();
        expect(m.rawLabel).toBeDefined();
        // rawValue is optional but when present should be retained
      }

      const chest = result.sizes[0]!.measurements.find((m) => m.type === 'chest')!;
      expect(chest.sourceUnit).toBe('in');
      expect(chest.rawLabel).toBe('Bust');
      expect(chest.rawValue).toBe('45-47"');

      const length = result.sizes[0]!.measurements.find((m) => m.type === 'length')!;
      expect(length.sourceUnit).toBe('in');
      expect(length.rawLabel).toBe('Length');
      expect(length.rawValue).toBe('30.5"');
    });

    it('partial normalization: one rejected row does not block sibling rows', () => {
      const rows: StructuredSizeRow[] = [
        {
          sizeLabel: 'L',
          rows: [
            { label: 'chest', value: 100, unit: 'cm' },     // valid
            { label: 'mystery', value: 50, unit: 'cm' },     // unknown label → rejected
            { label: 'shoulder', value: 45, unit: 'cm' },    // valid
          ],
        },
      ];

      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.sizes[0]!.measurements).toHaveLength(2);
      expect(result.sizes[0]!.measurements.map((m) => m.type).sort()).toEqual([
        'chest',
        'shoulder',
      ]);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]!.code).toBe('UNKNOWN_LABEL');
    });
  });
});
