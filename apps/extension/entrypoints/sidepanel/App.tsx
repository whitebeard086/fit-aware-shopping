/**
 * Side panel React app for the Check My Fit extension.
 *
 * Data flow: side panel → background (GET_PRODUCT_DATA) → returns product data
 * extracted by the content script. The side panel NEVER accesses the page DOM directly.
 *
 * On "Check My Fit" click, calls createApiClient().evaluate() with the product data.
 * The api-client converts RawSizeRow[] to StructuredSizeRow[] internally.
 */
import { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { createApiClient } from '@fit/api-client';
import type { FitEvaluation } from '@fit/types';
import type { RawSizeRow } from '@fit/measurements';
import { sendMessage } from '../../lib/messaging';
import EvaluationCard from './components/EvaluationCard';

interface ProductData {
  title: string;
  url: string;
  sizes: RawSizeRow[];
}

const queryClient = new QueryClient();

function AppContent() {
  const [productData, setProductData] = useState<ProductData | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(true);

  // Fetch product data from background on mount
  useEffect(() => {
    sendMessage('getProductData', undefined).then((data) => {
      setProductData(data);
      setLoadingProduct(false);
    });
  }, []);

  const evaluateMutation = useMutation({
    mutationFn: async (product: ProductData): Promise<FitEvaluation> => {
      // Get API base URL from chrome.storage.local
      const result = await chrome.storage.local.get('apiBaseUrl');
      const baseUrl = (result.apiBaseUrl as string) || 'http://localhost:3000';

      const client = createApiClient({
        baseUrl,
        getAccessToken: async () => null, // Anonymous for now (Plan 03 adds auth)
      });

      return client.evaluate({
        product: {
          marketplace: 'fixture',
          url: product.url,
          title: product.title,
        },
        sizes: product.sizes,
      });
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
        <span style={{ fontSize: '12px', color: '#9ca3af' }}>Anonymous</span>
      </div>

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
