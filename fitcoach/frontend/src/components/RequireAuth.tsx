'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { FullPageSpinner } from './ui';

/**
 * Wrap a page group with this. Signed-out visitors go to /login,
 * and people who have not finished onboarding go to /onboarding.
 */
export function RequireAuth({ children, needProfile = true }: { children: React.ReactNode; needProfile?: boolean }) {
  const { me, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace('/login');
    else if (needProfile && !me.profile) router.replace('/onboarding');
  }, [loading, me, needProfile, router]);

  if (loading || !me || (needProfile && !me.profile)) return <FullPageSpinner />;
  return <>{children}</>;
}
