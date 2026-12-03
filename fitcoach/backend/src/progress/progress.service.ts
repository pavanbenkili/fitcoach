import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { Plan, Profile, WorkoutSession } from '../db/entities';
import { durationMinutes, sessionTotals } from '../workouts/serialize';

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// "Local" dates: we shift a timestamp by the browser's timezone offset and then only
// read its UTC fields, so week boundaries match what the user sees on their clock.
const toLocal = (d: Date, tz: number) => new Date(d.getTime() - tz * 60_000);
const weekStartMs = (local: Date) =>
  Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const shortLabel = (ms: number) => `${MONTHS[new Date(ms).getUTCMonth()]} ${new Date(ms).getUTCDate()}`;

export interface Insight {
  type: 'good' | 'warn' | 'info';
  text: string;
}

@Injectable()
export class ProgressService {
  constructor(
    @InjectRepository(WorkoutSession) private readonly sessions: Repository<WorkoutSession>,
    @InjectRepository(Profile) private readonly profiles: Repository<Profile>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
  ) {}

  /**
   * All progress numbers are computed here in code (never by the AI): weekly volume,
   * adherence, rest times, estimated 1RM records, streaks, and rule-based insights.
   * @param tz browser timezone offset in minutes (what `new Date().getTimezoneOffset()` returns)
   */
  async summary(userId: string, tz = 0) {
    const now = new Date();
    const nowLocal = toLocal(now, tz);
    const thisWeek = weekStartMs(nowLocal);
    const since = new Date(thisWeek - 25 * 7 * DAY + tz * 60_000);

    const [sessions, profile, plan] = await Promise.all([
      this.sessions.find({
        where: { userId, status: 'completed', completedAt: MoreThanOrEqual(since) },
        relations: { sets: { exercise: true } },
        order: { completedAt: 'ASC' },
      }),
      this.profiles.findOneBy({ userId }),
      this.plans.findOne({ where: { userId, active: true }, order: { createdAt: 'DESC' }, relations: { days: true } }),
    ]);

    // ---- weekly buckets (last 8 weeks) ----
    const buckets = new Map<number, { workouts: number; volume: number; done: number; total: number }>();
    for (let k = 0; k < 26; k++) buckets.set(thisWeek - k * 7 * DAY, { workouts: 0, volume: 0, done: 0, total: 0 });
    const workoutDays = new Set<string>();
    for (const s of sessions) {
      const local = toLocal(s.completedAt!, tz);
      const b = buckets.get(weekStartMs(local));
      const t = sessionTotals(s.sets);
      if (b) {
        b.workouts++;
        b.volume += t.volume;
        b.done += t.setsDone;
        b.total += t.setsTotal;
      }
      workoutDays.add(local.toISOString().slice(0, 10));
    }
    const weekly = Array.from({ length: 8 }, (_, i) => {
      const ms = thisWeek - (7 - i) * 7 * DAY;
      const b = buckets.get(ms)!;
      return {
        weekStart: isoDay(ms),
        label: shortLabel(ms),
        workouts: b.workouts,
        volume: b.volume,
        completion: b.total ? Math.round((b.done / b.total) * 100) : null,
      };
    });

    // ---- this week strip ----
    const nowKey = nowLocal.toISOString().slice(0, 10);
    const plannedWeekdays = new Set((plan?.days ?? []).map((d) => d.weekday));
    const days = Array.from({ length: 7 }, (_, i) => {
      const ms = thisWeek + i * DAY;
      return {
        weekday: i,
        label: DAY_LABELS[i],
        date: isoDay(ms),
        planned: plannedWeekdays.has(i),
        done: workoutDays.has(isoDay(ms)),
        isToday: isoDay(ms) === nowKey,
      };
    });
    const thisBucket = buckets.get(thisWeek)!;
    const target = profile?.daysPerWeek ?? 3;

    // ---- streak: consecutive weeks with at least one workout ----
    let w = thisWeek;
    if (!buckets.get(w)!.workouts) w -= 7 * DAY;
    let weekStreak = 0;
    while (buckets.get(w)?.workouts) {
      weekStreak++;
      w -= 7 * DAY;
    }

    // ---- totals, rest time, records ----
    let volume = 0;
    let minutes = 0;
    for (const s of sessions) {
      volume += sessionTotals(s.sets).volume;
      minutes += durationMinutes(s) ?? 0;
    }
    const recentCut = now.getTime() - 30 * DAY;
    let restSum = 0;
    let restPlanned = 0;
    let restCount = 0;
    const best = new Map<string, { exerciseId: string; name: string; weight: number; reps: number; e1rm: number; date: Date }>();
    for (const s of sessions) {
      for (const set of s.sets) {
        if (!set.completed) continue;
        if (set.restSeconds != null && s.completedAt!.getTime() >= recentCut) {
          restSum += set.restSeconds;
          restPlanned += set.restTarget;
          restCount++;
        }
        const wgt = set.actualWeightKg ?? 0;
        const reps = set.actualReps ?? 0;
        if (set.exercise.metric === 'reps' && wgt > 0 && reps > 0 && reps <= 12) {
          const e1rm = wgt * (1 + reps / 30); // Epley estimate
          const cur = best.get(set.exerciseId);
          if (!cur || e1rm >= cur.e1rm) {
            best.set(set.exerciseId, {
              exerciseId: set.exerciseId,
              name: set.exercise.name,
              weight: wgt,
              reps,
              e1rm: Math.round(e1rm * 10) / 10,
              date: s.completedAt!,
            });
          }
        }
      }
    }
    const records = [...best.values()].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 8);
    const avgRestSeconds = restCount ? Math.round(restSum / restCount) : null;
    const avgPlannedRest = restCount ? Math.round(restPlanned / restCount) : null;

