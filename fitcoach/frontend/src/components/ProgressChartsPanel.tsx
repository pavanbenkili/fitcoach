'use client';

import { useMemo, useState } from 'react';
import type { ProgressCharts, ProgressSummary } from '@/lib/types';
import { formatKg } from '@/lib/format';
import { BarChart } from './BarChart';
import { DualBarChart } from './DualBarChart';
import { Segmented, Surface } from './ui';

type View = 'week' | 'day' | 'exercise' | 'reps';
type WeekMetric = 'volume' | 'workouts' | 'completion';
type DayMetric = 'volume' | 'sets' | 'reps';
type ExMetric = 'volume' | 'sets' | 'weight';

function shortName(name: string, max = 12) {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/**
 * Distinct progress feature: switch between week / day / exercise / reps views
 * so the user can see performance from every useful angle.
 */
export function ProgressChartsPanel({
  charts,
  fallbackWeekly,
  repsTrend,
}: {
  charts?: ProgressCharts | null;
  fallbackWeekly: ProgressSummary['weekly'];
  repsTrend: ProgressSummary['repsTrend'];
}) {
  const [view, setView] = useState<View>('week');
  const [weekMetric, setWeekMetric] = useState<WeekMetric>('volume');
  const [dayMetric, setDayMetric] = useState<DayMetric>('volume');
  const [exMetric, setExMetric] = useState<ExMetric>('volume');

  const byWeek = charts?.byWeek ?? fallbackWeekly.map((w) => ({
    label: w.label,
    weekStart: w.weekStart,
    volume: Math.round(w.volume),
    workouts: w.workouts,
    completion: w.completion,
  }));
  const byDate = charts?.byDate ?? [];
  const byExercise = charts?.byExercise ?? [];
  const byReps = charts?.byReps ?? [];

  const weekData = useMemo(
    () =>
      byWeek.map((w) => ({
        label: w.label,
        value:
          weekMetric === 'volume'
            ? w.volume
            : weekMetric === 'workouts'
              ? w.workouts
              : w.completion ?? 0,
      })),
    [byWeek, weekMetric],
  );

  const dayData = useMemo(
    () =>
      byDate.map((d) => ({
        label: d.label,
        value:
          dayMetric === 'volume'
            ? d.volume
            : dayMetric === 'sets'
              ? d.setsDone
              : Math.round(d.avgReps ?? 0),
      })),
    [byDate, dayMetric],
  );

  const exerciseData = useMemo(
    () =>
      byExercise.map((e) => ({
        label: shortName(e.name),
        value:
          exMetric === 'volume'
            ? e.volume
            : exMetric === 'sets'
              ? e.sets
              : Math.round(e.bestWeight),
      })),
    [byExercise, exMetric],
  );

  const dualReps =
    byReps.length > 0
      ? byReps.map((r) => ({ label: r.label, target: r.target, actual: r.actual, name: r.name }))
      : repsTrend;

  const hints: Record<View, string> = {
    week: 'How your training load stacks up week by week.',
    day: 'Day-by-day volume, sets, or average reps over the last two weeks.',
    exercise: 'Which lifts carry the most work — volume, set count, or best weight.',
    reps: 'Target vs actual reps by exercise (or by recent session if still warming up).',
  };

  return (
    <Surface className="sm:p-6">
      <div className="mb-1">
        <h2 className="text-base font-semibold sm:text-xl">Performance charts</h2>
        <p className="mt-1 text-xs text-muted sm:text-sm">
          A separate view of your progress — flip between week, day, exercise, and reps.
        </p>
      </div>

      <Segmented<View>
        label="Chart view"
        value={view}
        onChange={setView}
        className="mt-4 w-full"
        options={[
          { value: 'week', label: 'Week' },
          { value: 'day', label: 'Day' },
          { value: 'exercise', label: 'Exercise' },
          { value: 'reps', label: 'Reps' },
        ]}
      />

      <p className="mt-3 text-xs text-muted sm:text-sm">{hints[view]}</p>

      {view === 'week' && (
        <div className="mt-4 space-y-4">
          <Segmented<WeekMetric>
            label="Week metric"
            value={weekMetric}
            onChange={setWeekMetric}
            className="w-full"
            options={[
              { value: 'volume', label: 'Volume' },
              { value: 'workouts', label: 'Workouts' },
              { value: 'completion', label: 'Done %' },
            ]}
          />
          <BarChart
            data={weekData}
            label={`Weekly ${weekMetric}`}
            format={
              weekMetric === 'volume'
                ? (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}t` : String(n))
                : weekMetric === 'completion'
                  ? (n) => `${n}%`
                  : undefined
            }
          />
        </div>
      )}

      {view === 'day' && (
        <div className="mt-4 space-y-4">
          {byDate.length === 0 ? (
            <p className="text-sm text-muted">Finish a few workouts to unlock the day chart.</p>
          ) : (
            <>
              <Segmented<DayMetric>
                label="Day metric"
                value={dayMetric}
                onChange={setDayMetric}
                className="w-full"
                options={[
                  { value: 'volume', label: 'Volume' },
                  { value: 'sets', label: 'Sets' },
                  { value: 'reps', label: 'Avg reps' },
                ]}
              />
              <BarChart
                data={dayData}
                label={`Daily ${dayMetric}`}
                format={
                  dayMetric === 'volume'
                    ? (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}t` : String(n))
                    : undefined
                }
              />
            </>
          )}
        </div>
      )}

      {view === 'exercise' && (
        <div className="mt-4 space-y-4">
          {byExercise.length === 0 ? (
            <p className="text-sm text-muted">Log weighted sets to compare exercises.</p>
          ) : (
            <>
              <Segmented<ExMetric>
                label="Exercise metric"
                value={exMetric}
                onChange={setExMetric}
                className="w-full"
                options={[
                  { value: 'volume', label: 'Volume' },
                  { value: 'sets', label: 'Sets' },
                  { value: 'weight', label: 'Best kg' },
                ]}
              />
              <BarChart
                data={exerciseData}
                label={`Exercise ${exMetric}`}
                format={
                  exMetric === 'volume'
                    ? (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}t` : String(n))
                    : exMetric === 'weight'
                      ? (n) => `${n}`
                      : undefined
                }
              />
              <ul className="divide-y divide-line/40 text-sm">
                {byExercise.slice(0, 5).map((e) => (
                  <li key={e.exerciseId} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0 truncate font-medium">{e.name}</span>
                    <span className="num shrink-0 text-xs text-muted">
                      {formatKg(e.volume)} · {e.sets} sets · avg {e.avgReps} reps
                      {e.bestWeight > 0 ? ` · best ${e.bestWeight} kg` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {view === 'reps' && (
        <div className="mt-4 space-y-3">
          {dualReps.length === 0 ? (
            <p className="text-sm text-muted">Complete strength sets to compare target vs actual reps.</p>
          ) : (
            <>
              <DualBarChart data={dualReps} label="Target versus actual reps" />
              <p className="text-xs text-muted">
                {byReps.length > 0
                  ? 'Bars are per exercise across recent training.'
                  : 'Bars are average reps per set in each recent workout.'}
              </p>
            </>
          )}
        </div>
      )}
    </Surface>
  );
}
