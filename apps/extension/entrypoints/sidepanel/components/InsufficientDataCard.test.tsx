/**
 * Unit tests for the InsufficientDataCard component (04-UI-SPEC.md Q5).
 *
 * The card renders on normalize `fail: true`: gray informational card with
 * "No size chart found", expandable diagnostics, and a "Re-check page"
 * action. Uses react-dom/server renderToStaticMarkup so no testing-library
 * dependency is needed.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import InsufficientDataCard from './InsufficientDataCard';

const noop = () => undefined;

describe('InsufficientDataCard', () => {
  const diagnostics = [
    { code: 'UNKNOWN_LABEL', severity: 'error' as const, message: 'Unparseable row' },
    { code: 'MISSING_UNIT', severity: 'error' as const, message: 'Missing unit' },
  ];

  it('renders the "No size chart found" heading', () => {
    const html = renderToStaticMarkup(
      <InsufficientDataCard diagnostics={diagnostics} onRecheck={noop} />,
    );
    expect(html).toContain('No size chart found');
  });

  it('renders the explanatory body copy', () => {
    const html = renderToStaticMarkup(
      <InsufficientDataCard diagnostics={diagnostics} onRecheck={noop} />,
    );
    expect(html).toContain('This product');
    expect(html).toContain('A size chart is required');
  });

  it('renders expandable diagnostics with each message', () => {
    const html = renderToStaticMarkup(
      <InsufficientDataCard diagnostics={diagnostics} onRecheck={noop} />,
    );
    expect(html).toContain('<details');
    expect(html).toContain('Diagnostics');
    expect(html).toContain('Unparseable row');
    expect(html).toContain('Missing unit');
  });

  it('uses gray informational card colors (never red/amber backgrounds)', () => {
    const html = renderToStaticMarkup(
      <InsufficientDataCard diagnostics={diagnostics} onRecheck={noop} />,
    );
    expect(html).toContain('Re-check page');
    // Gray informational card background only â€” no red or amber backgrounds.
    expect(html).toContain('#f1f3f5');
    expect(html).not.toContain('#fee2e2');
    expect(html).not.toContain('#fef3c7');
  });

  it('invokes onRecheck when the button is clicked', async () => {
    let clicked = false;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <InsufficientDataCard
          diagnostics={diagnostics}
          onRecheck={() => {
            clicked = true;
          }}
        />,
      );
    });
    const button = container.querySelector('button') as HTMLButtonElement;
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(clicked).toBe(true);
    root.unmount();
    container.remove();
  });
});
