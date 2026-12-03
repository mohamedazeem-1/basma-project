import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { OnboardingService } from './onboarding.service.js';

class SetTaskDto {
  @IsBoolean() done: boolean;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  /** Employees who still have open onboarding tasks. */
  @Roles('owner', 'hr')
  @Get()
  open(@CurrentUser() user: AuthUser) {
    return this.onboarding.open(user);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    if (!user.employeeId) throw new NotFoundException('Your account is not linked to an employee record.');
    return this.onboarding.get(user, user.employeeId);
  }

  @Get(':employeeId')
  get(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.onboarding.get(user, employeeId);
  }

  /** Adds the default checklist to an employee who was created directly (not hired from recruiting). */
  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':employeeId/start')
  start(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.onboarding.start(user, employeeId);
  }

  @Patch('tasks/:id')
  set(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetTaskDto) {
    return this.onboarding.setDone(user, id, dto.done, dto.note);
  }
}
