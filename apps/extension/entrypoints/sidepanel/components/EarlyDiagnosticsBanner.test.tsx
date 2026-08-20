/**
 * Unit tests for the EarlyDiagnosticsBanner component (04-UI-SPEC.md Q5, D-14).
 *
 * Amber banner rendered for dropped rows: summary with singular/plural copy
 * ("1 size rejected" vs "n sizes rejected") plus expandable details.
 * Uses react-dom/server renderToStaticMarkup so no testing-library
 * dependency is needed.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import EarlyDiagnosticsBanner from './EarlyDiagnosticsBanner';

describe('EarlyDiagnosticsBanner', () => {
  it('renders singular copy for one dropped row', () => {
    const html = renderToStaticMarkup(
      <EarlyDiagnosticsBanner
        diagnostics={[{ code: 'UNKNOWN_LABEL', severity: 'error', message: 'Unparseable row' }]}
      />,
    );
    expect(html).toContain('1 size rejected — unparseable value');
    expect(html).not.toContain('sizes rejected');
  });

  it('renders plural copy for multiple dropped rows', () => {
    const html = renderToStaticMarkup(
      <EarlyDiagnosticsBanner
        diagnostics={[
          { code: 'UNKNOWN_LABEL', severity: 'error', message: 'Row 1' },
          { code: 'UNKNOWN_LABEL', severity: 'error', message: 'Row 2' },
        ]}
      />,
    );
    expect(html).toContain('2 sizes rejected — unparseable values');
    expect(html).not.toContain('1 size rejected');
  });

  it('uses amber colors reserved for the banner only', () => {
    const html = renderToStaticMarkup(
      <EarlyDiagnosticsBanner
        diagnostics={[{ code: 'UNKNOWN_LABEL', severity: 'error', message: 'Unparseable row' }]}
      />,
    );
    expect(html).toContain('#fef3c7');
    expect(html).toContain('#d97706');
  });

  it('renders expandable details with each diagnostic message', () => {
    const html = renderToStaticMarkup(
      <EarlyDiagnosticsBanner
        diagnostics={[
          { code: 'UNKNOWN_LABEL', severity: 'error', message: 'Unparseable row' },
        ]}
      />,
    );
    expect(html).toContain('<details');
    expect(html).toContain('View details');
    expect(html).toContain('Unparseable row');
  });

  it('renders nothing when no diagnostics are provided (no banner)', () => {
    const html = renderToStaticMarkup(<EarlyDiagnosticsBanner diagnostics={[]} />);
    expect(html).toBe('');
  });
});