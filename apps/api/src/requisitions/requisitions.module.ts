import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { AuditService } from '../audit/audit.module.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CONTRACT_TYPES } from '../recruiting/recruiting.dto.js';

const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;

export class CreateRequisitionDto {
  @IsString() @Length(2, 150) title: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) headcount: number;
  @IsIn(['new', 'replacement']) reason: 'new' | 'replacement';
  /** Who is being replaced (reason = replacement). */
  @IsOptional() @IsUUID() replacesEmployeeId?: string;
  @IsOptional() @IsIn(CONTRACT_TYPES) contractType?: (typeof CONTRACT_TYPES)[number];
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryMin?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryMax?: number;
  @IsOptional() @IsDateString({ strict: true }) targetDate?: string;
  /** Why the team needs this person: workload, a new project, someone leaving. */
  @IsString() @Length(10, 2000) justification: string;
}

export class DecideRequisitionDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ListRequisitionsQuery {
  @IsOptional() @IsIn(STATUSES) status?: (typeof STATUSES)[number];
}

export interface Requisition {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  headcount: number;
  reason: 'new' | 'replacement';
  replacesEmployeeId: string | null;
  replacesEmployeeName: string | null;
  contractType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  targetDate: string | null;
  justification: string;
  status: (typeof STATUSES)[number];
  requestedBy: string;
  requestedByName: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  jobId: string | null;
  jobStatus: 'draft' | 'open' | 'closed' | null;
  hired: number;
  createdAt: string;
}

const SELECT = `
  select r.*, d.name as department_name, x.full_name as replaces_name, u.full_name as requested_by_name, dd.full_name as decided_by_name,
         j.id as job_id, j.status as job_status,
         (select count(*)::int from candidates c where c.job_id = j.id and c.stage = 'hired') as hired
  from job_requisitions r
  left join departments d on d.id = r.department_id
  left join employees x on x.id = r.replaces_employee_id
  join users u on u.id = r.requested_by
  left join users dd on dd.id = r.decided_by
  left join jobs j on j.requisition_id = r.id`;

function toRequisition(r: Record<string, any>): Requisition {
  return {
    id: r.id,
    title: r.title,
    departmentId: r.department_id,
    departmentName: r.department_name,
    headcount: r.headcount,
    reason: r.reason,
    replacesEmployeeId: r.replaces_employee_id,
    replacesEmployeeName: r.replaces_name,
    contractType: r.contract_type,
    salaryMin: r.salary_min,
    salaryMax: r.salary_max,
    targetDate: r.target_date,
    justification: r.justification,
    status: r.status,
    requestedBy: r.requested_by,
    requestedByName: r.requested_by_name,
    decidedByName: r.decided_by_name,
    decidedAt: r.decided_at,
    decisionNote: r.decision_note,
    jobId: r.job_id,
    jobStatus: r.job_status,
    hired: r.hired ?? 0,
    createdAt: r.created_at,
  };
}

/**
 * Job requisitions (SDLC FR-25): a manager asks for headcount with a reason and a budget; the owner
 * or HR approve it, and HR posts the job from it (POST recruiting/jobs with requisitionId).
 */
