import { Body, Controller, Delete, Get, Global, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { DbService } from '../db/db.service.js';
import { AuditService } from '../audit/audit.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';

export class CreateAnnouncementDto {
  @IsString() @Length(3, 160) title: string;
  @IsString() @Length(3, 5000) body: string;
  /** Only this department; everyone when left out. */
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsBoolean() pinned?: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  departmentId: string | null;
  departmentName: string | null;
  pinned: boolean;
  createdByName: string | null;
  createdAt: string;
  read: boolean;
  /** HR only: how many of the people it went to have opened it. */
  readCount?: number;
  audience?: number;
}

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** What the user can see: company-wide ones and their own department's. HR sees all. */
  list(user: AuthUser): Promise<Announcement[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const hr = isHr(user);
      const dept = user.employeeId ? ((await tx.query('select department_id from employees where id = $1', [user.employeeId])).rows[0]?.department_id ?? null) : null;
      const r = await tx.query(
        `select a.*, d.name as department_name, u.full_name as created_by_name,
           exists (select 1 from announcement_reads x where x.announcement_id = a.id and x.user_id = $1) as read,
           (select count(*)::int from announcement_reads x where x.announcement_id = a.id) as read_count,
           (select count(*)::int from users uu join employees e on e.user_id = uu.id
              where uu.is_active and e.status = 'active' and (a.department_id is null or e.department_id = a.department_id)) as audience
         from announcements a left join departments d on d.id = a.department_id left join users u on u.id = a.created_by
         where $2 or a.department_id is null or a.department_id = $3
         order by a.pinned desc, a.created_at desc limit 50`,
        [user.userId, hr, dept],
      );
      return r.rows.map((x) => ({
        id: x.id,
        title: x.title,
        body: x.body,
        departmentId: x.department_id,
        departmentName: x.department_name,
        pinned: x.pinned,
        createdByName: x.created_by_name,
        createdAt: x.created_at,
        read: x.read,
        ...(hr ? { readCount: x.read_count, audience: x.audience } : {}),
      }));
    });
  }

  create(user: AuthUser, dto: CreateAnnouncementDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      if (dto.departmentId && !(await tx.query('select 1 from departments where id = $1', [dto.departmentId])).rowCount) throw new NotFoundException('Department not found.');
      const r = await tx.query(
        `insert into announcements (company_id, title, body, department_id, pinned, created_by) values (app_company_id(), $1, $2, $3, $4, $5) returning id`,
        [dto.title, dto.body, dto.departmentId ?? null, dto.pinned ?? false, user.userId],
      );
      const id = r.rows[0].id as string;
      // The author has read it.
      await tx.query('insert into announcement_reads (company_id, announcement_id, user_id) values (app_company_id(), $1, $2)', [id, user.userId]);
      const users = (
        await tx.query(
          `select u.id from users u join employees e on e.user_id = u.id where u.is_active and e.status = 'active' and ($1::uuid is null or e.department_id = $1) and u.id <> $2`,
          [dto.departmentId ?? null, user.userId],
        )
      ).rows.map((x) => x.id as string);
      const preview = dto.body.length > 140 ? `${dto.body.slice(0, 137)}…` : dto.body;
      await this.notifications.notify(tx, user.companyId, users, { category: 'people', titleAr: `📣 ${dto.title}`, titleEn: `📣 ${dto.title}`, bodyAr: preview, bodyEn: preview, link: `announcement:${id}` }, user.userId);
      await this.audit.record(tx, user, { action: 'announcement.create', entity: 'company', entityId: id, entityLabel: dto.title, changes: { audience: users.length, departmentId: dto.departmentId ?? null } });
      return { id, sentTo: users.length };
    });
  }

  remove(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const a = (await tx.query('delete from announcements where id = $1 returning title', [id])).rows[0];
      if (!a) throw new NotFoundException('Announcement not found.');
      await this.audit.record(tx, user, { action: 'announcement.delete', entity: 'company', entityId: id, entityLabel: a.title });
    });
  }

  read(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      if (!(await tx.query('select 1 from announcements where id = $1', [id])).rowCount) throw new NotFoundException('Announcement not found.');
      await tx.query('insert into announcement_reads (company_id, announcement_id, user_id) values (app_company_id(), $1, $2) on conflict do nothing', [id, user.userId]);
    });
  }
}

@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.announcements.list(user);
  }

  @Roles('owner', 'hr')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnnouncementDto) {
    return this.announcements.create(user, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(204)
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.remove(user, id);
  }

  @HttpCode(204)
  @Post(':id/read')
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.read(user, id);
  }
}

@Global()
@Module({ controllers: [AnnouncementsController], providers: [AnnouncementsService] })
export class AnnouncementsModule {}
