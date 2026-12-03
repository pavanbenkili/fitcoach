'use client';

import { CheckCircle2, Play, Timer, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { capitalize, prescription } from '@/lib/format';
import type { Plan, PlanDay, Session, WorkoutMode } from '@/lib/types';
import { closeAllNumberPickers } from './CircularRepPicker';
import { Button, Notice } from './ui';

export function StartWorkoutSheet({
  day,
  open,
  onClose,
  onStarted,
}: {
  day: PlanDay | null;
  open: boolean;
  onClose: () => void;
  onStarted: (session: Session) => void;
}) {
  const [mode, setMode] = useState<WorkoutMode>('normal');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [freshDay, setFreshDay] = useState<PlanDay | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Always reload the active plan so edits made in the designer show up here.
  useEffect(() => {
    if (!open || !day) {
      setFreshDay(null);
      return;
    }
    closeAllNumberPickers();
    setMode('normal');
    setErr(null);
    setBusy(false);
    setLoadingDay(true);
    let cancelled = false;
    (async () => {
      try {
        const plan = await api<Plan | null>('/plans/active');
        const match =
          plan?.days.find((d) => d.id === day.id) ||
          plan?.days.find((d) => d.weekday === day.weekday) ||
          null;
        if (!cancelled) setFreshDay(match ?? day);
      } catch {
        if (!cancelled) setFreshDay(day);
      } finally {
        if (!cancelled) setLoadingDay(false);
      }
    })();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, day, onClose]);

  const view = freshDay ?? day;

  async function confirm() {
    if (!view) return;
    setErr(null);
    setBusy(true);
    try {
      // One more refresh so start uses the latest saved day id after an edit.
      const plan = await api<Plan | null>('/plans/active');
      const latest =
        plan?.days.find((d) => d.weekday === view.weekday) ||
        plan?.days.find((d) => d.id === view.id) ||
        view;
      if (!latest.exercises.length) {
        throw new Error('This day has no exercises. Edit your plan and add some first.');
      }
      const s = await api<Session>('/workouts/start', {
        method: 'POST',
        body: { planDayId: latest.id, mode },
      });
      if (!s?.id) throw new Error('Workout started but no session came back. Try again.');
      onStarted(s);
      onClose();
    } catch (e) {
      setErr((e as Error).message || 'Could not start the workout.');
      setBusy(false);
    }
  }

  if (!open || !day || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex flex-col bg-bg"
      role="dialog"
      aria-modal="true"
      aria-label={view?.name ?? day.name}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line/50 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Start workout</p>
          <h2 className="truncate font-display text-lg font-semibold sm:text-xl">
            {view?.name ?? day.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
          <section>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Schedule</p>
            {loadingDay || !view ? (
              <p className="mt-3 text-sm text-muted">Loading latest plan…</p>
            ) : (
              <>
                <p className="mt-0.5 text-sm text-muted">
                  {view.focus} · ~{view.estMinutes} min · {view.exercises.length} moves
                </p>
                {view.exercises.length === 0 ? (
                  <p className="mt-3 rounded-2xl bg-soft px-4 py-6 text-center text-sm text-muted">
                    This day has no exercises yet. Edit the plan first.
                  </p>
                ) : (
                  <ol className="mt-3 divide-y divide-line/50 overflow-hidden rounded-2xl bg-surface ring-1 ring-line/50">
                    {view.exercises.map((pe, i) => (
                      <li key={pe.id} className="flex items-baseline justify-between gap-3 px-3.5 py-3 text-sm">
                        <span className="min-w-0">
                          <span className="num mr-2 text-xs text-muted">{i + 1}.</span>
                          <span className="font-medium">{pe.exercise.name}</span>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {capitalize(pe.exercise.muscle)} · rest {pe.restSeconds}s
                          </span>
                        </span>
                        <span className="num shrink-0 text-xs font-medium text-muted">
                          {prescription(pe, pe.exercise)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}
          </section>

          <section>
            <p className="mb-2 text-sm font-medium">How do you want to train?</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={mode === 'auto'}
                onClick={() => setMode('auto')}
                className={cn(
                  'rounded-2xl p-4 text-left ring-1 transition',
                  mode === 'auto' ? 'bg-primary-soft ring-primary' : 'bg-surface ring-line/50',
                )}
              >
                <Timer className="mb-2 h-5 w-5 text-primary" aria-hidden />
                <p className="text-base font-semibold">Auto</p>
                <p className="mt-1 text-xs leading-snug text-muted">
                  Work and rest timers run automatically for each set.
                </p>
              </button>
              <button
                type="button"
                aria-pressed={mode === 'normal'}
                onClick={() => setMode('normal')}
                className={cn(
                  'rounded-2xl p-4 text-left ring-1 transition',
                  mode === 'normal' ? 'bg-primary-soft ring-primary' : 'bg-surface ring-line/50',
                )}
              >
                <CheckCircle2 className="mb-2 h-5 w-5 text-primary" aria-hidden />
                <p className="text-base font-semibold">Normal</p>
                <p className="mt-1 text-xs leading-snug text-muted">
                  You mark each set complete when you are ready.
                </p>
              </button>
            </div>
          </section>

          {err && <Notice>{err}</Notice>}
        </div>
      </div>

      <div className="shrink-0 border-t border-line/50 bg-bg px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <div className="mx-auto max-w-lg">
          <Button
            size="lg"
            className="w-full"
            loading={busy || loadingDay}
            disabled={!view || view.exercises.length === 0}
            onClick={confirm}
            icon={<Play className="h-4 w-4" aria-hidden />}
          >
            Start {mode === 'auto' ? 'auto' : 'normal'} workout
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
