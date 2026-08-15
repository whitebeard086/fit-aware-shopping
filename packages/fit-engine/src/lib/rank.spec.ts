import { describe, expect, it } from 'vitest';
import { compareSizes, sizeOrder, type ConfidenceLevel } from './rank.js';

describe('rank', () => {
  describe('sizeOrder', () => {
    it('maps standard sizes to ascending order', () => {
      expect(sizeOrder('XS')).toBe(0);
      expect(sizeOrder('S')).toBe(1);
      expect(sizeOrder('M')).toBe(2);
      expect(sizeOrder('L')).toBe(3);
      expect(sizeOrder('XL')).toBe(4);
      expect(sizeOrder('XXL')).toBe(5);
      expect(sizeOrder('3XL')).toBe(6);
    });

    it('handles higher X-count sizes', () => {
      expect(sizeOrder('4XL')).toBe(7);
      expect(sizeOrder('5XL')).toBe(8);
    });

    it('is case-insensitive', () => {
      expect(sizeOrder('xl')).toBe(4);
      expect(sizeOrder('Xl')).toBe(4);
      expect(sizeOrder('xL')).toBe(4);
    });

    it('strips "Size" prefix', () => {
      expect(sizeOrder('Size L')).toBe(3);
      expect(sizeOrder('SIZE XL')).toBe(4);
      expect(sizeOrder('Size  M')).toBe(2);
    });

    it('numeric labels sort numerically (10 vs 12 vs 8)', () => {
      expect(sizeOrder('8')).toBe(8);
      expect(sizeOrder('10')).toBe(10);
      expect(sizeOrder('12')).toBe(12);
      expect(sizeOrder('14')).toBe(14);
    });

    it('unknown labels fall back to lexicographic order (A7)', () => {
      const a = sizeOrder('custom_a');
      const b = sizeOrder('custom_b');
      // Both should be in the 1000+ range (lexicographic fallback)
      expect(a).toBeGreaterThanOrEqual(1000);
      expect(b).toBeGreaterThanOrEqual(1000);
      // Different values
      expect(a).not.toBe(b);
    });
  });

  describe('compareSizes', () => {
    const tieEpsilon = 1e-6;

    it('higher score ranks first (score desc)', () => {
      const result = compareSizes(
        { score: 90, confidence: 'high', label: 'M' },
        { score: 85, confidence: 'high', label: 'M' },
        tieEpsilon,
      );
      expect(result).toBeLessThan(0); // a ranks first
    });

    it('scores within tieEpsilon are treated as tied', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'high', label: 'M' },
        { score: 82.5000001, confidence: 'high', label: 'M' },
        tieEpsilon,
      );
      expect(result).toBe(0);
    });

    it('higher confidence ranks first when scores tied (D-06)', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'high', label: 'M' },
        { score: 82.5, confidence: 'medium', label: 'M' },
        tieEpsilon,
      );
      expect(result).toBeLessThan(0); // high ranks first
    });

    it('confidence ordering: high > medium > low', () => {
      const high = { score: 82.5, confidence: 'high' as ConfidenceLevel, label: 'M' };
      const medium = { score: 82.5, confidence: 'medium' as ConfidenceLevel, label: 'M' };
      const low = { score: 82.5, confidence: 'low' as ConfidenceLevel, label: 'M' };

      expect(compareSizes(high, medium, tieEpsilon)).toBeLessThan(0);
      expect(compareSizes(medium, low, tieEpsilon)).toBeLessThan(0);
      expect(compareSizes(high, low, tieEpsilon)).toBeLessThan(0);
    });

    it('ascending size order when score and confidence tied', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'high', label: 'S' },
        { score: 82.5, confidence: 'high', label: 'L' },
        tieEpsilon,
      );
      expect(result).toBeLessThan(0); // S ranks first (smaller)
    });

    it('size ordering: XS before S before M before L before XL', () => {
      const sizes = ['XS', 'S', 'M', 'L', 'XL'];
      for (let i = 0; i < sizes.length - 1; i++) {
        const result = compareSizes(
          { score: 82.5, confidence: 'high', label: sizes[i]! },
          { score: 82.5, confidence: 'high', label: sizes[i + 1]! },
          tieEpsilon,
        );
        expect(result).toBeLessThan(0);
      }
    });

    it('numeric labels sort numerically (8 vs 10 vs 12)', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'high', label: '8' },
        { score: 82.5, confidence: 'high', label: '10' },
        tieEpsilon,
      );
      expect(result).toBeLessThan(0); // 8 ranks first
    });

    it('fully equal entries return 0', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'high', label: 'M' },
        { score: 82.5, confidence: 'high', label: 'M' },
        tieEpsilon,
      );
      expect(result).toBe(0);
    });

    it('insufficient confidence ranks last', () => {
      const result = compareSizes(
        { score: 82.5, confidence: 'insufficient', label: 'M' },
        { score: 82.5, confidence: 'low', label: 'M' },
        tieEpsilon,
      );
      expect(result).toBeGreaterThan(0); // insufficient ranks after low
    });
  });
});
