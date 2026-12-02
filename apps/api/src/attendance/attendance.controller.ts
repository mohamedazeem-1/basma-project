import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { AttendanceService } from './attendance.service.js';
import { AttendanceQuery, ManualAttendanceDto, PunchDto, SyncDto } from './attendance.dto.js';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: AttendanceQuery) {
    return this.attendance.list(user, q);
  }

  @Get('today')
  today(@CurrentUser() user: AuthUser) {
    return this.attendance.today(user);
  }

  /** The rotating code shown on the office screen. */
  @Roles('owner', 'hr', 'manager')
  @Get('qr')
  qr(@CurrentUser() user: AuthUser) {
    return this.attendance.qrCode(user);
  }

  @HttpCode(200)
  @Post('check-in')
  checkIn(@CurrentUser() user: AuthUser, @Body() dto: PunchDto) {
    return this.attendance.punch(user, 'in', dto);
  }

  @HttpCode(200)
  @Post('check-out')
  checkOut(@CurrentUser() user: AuthUser, @Body() dto: PunchDto) {
    return this.attendance.punch(user, 'out', dto);
  }

  @HttpCode(200)
  @Post('sync')
  sync(@CurrentUser() user: AuthUser, @Body() dto: SyncDto) {
    return this.attendance.sync(user, dto.events);
  }

  @Roles('owner', 'hr')
  @Post('manual')
  manual(@CurrentUser() user: AuthUser, @Body() dto: ManualAttendanceDto) {
    return this.attendance.manual(user, dto);
  }
}
