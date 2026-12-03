import { Plan, PlanDay, PlanExercise } from '../db/entities';
import { serializeExercise } from '../exercises/serialize';

/** Rough session length in minutes (8 min warm-up + working sets + rest), rounded to 5. */
export function estimateMinutes(exercises: PlanExercise[]): number {
  let sec = 8 * 60;
  for (const pe of exercises) {
    const ex = pe.exercise;
    if (ex.type === 'steady_cardio') sec += pe.repMax;
    else if (ex.metric === 'time') sec += pe.sets * (pe.repMax + pe.restSeconds);
    else sec += pe.sets * (40 + pe.restSeconds);
  }
  return Math.max(15, Math.round(sec / 60 / 5) * 5);
}

export function serializeDay(d: PlanDay) {
  const exercises = [...d.exercises].sort((a, b) => a.position - b.position);
  return {
    id: d.id,
    position: d.position,
    weekday: d.weekday,
    name: d.name,
    focus: d.focus,
    estMinutes: estimateMinutes(exercises),
    exercises: exercises.map((pe) => ({
      id: pe.id,
      position: pe.position,
      sets: pe.sets,
      repMin: pe.repMin,
      repMax: pe.repMax,
      targetReps: pe.repMax,
      restSeconds: pe.restSeconds,
      exercise: serializeExercise(pe.exercise),
    })),
  };
}

export function serializePlan(plan: Plan) {
  return {
    id: plan.id,
    name: plan.name,
    goal: plan.goal,
    createdAt: plan.createdAt,
    days: [...plan.days].sort((a, b) => a.position - b.position).map(serializeDay),
  };
}
