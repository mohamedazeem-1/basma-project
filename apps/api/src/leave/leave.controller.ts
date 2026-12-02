import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/auth-user.js';
import { LeaveService } from './leave.service.js';
import { BalanceQuery, CreateLeaveDto, DecideLeaveDto, LeaveQuery } from './leave.dto.js';

@Controller('leave')
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Get('requests')
  list(@CurrentUser() user: AuthUser, @Query() q: LeaveQuery) {
    return this.leave.list(user, q);
  }

  @Post('requests')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLeaveDto) {
    return this.leave.create(user, dto);
  }

  @HttpCode(200)
  @Post('requests/:id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideLeaveDto) {
    return this.leave.decide(user, id, 'approved', dto);
  }

  @HttpCode(200)
  @Post('requests/:id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideLeaveDto) {
    return this.leave.decide(user, id, 'rejected', dto);
  }

  @HttpCode(200)
  @Post('requests/:id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.leave.cancel(user, id);
  }

  @Get('balance/me')
  myBalance(@CurrentUser() user: AuthUser, @Query() q: BalanceQuery) {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.leave.balance(user, user.employeeId, q.year);
  }

  @Get('balance/:employeeId')
  balance(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Query() q: BalanceQuery) {
    return this.leave.balance(user, employeeId, q.year);
  }
}
