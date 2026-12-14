import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { AuditService } from '../audit/audit.module.js';
import { CurrentUser, isHr, type AuthUser } from '../common/auth-user.js';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LINK = /^https?:\/\/\S+$/i;
export const TASK_STATUSES = ['todo', 'doing', 'review', 'done'] as const;
const PRIORITIES = ['low', 'normal', 'high'] as const;
type TaskStatus = (typeof TASK_STATUSES)[number];
/** Finished tasks stay on the board this long. */
const DONE_DAYS = 30;

// ── DTOs ────────────────────────────────────────────────────────────────────────────────────

export class CreateTaskDto {
  @IsUUID() employeeId: string;
  @IsString() @Length(3, 200) title: string;
  @IsOptional() @IsString() @MaxLength(5000) details?: string;
  @IsOptional() @IsString() @MaxLength(120) project?: string;
  @IsOptional() @Matches(LINK, { message: 'link must start with http:// or https://' }) @MaxLength(500) link?: string;
  @IsOptional() @IsIn(PRIORITIES) priority?: (typeof PRIORITIES)[number];
  @IsOptional() @Matches(DATE) dueDate?: string;
}

/** Null or an empty text clears the field. */
export class UpdateTaskDto {
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsString() @Length(3, 200) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) details?: string | null;
  @IsOptional() @IsString() @MaxLength(120) project?: string | null;
  @ValidateIf((o: UpdateTaskDto) => !!o.link) @Matches(LINK, { message: 'link must start with http:// or https://' }) @MaxLength(500) link?: string | null;
  @IsOptional() @IsIn(PRIORITIES) priority?: (typeof PRIORITIES)[number];
  @ValidateIf((o: UpdateTaskDto) => !!o.dueDate) @Matches(DATE) dueDate?: string | null;
}

