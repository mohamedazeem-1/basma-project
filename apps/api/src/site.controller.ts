import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { calculateMonthlyPayroll, pick } from '@basma/payroll-eg';
import { Public } from './common/auth-user.js';
import { todayInCairo } from './common/dates.js';
import { BillingService } from './billing/billing.module.js';
import { AccountEmailService } from './auth/account-email.service.js';
import { DbService } from './db/db.service.js';
import { RulesService } from './rules/rules.service.js';

/** What the website needs to know about this server before anyone signs in. */
@Controller('site')
export class SiteController {
  constructor(
    private readonly billing: BillingService,
    private readonly emails: AccountEmailService,
    private readonly db: DbService,
    private readonly rules: RulesService,
  ) {}

  @Public()
  @Get()
  site() {
    return {
      /** False during the launch period: everything is free and there is nothing to pay. */
      paymentsOpen: this.billing.paymentsOpen,
      /** Whether "forgot password" can send an email. */
      passwordReset: this.emails.enabled,
      contactEmail: process.env.CONTACT_EMAIL?.trim() || null,
    };
  }

  /** The home page's payslip: this month's payroll for a gross salary, and the legal figures behind it. */
  @Public()
  @Get('payslip')
  async payslip(@Query('gross') raw: string) {
    const gross = Number(raw);
    if (!Number.isFinite(gross) || gross < 1 || gross > 1_000_000) throw new BadRequestException('gross must be between 1 and 1,000,000.');
    const date = todayInCairo();
    const rules = await this.db.transaction((tx) => this.rules.pack(tx));
    const r = calculateMonthlyPayroll({ date, gross, rules });
    const insurance = pick(rules.socialInsurance, date, 'social insurance');
    const nextWage = rules.minimumWage.find((w) => w.from > date);
    return {
      date,
      gross: r.gross,
      employeeInsurance: r.employeeInsurance,
      incomeTax: r.incomeTax,
      martyrsFund: r.martyrsFund,
      net: r.net,
      employerInsurance: r.employerInsurance,
      costToCompany: r.costToCompany,
      law: {
        minimumWage: pick(rules.minimumWage, date, 'minimum wage').monthly,
        nextMinimumWage: nextWage ? { from: nextWage.from, monthly: nextWage.monthly } : null,
        maxInsurableWage: insurance.maxInsurableWage,
        employeeRate: insurance.employeeRate,
        employerRate: insurance.employerRate,
        annualRaise: pick(rules.annualRaise, date, 'annual raise').minRateOfInsurableWage,
      },
    };
  }
}
