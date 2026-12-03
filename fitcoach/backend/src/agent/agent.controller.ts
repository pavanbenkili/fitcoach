import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth.guard';
import { AgentService } from './agent.service';

class ChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;
}

@Controller('agent')
@UseGuards(AuthGuard)
export class AgentController {
  constructor(private readonly svc: AgentService) {}

  @Post('chat')
  chat(@CurrentUser() user: AuthUser, @Body() dto: ChatDto) {
    return this.svc.chat(user.id, dto.message);
  }

  @Get('messages')
  messages(@CurrentUser() user: AuthUser) {
    return this.svc.history(user.id);
  }

  @Delete('messages')
  clear(@CurrentUser() user: AuthUser) {
    return this.svc.clear(user.id);
  }

  @Post('proposals/:id/apply')
  apply(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.applyProposal(user.id, id);
  }

  @Post('proposals/:id/dismiss')
  dismiss(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.dismissProposal(user.id, id);
  }
}
