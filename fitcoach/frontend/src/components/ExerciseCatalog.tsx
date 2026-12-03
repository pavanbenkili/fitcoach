'use client';

import { Check, ChevronDown, Plus, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { capitalize } from '@/lib/format';
import type { Exercise } from '@/lib/types';
import { CircularRepPicker } from './CircularRepPicker';
import { Button, Notice, Segmented, inputClass } from './ui';

/** Display order for category sections. */
const CATEGORY_ORDER = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'cardio',
] as const;

const CATEGORY_LABEL: Record<string, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  quads: 'Quads (front legs)',
  hamstrings: 'Hamstrings (back legs)',
  glutes: 'Glutes',
  calves: 'Calves',
  core: 'Core',
  cardio: 'Cardio',
};

const EQUIPMENT_OPTS = [
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'cable', label: 'Cable' },
  { value: 'smith_machine', label: 'Smith machine' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'resistance_band', label: 'Band' },
  { value: 'machine', label: 'Machine' },
] as const;

type Tab = 'library' | 'mine';

function groupByMuscle(list: Exercise[]): { muscle: string; items: Exercise[] }[] {
  const map = new Map<string, Exercise[]>();
  for (const ex of list) {
    const key = ex.muscle || 'other';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(ex);
  }
  for (const items of map.values()) items.sort((a, b) => a.name.localeCompare(b.name));

  const ordered: { muscle: string; items: Exercise[] }[] = [];
  for (const m of CATEGORY_ORDER) {
    const items = map.get(m);
    if (items?.length) ordered.push({ muscle: m, items });
    map.delete(m);
  }
  for (const [muscle, items] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    ordered.push({ muscle, items });
  }
  return ordered;
}

function RxEditors({
  ex,
  saving,
  onSave,
}: {
  ex: Exercise;
  saving: boolean;
  onSave: (patch: { defaultSets: number; defaultReps: number; defaultRestSeconds: number }) => void;
}) {
  const [sets, setSets] = useState(ex.defaultSets);
  const [reps, setReps] = useState(ex.defaultReps);
  const [rest, setRest] = useState(ex.defaultRestSeconds);

  useEffect(() => {
    setSets(ex.defaultSets);
    setReps(ex.defaultReps);
    setRest(ex.defaultRestSeconds);
  }, [ex.id, ex.defaultSets, ex.defaultReps, ex.defaultRestSeconds]);

  const dirty =
    sets !== ex.defaultSets || reps !== ex.defaultReps || rest !== ex.defaultRestSeconds;

  const isTime = ex.metric === 'time';
  const isCardio = ex.type === 'steady_cardio';

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      {!isCardio && (
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted">Sets</span>
          <CircularRepPicker
            aria-label={`${ex.name} sets`}
            value={sets}
            onChange={setSets}
            min={1}
            max={10}
            step={1}
            className="w-[4.5rem]"
          />
        </label>
      )}
      <label className="block">
        <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted">
          {isCardio ? 'Minutes' : isTime ? 'Seconds' : 'Reps'}
        </span>
        <CircularRepPicker
          aria-label={`${ex.name} ${isCardio ? 'minutes' : isTime ? 'seconds' : 'reps'}`}
          value={reps}
          onChange={setReps}
          min={1}
          max={isCardio ? 120 : isTime ? 180 : 50}
          step={1}
          className="w-[4.5rem]"
        />
      </label>
      {!isCardio && (
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted">Rest (s)</span>
          <CircularRepPicker
            aria-label={`${ex.name} rest seconds`}
            value={rest}
            onChange={setRest}
            min={0}
            max={300}
            step={5}
            className="w-[4.5rem]"
          />
        </label>
      )}
      {dirty && (
        <Button
          size="sm"
          loading={saving}
          className="mb-0.5"
          onClick={() => onSave({ defaultSets: sets, defaultReps: reps, defaultRestSeconds: rest })}
          icon={<Check className="h-3.5 w-3.5" aria-hidden />}
        >
          Use in plans
        </Button>
      )}
    </div>
  );
}

