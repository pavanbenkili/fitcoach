'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Logo } from '@/components/Logo';
import { FullPageSpinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';

// A row of bars, tall and short like the reps of a set.
const BARS = [38, 64, 52, 88, 70, 120, 96, 140, 112, 84, 128, 100];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && me) router.replace(me.profile ? '/dashboard' : '/onboarding');
  }, [loading, me, router]);

  if (loading || me) return <FullPageSpinner />;

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-primary-soft p-12 lg:flex">
        <Logo />
        <div>
          <div className="mb-10 flex h-36 items-end gap-3" aria-hidden>
            {BARS.map((h, i) => (
              <div key={i} className="w-5 rounded-t-xl bg-primary" style={{ height: h, opacity: 0.25 + (i / BARS.length) * 0.75 }} />
            ))}
          </div>
          <h2 className="text-5xl font-semibold leading-[1.05]">
            Your plan.
            <br />
            Your pace.
          </h2>
          <ul className="mt-6 max-w-sm space-y-2 text-lg text-ink/80">
            <li>Plans built from the equipment you have</li>
            <li>Every set and rest time tracked</li>
            <li>A coach that reviews your week</li>
          </ul>
        </div>
        <p className="text-sm text-muted">Made for steady progress, not perfect days.</p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
