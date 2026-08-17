/**
 * Unit tests for fixture DOM extraction.
 *
 * Uses jsdom environment to create a mock DOM with a size chart table,
 * then verifies extractProductFromFixture() returns correct data.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { extractProductFromFixture } from './extract';

describe('extractProductFromFixture', () => {
  beforeEach(() => {
    // Reset the DOM before each test
    document.body.innerHTML = '';
  });

  it('extracts title from h1', () => {
    document.body.innerHTML = `
      <h1>Test Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.title).toBe('Test Shirt');
  });

  it('extracts URL from window.location', () => {
    document.body.innerHTML = `
      <h1>Test</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody><tr><td>M</td><td>40"</td></tr></tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.url).toBe('http://localhost:3000/');
  });

  it('parses size chart table with single values', () => {
    document.body.innerHTML = `
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38"</td><td>28"</td></tr>
          <tr><td>M</td><td>40"</td><td>29"</td></tr>
        </tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.sizes).toHaveLength(2);
    expect(result.sizes[0].sizeLabel).toBe('S');
    expect(result.sizes[0].rows).toHaveLength(2);
    expect(result.sizes[0].rows[0]).toEqual({
      label: 'Chest',
      rawLabel: 'Chest',
      rawValue: '38"',
      value: 38,
      unit: 'in',
    });
    expect(result.sizes[0].rows[1]).toEqual({
      label: 'Length',
      rawLabel: 'Length',
      rawValue: '28"',
      value: 28,
      unit: 'in',
    });
  });

  it('parses size chart table with range values', () => {
    document.body.innerHTML = `
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody>
          <tr><td>M</td><td>40-42"</td></tr>
        </tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.sizes[0].rows[0]).toEqual({
      label: 'Chest',
      rawLabel: 'Chest',
      rawValue: '40-42"',
      min: 40,
      max: 42,
      unit: 'in',
    });
  });

  it('detects cm units when no inch markers present', () => {
    document.body.innerHTML = `
      <h1>Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th></tr></thead>
        <tbody>
          <tr><td>M</td><td>100</td></tr>
        </tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.sizes[0].rows[0].unit).toBe('cm');
  });

  it('throws when no size chart table found', () => {
    document.body.innerHTML = '<h1>No Chart</h1>';

    expect(() => extractProductFromFixture()).toThrow('No size chart found on page');
  });

  it('parses multiple sizes with multiple measurements', () => {
    document.body.innerHTML = `
      <h1>Classic Fit Cotton Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th><th>Sleeve</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38-40"</td><td>28"</td><td>17"</td><td>24"</td></tr>
          <tr><td>M</td><td>40-42"</td><td>29"</td><td>18"</td><td>25"</td></tr>
          <tr><td>L</td><td>42-44"</td><td>30"</td><td>19"</td><td>25.5"</td></tr>
          <tr><td>XL</td><td>44-47"</td><td>30.5"</td><td>18"</td><td>25.5"</td></tr>
        </tbody>
      </table>
    `;

    const result = extractProductFromFixture();
    expect(result.title).toBe('Classic Fit Cotton Shirt');
    expect(result.sizes).toHaveLength(4);
    expect(result.sizes.map((s) => s.sizeLabel)).toEqual(['S', 'M', 'L', 'XL']);

    // Check S size has 4 measurements
    expect(result.sizes[0].rows).toHaveLength(4);
    expect(result.sizes[0].rows[0].label).toBe('Chest');
    expect(result.sizes[0].rows[0].min).toBe(38);
    expect(result.sizes[0].rows[0].max).toBe(40);

    // Check XL size
    expect(result.sizes[3].sizeLabel).toBe('XL');
    expect(result.sizes[3].rows[0].min).toBe(44);
    expect(result.sizes[3].rows[0].max).toBe(47);
  });
});
