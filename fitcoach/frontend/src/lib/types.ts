export type Goal = 'muscle' | 'strength' | 'cardio' | 'fat_loss' | 'general';
export type Experience = 'beginner' | 'intermediate' | 'advanced';

export interface User {
  id: string;
  email: string;
  name: string;
  theme?: 'light' | 'dark';
}

export interface Profile {
  age: number | null;
  gender: string | null;
  heightCm: number;
  weightKg: number;
  experience: Experience;
  goal: Goal;
  location: 'home' | 'gym';
  daysPerWeek: number;
  sessionMinutes: number;
  injuries: string[];
}

export interface Me {
  user: User;
  profile: Profile | null;
  equipment: string[];
}

export interface EquipmentItem {
  key: string;
  name: string;
  category: string;
  homeFriendly: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  muscle: string;
  equipment: string[];
  difficulty: string;
  type: 'strength' | 'steady_cardio' | 'interval_cardio';
  metric: 'reps' | 'time';
  compound: boolean;
  weighted: boolean;
  /** Created by the current user in Profile → My exercises */
  custom?: boolean;
  defaultSets: number;
  defaultReps: number;
  defaultRestSeconds: number;
}

export interface PlanExercise {
  id: string;
  position: number;
  sets: number;
  repMin: number;
  repMax: number;
  targetReps: number;
  restSeconds: number;
  exercise: Exercise;
}

export interface PlanDay {
  id: string;
  position: number;
  weekday: number;
  name: string;
  focus: string;
  estMinutes: number;
  exercises: PlanExercise[];
}

export interface Plan {
  id: string;
  name: string;
  goal: Goal;
  createdAt: string;
  days: PlanDay[];
}

export interface TodayInfo {
  hasPlan: boolean;
  planName?: string;
  today: PlanDay | null;
  next: PlanDay | null;
  activeSession: { id: string; name: string } | null;
}

export interface SetEntry {
  id: string;
  setNumber: number;
  repMin: number;
  repMax: number;
  targetReps: number;
  targetWeightKg: number | null;
  actualReps: number | null;
  actualWeightKg: number | null;
  completed: boolean;
  completedAt: string | null;
  restSeconds: number | null;
}

export interface SessionExercise {
  exercise: Exercise;
  restSeconds: number;
  sets: SetEntry[];
}

export type WorkoutMode = 'auto' | 'normal';

export interface Session {
  id: string;
  name: string;
  status: 'in_progress' | 'completed';
  mode: WorkoutMode;
  planDayId: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMin: number | null;
  notes: string;
  exercises: SessionExercise[];
  totals: { setsDone: number; setsTotal: number; volume: number };
}

export interface HistoryItem {
  id: string;
  name: string;
  startedAt: string;
  completedAt: string;
  durationMin: number | null;
  setsDone: number;
  setsTotal: number;
  volume: number;
}

export interface Insight {
  type: 'good' | 'warn' | 'info';
  text: string;
}

export interface ProgressCharts {
  byWeek: { label: string; weekStart: string; volume: number; workouts: number; completion: number | null }[];
  byDate: {
    date: string;
    label: string;
    volume: number;
    setsDone: number;
    workouts: number;
    avgReps: number | null;
  }[];
  byExercise: {
    exerciseId: string;
    name: string;
    volume: number;
    sets: number;
    avgReps: number;
    bestWeight: number;
  }[];
  byReps: { exerciseId: string; name: string; label: string; target: number; actual: number }[];
}

export interface ProgressSummary {
  totals: { workouts: number; volume: number; avgRestSeconds: number | null; avgSessionMin: number | null };
  weekStreak: number;
  thisWeek: {
    done: number;
    target: number;
    days: { weekday: number; label: string; date: string; planned: boolean; done: boolean; isToday: boolean }[];
  };
  weekly: { weekStart: string; label: string; workouts: number; volume: number; completion: number | null }[];
  repsTrend: { label: string; target: number; actual: number; name?: string }[];
  charts?: ProgressCharts;
  records: { exerciseId: string; name: string; weight: number; reps: number; e1rm: number; date: string }[];
  insights: Insight[];
}

export interface Proposal {
  id: string;
  summary: string;
  status: 'pending' | 'applied' | 'dismissed';
  lines: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  proposals: Proposal[];
}
