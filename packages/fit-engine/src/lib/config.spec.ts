import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, fitCategory, validateConfig, type EngineConfig } from './config.js';

describe('config', () => {
  describe('DEFAULT_CONFIG', () => {
    it('has the correct thresholds from FIT_ENGINE.md', () => {
      expect(DEFAULT_CONFIG.fitCategories).toEqual([
        { threshold: 90, label: 'excellent' },
        { threshold: 80, label: 'good' },
        { threshold: 70, label: 'acceptable' },
        { threshold: 60, label: 'poor' },
        { threshold: 0, label: 'very poor' },
      ]);
    });

    it('has tieEpsilon of 1e-6', () => {
      expect(DEFAULT_CONFIG.tieEpsilon).toBe(1e-6);
    });

    it('has scorePrecision of 4', () => {
      expect(DEFAULT_CONFIG.scorePrecision).toBe(4);
    });
  });

  describe('fitCategory', () => {
    it('returns "excellent" for score >= 90', () => {
      expect(fitCategory(90)).toBe('excellent');
      expect(fitCategory(95)).toBe('excellent');
      expect(fitCategory(100)).toBe('excellent');
    });

    it('returns "good" for score >= 80 and < 90', () => {
      expect(fitCategory(89.9)).toBe('good');
      expect(fitCategory(80)).toBe('good');
      expect(fitCategory(85)).toBe('good');
    });

    it('returns "acceptable" for score >= 70 and < 80', () => {
      expect(fitCategory(79.9)).toBe('acceptable');
      expect(fitCategory(70)).toBe('acceptable');
      expect(fitCategory(75)).toBe('acceptable');
    });

    it('returns "poor" for score >= 60 and < 70', () => {
      expect(fitCategory(69.9)).toBe('poor');
      expect(fitCategory(60)).toBe('poor');
      expect(fitCategory(65)).toBe('poor');
    });

    it('returns "very poor" for score < 60', () => {
      expect(fitCategory(59.9)).toBe('very poor');
      expect(fitCategory(0)).toBe('very poor');
      expect(fitCategory(-10)).toBe('very poor');
    });

    it('boundary: exactly 90 -> "excellent"', () => {
      expect(fitCategory(90)).toBe('excellent');
    });

    it('boundary: 89.9 -> "good" (probe #7)', () => {
      expect(fitCategory(89.9)).toBe('good');
    });

    it('uses custom config when provided', () => {
      const custom: EngineConfig = {
        fitCategories: [{ threshold: 50, label: 'pass' }, { threshold: 0, label: 'fail' }],
        tieEpsilon: 1e-6,
        scorePrecision: 4,
      };
      expect(fitCategory(50, custom)).toBe('pass');
      expect(fitCategory(49.9, custom)).toBe('fail');
    });
  });

  describe('validateConfig', () => {
    it('passes for valid config', () => {
      expect(() => validateConfig(DEFAULT_CONFIG)).not.toThrow();
    });

    it('throws on empty fitCategories', () => {
      expect(() =>
        validateConfig({ ...DEFAULT_CONFIG, fitCategories: [] }),
      ).toThrow(TypeError);
      expect(() =>
        validateConfig({ ...DEFAULT_CONFIG, fitCategories: [] }),
      ).toThrow('fitCategories must not be empty');
    });

    it('throws on non-descending thresholds', () => {
      expect(() =>
        validateConfig({
          ...DEFAULT_CONFIG,
          fitCategories: [
            { threshold: 90, label: 'excellent' },
            { threshold: 90, label: 'good' },
            { threshold: 0, label: 'very poor' },
          ],
        }),
      ).toThrow(TypeError);
      expect(() =>
        validateConfig({
          ...DEFAULT_CONFIG,
          fitCategories: [
            { threshold: 90, label: 'excellent' },
            { threshold: 90, label: 'good' },
            { threshold: 0, label: 'very poor' },
          ],
        }),
      ).toThrow('descending order');
    });

    it('throws on ascending thresholds', () => {
      expect(() =>
        validateConfig({
          ...DEFAULT_CONFIG,
          fitCategories: [
            { threshold: 80, label: 'good' },
            { threshold: 90, label: 'excellent' },
            { threshold: 0, label: 'very poor' },
          ],
        }),
      ).toThrow(TypeError);
    });

    it('throws on negative tieEpsilon', () => {
      expect(() => validateConfig({ ...DEFAULT_CONFIG, tieEpsilon: -1 })).toThrow(TypeError);
      expect(() => validateConfig({ ...DEFAULT_CONFIG, tieEpsilon: -1 })).toThrow('tieEpsilon');
    });

    it('throws on NaN tieEpsilon', () => {
      expect(() => validateConfig({ ...DEFAULT_CONFIG, tieEpsilon: NaN })).toThrow(TypeError);
    });

    it('throws on non-positive scorePrecision', () => {
      expect(() => validateConfig({ ...DEFAULT_CONFIG, scorePrecision: 0 })).toThrow(TypeError);
      expect(() => validateConfig({ ...DEFAULT_CONFIG, scorePrecision: -1 })).toThrow(TypeError);
    });

    it('throws on non-integer scorePrecision', () => {
      expect(() => validateConfig({ ...DEFAULT_CONFIG, scorePrecision: 1.5 })).toThrow(TypeError);
    });
  });
});
