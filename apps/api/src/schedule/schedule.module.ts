import { Body, Controller, Delete, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { ScheduleService } from './schedule.service.js';
import { CreateShiftDto, HolidayDto, RotaQuery, SaveRotaDto, ShiftShapeDto, UpdateHolidayDto, UpdateShiftDto, YearQuery } from './schedule.dto.js';

@Controller()
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  // Shifts: everyone signed in can read them (the app shows the employee's hours).
  @Get('shifts')
  shifts(@CurrentUser() user: AuthUser) {
    return this.schedule.shifts(user);
  }

  /** Law checks for a shift before saving it (the form shows them as you type). */
  @Roles('owner', 'hr', 'manager')
  @HttpCode(200)
  @Post('shifts/check')
  check(@Body() dto: ShiftShapeDto) {
    return this.schedule.check(dto);
  }

  @Roles('owner', 'hr')
  @Post('shifts')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateShiftDto) {
    return this.schedule.createShift(user, dto);
  }

  @Roles('owner', 'hr')
  @Patch('shifts/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateShiftDto) {
    return this.schedule.updateShift(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(204)
  @Delete('shifts/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.schedule.deleteShift(user, id);
  }

  /** Weekly rota: HR for everyone, a manager for their direct reports. */
  @Roles('owner', 'hr', 'manager')
  @Get('rota')
  rota(@CurrentUser() user: AuthUser, @Query() q: RotaQuery) {
    return this.schedule.rota(user, q.from, q.to);
  }

  @Roles('owner', 'hr', 'manager')
  @Put('rota')
  saveRota(@CurrentUser() user: AuthUser, @Body() dto: SaveRotaDto) {
    return this.schedule.saveRota(user, dto.cells);
  }

  @Get('holidays')
  holidays(@CurrentUser() user: AuthUser, @Query() q: YearQuery) {
    return this.schedule.holidays(user, q.year);
  }

  @Roles('owner', 'hr')
  @Get('holidays/suggested')
  suggested(@CurrentUser() user: AuthUser, @Query() q: YearQuery) {
    return this.schedule.suggestions(user, q.year);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post('holidays/import')
  import(@CurrentUser() user: AuthUser, @Body() q: YearQuery) {
    return this.schedule.importHolidays(user, q.year);
  }

  @Roles('owner', 'hr')
  @Post('holidays')
  addHoliday(@CurrentUser() user: AuthUser, @Body() dto: HolidayDto) {
    return this.schedule.addHoliday(user, dto);
  }

  @Roles('owner', 'hr')
  @Patch('holidays/:id')
  updateHoliday(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHolidayDto) {
    return this.schedule.updateHoliday(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(204)
  @Delete('holidays/:id')
  deleteHoliday(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.schedule.deleteHoliday(user, id);
  }
}

@Global()
@Module({ controllers: [ScheduleController], providers: [ScheduleService], exports: [ScheduleService] })
export class ScheduleModule {}
