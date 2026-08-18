/**
 * Options page for the Check My Fit extension.
 *
 * Allows configuring the API base URL via the shared storage helper
 * (lib/storage.ts). Default value: http://localhost:3000.
 */
import { useState, useEffect } from 'react';
import { getApiBaseUrl, setApiBaseUrl } from '../../lib/storage';

const DEFAULT_API_URL = 'http://localhost:3000';

export default function App() {
  const [apiBaseUrl, setApiBaseUrlState] = useState(DEFAULT_API_URL);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load saved value on mount
  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setApiBaseUrlState(url);
    });
  }, []);

  const handleSave = () => {
    setError(null);
    try {
      new URL(apiBaseUrl);
    } catch {
      setError('Please enter a valid URL');
      return;
    }
    setApiBaseUrl(apiBaseUrl).then(() => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  };

  return (
    <div style={{ padding: '24px', fontFamily: 'system-ui, sans-serif', maxWidth: '400px' }}>
      <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '16px' }}>
        Check My Fit Settings
      </h1>

      <div style={{ marginBottom: '16px' }}>
        <label
          htmlFor="apiBaseUrl"
          style={{ display: 'block', fontSize: '14px', fontWeight: 500, marginBottom: '4px' }}
        >
          API Base URL
        </label>
        <input
          id="apiBaseUrl"
          type="text"
          value={apiBaseUrl}
          onChange={(e) => setApiBaseUrlState(e.target.value)}
          style={{
            width: '100%',
            padding: '8px 12px',
            fontSize: '14px',
            border: '1px solid #d1d5db',
            borderRadius: '6px',
            boxSizing: 'border-box',
          }}
        />
        <p style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>
          The URL of the Fit API server. Default: {DEFAULT_API_URL}
        </p>
      </div>

      <button
        onClick={handleSave}
        style={{
          padding: '8px 16px',
          fontSize: '14px',
          fontWeight: 500,
          color: 'white',
          backgroundColor: '#2563eb',
          border: 'none',
          borderRadius: '6px',
          cursor: 'pointer',
        }}
      >
        Save
      </button>

      {saved && (
        <p style={{ fontSize: '14px', color: '#16a34a', marginTop: '8px' }}>
          Saved successfully!
        </p>
      )}

      {error && (
        <p style={{ fontSize: '14px', color: '#dc2626', marginTop: '8px' }}>
          {error}
        </p>
      )}
    </div>
  );
}
