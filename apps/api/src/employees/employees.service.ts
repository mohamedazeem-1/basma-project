import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import { isHr, type AuthUser } from '../common/auth-user.js';
import { hashPassword } from '../auth/password.js';
import { parseNationalId } from './egypt-id.js';
import type { CreateEmployeeDto, ListEmployeesQuery, TerminateEmployeeDto, UpdateEmployeeDto } from './employees.dto.js';

export interface Employee {
  id: string;
  userId: string | null;
  code: string;
  fullName: string;
  fullNameEn: string | null;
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
  hireDate: string;
  /** Pay fields are left out for managers looking at their team. */
  basicSalary?: number;
  allowances?: number;
  insurableWage?: number | null;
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
  nationalId: 'national_id',
  phone: 'phone',
  email: 'email',
  birthDate: 'birth_date',
  gender: 'gender',
  hasDisability: 'has_disability',
  hazardousWork: 'hazardous_work',
  departmentId: 'department_id',
  managerId: 'manager_id',
  jobTitle: 'job_title',
  hireDate: 'hire_date',
  basicSalary: 'basic_salary',
  allowances: 'allowances',
  insurableWage: 'insurable_wage',
  bankName: 'bank_name',
  bankAccount: 'bank_account',
};

const SELECT = `
  select e.*, d.name as department_name, m.full_name as manager_name
  from employees e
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
    nationalId: r.national_id,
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
    hireDate: r.hire_date,
    status: r.status,
    terminationDate: r.termination_date,
    terminationType: r.termination_type,
  };
  if (withPay) {
    e.basicSalary = r.basic_salary;
    e.allowances = r.allowances;
    e.insurableWage = r.insurable_wage;
    e.bankName = r.bank_name;
    e.bankAccount = r.bank_account;
  }
  return e;
}

@Injectable()
export class EmployeesService {
  constructor(private readonly db: DbService) {}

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
    const values = this.normalise(dto);
    {
      let userId: string | null = null;
      if (dto.login) {
        const u = await tx.query<{ id: string }>(
          `insert into users (company_id, email, password_hash, full_name, role) values ($1, $2, $3, $4, $5) returning id`,
          [user.companyId, dto.login.email.trim(), await hashPassword(dto.login.password), dto.fullName, dto.login.role ?? 'employee'],
        );
        userId = u.rows[0]!.id;
      }
      const cols = Object.keys(values).map((k) => COLUMNS[k]!);
      const r = await tx.query<{ id: string }>(
        `insert into employees (company_id, user_id, ${cols.join(', ')})
         values ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')}) returning id`,
        [user.companyId, userId, ...Object.values(values)],
      );
      return toEmployee(await this.findRow(tx, r.rows[0]!.id), true);
    }
  }

  update(user: AuthUser, id: string, dto: UpdateEmployeeDto): Promise<Employee> {
    const values = this.normalise(dto);
    if (values.managerId === id) throw new BadRequestException('An employee cannot be their own manager.');
    return this.db.tenant(user.companyId, async (tx) => {
      await this.findRow(tx, id);
      const keys = Object.keys(values);
      if (keys.length) {
        const sets = keys.map((k, i) => `${COLUMNS[k]} = $${i + 2}`);
        await tx.query(`update employees set ${sets.join(', ')}, updated_at = now() where id = $1`, [id, ...Object.values(values)]);
      }
      return toEmployee(await this.findRow(tx, id), true);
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
      return toEmployee(await this.findRow(tx, id), true);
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

  /** Validates the national ID and fills birth date / gender from it when missing. */
  private normalise(dto: UpdateEmployeeDto): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dto)) if (k in COLUMNS && v !== undefined) values[k] = v;
    if (dto.nationalId) {
      const info = parseNationalId(dto.nationalId);
      if (!info) throw new BadRequestException('nationalId is not a valid Egyptian national ID.');
      values.birthDate ??= info.birthDate;
      values.gender ??= info.gender;
    }
    return values;
  }
}
