'use client';

import { ArrowRight, Check, Clock, Dumbbell, Moon, Play } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { StartWorkoutSheet } from '@/components/StartWorkoutSheet';
import { Button, EmptyState, Notice, ProgressBar, Spinner, Stat, Surface } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { formatKg, greeting, localWeekday, prescription, tzOffset, WEEKDAYS_LONG } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { PlanDay, ProgressSummary, TodayInfo } from '@/lib/types';

export default function DashboardPage() {
  const { me } = useAuth();
  const router = useRouter();
  const today = useFetch<TodayInfo>(`/plans/today?weekday=${localWeekday()}`);
  const progress = useFetch<ProgressSummary>(`/progress/summary?tz=${tzOffset()}`);
  const [startDay, setStartDay] = useState<PlanDay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstName = me?.user.name.split(' ')[0] ?? '';
  const t = today.data;
  const p = progress.data;

  return (
    <div className="space-y-3 sm:space-y-5">
      <header className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold sm:text-3xl">
            {greeting()}, {firstName}
          </h1>
          <p className="text-xs text-muted sm:text-sm">
            {new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
          </p>
        </div>
      </header>

      {error && <Notice>{error}</Notice>}
      {today.error && <Notice>{today.error}</Notice>}
      {today.loading && !t && (
        <div className="flex justify-center py-8">
          <Spinner className="h-6 w-6" />
        </div>
      )}

      {t && !t.hasPlan && (
        <EmptyState
          title="Design your plan"
          body="Add training days and pick the exercises you want. You control every workout."
          action={<Link href="/plan?design=1" className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">Design my plan</Link>}
        />
      )}

      {t?.activeSession && (
        <Surface className="bg-primary-soft ring-primary/30">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted">In progress</p>
              <h2 className="truncate text-lg font-semibold sm:text-xl">{t.activeSession.name}</h2>
            </div>
            <Link
              href={`/workout/${t.activeSession.id}`}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary"
            >
              Continue <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </Surface>
      )}

      {t?.hasPlan && !t.activeSession && t.today && (
        <Surface>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Today</p>
              <h2 className="truncate text-lg font-semibold sm:text-2xl">{t.today.name}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted sm:text-sm">
                <span className="truncate">{t.today.focus}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {t.today.estMinutes} min
                </span>
              </p>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-line/50">
            {t.today.exercises.slice(0, 6).map((pe) => (
              <li key={pe.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 truncate">{pe.exercise.name}</span>
                <span className="num shrink-0 text-xs text-muted sm:text-sm">{prescription(pe, pe.exercise)}</span>
              </li>
            ))}
            {t.today.exercises.length > 6 && (
              <li className="py-1.5 text-xs text-muted">+{t.today.exercises.length - 6} more</li>
            )}
          </ul>
          <Button size="md" className="mt-3 w-full" onClick={() => setStartDay(t.today!)} icon={<Play className="h-4 w-4" aria-hidden />}>
            Start
          </Button>
        </Surface>
      )}

      {t?.hasPlan && !t.activeSession && !t.today && (
        <Surface>
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft">
              <Moon className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">Rest day</h2>
              {t.next && (
                <p className="text-xs text-muted sm:text-sm">
                  Next: {WEEKDAYS_LONG[t.next.weekday].slice(0, 3)} · {t.next.name}
                </p>
              )}
            </div>
            {t.next && (
              <Button variant="secondary" size="sm" className="ml-auto shrink-0" onClick={() => setStartDay(t.next!)}>
                Train
              </Button>
            )}
          </div>
        </Surface>
      )}

      <StartWorkoutSheet
        day={startDay}
        open={!!startDay}
        onClose={() => setStartDay(null)}
        onStarted={(s) => router.push(`/workout/${s.id}`)}
      />

      {p && (
        <>
          <Surface>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold sm:text-lg">This week</h2>
              <span className="num text-xs text-muted sm:text-sm">
                {p.thisWeek.done}/{p.thisWeek.target}
              </span>
            </div>
            <ProgressBar className="mt-2" value={p.thisWeek.target ? (p.thisWeek.done / p.thisWeek.target) * 100 : 0} />
            <ul className="mt-3 grid grid-cols-7 gap-1">
              {p.thisWeek.days.map((d) => (
                <li key={d.date} className="flex flex-col items-center gap-1">
                  <span className={cn('text-[10px]', d.isToday ? 'font-semibold text-ink' : 'text-muted')}>{d.label}</span>
                  <span
                    className={cn(
                      'grid h-8 w-8 place-items-center rounded-full ring-1 sm:h-9 sm:w-9',
                      d.done ? 'bg-primary text-on-primary ring-primary' : d.planned ? 'bg-soft ring-line' : 'ring-transparent',
                      d.isToday && !d.done && 'ring-2 ring-primary',
                    )}
                  >
                    {d.done ? <Check className="h-4 w-4" aria-label="Done" /> : d.planned ? <Dumbbell className="h-3.5 w-3.5 text-muted" aria-label="Planned" /> : <span className="h-1 w-1 rounded-full bg-line" aria-label="Rest" />}
                  </span>
                </li>
              ))}
            </ul>
          </Surface>

          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            <Stat label="Workouts" value={p.totals.workouts} />
            <Stat label="Streak" value={p.weekStreak} />
            <Stat label="Lifted" value={p.totals.volume ? formatKg(p.totals.volume) : '0 kg'} />
            <Stat label="Avg rest" value={p.totals.avgRestSeconds ? `${p.totals.avgRestSeconds}s` : '-'} />
          </div>

          {p.insights[0] && (
            <Surface className="flex items-start justify-between gap-3">
              <p className="text-sm text-muted">{p.insights[0].text}</p>
              <Link href="/coach" className="shrink-0 text-xs font-semibold text-primary">
                Coach
              </Link>
            </Surface>
          )}
        </>
      )}
    </div>
  );
}
