import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { ProgressService } from './progress.service';

@Controller('progress')
@UseGuards(AuthGuard)
export class ProgressController {
  constructor(private readonly svc: ProgressService) {}

  /** ?tz = the browser's `new Date().getTimezoneOffset()` so weeks line up with the user's clock. */
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('tz', new DefaultValuePipe(0), ParseIntPipe) tz: number) {
    return this.svc.summary(user.id, Math.max(-840, Math.min(840, tz)));
  }
}
