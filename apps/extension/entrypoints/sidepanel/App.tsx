/**
 * Side panel React app for the Check My Fit extension.
 *
 * Data flow: side panel → background (getProductData) → returns the
 * RawProductData extracted by the content script. The side panel NEVER
 * accesses the page DOM directly.
 *
 * Normalize-first loop (D-12): on open (and when product data changes),
 * the panel auto-runs POST /v1/extraction/normalize and renders
 * "Preparing size chart…" with Check My Fit disabled until it resolves.
 * On normalize fail:true the gray InsufficientDataCard renders; on
 * dropped-row diagnostics the amber EarlyDiagnosticsBanner renders above
 * the result area. Check My Fit calls evaluate with normalizedSizes only
 * (never re-normalizing).
 *
 * Auth: On mount, checks for existing tokens in chrome.storage.session.
 * If signed in, the api-client sends Bearer tokens. On 401, transparently
 * refreshes via background service worker and retries the original request.
 * Anonymous evaluation (no token) continues to work unchanged.
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { createApiClient, ApiError, type NormalizeResult } from '@fit/api-client';
import type { FitEvaluation } from '@fit/types';
import type { RawProductData } from '@fit/extraction';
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
import InsufficientDataCard from './components/InsufficientDataCard';
import EarlyDiagnosticsBanner from './components/EarlyDiagnosticsBanner';
import NormalizeErrorCard, { type NormalizeError } from './components/NormalizeErrorCard';
import { getMarketplaceBadgeLabel } from '../../lib/badge';

const queryClient = new QueryClient();

/**
 * Attempts to refresh the token via the background service worker.
 * Returns true if refresh succeeded, false otherwise.
 * Uses the refreshingRef to prevent concurrent refresh attempts.
 */
async function tryRefreshTokens(refreshingRef: { current: boolean }): Promise<boolean> {
  if (refreshingRef.current) return false;
  refreshingRef.current = true;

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
    refreshingRef.current = false;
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
 * The refreshingRef prevents concurrent refresh attempts.
 */
async function withRefresh<T>(
  call: () => Promise<T>,
  refreshingRef: { current: boolean },
): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (err instanceof ApiError && err.code === 'UNAUTHORIZED') {
      const refreshed = await tryRefreshTokens(refreshingRef);
      if (refreshed) {
        // Retry the original call once with new tokens
        return call();
      }
    }
    throw err;
  }
}

