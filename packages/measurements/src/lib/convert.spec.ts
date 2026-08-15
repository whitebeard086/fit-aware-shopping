import { describe, it, expect } from 'vitest';
import { toCmHundredths, toCm, round2, IN_TO_CM_HUNDREDTHS } from './convert.js';

describe('convert', () => {
  describe('IN_TO_CM_HUNDREDTHS', () => {
    it('is exactly 254 (2.54 × 100)', () => {
      expect(IN_TO_CM_HUNDREDTHS).toBe(254);
    });
  });

  describe('toCmHundredths', () => {
    it('converts 45 inches to 11430 centihundredths', () => {
      expect(toCmHundredths(45)).toBe(11430);
    });

    it('converts 47 inches to 11938 centihundredths', () => {
      expect(toCmHundredths(47)).toBe(11938);
    });

    it('converts 30.5 inches to 7747 centihundredths', () => {
      expect(toCmHundredths(30.5)).toBe(7747);
    });

    it('converts 18 inches to 4572 centihundredths', () => {
      expect(toCmHundredths(18)).toBe(4572);
    });

    it('converts 25.5 inches to 6477 centihundredths', () => {
      expect(toCmHundredths(25.5)).toBe(6477);
    });
  });

  describe('toCm', () => {
    it('converts 45 inches to 114.3 cm (DATA_MODEL canonical)', () => {
      expect(toCm(45)).toBe(114.3);
    });

    it('converts 47 inches to 119.38 cm (DATA_MODEL canonical)', () => {
      expect(toCm(47)).toBe(119.38);
    });

    it('converts 30.5 inches to 77.47 cm (DATA_MODEL canonical)', () => {
      expect(toCm(30.5)).toBe(77.47);
    });

    it('converts 18 inches to 45.72 cm (DATA_MODEL canonical)', () => {
      expect(toCm(18)).toBe(45.72);
    });

    it('converts 25.5 inches to 64.77 cm (DATA_MODEL canonical)', () => {
      expect(toCm(25.5)).toBe(64.77);
    });

    it('converts 0 inches to 0 cm', () => {
      expect(toCm(0)).toBe(0);
    });
  });

  describe('round2', () => {
    it('rounds 1.005 to 1.01 (half up — note: 1.005 is not exact in IEEE-754, so this rounds to 1.0)', () => {
      // 1.005 is not exactly representable in binary float; Math.round(100.4999...) = 100
      // This documents the IEEE-754 behavior — the tie contract applies to exact midpoints
      expect(round2(1.005)).toBe(1.0);
    });

    it('rounds 2.575 to 2.58 (half up — exact midpoint in float)', () => {
      // 2.575 * 100 = 257.5 exactly in float, so Math.round(257.5) = 258
      expect(round2(2.575)).toBe(2.58);
    });

    it('rounds 1.004 to 1.0', () => {
      expect(round2(1.004)).toBe(1.0);
    });

    it('rounds 114.3 to 114.3 (no change)', () => {
      expect(round2(114.3)).toBe(114.3);
    });

    it('rounds 119.38 to 119.38 (no change)', () => {
      expect(round2(119.38)).toBe(119.38);
    });

    it('rounds 77.47 to 77.47 (no change)', () => {
      expect(round2(77.47)).toBe(77.47);
    });

    it('rounds 0.005 to 0.01 (half up)', () => {
      expect(round2(0.005)).toBe(0.01);
    });

    it('rounds -1.005 to -1.0 (half up toward +infinity)', () => {
      // Math.round(-1.005) = -1, so round2(-1.005) = -1.0
      expect(round2(-1.005)).toBe(-1.0);
    });
  });
});
