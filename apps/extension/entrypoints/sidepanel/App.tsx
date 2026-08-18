/**
 * Side panel React app for the Check My Fit extension.
 *
 * Data flow: side panel → background (GET_PRODUCT_DATA) → returns product data
 * extracted by the content script. The side panel NEVER accesses the page DOM directly.
 *
 * On "Check My Fit" click, calls createApiClient().evaluate() with the product data.
 * The api-client converts RawSizeRow[] to StructuredSizeRow[] internally.
 *
 * Auth: On mount, checks for existing tokens in chrome.storage.session.
 * If signed in, the api-client sends Bearer tokens. On 401, transparently
 * refreshes via background service worker and retries the original request.
 * Anonymous evaluation (no token) continues to work unchanged.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { createApiClient, ApiError } from '@fit/api-client';
import type { FitEvaluation } from '@fit/types';
import type { RawSizeRow } from '@fit/measurements';
import { sendMessage } from '../../lib/messaging';
import {
  getAccessToken,
  getRefreshToken,
  setTokens,
  clearTokens,
  getApiBaseUrl,
} from '../../lib/storage';
import EvaluationCard from './components/EvaluationCard';
import AuthToggle from './components/AuthToggle';
import ProfileForm from './components/ProfileForm';
import ProfileSelector from './components/ProfileSelector';

interface ProductData {
  title: string;
  url: string;
  sizes: RawSizeRow[];
}

const queryClient = new QueryClient();

/**
 * Module-level flag to prevent concurrent token refresh attempts.
 * When multiple API calls fail with 401 simultaneously, only one refresh
 * should be in-flight at a time.
 */
let isRefreshing = false;

/**
 * Attempts to refresh the token via the background service worker.
 * Returns true if refresh succeeded, false otherwise.
 * Uses the isRefreshing flag to prevent concurrent refresh attempts.
 */
async function tryRefreshTokens(): Promise<boolean> {
  if (isRefreshing) return false;
  isRefreshing = true;

  try {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      return false;
    }

    const result = await sendMessage('refreshToken', { refreshToken });
    await setTokens(result.accessToken, result.refreshToken);
    return true;
  } catch {
    // Refresh failed — clear tokens
    await clearTokens();
    return false;
  } finally {
    isRefreshing = false;
  }
}

/**
 * Creates an API client configured with the current base URL and access token.
 */
async function createRefreshingApiClient() {
  const baseUrl = await getApiBaseUrl();

  return createApiClient({
    baseUrl,
    getAccessToken,
    onUnauthorized: () => {
      // The actual retry logic is handled in withRefresh below.
    },
  });
}

/**
 * Wraps an API call with transparent token refresh on 401.
 * If the call fails with UNAUTHORIZED, attempts refresh and retries once.
 * The isRefreshing flag prevents concurrent refresh attempts.
 */
async function withRefresh<T>(
  call: () => Promise<T>,
): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (err instanceof ApiError && err.code === 'UNAUTHORIZED') {
      const refreshed = await tryRefreshTokens();
      if (refreshed) {
        // Retry the original call once with new tokens
        return call();
      }
    }
    throw err;
  }
}

