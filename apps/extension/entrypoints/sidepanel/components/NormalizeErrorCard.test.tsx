/**
 * Unit tests for the NormalizeErrorCard component (debug session
 * normalize-422-live-temu user request: manual normalize retry with exact
 * outgoing-payload logging).
 *
 * Mirrors the InsufficientDataCard test style — renderToStaticMarkup for
 * markup assertions plus a real click via createRoot/act.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import NormalizeErrorCard from './NormalizeErrorCard';

describe('NormalizeErrorCard', () => {
  it('renders the failure heading with the API error code', () => {
    const html = renderToStaticMarkup(
      <NormalizeErrorCard
        error={{ code: 'VALIDATION_FAILED', message: 'title must be shorter than or equal to 256 characters' }}
        onRetry={() => undefined}
      />,
    );
    expect(html).toContain('Could not prepare the size chart');
    expect(html).toContain('VALIDATION_FAILED');
  });

  it('renders the API error message detail', () => {
    const html = renderToStaticMarkup(
      <NormalizeErrorCard
        error={{ code: 'VALIDATION_FAILED', message: 'title must be shorter than or equal to 256 characters' }}
        onRetry={() => undefined}
      />,
    );
    expect(html).toContain('title must be shorter than or equal to 256 characters');
  });

  it('omits code/message gracefully when error details are unknown', () => {
    const html = renderToStaticMarkup(
      <NormalizeErrorCard error={null} onRetry={() => undefined} />,
    );
    expect(html).toContain('Could not prepare the size chart.');
    expect(html).not.toContain('undefined');
  });

  it('renders a "Retry normalize" action (manual retry with payload logging)', () => {
    const html = renderToStaticMarkup(
      <NormalizeErrorCard error={null} onRetry={() => undefined} />,
    );
    expect(html).toContain('Retry normalize');
  });

  it('invokes onRetry when the retry button is clicked', async () => {
    let clicked = false;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<NormalizeErrorCard error={null} onRetry={() => (clicked = true)} />);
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
