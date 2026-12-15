import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Global,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.module.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { addDays, todayInCairo, weekday } from '../common/dates.js';
import { CompaniesService } from '../companies/companies.service.js';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COLORS = ['teal', 'blue', 'violet', 'amber', 'rose', 'green', 'slate'] as const;
const FIELD_TYPES = ['text', 'number', 'link'] as const;
/** An employee can write or fix a report for today and the 3 days before. */
const BACKDATE_DAYS = 3;

// ── DTOs ────────────────────────────────────────────────────────────────────────────────────

export class ReportFieldDto {
  /** Kept when editing an existing field, so old answers still match. */
  @IsOptional() @Matches(/^[a-z0-9]{4,12}$/) key?: string;
  @IsString() @Length(2, 80) label: string;
  @IsOptional() @IsString() @MaxLength(80) labelEn?: string;
  @IsIn(FIELD_TYPES) type: (typeof FIELD_TYPES)[number];
  @IsOptional() @IsBoolean() required?: boolean;
}

export class JobRoleDto {
  @IsString() @Length(2, 80) name: string;
  @IsOptional() @IsString() @MaxLength(80) nameEn?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsIn(COLORS) color?: (typeof COLORS)[number];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ReportFieldDto) reportFields?: ReportFieldDto[];
}

export class UpdateJobRoleDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(80) nameEn?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsIn(COLORS) color?: (typeof COLORS)[number];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ReportFieldDto) reportFields?: ReportFieldDto[];
}

export class SetEmployeeRolesDto {
  @IsArray() @ArrayMaxSize(10) @IsUUID('4', { each: true }) roleIds: string[];
}

export class RoleMembersDto {
  @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) employeeIds: string[];
}

export class WriteReportDto {
  @IsString() @Length(3, 5000) summary: string;
  /** Answers to the job roles' fields: { "<roleId>.<key>": value }. */
  @IsOptional() @IsObject() answers?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(2000) blockers?: string;
  @IsOptional() @IsString() @MaxLength(2000) tomorrow?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(24) hours?: number;
}

