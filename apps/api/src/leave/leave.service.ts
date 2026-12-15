import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { annualLeaveDays, type CountryRulePack } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { EmployeesService } from '../employees/employees.service.js';
import { RulesService } from '../rules/rules.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { completedYears, eachDay, maxDate, minDate, todayInCairo } from '../common/dates.js';
import { BALANCE_TYPES, CALENDAR_DAY_TYPES, HAJJ_DAYS, HAJJ_MIN_SERVICE_YEARS, MATERNITY_DAYS, MATERNITY_MAX_TIMES } from './leave-rules.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import type { CompanySettings } from '../companies/company-settings.js';
import type { CreateLeaveDto, DecideLeaveDto, LeaveQuery } from './leave.dto.js';

export interface LeaveBalance {
  employeeId: string;
  year: number;
  /** Annual paid leave days for this year (Labour Law, from the rule pack). */
  entitlement: number;
  /** Approved annual + casual days. */
  used: number;
  /** Annual + casual days waiting for approval. */
  pending: number;
  available: number;
  casualLimit: number;
  casualUsed: number;
}


function toLeave(r: Record<string, any>) {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    type: r.type,
    startDate: r.start_date,
    endDate: r.end_date,
    days: r.days,
    reason: r.reason,
    status: r.status,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    decisionNote: r.decision_note,
    managerApprovedAt: r.manager_approved_at ?? null,
    managerApprovedByName: r.manager_approved_name ?? null,
    managerNote: r.manager_note ?? null,
    createdAt: r.created_at,
  };
}

@Injectable()
export class LeaveService {
  constructor(
    private readonly db: DbService,
    private readonly companies: CompaniesService,
    private readonly employees: EmployeesService,
    private readonly rules: RulesService,
    private readonly notifications: NotificationsService,
    private readonly schedule: ScheduleService,
  ) {}

