import type { Exercise, Goal, PlanExercise } from './types';

export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const GOALS: { key: Goal; title: string; blurb: string }[] = [
  { key: 'muscle', title: 'Build muscle', blurb: 'Add size with steady, progressive training' },
  { key: 'strength', title: 'Get stronger', blurb: 'Heavier lifts, lower reps, longer rests' },
  { key: 'cardio', title: 'Cardio and endurance', blurb: 'Build stamina and a stronger heart' },
  { key: 'fat_loss', title: 'Lose fat', blurb: 'Full body work with extra conditioning' },
  { key: 'general', title: 'Stay fit overall', blurb: 'A balanced mix of strength and cardio' },
];

export const INJURY_AREAS: { key: string; label: string }[] = [
  { key: 'knee', label: 'Knee' },
  { key: 'lower_back', label: 'Lower back' },
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'wrist', label: 'Wrist' },
  { key: 'elbow', label: 'Elbow' },
];

export const CATEGORY_LABEL: Record<string, string> = {
  free_weights: 'Free weights',
  machines: 'Machines and cables',
  cardio: 'Cardio',
  accessories: 'Accessories',
};

export const goalTitle = (g: string) => GOALS.find((x) => x.key === g)?.title ?? g;
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

/** Monday = 0 ... Sunday = 6, in the browser's local time. */
export const localWeekday = () => (new Date().getDay() + 6) % 7;

/** Minutes behind UTC, sent to the API so "this week" matches the user's clock. */
export const tzOffset = () => new Date().getTimezoneOffset();

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** 92 -> "1:32" */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatKg(n: number): string {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}t` : `${Math.round(n).toLocaleString()} kg`;
}

/** How an exercise is measured in the logger. */
export function unitFor(ex: Exercise): { unit: 'reps' | 'sec' | 'min'; factor: number; label: string } {
  if (ex.type === 'steady_cardio') return { unit: 'min', factor: 60, label: 'Minutes' };
  if (ex.metric === 'time') return { unit: 'sec', factor: 1, label: 'Seconds' };
  return { unit: 'reps', factor: 1, label: 'Reps' };
}

/** "3 x 8-12", "3 x 15", "3 x 30-45 sec", "20 min" */
export function prescription(pe: Pick<PlanExercise, 'sets' | 'repMin' | 'repMax' | 'targetReps'>, ex: Exercise): string {
  if (ex.type === 'steady_cardio') return `${Math.round((pe.targetReps ?? pe.repMax) / 60)} min`;
  const target = pe.targetReps ?? pe.repMax;
  if (pe.targetReps != null || pe.repMin === pe.repMax) {
    return `${pe.sets} x ${target}${ex.metric === 'time' ? ' sec' : ''}`;
  }
  const range = `${pe.repMin}-${pe.repMax}`;
  return `${pe.sets} x ${range}${ex.metric === 'time' ? ' sec' : ''}`;
}

/** Target text for a single set row. Prefers a single targetReps when present. */
export function setTarget(repMin: number, repMax: number, ex: Exercise, targetReps?: number | null): string {
  if (ex.type === 'steady_cardio') return `${Math.round((targetReps ?? repMax) / 60)} min`;
  if (targetReps != null && Number.isFinite(targetReps)) {
    return ex.metric === 'time' ? `${targetReps} sec` : `${targetReps} reps`;
  }
  const range = repMin === repMax ? `${repMax}` : `${repMin}-${repMax}`;
  return ex.metric === 'time' ? `${range} sec` : `${range} reps`;
}

export const lbToKg = (lb: number) => lb * 0.45359237;
export const kgToLb = (kg: number) => kg / 0.45359237;
export const ftInToCm = (ft: number, inch: number) => ft * 30.48 + inch * 2.54;
export const cmToFtIn = (cm: number) => {
  const totalIn = cm / 2.54;
  const ft = Math.floor(totalIn / 12);
  return { ft, inch: Math.round(totalIn - ft * 12) };
};
