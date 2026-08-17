/**
 * Evaluation card component rendering the full FitEvaluation result.
 *
 * Displays:
 * - Recommended size (display/28px, accent blue)
 * - Fit score bar (full-width, 8px height)
 * - Per-measurement indicators with status colors
 * - Warnings list
 * - Confidence badge (top-right)
 *
 * Per 03-UI-SPEC.md "Evaluation card" section.
 */
import type { FitEvaluation, MeasurementEvaluation } from '@fit/types';

interface EvaluationCardProps {
  evaluation: FitEvaluation;
}

/**
 * Returns the color for a measurement evaluation status.
 */
function getStatusColor(status: MeasurementEvaluation['status']): string {
  switch (status) {
    case 'match':
      return '#16a34a'; // green
    case 'close':
      return '#d97706'; // amber
    case 'miss':
      return '#dc2626'; // red
    case 'unavailable':
      return '#9ca3af'; // muted gray
    default:
      return '#9ca3af';
  }
}

/**
 * Returns the label for a measurement evaluation status.
 */
function getStatusLabel(status: MeasurementEvaluation['status']): string {
  switch (status) {
    case 'match':
      return 'Match';
    case 'close':
      return 'Close';
    case 'miss':
      return 'Miss';
    case 'unavailable':
      return 'Unavailable';
    default:
      return status;
  }
}

/**
 * Returns the color and label for the confidence badge.
 */
function getConfidenceStyle(confidence: FitEvaluation['confidence']): {
  color: string;
  bg: string;
  label: string;
} {
  switch (confidence) {
    case 'high':
      return { color: '#16a34a', bg: '#dcfce7', label: 'High confidence' };
    case 'medium':
      return { color: '#d97706', bg: '#fef3c7', label: 'Medium confidence' };
    case 'low':
      return { color: '#dc2626', bg: '#fee2e2', label: 'Low confidence' };
    case 'insufficient':
      return { color: '#9ca3af', bg: '#f3f4f6', label: 'Insufficient data' };
    default:
      return { color: '#9ca3af', bg: '#f3f4f6', label: confidence };
  }
}

export default function EvaluationCard({ evaluation }: EvaluationCardProps) {
  const confidenceStyle = getConfidenceStyle(evaluation.confidence);

  return (
    <div
      style={{
        position: 'relative',
        backgroundColor: '#f1f3f5',
        borderRadius: '12px',
        padding: '16px',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Confidence badge — top-right */}
      <span
        style={{
          position: 'absolute',
          top: '12px',
          right: '12px',
          fontSize: '12px',
          fontWeight: 500,
          color: confidenceStyle.color,
          backgroundColor: confidenceStyle.bg,
          padding: '2px 8px',
          borderRadius: '9999px',
        }}
      >
        {confidenceStyle.label}
      </span>

      {/* Recommended size */}
      <div style={{ marginBottom: '12px', paddingRight: '100px' }}>
        {evaluation.recommendedSize ? (
          <div
            style={{
              fontSize: '28px',
              fontWeight: 600,
              color: '#2563eb',
              lineHeight: 1.2,
            }}
          >
            {evaluation.recommendedSize}
          </div>
        ) : (
          <div
            style={{
              fontSize: '28px',
              fontWeight: 600,
              color: '#9ca3af',
              lineHeight: 1.2,
            }}
          >
            No recommendation
          </div>
        )}
      </div>

      {/* Fit score bar */}
      {evaluation.score !== undefined && (
        <div style={{ marginBottom: '16px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '12px',
              color: '#6b7280',
              marginBottom: '4px',
            }}
          >
            <span>Fit Score</span>
            <span>{Math.round(evaluation.score)}%</span>
          </div>
          <div
            style={{
              width: '100%',
              height: '8px',
              backgroundColor: '#e5e7eb',
              borderRadius: '4px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${evaluation.score}%`,
                height: '100%',
                backgroundColor: '#2563eb',
                borderRadius: '4px',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>
      )}

      {/* Per-measurement indicators */}
      {evaluation.measurements.length > 0 && (
        <div style={{ marginBottom: '12px' }}>
          <div
            style={{
              fontSize: '14px',
              fontWeight: 500,
              color: '#374151',
              marginBottom: '8px',
            }}
          >
            Measurements
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {evaluation.measurements.map((m, i) => (
              <div
                key={`${m.type}-${i}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '14px',
                  padding: '4px 0',
                }}
              >
                <span style={{ color: '#374151', textTransform: 'capitalize' }}>
                  {m.type}
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 500,
                    color: getStatusColor(m.status),
                    backgroundColor: `${getStatusColor(m.status)}15`,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                  }}
                >
                  {getStatusLabel(m.status)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Warnings list */}
      {evaluation.warnings.length > 0 && (
        <div
          style={{
            maxHeight: '120px',
            overflowY: evaluation.warnings.length > 4 ? 'auto' : 'visible',
          }}
        >
          <div
            style={{
              fontSize: '14px',
              fontWeight: 500,
              color: '#374151',
              marginBottom: '4px',
            }}
          >
            Warnings
          </div>
          <ul style={{ margin: 0, padding: '0 0 0 16px', listStyle: 'disc' }}>
            {evaluation.warnings.map((warning, i) => (
              <li
                key={i}
                style={{
                  fontSize: '14px',
                  color: '#6b7280',
                  lineHeight: 1.5,
                  marginBottom: '2px',
                }}
              >
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Engine version */}
      <div
        style={{
          marginTop: '12px',
          fontSize: '11px',
          color: '#9ca3af',
        }}
      >
        Engine v{evaluation.engineVersion}
      </div>
    </div>
  );
}
