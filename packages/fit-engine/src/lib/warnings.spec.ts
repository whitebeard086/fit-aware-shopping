import { describe, expect, it } from 'vitest';
import { measurementLabel, warningForRangeDistance, warningForTargetDelta } from './warnings.js';

describe('warnings', () => {
  describe('warningForTargetDelta', () => {
    it('produces FIT_ENGINE-style wording for wider measurement', () => {
      const msg = warningForTargetDelta('Chest', 2, true);
      expect(msg).toBe('Chest is 2 cm wider than the preferred target.');
    });

    it('produces FIT_ENGINE-style wording for narrower measurement', () => {
      const msg = warningForTargetDelta('Chest', 3.5, false);
      expect(msg).toBe('Chest is 3.5 cm narrower than the preferred target.');
    });

    it('rounds delta to 2 decimal places', () => {
      const msg = warningForTargetDelta('Length', 1.23456, true);
      expect(msg).toBe('Length is 1.23 cm wider than the preferred target.');
    });
  });

  describe('warningForRangeDistance', () => {
    it('produces wording for above acceptable range', () => {
      const msg = warningForRangeDistance('Chest', 4.6, true);
      expect(msg).toBe('Chest is 4.6 cm above the acceptable range.');
    });

    it('produces wording for below acceptable range', () => {
      const msg = warningForRangeDistance('Chest', 2.1, false);
      expect(msg).toBe('Chest is 2.1 cm below the acceptable range.');
    });

    it('rounds distance to 2 decimal places', () => {
      const msg = warningForRangeDistance('Shoulder', 0.1234, true);
      expect(msg).toBe('Shoulder is 0.12 cm above the acceptable range.');
    });
  });

  describe('measurementLabel', () => {
    it('humanizes chest', () => {
      expect(measurementLabel('chest')).toBe('Chest');
    });

    it('humanizes leg_opening with underscore to space', () => {
      expect(measurementLabel('leg_opening')).toBe('Leg Opening');
    });

    it('humanizes shoulder', () => {
      expect(measurementLabel('shoulder')).toBe('Shoulder');
    });

    it('humanizes length', () => {
      expect(measurementLabel('length')).toBe('Length');
    });

    it('humanizes sleeve', () => {
      expect(measurementLabel('sleeve')).toBe('Sleeve');
    });

    it('humanizes waist', () => {
      expect(measurementLabel('waist')).toBe('Waist');
    });
  });
});
