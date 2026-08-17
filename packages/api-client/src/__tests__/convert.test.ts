import { describe, it, expect } from 'vitest';
import { rawToStructured } from '../convert.js';
import type { RawSizeRow } from '@fit/measurements';

describe('rawToStructured', () => {
  it('converts a basic RawSizeRow with single values', () => {
    const raw: RawSizeRow[] = [
      {
        sizeLabel: 'M',
        rows: [
          { label: 'Chest', value: 100, unit: 'cm' },
          { label: 'Length', value: 70, unit: 'cm' },
        ],
      },
    ];

    const result = rawToStructured(raw);

    expect(result).toEqual([
      {
        sizeLabel: 'M',
        rows: [
          { label: 'Chest', value: 100, min: undefined, max: undefined, unit: 'cm', minUnit: undefined, maxUnit: undefined, rawLabel: undefined, rawValue: undefined },
          { label: 'Length', value: 70, min: undefined, max: undefined, unit: 'cm', minUnit: undefined, maxUnit: undefined, rawLabel: undefined, rawValue: undefined },
        ],
      },
    ]);
  });

  it('converts ranges (min/max) preserving unit', () => {
    const raw: RawSizeRow[] = [
      {
        sizeLabel: 'L',
        rows: [
          { label: 'Waist', min: 80, max: 85, unit: 'cm' },
        ],
      },
    ];

    const result = rawToStructured(raw);

    expect(result[0].rows[0]).toEqual({
      label: 'Waist',
      value: undefined,
      min: 80,
      max: 85,
      unit: 'cm',
      minUnit: 'cm',
      maxUnit: 'cm',
      rawLabel: undefined,
      rawValue: undefined,
    });
  });

  it('sets minUnit/maxUnit from unit when min/max are defined', () => {
    const raw: RawSizeRow[] = [
      {
        sizeLabel: 'XL',
        rows: [
          { label: 'Hip', min: 95, unit: 'in' },
          { label: 'Inseam', max: 34, unit: 'in' },
        ],
      },
    ];

    const result = rawToStructured(raw);

    // min is defined → minUnit = unit
    expect(result[0].rows[0].minUnit).toBe('in');
    expect(result[0].rows[0].maxUnit).toBeUndefined();

    // max is defined → maxUnit = unit
    expect(result[0].rows[1].minUnit).toBeUndefined();
    expect(result[0].rows[1].maxUnit).toBe('in');
  });

  it('handles empty rows array', () => {
    const result = rawToStructured([]);
    expect(result).toEqual([]);
  });

  it('preserves rawLabel/rawValue fields', () => {
    const raw: RawSizeRow[] = [
      {
        sizeLabel: 'S',
        rows: [
          {
            label: 'Bust',
            value: 90,
            unit: 'cm',
            rawLabel: 'Bust (cm)',
            rawValue: '90 cm',
          },
        ],
      },
    ];

    const result = rawToStructured(raw);

    expect(result[0].rows[0].rawLabel).toBe('Bust (cm)');
    expect(result[0].rows[0].rawValue).toBe('90 cm');
  });

  it('handles multiple sizes', () => {
    const raw: RawSizeRow[] = [
      {
        sizeLabel: 'S',
        rows: [{ label: 'Chest', value: 90, unit: 'cm' }],
      },
      {
        sizeLabel: 'M',
        rows: [{ label: 'Chest', value: 100, unit: 'cm' }],
      },
      {
        sizeLabel: 'L',
        rows: [{ label: 'Chest', value: 110, unit: 'cm' }],
      },
    ];

    const result = rawToStructured(raw);

    expect(result).toHaveLength(3);
    expect(result[0].sizeLabel).toBe('S');
    expect(result[1].sizeLabel).toBe('M');
    expect(result[2].sizeLabel).toBe('L');
  });
});
