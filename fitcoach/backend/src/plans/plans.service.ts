import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Exercise, Plan, PlanDay, PlanExercise, Profile, UserEquipment, WorkoutSession } from '../db/entities';
import { availableExercises, generatePlan, LEVEL, targetRepsFor } from './generator';
import { CreateCustomPlanDto } from './plans.dto';
import { serializePlan } from './serialize';

const PLAN_RELATIONS = { days: { exercises: { exercise: true } } } as const;

@Injectable()
export class PlansService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(PlanDay) private readonly planDays: Repository<PlanDay>,
    @InjectRepository(PlanExercise) private readonly planExercises: Repository<PlanExercise>,
    @InjectRepository(Exercise) private readonly exercises: Repository<Exercise>,
    @InjectRepository(Profile) private readonly profiles: Repository<Profile>,
    @InjectRepository(UserEquipment) private readonly userEquipment: Repository<UserEquipment>,
    @InjectRepository(WorkoutSession) private readonly sessions: Repository<WorkoutSession>,
  ) {}

  getActiveEntity(userId: string) {
    return this.plans.findOne({
      where: { userId, active: true },
      order: { createdAt: 'DESC' },
      relations: PLAN_RELATIONS,
    });
  }

  async getActive(userId: string) {
    const plan = await this.getActiveEntity(userId);
    return plan ? serializePlan(plan) : null;
  }

  /** Builds a fresh plan from the user's profile + equipment and makes it the active one. */
  async generate(userId: string) {
    const profile = await this.profiles.findOneBy({ userId });
    if (!profile) throw new BadRequestException('Finish your profile first');
    const equipment = (await this.userEquipment.findBy({ userId })).map((e) => e.equipmentKey);
    const all = (await this.exercises.find()).filter((e) => !e.userId || e.userId === userId);

    const gen = generatePlan(
      { ...profile, injuries: profile.injuries ? profile.injuries.split(',') : [] },
      equipment,
      all,
    );
    if (!gen.days.length) {
      throw new BadRequestException('Could not build a plan with this equipment and these limits. Try adding equipment.');
    }

    const plan = this.plans.create({
      userId,
      name: gen.name,
      goal: profile.goal,
      active: true,
      days: gen.days.map((d, i) => ({
        position: i,
        weekday: d.weekday,
        name: d.name,
        focus: d.focus,
        exercises: d.exercises.map((x, j) => ({ position: j, ...x })),
      })),
    });

    await this.ds.transaction(async (m) => {
      await m.update(Plan, { userId, active: true }, { active: false });
      await m.save(plan);
    });
    await this.persistDb();
    return this.getActive(userId);
  }

  /** Flush sql.js memory DB to disk when that driver is in use. */
  private async persistDb() {
    const mgr = (this.ds as any).sqljsManager;
    if (mgr?.saveDatabase) await mgr.saveDatabase();
  }

  /** User-designed weekly plan with a custom name. */
  async createCustom(userId: string, dto: CreateCustomPlanDto) {
    const profile = await this.profiles.findOneBy({ userId });
    if (!profile) throw new BadRequestException('Finish your profile first');

    const weekdays = dto.days.map((d) => d.weekday);
    if (new Set(weekdays).size !== weekdays.length) {
      throw new BadRequestException('Each weekday can only appear once');
    }

    const exerciseIds = [...new Set(dto.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
    if (!exerciseIds.length) throw new BadRequestException('Add at least one exercise');
    const found = await this.exercises.findBy({ id: In(exerciseIds) });
    if (found.length !== exerciseIds.length) {
      throw new BadRequestException('One or more exercises were not found');
    }
    if (found.some((e) => e.userId && e.userId !== userId)) {
      throw new BadRequestException('One or more exercises are not available for your account');
    }

    const sorted = [...dto.days].sort((a, b) => a.weekday - b.weekday);

    // Save plan → days → exercises explicitly so sql.js cascade quirks cannot drop children.
    await this.ds.transaction(async (m) => {
      await m.update(Plan, { userId, active: true }, { active: false });

      const plan = await m.save(
        m.create(Plan, {
          userId,
          name: dto.name.trim(),
          goal: profile.goal,
          active: true,
        }),
      );

      for (const [i, d] of sorted.entries()) {
        const day = await m.save(
          m.create(PlanDay, {
            planId: plan.id,
            position: i,
            weekday: Number(d.weekday),
            name: (d.name || '').trim() || `Day ${i + 1}`,
            focus: (d.focus || '').trim() || 'Custom day',
          }),
        );

        for (const [j, x] of d.exercises.entries()) {
          const reps = Math.max(1, Math.round(Number(x.targetReps)));
          await m.save(
            m.create(PlanExercise, {
              planDayId: day.id,
              exerciseId: x.exerciseId,
              position: j,
              sets: Math.max(1, Math.round(Number(x.sets))),
              repMin: reps,
              repMax: reps,
              restSeconds: Math.max(0, Math.round(Number(x.restSeconds))),
            }),
          );
        }
      }
    });

    await this.persistDb();
    const active = await this.getActive(userId);
    if (!active) throw new BadRequestException('Plan was created but could not be loaded. Please refresh.');
    return active;
  }

  /** What to do today (weekday: 0 = Monday) and what comes next. */
  async today(userId: string, weekday: number) {
    const active = await this.sessions.findOneBy({ userId, status: 'in_progress' });
    const activeSession = active ? { id: active.id, name: active.name } : null;
    const plan = await this.getActive(userId);
    if (!plan) return { hasPlan: false, today: null, next: null, activeSession };

    const byWeekday = [...plan.days].sort((a, b) => a.weekday - b.weekday);
    const today = byWeekday.find((d) => d.weekday === weekday) ?? null;
    const next = byWeekday.find((d) => d.weekday > weekday) ?? byWeekday[0] ?? null;
    return { hasPlan: true, planName: plan.name, today, next, activeSession };
  }

  /**
   * Adds one random available exercise to a plan day (same equipment / injury / level rules
   * as the generator). Useful for variety on the weekly schedule.
   */
  async addRandomExercise(userId: string, dayId: string) {
    const day = await this.planDays.findOne({
      where: { id: dayId },
      relations: { plan: true, exercises: { exercise: true } },
    });
    if (!day || day.plan.userId !== userId || !day.plan.active) {
      throw new NotFoundException('Plan day not found');
    }
    if (day.exercises.length >= 12) {
      throw new BadRequestException('This day already has plenty of exercises');
    }

    const profile = await this.profiles.findOneBy({ userId });
    if (!profile) throw new BadRequestException('Finish your profile first');
    const equipment = (await this.userEquipment.findBy({ userId })).map((e) => e.equipmentKey);
    const all = (await this.exercises.find()).filter((e) => !e.userId || e.userId === userId);
    const injuries = profile.injuries ? profile.injuries.split(',').filter(Boolean) : [];
    const pool = availableExercises(all, equipment, profile.experience, injuries).filter(
      (e) => e.type === 'strength' && e.metric === 'reps',
    );
    const used = new Set(day.exercises.map((pe) => pe.exerciseId));
    const candidates = pool.filter((e) => !used.has(e.id));
    if (!candidates.length) {
      throw new BadRequestException('No unused exercises left for this day');
    }

    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const level = LEVEL[profile.experience] ?? 0;
    const target = targetRepsFor(profile.goal, pick, level);
    const span = target <= 8 ? 1 : 2;
    const position = Math.max(0, ...day.exercises.map((pe) => pe.position)) + 1;
    const sets = pick.compound ? 3 : 3;
    const rest = pick.compound ? 90 : 60;

    await this.planExercises.save(
      this.planExercises.create({
        planDayId: day.id,
        exerciseId: pick.id,
        position,
        sets,
        repMin: Math.max(1, target - span),
        repMax: target,
        restSeconds: rest,
      }),
    );
    await this.persistDb();
    return this.getActive(userId);
  }
}
