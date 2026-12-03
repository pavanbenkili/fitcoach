import { Controller, Get, Module } from '@nestjs/common';
import { AgentModule } from './agent/agent.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './db/database.module';
import { ExercisesModule } from './exercises/exercises.module';
import { PlansModule } from './plans/plans.module';
import { ProfileModule } from './profile/profile.module';
import { ProgressModule } from './progress/progress.module';
import { WorkoutsModule } from './workouts/workouts.module';

@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    ProfileModule,
    ExercisesModule,
    PlansModule,
    WorkoutsModule,
    ProgressModule,
    AgentModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
