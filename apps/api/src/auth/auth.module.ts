import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AccountEmailService } from './account-email.service.js';
import { PhoneLoginService } from './phone-login.service.js';
import { createSmsProvider, SMS_PROVIDER } from '../sms/sms.js';
import { createMailProvider, MAIL_PROVIDER } from '../mail/mail.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    PhoneLoginService,
    AccountEmailService,
    { provide: SMS_PROVIDER, useFactory: () => createSmsProvider() },
    { provide: MAIL_PROVIDER, useFactory: () => createMailProvider() },
  ],
  exports: [AccountEmailService],
})
export class AuthModule {}