@Injectable()
export class RequisitionsService {
  constructor(
    private readonly db: DbService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** HR sees every requisition; a manager sees the ones they asked for. */
  list(user: AuthUser, status?: string): Promise<Requisition[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (!isHr(user)) where.push(`r.requested_by = $${params.push(user.userId)}`);
      if (status) where.push(`r.status = $${params.push(status)}`);
      const r = await tx.query(`${SELECT} ${where.length ? `where ${where.join(' and ')}` : ''} order by (r.status = 'pending') desc, r.created_at desc limit 200`, params);
      return r.rows.map(toRequisition);
    });
  }

  create(user: AuthUser, dto: CreateRequisitionDto): Promise<Requisition> {
    if (dto.salaryMin != null && dto.salaryMax != null && dto.salaryMax < dto.salaryMin) throw new BadRequestException('salaryMax is less than salaryMin.');
    if (dto.reason === 'replacement' && !dto.replacesEmployeeId) throw new BadRequestException('Say who is being replaced.');
    return this.db.tenant(user.companyId, async (tx) => {
      if (dto.departmentId && !(await tx.query('select 1 from departments where id = $1', [dto.departmentId])).rowCount) throw new BadRequestException('Unknown department.');
      if (dto.replacesEmployeeId && !(await tx.query('select 1 from employees where id = $1', [dto.replacesEmployeeId])).rowCount) throw new BadRequestException('Unknown employee.');
      const r = await tx.query<{ id: string }>(
        `insert into job_requisitions (company_id, requested_by, title, department_id, headcount, reason, replaces_employee_id, contract_type, salary_min, salary_max, target_date, justification)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
        [
          user.companyId,
          user.userId,
          dto.title.trim(),
          dto.departmentId ?? null,
          dto.headcount,
          dto.reason,
          dto.reason === 'replacement' ? dto.replacesEmployeeId : null,
          dto.contractType ?? 'open_ended',
          dto.salaryMin ?? null,
          dto.salaryMax ?? null,
          dto.targetDate ?? null,
          dto.justification.trim(),
        ],
      );
      const req = await this.one(tx, r.rows[0]!.id);
      await this.notifications.notify(tx, user.companyId, await this.notifications.hrUsers(tx), {
        category: 'people',
        titleAr: `طلب احتياج: ${req.title} (${req.headcount})`,
        titleEn: `Headcount request: ${req.title} (${req.headcount})`,
        bodyAr: `من ${req.requestedByName}${req.departmentName ? ` · ${req.departmentName}` : ''}`,
        bodyEn: `From ${req.requestedByName}${req.departmentName ? ` · ${req.departmentName}` : ''}`,
        link: 'requisitions',
      }, user.userId);
      return req;
    });
  }

  decide(user: AuthUser, id: string, decision: 'approved' | 'rejected', dto: DecideRequisitionDto): Promise<Requisition> {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.pending(tx, id);
      // Someone else signs off on a request for headcount; the owner can approve their own.
      if (req.requested_by === user.userId && user.role !== 'owner') throw new ForbiddenException('Someone else has to decide on your own request.');
      if (decision === 'rejected' && !dto.note?.trim()) throw new BadRequestException('Say why, so the manager knows.');
      await tx.query(`update job_requisitions set status = $2, decided_by = $3, decided_at = now(), decision_note = $4 where id = $1`, [id, decision, user.userId, dto.note?.trim() || null]);
      const ok = decision === 'approved';
      await this.audit.record(tx, user, {
        action: ok ? 'requisition.approve' : 'requisition.reject',
        entity: 'requisition',
        entityId: id,
        entityLabel: `${req.title} × ${req.headcount}`,
        changes: { headcount: req.headcount, salaryMin: req.salary_min, salaryMax: req.salary_max, ...(dto.note ? { note: dto.note } : {}) },
      });
      await this.notifications.notify(tx, user.companyId, [req.requested_by], {
        category: 'people',
        titleAr: ok ? `تمت الموافقة على طلب ${req.title}` : `رُفض طلب ${req.title}`,
        titleEn: ok ? `${req.title}: request approved` : `${req.title}: request declined`,
        bodyAr: ok ? 'ستنشر الموارد البشرية إعلان الوظيفة' : dto.note,
        bodyEn: ok ? 'HR will post the job' : dto.note,
        link: 'requisitions',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  cancel(user: AuthUser, id: string): Promise<Requisition> {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.pending(tx, id);
      if (req.requested_by !== user.userId && !isHr(user)) throw new ForbiddenException();
      await tx.query(`update job_requisitions set status = 'cancelled', decided_by = $2, decided_at = now() where id = $1`, [id, user.userId]);
      return this.one(tx, id);
    });
  }

  private async pending(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = (await tx.query('select * from job_requisitions where id = $1 for update', [id])).rows[0];
    if (!r) throw new NotFoundException('Requisition not found.');
    if (r.status !== 'pending') throw new ConflictException(`Requisition is already ${r.status}.`);
    return r;
  }

  private async one(tx: Tx, id: string): Promise<Requisition> {
    const r = (await tx.query(`${SELECT} where r.id = $1`, [id])).rows[0];
    if (!r) throw new NotFoundException('Requisition not found.');
    return toRequisition(r);
  }
}

@Roles('owner', 'hr', 'manager')
@Controller('requisitions')
export class RequisitionsController {
  constructor(private readonly requisitions: RequisitionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListRequisitionsQuery) {
    return this.requisitions.list(user, q.status);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequisitionDto) {
    return this.requisitions.create(user, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideRequisitionDto) {
    return this.requisitions.decide(user, id, 'approved', dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideRequisitionDto) {
    return this.requisitions.decide(user, id, 'rejected', dto);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requisitions.cancel(user, id);
  }
}

@Global()
@Module({ controllers: [RequisitionsController], providers: [RequisitionsService], exports: [RequisitionsService] })
export class RequisitionsModule {}
