import { describe, it, expect } from 'vitest';
import { parseChartText } from './parse.js';
import { normalizeChart } from './normalize.js';

describe('parseChartText', () => {
  describe('R003 anchor test', () => {
    it('Test 1: parses R003 chart text and normalizes end-to-end', () => {
      const text = 'XL: Bust 45-47", Length 30.5", Shoulder 18"';

      const rows = parseChartText(text);
      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.diagnostics).toHaveLength(0);
      expect(result.sizes).toHaveLength(1);

      const size = result.sizes[0]!;
      expect(size.label).toBe('XL');
      expect(size.measurements).toHaveLength(3);

      // Chest (Bust → chest)
      const chest = size.measurements.find((m) => m.type === 'chest')!;
      expect(chest.min).toBe(114.3);
      expect(chest.max).toBe(119.38);
      expect(chest.sourceUnit).toBe('in');
      expect(chest.rawLabel).toBe('Bust');
      expect(chest.rawValue).toBe('Bust 45-47"');

      // Length
      const length = size.measurements.find((m) => m.type === 'length')!;
      expect(length.value).toBe(77.47);
      expect(length.sourceUnit).toBe('in');
      expect(length.rawLabel).toBe('Length');

      // Shoulder
      const shoulder = size.measurements.find((m) => m.type === 'shoulder')!;
      expect(shoulder.value).toBe(45.72);
      expect(shoulder.sourceUnit).toBe('in');
      expect(shoulder.rawLabel).toBe('Shoulder');
    });
  });

  describe('size header forms', () => {
    it('Test 2a: "Size XL: ..." parses correctly', () => {
      const rows = parseChartText('Size XL: Chest 100cm');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.sizeLabel).toBe('XL');
      expect(rows[0]!.rows[0]!.label).toBe('Chest');
      expect(rows[0]!.rows[0]!.value).toBe(100);
      expect(rows[0]!.rows[0]!.unit).toBe('cm');
    });

    it('Test 2b: bare "XL: ..." parses correctly', () => {
      const rows = parseChartText('XL: Chest 100cm');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.sizeLabel).toBe('XL');
    });

    it('Test 2c: entries split on comma', () => {
      const rows = parseChartText('M: Chest 90cm, Waist 80cm');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.rows).toHaveLength(2);
      expect(rows[0]!.rows[0]!.label).toBe('Chest');
      expect(rows[0]!.rows[1]!.label).toBe('Waist');
    });

    it('Test 2d: entries split on semicolon', () => {
      const rows = parseChartText('M: Chest 90cm; Waist 80cm');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.rows).toHaveLength(2);
    });

    it('multiple sizes on separate lines', () => {
      const text = 'S: Chest 90cm\nM: Chest 100cm\nL: Chest 110cm';
      const rows = parseChartText(text);
      expect(rows).toHaveLength(3);
      expect(rows.map((r) => r.sizeLabel)).toEqual(['S', 'M', 'L']);
    });
  });

  describe('range separators', () => {
    it('Test 3a: hyphen range', () => {
      const rows = parseChartText('XL: Chest 45-47"');
      expect(rows[0]!.rows[0]!.min).toBe(45);
      expect(rows[0]!.rows[0]!.max).toBe(47);
    });

    it('Test 3b: en-dash range', () => {
      const rows = parseChartText('XL: Chest 45–47"');
      expect(rows[0]!.rows[0]!.min).toBe(45);
      expect(rows[0]!.rows[0]!.max).toBe(47);
    });

    it('Test 3c: em-dash range', () => {
      const rows = parseChartText('XL: Chest 45—47"');
      expect(rows[0]!.rows[0]!.min).toBe(45);
      expect(rows[0]!.rows[0]!.max).toBe(47);
    });

    it('Test 3d: "to" range', () => {
      const rows = parseChartText('XL: Chest 45 to 47"');
      expect(rows[0]!.rows[0]!.min).toBe(45);
      expect(rows[0]!.rows[0]!.max).toBe(47);
    });
  });

  describe('unit aliases', () => {
    it('Test 4a: double-quote → in', () => {
      const rows = parseChartText('XL: Chest 45"');
      expect(rows[0]!.rows[0]!.unit).toBe('in');
    });

    it('Test 4b: "in" → in', () => {
      const rows = parseChartText('XL: Chest 45in');
      expect(rows[0]!.rows[0]!.unit).toBe('in');
    });

    it('Test 4c: "inch" → in', () => {
      const rows = parseChartText('XL: Chest 45inch');
      expect(rows[0]!.rows[0]!.unit).toBe('in');
    });

    it('Test 4d: "inches" → in', () => {
      const rows = parseChartText('XL: Chest 45inches');
      expect(rows[0]!.rows[0]!.unit).toBe('in');
    });

    it('Test 4e: "cm" → cm', () => {
      const rows = parseChartText('XL: Chest 114cm');
      expect(rows[0]!.rows[0]!.unit).toBe('cm');
    });

    it('Test 4f: "centimeter" → cm', () => {
      const rows = parseChartText('XL: Chest 114centimeter');
      expect(rows[0]!.rows[0]!.unit).toBe('cm');
    });

    it('Test 4g: "centimeters" → cm', () => {
      const rows = parseChartText('XL: Chest 114centimeters');
      expect(rows[0]!.rows[0]!.unit).toBe('cm');
    });
  });

  describe('edge cases', () => {
    it('Test 5: row with no unit token → unit undefined', () => {
      const rows = parseChartText('XL: Chest 100');
      expect(rows[0]!.rows[0]!.unit).toBeUndefined();
    });

    it('Test 5b: unparseable number → rawValue preserved, value undefined', () => {
      const rows = parseChartText('XL: Chest abc');
      expect(rows[0]!.rows[0]!.value).toBeUndefined();
      expect(rows[0]!.rows[0]!.rawValue).toBe('Chest abc');
    });

    it('Test 6: input longer than 10,000 → RangeError', () => {
      const longText = 'X'.repeat(10_001);
      expect(() => parseChartText(longText)).toThrow(RangeError);
    });

    it('Test 6b: exactly 10,000 chars → no error', () => {
      const text = 'X'.repeat(10_000);
      // Should not throw — just may return empty results
      expect(() => parseChartText(text)).not.toThrow(RangeError);
    });

    it('Test 8: single-character label "X: 10" parses correctly', () => {
      const rows = parseChartText('X: 10');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.sizeLabel).toBe('X');
      // The entry "10" has no label prefix — it's a bare number.
      // The parser preserves it as raw text with no parsed value
      expect(rows[0]!.rows[0]!.rawValue).toBe('10');
    });

    it('empty input returns empty array', () => {
      expect(parseChartText('')).toEqual([]);
    });

    it('whitespace-only input returns empty array', () => {
      expect(parseChartText('   \n  \n  ')).toEqual([]);
    });
  });

  describe('R003 full example with sleeve', () => {
    it('parses the full DATA_MODEL example with 4 measurements', () => {
      const text = 'XL: Bust 45-47", Length 30.5", Shoulder 18", Sleeve 25.5"';
      const rows = parseChartText(text);
      const result = normalizeChart(rows);

      expect(result.fail).toBe(false);
      expect(result.sizes[0]!.measurements).toHaveLength(4);

      const types = result.sizes[0]!.measurements.map((m) => m.type).sort();
      expect(types).toEqual(['chest', 'length', 'shoulder', 'sleeve']);

      const sleeve = result.sizes[0]!.measurements.find((m) => m.type === 'sleeve')!;
      expect(sleeve.value).toBe(64.77);
    });
  });
});