/**
 * Profile exercise catalog: browse by category, search, set default sets/reps/rest
 * that auto-fill when adding exercises in the plan designer.
 */
export function ExerciseCatalog() {
  const [tab, setTab] = useState<Tab>('library');
  const [available, setAvailable] = useState<Exercise[]>([]);
  const [mine, setMine] = useState<Exercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState<string>('chest');
  const [equipment, setEquipment] = useState('bodyweight');
  const [weighted, setWeighted] = useState(false);
  const [sets, setSets] = useState(3);
  const [reps, setReps] = useState(10);
  const [rest, setRest] = useState(75);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [all, own] = await Promise.all([
        api<Exercise[]>('/exercises'),
        api<Exercise[]>('/exercises?mine=1'),
      ]);
      setAvailable(all);
      setMine(own);
      setOpenCats((prev) => {
        if (Object.keys(prev).length) return prev;
        const next: Record<string, boolean> = {};
        for (const m of CATEGORY_ORDER.slice(0, 3)) next[m] = true;
        return next;
      });
    } catch {
      setAvailable([]);
      setMine([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const libraryGroups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = available;
    if (needle) {
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(needle) ||
          e.muscle.includes(needle) ||
          e.equipment.some((k) => k.replace(/_/g, ' ').includes(needle)),
      );
    }
    return groupByMuscle(list);
  }, [available, q]);

  const mineFiltered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return mine;
    return mine.filter(
      (e) =>
        e.name.toLowerCase().includes(needle) ||
        e.muscle.includes(needle) ||
        e.equipment.some((k) => k.replace(/_/g, ' ').includes(needle)),
    );
  }, [mine, q]);

  const mineGroups = useMemo(() => groupByMuscle(mineFiltered), [mineFiltered]);

  const totalShown = (tab === 'library' ? libraryGroups : mineGroups).reduce(
    (n, g) => n + g.items.length,
    0,
  );

  function toggleCat(muscleKey: string) {
    setOpenCats((prev) => ({ ...prev, [muscleKey]: !prev[muscleKey] }));
  }

  function expandAll(groups: { muscle: string }[]) {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.muscle] = true;
    setOpenCats(next);
  }

  function collapseAll() {
    setOpenCats({});
  }

  function applyLocal(updated: Exercise) {
    setAvailable((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setMine((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }

  async function saveRx(
    id: string,
    patch: { defaultSets: number; defaultReps: number; defaultRestSeconds: number },
  ) {
    setSavingId(id);
    setErr(null);
    setBanner(null);
    try {
      const updated = await api<Exercise>(`/exercises/${id}`, { method: 'PATCH', body: patch });
      applyLocal(updated);
      setBanner('Saved — these sets, reps, and rest fill in when you add this move to your plan.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSavingId(null);
    }
  }

  async function add() {
    setErr(null);
    setBanner(null);
    if (name.trim().length < 2) {
      setErr('Enter a name with at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      await api<Exercise>('/exercises', {
        method: 'POST',
        body: {
          name: name.trim(),
          muscle,
          equipment,
          weighted: weighted || equipment !== 'bodyweight',
          difficulty: 'intermediate',
          defaultSets: sets,
          defaultReps: reps,
          defaultRestSeconds: rest,
        },
      });
      setName('');
      setSets(3);
      setReps(10);
      setRest(75);
      setBanner('Exercise saved under My exercises.');
      setTab('mine');
      setOpenCats((prev) => ({ ...prev, [muscle]: true }));
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setErr(null);
    setBanner(null);
    try {
      await api(`/exercises/${id}`, { method: 'DELETE' });
      setMine((prev) => prev.filter((e) => e.id !== id));
      setAvailable((prev) => prev.filter((e) => e.id !== id));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const activeGroups = tab === 'library' ? libraryGroups : mineGroups;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Exercise catalog</h2>
        <p className="mt-1 text-sm text-muted">
          Browse every move by category. Set your preferred sets, reps, and rest — they auto-fill in plan design.
        </p>
      </div>

      <Segmented<Tab>
        label="Catalog views"
        value={tab}
        onChange={setTab}
        className="w-full"
        options={[
          { value: 'library', label: 'All exercises' },
          { value: 'mine', label: 'My exercises' },
        ]}
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          className={`${inputClass} pl-9`}
          placeholder="Search exercises…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search exercises"
        />
      </div>

      {err && <Notice>{err}</Notice>}
      {banner && <Notice tone="info">{banner}</Notice>}

      {tab === 'mine' && (
        <div className="space-y-2 rounded-2xl bg-soft/70 p-3 ring-1 ring-line/40">
          <p className="text-sm font-medium">Add my exercise</p>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">Name</span>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Seated calf raise"
              maxLength={80}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Category</span>
              <select className={inputClass} value={muscle} onChange={(e) => setMuscle(e.target.value)}>
                {CATEGORY_ORDER.filter((m) => m !== 'cardio').map((m) => (
                  <option key={m} value={m}>
                    {CATEGORY_LABEL[m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Equipment</span>
              <select
                className={inputClass}
                value={equipment}
                onChange={(e) => {
                  setEquipment(e.target.value);
                  if (e.target.value !== 'bodyweight') setWeighted(true);
                }}
              >
                {EQUIPMENT_OPTS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Sets</span>
              <input
                className={inputClass}
                type="number"
                min={1}
                max={10}
                value={sets}
                onChange={(e) => setSets(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Reps</span>
              <input
                className={inputClass}
                type="number"
                min={1}
                max={100}
                value={reps}
                onChange={(e) => setReps(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Rest (s)</span>
              <input
                className={inputClass}
                type="number"
                min={0}
                max={600}
                step={5}
                value={rest}
                onChange={(e) => setRest(Math.max(0, Math.min(600, Number(e.target.value) || 0)))}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={weighted}
              onChange={(e) => setWeighted(e.target.checked)}
              className="h-4 w-4 rounded border-line"
            />
            Track weight (kg)
          </label>
          <Button className="w-full" loading={busy} onClick={add} icon={<Plus className="h-4 w-4" aria-hidden />}>
            Save exercise
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {loading ? 'Loading…' : `${totalShown} exercises · ${activeGroups.length} categories`}
        </p>
        <div className="flex gap-2">
          <button type="button" className="text-xs font-semibold text-primary" onClick={() => expandAll(activeGroups)}>
            Expand all
          </button>
          <button type="button" className="text-xs font-semibold text-muted" onClick={collapseAll}>
            Collapse
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading catalog…</p>
      ) : !activeGroups.length ? (
        <p className="rounded-xl bg-soft/50 px-3 py-4 text-center text-sm text-muted">
          {tab === 'mine' ? 'No custom exercises yet. Add one above.' : 'No matches.'}
        </p>
      ) : (
        <div className="space-y-2">
          {activeGroups.map(({ muscle: m, items }) => {
            const open = !!openCats[m] || !!q.trim();
            return (
              <div key={m} className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line/50">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleCat(m)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                >
                  <span className="min-w-0 flex-1 font-semibold">
                    {CATEGORY_LABEL[m] ?? capitalize(m)}
                  </span>
                  <span className="num shrink-0 text-xs text-muted">{items.length}</span>
                  <ChevronDown
                    className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open && 'rotate-180')}
                    aria-hidden
                  />
                </button>
                {open && (
                  <ul className="divide-y divide-line/40 border-t border-line/50">
                    {items.map((ex) => (
                      <li key={ex.id} className="px-3 py-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium leading-snug">{ex.name}</p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {ex.equipment?.length
                                ? ex.equipment.map((k) => k.replace(/_/g, ' ')).join(', ')
                                : 'bodyweight'}
                              {ex.weighted ? ' · kg' : ''}
                              {ex.custom ? ' · yours' : ''}
                            </p>
                          </div>
                          {ex.custom && tab === 'mine' && (
                            <button
                              type="button"
                              aria-label={`Remove ${ex.name}`}
                              onClick={() => remove(ex.id)}
                              className="shrink-0 text-muted hover:text-danger"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <RxEditors
                          ex={ex}
                          saving={savingId === ex.id}
                          onSave={(patch) => saveRx(ex.id, patch)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
