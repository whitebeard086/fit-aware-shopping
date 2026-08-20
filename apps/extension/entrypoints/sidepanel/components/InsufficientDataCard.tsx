/**
 * InsufficientDataCard — gray informational card rendered when the normalize
 * endpoint returns `fail: true` (chart-hard: zero usable sizes, D-03).
 *
 * Per 04-UI-SPEC.md Q5: this is an informational outcome, NOT an error — the
 * card uses only gray/neutral colors and never red/amber/blue backgrounds.
 * Expands to show the normalize diagnostics for transparency.
 */
import type { Diagnostic } from '@fit/measurements';

interface InsufficientDataCardProps {
  diagnostics: Diagnostic[];
  onRecheck: () => void;
}

export default function InsufficientDataCard({
  diagnostics,
  onRecheck,
}: InsufficientDataCardProps) {
  return (
    <div
      style={{
        backgroundColor: '#f1f3f5',
        borderRadius: '12px',
        padding: '16px',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      <div style={{ fontSize: '16px', fontWeight: 600, color: '#374151', marginBottom: '8px' }}>
        No size chart found
      </div>
      <p
        style={{
          fontSize: '14px',
          color: '#6b7280',
          margin: '0 0 12px 0',
          lineHeight: 1.5,
          wordBreak: 'break-word',
        }}
      >
        This product&rsquo;s size chart could not be extracted. A size chart is required to
        estimate fit. Re-check the page or try a different product.
      </p>

      {diagnostics.length > 0 && (
        <details style={{ marginBottom: '12px' }}>
          <summary
            style={{
              fontSize: '14px',
              color: '#374151',
              cursor: 'pointer',
              userSelect: 'none',
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            Diagnostics
          </summary>
          <div
            style={{
              maxHeight: '160px',
              overflowY: 'auto',
              paddingLeft: '16px',
            }}
          >
            <ul style={{ margin: '4px 0 0 0', padding: '0 0 0 16px', listStyle: 'disc' }}>
              {diagnostics.map((diagnostic, i) => (
                <li
                  key={`${diagnostic.code}-${i}`}
                  style={{ fontSize: '14px', color: '#6b7280', lineHeight: 1.5, wordBreak: 'break-word' }}
                >
                  {diagnostic.message || diagnostic.code}
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}

      <button
        type="button"
        onClick={onRecheck}
        style={{
          minHeight: '44px',
          padding: '8px 16px',
          fontSize: '14px',
          fontWeight: 500,
          color: '#2563eb',
          backgroundColor: '#ffffff',
          border: '1px solid #2563eb',
          borderRadius: '8px',
          cursor: 'pointer',
        }}
      >
        Re-check page
      </button>
    </div>
  );
}