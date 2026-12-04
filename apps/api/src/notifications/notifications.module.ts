import { Body, Controller, Delete, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { CurrentUser, type AuthUser } from '../common/auth-user.js';
import { NotificationsService } from './notifications.service.js';
import { createPushProvider, EXPO_TOKEN, PUSH_PROVIDER } from './push.js';

export class PushTokenDto {
  @Matches(EXPO_TOKEN, { message: 'token must be an Expo push token' }) token: string;
  @IsIn(['ios', 'android', 'web']) platform: 'ios' | 'android' | 'web';
  @IsOptional() @IsIn(['ar', 'en']) locale?: 'ar' | 'en';
}

export class RemovePushTokenDto {
  @Matches(EXPO_TOKEN, { message: 'token must be an Expo push token' }) token: string;
}

const CATEGORIES = ['requests', 'pay', 'onboarding', 'documents', 'people'];

/** The signed-in user's own notifications. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('category') category?: string) {
    return this.notifications.list(user, category && CATEGORIES.includes(category) ? category : undefined);
  }

  @Get('unread')
  unread(@CurrentUser() user: AuthUser) {
    return this.notifications.unread(user);
  }

  @HttpCode(200)
  @Post('push-token')
  async registerPush(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    await this.notifications.registerDevice(user, dto.token, dto.platform, dto.locale);
    return { ok: true };
  }

  @HttpCode(200)
  @Delete('push-token')
  async removePush(@CurrentUser() user: AuthUser, @Body() dto: RemovePushTokenDto) {
    await this.notifications.removeDevice(user, dto.token);
    return { ok: true };
  }

  @HttpCode(200)
  @Post('read-all')
  async readAll(@CurrentUser() user: AuthUser) {
    await this.notifications.markAllRead(user);
    return { ok: true };
  }

  @HttpCode(200)
  @Post(':id/read')
  async read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.notifications.markRead(user, id);
    return { ok: true };
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, { provide: PUSH_PROVIDER, useFactory: () => createPushProvider() }],
  exports: [NotificationsService],
})
export class NotificationsModule {}
