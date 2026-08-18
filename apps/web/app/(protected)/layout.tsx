'use client';

import { useEffect, useState } from 'react';
import { redirect } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';

/**
 * Shared AuthGuard layout for all protected pages.
 *
 * Checks authentication state on mount. If the user is not authenticated,
 * redirects to /auth. Renders nothing until the auth check completes to
 * prevent a flash of protected content.
 */
export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      redirect('/auth');
    }
    setChecked(true);
  }, []);

  if (!checked) return null;
  return <>{children}</>;
}
