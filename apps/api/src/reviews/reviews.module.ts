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
  Put,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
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
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CRITERIA = 12;

/** Used when HR opens a cycle without its own criteria. Weights add up to 100. */
export const DEFAULT_CRITERIA: Array<Omit<Criterion, 'key'>> = [
  { label: 'جودة العمل', labelEn: 'Quality of work', description: 'دقة العمل وقلة الأخطاء ومستوى الإتقان.', weight: 30 },
  { label: 'الإنتاجية والمواعيد', labelEn: 'Productivity and deadlines', description: 'حجم العمل المنجز والالتزام بالمواعيد.', weight: 25 },
  { label: 'التعاون والتواصل', labelEn: 'Teamwork and communication', description: 'العمل مع الفريق ووضوح التواصل.', weight: 20 },
  { label: 'الالتزام والانضباط', labelEn: 'Commitment and discipline', description: 'الحضور واتباع سياسات الشركة.', weight: 15 },
  { label: 'المبادرة والتطوّر', labelEn: 'Initiative and growth', description: 'اقتراح حلول وتعلّم أشياء جديدة.', weight: 10 },
];

// ── DTOs ────────────────────────────────────────────────────────────────────────────────────

export class CriterionDto {
  @IsString() @Length(2, 80) label: string;
  @IsOptional() @IsString() @MaxLength(80) labelEn?: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsInt() @Min(1) @Max(100) weight: number;
}

export class CreateCycleDto {
  @IsString() @Length(3, 120) name: string;
  @Matches(DATE) periodStart: string;
  @Matches(DATE) periodEnd: string;
  @Matches(DATE) dueDate: string;
  /** The employee rates themself before the manager. Default true. */
  @IsOptional() @IsBoolean() selfReview?: boolean;
  /** Leave out for the default criteria. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_CRITERIA) @ValidateNested({ each: true }) @Type(() => CriterionDto) criteria?: CriterionDto[];
  /** Only this department. Leave out for everyone. */
  @IsOptional() @IsUUID() departmentId?: string;
}

export class RatingDto {
  @IsInt() @Min(1) @Max(5) score: number;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class SelfReviewDto {
  /** { "<criterion key>": 1-5 } */
  @IsObject() ratings: Record<string, number>;
  @IsOptional() @IsString() @MaxLength(3000) comment?: string;
  /** false keeps it as a draft. */
  @IsOptional() @IsBoolean() submit?: boolean;
}

export class ManagerReviewDto {
  /** { "<criterion key>": { score: 1-5, note? } } */
  @IsObject() ratings: Record<string, RatingDto>;
  @IsOptional() @IsString() @MaxLength(3000) strengths?: string;
  @IsOptional() @IsString() @MaxLength(3000) improvements?: string;
  @IsOptional() @IsString() @MaxLength(3000) goals?: string;
  @IsOptional() @IsString() @MaxLength(3000) comment?: string;
  @IsOptional() @IsBoolean() submit?: boolean;
}

export class AcknowledgeDto {
  @IsOptional() @IsString() @MaxLength(3000) comment?: string;
}

export class ReviewsQuery {
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsUUID() cycleId?: string;
}

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────

export interface Criterion {
  key: string;
  label: string;
  labelEn: string | null;
  description: string | null;
  weight: number;
}

export type ReviewStatus = 'self' | 'manager' | 'hr' | 'shared' | 'acknowledged';

export interface ReviewCycle {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  selfReview: boolean;
  criteria: Criterion[];
  status: 'open' | 'closed';
  createdAt: string;
  closedAt: string | null;
  counts?: Record<ReviewStatus, number> & { total: number };
}

export interface PerformanceReview {
  id: string;
  cycleId: string;
  cycleName: string;
  cycleStatus: 'open' | 'closed';
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  selfReview: boolean;
  criteria: Criterion[];
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  jobTitle: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  status: ReviewStatus;
  selfRatings: Record<string, number>;
  selfComment: string | null;
  selfSubmittedAt: string | null;
  /** Hidden from the employee until HR shares the review. */
  ratings: Record<string, { score: number; note?: string }> | null;
  strengths: string | null;
  improvements: string | null;
  goals: string | null;
  managerComment: string | null;
  overall: number | null;
  managerSubmittedAt: string | null;
  sharedAt: string | null;
  employeeComment: string | null;
  acknowledgedAt: string | null;
  updatedAt: string;
}

const iso = (d: unknown): string | null => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));
const day = (d: unknown): string => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

