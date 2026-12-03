import { Module } from '@nestjs/common';
import { PlansModule } from '../plans/plans.module';
import { ProfileModule } from '../profile/profile.module';
import { ProgressModule } from '../progress/progress.module';
import { WorkoutsModule } from '../workouts/workouts.module';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';

@Module({
  imports: [ProfileModule, PlansModule, WorkoutsModule, ProgressModule],
  controllers: [AgentController],
  providers: [AgentService],
})
export class AgentModule {}
