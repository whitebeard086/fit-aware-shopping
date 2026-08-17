/**
 * Options page for the Check My Fit extension.
 *
 * Allows configuring the API base URL via chrome.storage.local.
 * Default value: http://localhost:3000.
 *
 * Plan 03 will create a shared lib/storage.ts helper; for now
 * this page uses chrome.storage.local directly with key 'apiBaseUrl'.
 */
import { useState, useEffect } from 'react';

const DEFAULT_API_URL = 'http://localhost:3000';
const STORAGE_KEY = 'apiBaseUrl';

export default function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_URL);
  const [saved, setSaved] = useState(false);

  // Load saved value on mount
  useEffect(() => {
    chrome.storage.local.get(STORAGE_KEY, (result) => {
      if (result[STORAGE_KEY]) {
        setApiBaseUrl(result[STORAGE_KEY]);
      }
    });
  }, []);

  const handleSave = () => {
    chrome.storage.local.set({ [STORAGE_KEY]: apiBaseUrl }, () => {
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
          onChange={(e) => setApiBaseUrl(e.target.value)}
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
    </div>
  );
}
