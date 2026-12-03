import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { DATE_TYPE } from './db-types';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) email: string;
  @Column() passwordHash: string;
  @Column() name: string;
  /** light | dark — synced to the client after login */
  @Column({ default: 'light' }) theme: string;
  @CreateDateColumn() createdAt: Date;
}

@Entity('profiles')
export class Profile {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() userId: string;
  @Column({ type: 'integer', nullable: true }) age: number | null;
  @Column({ type: 'varchar', nullable: true }) gender: string | null;
  @Column('float') heightCm: number;
  @Column('float') weightKg: number;
  /** beginner | intermediate | advanced */
  @Column() experience: string;
  /** muscle | strength | cardio | fat_loss | general */
  @Column() goal: string;
  /** home | gym */
  @Column() location: string;
  @Column('integer') daysPerWeek: number;
  @Column('integer') sessionMinutes: number;
  /** comma separated: knee,lower_back,shoulder,wrist,elbow */
  @Column({ default: '' }) injuries: string;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('equipment')
export class Equipment {
  @PrimaryColumn() key: string;
  @Column() name: string;
  /** free_weights | machines | cardio | accessories */
  @Column() category: string;
  @Column({ default: false }) homeFriendly: boolean;
}

@Entity('user_equipment')
export class UserEquipment {
  @PrimaryColumn() userId: string;
  @PrimaryColumn() equipmentKey: string;
}

@Entity('exercises')
@Index(['userId', 'name'], { unique: true })
export class Exercise {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** Empty string = system library; otherwise the owning user's id. */
  @Column({ default: '' }) userId: string;
  @Column() name: string;
  /** chest | back | shoulders | biceps | triceps | quads | hamstrings | glutes | calves | core | cardio */
  @Column() muscle: string;
  /** comma separated equipment keys that are ALL required ("bodyweight" = no equipment) */
  @Column() equipment: string;
  @Column() difficulty: string;
  /** strength | steady_cardio | interval_cardio */
  @Column() type: string;
  /** reps | time (time is stored in seconds) */
  @Column() metric: string;
  @Column({ default: false }) compound: boolean;
  /** comma separated body areas this exercise loads (used to avoid injuries) */
  @Column({ default: '' }) stress: string;
  /** Preferred prescription when adding to a plan (null = derive from difficulty). */
  @Column({ type: 'integer', nullable: true }) defaultSets: number | null;
  @Column({ type: 'integer', nullable: true }) defaultReps: number | null;
  @Column({ type: 'integer', nullable: true }) defaultRestSeconds: number | null;
}

/** Per-user sets/reps/rest overrides for library (and custom) exercises — used when designing a plan. */
@Entity('exercise_user_defaults')
export class ExerciseUserDefault {
  @PrimaryColumn() userId: string;
  @PrimaryColumn() exerciseId: string;
  @Column({ type: 'integer' }) defaultSets: number;
  @Column({ type: 'integer' }) defaultReps: number;
  @Column({ type: 'integer' }) defaultRestSeconds: number;
}

@Entity('plans')
export class Plan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() userId: string;
  @Column() name: string;
  @Column() goal: string;
  @Column({ default: true }) active: boolean;
  @CreateDateColumn() createdAt: Date;
  @OneToMany(() => PlanDay, (d) => d.plan, { cascade: ['insert'] }) days: PlanDay[];
}

@Entity('plan_days')
export class PlanDay {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() planId: string;
  @ManyToOne(() => Plan, (p) => p.days, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'planId' })
  plan: Plan;
  @Column('integer') position: number;
  /** 0 = Monday ... 6 = Sunday */
  @Column('integer') weekday: number;
  @Column() name: string;
  @Column() focus: string;
  @OneToMany(() => PlanExercise, (e) => e.planDay, { cascade: ['insert'] }) exercises: PlanExercise[];
}

@Entity('plan_exercises')
export class PlanExercise {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() planDayId: string;
  @ManyToOne(() => PlanDay, (d) => d.exercises, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'planDayId' })
  planDay: PlanDay;
  @Column() exerciseId: string;
  @ManyToOne(() => Exercise)
  @JoinColumn({ name: 'exerciseId' })
  exercise: Exercise;
  @Column('integer') position: number;
  @Column('integer') sets: number;
  /** reps, or seconds for time-based exercises */
  @Column('integer') repMin: number;
  @Column('integer') repMax: number;
  @Column('integer') restSeconds: number;
}

@Entity('workout_sessions')
export class WorkoutSession {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() userId: string;
  @Column({ type: 'varchar', nullable: true }) planDayId: string | null;
  @Column() name: string;
  /** in_progress | completed */
  @Column({ default: 'in_progress' }) status: string;
  /** auto = timed work+rest; normal = mark sets manually */
  @Column({ default: 'normal' }) mode: string;
  @Column({ type: DATE_TYPE }) startedAt: Date;
  @Column({ type: DATE_TYPE, nullable: true }) completedAt: Date | null;
  @Column({ type: 'text', default: '' }) notes: string;
  @OneToMany(() => SetLog, (s) => s.session, { cascade: ['insert'] }) sets: SetLog[];
}

@Entity('set_logs')
export class SetLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() sessionId: string;
  @ManyToOne(() => WorkoutSession, (s) => s.sets, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: WorkoutSession;
  @Column() exerciseId: string;
  @ManyToOne(() => Exercise)
  @JoinColumn({ name: 'exerciseId' })
  exercise: Exercise;
  @Column('integer') exerciseOrder: number;
  @Column('integer') setNumber: number;
  @Column('integer') repMin: number;
  @Column('integer') repMax: number;
  /** Single target reps (or seconds) for this set, based on exercise difficulty. */
  @Column({ type: 'integer', nullable: true }) targetReps: number | null;
  @Column('integer') restTarget: number;
  @Column({ type: 'float', nullable: true }) targetWeightKg: number | null;
  @Column({ type: 'integer', nullable: true }) actualReps: number | null;
  @Column({ type: 'float', nullable: true }) actualWeightKg: number | null;
  @Column({ default: false }) completed: boolean;
  @Column({ type: DATE_TYPE, nullable: true }) completedAt: Date | null;
  /** rest actually taken before this set, measured by the server */
  @Column({ type: 'integer', nullable: true }) restSeconds: number | null;
}

@Entity('agent_messages')
export class AgentMessage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() userId: string;
  /** user | assistant */
  @Column() role: string;
  @Column({ type: 'text' }) content: string;
  /** comma separated proposal ids created during this reply */
  @Column({ default: '' }) proposalIds: string;
  /** Set in code (millisecond precision) so messages always sort in the order they were sent. */
  @Column({ type: DATE_TYPE }) createdAt: Date;
}

@Entity('proposals')
export class Proposal {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() userId: string;
  @Column({ type: 'text' }) summary: string;
  /** JSON: { ops: [...], lines: [...] } */
  @Column({ type: 'text' }) data: string;
  /** pending | applied | dismissed */
  @Column({ default: 'pending' }) status: string;
  @CreateDateColumn() createdAt: Date;
}

export const ENTITIES = [
  User,
  Profile,
  Equipment,
  UserEquipment,
  Exercise,
  ExerciseUserDefault,
  Plan,
  PlanDay,
  PlanExercise,
  WorkoutSession,
  SetLog,
  AgentMessage,
  Proposal,
];