export class ReviewReportDto {
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class TeamReportsQuery {
  @IsOptional() @Matches(DATE) date?: string;
  @IsOptional() @IsUUID() roleId?: string;
}

export class ReportHistoryQuery {
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────

export interface ReportField {
  key: string;
  label: string;
  labelEn: string | null;
  type: (typeof FIELD_TYPES)[number];
  required: boolean;
}

export interface JobRole {
  id: string;
  name: string;
  nameEn: string | null;
  description: string | null;
  color: string;
  reportFields: ReportField[];
  members: Array<{ id: string; fullName: string; jobTitle: string | null }>;
}

export interface TemplateField extends ReportField {
  /** "<roleId>.<key>", the key of the answer. */
  id: string;
  roleId: string;
  roleName: string;
}

export interface Answer {
  roleId: string;
  roleName: string;
  key: string;
  label: string;
  type: string;
  value: string | number;
}

export interface DailyReport {
  id: string;
  employeeId: string;
  employeeName: string;
  jobTitle: string | null;
  roles: string[];
  date: string;
  summary: string;
  answers: Answer[];
  blockers: string | null;
  tomorrow: string | null;
  hours: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

const newKey = () => randomBytes(4).toString('hex');

function cleanFields(fields: ReportFieldDto[] | undefined): ReportField[] {
  const seen = new Set<string>();
  return (fields ?? []).map((f) => {
    let key = f.key ?? newKey();
    while (seen.has(key)) key = newKey();
    seen.add(key);
    return { key, label: f.label.trim(), labelEn: f.labelEn?.trim() || null, type: f.type, required: !!f.required };
  });
}

const REPORT_SELECT = `
  select r.*, e.full_name as employee_name, e.job_title, e.manager_id, u.full_name as reviewed_by_name,
         coalesce((select array_agg(j.name order by j.name) from employee_job_roles x join job_roles j on j.id = x.job_role_id where x.employee_id = e.id), '{}') as roles
  from daily_reports r join employees e on e.id = r.employee_id left join users u on u.id = r.reviewed_by`;

function toReport(r: Record<string, any>): DailyReport {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    jobTitle: r.job_title,
    roles: r.roles,
    date: typeof r.report_date === 'string' ? r.report_date : r.report_date.toISOString().slice(0, 10),
    summary: r.summary,
    answers: r.answers,
    blockers: r.blockers,
    tomorrow: r.tomorrow,
    hours: r.hours === null ? null : Number(r.hours),
    reviewedByName: r.reviewed_by_name,
    reviewedAt: r.reviewed_at?.toISOString() ?? null,
    reviewNote: r.review_note,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

// ── Job roles ───────────────────────────────────────────────────────────────────────────────

@Injectable()
export class JobRolesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  list(user: AuthUser): Promise<JobRole[]> {
    return this.db.tenant(user.companyId, (tx) => this.load(tx));
  }

  private async load(tx: Tx, id?: string): Promise<JobRole[]> {
    const r = await tx.query(
      `select j.*,
         coalesce((select json_agg(json_build_object('id', e.id, 'fullName', e.full_name, 'jobTitle', e.job_title) order by e.full_name)
                   from employee_job_roles x join employees e on e.id = x.employee_id
                   where x.job_role_id = j.id and e.status = 'active'), '[]') as members
       from job_roles j ${id ? 'where j.id = $1' : ''} order by j.name`,
      id ? [id] : [],
    );
    return r.rows.map((j) => ({
      id: j.id,
      name: j.name,
      nameEn: j.name_en,
      description: j.description,
      color: j.color,
      reportFields: j.report_fields,
      members: j.members,
    }));
  }

  create(user: AuthUser, dto: JobRoleDto): Promise<JobRole> {
    return this.db.tenant(user.companyId, async (tx) => {
      try {
        const r = await tx.query(
          `insert into job_roles (company_id, name, name_en, description, color, report_fields) values ($1, $2, $3, $4, $5, $6) returning id`,
          [user.companyId, dto.name.trim(), dto.nameEn?.trim() || null, dto.description?.trim() || null, dto.color ?? 'teal', JSON.stringify(cleanFields(dto.reportFields))],
        );
        const id = r.rows[0].id;
        await this.audit.record(tx, user, { action: 'job_role.create', entity: 'job_role', entityId: id, entityLabel: dto.name });
        return (await this.load(tx, id))[0]!;
      } catch (err) {
        if ((err as { code?: string }).code === '23505') throw new ConflictException('A job role with this name already exists.');
        throw err;
      }
    });
  }

  update(user: AuthUser, id: string, dto: UpdateJobRoleDto): Promise<JobRole> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = (await tx.query('select * from job_roles where id = $1 for update', [id])).rows[0];
      if (!cur) throw new NotFoundException('Job role not found.');
      try {
        await tx.query(
          `update job_roles set name = $2, name_en = $3, description = $4, color = $5, report_fields = $6 where id = $1`,
          [
            id,
            dto.name?.trim() ?? cur.name,
            dto.nameEn !== undefined ? dto.nameEn.trim() || null : cur.name_en,
            dto.description !== undefined ? dto.description.trim() || null : cur.description,
            dto.color ?? cur.color,
            dto.reportFields ? JSON.stringify(cleanFields(dto.reportFields)) : JSON.stringify(cur.report_fields),
          ],
        );
      } catch (err) {
        if ((err as { code?: string }).code === '23505') throw new ConflictException('A job role with this name already exists.');
        throw err;
      }
      await this.audit.record(tx, user, { action: 'job_role.update', entity: 'job_role', entityId: id, entityLabel: dto.name ?? cur.name });
      return (await this.load(tx, id))[0]!;
    });
  }

