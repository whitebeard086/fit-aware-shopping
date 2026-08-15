import { describe, it, expect } from 'vitest';
import { normalizeChart } from './normalize.js';
import type { StructuredSizeRow } from './types.js';

describe('normalizeChart', () => {
  describe('happy path', () => {
    it('Test 1: normalizes a single row with inches range to canonical cm', () => {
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

    it('Test 2: normalizes a single value with inches to canonical cm', () => {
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
      expect(result.sizes).toHaveLength(1);

      const length = result.sizes[0]!.measurements[0]!;
      expect(length.type).toBe('length');
      expect(length.unit).toBe('cm');
      expect(length.value).toBe(77.47);
      expect(length.sourceUnit).toBe('in');
      expect(length.rawLabel).toBe('Length');
      expect(length.rawValue).toBe('30.5"');
    });

    it('Test 3: cm input passes through unchanged (round2 passthrough)', () => {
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
      expect(result.sizes).toHaveLength(1);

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
      expect(size.label).toBe('XL');
      expect(size.measurements).toHaveLength(4);

      // Chest (bust → chest)
      const chest = size.measurements.find((m) => m.type === 'chest')!;
      expect(chest.min).toBe(114.3);
      expect(chest.max).toBe(119.38);

      // Length
      const length = size.measurements.find((m) => m.type === 'length')!;
      expect(length.value).toBe(77.47);

      // Shoulder
      const shoulder = size.measurements.find((m) => m.type === 'shoulder')!;
      expect(shoulder.value).toBe(45.72);

      // Sleeve
      const sleeve = size.measurements.find((m) => m.type === 'sleeve')!;
      expect(sleeve.value).toBe(64.77);
    });
  });

  describe('edge cases', () => {
    it('empty chart input → fail true + EMPTY_CHART diagnostic', () => {
      const result = normalizeChart([]);

      expect(result.fail).toBe(true);
      expect(result.sizes).toHaveLength(0);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]!.code).toBe('EMPTY_CHART');
    });

    it('single-size chart normalizes with no EMPTY_CHART diagnostic', () => {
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

    it('null input → throws TypeError', () => {
      // @ts-expect-error - testing null input
      expect(() => normalizeChart(null)).toThrow(TypeError);
    });

    it('non-array input → throws TypeError', () => {
      // @ts-expect-error - testing non-array input
      expect(() => normalizeChart('not an array')).toThrow(TypeError);
    });
  });
});
