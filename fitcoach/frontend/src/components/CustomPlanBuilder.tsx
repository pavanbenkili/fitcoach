'use client';

import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { capitalize, WEEKDAYS_LONG } from '@/lib/format';
import type { Exercise, Me, Plan } from '@/lib/types';
import { CircularRepPicker, closeAllNumberPickers } from './CircularRepPicker';
import { Button, Field, Notice, inputClass } from './ui';

interface DraftEx {
  key: string;
  exerciseId: string;
  name: string;
  muscle: string;
  equipment: string[];
  sets: number;
  targetReps: number;
  restSeconds: number;
}

interface DraftDay {
  weekday: number;
  name: string;
  focus: string;
  exercises: DraftEx[];
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function draftFromPlan(plan: Plan | null | undefined): { name: string; days: DraftDay[] } {
  if (!plan?.days?.length) return { name: '', days: [] };
  return {
    name: plan.name,
    days: plan.days.map((d) => ({
      weekday: d.weekday,
      name: d.name,
      focus: d.focus || 'Custom',
      exercises: d.exercises.map((pe) => ({
        key: uid(),
        exerciseId: pe.exercise.id,
        name: pe.exercise.name,
        muscle: pe.exercise.muscle,
        equipment: pe.exercise.equipment ?? [],
        sets: pe.sets,
        targetReps: pe.targetReps ?? pe.repMax,
        restSeconds: pe.restSeconds,
      })),
    })),
  };
}

function canDoExercise(ex: Exercise, owned: Set<string>) {
  const keys = ex.equipment?.length ? ex.equipment : ['bodyweight'];
  return keys.every((k) => k === 'bodyweight' || owned.has(k));
}

export function CustomPlanBuilder({
  open,
  onClose,
  onCreated,
  existing,
  /** When set, only this weekday is shown/edited (rest of week kept on save). */
  focusWeekday = null,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (plan: Plan) => void;
  existing?: Plan | null;
  focusWeekday?: number | null;
}) {
  const [name, setName] = useState('');
  const [days, setDays] = useState<DraftDay[]>([]);
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const [ownedKeys, setOwnedKeys] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [addFor, setAddFor] = useState<number | null>(null);
  const dragEx = useRef<{ weekday: number; index: number } | null>(null);
  const dragDay = useRef<number | null>(null);
  const [dropEx, setDropEx] = useState<{ weekday: number; index: number } | null>(null);
  const [dropDay, setDropDay] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const singleDay = focusWeekday != null;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    closeAllNumberPickers();
    const seed = draftFromPlan(existing);
    setName(seed.name);
    if (focusWeekday != null) {
      const one = seed.days.find((d) => d.weekday === focusWeekday);
      setDays(
        one
          ? [one]
          : [{ weekday: focusWeekday, name: WEEKDAYS_LONG[focusWeekday], focus: 'Custom', exercises: [] }],
      );
    } else {
      setDays(seed.days);
    }
    setErr(null);
    setQ('');
    setAddFor(null);
    setBusy(false);
    Promise.all([
      api<Exercise[]>('/exercises'),
      api<Me>('/me').catch(() => null),
    ]).then(([exs, me]) => {
      setCatalogue(exs);
      setOwnedKeys(new Set(me?.equipment ?? []));
    }).catch(() => setCatalogue([]));
  }, [open, existing, focusWeekday]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      closeAllNumberPickers();
    };
  }, [open]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = catalogue.filter((e) => e.type === 'strength' && e.metric === 'reps');
    // Always keep the user's custom exercises; filter library by owned equipment when possible.
    const customs = list.filter((e) => e.custom);
    const library = list.filter((e) => !e.custom);
    const matchedLib =
      ownedKeys.size > 0 ? library.filter((e) => canDoExercise(e, ownedKeys)) : library;
    list = [...customs, ...(matchedLib.length > 0 ? matchedLib : library)];
    if (needle) {
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(needle) ||
          e.muscle.includes(needle) ||
          e.equipment.some((k) => k.replace(/_/g, ' ').includes(needle)),
      );
    }
    list = [...list].sort((a, b) => {
      const ac = a.custom ? 0 : 1;
      const bc = b.custom ? 0 : 1;
      if (ac !== bc) return ac - bc;
      if (needle.includes('smith')) {
        const as = a.equipment.includes('smith_machine') ? 0 : 1;
        const bs = b.equipment.includes('smith_machine') ? 0 : 1;
        if (as !== bs) return as - bs;
      }
      return a.name.localeCompare(b.name);
    });
    return list.slice(0, 80);
  }, [catalogue, q, ownedKeys]);

  function toggleWeekday(wd: number) {
    setDays((prev) => {
      const exists = prev.find((d) => d.weekday === wd);
      if (exists) return prev.filter((d) => d.weekday !== wd);
      return [
        ...prev,
        { weekday: wd, name: WEEKDAYS_LONG[wd], focus: 'Custom', exercises: [] },
      ].sort((a, b) => a.weekday - b.weekday);
    });
  }

  /** Only newly added moves take catalog sets/reps/rest — already-scheduled ones stay as drafted. */
  function addExercise(wd: number, ex: Exercise) {
    const sets = Math.max(1, Math.min(10, ex.defaultSets ?? 3));
    const targetReps = Math.max(
      1,
      Math.min(
        50,
        ex.defaultReps ??
          (ex.difficulty === 'advanced' ? 8 : ex.difficulty === 'beginner' ? 15 : 10),
      ),
    );
    const restSeconds = Math.max(0, Math.min(600, ex.defaultRestSeconds ?? 75));

    setDays((prev) =>
      prev.map((d) => {
        if (d.weekday !== wd) return d;
        if (d.exercises.some((e) => e.exerciseId === ex.id)) return d;
        if (d.exercises.length >= 12) return d;
        return {
          ...d,
          exercises: [
            ...d.exercises,
            {
              key: uid(),
              exerciseId: ex.id,
              name: ex.name,
              muscle: ex.muscle,
              equipment: ex.equipment ?? [],
              sets,
              targetReps,
              restSeconds,
            },
          ],
        };
      }),
    );
    setAddFor(null);
    setQ('');
  }

  function updateEx(wd: number, idx: number, patch: Partial<DraftEx>) {
    setDays((prev) =>
      prev.map((d) => {
        if (d.weekday !== wd) return d;
        return { ...d, exercises: d.exercises.map((e, i) => (i === idx ? { ...e, ...patch } : e)) };
      }),
    );
  }

  function removeEx(wd: number, idx: number) {
    setDays((prev) =>
      prev.map((d) => (d.weekday === wd ? { ...d, exercises: d.exercises.filter((_, i) => i !== idx) } : d)),
    );
  }

  function moveExercise(fromWd: number, fromIdx: number, toWd: number, toIdx: number) {
    setDays((prev) => {
      const copy = prev.map((d) => ({ ...d, exercises: [...d.exercises] }));
      const fromDay = copy.find((d) => d.weekday === fromWd);
      const toDay = copy.find((d) => d.weekday === toWd);
      if (!fromDay || !toDay) return prev;
      if (fromIdx < 0 || fromIdx >= fromDay.exercises.length) return prev;
      const [item] = fromDay.exercises.splice(fromIdx, 1);
      const insertAt = Math.max(0, Math.min(toIdx, toDay.exercises.length));
      toDay.exercises.splice(insertAt, 0, item);
      return copy;
    });
  }

  /** Swap day content between two weekday slots (keeps weekday chips correct). */
  function swapDays(fromWeekday: number, toWeekday: number) {
    if (fromWeekday === toWeekday) return;
    setDays((prev) => {
      const a = prev.find((d) => d.weekday === fromWeekday);
      const b = prev.find((d) => d.weekday === toWeekday);
      if (!a || !b) return prev;
      return prev.map((d) => {
        if (d.weekday === fromWeekday) {
          return { ...d, name: b.name, focus: b.focus, exercises: b.exercises.map((e) => ({ ...e, key: uid() })) };
        }
        if (d.weekday === toWeekday) {
          return { ...d, name: a.name, focus: a.focus, exercises: a.exercises.map((e) => ({ ...e, key: uid() })) };
        }
        return d;
      });
    });
  }

  async function save() {
    setErr(null);
    if (name.trim().length < 2) {
      setErr('Give your plan a name (at least 2 characters).');
      return;
    }
    // Merge single-day edits back into the full week so other days stay.
    let daysToSave = days;
    if (singleDay && existing?.days?.length) {
      const edited = days[0];
      if (!edited) {
        setErr('Nothing to save for this day.');
        return;
      }
      const merged: DraftDay[] = existing.days.map((d) => {
        if (d.weekday !== edited.weekday) {
          return {
            weekday: d.weekday,
            name: d.name,
            focus: d.focus || 'Custom',
            exercises: d.exercises.map((pe) => ({
              key: uid(),
              exerciseId: pe.exercise.id,
              name: pe.exercise.name,
              muscle: pe.exercise.muscle,
              equipment: pe.exercise.equipment ?? [],
              sets: pe.sets,
              targetReps: pe.targetReps ?? pe.repMax,
              restSeconds: pe.restSeconds,
            })),
          };
        }
        return edited;
      });
      if (!merged.some((d) => d.weekday === edited.weekday)) merged.push(edited);
      daysToSave = merged.sort((a, b) => a.weekday - b.weekday);
    }
    if (!daysToSave.length) {
      setErr('Pick at least one training day.');
      return;
    }
    if (daysToSave.some((d) => !d.exercises.length)) {
      setErr('Add at least one exercise to every selected day.');
      return;
    }
    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        days: daysToSave.map((d) => ({
          weekday: Number(d.weekday),
          name: (d.name || '').trim() || WEEKDAYS_LONG[d.weekday],
          focus: (d.focus || '').trim() || 'Custom',
          exercises: d.exercises.map((e) => ({
            exerciseId: e.exerciseId,
            sets: Math.max(1, Math.round(Number(e.sets)) || 1),
            targetReps: Math.max(1, Math.round(Number(e.targetReps)) || 1),
            restSeconds: Math.max(0, Math.round(Number(e.restSeconds)) || 0),
          })),
        })),
      };
      await api<Plan>('/plans/custom', { method: 'POST', body });
      const fresh = await api<Plan | null>('/plans/active');
      if (!fresh) throw new Error('Plan saved but could not be loaded. Refresh the page.');
      onCreated(fresh);
      onClose();
    } catch (e) {
      setErr((e as Error).message || 'Could not save the plan.');
    } finally {
      setBusy(false);
    }
  }

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex flex-col bg-bg"
      role="dialog"
      aria-modal="true"
      aria-label="Design your plan"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-line/50 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold sm:text-lg">
              {singleDay
                ? `Edit ${WEEKDAYS_LONG[focusWeekday!]}`
                : existing
                  ? 'Edit your plan'
                  : 'Design your plan'}
            </h2>
            <p className="text-[10px] text-muted sm:text-[11px]">
              {singleDay ? 'Only this day — other days stay as they are' : 'You build every day — drag to reorder'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-auto min-h-0 w-full max-w-lg flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:space-y-4 sm:px-5 sm:py-4">
          <Field label="Plan name" htmlFor="plan-name">
            <input
              id="plan-name"
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Gym push / pull"
              maxLength={80}
            />
          </Field>

          {!singleDay && (
            <div>
              <p className="mb-1.5 text-xs font-medium sm:mb-2 sm:text-sm">Training days</p>
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {WEEKDAYS_LONG.map((label, wd) => {
                  const on = days.some((d) => d.weekday === wd);
                  return (
                    <button
                      key={wd}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleWeekday(wd)}
                      className={cn(
                        'h-8 rounded-full px-2.5 text-xs font-medium ring-1 transition sm:h-9 sm:px-3 sm:text-sm',
                        on ? 'bg-primary text-on-primary ring-primary' : 'bg-soft text-ink ring-transparent',
                      )}
                    >
                      {label.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {days.length === 0 && (
            <p className="rounded-xl bg-soft/80 px-3 py-4 text-center text-sm text-muted">
              Tap days above, then add the exercises you want for each one.
            </p>
          )}

          {days.map((d) => (
            <div
              key={d.weekday}
              onDragOver={(e) => {
                if (dragDay.current == null && dragEx.current == null) return;
                e.preventDefault();
                if (dragDay.current != null) setDropDay(d.weekday);
              }}
              onDragLeave={() => setDropDay((cur) => (cur === d.weekday ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragDay.current != null) {
                  swapDays(dragDay.current, d.weekday);
                  dragDay.current = null;
                  setDropDay(null);
                  return;
                }
                if (dragEx.current != null && dragEx.current.weekday !== d.weekday) {
                  moveExercise(dragEx.current.weekday, dragEx.current.index, d.weekday, d.exercises.length);
                  dragEx.current = null;
                  setDropEx(null);
                }
              }}
              className={cn(
                'rounded-2xl bg-soft/70 p-2.5 ring-1 ring-line/40 transition sm:p-3',
                dropDay === d.weekday && 'ring-2 ring-primary',
              )}
            >
              <div className="mb-1.5 flex items-center gap-1.5 sm:mb-2 sm:gap-2">
                <span
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    dragDay.current = d.weekday;
                  }}
                  onDragEnd={() => {
                    dragDay.current = null;
                    setDropDay(null);
                  }}
                  className="cursor-grab touch-none text-muted active:cursor-grabbing"
                  aria-hidden
                  title="Drag to swap with another day"
                >
                  <GripVertical className="h-4 w-4" />
                </span>
                <input
                  className="h-8 min-w-0 flex-1 rounded-lg bg-surface px-2.5 text-sm font-semibold ring-1 ring-transparent focus:ring-primary sm:h-9 sm:rounded-xl sm:px-3"
                  value={d.name}
                  onChange={(e) =>
                    setDays((prev) => prev.map((x) => (x.weekday === d.weekday ? { ...x, name: e.target.value } : x)))
                  }
                  aria-label={`${WEEKDAYS_LONG[d.weekday]} day name`}
                />
                <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted sm:text-xs">
                  {WEEKDAYS_LONG[d.weekday].slice(0, 3)} · {d.exercises.length}
                </span>
              </div>

              <ul className="space-y-1.5 sm:space-y-2">
                {d.exercises.map((e, idx) => (
                  <li
                    key={e.key}
                    onDragOver={(ev) => {
                      if (dragEx.current == null) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      setDropEx({ weekday: d.weekday, index: idx });
                    }}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      if (dragEx.current) {
                        moveExercise(dragEx.current.weekday, dragEx.current.index, d.weekday, idx);
                      }
                      dragEx.current = null;
                      setDropEx(null);
                    }}
                    className={cn(
                      'rounded-xl bg-surface p-2 transition sm:p-2.5',
                      dropEx?.weekday === d.weekday && dropEx.index === idx && 'ring-2 ring-primary',
                    )}
                  >
                    <div className="flex items-start gap-1.5 sm:gap-2">
                      <span
                        draggable
                        onDragStart={(ev) => {
                          ev.stopPropagation();
                          dragEx.current = { weekday: d.weekday, index: idx };
                        }}
                        onDragEnd={() => {
                          dragEx.current = null;
                          setDropEx(null);
                        }}
                        className="mt-0.5 cursor-grab touch-none text-muted active:cursor-grabbing"
                        title="Drag to reorder"
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-snug sm:text-sm">{e.name}</p>
                        <p className="mt-0.5 text-[10px] text-muted sm:text-[11px]">
                          {capitalize(e.muscle)}
                          {e.equipment?.length ? ` · ${e.equipment.map((k) => k.replace(/_/g, ' ')).join(', ')}` : ''}
                        </p>
                      </div>
                      <button type="button" aria-label="Remove" onClick={() => removeEx(d.weekday, idx)} className="shrink-0 text-muted hover:text-danger">
                        <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </button>
                    </div>
                    {/* Rest first, then sets & reps — denser on mobile */}
                    <div className="mt-1.5 grid grid-cols-3 gap-1 pl-5 sm:mt-2 sm:gap-2 sm:pl-6">
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-[9px] font-medium uppercase tracking-wide text-muted sm:text-[10px]">Rest</span>
                        <CircularRepPicker
                          value={e.restSeconds}
                          min={0}
                          max={300}
                          step={5}
                          maxTicks={8}
                          unit="sec"
                          aria-label={`${e.name} rest`}
                          onChange={(n) => updateEx(d.weekday, idx, { restSeconds: n })}
                        />
                      </div>
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-[9px] font-medium uppercase tracking-wide text-muted sm:text-[10px]">Sets</span>
                        <CircularRepPicker
                          value={e.sets}
                          min={1}
                          max={10}
                          step={1}
                          maxTicks={10}
                          unit="sets"
                          aria-label={`${e.name} sets`}
                          onChange={(n) => updateEx(d.weekday, idx, { sets: n })}
                        />
                      </div>
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-[9px] font-medium uppercase tracking-wide text-muted sm:text-[10px]">Reps</span>
                        <CircularRepPicker
                          value={e.targetReps}
                          min={1}
                          max={50}
                          step={1}
                          maxTicks={8}
                          unit="reps"
                          aria-label={`${e.name} reps`}
                          onChange={(n) => updateEx(d.weekday, idx, { targetReps: n })}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {addFor === d.weekday ? (
                <div className="mt-2 rounded-xl bg-surface p-2 ring-1 ring-line/50">
                  <input
                    className="h-9 w-full rounded-lg bg-soft px-3 text-sm"
                    placeholder="Search — your workouts appear first…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    autoFocus
                  />
                  <p className="mt-2 px-1 text-[10px] text-muted">
                    Adds with your Moves catalog sets · reps · rest. Existing exercises stay unchanged.
                  </p>
                  <ul className="mt-1 max-h-48 overflow-y-auto divide-y divide-line/40 sm:max-h-56">
                    {filtered.length === 0 && (
                      <li className="px-1 py-3 text-center text-xs text-muted">
                        No matches. Configure moves under Moves in the bottom nav.
                      </li>
                    )}
                    {filtered.map((ex) => (
                      <li key={ex.id}>
                        <button
                          type="button"
                          className="flex w-full items-start justify-between gap-2 px-1 py-2 text-left hover:bg-soft"
                          onClick={() => addExercise(d.weekday, ex)}
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-medium leading-snug">{ex.name}</span>
                              {ex.custom && (
                                <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary">
                                  Yours
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-muted">
                              {capitalize(ex.muscle)}
                              {ex.equipment?.length
                                ? ` · ${ex.equipment.map((k) => k.replace(/_/g, ' ')).join(', ')}`
                                : ''}
                            </span>
                            <span className="num mt-0.5 block text-[11px] font-semibold text-ink">
                              {ex.defaultSets} sets × {ex.defaultReps} reps · rest {ex.defaultRestSeconds}s
                            </span>
                          </span>
                          <Plus className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Button variant="ghost" size="sm" className="mt-1" onClick={() => setAddFor(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button variant="secondary" size="sm" className="mt-2 w-full sm:w-auto" onClick={() => setAddFor(d.weekday)} icon={<Plus className="h-3.5 w-3.5" />}>
                  Add exercise
                </Button>
              )}
            </div>
          ))}
        </div>

      <div className="shrink-0 border-t border-line/50 bg-bg px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-5">
        <div className="mx-auto max-w-lg space-y-2">
          {err && <Notice>{err}</Notice>}
          <Button type="button" size="lg" className="w-full" loading={busy} onClick={save}>
            Save plan
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