  remove(user: AuthUser, id: string): Promise<{ ok: true }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query('delete from job_roles where id = $1 returning name', [id]);
      if (!r.rowCount) throw new NotFoundException('Job role not found.');
      await this.audit.record(tx, user, { action: 'job_role.delete', entity: 'job_role', entityId: id, entityLabel: r.rows[0].name });
      return { ok: true as const };
    });
  }

  /** Who has this role: replaces the list. */
  setMembers(user: AuthUser, id: string, dto: RoleMembersDto): Promise<JobRole> {
    return this.db.tenant(user.companyId, async (tx) => {
      const role = (await tx.query('select name from job_roles where id = $1', [id])).rows[0];
      if (!role) throw new NotFoundException('Job role not found.');
      const ids = [...new Set(dto.employeeIds)];
      const found = await tx.query(`select id from employees where id = any($1::uuid[]) and status = 'active'`, [ids]);
      if (found.rowCount !== ids.length) throw new BadRequestException('Some employees were not found or have left.');
      await tx.query('delete from employee_job_roles where job_role_id = $1 and not (employee_id = any($2::uuid[]))', [id, ids]);
      for (const e of ids) {
        await tx.query(`insert into employee_job_roles (company_id, employee_id, job_role_id) values ($1, $2, $3) on conflict do nothing`, [user.companyId, e, id]);
      }
      await this.audit.record(tx, user, { action: 'job_role.members', entity: 'job_role', entityId: id, entityLabel: role.name, changes: { members: { from: null, to: ids.length } } });
      return (await this.load(tx, id))[0]!;
    });
  }

  /** One employee's roles. Everyone who can see the employee can see them. */
  ofEmployee(user: AuthUser, employeeId: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select j.id, j.name, j.name_en, j.color from employee_job_roles x join job_roles j on j.id = x.job_role_id where x.employee_id = $1 order by j.name`,
        [employeeId],
      );
      return r.rows.map((j) => ({ id: j.id, name: j.name, nameEn: j.name_en, color: j.color }));
    });
  }

  /** Sets one employee's roles (replaces them). */
  setForEmployee(user: AuthUser, employeeId: string, dto: SetEmployeeRolesDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = (await tx.query('select full_name from employees where id = $1', [employeeId])).rows[0];
      if (!emp) throw new NotFoundException('Employee not found.');
      const ids = [...new Set(dto.roleIds)];
      const found = await tx.query('select name from job_roles where id = any($1::uuid[])', [ids]);
      if (found.rowCount !== ids.length) throw new BadRequestException('Unknown job role.');
      await tx.query('delete from employee_job_roles where employee_id = $1 and not (job_role_id = any($2::uuid[]))', [employeeId, ids]);
      for (const id of ids) {
        await tx.query(`insert into employee_job_roles (company_id, employee_id, job_role_id) values ($1, $2, $3) on conflict do nothing`, [user.companyId, employeeId, id]);
      }
      await this.audit.record(tx, user, {
        action: 'employee.job_roles',
        entity: 'employee',
        entityId: employeeId,
        entityLabel: emp.full_name,
        changes: { jobRoles: { from: null, to: found.rows.map((x) => x.name).join('، ') } },
      });
      return this.ofEmployeeTx(tx, employeeId);
    });
  }

  private async ofEmployeeTx(tx: Tx, employeeId: string) {
    const r = await tx.query(
      `select j.id, j.name, j.name_en, j.color from employee_job_roles x join job_roles j on j.id = x.job_role_id where x.employee_id = $1 order by j.name`,
      [employeeId],
    );
    return r.rows.map((j) => ({ id: j.id, name: j.name, nameEn: j.name_en, color: j.color }));
  }

  /** The extra report questions for an employee, from all their roles. */
  async template(tx: Tx, employeeId: string): Promise<TemplateField[]> {
    const r = await tx.query(
      `select j.id, j.name, j.report_fields from employee_job_roles x join job_roles j on j.id = x.job_role_id where x.employee_id = $1 order by j.name`,
      [employeeId],
    );
    return r.rows.flatMap((j) => (j.report_fields as ReportField[]).map((f) => ({ ...f, id: `${j.id}.${f.key}`, roleId: j.id, roleName: j.name })));
  }
}

// ── Daily reports ───────────────────────────────────────────────────────────────────────────

@Injectable()
export class DailyReportsService {
  constructor(
    private readonly db: DbService,
    private readonly roles: JobRolesService,
    private readonly notifications: NotificationsService,
    private readonly companies: CompaniesService,
  ) {}

  private own(user: AuthUser): string {
    if (!user.employeeId) throw new ForbiddenException('Only employees write daily reports.');
    return user.employeeId;
  }

  /** The signed-in employee's reports, the questions their roles add, and whether today is written. */
  mine(user: AuthUser, q: ReportHistoryQuery) {
    const employeeId = this.own(user);
    const today = todayInCairo();
    return this.db.tenant(user.companyId, async (tx) => {
      const from = q.from ?? addDays(today, -30);
      const to = q.to ?? today;
      const r = await tx.query(`${REPORT_SELECT} where r.employee_id = $1 and r.report_date between $2 and $3 order by r.report_date desc`, [employeeId, from, to]);
      return {
        today,
        earliest: addDays(today, -BACKDATE_DAYS),
        template: await this.roles.template(tx, employeeId),
        reports: r.rows.map(toReport),
      };
    });
  }

  /** Writes or corrects the employee's report for a day (today or up to 3 days back). */
  write(user: AuthUser, date: string, dto: WriteReportDto): Promise<DailyReport> {
    const employeeId = this.own(user);
    if (!DATE.test(date)) throw new BadRequestException('date must be YYYY-MM-DD.');
    const today = todayInCairo();
    if (date > today) throw new BadRequestException('You cannot write a report for a day that has not come yet.');
    if (date < addDays(today, -BACKDATE_DAYS)) throw new BadRequestException(`Reports can be written up to ${BACKDATE_DAYS} days back.`);
    return this.db.tenant(user.companyId, async (tx) => {
      const existing = (await tx.query('select id, reviewed_at from daily_reports where employee_id = $1 and report_date = $2 for update', [employeeId, date])).rows[0];
      if (existing?.reviewed_at) throw new ConflictException('This report has been reviewed and can no longer be changed.');
      const answers = this.checkAnswers(await this.roles.template(tx, employeeId), dto.answers ?? {});
      const values = [dto.summary.trim(), JSON.stringify(answers), dto.blockers?.trim() || null, dto.tomorrow?.trim() || null, dto.hours ?? null];
      let id: string;
      if (existing) {
        await tx.query(`update daily_reports set summary = $2, answers = $3, blockers = $4, tomorrow = $5, hours = $6, updated_at = now() where id = $1`, [existing.id, ...values]);
        id = existing.id;
      } else {
        id = (
          await tx.query(
            `insert into daily_reports (company_id, employee_id, report_date, summary, answers, blockers, tomorrow, hours)
             values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
            [user.companyId, employeeId, date, ...values],
          )
        ).rows[0].id;
      }
      return toReport((await tx.query(`${REPORT_SELECT} where r.id = $1`, [id])).rows[0]);
    });
  }

  private checkAnswers(template: TemplateField[], given: Record<string, unknown>): Answer[] {
    const known = new Map(template.map((f) => [f.id, f]));
    for (const k of Object.keys(given)) if (!known.has(k)) throw new BadRequestException(`Unknown report field ${k}.`);
    const out: Answer[] = [];
    for (const f of template) {
      const raw = given[f.id];
      const empty = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
      if (empty) {
        if (f.required) throw new BadRequestException(`“${f.label}” is required.`);
        continue;
      }
      let value: string | number;
      if (f.type === 'number') {
        value = Number(raw);
        if (!Number.isFinite(value)) throw new BadRequestException(`“${f.label}” must be a number.`);
      } else {
        value = String(raw).trim().slice(0, 2000);
        if (f.type === 'link' && !/^https?:\/\/\S+$/i.test(value)) throw new BadRequestException(`“${f.label}” must be a link (http…).`);
      }
      out.push({ roleId: f.roleId, roleName: f.roleName, key: f.key, label: f.label, type: f.type, value });
    }
    return out;
  }

  /** The SQL condition for the employees this user may read reports of. */
  private scope(user: AuthUser, params: unknown[]): string {
    if (isHr(user)) return 'true';
    if (user.role === 'manager' && user.employeeId) return `(e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`;
    if (user.employeeId) return `e.id = $${params.push(user.employeeId)}`;
    return 'false';
  }

  /** One day for the team (manager) or everyone (HR): who wrote, and who has not yet. */
  team(user: AuthUser, q: TeamReportsQuery) {
    if (!isHr(user) && user.role !== 'manager') throw new ForbiddenException('Managers and HR only.');
    const date = q.date ?? todayInCairo();
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [date];
      let where = `e.status = 'active' and e.hire_date <= $1 and ${this.scope(user, params)}`;
      // A manager reads their team, not their own report here.
      if (!isHr(user)) where += ` and e.id <> $${params.push(user.employeeId)}`;
      if (q.roleId) where += ` and exists (select 1 from employee_job_roles x where x.employee_id = e.id and x.job_role_id = $${params.push(q.roleId)})`;
      const written = await tx.query(`${REPORT_SELECT} where r.report_date = $1 and ${where} order by e.full_name`, params);
      const missing = await tx.query(
        `select e.id, e.full_name, e.job_title,
           exists (select 1 from leave_requests l where l.employee_id = e.id and l.status = 'approved' and $1::date between l.start_date and l.end_date) as on_leave,
           coalesce((select array_agg(j.name order by j.name) from employee_job_roles x join job_roles j on j.id = x.job_role_id where x.employee_id = e.id), '{}') as roles
         from employees e
         where ${where} and not exists (select 1 from daily_reports r where r.employee_id = e.id and r.report_date = $1)
         order by e.full_name`,
        params,
      );
      const weekend = (await this.companies.settings(tx)).weekendDays.includes(weekday(date));
      return {
        date,
        weekend,
        reports: written.rows.map(toReport),
        missing: missing.rows.map((m) => ({ employeeId: m.id, fullName: m.full_name, jobTitle: m.job_title, roles: m.roles, onLeave: m.on_leave })),
      };
    });
  }

  /** One employee's reports over a period (the profile tab). */
  history(user: AuthUser, q: ReportHistoryQuery): Promise<DailyReport[]> {
    const employeeId = q.employeeId ?? this.own(user);
    const today = todayInCairo();
    return this.db.tenant(user.companyId, async (tx) => {
      if (employeeId !== user.employeeId) {
        const p: unknown[] = [employeeId];
        const visible = await tx.query(`select 1 from employees e where e.id = $1 and ${this.scope(user, p)}`, p);
        if (!visible.rowCount) throw new ForbiddenException('You cannot see this employee’s reports.');
      }
      const r = await tx.query(
        `${REPORT_SELECT} where r.employee_id = $1 and r.report_date between $2 and $3 order by r.report_date desc`,
        [employeeId, q.from ?? addDays(today, -30), q.to ?? today],
      );
      return r.rows.map(toReport);
    });
  }

  /** The manager or HR has read it; the employee is told, with the note if any. */
  review(user: AuthUser, id: string, dto: ReviewReportDto): Promise<DailyReport> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = (await tx.query(`${REPORT_SELECT} where r.id = $1 for update of r`, [id])).rows[0];
      if (!r) throw new NotFoundException('Report not found.');
      const isManager = user.role === 'manager' && !!user.employeeId && r.manager_id === user.employeeId;
      if (!isHr(user) && !isManager) throw new ForbiddenException('Only the employee’s manager or HR can review this report.');
      if (r.employee_id === user.employeeId) throw new ForbiddenException('You cannot review your own report.');
      const note = dto.note?.trim() || null;
      await tx.query(`update daily_reports set reviewed_by = $2, reviewed_at = now(), review_note = $3 where id = $1`, [id, user.userId, note]);
      const date = toReport(r).date;
      await this.notifications.notify(
        tx,
        user.companyId,
        [await this.notifications.userOf(tx, r.employee_id)],
        {
          category: 'people',
          titleAr: 'قرأ مديرك تقريرك',
          titleEn: 'Your report was reviewed',
          bodyAr: note ? `تقرير ${date}: ${note}` : `تمت قراءة تقرير يوم ${date}.`,
          bodyEn: note ? `Report for ${date}: ${note}` : `Your report for ${date} was read.`,
          link: 'reports',
        },
        user.userId,
      );
      return toReport((await tx.query(`${REPORT_SELECT} where r.id = $1`, [id])).rows[0]);
    });
  }
}

