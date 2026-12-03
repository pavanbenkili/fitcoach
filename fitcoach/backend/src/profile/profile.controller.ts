import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { UpdateProfileDto, UpdateThemeDto } from './profile.dto';
import { ProfileService } from './profile.service';

@Controller()
@UseGuards(AuthGuard)
export class ProfileController {
  constructor(private readonly svc: ProfileService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.svc.getMe(user.id);
  }

  @Put('profile')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.svc.update(user.id, dto);
  }

  /** Persist light/dark preference (also stored in localStorage on the client). */
  @Put('me/theme')
  updateTheme(@CurrentUser() user: AuthUser, @Body() dto: UpdateThemeDto) {
    return this.svc.updateTheme(user.id, dto.theme);
  }
}
