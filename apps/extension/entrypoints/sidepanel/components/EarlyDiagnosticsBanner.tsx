/**
 * EarlyDiagnosticsBanner — amber banner rendered when the normalize response
 * has error-severity diagnostics (dropped rows: some sizes rejected, others
 * usable — D-14).
 *
 * Per 04-UI-SPEC.md Q5: rendered between the Check My Fit button and the
 * result area; Check My Fit stays ENABLED (usable normalized sizes exist).
 * Amber (#fef3c7 bg / #d97706 text) is reserved for this banner and "close"
 * measurement badges only.
 */
import type { Diagnostic } from '@fit/measurements';

interface EarlyDiagnosticsBannerProps {
  diagnostics: Diagnostic[];
}

/** Warning glyph (SVG triangle, no external icon dependency). */
function WarningGlyph() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

export default function EarlyDiagnosticsBanner({ diagnostics }: EarlyDiagnosticsBannerProps) {
  const count = diagnostics.length;

  // Zero dropped rows → no banner (the panel renders a clean result area).
  if (count === 0) return null;

  return (
    <div
      style={{
        backgroundColor: '#fef3c7',
        color: '#d97706',
        padding: '16px',
        borderRadius: '8px',
        marginBottom: '16px',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '14px',
          fontWeight: 600,
        }}
      >
        <WarningGlyph />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {count === 1
            ? '1 size rejected — unparseable value'
            : `${count} sizes rejected — unparseable values`}
        </span>
      </div>

      <details style={{ marginTop: '8px' }}>
        <summary
          style={{
            fontSize: '14px',
            fontWeight: 400,
            cursor: 'pointer',
            userSelect: 'none',
            minHeight: '44px',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          View details
        </summary>
        <div style={{ maxHeight: '160px', overflowY: 'auto' }}>
          <ul style={{ margin: '0 0 0 24px', padding: '0 0 0 16px', listStyle: 'disc' }}>
            {diagnostics.map((diagnostic, i) => (
              <li
                key={`${diagnostic.code}-${i}`}
                style={{
                  fontSize: '14px',
                  lineHeight: 1.5,
                  color: '#d97706',
                  wordBreak: 'break-word',
                }}
              >
                {diagnostic.message || diagnostic.code}
              </li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}