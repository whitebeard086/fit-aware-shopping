/**
 * Auth toggle component for the extension side panel.
 *
 * Renders either:
 * (a) If anonymous: a "Sign In" link that toggles a login/register form
 * (b) If signed in: the user's email and a "Sign Out" button
 *
 * Login/register use @tanstack/react-query useMutation for API calls.
 * On success, tokens are stored via setTokens() and auth state is refreshed.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ApiError as ApiErrorType } from '@fit/api-client';
import { setTokens } from '../../../lib/storage';

interface AuthToggleProps {
  /** The API client with transparent refresh. */
  apiClient: ReturnType<typeof import('@fit/api-client').createApiClient>;
  /** Called after successful login/register to update auth state. */
  onAuthChange: () => void;
  /** Called after sign-out to clear auth state. */
  onSignOut: () => void;
  /** Whether the user is currently signed in. */
  isAuthenticated: boolean;
  /** The user's email if signed in. */
  email: string | null;
}

type AuthMode = 'login' | 'register';

export default function AuthToggle({
  apiClient,
  onAuthChange,
  onSignOut,
  isAuthenticated,
  email,
}: AuthToggleProps) {
  const [showForm, setShowForm] = useState(false);
  const [mode, setMode] = useState<AuthMode>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      return apiClient.login(email, password);
    },
    onSuccess: async (data) => {
      // Store tokens in chrome.storage.session so auth state persists
      await setTokens(data.accessToken, data.refreshToken);
      setError(null);
      setShowForm(false);
      setEmailInput('');
      setPasswordInput('');
      onAuthChange();
    },
    onError: (err: ApiErrorType) => {
      if (err.code === 'INVALID_CREDENTIALS') {
        setError('Invalid email or password. Please try again.');
      } else {
        setError('Something went wrong. Please check your connection and try again.');
      }
    },
  });

  const registerMutation = useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      return apiClient.register(email, password);
    },
    onSuccess: async (data) => {
      // Store tokens in chrome.storage.session so auth state persists
      await setTokens(data.accessToken, data.refreshToken);
      setError(null);
      setShowForm(false);
      setEmailInput('');
      setPasswordInput('');
      onAuthChange();
    },
    onError: (err: ApiErrorType) => {
      if (err.code === 'EMAIL_TAKEN') {
        setError('An account with this email already exists.');
      } else {
        setError('Something went wrong. Please check your connection and try again.');
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'login') {
      loginMutation.mutate({ email: emailInput, password: passwordInput });
    } else {
      registerMutation.mutate({ email: emailInput, password: passwordInput });
    }
  };

  const handleSignOut = () => {
    onSignOut();
  };

  const isPending = loginMutation.isPending || registerMutation.isPending;

  // Signed in state: show email + sign out
  if (isAuthenticated && email) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span
          style={{
            fontSize: '12px',
            color: '#374151',
            maxWidth: '120px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={email}
        >
          {email}
        </span>
        <button
          onClick={handleSignOut}
          style={{
            fontSize: '12px',
            color: '#6b7280',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            textDecoration: 'underline',
            padding: 0,
          }}
        >
          Sign Out
        </button>
      </div>
    );
  }

  // Anonymous state: show sign-in link or form
  if (!showForm) {
    return (
      <button
        onClick={() => setShowForm(true)}
        style={{
          fontSize: '12px',
          color: '#2563eb',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        Sign In
      </button>
    );
  }

  // Auth form (login or register)
  return (
    <div
      style={{
        backgroundColor: '#f1f3f5',
        borderRadius: '8px',
        padding: '12px',
        marginTop: '8px',
      }}
    >
      {/* Tab toggle */}
      <div
        style={{
          display: 'flex',
          gap: '0',
          marginBottom: '12px',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <button
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          style={{
            flex: 1,
            padding: '8px',
            fontSize: '14px',
            fontWeight: mode === 'login' ? 600 : 400,
            color: mode === 'login' ? '#2563eb' : '#6b7280',
            background: 'none',
            border: 'none',
            borderBottom: mode === 'login' ? '2px solid #2563eb' : '2px solid transparent',
            cursor: 'pointer',
          }}
        >
          Login
        </button>
        <button
          onClick={() => {
            setMode('register');
            setError(null);
          }}
          style={{
            flex: 1,
            padding: '8px',
            fontSize: '14px',
            fontWeight: mode === 'register' ? 600 : 400,
            color: mode === 'register' ? '#2563eb' : '#6b7280',
            background: 'none',
            border: 'none',
            borderBottom: mode === 'register' ? '2px solid #2563eb' : '2px solid transparent',
            cursor: 'pointer',
          }}
        >
          Register
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '8px' }}>
          <input
            type="email"
            placeholder="Email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '8px 12px',
              fontSize: '14px',
              border: '1px solid #d1d5db',
              borderRadius: '6px',
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div style={{ marginBottom: '12px' }}>
          <input
            type="password"
            placeholder="Password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '8px 12px',
              fontSize: '14px',
              border: '1px solid #d1d5db',
              borderRadius: '6px',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {error && (
          <div
            style={{
              padding: '8px',
              backgroundColor: '#fee2e2',
              borderRadius: '6px',
              color: '#991b1b',
              fontSize: '13px',
              marginBottom: '8px',
            }}
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={isPending}
          style={{
            width: '100%',
            padding: '8px',
            fontSize: '14px',
            fontWeight: 500,
            color: 'white',
            backgroundColor: isPending ? '#93c5fd' : '#2563eb',
            border: 'none',
            borderRadius: '6px',
            cursor: isPending ? 'not-allowed' : 'pointer',
          }}
        >
          {isPending
            ? mode === 'login'
              ? 'Signing in\u2026'
              : 'Creating account\u2026'
            : mode === 'login'
              ? 'Login'
              : 'Register'}
        </button>
      </form>

      <button
        onClick={() => {
          setShowForm(false);
          setError(null);
        }}
        style={{
          display: 'block',
          width: '100%',
          marginTop: '8px',
          fontSize: '12px',
          color: '#6b7280',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'center',
        }}
      >
        Cancel
      </button>
    </div>
  );
}