function AppContent() {
  const [productData, setProductData] = useState<RawProductData | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [selectedFitProfileId, setSelectedFitProfileId] = useState<string | null>(null);
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [editingProfile, setEditingProfile] = useState<import('@fit/types').FitProfile | undefined>(undefined);
  const apiClientRef = useRef<ReturnType<typeof createApiClient> | null>(null);
  const refreshingRef = useRef(false);
  const [fallbackBaseUrl, setFallbackBaseUrl] = useState('http://localhost:3000');

  // Memoize fallback API client to avoid recreating on every render (WR-04).
  const fallbackClient = useMemo(
    () => createApiClient({ baseUrl: fallbackBaseUrl, getAccessToken: async () => null }),
    [fallbackBaseUrl],
  );

  // Normalize-first loop (Q1): state + stale-response guard.
  const [normalizedResult, setNormalizedResult] = useState<NormalizeResult | null>(null);
  const [normalizing, setNormalizing] = useState(false);
  const [normalizeFailed, setNormalizeFailed] = useState(false);
  const [normalizeError, setNormalizeError] = useState<NormalizeError | null>(null);
  const [recheckNonce, setRecheckNonce] = useState(0);
  const requestIdRef = useRef(0);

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
   * Run POST /v1/extraction/normalize for the given RawProductData.
   * Guards against SPA race conditions: each call increments the requestId;
   * a stale response is discarded when the counter has moved on.
   */
  const runNormalize = useCallback(async (raw: RawProductData) => {
    const requestId = ++requestIdRef.current;
    const client = apiClientRef.current ?? (await createRefreshingApiClient());
    apiClientRef.current = client;
    setNormalizing(true);
    setNormalizeFailed(false);
    setNormalizeError(null);
    setNormalizedResult(null);
    try {
      const result = await client.normalize(raw);
      if (requestIdRef.current !== requestId) return; // stale response
      setNormalizedResult(result);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setNormalizeFailed(true);
      // Surface WHY the request was rejected (e.g. 422 VALIDATION_FAILED
      // with class-validator messages) instead of swallowing the body, and
      // log the exact outgoing payload so rejected bodies are inspectable.
      if (err instanceof ApiError) {
        setNormalizeError({ code: err.code, message: err.message });
      }
      console.warn('[CheckMyFit] normalize failed — outgoing payload:', raw);
    } finally {
      if (requestIdRef.current === requestId) setNormalizing(false);
    }
  }, []);

  // Auto-normalize on product data change (open / SPA navigation / re-check).
  useEffect(() => {
    if (!productData) return;
    void runNormalize(productData);
  }, [productData, runNormalize, recheckNonce]);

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

  const handleRecheck = useCallback(async () => {
    const fresh = await sendMessage('recheckPage', undefined);
    if (fresh) {
      setProductData(fresh);
    }
    // Force a fresh normalize run even when the URL is unchanged (same page).
    setRecheckNonce((n) => n + 1);
  }, []);

  /**
   * Manual normalize retry (debug normalize-422-live-temu user request):
   * logs the EXACT outgoing request payload to the console before
   * re-sending, so a rejected body (e.g. 422 VALIDATION_FAILED) can be
   * inspected field-by-field. The nonce bump re-runs the auto-normalize
   * effect with the same stored productData — identical bytes on the wire.
   */
  const handleRetryNormalize = useCallback(() => {
    if (!productData) return;
    console.log('[CheckMyFit] Retry normalize — outgoing payload:', productData);
    console.log('[CheckMyFit] Retry normalize — request body (JSON):', JSON.stringify(productData));
    setRecheckNonce((n) => n + 1);
  }, [productData]);

  const evaluateMutation = useMutation({
    mutationFn: async (): Promise<FitEvaluation> => {
      if (!productData || !normalizedResult) {
        throw new Error('No normalized size chart available');
      }
      // Ensure we have a client
      if (!apiClientRef.current) {
        apiClientRef.current = await createRefreshingApiClient();
      }
      const client = apiClientRef.current;

      return withRefresh(
        () =>
          client.evaluate({
            product: {
              marketplace: productData.marketplace,
              url: productData.url,
              title: productData.title,
            },
            // D-12: normalizedSizes only — never re-normalizing.
            normalizedSizes: normalizedResult.sizes,
            // Send fitProfileId when a saved profile is selected (signed-in users)
            ...(selectedFitProfileId ? { fitProfileId: selectedFitProfileId } : {}),
          }),
        refreshingRef,
      );
    },
  });

  const handleCheckFit = () => {
    if (productData && normalizedResult && !normalizedResult.fail) {
      evaluateMutation.mutate();
    }
  };

  const handleRecheckFromCard = () => {
    setNormalizedResult(null);
    void handleRecheck();
  };

  const badgeLabel = productData ? getMarketplaceBadgeLabel(productData.marketplace) : '';
  const droppedRowDiagnostics =
    normalizedResult?.diagnostics.filter((d) => d.severity === 'error') ?? [];
  const checkFitDisabled =
    !productData || normalizing || !normalizedResult || normalizedResult.fail;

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
          apiClient={apiClientRef.current ?? fallbackClient}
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
              wordBreak: 'break-word',
            }}
          >
            {productData.title}
          </p>
          <span
            style={{
              fontSize: '14px',
              fontWeight: 400,
              color: '#6b7280',
              backgroundColor: '#f3f4f6',
              padding: '4px 8px',
              borderRadius: '9999px',
            }}
          >
            {badgeLabel}
          </span>
        </div>
      )}

      {/* Action area */}
      <div style={{ marginBottom: '16px' }}>
        <button
          onClick={handleCheckFit}
          disabled={checkFitDisabled || evaluateMutation.isPending}
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            fontWeight: 500,
            color: 'white',
            backgroundColor:
              checkFitDisabled || evaluateMutation.isPending ? '#93c5fd' : '#2563eb',
            border: 'none',
            borderRadius: '8px',
            cursor:
              checkFitDisabled || evaluateMutation.isPending ? 'not-allowed' : 'pointer',
            transition: 'background-color 0.15s ease',
          }}
        >
          {normalizing
            ? 'Preparing size chart\u2026'
            : evaluateMutation.isPending
              ? 'Checking fit\u2026'
              : 'Check My Fit'}
        </button>
      </div>

      {/* Early-diagnostics banner (dropped rows) — between CTA and result area */}
      {!normalizing && normalizedResult && !normalizedResult.fail && droppedRowDiagnostics.length > 0 && (
        <EarlyDiagnosticsBanner diagnostics={droppedRowDiagnostics} />
      )}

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
      {normalizing && (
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
          Preparing size chart&hellip;
        </div>
      )}

      {normalizeFailed && (
        <NormalizeErrorCard error={normalizeError} onRetry={handleRetryNormalize} />
      )}

      {!normalizing && normalizedResult?.fail && (
        <InsufficientDataCard
          diagnostics={normalizedResult.diagnostics}
          onRecheck={handleRecheckFromCard}
        />
      )}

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
          Could not evaluate fit. Try again or check a different product.
        </div>
      )}

      {evaluateMutation.isSuccess && evaluateMutation.data && (
        <EvaluationCard evaluation={evaluateMutation.data} />
      )}

      {/* Empty state */}
      {!normalizing &&
        !normalizeFailed &&
        !normalizedResult?.fail &&
        !evaluateMutation.isPending &&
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