    // ---- insights ----
    const insights: Insight[] = [];
    if (sessions.length === 0) {
      insights.push({ type: 'info', text: 'Finish your first workout to unlock progress insights.' });
    } else {
      const last = sessions[sessions.length - 1].completedAt!;
      const daysSince = Math.floor((now.getTime() - last.getTime()) / DAY);
      const weekdayNow = (nowLocal.getUTCDay() + 6) % 7;
      if (daysSince >= 7) {
        insights.push({ type: 'warn', text: `It has been ${daysSince} days since your last workout. Even a short session gets you back on track.` });
      }
      if (thisBucket.workouts >= target) {
        insights.push({ type: 'good', text: 'You hit your weekly workout target. Great consistency!' });
      } else if (weekdayNow >= 4 && thisBucket.workouts < target && daysSince < 7) {
        insights.push({ type: 'warn', text: `${thisBucket.workouts} of ${target} workouts done this week. Try to fit one more in before Sunday.` });
      }
      const lastTwo = [buckets.get(thisWeek)!, buckets.get(thisWeek - 7 * DAY)!];
      const done = lastTwo.reduce((a, b) => a + b.done, 0);
      const total = lastTwo.reduce((a, b) => a + b.total, 0);
      if (total >= 10 && done / total < 0.75) {
        insights.push({ type: 'warn', text: 'You are finishing under 75% of planned sets. Ask your coach to lower the volume a little.' });
      }
      if (avgRestSeconds && avgPlannedRest && avgRestSeconds > avgPlannedRest * 1.5 && restCount >= 6) {
        insights.push({ type: 'info', text: `Your rests average about ${avgRestSeconds}s versus ${avgPlannedRest}s planned. Shorter rests keep sessions efficient.` });
      }
      const fresh = records.find((r) => now.getTime() - r.date.getTime() < 7 * DAY);
      if (fresh) {
        insights.push({ type: 'good', text: `Strong work on ${fresh.name}: ${fresh.weight} kg x ${fresh.reps} (est. max ${fresh.e1rm} kg).` });
      }
    }

