'use client';

import { LogOut, PenLine, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Button, PageTitle, Surface } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { capitalize, goalTitle } from '@/lib/format';

export default function ProfilePage() {
  const { me, signOut } = useAuth();
  const router = useRouter();
  const p = me?.profile;
  if (!me || !p) return null;

  const rows: [string, string][] = [
    ['Goal', goalTitle(p.goal)],
    ['Level', capitalize(p.experience)],
    ['Schedule', `${p.daysPerWeek} days a week, ${p.sessionMinutes} min`],
    ['Training at', p.location === 'gym' ? 'The gym' : 'Home'],
    ['Equipment', `${me.equipment.length} types`],
    ['Height', `${Math.round(p.heightCm)} cm`],
    ['Weight', `${Math.round(p.weightKg * 10) / 10} kg`],
    ['Avoiding', p.injuries.length ? p.injuries.map(capitalize).join(', ') : 'Nothing'],
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle title={me.user.name} subtitle={me.user.email} />

      <Surface>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Your setup</h2>
          <Link href="/onboarding" className="inline-flex h-9 items-center gap-2 rounded-full bg-soft px-4 text-sm font-semibold hover:bg-line/70">
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </Link>
        </div>
        <dl className="divide-y divide-line/60">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <Button variant="secondary" className="mt-3" onClick={() => router.push('/plan?design=1')} icon={<PenLine className="h-4 w-4" aria-hidden />}>
          Design my plan
        </Button>
      </Surface>

      <Surface className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold sm:text-lg">Appearance</h2>
          <p className="text-xs text-muted sm:text-sm">Light or dark — saved on this device and your account.</p>
        </div>
        <ThemeToggle />
      </Surface>

      <Button variant="ghost" onClick={() => { signOut(); router.replace('/login'); }} icon={<LogOut className="h-4 w-4" aria-hidden />}>
        Sign out
      </Button>
    </div>
  );
}