function toCycle(r: Record<string, any>): ReviewCycle {
  const cycle: ReviewCycle = {
    id: r.id,
    name: r.name,
    periodStart: day(r.period_start),
    periodEnd: day(r.period_end),
    dueDate: day(r.due_date),
    selfReview: r.self_review,
    criteria: r.criteria,
    status: r.status,
    createdAt: iso(r.created_at)!,
    closedAt: iso(r.closed_at),
  };
  if (r.total !== undefined) {
    cycle.counts = {
      total: Number(r.total),
      self: Number(r.n_self),
      manager: Number(r.n_manager),
      hr: Number(r.n_hr),
      shared: Number(r.n_shared),
      acknowledged: Number(r.n_acknowledged),
    };
  }
  return cycle;
}

const REVIEW_SELECT = `
  select pr.*, c.name as cycle_name, c.status as cycle_status, c.period_start, c.period_end, c.due_date,
         c.self_review, c.criteria, e.full_name as employee_name, e.code as employee_code, e.job_title,
         e.manager_id, rv.full_name as reviewer_name
  from performance_reviews pr
  join review_cycles c on c.id = pr.cycle_id
  join employees e on e.id = pr.employee_id
  left join employees rv on rv.id = pr.reviewer_id`;

/** asEmployee: the manager's part stays hidden until HR shares the review. */
function toReview(r: Record<string, any>, asEmployee = false): PerformanceReview {
  const hide = asEmployee && !['shared', 'acknowledged'].includes(r.status);
  return {
    id: r.id,
    cycleId: r.cycle_id,
    cycleName: r.cycle_name,
    cycleStatus: r.cycle_status,
    periodStart: day(r.period_start),
    periodEnd: day(r.period_end),
    dueDate: day(r.due_date),
    selfReview: r.self_review,
    criteria: r.criteria,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    employeeCode: r.employee_code,
    jobTitle: r.job_title,
    reviewerId: r.reviewer_id,
    reviewerName: r.reviewer_name,
    status: r.status,
    selfRatings: r.self_ratings ?? {},
    selfComment: r.self_comment,
    selfSubmittedAt: iso(r.self_submitted_at),
    ratings: hide ? null : (r.ratings ?? {}),
    strengths: hide ? null : r.strengths,
    improvements: hide ? null : r.improvements,
    goals: hide ? null : r.goals,
    managerComment: hide ? null : r.manager_comment,
    overall: hide || r.overall == null ? null : Number(r.overall),
    managerSubmittedAt: hide ? null : iso(r.manager_submitted_at),
    sharedAt: iso(r.shared_at),
    employeeComment: r.employee_comment,
    acknowledgedAt: iso(r.acknowledged_at),
    updatedAt: iso(r.updated_at)!,
  };
}

/** Weighted average of the scores, 1.00 – 5.00. */
export function overallScore(criteria: Criterion[], ratings: Record<string, { score: number }>): number {
  const total = criteria.reduce((n, c) => n + c.weight, 0);
  const sum = criteria.reduce((n, c) => n + c.weight * (ratings[c.key]?.score ?? 0), 0);
  return Math.round((sum / total) * 100) / 100;
}

// ── Service ─────────────────────────────────────────────────────────────────────────────────

