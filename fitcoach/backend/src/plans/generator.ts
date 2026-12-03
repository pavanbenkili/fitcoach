import { Exercise } from '../db/entities';

/**
 * Rule-based workout plan generator (no AI needed).
 *
 * 1. Filter the exercise library down to what THIS user can do (equipment, experience level, injuries).
 * 2. Choose a weekly split from days/week + goal (full body, upper/lower, push/pull/legs, cardio days).
 * 3. Fill each day's muscle-group slots with the best-scoring exercises.
 * 4. Prescribe sets / reps / rest from the goal and experience level.
 *
 * The AI coach later adjusts this plan through approved "proposals".
 */

export interface GenProfile {
  goal: string;
  experience: string;
  daysPerWeek: number;
  sessionMinutes: number;
  injuries: string[];
  location: string;
}
export interface GenExercise {
  exerciseId: string;
  sets: number;
  repMin: number; // reps, or seconds for time based exercises
  repMax: number;
  restSeconds: number;
}
export interface GenDay {
  name: string;
  focus: string;
  weekday: number; // 0 = Monday
  exercises: GenExercise[];
}
export interface GenPlan {
  name: string;
  days: GenDay[];
}

export const LEVEL: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };
export const GOAL_LABEL: Record<string, string> = {
  muscle: 'Muscle Building',
  strength: 'Strength',
  cardio: 'Cardio & Endurance',
  fat_loss: 'Fat Loss',
  general: 'General Fitness',
};

// Which weekdays (0 = Mon) to train on, by days per week.
const WEEKDAYS: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

/** Exercises this user can really do: has ALL the equipment, level fits, no injury conflict. */
export function availableExercises(
  all: Exercise[],
  equipmentKeys: string[],
  experience: string,
  injuries: string[],
): Exercise[] {
  const have = new Set([...equipmentKeys, 'bodyweight']);
  const level = LEVEL[experience] ?? 0;
  const injured = new Set(injuries);
  return all.filter(
    (e) =>
      e.equipment.split(',').every((k) => have.has(k)) &&
      (LEVEL[e.difficulty] ?? 0) <= level &&
      !e.stress.split(',').some((s) => s && injured.has(s)),
  );
}

interface Slot {
  m: string; // muscle group
  c?: boolean; // prefer a compound lift
}
interface DayTemplate {
  name: string;
  focus: string;
  slots: Slot[];
  cardio?: 'steady' | 'interval';
}

const TEMPLATES: Record<string, DayTemplate> = {
  push: {
    name: 'Push',
    focus: 'Chest, shoulders & triceps',
    slots: [{ m: 'chest', c: true }, { m: 'shoulders', c: true }, { m: 'chest' }, { m: 'triceps' }, { m: 'shoulders' }, { m: 'triceps' }],
  },
  pull: {
    name: 'Pull',
    focus: 'Back & biceps',
    slots: [{ m: 'back', c: true }, { m: 'back', c: true }, { m: 'back' }, { m: 'biceps' }, { m: 'shoulders' }, { m: 'biceps' }],
  },
  legs: {
    name: 'Legs',
    focus: 'Quads, hamstrings, glutes & calves',
    slots: [{ m: 'quads', c: true }, { m: 'hamstrings', c: true }, { m: 'glutes' }, { m: 'quads' }, { m: 'calves' }, { m: 'core' }],
  },
  upper_a: {
    name: 'Upper Body A',
    focus: 'Chest, back & shoulders',
    slots: [{ m: 'chest', c: true }, { m: 'back', c: true }, { m: 'shoulders', c: true }, { m: 'back' }, { m: 'biceps' }, { m: 'triceps' }],
  },
  upper_b: {
    name: 'Upper Body B',
    focus: 'Back, chest & arms',
    slots: [{ m: 'back', c: true }, { m: 'chest', c: true }, { m: 'shoulders' }, { m: 'chest' }, { m: 'triceps' }, { m: 'biceps' }],
  },
  lower_a: {
    name: 'Lower Body A',
    focus: 'Quads, hamstrings & core',
    slots: [{ m: 'quads', c: true }, { m: 'hamstrings', c: true }, { m: 'glutes' }, { m: 'calves' }, { m: 'core' }, { m: 'core' }],
  },
  lower_b: {
    name: 'Lower Body B',
    focus: 'Glutes, quads & core',
    slots: [{ m: 'glutes', c: true }, { m: 'quads', c: true }, { m: 'hamstrings' }, { m: 'quads' }, { m: 'calves' }, { m: 'core' }],
  },
  full_a: {
    name: 'Full Body A',
    focus: 'Whole body',
    slots: [{ m: 'quads', c: true }, { m: 'chest', c: true }, { m: 'back', c: true }, { m: 'shoulders' }, { m: 'hamstrings' }, { m: 'core' }],
  },
  full_b: {
    name: 'Full Body B',
    focus: 'Whole body',
    slots: [{ m: 'hamstrings', c: true }, { m: 'back', c: true }, { m: 'chest', c: true }, { m: 'glutes' }, { m: 'biceps' }, { m: 'core' }],
  },
  full_c: {
    name: 'Full Body C',
    focus: 'Whole body',
    slots: [{ m: 'quads', c: true }, { m: 'shoulders', c: true }, { m: 'back', c: true }, { m: 'chest' }, { m: 'triceps' }, { m: 'core' }],
  },
  cardio_steady: {
    name: 'Steady Cardio',
    focus: 'Endurance & heart health',
    slots: [{ m: 'core' }, { m: 'core' }],
    cardio: 'steady',
  },
  cardio_interval: {
    name: 'Interval Cardio',
    focus: 'Conditioning & fat burn',
    slots: [{ m: 'core' }],
    cardio: 'interval',
  },
};

