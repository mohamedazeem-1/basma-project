import { Controller, Get } from '@nestjs/common';
import { Public } from './common/auth-user.js';
import { DbService } from './db/db.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Public()
  @Get()
  async health() {
    await this.db.pool.query('select 1');
    return { status: 'ok' };
  }

  /** Answers without touching the database: for uptime pings that keep a sleeping host awake but let a
   * serverless database (Neon) sleep. */
  @Public()
  @Get('live')
  live() {
    return { status: 'ok' };
  }
}
