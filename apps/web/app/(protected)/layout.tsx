'use client';

import { useEffect } from 'react';
import { redirect } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';

/**
 * Shared AuthGuard layout for all protected pages.
 *
 * Checks authentication state on mount. If the user is not authenticated,
 * redirects to /auth. All pages under app/(protected)/ inherit this guard
 * automatically — no per-page auth checks needed.
 */
export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!isAuthenticated()) {
      redirect('/auth');
    }
  }, []);

  return <>{children}</>;
}
