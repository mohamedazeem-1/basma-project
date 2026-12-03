import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { DeductionsService } from './deductions.service.js';
import { CreateLoanDto, CreatePenaltyDto, DeductionsQuery } from './deductions.dto.js';

@Controller()
export class DeductionsController {
  constructor(private readonly deductions: DeductionsService) {}

  @Roles('owner', 'hr', 'accountant')
  @Get('loans')
  loans(@CurrentUser() user: AuthUser, @Query() q: DeductionsQuery) {
    return this.deductions.loans(user, q.employeeId);
  }

  @Get('loans/me')
  myLoans(@CurrentUser() user: AuthUser) {
    return this.deductions.myLoans(user);
  }

  @Roles('owner', 'hr', 'accountant')
  @Post('loans')
  createLoan(@CurrentUser() user: AuthUser, @Body() dto: CreateLoanDto) {
    return this.deductions.createLoan(user, dto);
  }

  @Roles('owner', 'hr', 'accountant')
  @HttpCode(200)
  @Post('loans/:id/cancel')
  cancelLoan(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deductions.cancelLoan(user, id);
  }

  @Roles('owner', 'hr')
  @Get('penalties')
  penalties(@CurrentUser() user: AuthUser, @Query() q: DeductionsQuery) {
    return this.deductions.penalties(user, q);
  }

  @Get('penalties/me')
  myPenalties(@CurrentUser() user: AuthUser) {
    return this.deductions.myPenalties(user);
  }

  @Roles('owner', 'hr')
  @Post('penalties')
  createPenalty(@CurrentUser() user: AuthUser, @Body() dto: CreatePenaltyDto) {
    return this.deductions.createPenalty(user, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post('penalties/:id/cancel')
  cancelPenalty(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deductions.cancelPenalty(user, id);
  }
}

@Global()
@Module({ controllers: [DeductionsController], providers: [DeductionsService], exports: [DeductionsService] })
export class DeductionsModule {}
