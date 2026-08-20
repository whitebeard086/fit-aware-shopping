/**
 * Unit tests for the content-script PageContext wrapper.
 *
 * The wrapper builds a PageContext over the live `document`; the actual
 * extraction logic lives in `packages/extraction` (FixtureAdapter /
 * TemuAdapter). These tests assert the wrapper delegates correctly by
 * driving the FixtureAdapter end-to-end against a jsdom DOM.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createPageContext } from './extract';
import { createRegistry, FixtureAdapter } from '@fit/extraction';

describe('createPageContext', () => {
  beforeEach(() => {
    // Reset the DOM before each test
    document.body.innerHTML = '';
  });

  it('reports the current page URL', () => {
    const context = createPageContext();
    expect(context.url).toBe(window.location.href);
  });

  it('querySelector returns matching elements or null', () => {
    document.body.innerHTML = '<h1>Test Shirt</h1>';
    const context = createPageContext();
    const h1 = context.querySelector<HTMLElement>('h1');
    expect(h1?.textContent).toBe('Test Shirt');
    expect(context.querySelector('p')).toBeNull();
  });

  it('querySelectorAll returns an array of matching elements', () => {
    document.body.innerHTML = '<div class="a"></div><div class="a"></div>';
    const context = createPageContext();
    expect(context.querySelectorAll<HTMLElement>('.a')).toHaveLength(2);
  });

  it('click dispatches a click on the element', () => {
    let clicked = 0;
    const button = document.createElement('button');
    button.addEventListener('click', () => {
      clicked += 1;
    });
    document.body.appendChild(button);

    const context = createPageContext();
    context.click(button);
    expect(clicked).toBe(1);
  });

  it('drives the FixtureAdapter end-to-end (registry dispatch parity)', async () => {
    document.body.innerHTML = `
      <h1>Classic Fit Cotton Shirt</h1>
      <table id="size-chart">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th></tr></thead>
        <tbody>
          <tr><td>S</td><td>38"</td><td>28"</td></tr>
          <tr><td>M</td><td>40"</td><td>29"</td></tr>
        </tbody>
      </table>
    `;

    const registry = createRegistry();
    registry.register(new FixtureAdapter());

    // Simulate the content script URL for a fixture product page.
    Object.defineProperty(window, 'location', {
      value: { href: 'http://localhost:8080/product/1' },
      writable: true,
    });

    expect(registry.canHandle(window.location.href)).toBe(true);

    const adapter = registry.resolve(window.location.href);
    expect(adapter).not.toBeNull();
    if (!adapter) {
      throw new Error('Expected FixtureAdapter to resolve for the fixture URL');
    }

    const raw = await adapter.extractProduct(createPageContext());
    expect(raw.marketplace).toBe('fixture');
    expect(raw.title).toBe('Classic Fit Cotton Shirt');
    expect(raw.url).toBe('http://localhost:8080/product/1');
    expect(raw.extractionMethod).toBe('dom');
    expect(raw.rawSizeChart).toContain('S: Chest 38", Length 28"');
    expect(raw.rawSizeChart).toContain('M: Chest 40", Length 29"');
    expect(raw.rawAttributes).toEqual({
      sizeChartTable: {
        headers: ['Size', 'Chest', 'Length'],
        rows: [
          ['S', '38"', '28"'],
          ['M', '40"', '29"'],
        ],
      },
    });
  });
});