// ── Routes ──────────────────────────────────────────────────────────────────────────────────

@Controller('job-roles')
export class JobRolesController {
  constructor(private readonly roles: JobRolesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.roles.list(user);
  }

  @Roles('owner', 'hr')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: JobRoleDto) {
    return this.roles.create(user, dto);
  }

  @Roles('owner', 'hr')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJobRoleDto) {
    return this.roles.update(user, id, dto);
  }

  @Roles('owner', 'hr')
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.roles.remove(user, id);
  }

  @Roles('owner', 'hr')
  @Put(':id/members')
  members(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RoleMembersDto) {
    return this.roles.setMembers(user, id, dto);
  }
}

@Controller()
export class EmployeeJobRolesController {
  constructor(private readonly roles: JobRolesService) {}

  @Get('employees/:id/job-roles')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.roles.ofEmployee(user, id);
  }

  @Roles('owner', 'hr')
  @Put('employees/:id/job-roles')
  set(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetEmployeeRolesDto) {
    return this.roles.setForEmployee(user, id, dto);
  }
}

@Controller('reports')
export class DailyReportsController {
  constructor(private readonly reports: DailyReportsService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser, @Query() q: ReportHistoryQuery) {
    return this.reports.mine(user, q);
  }

  @Put('me/:date')
  write(@CurrentUser() user: AuthUser, @Param('date') date: string, @Body() dto: WriteReportDto) {
    return this.reports.write(user, date, dto);
  }

  @Roles('owner', 'hr', 'manager')
  @Get('team')
  team(@CurrentUser() user: AuthUser, @Query() q: TeamReportsQuery) {
    return this.reports.team(user, q);
  }

  @Get()
  history(@CurrentUser() user: AuthUser, @Query() q: ReportHistoryQuery) {
    return this.reports.history(user, q);
  }

  @Roles('owner', 'hr', 'manager')
  @HttpCode(200)
  @Post(':id/review')
  review(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewReportDto) {
    return this.reports.review(user, id, dto);
  }
}

@Global()
@Module({
  controllers: [JobRolesController, EmployeeJobRolesController, DailyReportsController],
  providers: [JobRolesService, DailyReportsService],
  exports: [JobRolesService, DailyReportsService],
})
export class ReportsModule {}
