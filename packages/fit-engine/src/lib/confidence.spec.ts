import { describe, expect, it } from 'vitest';
import { completenessForSize } from './confidence.js';

type ApplicableItem = {
  type: string;
  weight: number;
  required: boolean;
};

describe('confidence', () => {
  describe('completenessForSize', () => {
    it('D-09: any required measurement missing → insufficient regardless of completeness', () => {
      // 9 of 10 available, but the missing one is required → insufficient
      const applicable: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: i === 3, // m3 is required
      }));
      const available = new Set(
        applicable.filter((_, i) => i !== 3).map((a) => a.type),
      );
      const result = completenessForSize(applicable as any, available as any);
      expect(result.level).toBe('insufficient');
      expect(result.ratio).toBeNull();
      expect(result.missingRequired).toEqual(['m3']);
    });

    it('D-08 exact boundaries (probe #8): 9/10 → high, 8/10 → medium, 7/10 → medium, 4/10 → low, 3/10 → insufficient', () => {
      const all: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: false,
      }));

      // 9/10 → high (9*10 >= 10*9 → 90 >= 90)
      const avail9 = new Set(all.slice(0, 9).map((a) => a.type));
      expect(completenessForSize(all as any, avail9 as any).level).toBe('high');

      // 8/10 → medium (8*10 >= 10*7 → 80 >= 70)
      const avail8 = new Set(all.slice(0, 8).map((a) => a.type));
      expect(completenessForSize(all as any, avail8 as any).level).toBe('medium');

      // 7/10 → medium (7*10 >= 10*7 → 70 >= 70)
      const avail7 = new Set(all.slice(0, 7).map((a) => a.type));
      expect(completenessForSize(all as any, avail7 as any).level).toBe('medium');

      // 4/10 → low (4*10 >= 10*2 → 40 >= 20)
      const avail4 = new Set(all.slice(0, 4).map((a) => a.type));
      expect(completenessForSize(all as any, avail4 as any).level).toBe('low');

      // 3/10 → insufficient (3*10 < 10*2 → 30 < 20 is false, but 3*10 < 10*2 = 30 < 20? No. Let me recalc: low >= 0.4 means ratio >= 0.4 → low. 3/10 = 0.3 < 0.4 → insufficient)
      const avail3 = new Set(all.slice(0, 3).map((a) => a.type));
      expect(completenessForSize(all as any, avail3 as any).level).toBe('insufficient');
    });

    it('A4: weight-0 non-required requirements excluded from denominator', () => {
      const applicable: ApplicableItem[] = [
        { type: 'a', weight: 1, required: false },
        { type: 'b', weight: 1, required: false },
        { type: 'c', weight: 0, required: false }, // excluded from denominator
        { type: 'd', weight: 0, required: false }, // excluded from denominator
      ];
      const available = new Set(['a', 'b']);
      // denominator = 2 (only a, b are applicable: weight > 0 OR required)
      // ratio = 2/2 = 1.0 → high
      const result = completenessForSize(applicable as any, available as any);
      expect(result.level).toBe('high');
      expect(result.ratio).toBe(1);
    });

    it('A4: weight-0 required requirements count when present', () => {
      const applicable: ApplicableItem[] = [
        { type: 'a', weight: 0, required: true }, // required → counts
        { type: 'b', weight: 1, required: false },
        { type: 'c', weight: 0, required: false }, // excluded
      ];
      const available = new Set(['a']);
      // denominator = 2 (a is required, b has weight > 0)
      // ratio = 1/2 = 0.5 → low (>= 0.4)
      const result = completenessForSize(applicable as any, available as any);
      expect(result.level).toBe('low');
    });

    it('A6: plain availability ratio per size', () => {
      const applicable: ApplicableItem[] = [
        { type: 'a', weight: 10, required: false },
        { type: 'b', weight: 1, required: false },
        { type: 'c', weight: 1, required: false },
      ];
      const available = new Set(['a', 'b']);
      // ratio = 2/3 ≈ 0.667 → medium (>= 0.7? No. 0.667 < 0.7 → low)
      // Actually: 2/3 = 0.6667, low >= 0.4 → low
      const result = completenessForSize(applicable as any, available as any);
      expect(result.level).toBe('low');
      expect(result.ratio).toBeCloseTo(2 / 3, 10);
    });

    it('empty applicable set → insufficient (no scorable measurements)', () => {
      const result = completenessForSize([], new Set());
      expect(result.level).toBe('insufficient');
      expect(result.ratio).toBeNull();
      expect(result.missingRequired).toEqual([]);
    });

    it('all available → high', () => {
      const applicable: ApplicableItem[] = [
        { type: 'a', weight: 1, required: false },
        { type: 'b', weight: 1, required: true },
      ];
      const available = new Set(['a', 'b']);
      const result = completenessForSize(applicable as any, available as any);
      expect(result.level).toBe('high');
      expect(result.missingRequired).toEqual([]);
    });

    it('exact 0.9 boundary → high (integer cross-multiplication)', () => {
      // 9 out of 10 → ratio = 0.9 → 9*10 >= 10*9 → 90 >= 90 → high
      const applicable: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: false,
      }));
      const available = new Set(applicable.slice(0, 9).map((a) => a.type));
      expect(completenessForSize(applicable as any, available as any).level).toBe('high');
    });

    it('just below 0.9 boundary → medium (integer cross-multiplication)', () => {
      // 8 out of 10 → ratio = 0.8 → 8*10 >= 10*9 → 80 >= 90? No → medium
      const applicable: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: false,
      }));
      const available = new Set(applicable.slice(0, 8).map((a) => a.type));
      expect(completenessForSize(applicable as any, available as any).level).toBe('medium');
    });

    it('exact 0.7 boundary → medium', () => {
      // 7 out of 10 → 7*10 >= 10*7 → 70 >= 70 → medium
      const applicable: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: false,
      }));
      const available = new Set(applicable.slice(0, 7).map((a) => a.type));
      expect(completenessForSize(applicable as any, available as any).level).toBe('medium');
    });

    it('exact 0.4 boundary → low', () => {
      // 4 out of 10 → 4*10 >= 10*2 → 40 >= 20 → low
      const applicable: ApplicableItem[] = Array.from({ length: 10 }, (_, i) => ({
        type: `m${i}`,
        weight: 1,
        required: false,
      }));
      const available = new Set(applicable.slice(0, 4).map((a) => a.type));
      expect(completenessForSize(applicable as any, available as any).level).toBe('low');
    });
  });
});
