import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { FinishWorkoutDto, StartWorkoutDto, UpdateSetDto } from './workouts.dto';
import { WorkoutsService } from './workouts.service';

@Controller('workouts')
@UseGuards(AuthGuard)
export class WorkoutsController {
  constructor(private readonly svc: WorkoutsService) {}

  @Get('active')
  active(@CurrentUser() user: AuthUser) {
    return this.svc.active(user.id);
  }

  @Get()
  history(@CurrentUser() user: AuthUser, @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number) {
    return this.svc.history(user.id, Math.min(Math.max(limit, 1), 100));
  }

  @Post('start')
  start(@CurrentUser() user: AuthUser, @Body() dto: StartWorkoutDto) {
    return this.svc.start(user.id, dto.planDayId, dto.mode ?? 'normal');
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.get(user.id, id);
  }

  @Patch(':id/sets/:setId')
  updateSet(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('setId') setId: string,
    @Body() dto: UpdateSetDto,
  ) {
    return this.svc.updateSet(user.id, id, setId, dto);
  }

  @Post(':id/exercises/:exerciseId/sets')
  addSet(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('exerciseId') exerciseId: string) {
    return this.svc.addSet(user.id, id, exerciseId);
  }

  @Post(':id/finish')
  finish(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: FinishWorkoutDto) {
    return this.svc.finish(user.id, id, dto.notes);
  }

  @Delete(':id')
  discard(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.discard(user.id, id);
  }
}
