import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { recordSalaryChange } from '../salaries/salaries.module.js';
import { DbService, type Tx } from '../db/db.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { hashPassword } from '../auth/password.js';
import { parseNationalId } from './egypt-id.js';
import { AuditService, diff } from '../audit/audit.module.js';
import { blindIndex, openText, sealText } from '../common/crypto.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import { addDays, todayInCairo } from '../common/dates.js';
import { assertCanGiveRole, isEmailTaken } from './logins.service.js';
import type { CreateEmployeeDto, ListEmployeesQuery, TerminateEmployeeDto, UpdateEmployeeDto } from './employees.dto.js';

export interface Employee {
  id: string;
  userId: string | null;
  code: string;
  fullName: string;
  fullNameEn: string | null;
  /** Only for HR, payroll roles and the employee; null for a manager looking at their team. */
  nationalId: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  gender: 'male' | 'female' | null;
  hasDisability: boolean;
  hazardousWork: boolean;
  departmentId: string | null;
  departmentName: string | null;
  managerId: string | null;
  managerName: string | null;
  jobTitle: string | null;
  shiftId: string | null;
  shiftName: string | null;
  workMode: 'onsite' | 'remote';
  hireDate: string;
  /** Pay fields are left out for managers looking at their team. */
  basicSalary?: number;
  allowances?: number;
  insurableWage?: number | null;
  insuranceNumber?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  status: 'active' | 'terminated';
  terminationDate: string | null;
  terminationType: string | null;
}

const COLUMNS: Record<string, string> = {
  code: 'code',
  fullName: 'full_name',
  fullNameEn: 'full_name_en',
  phone: 'phone',
  email: 'email',
  birthDate: 'birth_date',
  gender: 'gender',
  hasDisability: 'has_disability',
  hazardousWork: 'hazardous_work',
  departmentId: 'department_id',
  managerId: 'manager_id',
  jobTitle: 'job_title',
  shiftId: 'shift_id',
  hireDate: 'hire_date',
  basicSalary: 'basic_salary',
  allowances: 'allowances',
  insurableWage: 'insurable_wage',
  insuranceNumber: 'insurance_number',
  bankName: 'bank_name',
};

/** Fields the audit log compares on an edit. National ID and bank account are logged as "changed" only. */
const AUDITED = [...Object.keys(COLUMNS), 'nationalId', 'bankAccount'];
const HIDDEN_IN_LOG = ['nationalId', 'bankAccount'];

const SELECT = `
  select e.*, d.name as department_name, m.full_name as manager_name, sh.name as shift_name
  from employees e
  left join shifts sh on sh.id = e.shift_id
  left join departments d on d.id = e.department_id
  left join employees m on m.id = e.manager_id`;

/** Who can see pay fields. */
function seesPay(user: AuthUser): boolean {
  return ['owner', 'hr', 'accountant'].includes(user.role);
}

function toEmployee(r: Record<string, any>, withPay: boolean): Employee {
  const e: Employee = {
    id: r.id,
    userId: r.user_id,
    code: r.code,
    fullName: r.full_name,
    fullNameEn: r.full_name_en,
    nationalId: withPay ? openText(r.national_id_enc) : null,
    phone: r.phone,
    email: r.email,
    birthDate: r.birth_date,
    gender: r.gender,
    hasDisability: r.has_disability,
    hazardousWork: r.hazardous_work,
    departmentId: r.department_id,
    departmentName: r.department_name,
    managerId: r.manager_id,
    managerName: r.manager_name,
    jobTitle: r.job_title,
    shiftId: r.shift_id,
    shiftName: r.shift_name ?? null,
    workMode: r.work_mode,
    hireDate: r.hire_date,
    status: r.status,
    terminationDate: r.termination_date,
    terminationType: r.termination_type,
  };
  if (withPay) {
    e.basicSalary = r.basic_salary;
    e.allowances = r.allowances;
    e.insurableWage = r.insurable_wage;
    e.insuranceNumber = r.insurance_number;
    e.bankName = r.bank_name;
    e.bankAccount = openText(r.bank_account_enc);
  }
  return e;
}

