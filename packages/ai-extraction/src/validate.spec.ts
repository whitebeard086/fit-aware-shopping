import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate as cvValidate } from 'class-validator';
import {
  validateVisionPayload,
  VisionChartDto,
  SizeRowDto,
  MeasurementRowDto,
} from './validate.js';

const goldenValid = JSON.stringify({
  chartUnit: 'cm',
  sizes: [{ sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45-47' }] }],
});

describe('validateVisionPayload (R009 double-validation layer 2)', () => {
  it('(a) well-formed payload passes with rows matching the input', async () => {
    const r = await validateVisionPayload(goldenValid);
    expect(r.ok).toBe(true);
    expect(r.errors).toHaveLength(0);
    expect(r.rows).toHaveLength(1);
    expect(r.rows![0]!.sizeLabel).toBe('M');
    expect(r.rows![0]!.rows[0]!.rawValue).toBe('45-47');
    expect(r.chartUnit).toBe('cm');
  });

  it('(b) an unknown key is rejected by forbidNonWhitelisted', async () => {
    const payload = JSON.stringify({
      chartUnit: 'cm',
      sizes: [
        { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '45', bogus: 'x' }] },
      ],
    });
    const r = await validateVisionPayload(payload);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('(c) an out-of-range numeric (value: 9999) is rejected (Min/Max 1-500)', async () => {
    const payload = JSON.stringify({
      sizes: [
        { sizeLabel: 'M', rows: [{ label: 'chest', rawValue: 'x', value: 9999 }] },
      ],
    });
    const r = await validateVisionPayload(payload);
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/value|Max|9999/i);
  });

  it('(d) empty sizes is rejected (ArrayMinSize(1))', async () => {
    const payload = JSON.stringify({ sizes: [] });
    const r = await validateVisionPayload(payload);
    expect(r.ok).toBe(false);
  });

  it('(e) malformed JSON returns ok:false with a machine-readable error', async () => {
    const r = await validateVisionPayload('not json at all');
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('direct DTO check: forbidNonWhitelisted rejects unknown keys (class-validator)', async () => {
    const dto = plainToInstance(VisionChartDto, {
      sizes: [{ sizeLabel: 'M', rows: [{ label: 'chest', rawValue: '1', bogus: 1 }] }],
    });
    const errors = await cvValidate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('direct DTO check: out-of-range number rejected on MeasurementRowDto', async () => {
    const dto = plainToInstance(MeasurementRowDto, {
      label: 'chest',
      rawValue: 'x',
      value: 9999,
    });
    const errors = await cvValidate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('exposes the DTO classes for external validation', () => {
    expect(typeof SizeRowDto).toBe('function');
    expect(typeof MeasurementRowDto).toBe('function');
    expect(typeof VisionChartDto).toBe('function');
  });
});
