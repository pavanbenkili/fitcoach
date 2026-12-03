import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Equipment, Profile, User, UserEquipment } from '../db/entities';
import { INJURY_AREAS, UpdateProfileDto } from './profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Profile) private readonly profiles: Repository<Profile>,
    @InjectRepository(UserEquipment) private readonly userEquipment: Repository<UserEquipment>,
  ) {}

  /** Everything the app needs about the signed-in user in one call. */
  async getMe(userId: string) {
    const user = await this.users.findOneByOrFail({ id: userId });
    const profile = await this.profiles.findOneBy({ userId });
    const equipment = await this.userEquipment.findBy({ userId });
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        theme: user.theme === 'dark' ? 'dark' : 'light',
      },
      profile: profile ? this.publicProfile(profile) : null,
      equipment: equipment.map((e) => e.equipmentKey),
    };
  }

  async updateTheme(userId: string, theme: 'light' | 'dark') {
    await this.users.update({ id: userId }, { theme });
    return { theme };
  }

  async update(userId: string, dto: UpdateProfileDto) {
    await this.ds.transaction(async (m) => {
      const profile = (await m.findOneBy(Profile, { userId })) ?? m.create(Profile, { userId });
      profile.age = dto.age ?? null;
      profile.gender = dto.gender ?? null;
      profile.heightCm = dto.heightCm;
      profile.weightKg = dto.weightKg;
      profile.experience = dto.experience;
      profile.goal = dto.goal;
      profile.location = dto.location;
      profile.daysPerWeek = dto.daysPerWeek;
      profile.sessionMinutes = dto.sessionMinutes;
      profile.injuries = dto.injuries.filter((i) => (INJURY_AREAS as readonly string[]).includes(i)).join(',');
      await m.save(profile);

      if (dto.name?.trim()) await m.update(User, { id: userId }, { name: dto.name.trim() });

      const validKeys = new Set((await m.find(Equipment)).map((e) => e.key));
      const keys = [...new Set(dto.equipment)].filter((k) => validKeys.has(k));
      await m.delete(UserEquipment, { userId });
      if (keys.length) await m.insert(UserEquipment, keys.map((equipmentKey) => ({ userId, equipmentKey })));
    });
    return this.getMe(userId);
  }

  private publicProfile(p: Profile) {
    return {
      age: p.age,
      gender: p.gender,
      heightCm: p.heightCm,
      weightKg: p.weightKg,
      experience: p.experience,
      goal: p.goal,
      location: p.location,
      daysPerWeek: p.daysPerWeek,
      sessionMinutes: p.sessionMinutes,
      injuries: p.injuries ? p.injuries.split(',') : [],
    };
  }
}
