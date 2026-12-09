import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, type AuthUser } from '../common/auth-user.js';
import { AuthService, type LoginResult } from './auth.service.js';
import { PhoneLoginService } from './phone-login.service.js';
import { AccountEmailService } from './account-email.service.js';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, PhoneCodeRequestDto, PhoneLoginDto, RegisterCompanyDto, ResetPasswordDto, TotpCodeDto } from './auth.dto.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly phone: PhoneLoginService,
    private readonly emails: AccountEmailService,
  ) {}

  /** Sign-up: a new company with its owner account. */
  @Public()
  @Throttle({ default: { limit: () => Number(process.env.REGISTER_RATE_LIMIT ?? 5), ttl: 60_000 } })
  @Post('register')
  async register(@Body() dto: RegisterCompanyDto) {
    const result = await this.auth.registerCompany(dto);
    this.emails.welcome(result.user, dto.companyName);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  /** Which sign-in methods this server offers (the app hides phone sign-in without SMS). */
  @Public()
  @Get('methods')
  methods() {
    return { email: true, phone: this.phone.enabled, passwordReset: this.emails.enabled };
  }

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('phone/request')
  requestPhoneCode(@Body() dto: PhoneCodeRequestDto) {
    return this.phone.request(dto.phone, dto.lang ?? 'ar');
  }

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('phone/verify')
  async phoneLogin(@Body() dto: PhoneLoginDto): Promise<LoginResult> {
    const r = await this.phone.verify(dto.phone, dto.code, dto.totpCode);
    return 'twoFactorRequired' in r ? r : this.auth.signIn(r.companyId, r.userId);
  }

  /** "Forgot password": emails a one-time link. Same answer whether or not the email has an account. */
  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/forgot')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.emails.requestReset(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/reset')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.emails.reset(dto.token, dto.password);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @HttpCode(200)
  @Post('change-password')
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    const r = await this.auth.changePassword(user, dto);
    this.emails.passwordChanged({ email: r.user.email, full_name: r.user.fullName, locale: r.user.locale });
    return { ok: true, accessToken: r.accessToken };
  }

  /** "Sign out of other devices": older tokens stop working; returns a new one for this device. */
  @HttpCode(200)
  @Post('sign-out-others')
  signOutOthers(@CurrentUser() user: AuthUser) {
    return this.auth.signOutOthers(user);
  }

  @HttpCode(200)
  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser() user: AuthUser) {
    return this.auth.setupTwoFactor(user);
  }

  @HttpCode(200)
  @Post('2fa/enable')
  enableTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: TotpCodeDto) {
    return this.auth.enableTwoFactor(user, dto.code);
  }

  @HttpCode(200)
  @Post('2fa/disable')
  disableTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: TotpCodeDto) {
    return this.auth.disableTwoFactor(user, dto.code);
  }
}
