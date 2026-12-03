import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { PayrollService } from './payroll.service.js';
import { CreatePayrollRunDto, SettlementDto, TaxFileQuery } from './payroll.dto.js';

function send(res: Response, { filename, csv }: { filename: string; csv: string }): void {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}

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
    send(res, await this.payroll.bankFile(user, id));
  }

  @Roles('owner', 'hr', 'accountant')
  @Get('runs/:id/insurance-file')
  async insuranceFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    send(res, await this.payroll.insuranceFile(user, id));
  }

  @Roles('owner', 'hr', 'accountant')
  @Get('tax-file')
  async taxFile(@CurrentUser() user: AuthUser, @Query() q: TaxFileQuery, @Res() res: Response) {
    send(res, await this.payroll.taxFile(user, q.year, q.quarter));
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
