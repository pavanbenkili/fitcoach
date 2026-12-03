import { Exercise } from '../db/entities';

// Equipment where you don't load a weight in kg (so the app hides the weight box).
const NO_WEIGHT_EQUIPMENT = new Set([
  'bodyweight',
  'pullup_bar',
  'ab_wheel',
  'dip_station',
  'bench',
  'resistance_band',
  'jump_rope',
  'squat_rack',
  'treadmill',
  'stationary_bike',
  'rowing_machine',
  'elliptical',
]);

function suggestedDefaults(e: Exercise): { sets: number; reps: number; restSeconds: number } {
  if (e.metric === 'time') {
    if (e.type === 'steady_cardio') return { sets: 1, reps: 20, restSeconds: 0 }; // minutes stored as display elsewhere
    return { sets: 3, reps: 30, restSeconds: 45 }; // seconds
  }
  if (e.difficulty === 'advanced') return { sets: 4, reps: 8, restSeconds: 90 };
  if (e.difficulty === 'beginner') return { sets: 3, reps: 12, restSeconds: 60 };
  return { sets: 3, reps: 10, restSeconds: 75 };
}

export type ExerciseRxOverride = {
  defaultSets?: number | null;
  defaultReps?: number | null;
  defaultRestSeconds?: number | null;
};

export function serializeExercise(e: Exercise, override?: ExerciseRxOverride | null) {
  const equipment = e.equipment.split(',').filter(Boolean);
  const suggested = suggestedDefaults(e);
  return {
    id: e.id,
    name: e.name,
    muscle: e.muscle,
    equipment,
    difficulty: e.difficulty,
    type: e.type,
    metric: e.metric,
    compound: e.compound,
    weighted: e.metric === 'reps' && equipment.some((k) => !NO_WEIGHT_EQUIPMENT.has(k)),
    custom: !!e.userId,
    defaultSets: override?.defaultSets ?? e.defaultSets ?? suggested.sets,
    defaultReps: override?.defaultReps ?? e.defaultReps ?? suggested.reps,
    defaultRestSeconds: override?.defaultRestSeconds ?? e.defaultRestSeconds ?? suggested.restSeconds,
  };
}
