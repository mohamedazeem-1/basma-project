import { Controller, Get } from '@nestjs/common';
import { Public } from './common/auth-user.js';
import { BillingService } from './billing/billing.module.js';
import { AccountEmailService } from './auth/account-email.service.js';

/** What the website needs to know about this server before anyone signs in. */
@Controller('site')
export class SiteController {
  constructor(
    private readonly billing: BillingService,
    private readonly emails: AccountEmailService,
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
}
