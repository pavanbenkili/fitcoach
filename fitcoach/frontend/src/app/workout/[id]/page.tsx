'use client';

import { ArrowLeft, Check, Plus, Timer } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircularRepPicker } from '@/components/CircularRepPicker';
import { Button, Notice, ProgressBar, Sheet, Spinner, Stat, Surface } from '@/components/ui';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { capitalize, clock, formatKg, unitFor } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { SessionExercise, SetEntry, Session } from '@/lib/types';

interface Draft {
  weight: string;
  target: number | null;
  reps: number | null;
}

const num = (v: string) => (v.trim() === '' ? NaN : Number(v.replace(',', '.')));
const DEFAULT_WORK_SEC = 45;

/* ------------------------------------------------------------ timers */

function ElapsedClock({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="num">{clock((now - new Date(since).getTime()) / 1000)}</span>;
}

function RestPanel({ endsAt, total, onChange, onSkip }: { endsAt: number; total: number; onChange: (delta: number) => void; onSkip: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const done = left === 0;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-primary-soft px-4 py-3" role="timer" aria-live="off">
      <Timer className="h-5 w-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="text-sm text-muted">{done ? 'Rest is over' : 'Rest'}</div>
        <div className="num font-display text-2xl font-semibold leading-none">{done ? 'Go' : clock(left)}</div>
        <ProgressBar className="mt-2 h-1.5" value={done ? 100 : ((total - left) / Math.max(1, total)) * 100} />
      </div>
      <Button size="sm" variant="secondary" onClick={() => onChange(-15)} aria-label="Shorten rest by 15 seconds">-15s</Button>
      <Button size="sm" variant="secondary" onClick={() => onChange(15)} aria-label="Add 15 seconds of rest">+15s</Button>
      <Button size="sm" variant="ghost" onClick={onSkip}>{done ? 'Hide' : 'Skip'}</Button>
    </div>
  );
}

function CountdownRing({
  label,
  endsAt,
  total,
  accent = 'primary',
}: {
  label: string;
  endsAt: number;
  total: number;
  accent?: 'primary' | 'accent';
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const pct = total > 0 ? Math.min(100, ((total - left) / total) * 100) : 100;
  return (
    <div className="flex flex-col items-center">
      <div
        className={cn(
          'relative grid h-36 w-36 place-items-center rounded-full',
          accent === 'accent' ? 'bg-accent-soft' : 'bg-primary-soft',
        )}
        style={{
          background: `conic-gradient(rgb(var(--${accent === 'accent' ? 'accent' : 'primary'})) ${pct}%, rgb(var(--soft)) 0)`,
        }}
      >
        <div className="grid h-[7.25rem] w-[7.25rem] place-items-center rounded-full bg-surface shadow-inner">
          <div className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
            <p className="num font-display text-3xl font-semibold leading-none">{clock(left)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function pickerRange(ex: SessionExercise['exercise']): { min: number; max: number; step: number; unit: string; maxTicks?: number } {
  if (ex.type === 'steady_cardio') return { min: 5, max: 45, step: 5, unit: 'min', maxTicks: 8 };
  if (ex.metric === 'time') return { min: 15, max: 90, step: 15, unit: 'sec', maxTicks: 6 };
  return { min: 5, max: 30, step: 5, unit: 'reps', maxTicks: 6 };
}

function workSecondsFor(ex: SessionExercise, s: SetEntry) {
  if (ex.exercise.metric === 'time') {
    const t = s.targetReps ?? s.repMax;
    if (t && t > 0) return Math.min(600, t);
  }
  return DEFAULT_WORK_SEC;
}

type AutoPhase = { kind: 'work' | 'rest'; endsAt: number; total: number; setId: string };

/* -------------------------------------------------------------- page */

export default function WorkoutPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session, error, loading, setData } = useFetch<Session>(`/workouts/${id}`);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busySet, setBusySet] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; msg: string } | null>(null);
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [sheet, setSheet] = useState<'finish' | 'discard' | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [autoPhase, setAutoPhase] = useState<AutoPhase | null>(null);
  const seeded = useRef(false);
  const scheduleKey = useRef('');
  const completing = useRef(false);

  useEffect(() => {
    if (!session || seeded.current) return;
    seeded.current = true;
    const d: Record<string, Draft> = {};
    for (const ex of session.exercises) {
      const { factor } = unitFor(ex.exercise);
      for (const s of ex.sets) {
        const target = s.targetReps ?? s.repMax;
        d[s.id] = {
          weight: (s.actualWeightKg ?? s.targetWeightKg)?.toString() ?? '',
          target: target != null ? Math.round(target / factor) : null,
          reps: s.actualReps != null ? Math.round(s.actualReps / factor) : target != null ? Math.round(target / factor) : null,
        };
      }
    }
    setDrafts(d);
  }, [session]);

  // Show schedule once when the session first opens.
  useEffect(() => {
    if (!session || session.status !== 'in_progress') return;
    const key = `fc-schedule-${session.id}`;
    if (scheduleKey.current === key) return;
    scheduleKey.current = key;
    try {
      if (!sessionStorage.getItem(key)) {
        setShowSchedule(true);
        sessionStorage.setItem(key, '1');
      }
    } catch {
      setShowSchedule(true);
    }
  }, [session]);

  const draftOf = (s: SetEntry): Draft => {
    const target = s.targetReps ?? s.repMax;
    return drafts[s.id] ?? {
      weight: s.targetWeightKg?.toString() ?? '',
      target,
      reps: s.actualReps ?? target,
    };
  };
  const patchDraft = (sid: string, p: Partial<Draft>, s: SetEntry) =>
    setDrafts((prev) => ({ ...prev, [sid]: { ...(prev[sid] ?? draftOf(s)), ...p } }));

  const flatSets = useMemo(() => {
    if (!session) return [] as { ex: SessionExercise; set: SetEntry }[];
    const out: { ex: SessionExercise; set: SetEntry }[] = [];
    for (const ex of session.exercises) {
      for (const set of ex.sets) out.push({ ex, set });
    }
    return out;
  }, [session]);

  const nextOpen = useMemo(() => flatSets.find((x) => !x.set.completed) ?? null, [flatSets]);

  async function saveRepField(ex: SessionExercise, s: SetEntry, field: 'targetReps' | 'actualReps', displayValue: number) {
    if (!session || s.completed) return;
    const { factor } = unitFor(ex.exercise);
    const stored = Math.round(displayValue * factor);
    if (field === 'targetReps') patchDraft(s.id, { target: displayValue }, s);
    else patchDraft(s.id, { reps: displayValue }, s);
    try {
      setData(await api<Session>(`/workouts/${session.id}/sets/${s.id}`, { method: 'PATCH', body: { [field]: stored } }));
    } catch (e) {
      setRowError({ id: s.id, msg: (e as Error).message });
    }
  }

  const completeSet = useCallback(
    async (ex: SessionExercise, s: SetEntry, opts?: { startRest?: boolean }) => {
      if (!session || s.completed || completing.current) return false;
      const { factor, label } = unitFor(ex.exercise);
      const d = draftOf(s);
      const reps = d.reps;
      if (reps == null || !Number.isFinite(reps) || reps <= 0) {
        setRowError({ id: s.id, msg: `Pick the ${label.toLowerCase()} you did first.` });
        return false;
      }
      completing.current = true;
      setBusySet(s.id);
      setRowError(null);
      try {
        const body: Record<string, unknown> = {
          targetReps: d.target != null ? Math.round(d.target * factor) : undefined,
          actualReps: Math.round(reps * factor),
          completed: true,
        };
        if (ex.exercise.weighted) {
          const w = num(d.weight);
          body.actualWeightKg = Number.isFinite(w) ? w : null;
        }
        const next = await api<Session>(`/workouts/${session.id}/sets/${s.id}`, { method: 'PATCH', body });
        setData(next);
        if (opts?.startRest !== false && ex.exercise.type !== 'interval_cardio' && ex.restSeconds > 0) {
          const total = ex.restSeconds;
          setRest({ endsAt: Date.now() + total * 1000, total });
          return { next, restTotal: total };
        }
        return { next, restTotal: 0 };
      } catch (e) {
        setRowError({ id: s.id, msg: (e as Error).message });
        return false;
      } finally {
        setBusySet(null);
        completing.current = false;
      }
    },
    [session, drafts, setData],
  );

  async function toggleSet(ex: SessionExercise, s: SetEntry) {
    if (!session || busySet) return;
    if (s.completed) {
      setBusySet(s.id);
      try {
        setData(await api<Session>(`/workouts/${session.id}/sets/${s.id}`, { method: 'PATCH', body: { completed: false } }));
      } catch (e) {
        setRowError({ id: s.id, msg: (e as Error).message });
      }
      setBusySet(null);
      return;
    }
    await completeSet(ex, s, { startRest: true });
  }

  // Auto mode: kick off work phase for the next open set.
  useEffect(() => {
    if (!session || session.status !== 'in_progress' || session.mode !== 'auto') return;
    if (showSchedule) return;
    if (autoPhase) return;
    if (!nextOpen) return;
    const total = workSecondsFor(nextOpen.ex, nextOpen.set);
    setAutoPhase({ kind: 'work', endsAt: Date.now() + total * 1000, total, setId: nextOpen.set.id });
  }, [session, showSchedule, autoPhase, nextOpen]);

  // Auto mode: when work/rest timer hits zero, advance.
  useEffect(() => {
    if (!autoPhase || !session || session.mode !== 'auto') return;
    const left = autoPhase.endsAt - Date.now();
    const t = setTimeout(async () => {
      const cur = flatSets.find((x) => x.set.id === autoPhase.setId);
      if (!cur) {
        setAutoPhase(null);
        return;
      }
      if (autoPhase.kind === 'work') {
        const result = await completeSet(cur.ex, cur.set, { startRest: false });
        if (!result) {
          setAutoPhase(null);
          return;
        }
        const restSec = cur.ex.restSeconds;
        if (restSec > 0 && cur.ex.exercise.type !== 'interval_cardio') {
          setAutoPhase({
            kind: 'rest',
            endsAt: Date.now() + restSec * 1000,
            total: restSec,
            setId: cur.set.id,
          });
        } else {
          setAutoPhase(null);
        }
      } else {
        setAutoPhase(null);
      }
    }, Math.max(0, left));
    return () => clearTimeout(t);
  }, [autoPhase, session, flatSets, completeSet]);

  async function addSet(ex: SessionExercise) {
    if (!session) return;
    try {
      const next = await api<Session>(`/workouts/${session.id}/exercises/${ex.exercise.id}/sets`, { method: 'POST' });
      const before = new Set(ex.sets.map((s) => s.id));
      const created = next.exercises.find((e) => e.exercise.id === ex.exercise.id)?.sets.find((s) => !before.has(s.id));
      if (created) {
        const { factor } = unitFor(ex.exercise);
        const target = created.targetReps ?? created.repMax;
        setDrafts((p) => ({
          ...p,
          [created.id]: {
            weight: created.targetWeightKg?.toString() ?? '',
            target: target != null ? Math.round(target / factor) : null,
            reps: created.actualReps != null ? Math.round(created.actualReps / factor) : target != null ? Math.round(target / factor) : null,
          },
        }));
      }
      setData(next);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function finish() {
    if (!session) return;
    setBusy(true);
    setErr(null);
    try {
      setData(await api<Session>(`/workouts/${session.id}/finish`, { body: { notes: notes.trim() || undefined } }));
      setSheet(null);
      setRest(null);
      setAutoPhase(null);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }

  async function discard() {
    if (!session) return;
    setBusy(true);
    try {
      await api(`/workouts/${session.id}`, { method: 'DELETE' });
      router.replace('/dashboard');
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  if (loading && !session) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="relative grid h-12 w-12 place-items-center" role="status">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/20" aria-hidden />
          <Spinner className="relative h-6 w-6" />
        </div>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="mx-auto max-w-xl px-5 py-10">
        <Notice>{error ?? 'Workout not found.'}</Notice>
        <Link href="/dashboard" className="mt-4 inline-block font-semibold text-primary">Back to home</Link>
      </div>
    );
  }

  if (session.status === 'completed') {
    return (
      <div className="mx-auto max-w-xl px-5 pb-12 pt-8">
        <div className="animate-rise">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-primary text-on-primary"><Check className="h-7 w-7" aria-hidden /></span>
          <h1 className="mt-5 text-4xl font-semibold">Workout done</h1>
          <p className="mt-1 text-muted">{session.name}</p>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <Stat label="Sets" value={session.totals.setsDone} />
          <Stat label="Minutes" value={session.durationMin ?? '-'} />
          <Stat label="Lifted" value={session.totals.volume ? formatKg(session.totals.volume) : '0 kg'} />
        </div>
        <Surface className="mt-5">
          <ul className="divide-y divide-line/60">
            {session.exercises.filter((e) => e.sets.some((s) => s.completed)).map((e) => {
              const { factor, unit } = unitFor(e.exercise);
              return (
                <li key={e.exercise.id} className="py-3">
                  <p className="font-medium">{e.exercise.name}</p>
                  <p className="num text-sm text-muted">
                    {e.sets.filter((s) => s.completed).map((s) => {
                      const r = Math.round((s.actualReps ?? 0) / factor);
                      const t = Math.round((s.targetReps ?? s.repMax) / factor);
                      const done = s.actualWeightKg ? `${s.actualWeightKg} kg x ${r}` : `${r} ${unit}`;
                      return `${done} (target ${t})`;
                    }).join('  ·  ')}
                  </p>
                </li>
              );
            })}
          </ul>
          {session.notes && <p className="mt-3 border-t border-line/60 pt-3 text-muted">{session.notes}</p>}
        </Surface>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/dashboard" className="inline-flex h-12 items-center rounded-full bg-primary px-6 font-semibold text-on-primary">Back to home</Link>
          <Link href="/progress" className="inline-flex h-12 items-center rounded-full bg-soft px-6 font-semibold">See progress</Link>
        </div>
      </div>
    );
  }

  const { setsDone, setsTotal } = session.totals;
  const isAuto = session.mode === 'auto';
  const activePair = nextOpen;
  const activeDraft = activePair ? draftOf(activePair.set) : null;

  /* ---------- one-time schedule overlay ---------- */
  if (showSchedule) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 pb-10 pt-6">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">Schedule</p>
        <h1 className="mt-1 font-display text-2xl font-semibold">{session.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {isAuto ? 'Auto mode — work and rest timers run for you.' : 'Normal mode — mark each set when you finish.'}
        </p>
        <ol className="mt-5 flex-1 space-y-0 divide-y divide-line/50 overflow-y-auto rounded-2xl bg-surface ring-1 ring-line/50">
          {session.exercises.map((ex, i) => (
            <li key={ex.exercise.id} className="px-4 py-3">
              <p className="font-medium">
                <span className="num mr-2 text-muted">{i + 1}.</span>
                {ex.exercise.name}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {capitalize(ex.exercise.muscle)} · {ex.sets.length} sets · rest {ex.restSeconds}s
              </p>
            </li>
          ))}
        </ol>
        <Button size="lg" className="mt-6 w-full" onClick={() => setShowSchedule(false)}>
          {isAuto ? 'Start auto timers' : 'Begin logging'}
        </Button>
      </div>
    );
  }

  /* ---------- auto focused logger ---------- */
  if (isAuto) {
    return (
      <div className="mx-auto min-h-dvh max-w-2xl px-3 pb-36 pt-2 sm:px-5">
        <header className="sticky top-0 z-20 -mx-3 mb-3 flex items-center gap-2 bg-bg/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
          <Link href="/dashboard" aria-label="Leave logger" className="grid h-9 w-9 place-items-center rounded-full bg-soft">
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-base font-semibold">{session.name}</h1>
            <p className="text-xs text-muted">
              Auto · <ElapsedClock since={session.startedAt} />
            </p>
          </div>
          <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
            Auto
          </span>
        </header>

        {err && <div className="mb-2"><Notice>{err}</Notice></div>}

        {!activePair ? (
          <Surface className="text-center">
            <p className="font-display text-xl font-semibold">All sets done</p>
            <p className="mt-1 text-sm text-muted">Finish when you are ready.</p>
            <Button className="mt-4" onClick={() => setSheet('finish')}>Finish workout</Button>
          </Surface>
        ) : (
          <div className="space-y-4">
            <Surface className="overflow-visible">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Set {activePair.set.setNumber} of {activePair.ex.sets.length}
              </p>
              <h2 className="mt-1 font-display text-xl font-semibold leading-snug">{activePair.ex.exercise.name}</h2>
              <p className="mt-1 text-xs text-muted">
                {capitalize(activePair.ex.exercise.muscle)} · rest {activePair.ex.restSeconds}s
              </p>

              <div className="mt-4 flex justify-center">
                {autoPhase?.kind === 'work' && (
                  <CountdownRing label="Work" endsAt={autoPhase.endsAt} total={autoPhase.total} accent="accent" />
                )}
                {autoPhase?.kind === 'rest' && (
                  <CountdownRing label="Rest" endsAt={autoPhase.endsAt} total={autoPhase.total} />
                )}
                {!autoPhase && <CountdownRing label="Ready" endsAt={Date.now()} total={1} />}
              </div>

              <div className="mt-4 flex flex-wrap items-end justify-center gap-3">
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-[10px] uppercase text-muted">Target</span>
                  <CircularRepPicker
                    value={activeDraft?.target ?? null}
                    min={pickerRange(activePair.ex.exercise).min}
                    max={pickerRange(activePair.ex.exercise).max}
                    step={pickerRange(activePair.ex.exercise).step}
                    maxTicks={pickerRange(activePair.ex.exercise).maxTicks}
                    unit={pickerRange(activePair.ex.exercise).unit}
                    disabled={activePair.set.completed || autoPhase?.kind === 'rest'}
                    onChange={(n) => saveRepField(activePair.ex, activePair.set, 'targetReps', n)}
                  />
                </div>
                {activePair.ex.exercise.weighted && (
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[10px] uppercase text-muted">Kg</span>
                    <CircularRepPicker
                      value={(() => {
                        const w = num(activeDraft?.weight ?? '');
                        return Number.isFinite(w) ? w : null;
                      })()}
                      min={5}
                      max={100}
                      step={5}
                      maxTicks={7}
                      decimals={1}
                      unit="kg"
                      disabled={activePair.set.completed || autoPhase?.kind === 'rest'}
                      onChange={(n) => patchDraft(activePair.set.id, { weight: String(n) }, activePair.set)}
                    />
                  </div>
                )}
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-[10px] uppercase text-muted">Actual</span>
                  <CircularRepPicker
                    value={activeDraft?.reps ?? null}
                    min={pickerRange(activePair.ex.exercise).min}
                    max={pickerRange(activePair.ex.exercise).max}
                    step={pickerRange(activePair.ex.exercise).step}
                    maxTicks={pickerRange(activePair.ex.exercise).maxTicks}
                    unit={pickerRange(activePair.ex.exercise).unit}
                    disabled={activePair.set.completed || autoPhase?.kind === 'rest'}
                    onChange={(n) => saveRepField(activePair.ex, activePair.set, 'actualReps', n)}
                  />
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                {autoPhase?.kind === 'work' && (
                  <Button
                    className="flex-1"
                    loading={busySet === activePair.set.id}
                    onClick={async () => {
                      const result = await completeSet(activePair.ex, activePair.set, { startRest: false });
                      if (!result) return;
                      const restSec = activePair.ex.restSeconds;
                      if (restSec > 0) {
                        setAutoPhase({
                          kind: 'rest',
                          endsAt: Date.now() + restSec * 1000,
                          total: restSec,
                          setId: activePair.set.id,
                        });
                      } else {
                        setAutoPhase(null);
                      }
                    }}
                  >
                    Done early
                  </Button>
                )}
                {autoPhase?.kind === 'rest' && (
                  <Button className="flex-1" variant="secondary" onClick={() => setAutoPhase(null)}>
                    Skip rest
                  </Button>
                )}
              </div>
              {rowError?.id === activePair.set.id && (
                <p className="mt-2 text-center text-xs text-danger" role="alert">{rowError.msg}</p>
              )}
            </Surface>

            <p className="text-center text-xs text-muted">
              Next up after this:{' '}
              {flatSets.find((x, i) => {
                const cur = flatSets.findIndex((y) => y.set.id === activePair.set.id);
                return i > cur && !x.set.completed && x.set.id !== activePair.set.id;
              })?.ex.exercise.name ?? '—'}
            </p>
          </div>
        )}

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-bg/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-4 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="num mb-1.5 text-sm text-muted">{setsDone} of {setsTotal} sets</p>
              <ProgressBar value={setsTotal ? (setsDone / setsTotal) * 100 : 0} />
            </div>
            <Button onClick={() => { setErr(null); setSheet('finish'); }} disabled={setsDone === 0}>Finish</Button>
          </div>
        </div>

        <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} title="Finish workout?">
          <p className="text-muted">{setsDone} of {setsTotal} sets done.</p>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-medium">Notes (optional)</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} className="w-full resize-none rounded-xl bg-soft p-3 text-base ring-1 ring-transparent focus:ring-primary" />
          </label>
          {err && <div className="mt-3"><Notice>{err}</Notice></div>}
          <div className="mt-5 flex flex-col gap-2">
            <Button size="lg" loading={busy} onClick={finish}>Save workout</Button>
            <Button variant="ghost" onClick={() => setSheet('discard')}>Discard this workout</Button>
          </div>
        </Sheet>
        <Sheet open={sheet === 'discard'} onClose={() => setSheet(null)} title="Discard workout?">
          <p className="text-muted">Everything you logged will be deleted.</p>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setSheet('finish')}>Go back</Button>
            <Button variant="danger" className="flex-1" loading={busy} onClick={discard}>Discard</Button>
          </div>
        </Sheet>
      </div>
    );
  }

  /* ---------- normal manual logger ---------- */
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-3 pb-40 pt-2 sm:px-5">
      <header className="sticky top-0 z-20 -mx-3 mb-2 flex items-center gap-2 bg-bg/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <Link href="/dashboard" aria-label="Leave logger (progress is saved)" className="grid h-9 w-9 place-items-center rounded-full bg-soft">
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-base font-semibold leading-tight sm:text-lg">{session.name}</h1>
          <p className="text-xs text-muted"><ElapsedClock since={session.startedAt} /></p>
        </div>
        <button
          type="button"
          onClick={() => setShowSchedule(true)}
          className="rounded-full bg-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted"
        >
          Plan
        </button>
      </header>

      {err && <div className="mb-2"><Notice>{err}</Notice></div>}

      <div className="space-y-2.5">
        {session.exercises.map((ex) => {
          const u = unitFor(ex.exercise);
          const range = pickerRange(ex.exercise);
          return (
            <Surface key={ex.exercise.id} className="overflow-visible p-3 sm:p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="min-w-0 truncate font-display text-base font-semibold leading-snug">{ex.exercise.name}</h2>
                <p className="shrink-0 text-[11px] text-muted">
                  {ex.exercise.type === 'strength' ? `${ex.restSeconds}s rest` : u.label}
                </p>
              </div>

              <div className="mt-2 space-y-1.5">
                <div className="flex items-center gap-1.5 px-1 text-[10px] font-medium uppercase tracking-wide text-muted sm:gap-2">
                  <span className="w-5" />
                  <span className="w-14 text-center sm:w-16">Tgt</span>
                  {ex.exercise.weighted && <span className="w-14 text-center sm:w-16">Kg</span>}
                  <span className="w-14 text-center sm:w-16">Act</span>
                  <span className="w-9" />
                </div>
                {ex.sets.map((s) => {
                  const d = draftOf(s);
                  const locked = s.completed;
                  return (
                    <div key={s.id}>
                      <div className={cn('flex items-center gap-1.5 rounded-xl p-1.5 transition-colors duration-300 sm:gap-2', locked ? 'bg-primary-soft' : 'bg-soft')}>
                        <span className="num grid h-8 w-5 shrink-0 place-items-center text-xs font-semibold text-muted">{s.setNumber}</span>
                        <CircularRepPicker
                          value={d.target}
                          min={range.min}
                          max={range.max}
                          step={range.step}
                          maxTicks={range.maxTicks}
                          unit={range.unit}
                          disabled={locked}
                          aria-label={`Target ${u.label.toLowerCase()}, set ${s.setNumber}`}
                          onChange={(n) => saveRepField(ex, s, 'targetReps', n)}
                        />
                        {ex.exercise.weighted && (
                          <CircularRepPicker
                            value={(() => {
                              const w = num(d.weight);
                              return Number.isFinite(w) ? w : null;
                            })()}
                            min={5}
                            max={100}
                            step={5}
                            maxTicks={7}
                            decimals={1}
                            unit="kg"
                            disabled={locked}
                            aria-label={`Weight in kg, set ${s.setNumber}`}
                            onChange={(n) => patchDraft(s.id, { weight: String(n) }, s)}
                          />
                        )}
                        <CircularRepPicker
                          value={d.reps}
                          min={range.min}
                          max={range.max}
                          step={range.step}
                          maxTicks={range.maxTicks}
                          unit={range.unit}
                          disabled={locked}
                          aria-label={`Actual ${u.label.toLowerCase()}, set ${s.setNumber}`}
                          onChange={(n) => saveRepField(ex, s, 'actualReps', n)}
                        />
                        <button
                          type="button"
                          onClick={() => toggleSet(ex, s)}
                          disabled={busySet === s.id}
                          aria-pressed={locked}
                          aria-label={locked ? `Undo set ${s.setNumber}` : `Complete set ${s.setNumber}`}
                          className={cn(
                            'grid h-9 w-9 shrink-0 place-items-center rounded-full ring-1 transition duration-200 active:scale-95',
                            locked ? 'bg-primary text-on-primary ring-primary' : 'bg-surface text-muted ring-line hover:text-ink',
                          )}
                        >
                          {busySet === s.id ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" aria-hidden />}
                        </button>
                      </div>
                      {locked && s.restSeconds != null && (
                        <p className="num px-2 pt-0.5 text-[11px] text-muted">Rested {clock(s.restSeconds)}</p>
                      )}
                      {rowError?.id === s.id && <p className="px-2 pt-0.5 text-xs text-danger" role="alert">{rowError.msg}</p>}
                    </div>
                  );
                })}
              </div>

              <Button variant="ghost" size="sm" className="mt-1" onClick={() => addSet(ex)} icon={<Plus className="h-3.5 w-3.5" aria-hidden />}>
                Add set
              </Button>
            </Surface>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-2 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 sm:px-5">
          {rest && (
            <RestPanel
              endsAt={rest.endsAt}
              total={rest.total}
              onChange={(delta) => setRest((r) => (r ? { endsAt: r.endsAt + delta * 1000, total: Math.max(15, r.total + delta) } : r))}
              onSkip={() => setRest(null)}
            />
          )}
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="num mb-1.5 text-sm text-muted">{setsDone} of {setsTotal} sets</p>
              <ProgressBar value={setsTotal ? (setsDone / setsTotal) * 100 : 0} />
            </div>
            <Button onClick={() => { setErr(null); setSheet('finish'); }} disabled={setsDone === 0}>Finish</Button>
          </div>
        </div>
      </div>

      <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} title="Finish workout?">
        <p className="text-muted">
          {setsDone} of {setsTotal} sets done. Unfinished sets are left out of your history.
        </p>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-medium">Notes (optional)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="How did it feel?"
            className="w-full resize-none rounded-xl bg-soft p-3 text-base ring-1 ring-transparent focus:ring-primary"
          />
        </label>
        {err && <div className="mt-3"><Notice>{err}</Notice></div>}
        <div className="mt-5 flex flex-col gap-2">
          <Button size="lg" loading={busy} onClick={finish}>Save workout</Button>
          <Button variant="ghost" onClick={() => setSheet('discard')}>Discard this workout</Button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'discard'} onClose={() => setSheet(null)} title="Discard workout?">
        <p className="text-muted">Everything you logged in this workout will be deleted.</p>
        <div className="mt-5 flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setSheet('finish')}>Go back</Button>
          <Button variant="danger" className="flex-1" loading={busy} onClick={discard}>Discard</Button>
        </div>
      </Sheet>
    </div>
  );
}