export class MoveTaskDto {
  @IsIn(TASK_STATUSES) status: TaskStatus;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class TaskCommentDto {
  @IsString() @Length(1, 2000) body: string;
}

export class TasksQuery {
  /** "mine" (default): given to me. "team": everyone this user looks after. */
  @IsOptional() @IsIn(['mine', 'team']) scope?: 'mine' | 'team';
  @IsOptional() @IsUUID() employeeId?: string;
}

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────

export interface Task {
  id: string;
  title: string;
  details: string | null;
  project: string | null;
  link: string | null;
  priority: (typeof PRIORITIES)[number];
  dueDate: string | null;
  status: TaskStatus;
  employeeId: string;
  employeeName: string;
  createdByName: string | null;
  comments: number;
  /** This user may edit, delete and accept it. */
  canManage: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

const SELECT = `
  select t.*, t.due_date::text as due, e.full_name as employee_name, e.manager_id, u.full_name as created_by_name,
         (select count(*)::int from task_events x where x.task_id = t.id and x.kind = 'comment') as comments
  from tasks t join employees e on e.id = t.employee_id left join users u on u.id = t.created_by`;

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;
const clean = (s: string | null | undefined): string | null => s?.trim() || null;

/** Whoever gave it, the employee's manager, the owner and HR. An employee manages only a task they wrote. */
function canManage(user: AuthUser, t: Record<string, any>): boolean {
  if (isHr(user) || t.created_by === user.userId) return true;
  return user.role === 'manager' && !!user.employeeId && t.manager_id === user.employeeId;
}

function canSee(user: AuthUser, t: Record<string, any>): boolean {
  return canManage(user, t) || (!!user.employeeId && t.employee_id === user.employeeId);
}

function toTask(user: AuthUser, t: Record<string, any>): Task {
  return {
    id: t.id,
    title: t.title,
    details: t.details,
    project: t.project,
    link: t.link,
    priority: t.priority,
    dueDate: t.due,
    status: t.status,
    employeeId: t.employee_id,
    employeeName: t.employee_name,
    createdByName: t.created_by_name,
    comments: t.comments,
    canManage: canManage(user, t),
    startedAt: iso(t.started_at),
    finishedAt: iso(t.finished_at),
    createdAt: t.created_at.toISOString(),
  };
}

@Injectable()
export class TasksService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  list(user: AuthUser, q: TasksQuery): Promise<Task[]> {
    const params: unknown[] = [DONE_DAYS];
    let where: string;
    if ((q.scope ?? 'mine') === 'mine') {
      if (!user.employeeId) return Promise.resolve([]);
      where = `t.employee_id = $${params.push(user.employeeId)}`;
    } else if (isHr(user)) {
      where = 'true';
    } else if (user.role === 'manager') {
      where = `(e.manager_id = $${params.push(user.employeeId)} or t.created_by = $${params.push(user.userId)})`;
    } else {
      throw new ForbiddenException('Managers and HR only.');
    }
    if (q.employeeId) where += ` and t.employee_id = $${params.push(q.employeeId)}`;
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `${SELECT} where ${where} and (t.status <> 'done' or t.finished_at > now() - make_interval(days => $1))
         order by t.due_date nulls last, case t.priority when 'high' then 0 when 'normal' then 1 else 2 end, t.created_at desc limit 500`,
        params,
      );
      return r.rows.map((t) => toTask(user, t));
    });
  }

  /** Who this user can give a task to, and the project names already used. */
  options(user: AuthUser) {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where = isHr(user)
        ? 'true'
        : user.role === 'manager'
          ? `(e.manager_id = $${params.push(user.employeeId)} or e.id = $1)`
          : `e.id = $${params.push(user.employeeId)}`;
      const people = await tx.query(`select e.id, e.full_name, e.job_title from employees e where e.status = 'active' and ${where} order by e.full_name`, params);
      const lead = isHr(user) || user.role === 'manager';
      const projects = await tx.query(
        `select project from tasks where project is not null and ($1 or employee_id = $2) group by project order by max(created_at) desc limit 50`,
        [lead, user.employeeId],
      );
      return {
        people: people.rows.map((e) => ({ id: e.id, fullName: e.full_name, jobTitle: e.job_title })),
        projects: projects.rows.map((p) => p.project as string),
      };
    });
  }

  one(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const t = await this.find(tx, user, id);
      const ev = await tx.query(
        `select x.id, x.kind, x.body, x.created_at, u.full_name from task_events x left join users u on u.id = x.user_id where x.task_id = $1 order by x.created_at`,
        [id],
      );
      return {
        ...toTask(user, t),
        events: ev.rows.map((x) => ({ id: x.id, kind: x.kind, body: x.body, by: x.full_name, at: x.created_at.toISOString() })),
      };
    });
  }

  create(user: AuthUser, dto: CreateTaskDto): Promise<Task> {
    return this.db.tenant(user.companyId, async (tx) => {
      await this.checkAssignee(tx, user, dto.employeeId);
      const id = (
        await tx.query(
          `insert into tasks (company_id, title, details, project, link, priority, due_date, employee_id, created_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
          [user.companyId, dto.title.trim(), clean(dto.details), clean(dto.project), clean(dto.link), dto.priority ?? 'normal', dto.dueDate ?? null, dto.employeeId, user.userId],
        )
      ).rows[0].id;
      await this.event(tx, user, id, 'todo');
      const t = await this.find(tx, user, id);
      await this.tellAssignee(tx, user, t, 'عندك تاسك جديد', 'You have a new task', t.project ? `${t.title} · ${t.project}` : t.title);
      return toTask(user, t);
    });
  }

  update(user: AuthUser, id: string, dto: UpdateTaskDto): Promise<Task> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = await this.find(tx, user, id, true);
      if (!canManage(user, cur)) throw new ForbiddenException('Only whoever gave this task, the employee’s manager or HR can change it.');
      const moved = !!dto.employeeId && dto.employeeId !== cur.employee_id;
      if (moved) await this.checkAssignee(tx, user, dto.employeeId!);
      const pick = <T>(v: T | undefined, old: T): T => (v === undefined ? old : v);
      await tx.query(
        `update tasks set employee_id = $2, title = $3, details = $4, project = $5, link = $6, priority = $7, due_date = $8, updated_at = now() where id = $1`,
        [
          id,
          dto.employeeId ?? cur.employee_id,
          dto.title?.trim() ?? cur.title,
          clean(pick(dto.details, cur.details)),
          clean(pick(dto.project, cur.project)),
          clean(pick(dto.link, cur.link)),
          dto.priority ?? cur.priority,
          pick(dto.dueDate, cur.due) || null,
        ],
      );
      const t = (await tx.query(`${SELECT} where t.id = $1`, [id])).rows[0];
      if (moved) await this.tellAssignee(tx, user, t, 'عندك تاسك جديد', 'You have a new task', t.title);
      return toTask(user, t);
    });
  }

  /**
   * The employee starts it and hands it in for review; whoever looks after it accepts it or sends
   * it back. Someone's own task (written by them, for them) needs nobody's review.
   */
  move(user: AuthUser, id: string, dto: MoveTaskDto): Promise<Task> {
    return this.db.tenant(user.companyId, async (tx) => {
      const cur = await this.find(tx, user, id, true);
      if (cur.status === dto.status) throw new BadRequestException('The task is already there.');
      const lead = canManage(user, cur);
      if (!lead && (dto.status === 'done' || cur.status === 'done')) throw new ForbiddenException('Hand it in for review; your manager closes it.');
      const note = clean(dto.note);
      await tx.query(
        `update tasks set status = $2, updated_at = now(),
           started_at = case when $2 = 'todo' then null else coalesce(started_at, now()) end,
           finished_at = case when $2 = 'done' then now() end
         where id = $1`,
        [id, dto.status],
      );
      await this.event(tx, user, id, dto.status, note);
      const t = (await tx.query(`${SELECT} where t.id = $1`, [id])).rows[0];
      const body = note ? `${t.title}: ${note}` : t.title;
      if (dto.status === 'review') await this.tellLeads(tx, user, t, `${t.employee_name} سلّم تاسك للمراجعة`, `${t.employee_name} handed in a task`, body);
      else if (dto.status === 'done') await this.tellAssignee(tx, user, t, 'التاسك بتاعك اتقبل', 'Your task was accepted', body);
      else if (cur.status === 'review' || cur.status === 'done') await this.tellAssignee(tx, user, t, 'التاسك رجعلك محتاج تعديل', 'Your task was sent back', body);
      return toTask(user, t);
    });
  }

  comment(user: AuthUser, id: string, dto: TaskCommentDto): Promise<{ ok: true }> {
    const body = clean(dto.body);
    if (!body) throw new BadRequestException('Write something first.');
    return this.db.tenant(user.companyId, async (tx) => {
      const t = await this.find(tx, user, id);
      await this.event(tx, user, id, 'comment', body);
      const text = `${t.title}: ${body.slice(0, 200)}`;
      if (t.employee_id === user.employeeId) await this.tellLeads(tx, user, t, 'تعليق جديد على تاسك', 'New comment on a task', text);
      else await this.tellAssignee(tx, user, t, 'تعليق جديد على تاسك', 'New comment on a task', text);
      return { ok: true as const };
    });
  }

  remove(user: AuthUser, id: string): Promise<{ ok: true }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const t = await this.find(tx, user, id, true);
      if (!canManage(user, t)) throw new ForbiddenException('Only whoever gave this task, the employee’s manager or HR can delete it.');
      await tx.query('delete from tasks where id = $1', [id]);
      await this.audit.record(tx, user, { action: 'task.delete', entity: 'task', entityId: id, entityLabel: `${t.title} · ${t.employee_name}` });
      return { ok: true as const };
    });
  }

  /** A task this user may not see looks like one that does not exist. */
  private async find(tx: Tx, user: AuthUser, id: string, lock = false): Promise<Record<string, any>> {
    const t = (await tx.query(`${SELECT} where t.id = $1${lock ? ' for update of t' : ''}`, [id])).rows[0];
    if (!t || !canSee(user, t)) throw new NotFoundException('Task not found.');
    return t;
  }

  private async checkAssignee(tx: Tx, user: AuthUser, employeeId: string): Promise<void> {
    const e = (await tx.query(`select manager_id, status from employees where id = $1`, [employeeId])).rows[0];
    const allowed = isHr(user) || employeeId === user.employeeId || (user.role === 'manager' && !!user.employeeId && e?.manager_id === user.employeeId);
    if (!allowed) throw new ForbiddenException('You can give tasks to yourself, or to your team if you are a manager.');
    if (!e || e.status !== 'active') throw new BadRequestException('This employee was not found or has left.');
  }

  private async event(tx: Tx, user: AuthUser, taskId: string, kind: TaskStatus | 'comment', body: string | null = null): Promise<void> {
    await tx.query('insert into task_events (company_id, task_id, user_id, kind, body) values ($1, $2, $3, $4, $5)', [user.companyId, taskId, user.userId, kind, body]);
  }

  private async tellAssignee(tx: Tx, user: AuthUser, t: Record<string, any>, titleAr: string, titleEn: string, body: string): Promise<void> {
    await this.tell(tx, user, [await this.notifications.userOf(tx, t.employee_id)], titleAr, titleEn, body);
  }

  /** Whoever gave the task; for one nobody gave (or their own), the direct manager. */
  private async tellLeads(tx: Tx, user: AuthUser, t: Record<string, any>, titleAr: string, titleEn: string, body: string): Promise<void> {
    const giver = t.created_by && t.created_by !== user.userId ? t.created_by : await this.notifications.managerOf(tx, t.employee_id);
    await this.tell(tx, user, [giver], titleAr, titleEn, body);
  }

  private tell(tx: Tx, user: AuthUser, to: Array<string | null>, titleAr: string, titleEn: string, body: string): Promise<void> {
    return this.notifications.notify(tx, user.companyId, to, { category: 'people', titleAr, titleEn, bodyAr: body, bodyEn: body, link: 'tasks' }, user.userId);
  }
}

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: TasksQuery) {
    return this.tasks.list(user, q);
  }

  @Get('options')
  options(@CurrentUser() user: AuthUser) {
    return this.tasks.options(user);
  }

  @Get(':id')
  one(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.one(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(user, id, dto);
  }

  @HttpCode(200)
  @Post(':id/move')
  move(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveTaskDto) {
    return this.tasks.move(user, id, dto);
  }

  @Post(':id/comments')
  comment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TaskCommentDto) {
    return this.tasks.comment(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.remove(user, id);
  }
}

@Module({ controllers: [TasksController], providers: [TasksService] })
export class TasksModule {}