/** A row for the data export: no internal keys, encrypted columns or stored files. */
function clean(r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'company_id' || k === 'content' || k.endsWith('_enc') || k.endsWith('_idx') || k.includes('hash') || k.includes('secret')) continue;
    out[k] = v;
  }
  return out;
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly schedule: ScheduleService,
  ) {}

  list(user: AuthUser, q: ListEmployeesQuery): Promise<Employee[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const where: string[] = [];
      const params: unknown[] = [];
      const status = q.status ?? 'active';
      if (status !== 'all') where.push(`e.status = $${params.push(status)}`);
      if (q.departmentId) where.push(`e.department_id = $${params.push(q.departmentId)}`);
      if (q.q) where.push(`(e.full_name ilike $${params.push(`%${q.q}%`)} or e.full_name_en ilike $${params.length} or e.code ilike $${params.length})`);
      if (user.role === 'manager') where.push(`(e.manager_id = $${params.push(user.employeeId)} or e.id = $${params.length})`);
      else if (user.role === 'employee') where.push(`e.id = $${params.push(user.employeeId)}`);
      const r = await tx.query(`${SELECT} ${where.length ? 'where ' + where.join(' and ') : ''} order by e.code`, params);
      return r.rows.map((row) => toEmployee(row, seesPay(user) || row.id === user.employeeId));
    });
  }

  get(user: AuthUser, id: string): Promise<Employee> {
    return this.db.tenant(user.companyId, async (tx) => {
      const row = await this.findRow(tx, id);
      if (!this.canSee(user, row)) throw new NotFoundException('Employee not found.');
      return toEmployee(row, seesPay(user) || row.id === user.employeeId);
    });
  }

  me(user: AuthUser): Promise<Employee> {
    if (!user.employeeId) throw new NotFoundException('Your account is not linked to an employee record.');
    return this.get(user, user.employeeId);
  }

  create(user: AuthUser, dto: CreateEmployeeDto): Promise<Employee> {
    return this.db.tenant(user.companyId, (tx) => this.createInTx(tx, user, dto));
  }

  /** Creates the employee (and optional sign-in) inside a tenant transaction that is already open. */
  async createInTx(tx: Tx, user: AuthUser, dto: CreateEmployeeDto): Promise<Employee> {
    const values = this.normalise(user.companyId, dto);
    {
      let userId: string | null = null;
      if (dto.login) {
        assertCanGiveRole(user, dto.login.role);
        const u = await tx
          .query<{ id: string }>(
          `insert into users (company_id, email, password_hash, full_name, role) values ($1, $2, $3, $4, $5) returning id`,
          [user.companyId, dto.login.email.trim(), await hashPassword(dto.login.password), dto.fullName, dto.login.role ?? 'employee'],
        )
          .catch((err: unknown) => {
            if (isEmailTaken(err)) throw new ConflictException('This email is already registered.');
            throw err;
          });
        userId = u.rows[0]!.id;
      }
      const cols = Object.keys(values);
      const r = await tx.query<{ id: string }>(
        `insert into employees (company_id, user_id, ${cols.join(', ')})
         values ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')}) returning id`,
        [user.companyId, userId, ...Object.values(values)],
      );
      const created = toEmployee(await this.findRow(tx, r.rows[0]!.id), true);
      await this.audit.record(tx, user, {
        action: 'employee.create',
        entity: 'employee',
        entityId: created.id,
        entityLabel: `${created.code} · ${created.fullName}`,
        changes: { basicSalary: created.basicSalary, allowances: created.allowances, insurableWage: created.insurableWage, jobTitle: created.jobTitle, hireDate: created.hireDate },
      });
      return created;
    }
  }

  update(user: AuthUser, id: string, dto: UpdateEmployeeDto): Promise<Employee> {
    const values = this.normalise(user.companyId, dto);
    if (values.manager_id === id) throw new BadRequestException('An employee cannot be their own manager.');
    return this.db.tenant(user.companyId, async (tx) => {
      const before = toEmployee(await this.findRow(tx, id), true);
      const keys = Object.keys(values);
      if (keys.length) {
        const sets = keys.map((k, i) => `${k} = $${i + 2}`);
        await tx.query(`update employees set ${sets.join(', ')}, updated_at = now() where id = $1`, [id, ...Object.values(values)]);
      }
      const after = toEmployee(await this.findRow(tx, id), true);
      // A new shift changes how this month's (and last month's) days are measured.
      if (before.shiftId !== after.shiftId) await this.schedule.recompute(tx, addDays(`${todayInCairo().slice(0, 7)}-01`, -31), todayInCairo(), [id]);
      // Pay edits go to the salary history too.
      if (before.basicSalary !== after.basicSalary || before.allowances !== after.allowances || before.insurableWage !== after.insurableWage) {
        await recordSalaryChange(
          tx,
          user,
          id,
          'adjustment',
          todayInCairo(),
          { basic: before.basicSalary!, allowances: before.allowances!, insurable: before.insurableWage ?? null },
          { basic: after.basicSalary!, allowances: after.allowances!, insurable: after.insurableWage ?? null },
        );
      }
      const changes = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, AUDITED, HIDDEN_IN_LOG);
      if (Object.keys(changes).length) {
        await this.audit.record(tx, user, { action: 'employee.update', entity: 'employee', entityId: id, entityLabel: `${after.code} · ${after.fullName}`, changes });
      }
      return after;
    });
  }

  /** Marks the employee as having left and disables their sign-in. */
  terminate(user: AuthUser, id: string, dto: TerminateEmployeeDto): Promise<Employee> {
    return this.db.tenant(user.companyId, async (tx) => {
      const row = await this.findRow(tx, id);
      if (dto.lastDay < row.hire_date) throw new BadRequestException('Last day is before the hire date.');
      await tx.query(
        `update employees set status = 'terminated', termination_date = $2, termination_type = $3, updated_at = now() where id = $1`,
        [id, dto.lastDay, dto.terminationType],
      );
      if (row.user_id) await tx.query('update users set is_active = false where id = $1', [row.user_id]);
      await this.audit.record(tx, user, {
        action: 'employee.terminate',
        entity: 'employee',
        entityId: id,
        entityLabel: `${row.code} · ${row.full_name}`,
        changes: { lastDay: dto.lastDay, terminationType: dto.terminationType },
      });
      return toEmployee(await this.findRow(tx, id), true);
    });
  }

  /**
   * Everything Basma holds about one employee, as JSON (data protection law 151/2020: the
   * person can ask for a copy). For HR, or the employee themself. Files are listed, not
   * included; each can be downloaded on its own. Secrets (password hash, 2FA key) are left out.
   */
  exportData(user: AuthUser, id: string): Promise<{ filename: string; json: string }> {
    if (!isHr(user) && id !== user.employeeId) throw new NotFoundException('Employee not found.');
    return this.db.tenant(user.companyId, async (tx) => {
      const row = await this.findRow(tx, id);
      const list = async (sql: string, param: string | null = id) =>
        param ? (await tx.query(sql, [param])).rows.map(clean) : [];
      const data = {
        exportedAt: new Date().toISOString(),
        company: (await tx.query('select name, name_en from companies where id = app_company_id()')).rows[0],
        employee: toEmployee(row, true),
        account: (await list('select email, full_name, role, locale, totp_enabled, is_active, created_at from users where id = $1', row.user_id))[0] ?? null,
        attendanceConsent: (await list('select granted, policy_version, decided_at from attendance_consents where employee_id = $1'))[0] ?? null,
        attendanceEvents: await list('select * from attendance_events where employee_id = $1 order by at'),
        attendanceDays: await list('select * from attendance_records where employee_id = $1 order by work_date'),
        selfies: await list('select id, event_id, mime, size_bytes, created_at from attendance_selfies where employee_id = $1 order by created_at'),
        leaveRequests: await list('select * from leave_requests where employee_id = $1 order by start_date'),
        salaryChanges: await list('select * from salary_changes where employee_id = $1 order by effective_date'),
        loans: await list('select * from employee_loans where employee_id = $1 order by created_at'),
        penalties: await list('select * from penalties where employee_id = $1 order by incident_date'),
        contracts: await list('select * from employment_contracts where employee_id = $1 order by start_date'),
        assets: await list('select a.name, a.category, a.serial, h.assigned_on, h.condition_out, h.acknowledged_at, h.returned_on, h.return_condition, h.return_note from asset_assignments h join assets a on a.id = h.asset_id where h.employee_id = $1 order by h.assigned_on'),
        requests: await list('select type, addressed_to, language, details, status, decided_at, decision_note, created_at from employee_requests where employee_id = $1 order by created_at'),
        payslips: await list(
          `select r.period, l.* from payroll_lines l join payroll_runs r on r.id = l.run_id where l.employee_id = $1 and r.status = 'approved' order by r.period`,
        ),
        documents: await list('select id, kind, file_name, mime, size_bytes, status, created_at from employee_documents where employee_id = $1 order by created_at'),
        onboardingTasks: await list('select * from onboarding_tasks where employee_id = $1 order by sort'),
        resignations: await list('select * from resignations where employee_id = $1 order by created_at'),
        jobRoles: await list('select r.name, r.name_en from employee_job_roles m join job_roles r on r.id = m.job_role_id where m.employee_id = $1 order by r.name'),
        dailyReports: await list('select report_date, summary, answers, blockers, tomorrow, hours, reviewed_at, review_note, created_at, updated_at from daily_reports where employee_id = $1 order by report_date'),
        tasks: await list('select title, details, project, link, priority, due_date, status, started_at, finished_at, created_at from tasks where employee_id = $1 order by created_at'),
        performanceReviews: await list("select c.name as cycle, c.period_start, c.period_end, pr.status, pr.self_ratings, pr.self_comment, pr.self_submitted_at, case when pr.status in ('shared', 'acknowledged') then pr.ratings end as ratings, case when pr.status in ('shared', 'acknowledged') then pr.overall end as overall, case when pr.status in ('shared', 'acknowledged') then pr.strengths end as strengths, case when pr.status in ('shared', 'acknowledged') then pr.improvements end as improvements, case when pr.status in ('shared', 'acknowledged') then pr.goals end as goals, case when pr.status in ('shared', 'acknowledged') then pr.manager_comment end as manager_comment, pr.shared_at, pr.employee_comment, pr.acknowledged_at from performance_reviews pr join review_cycles c on c.id = pr.cycle_id where pr.employee_id = $1 order by c.period_end"),
        notifications: await list('select category, title_ar, title_en, body_ar, body_en, created_at, read_at from notifications where user_id = $1 order by created_at', row.user_id),
      };
      await this.audit.record(tx, user, { action: 'employee.export', entity: 'employee', entityId: id, entityLabel: `${row.code} · ${row.full_name}` });
      return { filename: `basma-${row.code}-data.json`, json: JSON.stringify(data, null, 2) };
    });
  }

  async findRow(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = await tx.query(`${SELECT} where e.id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Employee not found.');
    return r.rows[0];
  }

  /** Employees see themselves, managers their direct reports, HR / accountants everyone. */
  canSee(user: AuthUser, row: Record<string, any>): boolean {
    if (isHr(user) || user.role === 'accountant') return true;
    if (row.id === user.employeeId) return true;
    return user.role === 'manager' && !!user.employeeId && row.manager_id === user.employeeId;
  }

  assertCanSee(user: AuthUser, row: Record<string, any>): void {
    if (!this.canSee(user, row)) throw new ForbiddenException();
  }

  /**
   * The DTO as column values. Validates the national ID and fills birth date / gender from it
   * when missing; national ID and bank account are stored encrypted.
   */
  private normalise(companyId: string, dto: UpdateEmployeeDto): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dto)) if (k in COLUMNS && v !== undefined) values[COLUMNS[k]!] = v;
    if (dto.nationalId !== undefined) {
      if (dto.nationalId) {
        const info = parseNationalId(dto.nationalId);
        if (!info) throw new BadRequestException('nationalId is not a valid Egyptian national ID.');
        values.birth_date ??= info.birthDate;
        values.gender ??= info.gender;
      }
      values.national_id_enc = sealText(dto.nationalId);
      values.national_id_idx = dto.nationalId ? blindIndex(companyId, dto.nationalId) : null;
    }
    if (dto.bankAccount !== undefined) values.bank_account_enc = sealText(dto.bankAccount);
    return values;
  }
}
