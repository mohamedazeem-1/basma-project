import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { EmployeesService } from './employees.service.js';
import { LoginsService } from './logins.service.js';
import { CreateEmployeeDto, EmployeeLoginDto, ListEmployeesQuery, LoginPasswordDto, TerminateEmployeeDto, UpdateEmployeeDto, UpdateLoginDto } from './employees.dto.js';

@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly logins: LoginsService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListEmployeesQuery) {
    return this.employees.list(user, q);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.employees.me(user);
  }

  /** Data export (law 151/2020): the employee's own, or any employee's for HR. */
  @Get(':id/export')
  async export(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { filename, json } = await this.employees.exportData(user, id);
    res.set({
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    });
    res.send(json);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.employees.get(user, id);
  }

  @Roles('owner', 'hr')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEmployeeDto) {
    return this.employees.create(user, dto);
  }

  @Roles('owner', 'hr')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/terminate')
  terminate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TerminateEmployeeDto) {
    return this.employees.terminate(user, id, dto);
  }

  @Roles('owner', 'hr')
  @Get(':id/login')
  login(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.logins.get(user, id);
  }

  @Roles('owner', 'hr')
  @Post(':id/login')
  createLogin(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EmployeeLoginDto) {
    return this.logins.create(user, id, dto);
  }

  @Roles('owner', 'hr')
  @Patch(':id/login')
  updateLogin(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLoginDto) {
    return this.logins.update(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/login/password')
  setPassword(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoginPasswordDto) {
    return this.logins.setPassword(user, id, dto.password);
  }
}
