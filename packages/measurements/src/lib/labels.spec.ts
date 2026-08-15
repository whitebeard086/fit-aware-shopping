import { describe, it, expect } from 'vitest';
import { resolveLabel, KNOWN_LABEL_KEYS } from './labels.js';

describe('resolveLabel', () => {
  describe('whitelist mapping', () => {
    it('bust → chest', () => {
      expect(resolveLabel('bust')).toBe('chest');
    });

    it('chest → chest', () => {
      expect(resolveLabel('chest')).toBe('chest');
    });

    it('Chest Width → chest', () => {
      expect(resolveLabel('Chest Width')).toBe('chest');
    });

    it('across shoulder → shoulder', () => {
      expect(resolveLabel('across shoulder')).toBe('shoulder');
    });

    it('shoulder → shoulder', () => {
      expect(resolveLabel('shoulder')).toBe('shoulder');
    });

    it('Shoulder Width → shoulder', () => {
      expect(resolveLabel('Shoulder Width')).toBe('shoulder');
    });

    it('body length → length', () => {
      expect(resolveLabel('body length')).toBe('length');
    });

    it('shirt length → length', () => {
      expect(resolveLabel('shirt length')).toBe('length');
    });

    it('length → length', () => {
      expect(resolveLabel('length')).toBe('length');
    });

    it('arm length → sleeve', () => {
      expect(resolveLabel('arm length')).toBe('sleeve');
    });

    it('sleeve length → sleeve', () => {
      expect(resolveLabel('sleeve length')).toBe('sleeve');
    });

    it('sleeve → sleeve', () => {
      expect(resolveLabel('sleeve')).toBe('sleeve');
    });

    it('waist → waist', () => {
      expect(resolveLabel('waist')).toBe('waist');
    });

    it('hip → hip', () => {
      expect(resolveLabel('hip')).toBe('hip');
    });

    it('inseam → inseam', () => {
      expect(resolveLabel('inseam')).toBe('inseam');
    });

    it('rise → rise', () => {
      expect(resolveLabel('rise')).toBe('rise');
    });

    it('thigh → thigh', () => {
      expect(resolveLabel('thigh')).toBe('thigh');
    });

    it('leg opening → leg_opening', () => {
      expect(resolveLabel('leg opening')).toBe('leg_opening');
    });

    it('leg opening with capitals → leg_opening', () => {
      expect(resolveLabel('Leg Opening')).toBe('leg_opening');
    });
  });

  describe('normalization of punctuation/whitespace/case', () => {
    it('case insensitive: BUST → chest', () => {
      expect(resolveLabel('BUST')).toBe('chest');
    });

    it('case insensitive: Bust → chest', () => {
      expect(resolveLabel('Bust')).toBe('chest');
    });

    it('strips punctuation: bust! → chest', () => {
      expect(resolveLabel('bust!')).toBe('chest');
    });

    it('strips punctuation: chest-width → chest', () => {
      expect(resolveLabel('chest-width')).toBe('chest');
    });

    it('strips extra whitespace:  across   shoulder  → shoulder', () => {
      expect(resolveLabel('  across   shoulder  ')).toBe('shoulder');
    });
  });

  describe('unknown labels', () => {
    it('unknown label returns null', () => {
      expect(resolveLabel('mystery_dimension')).toBeNull();
    });

    it('empty string returns null', () => {
      expect(resolveLabel('')).toBeNull();
    });

    it('numeric-only label returns null', () => {
      expect(resolveLabel('123')).toBeNull();
    });
  });

  describe('KNOWN_LABEL_KEYS', () => {
    it('contains expected keys', () => {
      expect(KNOWN_LABEL_KEYS.has('bust')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('chest')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('chest width')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('across shoulder')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('shoulder')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('shoulder width')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('body length')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('shirt length')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('length')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('arm length')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('sleeve length')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('sleeve')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('waist')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('hip')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('inseam')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('rise')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('thigh')).toBe(true);
      expect(KNOWN_LABEL_KEYS.has('leg opening')).toBe(true);
    });
  });
});
