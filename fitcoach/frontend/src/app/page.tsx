'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageSpinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Sends people where they belong: sign in, finish onboarding, or the dashboard. */
export default function Home() {
  const { me, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(!me ? '/login' : me.profile ? '/dashboard' : '/onboarding');
  }, [loading, me, router]);

  return <FullPageSpinner />;
}
