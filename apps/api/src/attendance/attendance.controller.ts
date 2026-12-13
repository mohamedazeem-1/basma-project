import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { UploadedFile as File } from '../documents/documents.service.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { AttendanceService, SELFIE_MAX_BYTES } from './attendance.service.js';
import { AttendanceQuery, ConsentDto, TeamQuery, ManualAttendanceDto, TrendQuery, PunchDto, SelfieDto, SyncDto } from './attendance.dto.js';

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

  /** Day by day for the dashboard chart. */
  @Roles('owner', 'hr', 'accountant', 'manager')
  @Get('trend')
  trend(@CurrentUser() user: AuthUser, @Query() q: TrendQuery) {
    return this.attendance.trend(user, q.days);
  }

  @Get('consent')
  consent(@CurrentUser() user: AuthUser) {
    return this.attendance.consent(user);
  }

  @HttpCode(200)
  @Post('consent')
  setConsent(@CurrentUser() user: AuthUser, @Body() dto: ConsentDto) {
    return this.attendance.setConsent(user, dto.granted);
  }

  @Post('selfie')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: SELFIE_MAX_BYTES, files: 1, fields: 3 } }))
  uploadSelfie(@CurrentUser() user: AuthUser, @Body() dto: SelfieDto, @UploadedFile() file: File | undefined) {
    return this.attendance.uploadSelfie(user, dto.clientRef, file);
  }

  @Get('selfies/:id')
  async selfie(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: any) {
    const f = await this.attendance.selfie(user, id);
    res.set({ 'Content-Type': f.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' });
    res.send(f.content);
  }

  @Roles('owner', 'hr', 'manager')
  @Get('team')
  team(@CurrentUser() user: AuthUser, @Query() q: TeamQuery) {
    return this.attendance.team(user, q.date);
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
