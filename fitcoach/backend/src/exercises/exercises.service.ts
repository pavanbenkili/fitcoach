import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Equipment, Exercise, ExerciseUserDefault } from '../db/entities';
import { CreateExerciseDto, UpdateExerciseDto } from './exercises.dto';
import { EQUIPMENT, EXERCISES } from './seed-data';
import { serializeExercise } from './serialize';

@Injectable()
export class ExercisesService implements OnModuleInit {
  private readonly log = new Logger('ExercisesService');

  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Exercise) private readonly exercises: Repository<Exercise>,
    @InjectRepository(Equipment) private readonly equipment: Repository<Equipment>,
    @InjectRepository(ExerciseUserDefault) private readonly defaults: Repository<ExerciseUserDefault>,
  ) {}

  private async persistDb() {
    const mgr = (this.ds as any).sqljsManager;
    if (mgr?.saveDatabase) await mgr.saveDatabase();
  }

  private async prefsMap(userId: string, exerciseIds: string[]) {
    const map = new Map<string, ExerciseUserDefault>();
    if (!userId || !exerciseIds.length) return map;
    const rows = await this.defaults.findBy({ userId, exerciseId: In(exerciseIds) });
    for (const r of rows) map.set(r.exerciseId, r);
    return map;
  }

  private serializeWithPrefs(e: Exercise, prefs: Map<string, ExerciseUserDefault>) {
    const p = prefs.get(e.id);
    return serializeExercise(
      e,
      p
        ? {
            defaultSets: p.defaultSets,
            defaultReps: p.defaultReps,
            defaultRestSeconds: p.defaultRestSeconds,
          }
        : null,
    );
  }

  /** Keeps the system library in sync with seed-data.ts on every start (user customs untouched). */
  async onModuleInit() {
    await this.equipment.save(EQUIPMENT.map((e) => this.equipment.create(e)));

    const system = await this.exercises.findBy({ userId: '' });
    const existing = new Map(system.map((e) => [e.name, e]));
    const toInsert: Exercise[] = [];
    let updated = 0;
    for (const seed of EXERCISES) {
      const row = existing.get(seed.name);
      if (!row) {
        toInsert.push(this.exercises.create({ ...seed, userId: '' }));
      } else if ((Object.keys(seed) as (keyof typeof seed)[]).some((k) => row[k] !== seed[k])) {
        await this.exercises.update(row.id, { ...seed, userId: '' });
        updated++;
      }
    }
    if (toInsert.length) await this.exercises.save(toInsert);
    await this.persistDb();
    this.log.log(
      `Library ready: ${EXERCISES.length} system exercises (${toInsert.length} added, ${updated} updated), ${EQUIPMENT.length} equipment types`,
    );
  }

  listEquipment() {
    return this.equipment.find({ order: { category: 'ASC', name: 'ASC' } });
  }

  /** System library + this user's custom exercises (with per-user sets/reps/rest prefs). */
  async search(userId: string, opts: { muscle?: string; q?: string; mine?: boolean }) {
    const qb = this.exercises.createQueryBuilder('e').orderBy('e.name', 'ASC').take(500);
    if (opts.mine) {
      qb.where('e.userId = :userId', { userId });
    } else {
      qb.where('(e.userId = :empty OR e.userId = :userId)', { empty: '', userId });
    }
    if (opts.muscle) qb.andWhere('e.muscle = :muscle', { muscle: opts.muscle });
    if (opts.q?.trim()) qb.andWhere('LOWER(e.name) LIKE :q', { q: `%${opts.q.trim().toLowerCase()}%` });
    const rows = await qb.getMany();
    rows.sort((a, b) => {
      const ac = a.userId ? 0 : 1;
      const bc = b.userId ? 0 : 1;
      return ac - bc || a.name.localeCompare(b.name);
    });
    const prefs = await this.prefsMap(
      userId,
      rows.map((r) => r.id),
    );
    return rows.map((e) => this.serializeWithPrefs(e, prefs));
  }

  async listMine(userId: string) {
    const rows = await this.exercises.find({ where: { userId }, order: { name: 'ASC' } });
    const prefs = await this.prefsMap(
      userId,
      rows.map((r) => r.id),
    );
    return rows.map((e) => this.serializeWithPrefs(e, prefs));
  }

  async createCustom(userId: string, dto: CreateExerciseDto) {
    const name = dto.name.trim();
    if (name.length < 2) throw new BadRequestException('Give the exercise a name');

    const mine = await this.exercises.findBy({ userId });
    if (mine.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
      throw new BadRequestException('You already have an exercise with that name');
    }

    let equipment = (dto.equipment || 'bodyweight').trim().toLowerCase().replace(/\s+/g, '_');
    if (!equipment) equipment = 'bodyweight';
    if (dto.weighted && equipment === 'bodyweight') equipment = 'dumbbell';

    const row = await this.exercises.save(
      this.exercises.create({
        userId,
        name,
        muscle: dto.muscle,
        equipment,
        difficulty: dto.difficulty || 'intermediate',
        type: 'strength',
        metric: 'reps',
        compound: !!dto.compound,
        stress: '',
        defaultSets: dto.defaultSets ?? 3,
        defaultReps: dto.defaultReps ?? 10,
        defaultRestSeconds: dto.defaultRestSeconds ?? 75,
      }),
    );
    await this.persistDb();
    return serializeExercise(row);
  }

  /**
   * Update metadata on a custom exercise and/or upsert this user's sets/reps/rest
   * for any visible exercise (library or custom). Prefs populate when designing a plan.
   */
  async updateForUser(userId: string, id: string, dto: UpdateExerciseDto) {
    const row = await this.exercises.findOneBy({ id });
    if (!row || (row.userId && row.userId !== userId)) {
      throw new NotFoundException('Exercise not found');
    }

    const metaKeys = [dto.name, dto.muscle, dto.equipment, dto.weighted] as const;
    const wantsMeta = metaKeys.some((v) => v != null);
    if (wantsMeta && row.userId !== userId) {
      throw new BadRequestException('Only your custom exercises can change name, category, or equipment');
    }

    if (row.userId === userId) {
      if (dto.name != null) {
        const name = dto.name.trim();
        const mine = await this.exercises.findBy({ userId });
        if (mine.some((e) => e.id !== id && e.name.toLowerCase() === name.toLowerCase())) {
          throw new BadRequestException('You already have an exercise with that name');
        }
        row.name = name;
      }
      if (dto.muscle != null) row.muscle = dto.muscle;
      if (dto.equipment != null) {
        let equipment = dto.equipment.trim().toLowerCase().replace(/\s+/g, '_');
        if (!equipment) equipment = 'bodyweight';
        if (dto.weighted && equipment === 'bodyweight') equipment = 'dumbbell';
        row.equipment = equipment;
      } else if (dto.weighted && row.equipment === 'bodyweight') {
        row.equipment = 'dumbbell';
      }
      if (dto.defaultSets != null) row.defaultSets = dto.defaultSets;
      if (dto.defaultReps != null) row.defaultReps = dto.defaultReps;
      if (dto.defaultRestSeconds != null) row.defaultRestSeconds = dto.defaultRestSeconds;
      await this.exercises.save(row);
    }

    const wantsRx =
      dto.defaultSets != null || dto.defaultReps != null || dto.defaultRestSeconds != null;
    if (wantsRx) {
      const existing = await this.defaults.findOneBy({ userId, exerciseId: id });
      const base = serializeExercise(row, existing);
      const next = this.defaults.create({
        userId,
        exerciseId: id,
        defaultSets: dto.defaultSets ?? existing?.defaultSets ?? base.defaultSets,
        defaultReps: dto.defaultReps ?? existing?.defaultReps ?? base.defaultReps,
        defaultRestSeconds:
          dto.defaultRestSeconds ?? existing?.defaultRestSeconds ?? base.defaultRestSeconds,
      });
      await this.defaults.save(next);
    }

    await this.persistDb();
    const prefs = await this.prefsMap(userId, [id]);
    return this.serializeWithPrefs(row, prefs);
  }

  async removeCustom(userId: string, id: string) {
    const row = await this.exercises.findOneBy({ id });
    if (!row || row.userId !== userId) throw new NotFoundException('Exercise not found');
    await this.defaults.delete({ userId, exerciseId: id });
    await this.exercises.remove(row);
    await this.persistDb();
    return { ok: true };
  }
}