function AppContent() {
  const [productData, setProductData] = useState<ProductData | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [selectedFitProfileId, setSelectedFitProfileId] = useState<string | null>(null);
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [editingProfile, setEditingProfile] = useState<import('@fit/types').FitProfile | undefined>(undefined);
  const apiClientRef = useRef<ReturnType<typeof createApiClient> | null>(null);
  const [fallbackBaseUrl, setFallbackBaseUrl] = useState('http://localhost:3000');

  // Initialize API client and check auth state on mount
  useEffect(() => {
    createRefreshingApiClient().then((client) => {
      apiClientRef.current = client;
    });

    // Load configured API base URL for the fallback client
    getApiBaseUrl().then(setFallbackBaseUrl);

    // Check if user is already signed in
    getAccessToken().then((token) => {
      if (token) {
        setIsAuthenticated(true);
        // Try to extract email from JWT payload
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          setUserEmail(payload.email ?? payload.sub ?? null);
        } catch {
          setUserEmail(null);
        }
      }
    });

    // Fetch product data from background
    sendMessage('getProductData', undefined).then((data) => {
      setProductData(data);
      setLoadingProduct(false);
    });
  }, []);

  /**
   * Re-checks auth state after login/register/sign-out.
   * Recreates the API client with fresh tokens.
   */
  const refreshAuthState = useCallback(async () => {
    const token = await getAccessToken();
    setIsAuthenticated(!!token);
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setUserEmail(payload.email ?? payload.sub ?? null);
      } catch {
        setUserEmail(null);
      }
    } else {
      setUserEmail(null);
    }
    // Recreate API client with fresh state
    apiClientRef.current = await createRefreshingApiClient();
  }, []);

  const handleSignOut = useCallback(async () => {
    await sendMessage('logout', undefined);
    await clearTokens();
    await refreshAuthState();
  }, [refreshAuthState]);

  const evaluateMutation = useMutation({
    mutationFn: async (product: ProductData): Promise<FitEvaluation> => {
      // Ensure we have a client
      if (!apiClientRef.current) {
        apiClientRef.current = await createRefreshingApiClient();
      }
      const client = apiClientRef.current;

      return withRefresh(
        () =>
          client.evaluate({
            product: {
              marketplace: 'fixture',
              url: product.url,
              title: product.title,
            },
            sizes: product.sizes,
            // Send fitProfileId when a saved profile is selected (signed-in users)
            ...(selectedFitProfileId ? { fitProfileId: selectedFitProfileId } : {}),
          }),
      );
    },
  });

  const handleCheckFit = () => {
    if (productData) {
      evaluateMutation.mutate(productData);
    }
  };

  return (
    <div
      style={{
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        padding: '16px',
        minHeight: '100vh',
        backgroundColor: '#ffffff',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '16px',
        }}
      >
        <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0, color: '#111827' }}>
          Check My Fit
        </h1>
        <AuthToggle
          apiClient={apiClientRef.current ?? createApiClient({ baseUrl: fallbackBaseUrl, getAccessToken: async () => null })}
          onAuthChange={refreshAuthState}
          onSignOut={handleSignOut}
          isAuthenticated={isAuthenticated}
          email={userEmail}
        />
      </div>

      {/* Auth form area (shown when user clicks Sign In) */}

      {/* Product context */}
      {productData && (
        <div style={{ marginBottom: '16px' }}>
          <p
            style={{
              fontSize: '14px',
              color: '#374151',
              margin: '0 0 4px 0',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              lineHeight: 1.5,
            }}
          >
            {productData.title}
          </p>
          <span
            style={{
              fontSize: '12px',
              color: '#6b7280',
              backgroundColor: '#f3f4f6',
              padding: '2px 8px',
              borderRadius: '4px',
            }}
          >
            fixture
          </span>
        </div>
      )}

      {/* Action area */}
      <div style={{ marginBottom: '16px' }}>
        <button
          onClick={handleCheckFit}
          disabled={!productData || evaluateMutation.isPending}
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            fontWeight: 500,
            color: 'white',
            backgroundColor:
              !productData || evaluateMutation.isPending ? '#93c5fd' : '#2563eb',
            border: 'none',
            borderRadius: '8px',
            cursor: !productData || evaluateMutation.isPending ? 'not-allowed' : 'pointer',
            transition: 'background-color 0.15s ease',
          }}
        >
          {evaluateMutation.isPending ? 'Checking fit\u2026' : 'Check My Fit'}
        </button>
      </div>

      {/* Profile section — signed in: profile selector + form */}
      {isAuthenticated && apiClientRef.current && (
        <div style={{ marginBottom: '16px' }}>
          <ProfileSelector
            apiClient={apiClientRef.current}
            onSelect={setSelectedFitProfileId}
            onEditProfiles={() => {
              setEditingProfile(undefined);
              setShowProfileForm(true);
            }}
            selectedId={selectedFitProfileId}
          />

          {showProfileForm && (
            <div
              style={{
                marginTop: '12px',
                padding: '12px',
                backgroundColor: '#f9fafb',
                borderRadius: '8px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '8px',
                }}
              >
                <span style={{ fontSize: '14px', fontWeight: 500, color: '#374151' }}>
                  {editingProfile ? 'Edit Profile' : 'New Profile'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileForm(false);
                    setEditingProfile(undefined);
                  }}
                  style={{
                    fontSize: '12px',
                    color: '#6b7280',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Close
                </button>
              </div>
              <ProfileForm
                apiClient={apiClientRef.current}
                initialData={editingProfile}
                onSuccess={() => {
                  setShowProfileForm(false);
                  setEditingProfile(undefined);
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Profile section — anonymous: mini inline form */}
      {!isAuthenticated && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px',
            backgroundColor: '#f9fafb',
            borderRadius: '8px',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 500, color: '#374151', display: 'block', marginBottom: '8px' }}>
            Quick evaluation (anonymous)
          </span>
          <p style={{ fontSize: '12px', color: '#6b7280', margin: '0 0 8px 0' }}>
            Sign in to save profiles and get more accurate results.
          </p>
        </div>
      )}

      {/* Result area */}
      {evaluateMutation.isPending && (
        <div
          style={{
            textAlign: 'center',
            padding: '24px',
            color: '#6b7280',
            fontSize: '14px',
          }}
        >
          <div
            style={{
              width: '24px',
              height: '24px',
              border: '3px solid #e5e7eb',
              borderTopColor: '#2563eb',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              margin: '0 auto 8px',
            }}
          />
          Checking fit&hellip;
        </div>
      )}

      {evaluateMutation.isError && (
        <div
          style={{
            padding: '12px',
            backgroundColor: '#fee2e2',
            borderRadius: '8px',
            color: '#991b1b',
            fontSize: '14px',
          }}
        >
          Could not evaluate fit. The size chart may be unavailable. Try again or check a
          different product.
        </div>
      )}

      {evaluateMutation.isSuccess && evaluateMutation.data && (
        <EvaluationCard evaluation={evaluateMutation.data} />
      )}

      {/* Empty state */}
      {!evaluateMutation.isPending &&
        !evaluateMutation.isError &&
        !evaluateMutation.isSuccess && (
          <div style={{ textAlign: 'center', padding: '24px', color: '#6b7280' }}>
            {!loadingProduct && !productData ? (
              <>
                <p style={{ fontSize: '16px', fontWeight: 500, margin: '0 0 4px 0' }}>
                  No product detected
                </p>
                <p style={{ fontSize: '14px', margin: 0 }}>
                  Navigate to a product page with a size chart to get started.
                </p>
              </>
            ) : (
              <>
                <p style={{ fontSize: '16px', fontWeight: 500, margin: '0 0 4px 0' }}>
                  Ready to check fit
                </p>
                <p style={{ fontSize: '14px', margin: 0 }}>
                  Click &quot;Check My Fit&quot; above to see your recommended size for this
                  product.
                </p>
              </>
            )}
          </div>
        )}

      {/* Spinner keyframes */}
      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  );
}
