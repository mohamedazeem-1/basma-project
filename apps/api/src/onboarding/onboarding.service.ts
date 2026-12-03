import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { addDays } from '../common/dates.js';
import { ONBOARDING_TEMPLATE } from './onboarding-template.js';

export interface OnboardingTask {
  id: string;
  employeeId: string;
  phase: 'before' | 'documents' | 'first_week';
  owner: 'hr' | 'manager' | 'employee';
  code: string;
  titleAr: string;
  titleEn: string;
  dueDate: string | null;
  doneAt: string | null;
  doneByName: string | null;
  note: string | null;
}

export interface Onboarding {
  employeeId: string;
  employeeName: string;
  hireDate: string;
  jobTitle: string | null;
  managerName: string | null;
  tasks: OnboardingTask[];
  done: number;
  total: number;
}

function toTask(r: Record<string, any>): OnboardingTask {
  return {
    id: r.id,
    employeeId: r.employee_id,
    phase: r.phase,
    owner: r.owner,
    code: r.code,
    titleAr: r.title_ar,
    titleEn: r.title_en,
    dueDate: r.due_date,
    doneAt: r.done_at,
    doneByName: r.done_by_name ?? null,
    note: r.note,
  };
}

@Injectable()
export class OnboardingService {
  constructor(private readonly db: DbService) {}

  /**
   * Adds the default checklist for an employee (tasks already there are kept).
   * `done` lists task codes that are already true, such as the salary when hired from an offer.
   */
  async createInTx(tx: Tx, employeeId: string, done: string[] = [], by: string | null = null): Promise<void> {
    const e = await tx.query<{ hire_date: string; gender: string | null; company_id: string }>(
      'select hire_date, gender, company_id from employees where id = $1',
      [employeeId],
    );
    const emp = e.rows[0];
    if (!emp) throw new NotFoundException('Employee not found.');
    let sort = 0;
    for (const t of ONBOARDING_TEMPLATE) {
      sort += 10;
      if (t.gender && emp.gender && t.gender !== emp.gender) continue;
      const isDone = done.includes(t.code);
      await tx.query(
        `insert into onboarding_tasks (company_id, employee_id, phase, owner, code, title_ar, title_en, due_date, sort, done_at, done_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (employee_id, code) do nothing`,
        [emp.company_id, employeeId, t.phase, t.owner, t.code, t.ar, t.en, addDays(emp.hire_date, t.due), sort, isDone ? new Date() : null, isDone ? by : null],
      );
    }
  }

  start(user: AuthUser, employeeId: string): Promise<Onboarding> {
    return this.db.tenant(user.companyId, async (tx) => {
      await this.createInTx(tx, employeeId);
      return this.load(tx, user, employeeId);
    });
  }

  get(user: AuthUser, employeeId: string): Promise<Onboarding> {
    return this.db.tenant(user.companyId, (tx) => this.load(tx, user, employeeId));
  }

  /** Ticks or unticks a task: HR any task, a manager their reports' manager tasks, an employee their own. */
  setDone(user: AuthUser, taskId: string, done: boolean, note?: string): Promise<OnboardingTask> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select t.*, e.manager_id from onboarding_tasks t join employees e on e.id = t.employee_id where t.id = $1`, [taskId]);
      const t = r.rows[0];
      if (!t) throw new NotFoundException('Task not found.');
      const allowed =
        isHr(user) ||
        (t.owner === 'manager' && user.role === 'manager' && !!user.employeeId && t.manager_id === user.employeeId) ||
        (t.owner === 'employee' && t.employee_id === user.employeeId);
      if (!allowed) throw new ForbiddenException('You cannot change this task.');
      await tx.query(`update onboarding_tasks set done_at = $2, done_by = $3, note = coalesce($4, note) where id = $1`, [
        taskId,
        done ? new Date() : null,
        done ? user.userId : null,
        note ?? null,
      ]);
      const out = await tx.query(`select t.*, u.full_name as done_by_name from onboarding_tasks t left join users u on u.id = t.done_by where t.id = $1`, [taskId]);
      return toTask(out.rows[0]);
    });
  }

  /** Active employees whose checklist still has open tasks. */
  open(user: AuthUser) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select e.id as "employeeId", e.full_name as "employeeName", e.hire_date as "hireDate", e.job_title as "jobTitle",
                count(*)::int as total, count(t.done_at)::int as done
         from onboarding_tasks t join employees e on e.id = t.employee_id
         where e.status = 'active'
         group by e.id having count(t.done_at) < count(*)
         order by e.hire_date`,
      );
      return r.rows;
    });
  }

  private async load(tx: Tx, user: AuthUser, employeeId: string): Promise<Onboarding> {
    const e = await tx.query(
      `select e.id, e.full_name, e.hire_date, e.job_title, e.manager_id, m.full_name as manager_name
       from employees e left join employees m on m.id = e.manager_id where e.id = $1`,
      [employeeId],
    );
    const emp = e.rows[0];
    const sees =
      !!emp && (isHr(user) || user.role === 'accountant' || emp.id === user.employeeId || (user.role === 'manager' && emp.manager_id === user.employeeId));
    if (!sees) throw new NotFoundException('Employee not found.');
    const r = await tx.query(
      `select t.*, u.full_name as done_by_name from onboarding_tasks t left join users u on u.id = t.done_by
       where t.employee_id = $1 order by t.sort`,
      [employeeId],
    );
    const tasks = r.rows.map(toTask);
    return {
      employeeId: emp.id,
      employeeName: emp.full_name,
      hireDate: emp.hire_date,
      jobTitle: emp.job_title,
      managerName: emp.manager_name,
      tasks,
      done: tasks.filter((t) => t.doneAt).length,
      total: tasks.length,
    };
  }
}
