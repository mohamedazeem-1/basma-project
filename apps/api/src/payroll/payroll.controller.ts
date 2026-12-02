import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { PayrollService } from './payroll.service.js';
import { CreatePayrollRunDto, SettlementDto } from './payroll.dto.js';

@Controller('payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Roles('owner', 'hr', 'accountant')
  @Get('runs')
  list(@CurrentUser() user: AuthUser) {
    return this.payroll.list(user);
  }

  /** Calculates the month's draft (again, if it exists and is not approved). */
  @Roles('owner', 'hr', 'accountant')
  @HttpCode(200)
  @Post('runs')
  run(@CurrentUser() user: AuthUser, @Body() dto: CreatePayrollRunDto) {
    return this.payroll.run(user, dto);
  }

  @Roles('owner', 'hr', 'accountant')
  @Get('runs/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payroll.get(user, id);
  }

  @Roles('owner', 'accountant')
  @HttpCode(200)
  @Post('runs/:id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payroll.approve(user, id);
  }

  @Roles('owner', 'accountant')
  @Get('runs/:id/bank-file')
  async bankFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { filename, csv } = await this.payroll.bankFile(user, id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('payslips/me')
  myPayslips(@CurrentUser() user: AuthUser) {
    return this.payroll.myPayslips(user);
  }

  @Roles('owner', 'hr', 'accountant')
  @HttpCode(200)
  @Post('settlement/:employeeId')
  settlement(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() dto: SettlementDto) {
    return this.payroll.settlement(user, employeeId, dto);
  }
}
