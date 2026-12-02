import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { EmployeesService } from './employees.service.js';
import { CreateEmployeeDto, ListEmployeesQuery, TerminateEmployeeDto, UpdateEmployeeDto } from './employees.dto.js';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListEmployeesQuery) {
    return this.employees.list(user, q);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.employees.me(user);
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
}
