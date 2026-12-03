import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, type AuthUser } from '../common/auth-user.js';
import { AuthService, type LoginResult } from './auth.service.js';
import { PhoneLoginService } from './phone-login.service.js';
import { ChangePasswordDto, LoginDto, PhoneCodeRequestDto, PhoneLoginDto, RegisterCompanyDto, TotpCodeDto } from './auth.dto.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly phone: PhoneLoginService,
  ) {}

  /** Sign-up: a new company with its owner account. */
  @Public()
  @Throttle({ default: { limit: () => Number(process.env.REGISTER_RATE_LIMIT ?? 5), ttl: 60_000 } })
  @Post('register')
  register(@Body() dto: RegisterCompanyDto) {
    return this.auth.registerCompany(dto);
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
    return { email: true, phone: this.phone.enabled };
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

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @HttpCode(200)
  @Post('change-password')
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user, dto);
    return { ok: true };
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