function splitFor(goal: string, level: number, days: number): string[] {
  if (goal === 'cardio') {
    const strengthDays = days >= 5 ? 2 : 1;
    const strengthAt = strengthDays === 1 ? [1] : [1, 3];
    const out: string[] = [];
    let c = 0;
    for (let i = 0; i < days; i++) {
      if (strengthAt.includes(i)) out.push(strengthAt.indexOf(i) === 0 ? 'full_a' : 'full_b');
      else out.push(c++ % 2 === 0 ? 'cardio_steady' : 'cardio_interval');
    }
    return out;
  }
  if (days <= 2) return ['full_a', 'full_b'];
  if (days === 3) {
    return level >= 1 && (goal === 'muscle' || goal === 'strength') ? ['push', 'pull', 'legs'] : ['full_a', 'full_b', 'full_c'];
  }
  if (days === 4) return ['upper_a', 'lower_a', 'upper_b', 'lower_b'];
  if (days === 5) return ['push', 'pull', 'legs', 'upper_a', 'lower_a'];
  return ['push', 'pull', 'legs', 'push', 'pull', 'legs'];
}

interface Ctx {
  pool: Exercise[];
  level: number;
  goal: string;
  weekUsed: Set<string>;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function pickStrength(slot: Slot, ctx: Ctx, dayUsed: Set<string>): Exercise | undefined {
  let best: Exercise | undefined;
  let bestScore = -Infinity;
  for (const e of ctx.pool) {
    if (e.type !== 'strength' || e.muscle !== slot.m || dayUsed.has(e.id)) continue;
    let s = Math.random() * 1.2; // variety between regenerations
    if (slot.c) s += e.compound ? 3 : 0;
    else s += e.compound ? 0.4 : 0.7;
    const d = LEVEL[e.difficulty] ?? 0;
    s += d === ctx.level ? 0.8 : 0.4;
    if (ctx.level === 0) {
      if (e.equipment.includes('barbell')) s -= 1; // beginners: machines & dumbbells first
      else s += 0.5;
    } else if (e.equipment.includes('barbell') && (ctx.goal === 'strength' || ctx.goal === 'muscle')) {
      s += 1;
    }
    // Bands and bodyweight moves are great when that is all you have, but weights and machines
    // load muscles better, so use them first when the user owns them.
    if (e.equipment === 'resistance_band') s -= 1.2;
    if (e.equipment === 'bodyweight' && ctx.level >= 1 && e.metric === 'reps') s -= 0.6;
    if (e.metric === 'time') s -= 0.8; // prefer rep based work, holds only if needed
    if (ctx.weekUsed.has(e.id)) s -= 2; // keep the week varied
    if (s > bestScore) {
      best = e;
      bestScore = s;
    }
  }
  return best;
}

function pickCardio(style: 'steady' | 'interval', ctx: Ctx, exclude: Set<string>): Exercise | undefined {
  const type = style === 'steady' ? 'steady_cardio' : 'interval_cardio';
  let best: Exercise | undefined;
  let bestScore = -Infinity;
  for (const e of ctx.pool) {
    if (e.type !== type || exclude.has(e.id)) continue;
    let s = Math.random();
    if (e.equipment !== 'bodyweight') s += 0.8; // use the user's machines when they have them
    if (ctx.weekUsed.has(e.id)) s -= 1;
    if (s > bestScore) {
      best = e;
      bestScore = s;
    }
  }
  return best;
}

/**
 * Single target reps from exercise difficulty / load:
 * heavy (advanced or heavy compound strength) -> under 10
 * medium (intermediate) -> around 12
 * easy (beginner / bodyweight / bands) -> around 15
 */
export function targetRepsFor(goal: string, e: Exercise, level: number): number {
  const light = e.equipment === 'bodyweight' || e.equipment === 'resistance_band';
  const heavy = e.difficulty === 'advanced' || (e.compound && (goal === 'strength' || e.difficulty === 'intermediate') && !light);
  if (heavy) {
    if (goal === 'strength' && e.compound) return level >= 2 ? 5 : 6;
    return 8;
  }
  if (e.difficulty === 'beginner' || light || level === 0) return 15;
  if (e.difficulty === 'intermediate') return goal === 'muscle' ? 12 : 10;
  return 12;
}

/** Sets / reps / rest for a rep based exercise. Target and range share the same difficulty-based value. */
function scheme(goal: string, e: Exercise, level: number): GenExercise {
  const comp = e.compound;
  const target = targetRepsFor(goal, e, level);
  let sets: number;
  let rest: number;
  switch (goal) {
    case 'strength':
      [sets, rest] = comp ? [4, 180] : [3, 90];
      break;
    case 'muscle':
      [sets, rest] = comp ? [4, 120] : [3, 75];
      break;
    case 'cardio':
      [sets, rest] = [3, 45];
      break;
    default: // fat_loss, general
      [sets, rest] = comp ? [3, 75] : [3, 60];
  }
  if (level === 0) sets = Math.min(sets, 3);
  const light = e.equipment === 'bodyweight' || e.equipment === 'resistance_band';
  if (light) rest = Math.min(rest, 90);
  // Keep a tight display range around the single target (heavy stays under 10).
  const span = target <= 8 ? 1 : 2;
  const repMin = Math.max(1, target - span);
  const repMax = target;
  return { exerciseId: e.id, sets, repMin, repMax, restSeconds: rest };
}

const holdRx = (e: Exercise, level: number): GenExercise => ({
  exerciseId: e.id,
  sets: 3,
  repMin: [20, 30, 45][level],
  repMax: [30, 45, 60][level],
  restSeconds: 45,
});

const steadyRx = (e: Exercise, minutes: number): GenExercise => ({
  exerciseId: e.id,
  sets: 1,
  repMin: minutes * 60,
  repMax: minutes * 60,
  restSeconds: 0,
});

const intervalRx = (e: Exercise, level: number): GenExercise => ({
  exerciseId: e.id,
  sets: level === 0 ? 3 : 4,
  repMin: level === 0 ? 20 : 30,
  repMax: level === 0 ? 30 : 45,
  restSeconds: level === 0 ? 45 : 30,
});

const FALLBACK_MUSCLES = ['core', 'glutes', 'hamstrings', 'quads', 'back', 'chest', 'shoulders', 'triceps', 'biceps', 'calves'];

/** Estimated minutes for one prescribed exercise (work time + rest). */
function minutesOf(rx: GenExercise, e: Exercise): number {
  if (e.type === 'steady_cardio') return rx.repMax / 60;
  if (e.metric === 'time') return (rx.sets * (rx.repMax + rx.restSeconds)) / 60;
  return (rx.sets * (40 + rx.restSeconds)) / 60;
}

function rxFor(e: Exercise, ctx: Ctx): GenExercise {
  return e.metric === 'time' ? holdRx(e, ctx.level) : scheme(ctx.goal, e, ctx.level);
}

function buildDay(tpl: DayTemplate, ctx: Ctx, minutes: number): GenExercise[] {
  const out: GenExercise[] = [];
  const dayUsed = new Set<string>();
  const use = (e: Exercise, rx: GenExercise) => {
    dayUsed.add(e.id);
    ctx.weekUsed.add(e.id);
    out.push(rx);
  };

  // Cardio days
  if (tpl.cardio === 'steady') {
    const minutesOfCardio = clamp(Math.round((minutes - 15) / 5) * 5, 20, 50);
    const c = pickCardio('steady', ctx, dayUsed);
    if (c) use(c, steadyRx(c, minutesOfCardio));
  } else if (tpl.cardio === 'interval') {
    for (let i = 0; i < 3; i++) {
      const c = pickCardio('interval', ctx, dayUsed);
      if (c) use(c, intervalRx(c, ctx.level));
    }
  }

  // Strength slots: keep adding exercises until the session time budget is used up.
  const finisherMin = ctx.goal === 'strength' || ctx.goal === 'cardio' ? 0 : minutes >= 40 ? (ctx.goal === 'fat_loss' ? 15 : 10) : 0;
  const budget = minutes - 8 - finisherMin; // ~8 min warm-up
  let used = 0;
  let added = 0;
  const tryAdd = (e: Exercise): boolean => {
    const rx = rxFor(e, ctx);
    const t = minutesOf(rx, e);
    if (!tpl.cardio && added >= 3 && used + t > budget) return false;
    use(e, rx);
    used += t;
    added++;
    return true;
  };
  for (const slot of tpl.slots) {
    const e = pickStrength(slot, ctx, dayUsed);
    if (!e) continue;
    if (!tryAdd(e)) break;
  }
  // Too few exercises (injuries and/or little equipment removed a muscle group)? Borrow from others
  // so the user still gets every training day they asked for.
  if (!tpl.cardio && added < 3) {
    for (const m of FALLBACK_MUSCLES) {
      if (added >= 3) break;
      const e = pickStrength({ m }, ctx, dayUsed);
      if (e) tryAdd(e);
    }
  }

  // Cardio finisher on strength days (muscle / fat loss / general)
  if (!tpl.cardio && finisherMin > 0) {
    const steady = pickCardio('steady', ctx, dayUsed);
    if (steady) use(steady, steadyRx(steady, finisherMin));
    else {
      const iv = pickCardio('interval', ctx, dayUsed);
      if (iv) use(iv, intervalRx(iv, ctx.level));
    }
  }
  // Cool-down block after interval days
  if (tpl.cardio === 'interval' && minutes >= 40) {
    const steady = pickCardio('steady', ctx, dayUsed);
    if (steady) use(steady, steadyRx(steady, 10));
  }
  return out;
}

export function generatePlan(profile: GenProfile, equipmentKeys: string[], all: Exercise[]): GenPlan {
  const level = LEVEL[profile.experience] ?? 0;
  const pool = availableExercises(all, equipmentKeys, profile.experience, profile.injuries);
  const ctx: Ctx = { pool, level, goal: profile.goal, weekUsed: new Set() };

  const keys = splitFor(profile.goal, level, profile.daysPerWeek);
  const weekdays = WEEKDAYS[profile.daysPerWeek] ?? WEEKDAYS[3];

  const total = new Map<string, number>();
  keys.forEach((k) => total.set(k, (total.get(k) ?? 0) + 1));
  const seen = new Map<string, number>();

  const days: GenDay[] = [];
  keys.forEach((key, i) => {
    const tpl = TEMPLATES[key];
    let name = tpl.name;
    if ((total.get(key) ?? 0) > 1) {
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      name += ` ${String.fromCharCode(64 + n)}`; // Push A, Push B
    }
    const exercises = buildDay(tpl, ctx, profile.sessionMinutes);
    if (exercises.length) days.push({ name, focus: tpl.focus, weekday: weekdays[i], exercises });
  });

  return {
    name: `${GOAL_LABEL[profile.goal] ?? 'Training'}, ${profile.daysPerWeek} days a week`,
    days,
  };
}
