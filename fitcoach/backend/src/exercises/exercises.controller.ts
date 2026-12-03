import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { CreateExerciseDto, UpdateExerciseDto } from './exercises.dto';
import { ExercisesService } from './exercises.service';

@Controller()
export class ExercisesController {
  constructor(private readonly svc: ExercisesService) {}

  /** Public: needed while onboarding. */
  @Get('equipment')
  equipment() {
    return this.svc.listEquipment();
  }

  @UseGuards(AuthGuard)
  @Get('exercises')
  list(
    @CurrentUser() user: AuthUser,
    @Query('muscle') muscle?: string,
    @Query('q') q?: string,
    @Query('mine') mine?: string,
  ) {
    return this.svc.search(user.id, { muscle, q, mine: mine === '1' || mine === 'true' });
  }

  @UseGuards(AuthGuard)
  @Post('exercises')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExerciseDto) {
    return this.svc.createCustom(user.id, dto);
  }

  @UseGuards(AuthGuard)
  @Patch('exercises/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateExerciseDto) {
    return this.svc.updateForUser(user.id, id, dto);
  }

  @UseGuards(AuthGuard)
  @Delete('exercises/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.removeCustom(user.id, id);
  }
}
