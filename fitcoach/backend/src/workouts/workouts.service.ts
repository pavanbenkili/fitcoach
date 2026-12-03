import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { PlanDay, PlanExercise, SetLog, WorkoutSession } from '../db/entities';
import { serializeExercise } from '../exercises/serialize';
import { UpdateSetDto } from './workouts.dto';
import { durationMinutes, serializeSession, sessionTotals } from './serialize';

const SESSION_RELATIONS = { sets: { exercise: true } } as const;

@Injectable()
export class WorkoutsService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(WorkoutSession) private readonly sessions: Repository<WorkoutSession>,
    @InjectRepository(SetLog) private readonly setLogs: Repository<SetLog>,
    @InjectRepository(PlanDay) private readonly planDays: Repository<PlanDay>,
  ) {}

  private async persistDb() {
    const mgr = (this.ds as any).sqljsManager;
    if (mgr?.saveDatabase) await mgr.saveDatabase();
  }

  private async load(userId: string, id: string) {
    const s = await this.sessions.findOne({ where: { id, userId }, relations: SESSION_RELATIONS });
    if (!s) throw new NotFoundException('Workout not found');
    return s;
  }

  private async loadOpen(userId: string, id: string) {
    const s = await this.sessions.findOneBy({ id, userId });
    if (!s) throw new NotFoundException('Workout not found');
    if (s.status !== 'in_progress') throw new BadRequestException('This workout is already finished');
    return s;
  }

  async get(userId: string, id: string) {
    return serializeSession(await this.load(userId, id));
  }

  async active(userId: string) {
    const s = await this.sessions.findOne({
      where: { userId, status: 'in_progress' },
      relations: SESSION_RELATIONS,
    });
    return s ? serializeSession(s) : null;
  }

  /** Starts a workout from a plan day. If one is already running, it is resumed instead. */
  async start(userId: string, planDayId: string, mode: 'auto' | 'normal' = 'normal') {
    const running = await this.sessions.findOneBy({ userId, status: 'in_progress' });
    if (running) return this.get(userId, running.id);

    const day = await this.planDays.findOne({
      where: { id: planDayId },
      relations: { plan: true, exercises: { exercise: true } },
    });
    if (!day || day.plan.userId !== userId) throw new NotFoundException('Workout day not found');
    if (!day.exercises?.length) {
      throw new BadRequestException('This day has no exercises. Edit your plan and add some first.');
    }

    const sets: SetLog[] = [];
    const exercises = [...day.exercises].sort((a, b) => a.position - b.position);
    for (const [i, pe] of exercises.entries()) {
      const weight = await this.suggestWeight(userId, pe);
      // Prefer the planned top of range as the single target; pre-fill actual to match.
      const targetReps = pe.repMax;
      for (let n = 1; n <= pe.sets; n++) {
        sets.push(
          this.setLogs.create({
            exerciseId: pe.exerciseId,
            exerciseOrder: i,
            setNumber: n,
            repMin: pe.repMin,
            repMax: pe.repMax,
            targetReps,
            restTarget: pe.restSeconds,
            targetWeightKg: weight,
            actualReps: targetReps,
            completed: false,
          }),
        );
      }
    }
    const session = await this.sessions.save(
      this.sessions.create({
        userId,
        planDayId: day.id,
        name: day.name,
        status: 'in_progress',
        mode: mode === 'auto' ? 'auto' : 'normal',
        startedAt: new Date(),
        completedAt: null,
        notes: '',
        sets,
      }),
    );
    await this.persistDb();
    return this.get(userId, session.id);
  }

  /**
   * Progressive overload: look at the last time this exercise was done.
   * - Hit the top of the rep range on every set  -> suggest a small weight increase.
   * - Otherwise                                 -> repeat the same weight.
   */
  private async suggestWeight(userId: string, pe: PlanExercise): Promise<number | null> {
    if (!serializeExercise(pe.exercise).weighted) return null;
    const last = await this.setLogs.findOne({
      where: { exerciseId: pe.exerciseId, completed: true, session: { userId, status: 'completed' } },
      order: { completedAt: 'DESC' },
    });
    if (!last) return null;
    const sets = await this.setLogs.findBy({ sessionId: last.sessionId, exerciseId: pe.exerciseId, completed: true });
    const weight = Math.max(0, ...sets.map((s) => s.actualWeightKg ?? 0));
    if (weight <= 0) return null;
    const hitTop = sets.length >= pe.sets && sets.every((s) => (s.actualReps ?? 0) >= pe.repMax);
    const equipment = pe.exercise.equipment;
    const step = equipment.includes('dumbbell') || equipment.includes('kettlebell') ? 2 : 2.5;
    return hitTop ? weight + step : weight;
  }

  async updateSet(userId: string, sessionId: string, setId: string, dto: UpdateSetDto) {
    await this.loadOpen(userId, sessionId);
    const set = await this.setLogs.findOneBy({ id: setId, sessionId });
    if (!set) throw new NotFoundException('Set not found');

    if (dto.targetReps !== undefined) {
      set.targetReps = dto.targetReps;
      set.repMin = dto.targetReps;
      set.repMax = dto.targetReps;
    }
    if (dto.actualReps !== undefined) set.actualReps = dto.actualReps;
    if (dto.actualWeightKg !== undefined) set.actualWeightKg = dto.actualWeightKg;

    if (dto.completed !== undefined && dto.completed !== set.completed) {
      if (dto.completed) {
        if (!set.actualReps || set.actualReps <= 0) throw new BadRequestException('Enter your reps first');
        const now = new Date();
        // Rest taken = time since the previous completed set of the SAME exercise.
        const prev = await this.setLogs.findOne({
          where: { sessionId, exerciseId: set.exerciseId, completed: true, id: Not(set.id) },
          order: { completedAt: 'DESC' },
        });
        let rest: number | null = null;
        if (prev?.completedAt) {
          const gap = Math.round((now.getTime() - prev.completedAt.getTime()) / 1000);
          if (gap > 0 && gap <= 1200) rest = gap;
        }
        set.completed = true;
        set.completedAt = now;
        set.restSeconds = rest;
      } else {
        set.completed = false;
        set.completedAt = null;
        set.restSeconds = null;
      }
    }
    await this.setLogs.save(set);
    await this.persistDb();
    return this.get(userId, sessionId);
  }

  async addSet(userId: string, sessionId: string, exerciseId: string) {
    await this.loadOpen(userId, sessionId);
    const sets = await this.setLogs.find({ where: { sessionId, exerciseId }, order: { setNumber: 'ASC' } });
    if (!sets.length) throw new NotFoundException('Exercise not found in this workout');
    if (sets.length >= 10) throw new BadRequestException('That is plenty of sets for one exercise');
    const last = sets[sets.length - 1];
    const targetReps = last.targetReps ?? last.repMax;
    await this.setLogs.save(
      this.setLogs.create({
        sessionId,
        exerciseId,
        exerciseOrder: last.exerciseOrder,
        setNumber: last.setNumber + 1,
        repMin: last.repMin,
        repMax: last.repMax,
        targetReps,
        restTarget: last.restTarget,
        targetWeightKg: last.actualWeightKg ?? last.targetWeightKg,
        actualReps: targetReps,
        completed: false,
      }),
    );
    await this.persistDb();
    return this.get(userId, sessionId);
  }

  async finish(userId: string, sessionId: string, notes?: string) {
    const session = await this.loadOpen(userId, sessionId);
    const done = await this.setLogs.countBy({ sessionId, completed: true });
    if (done === 0) {
      throw new BadRequestException('Complete at least one set before finishing, or discard this workout.');
    }
    session.status = 'completed';
    session.completedAt = new Date();
    if (notes) session.notes = notes;
    await this.sessions.save(session);
    await this.persistDb();
    return this.get(userId, sessionId);
  }

  async discard(userId: string, sessionId: string) {
    const session = await this.loadOpen(userId, sessionId);
    await this.sessions.remove(session);
    await this.persistDb();
    return { ok: true };
  }

  /** Completed workouts, newest first (list view). */
  async history(userId: string, limit = 20) {
    const rows = await this.sessions.find({
      where: { userId, status: 'completed' },
      order: { completedAt: 'DESC' },
      take: limit,
      relations: SESSION_RELATIONS,
    });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      startedAt: s.startedAt,
      completedAt: s.completedAt,
      durationMin: durationMinutes(s),
      ...sessionTotals(s.sets),
    }));
  }

  /** Detailed recent sessions, used by the AI coach. */
  async recentDetailed(userId: string, limit = 5) {
    const rows = await this.sessions.find({
      where: { userId, status: 'completed' },
      order: { completedAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 10),
      relations: SESSION_RELATIONS,
    });
    return rows.map((s) => {
      const byExercise = new Map<string, { exercise: string; unit: string; sets: any[] }>();
      for (const set of [...s.sets].sort((a, b) => a.exerciseOrder - b.exerciseOrder || a.setNumber - b.setNumber)) {
        let g = byExercise.get(set.exerciseId);
        if (!g) {
          const unit = set.exercise.type === 'steady_cardio' ? 'seconds (steady cardio)' : set.exercise.metric === 'time' ? 'seconds' : 'reps';
          g = { exercise: set.exercise.name, unit, sets: [] };
          byExercise.set(set.exerciseId, g);
        }
        g.sets.push({
          planned: `${set.repMin}-${set.repMax}`,
          done: set.completed,
          value: set.actualReps,
          weightKg: set.actualWeightKg,
          restSeconds: set.restSeconds,
          plannedRestSeconds: set.restTarget,
        });
      }
      return {
        date: s.completedAt,
        name: s.name,
        durationMin: durationMinutes(s),
        exercises: [...byExercise.values()],
      };
    });
  }
}