@Injectable()
export class ReviewsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // Cycles (HR)

  listCycles(user: AuthUser): Promise<ReviewCycle[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select c.*, count(pr.id) as total,
                count(*) filter (where pr.status = 'self') as n_self,
                count(*) filter (where pr.status = 'manager') as n_manager,
                count(*) filter (where pr.status = 'hr') as n_hr,
                count(*) filter (where pr.status = 'shared') as n_shared,
                count(*) filter (where pr.status = 'acknowledged') as n_acknowledged
         from review_cycles c left join performance_reviews pr on pr.cycle_id = c.id
         group by c.id order by c.created_at desc`,
      );
      return r.rows.map(toCycle);
    });
  }

  createCycle(user: AuthUser, dto: CreateCycleDto): Promise<ReviewCycle> {
    if (dto.periodEnd < dto.periodStart) throw new BadRequestException('The period must end after it starts.');
    if (dto.dueDate < dto.periodStart) throw new BadRequestException('The due date must be after the period starts.');
    const criteria: Criterion[] = (dto.criteria ?? DEFAULT_CRITERIA).map((c) => ({
      key: randomBytes(4).toString('hex'),
      label: c.label.trim(),
      labelEn: c.labelEn?.trim() || null,
      description: c.description?.trim() || null,
      weight: c.weight,
    }));
    if (criteria.reduce((n, c) => n + c.weight, 0) !== 100) throw new BadRequestException('The criteria weights must add up to 100.');
    const selfReview = dto.selfReview ?? true;
    return this.db.tenant(user.companyId, async (tx) => {
      const c = (
        await tx.query(
          `insert into review_cycles (company_id, name, period_start, period_end, due_date, self_review, criteria, created_by)
           values (app_company_id(), $1, $2, $3, $4, $5, $6, $7) returning *`,
          [dto.name.trim(), dto.periodStart, dto.periodEnd, dto.dueDate, selfReview, JSON.stringify(criteria), user.userId],
        )
      ).rows[0];
      const params: unknown[] = [dto.periodEnd];
      let where = `status = 'active' and hire_date <= $1`;
      if (dto.departmentId) where += ` and department_id = $${params.push(dto.departmentId)}`;
      const emps = (await tx.query(`select id, manager_id from employees where ${where}`, params)).rows;
      if (!emps.length) throw new BadRequestException('No active employees to review in this cycle.');
      for (const e of emps) {
        await tx.query(
          `insert into performance_reviews (company_id, cycle_id, employee_id, reviewer_id, status) values (app_company_id(), $1, $2, $3, $4)`,
          [c.id, e.id, e.manager_id, selfReview ? 'self' : 'manager'],
        );
      }
      // Tell the employees (if they rate themselves) and every reviewer.
      if (selfReview) {
        const users = await Promise.all(emps.map((e) => this.notifications.userOf(tx, e.id)));
        await this.notifications.notify(tx, user.companyId, users, {
          category: 'people',
          titleAr: 'قيّم نفسك',
          titleEn: 'Rate yourself',
          bodyAr: `بدأ «${c.name}». قيّم عملك قبل ${day(c.due_date)}.`,
          bodyEn: `“${c.name}” has started. Rate your work by ${day(c.due_date)}.`,
          link: 'reviews',
        }, user.userId);
      }
      const reviewerIds = [...new Set(emps.map((e) => e.manager_id).filter(Boolean))] as string[];
      const reviewerUsers = await Promise.all(reviewerIds.map((id) => this.notifications.userOf(tx, id)));
      await this.notifications.notify(tx, user.companyId, reviewerUsers, {
        category: 'people',
        titleAr: 'تقييم أداء فريقك',
        titleEn: 'Review your team',
        bodyAr: `بدأ «${c.name}». قيّم فريقك قبل ${day(c.due_date)}.`,
        bodyEn: `“${c.name}” has started. Review your team by ${day(c.due_date)}.`,
        link: 'reviews',
      }, user.userId);
      await this.audit.record(tx, user, { action: 'review_cycle.create', entity: 'review', entityId: c.id, entityLabel: c.name, changes: { employees: emps.length, selfReview } });
      return toCycle(c);
    });
  }

  cycle(user: AuthUser, id: string): Promise<{ cycle: ReviewCycle; reviews: PerformanceReview[] }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = (await tx.query('select * from review_cycles where id = $1', [id])).rows[0];
      if (!c) throw new NotFoundException('Review cycle not found.');
      const r = await tx.query(`${REVIEW_SELECT} where pr.cycle_id = $1 order by e.full_name`, [id]);
      return { cycle: toCycle(c), reviews: r.rows.map((x) => toReview(x)) };
    });
  }

  closeCycle(user: AuthUser, id: string): Promise<ReviewCycle> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = (await tx.query(`update review_cycles set status = 'closed', closed_at = now() where id = $1 and status = 'open' returning *`, [id])).rows[0];
      if (!c) throw new ConflictException('This cycle is not open.');
      await this.audit.record(tx, user, { action: 'review_cycle.close', entity: 'review', entityId: id, entityLabel: c.name });
      return toCycle(c);
    });
  }

  /** Shares every review of the cycle that the manager has finished. */
  shareCycle(user: AuthUser, id: string): Promise<{ shared: number }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = (await tx.query('select * from review_cycles where id = $1', [id])).rows[0];
      if (!c) throw new NotFoundException('Review cycle not found.');
      const ids = (await tx.query(`select id from performance_reviews where cycle_id = $1 and status = 'hr' for update`, [id])).rows.map((x) => x.id);
      for (const rid of ids) await this.shareOne(tx, user, rid);
      if (ids.length) await this.audit.record(tx, user, { action: 'review_cycle.share', entity: 'review', entityId: id, entityLabel: c.name, changes: { shared: ids.length } });
      return { shared: ids.length };
    });
  }

  // Reviews

  mine(user: AuthUser): Promise<PerformanceReview[]> {
    const employeeId = this.ownEmployee(user);
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`${REVIEW_SELECT} where pr.employee_id = $1 order by c.period_end desc`, [employeeId]);
      return r.rows.map((x) => toReview(x, true));
    });
  }

  /** The reviews a manager has to write (HR: every review of open cycles). */
  team(user: AuthUser, q: ReviewsQuery): Promise<PerformanceReview[]> {
    if (!isHr(user) && user.role !== 'manager') throw new ForbiddenException('Managers and HR only.');
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where: string[] = [];
      if (q.cycleId) where.push(`pr.cycle_id = $${params.push(q.cycleId)}`);
      else where.push(`c.status = 'open'`);
      if (!isHr(user)) {
        where.push(`(pr.reviewer_id = $${params.push(user.employeeId)} or e.manager_id = $${params.length})`);
        where.push(`pr.employee_id <> $${params.length}`);
      }
      const r = await tx.query(`${REVIEW_SELECT} where ${where.join(' and ')} order by c.due_date, e.full_name`, params);
      return r.rows.map((x) => toReview(x));
    });
  }

  /** One employee's reviews: HR, their manager, or the employee (shared parts only). */
  history(user: AuthUser, employeeId: string): Promise<PerformanceReview[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const e = (await tx.query('select id, manager_id from employees where id = $1', [employeeId])).rows[0];
      if (!e) throw new NotFoundException('Employee not found.');
      const self = e.id === user.employeeId;
      const manager = user.role === 'manager' && !!user.employeeId && e.manager_id === user.employeeId;
      if (!isHr(user) && !self && !manager) throw new ForbiddenException('You cannot see this employee’s reviews.');
      const r = await tx.query(`${REVIEW_SELECT} where pr.employee_id = $1 order by c.period_end desc`, [employeeId]);
      return r.rows.map((x) => toReview(x, self && !isHr(user)));
    });
  }

  get(user: AuthUser, id: string): Promise<PerformanceReview> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.load(tx, id);
      const access = this.access(user, r);
      if (!access) throw new NotFoundException('Review not found.');
      return toReview(r, access === 'employee');
    });
  }

  writeSelf(user: AuthUser, id: string, dto: SelfReviewDto): Promise<PerformanceReview> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.load(tx, id, true);
      if (r.employee_id !== user.employeeId) throw new NotFoundException('Review not found.');
      if (r.cycle_status !== 'open') throw new ConflictException('This review cycle is closed.');
      if (r.status !== 'self') throw new ConflictException('Your self review was already sent.');
      const ratings = this.checkScores(r.criteria, dto.ratings, !!dto.submit);
      await tx.query(
        `update performance_reviews set self_ratings = $2, self_comment = $3, updated_at = now(),
                status = case when $4 then 'manager' else status end,
                self_submitted_at = case when $4 then now() else self_submitted_at end
         where id = $1`,
        [id, JSON.stringify(ratings), dto.comment?.trim() || null, !!dto.submit],
      );
      if (dto.submit) {
        const to = r.reviewer_id ? [await this.notifications.userOf(tx, r.reviewer_id)] : await this.notifications.hrUsers(tx);
        await this.notifications.notify(tx, user.companyId, to, {
          category: 'people',
          titleAr: 'تقييم ذاتي جديد',
          titleEn: 'Self review sent',
          bodyAr: `${r.employee_name} قيّم نفسه في «${r.cycle_name}». حان دورك لتقييمه.`,
          bodyEn: `${r.employee_name} sent their self review for “${r.cycle_name}”. Your turn.`,
          link: 'reviews',
        }, user.userId);
      }
      return toReview(await this.load(tx, id), true);
    });
  }

  writeManager(user: AuthUser, id: string, dto: ManagerReviewDto): Promise<PerformanceReview> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.load(tx, id, true);
      const access = this.access(user, r);
      if (access !== 'reviewer' && access !== 'hr') throw new ForbiddenException('Only the employee’s manager or HR can write this review.');
      if (r.employee_id === user.employeeId) throw new ForbiddenException('You cannot review yourself.');
      if (r.cycle_status !== 'open') throw new ConflictException('This review cycle is closed.');
      if (!['self', 'manager', 'hr'].includes(r.status)) throw new ConflictException('This review was already shared with the employee.');
      const scores = this.checkScores(r.criteria, Object.fromEntries(Object.entries(dto.ratings ?? {}).map(([k, v]) => [k, v?.score])), !!dto.submit);
      const ratings: Record<string, { score: number; note?: string }> = {};
      for (const [k, score] of Object.entries(scores)) {
        const note = dto.ratings[k]?.note?.trim();
        ratings[k] = note ? { score, note } : { score };
      }
      const overall = Object.keys(ratings).length === r.criteria.length ? overallScore(r.criteria, ratings) : null;
      await tx.query(
        `update performance_reviews set ratings = $2, strengths = $3, improvements = $4, goals = $5, manager_comment = $6,
                overall = $7, updated_at = now(),
                status = case when $8 then 'hr' else status end,
                manager_submitted_at = case when $8 then now() else manager_submitted_at end,
                manager_submitted_by = case when $8 then $9::uuid else manager_submitted_by end
         where id = $1`,
        [id, JSON.stringify(ratings), dto.strengths?.trim() || null, dto.improvements?.trim() || null, dto.goals?.trim() || null, dto.comment?.trim() || null, overall, !!dto.submit, user.userId],
      );
      if (dto.submit && r.status !== 'hr') {
        await this.notifications.notify(tx, user.companyId, await this.notifications.hrUsers(tx), {
          category: 'people',
          titleAr: 'تقييم جاهز للمشاركة',
          titleEn: 'Review ready to share',
          bodyAr: `اكتمل تقييم ${r.employee_name} في «${r.cycle_name}» (${overall}/5).`,
          bodyEn: `${r.employee_name}’s review for “${r.cycle_name}” is done (${overall}/5).`,
          link: 'reviews',
        }, user.userId);
      }
      return toReview(await this.load(tx, id));
    });
  }

  share(user: AuthUser, id: string): Promise<PerformanceReview> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.load(tx, id, true);
      if (r.status !== 'hr') throw new ConflictException('The manager has not finished this review yet, or it was already shared.');
      await this.shareOne(tx, user, id);
      await this.audit.record(tx, user, { action: 'review.share', entity: 'review', entityId: id, entityLabel: `${r.employee_code} · ${r.employee_name} · ${r.cycle_name}` });
      return toReview(await this.load(tx, id));
    });
  }

  acknowledge(user: AuthUser, id: string, dto: AcknowledgeDto): Promise<PerformanceReview> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await this.load(tx, id, true);
      if (r.employee_id !== user.employeeId) throw new NotFoundException('Review not found.');
      if (r.status !== 'shared') throw new ConflictException(r.status === 'acknowledged' ? 'You already confirmed this review.' : 'This review has not been shared with you yet.');
      await tx.query(
        `update performance_reviews set status = 'acknowledged', acknowledged_at = now(), employee_comment = $2, updated_at = now() where id = $1`,
        [id, dto.comment?.trim() || null],
      );
      const to = [...(r.reviewer_id ? [await this.notifications.userOf(tx, r.reviewer_id)] : []), ...(await this.notifications.hrUsers(tx))];
      await this.notifications.notify(tx, user.companyId, to, {
        category: 'people',
        titleAr: 'اطّلع الموظف على تقييمه',
        titleEn: 'Review acknowledged',
        bodyAr: `${r.employee_name} اطّلع على تقييم «${r.cycle_name}»${dto.comment?.trim() ? ' وكتب تعليقًا.' : '.'}`,
        bodyEn: `${r.employee_name} read their review for “${r.cycle_name}”${dto.comment?.trim() ? ' and left a comment.' : '.'}`,
        link: 'reviews',
      }, user.userId);
      return toReview(await this.load(tx, id), true);
    });
  }

  // Helpers

  private async shareOne(tx: Tx, user: AuthUser, id: string): Promise<void> {
    const r = await this.load(tx, id);
    await tx.query(`update performance_reviews set status = 'shared', shared_at = now(), shared_by = $2, updated_at = now() where id = $1`, [id, user.userId]);
    await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, r.employee_id)], {
      category: 'people',
      titleAr: 'تقييمك جاهز',
      titleEn: 'Your review is ready',
      bodyAr: `يمكنك الاطلاع على تقييمك في «${r.cycle_name}».`,
      bodyEn: `You can read your review for “${r.cycle_name}”.`,
      link: 'reviews',
    }, user.userId);
  }

  private async load(tx: Tx, id: string, lock = false): Promise<Record<string, any>> {
    const r = (await tx.query(`${REVIEW_SELECT} where pr.id = $1${lock ? ' for update of pr' : ''}`, [id])).rows[0];
    if (!r) throw new NotFoundException('Review not found.');
    return r;
  }

  private access(user: AuthUser, r: Record<string, any>): 'hr' | 'reviewer' | 'employee' | null {
    if (isHr(user)) return 'hr';
    if (user.employeeId && r.employee_id !== user.employeeId && user.role === 'manager' && (r.reviewer_id === user.employeeId || r.manager_id === user.employeeId)) return 'reviewer';
    if (user.employeeId && r.employee_id === user.employeeId) return 'employee';
    return null;
  }

  /** Scores must be whole numbers 1-5 for the cycle's criteria; all of them when sending. */
  private checkScores(criteria: Criterion[], given: Record<string, unknown>, complete: boolean): Record<string, number> {
    const keys = new Set(criteria.map((c) => c.key));
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(given ?? {})) {
      if (!keys.has(k)) throw new BadRequestException(`Unknown criterion: ${k}`);
      if (v === null || v === undefined || v === '') continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw new BadRequestException('Each score must be a whole number from 1 to 5.');
      out[k] = n;
    }
    if (complete) {
      const missing = criteria.filter((c) => out[c.key] === undefined);
      if (missing.length) throw new BadRequestException(`Rate every criterion before sending: ${missing.map((c) => c.label).join('، ')}`);
    }
    return out;
  }

  private ownEmployee(user: AuthUser): string {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return user.employeeId;
  }
}

// ── Routes ──────────────────────────────────────────────────────────────────────────────────

@Controller('review-cycles')
export class ReviewCyclesController {
  constructor(private readonly reviews: ReviewsService) {}

  @Roles('owner', 'hr')
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.reviews.listCycles(user);
  }

  @Roles('owner', 'hr')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCycleDto) {
    return this.reviews.createCycle(user, dto);
  }

  @Roles('owner', 'hr')
  @Get('defaults')
  defaults() {
    return DEFAULT_CRITERIA;
  }

  @Roles('owner', 'hr')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.cycle(user, id);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/close')
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.closeCycle(user, id);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/share')
  share(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.shareCycle(user, id);
  }
}

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.reviews.mine(user);
  }

  @Roles('owner', 'hr', 'manager')
  @Get('team')
  team(@CurrentUser() user: AuthUser, @Query() q: ReviewsQuery) {
    return this.reviews.team(user, q);
  }

  @Get()
  history(@CurrentUser() user: AuthUser, @Query() q: ReviewsQuery) {
    if (!q.employeeId) throw new BadRequestException('employeeId is required.');
    return this.reviews.history(user, q.employeeId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.get(user, id);
  }

  @Put(':id/self')
  writeSelf(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SelfReviewDto) {
    return this.reviews.writeSelf(user, id, dto);
  }

  @Roles('owner', 'hr', 'manager')
  @Put(':id/manager')
  writeManager(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ManagerReviewDto) {
    return this.reviews.writeManager(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/share')
  share(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.share(user, id);
  }

  @HttpCode(200)
  @Post(':id/acknowledge')
  acknowledge(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AcknowledgeDto) {
    return this.reviews.acknowledge(user, id, dto);
  }
}

@Global()
@Module({
  controllers: [ReviewCyclesController, ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
