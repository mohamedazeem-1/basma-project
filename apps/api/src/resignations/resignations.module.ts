import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  BadRequestException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, isHr, type AuthUser } from '../common/auth-user.js';
import { DbService, type Tx } from '../db/db.service.js';
import { todayInCairo } from '../common/dates.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const REASONS = ['better_offer', 'personal', 'travel_study', 'other'] as const;

class ResignDto {
  @IsISO8601({ strict: true }) lastDay: string;
  @IsOptional() @IsIn(REASONS) reason?: (typeof REASONS)[number];
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export interface Resignation {
  id: string;
  employeeId: string;
  employeeName: string;
  lastDay: string;
  reason: string | null;
  note: string | null;
  status: 'pending' | 'accepted' | 'withdrawn';
  decidedByName: string | null;
  decidedAt: string | null;
  createdAt: string;
}

const SELECT = `select r.*, e.full_name as employee_name, u.full_name as decided_by_name
  from resignations r join employees e on e.id = r.employee_id left join users u on u.id = r.decided_by`;

function toResignation(r: Record<string, any>): Resignation {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    lastDay: r.last_day,
    reason: r.reason,
    note: r.note,
    status: r.status,
    decidedByName: r.decided_by_name ?? null,
    decidedAt: r.decided_at,
    createdAt: r.created_at,
  };
}

/**
 * An employee hands in a resignation from the app; it goes to the direct manager and HR.
 * They can withdraw it until HR accepts it. Accepting does not end employment by itself:
 * HR then runs the offboarding (final settlement) on the agreed last day.
 */
@Injectable()
export class ResignationsService {
  constructor(
    private readonly db: DbService,
    private readonly notifications: NotificationsService,
  ) {}

  mine(user: AuthUser): Promise<Resignation | null> {
    const employeeId = this.self(user);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`${SELECT} where r.employee_id = $1 order by r.created_at desc limit 1`, [employeeId]);
      return r.rows[0] ? toResignation(r.rows[0]) : null;
    });
  }

  /** HR: every open resignation. Managers: their direct reports'. */
  list(user: AuthUser): Promise<Resignation[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      if (isHr(user)) return (await tx.query(`${SELECT} where r.status = 'pending' or r.created_at > now() - interval '90 days' order by r.created_at desc`)).rows.map(toResignation);
      if (user.role === 'manager' && user.employeeId) {
        return (await tx.query(`${SELECT} where e.manager_id = $1 and r.status = 'pending' order by r.created_at desc`, [user.employeeId])).rows.map(toResignation);
      }
      throw new ForbiddenException();
    });
  }

  forEmployee(user: AuthUser, employeeId: string): Promise<Resignation | null> {
    if (!isHr(user)) throw new ForbiddenException();
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`${SELECT} where r.employee_id = $1 and r.status <> 'withdrawn' order by r.created_at desc limit 1`, [employeeId]);
      return r.rows[0] ? toResignation(r.rows[0]) : null;
    });
  }

  submit(user: AuthUser, dto: ResignDto): Promise<Resignation> {
    const employeeId = this.self(user);
    if (dto.lastDay < todayInCairo()) throw new BadRequestException('The last day cannot be in the past.');
    return this.db.tenant(user.companyId, async (tx) => {
      const e = await tx.query(`select full_name, status from employees where id = $1`, [employeeId]);
      if (e.rows[0]?.status !== 'active') throw new BadRequestException('Your employment is not active.');
      let id: string;
      try {
        const r = await tx.query(
          `insert into resignations (company_id, employee_id, last_day, reason, note) values ($1, $2, $3, $4, $5) returning id`,
          [user.companyId, employeeId, dto.lastDay, dto.reason ?? null, dto.note?.trim() || null],
        );
        id = r.rows[0].id;
      } catch (err) {
        if ((err as { code?: string }).code === '23505') throw new ConflictException('You already have a resignation waiting.');
        throw err;
      }
      const name = e.rows[0].full_name;
      await this.notifications.notify(tx, user.companyId, [await this.notifications.managerOf(tx, employeeId), ...(await this.notifications.hrUsers(tx))], {
        category: 'people',
        titleAr: `${name} قدّم استقالة`,
        titleEn: `${name} handed in a resignation`,
        bodyAr: `آخر يوم مقترح: ${dto.lastDay}`,
        bodyEn: `Proposed last day: ${dto.lastDay}`,
        link: `employee:${employeeId}`,
      }, user.userId);
      return this.one(tx, id);
    });
  }

  withdraw(user: AuthUser, id: string): Promise<Resignation> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.row(tx, id);
      if (r.employee_id !== user.employeeId) throw new ForbiddenException();
      if (r.status !== 'pending') throw new ConflictException('HR has already accepted it. Talk to them to take it back.');
      await tx.query(`update resignations set status = 'withdrawn', decided_at = now(), decided_by = $2 where id = $1`, [id, user.userId]);
      await this.notifications.notify(tx, user.companyId, [await this.notifications.managerOf(tx, r.employee_id), ...(await this.notifications.hrUsers(tx))], {
        category: 'people',
        titleAr: `${r.employee_name} سحب الاستقالة`,
        titleEn: `${r.employee_name} withdrew the resignation`,
        link: `employee:${r.employee_id}`,
      }, user.userId);
      return this.one(tx, id);
    });
  }

  accept(user: AuthUser, id: string): Promise<Resignation> {
    if (!isHr(user)) throw new ForbiddenException();
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.row(tx, id);
      if (r.status !== 'pending') throw new ConflictException(`This resignation is already ${r.status}.`);
      await tx.query(`update resignations set status = 'accepted', decided_at = now(), decided_by = $2 where id = $1`, [id, user.userId]);
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, r.employee_id)], {
        category: 'people',
        titleAr: 'الموارد البشرية استلمت استقالتك',
        titleEn: 'HR accepted your resignation',
        bodyAr: `آخر يوم عمل: ${r.last_day}. هيتواصلوا معاك بخصوص المستحقات وتسليم العهدة.`,
        bodyEn: `Last working day: ${r.last_day}. They will contact you about your final pay and returning equipment.`,
        link: 'resign',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  private self(user: AuthUser): string {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return user.employeeId;
  }

  private async row(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = await tx.query(`select r.*, e.full_name as employee_name from resignations r join employees e on e.id = r.employee_id where r.id = $1 for update of r`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Resignation not found.');
    return r.rows[0];
  }

  private async one(tx: Tx, id: string): Promise<Resignation> {
    return toResignation((await tx.query(`${SELECT} where r.id = $1`, [id])).rows[0]);
  }
}

@Controller('resignations')
export class ResignationsController {
  constructor(private readonly resignations: ResignationsService) {}

  @Get('me')
  async mine(@CurrentUser() user: AuthUser) {
    return { resignation: await this.resignations.mine(user) };
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.resignations.list(user);
  }

  @Get('employee/:employeeId')
  async forEmployee(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return { resignation: await this.resignations.forEmployee(user, employeeId) };
  }

  @Post()
  submit(@CurrentUser() user: AuthUser, @Body() dto: ResignDto) {
    return this.resignations.submit(user, dto);
  }

  @HttpCode(200)
  @Post(':id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.resignations.withdraw(user, id);
  }

  @HttpCode(200)
  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.resignations.accept(user, id);
  }
}

@Module({ controllers: [ResignationsController], providers: [ResignationsService] })
export class ResignationsModule {}
