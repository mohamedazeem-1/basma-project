import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentAdmin, PlatformAdmin, Public, type AdminUser } from '../common/auth-user.js';
import { AdminService } from './admin.service.js';
import { AddRuleDto, AdminLoginDto, RuleDraftDto, RuleNoteDto } from './admin.dto.js';

/** Sign-in for Basma's own staff. Separate from company sign-in. */
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly admin: AdminService) {}

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT ?? 10), ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: AdminLoginDto) {
    return this.admin.login(dto);
  }

  @PlatformAdmin()
  @Get('me')
  me(@CurrentAdmin() a: AdminUser) {
    return this.admin.me(a);
  }
}

/** The Basma admin panel: every company, and the country rule packs every payroll uses. */
@PlatformAdmin()
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('companies')
  companies() {
    return this.admin.companies();
  }

  @Get('rules/:country')
  rules(@Param('country') country: string) {
    return this.admin.rulePack(country);
  }

  @HttpCode(200)
  @Post('rules/:country/preview')
  preview(@Param('country') country: string, @Body() dto: RuleDraftDto) {
    return this.admin.preview(country, dto);
  }

  @Post('rules/:country')
  add(@CurrentAdmin() a: AdminUser, @Param('country') country: string, @Body() dto: AddRuleDto) {
    return this.admin.add(a, country, dto);
  }

  @HttpCode(200)
  @Post('rules/:country/:kind/:from/review')
  async review(@CurrentAdmin() a: AdminUser, @Param('country') country: string, @Param('kind') kind: string, @Param('from') from: string, @Body() dto: RuleNoteDto) {
    await this.admin.review(a, country, kind, from, dto.note);
    return { ok: true };
  }

  @Delete('rules/:country/:kind/:from')
  async remove(@CurrentAdmin() a: AdminUser, @Param('country') country: string, @Param('kind') kind: string, @Param('from') from: string, @Body() dto: RuleNoteDto) {
    await this.admin.remove(a, country, kind, from, dto?.note);
    return { ok: true };
  }
}
