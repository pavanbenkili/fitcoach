'use client';

import { ChevronDown, Clock, PenLine, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CustomPlanBuilder } from '@/components/CustomPlanBuilder';
import { StartWorkoutSheet } from '@/components/StartWorkoutSheet';
import { Button, EmptyState, Notice, PageTitle, Spinner, Surface } from '@/components/ui';
import { cn } from '@/lib/cn';
import { capitalize, localWeekday, prescription, WEEKDAYS_LONG } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { Plan, PlanDay } from '@/lib/types';

export default function PlanPage() {
  const router = useRouter();
  const { data: plan, loading, error, setData } = useFetch<Plan | null>('/plans/active');
  const [open, setOpen] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [editWeekday, setEditWeekday] = useState<number | null>(null);
  const [startDay, setStartDay] = useState<PlanDay | null>(null);
  const [fromOnboarding, setFromOnboarding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const todayIdx = localWeekday();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('design') === '1') {
      setEditWeekday(null);
      setCustomOpen(true);
      setFromOnboarding(true);
    }
  }, []);

  if (loading && !plan) return <Spinner />;

  return (
    <div>
      <PageTitle
        title="Your plan"
        subtitle={plan?.name ?? 'Build every workout yourself'}
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditWeekday(null);
              setCustomOpen(true);
            }}
            icon={<PenLine className="h-4 w-4" aria-hidden />}
          >
            {plan ? 'Edit week' : 'Design'}
          </Button>
        }
      />
      {(error || err) && <div className="mb-4"><Notice>{error ?? err}</Notice></div>}

      {!plan ? (
        <EmptyState
          title="Design your week"
          body="Pick training days, add exercises, set rest, sets, and reps. Nothing is auto-assigned — you build it."
          action={
            <Button
              onClick={() => {
                setEditWeekday(null);
                setCustomOpen(true);
              }}
              icon={<PenLine className="h-4 w-4" />}
            >
              Design my plan
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2.5 sm:space-y-3">
          {plan.days.map((d) => {
            const isOpen = open === d.id;
            return (
              <li key={d.id}>
                <Surface className="p-0 sm:p-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : d.id)}
                    className="flex w-full items-center gap-2.5 rounded-2xl p-3 text-left sm:gap-4 sm:rounded-3xl sm:p-5"
                  >
                    <div className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-semibold sm:h-12 sm:w-12 sm:rounded-2xl sm:text-sm', d.weekday === todayIdx ? 'bg-primary text-on-primary' : 'bg-soft')}>
                      {WEEKDAYS_LONG[d.weekday].slice(0, 3)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-display text-sm font-semibold sm:text-lg">{d.name}</h2>
                      <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted sm:gap-x-3 sm:text-sm">
                        <span>{d.exercises.length} moves</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden />
                          {d.estMinutes}m
                        </span>
                      </p>
                      {!isOpen && d.exercises.length > 0 && (
                        <p className="mt-0.5 truncate text-[11px] text-muted sm:text-xs">
                          {d.exercises.slice(0, 3).map((pe) => pe.exercise.name).join(' · ')}
                          {d.exercises.length > 3 ? ` +${d.exercises.length - 3}` : ''}
                        </p>
                      )}
                    </div>
                    <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted transition-transform', isOpen && 'rotate-180')} aria-hidden />
                  </button>

                  {isOpen && (
                    <div className="border-t border-line/60 px-3 pb-3 sm:px-6 sm:pb-6">
                      <p className="py-2 text-xs text-muted sm:py-3 sm:text-sm">{d.focus}</p>
                      <ol className="divide-y divide-line/60">
                        {d.exercises.map((pe) => (
                          <li key={pe.id} className="flex items-baseline justify-between gap-3 py-2.5 sm:gap-4 sm:py-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium sm:text-base">{pe.exercise.name}</p>
                              <p className="text-[11px] text-muted sm:text-sm">
                                {capitalize(pe.exercise.muscle)}
                                {` · rest ${pe.restSeconds}s`}
                                {` · ${pe.sets}×${pe.targetReps ?? pe.repMax}`}
                              </p>
                            </div>
                            <span className="num shrink-0 text-sm font-medium">{prescription(pe, pe.exercise)}</span>
                          </li>
                        ))}
                      </ol>
                      <div className="mt-3 flex flex-wrap gap-2 sm:mt-4">
                        <Button onClick={() => setStartDay(d)} icon={<Play className="h-4 w-4" aria-hidden />}>
                          Start this day
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setEditWeekday(d.weekday);
                            setCustomOpen(true);
                          }}
                          icon={<PenLine className="h-4 w-4" aria-hidden />}
                        >
                          Edit this day
                        </Button>
                      </div>
                    </div>
                  )}
                </Surface>
              </li>
            );
          })}
        </ul>
      )}

      <StartWorkoutSheet
        day={startDay}
        open={!!startDay}
        onClose={() => setStartDay(null)}
        onStarted={(s) => router.push(`/workout/${s.id}`)}
      />

      <CustomPlanBuilder
        open={customOpen}
        existing={plan}
        focusWeekday={editWeekday}
        onClose={() => {
          setCustomOpen(false);
          setEditWeekday(null);
          if (fromOnboarding) {
            setFromOnboarding(false);
            router.replace('/plan');
          }
        }}
        onCreated={(p) => {
          setData(p);
          setOpen(null);
          setStartDay(null);
          setErr(null);
          setEditWeekday(null);
          setCustomOpen(false);
          if (fromOnboarding) {
            setFromOnboarding(false);
            router.replace('/plan');
          }
        }}
      />
    </div>
  );
}
