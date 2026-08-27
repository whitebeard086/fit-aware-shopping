/**
 * NormalizeErrorCard — red error card rendered when POST
 * /v1/extraction/normalize fails at the transport/DTO layer (non-2xx,
 * e.g. 422 VALIDATION_FAILED).
 *
 * Shows the API's error code/message (previously swallowed by a bare catch)
 * and a manual "Retry normalize" action that logs the EXACT outgoing request
 * payload to the console before re-sending, so rejected bodies become
 * inspectable (user request: debug session normalize-422-live-temu).
 */
export interface NormalizeError {
  code?: string;
  message?: string;
}

interface NormalizeErrorCardProps {
  error: NormalizeError | null;
  onRetry: () => void;
}

export default function NormalizeErrorCard({ error, onRetry }: NormalizeErrorCardProps) {
  return (
    <div
      style={{
        padding: '12px',
        backgroundColor: '#fee2e2',
        borderRadius: '8px',
        color: '#991b1b',
        fontSize: '14px',
      }}
    >
      <p style={{ margin: '0 0 4px 0', fontWeight: 500 }}>
        Could not prepare the size chart{error?.code ? ` (${error.code})` : ''}.
      </p>
      {error?.message && (
        <p style={{ margin: '0 0 8px 0', fontSize: '12px', wordBreak: 'break-word' }}>
          {error.message}
        </p>
      )}
      <button
        type="button"
        onClick={onRetry}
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
        Retry normalize
      </button>
    </div>
  );
}