    // ---- target vs actual reps (last up to 8 completed sessions) ----
    const recentSessions = [...sessions].slice(-8);
    const repsTrend = recentSessions
      .map((s) => {
        let targetSum = 0;
        let actualSum = 0;
        let n = 0;
        for (const set of s.sets) {
          if (!set.completed || set.exercise?.metric !== 'reps') continue;
          const target = set.targetReps ?? set.repMax;
          const actual = set.actualReps;
          if (target == null || actual == null) continue;
          targetSum += target;
          actualSum += actual;
          n++;
        }
        if (!n) return null;
        const local = toLocal(s.completedAt!, tz);
        return {
          label: DAY_LABELS[(local.getUTCDay() + 6) % 7],
          target: Math.round(targetSum / n),
          actual: Math.round(actualSum / n),
          name: s.name,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r != null);

    // ---- multi-view performance charts (week / day / exercise / reps) ----
    const todayStart = Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate());
    const byDateMap = new Map<string, { volume: number; setsDone: number; repsSum: number; repsN: number; workouts: number }>();
    for (let i = 13; i >= 0; i--) {
      const ms = todayStart - i * DAY;
      byDateMap.set(isoDay(ms), { volume: 0, setsDone: 0, repsSum: 0, repsN: 0, workouts: 0 });
    }
    const byEx = new Map<
      string,
      {
        exerciseId: string;
        name: string;
        volume: number;
        sets: number;
        repsSum: number;
        targetSum: number;
        targetN: number;
        bestWeight: number;
      }
    >();

    for (const s of sessions) {
      const local = toLocal(s.completedAt!, tz);
      const dayKey = isoDay(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
      const dayBucket = byDateMap.get(dayKey);
      const t = sessionTotals(s.sets);
      if (dayBucket) {
        dayBucket.workouts++;
        dayBucket.volume += t.volume;
        dayBucket.setsDone += t.setsDone;
      }
      for (const set of s.sets) {
        if (!set.completed) continue;
        if (dayBucket && set.actualReps != null && set.exercise?.metric === 'reps') {
          dayBucket.repsSum += set.actualReps;
          dayBucket.repsN++;
        }
        const id = set.exerciseId;
        let row = byEx.get(id);
        if (!row) {
          row = {
            exerciseId: id,
            name: set.exercise?.name ?? 'Exercise',
            volume: 0,
            sets: 0,
            repsSum: 0,
            targetSum: 0,
            targetN: 0,
            bestWeight: 0,
          };
          byEx.set(id, row);
        }
        row.sets++;
        const wgt = set.actualWeightKg ?? 0;
        const reps = set.actualReps ?? 0;
        if (wgt > 0 && reps > 0) row.volume += wgt * reps;
        if (reps > 0 && set.exercise?.metric === 'reps') {
          row.repsSum += reps;
          const target = set.targetReps ?? set.repMax;
          if (target != null) {
            row.targetSum += target;
            row.targetN++;
          }
        }
        if (wgt > row.bestWeight) row.bestWeight = wgt;
      }
    }

    const byDate = [...byDateMap.entries()].map(([date, b]) => ({
      date,
      label: shortLabel(Date.parse(date + 'T00:00:00.000Z')),
      volume: Math.round(b.volume),
      setsDone: b.setsDone,
      workouts: b.workouts,
      avgReps: b.repsN ? Math.round((b.repsSum / b.repsN) * 10) / 10 : null,
    }));

    const byExercise = [...byEx.values()]
      .sort((a, b) => b.volume - a.volume || b.sets - a.sets)
      .slice(0, 10)
      .map((e) => ({
        exerciseId: e.exerciseId,
        name: e.name,
        volume: Math.round(e.volume),
        sets: e.sets,
        avgReps: e.sets ? Math.round((e.repsSum / e.sets) * 10) / 10 : 0,
        bestWeight: Math.round(e.bestWeight * 10) / 10,
      }));

    const byReps = [...byEx.values()]
      .filter((e) => e.targetN >= 2)
      .sort((a, b) => b.sets - a.sets)
      .slice(0, 8)
      .map((e) => ({
        exerciseId: e.exerciseId,
        name: e.name,
        label: e.name.length > 14 ? `${e.name.slice(0, 12)}…` : e.name,
        target: Math.round(e.targetSum / e.targetN),
        actual: Math.round(e.repsSum / e.sets),
      }));

    return {
      totals: {
        workouts: sessions.length,
        volume: Math.round(volume),
        avgRestSeconds,
        avgSessionMin: sessions.length ? Math.round(minutes / sessions.length) : null,
      },
      weekStreak,
      thisWeek: { done: thisBucket.workouts, target, days },
      weekly,
      repsTrend,
      charts: {
        byWeek: weekly.map((w) => ({
          label: w.label,
          weekStart: w.weekStart,
          volume: Math.round(w.volume),
          workouts: w.workouts,
          completion: w.completion,
        })),
        byDate,
        byExercise,
        byReps,
      },
      records,
      insights: insights.slice(0, 3),
    };
  }
}
