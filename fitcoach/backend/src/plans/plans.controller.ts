import { Body, Controller, DefaultValuePipe, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { CreateCustomPlanDto } from './plans.dto';
import { PlansService } from './plans.service';

@Controller('plans')
@UseGuards(AuthGuard)
export class PlansController {
  constructor(private readonly svc: PlansService) {}

  @Get('active')
  active(@CurrentUser() user: AuthUser) {
    return this.svc.getActive(user.id);
  }

  @Post('generate')
  generate(@CurrentUser() user: AuthUser) {
    return this.svc.generate(user.id);
  }

  /** Create a named custom weekly plan designed by the user. */
  @Post('custom')
  createCustom(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomPlanDto) {
    return this.svc.createCustom(user.id, dto);
  }

  /** Add a random available exercise to a scheduled plan day. */
  @Post('days/:dayId/random-exercise')
  addRandom(@CurrentUser() user: AuthUser, @Param('dayId') dayId: string) {
    return this.svc.addRandomExercise(user.id, dayId);
  }

  /** ?weekday=0..6 (0 = Monday). The browser sends its own local weekday. */
  @Get('today')
  today(@CurrentUser() user: AuthUser, @Query('weekday', new DefaultValuePipe(-1), ParseIntPipe) weekday: number) {
    const wd = weekday >= 0 && weekday <= 6 ? weekday : (new Date().getUTCDay() + 6) % 7;
    return this.svc.today(user.id, wd);
  }
}
