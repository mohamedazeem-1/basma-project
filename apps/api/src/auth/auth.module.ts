import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PhoneLoginService } from './phone-login.service.js';
import { createSmsProvider, SMS_PROVIDER } from '../sms/sms.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, PhoneLoginService, { provide: SMS_PROVIDER, useFactory: () => createSmsProvider() }],
})
export class AuthModule {}