  balance(user: AuthUser, employeeId: string, year?: number): Promise<LeaveBalance> {
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employees.findRow(tx, employeeId);
      if (!this.employees.canSee(user, emp)) throw new NotFoundException('Employee not found.');
      return this.computeBalance(tx, emp, year ?? Number(todayInCairo().slice(0, 4)), await this.rules.pack(tx), await this.companies.settings(tx));
    });
  }

  /** Balances of every active employee the user can see (HR: everyone, manager: team). */
  balances(user: AuthUser, year?: number): Promise<Array<LeaveBalance & { employeeName: string; employeeCode: string; jobTitle: string | null; sickDaysUsed: number }>> {
    const y = year ?? Number(todayInCairo().slice(0, 4));
    return this.db.tenant(user.companyId, async (tx) => {
      const rules = await this.rules.pack(tx);
      const settings = await this.companies.settings(tx);
      const emps = (await tx.query(`select * from employees where status = 'active' order by code`)).rows.filter((e) => this.employees.canSee(user, e));
      const sick = await tx.query(
        `select employee_id, sum(days)::float as days from leave_requests
         where type = 'sick' and status = 'approved' and extract(year from start_date) = $1 group by employee_id`,
        [y],
      );
      const sickBy = new Map(sick.rows.map((r) => [r.employee_id as string, r.days as number]));
      const out = [];
      for (const e of emps) {
        const b = await this.computeBalance(tx, e, y, rules, settings);
        out.push({ ...b, employeeName: e.full_name, employeeCode: e.code, jobTitle: e.job_title, sickDaysUsed: sickBy.get(e.id) ?? 0 });
      }
      return out;
    });
  }

  /** Balance inside an open tenant transaction. */
  async computeBalance(tx: Tx, emp: Record<string, any>, year: number, rules: CountryRulePack, settings: CompanySettings, excludeRequestId?: string): Promise<LeaveBalance> {
    const refDate = maxDate(minDate(todayInCairo(), `${year}-12-31`), emp.hire_date);
    const entitlement = annualLeaveDays(
      {
        date: refDate,
        completedYears: completedYears(emp.hire_date, refDate),
        ...(emp.birth_date ? { age: completedYears(emp.birth_date, refDate) } : {}),
        hasDisability: emp.has_disability,
        hazardous: emp.hazardous_work,
      },
      rules,
    );
    const r = await tx.query(
      `select type, status, sum(days)::float as days from leave_requests
       where employee_id = $1 and type = any($2) and status in ('approved', 'pending')
         and extract(year from start_date) = $3 and ($4::uuid is null or id <> $4)
       group by type, status`,
      [emp.id, BALANCE_TYPES, year, excludeRequestId ?? null],
    );
    const sum = (pred: (x: { type: string; status: string }) => boolean) => r.rows.filter(pred).reduce((s, x) => s + x.days, 0);
    const used = sum((x) => x.status === 'approved');
    const pending = sum((x) => x.status === 'pending');
    return {
      employeeId: emp.id,
      year,
      entitlement,
      used,
      pending,
      available: entitlement - used - pending,
      casualLimit: settings.casualLeaveDaysPerYear,
      casualUsed: sum((x) => x.type === 'casual'),
    };
  }

  list(user: AuthUser, q: LeaveQuery) {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where: string[] = [];
      if (q.status) where.push(`l.status = $${params.push(q.status)}`);
      if (q.employeeId) where.push(`l.employee_id = $${params.push(q.employeeId)}`);
      if (q.from) where.push(`l.end_date >= $${params.push(q.from)}`);
      if (q.to) where.push(`l.start_date <= $${params.push(q.to)}`);
      if (user.role === 'manager') where.push(`(e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`);
      else if (!isHr(user) && user.role !== 'accountant') where.push(`e.id = $${params.push(user.employeeId)}`);
      const r = await tx.query(
        `select l.*, e.full_name as employee_name, mu.full_name as manager_approved_name
         from leave_requests l join employees e on e.id = l.employee_id left join users mu on mu.id = l.manager_approved_by
         ${where.length ? 'where ' + where.join(' and ') : ''} order by l.start_date desc`,
        params,
      );
      return r.rows.map(toLeave);
    });
  }

  /**
   * One request with what the approver needs (screen 05-mobile-manager/02-request-detail):
   * the balance left if it is approved, and teammates off in the same days.
   */
  detail(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select l.*, e.full_name as employee_name, mu.full_name as manager_approved_name
         from leave_requests l join employees e on e.id = l.employee_id left join users mu on mu.id = l.manager_approved_by where l.id = $1`,
        [id],
      );
      const req = r.rows[0];
      if (!req) throw new NotFoundException('Leave request not found.');
      const emp = await this.employees.findRow(tx, req.employee_id);
      if (!this.employees.canSee(user, emp)) throw new NotFoundException('Leave request not found.');
      const dept = emp.department_id ? (await tx.query('select name from departments where id = $1', [emp.department_id])).rows[0]?.name ?? null : null;

      let balanceAfter: number | null = null;
      if (BALANCE_TYPES.includes(req.type)) {
        const bal = await this.computeBalance(tx, emp, Number(req.start_date.slice(0, 4)), await this.rules.pack(tx), await this.companies.settings(tx), req.id);
        balanceAfter = bal.available - req.days;
      }
      // Teammates: people with the same manager (and the manager's other reports when the
      // employee has none), off in any of the same days.
      const overlaps = await tx.query(
        `select l.id, l.employee_id, e.full_name, l.start_date, l.end_date, l.status from leave_requests l join employees e on e.id = l.employee_id
         where l.id <> $1 and l.employee_id <> $2 and l.status in ('approved', 'pending')
           and l.start_date <= $4 and l.end_date >= $3
           and e.status = 'active' and e.manager_id is not distinct from $5
         order by l.start_date`,
        [req.id, emp.id, req.start_date, req.end_date, emp.manager_id],
      );
      const teamSize = (await tx.query(`select count(*)::int as n from employees where status = 'active' and manager_id is not distinct from $1`, [emp.manager_id])).rows[0].n as number;
      return {
        request: toLeave(req),
        employee: { id: emp.id, fullName: emp.full_name, jobTitle: emp.job_title, departmentName: dept },
        balanceAfter,
        teamSize,
        overlaps: overlaps.rows.map((o) => ({ id: o.id, employeeId: o.employee_id, employeeName: o.full_name, startDate: o.start_date, endDate: o.end_date, status: o.status })),
        canDecide:
          req.status === 'pending' &&
          (isHr(user) || (user.role === 'manager' && emp.manager_id === user.employeeId && !req.manager_approved_at)) &&
          (emp.id !== user.employeeId || user.role === 'owner'),
      };
    });
  }

  create(user: AuthUser, dto: CreateLeaveDto) {
    const employeeId = dto.employeeId && isHr(user) ? dto.employeeId : user.employeeId;
    if (!employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    if (dto.endDate < dto.startDate) throw new BadRequestException('End date is before start date.');
    // The annual balance is per year; maternity and hajj can run into the next one.
    if (BALANCE_TYPES.includes(dto.type) && dto.startDate.slice(0, 4) !== dto.endDate.slice(0, 4)) {
      throw new BadRequestException('Split leave that crosses the new year into two requests.');
    }
    if (dto.type === 'exam' && !dto.reason?.trim()) throw new BadRequestException('Say which exam (and attach the timetable to your documents).');

    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employees.findRow(tx, employeeId);
      if (emp.status !== 'active') throw new BadRequestException('Employee is not active.');
      const settings = await this.companies.settings(tx);
      // Rest days of the employee's shift and official holidays don't count, except for leave
      // the law gives in calendar days.
      const days = CALENDAR_DAY_TYPES.includes(dto.type)
        ? eachDay(dto.startDate, dto.endDate).length
        : await this.schedule.workingDays(tx, employeeId, dto.startDate, dto.endDate);
      if (days === 0) throw new BadRequestException('The selected dates are all rest days or holidays.');
      await this.assertTypeRules(tx, emp, dto.type, dto.startDate, days);

      const overlap = await tx.query(
        `select 1 from leave_requests where employee_id = $1 and status in ('pending', 'approved')
         and start_date <= $3 and end_date >= $2`,
        [employeeId, dto.startDate, dto.endDate],
      );
      if (overlap.rowCount) throw new ConflictException('Overlaps another leave request.');

      if (BALANCE_TYPES.includes(dto.type)) {
        const bal = await this.computeBalance(tx, emp, Number(dto.startDate.slice(0, 4)), await this.rules.pack(tx), settings);
        this.assertFits(bal, dto.type, days);
      }
      const r = await tx.query(
        `insert into leave_requests (company_id, employee_id, type, start_date, end_date, days, reason)
         values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [user.companyId, employeeId, dto.type, dto.startDate, dto.endDate, days, dto.reason ?? null],
      );
      // The direct manager decides; without one, HR does.
      const approver = await this.notifications.managerOf(tx, employeeId);
      await this.notifications.notify(tx, user.companyId, approver ? [approver] : await this.notifications.hrUsers(tx), {
        category: 'requests',
        titleAr: `طلب إجازة من ${emp.full_name}`,
        titleEn: `Leave request from ${emp.full_name}`,
        bodyAr: `${dto.startDate} → ${dto.endDate} · ${days} يوم`,
        bodyEn: `${dto.startDate} → ${dto.endDate} · ${days} days`,
        link: 'approvals',
      }, user.userId);
      return toLeave({ ...r.rows[0], employee_name: emp.full_name });
    });
  }

  decide(user: AuthUser, id: string, decision: 'approved' | 'rejected', dto: DecideLeaveDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.findForUpdate(tx, id);
      const emp = await this.employees.findRow(tx, req.employee_id);
      const isManager = user.role === 'manager' && !!user.employeeId && emp.manager_id === user.employeeId;
      if (!isHr(user) && !isManager) throw new ForbiddenException('Only HR or the direct manager can decide.');
      if (emp.id === user.employeeId && user.role !== 'owner') throw new ForbiddenException('You cannot decide your own request.');
      if (req.status !== 'pending') throw new ConflictException(`Request is already ${req.status}.`);
      const settings = await this.companies.settings(tx);
      if (!isHr(user) && req.manager_approved_at) throw new ConflictException('You already approved this request; it is waiting for HR.');

      if (decision === 'approved' && BALANCE_TYPES.includes(req.type)) {
        const bal = await this.computeBalance(tx, emp, Number(req.start_date.slice(0, 4)), await this.rules.pack(tx), settings, id);
        this.assertFits(bal, req.type, req.days);
      }

      // Two-level approval: the manager's yes is recorded and the request goes on to HR.
      if (decision === 'approved' && settings.leaveHrApproval && !isHr(user)) {
        const m = await tx.query(
          `update leave_requests set manager_approved_by = $2, manager_approved_at = now(), manager_note = $3 where id = $1 returning *`,
          [id, user.userId, dto.note ?? null],
        );
        const range = `${req.start_date} → ${req.end_date} · ${req.days}`;
        await this.notifications.notify(tx, user.companyId, await this.notifications.hrUsers(tx), {
          category: 'requests',
          titleAr: `إجازة ${emp.full_name} بانتظار اعتمادك`,
          titleEn: `${emp.full_name}'s leave needs your approval`,
          bodyAr: `وافق المدير · ${range} يوم`,
          bodyEn: `Approved by the manager · ${range} days`,
          link: 'approvals',
        }, user.userId);
        await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, emp.id)], {
          category: 'requests',
          titleAr: 'وافق مديرك على إجازتك',
          titleEn: 'Your manager approved your leave',
          bodyAr: 'بانتظار موافقة الموارد البشرية',
          bodyEn: 'Waiting for HR to confirm',
          link: 'requests',
        }, user.userId);
        return toLeave({ ...m.rows[0], employee_name: emp.full_name });
      }
      const r = await tx.query(
        `update leave_requests set status = $2, decided_by = $3, decided_at = now(), decision_note = $4 where id = $1 returning *`,
        [id, decision, user.userId, dto.note ?? null],
      );
      const ok = decision === 'approved';
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, emp.id)], {
        category: 'requests',
        titleAr: ok ? 'تمت الموافقة على إجازتك' : 'رُفض طلب إجازتك',
        titleEn: ok ? 'Your leave was approved' : 'Your leave request was declined',
        bodyAr: `${req.start_date} → ${req.end_date}${dto.note ? ` · ${dto.note}` : ''}`,
        bodyEn: `${req.start_date} → ${req.end_date}${dto.note ? ` · ${dto.note}` : ''}`,
        link: 'requests',
      }, user.userId);
      return toLeave({ ...r.rows[0], employee_name: emp.full_name });
    });
  }

  cancel(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.findForUpdate(tx, id);
      const own = req.employee_id === user.employeeId;
      if (!own && !isHr(user)) throw new ForbiddenException();
      if (req.status !== 'pending' && !(isHr(user) && req.status === 'approved')) throw new ConflictException(`Request is already ${req.status}.`);
      const r = await tx.query(`update leave_requests set status = 'cancelled', decided_by = $2, decided_at = now() where id = $1 returning *`, [id, user.userId]);
      return toLeave(r.rows[0]);
    });
  }

  private async findForUpdate(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = await tx.query('select * from leave_requests where id = $1 for update', [id]);
    if (!r.rows[0]) throw new NotFoundException('Leave request not found.');
    return r.rows[0];
  }

  /** Maternity (120 days, 3 times, women) and hajj (30 days, once, after 5 years). */
  private async assertTypeRules(tx: Tx, emp: Record<string, any>, type: string, startDate: string, days: number): Promise<void> {
    const taken = async () =>
      (await tx.query(`select count(*)::int as n from leave_requests where employee_id = $1 and type = $2 and status in ('approved', 'pending')`, [emp.id, type])).rows[0].n as number;
    if (type === 'maternity') {
      if (emp.gender === 'male') throw new UnprocessableEntityException('Maternity leave is for female employees.');
      if (days > MATERNITY_DAYS) throw new UnprocessableEntityException(`Maternity leave is up to ${MATERNITY_DAYS} days.`);
      if ((await taken()) >= MATERNITY_MAX_TIMES) throw new UnprocessableEntityException(`Maternity leave can be taken ${MATERNITY_MAX_TIMES} times during service.`);
    }
    if (type === 'hajj') {
      if (days > HAJJ_DAYS) throw new UnprocessableEntityException(`Hajj leave is up to ${HAJJ_DAYS} days.`);
      if (completedYears(emp.hire_date, startDate) < HAJJ_MIN_SERVICE_YEARS) {
        throw new UnprocessableEntityException(`Hajj leave needs ${HAJJ_MIN_SERVICE_YEARS} years of service.`);
      }
      if ((await taken()) >= 1) throw new UnprocessableEntityException('Hajj leave is given once during service.');
    }
  }

  private assertFits(bal: LeaveBalance, type: string, days: number): void {
    if (days > bal.available) throw new UnprocessableEntityException(`Not enough leave balance: ${bal.available} day(s) available.`);
    if (type === 'casual' && bal.casualUsed + days > bal.casualLimit) {
      throw new UnprocessableEntityException(`Casual leave is limited to ${bal.casualLimit} day(s) a year.`);
    }
  }
}
