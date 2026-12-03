import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { round2 } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { AuditService } from '../audit/audit.module.js';
import { CompaniesService } from '../companies/companies.service.js';
import type { AuthUser } from '../common/auth-user.js';
import { loanWarnings, penaltyWarnings, type DeductionWarning } from './deduction-rules.js';
import type { CreateLoanDto, CreatePenaltyDto } from './deductions.dto.js';

export interface Loan {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  kind: 'loan' | 'advance';
  amount: number;
  installment: number;
  startPeriod: string;
  note: string | null;
  status: 'active' | 'cancelled';
  /** Taken in approved payroll runs. */
  paid: number;
  /** In draft runs, not approved yet. */
  pending: number;
  remaining: number;
  createdAt: string;
  warnings?: DeductionWarning[];
}

export interface Penalty {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  incidentDate: string;
  period: string;
  reason: string;
  days: number | null;
  amount: number | null;
  investigated: boolean;
  status: 'active' | 'cancelled';
  /** Whether the month's payroll is approved (then it can't be cancelled). */
  locked: boolean;
  createdAt: string;
  warnings?: DeductionWarning[];
}

/** What one employee's payroll month owes, before the limits payroll applies. */
export interface DueDeductions {
  loans: Array<{ loanId: string; due: number }>;
  penaltyDays: number;
  penaltyAmount: number;
}

const LOAN_SELECT = `
  select l.*, e.code, e.full_name,
    coalesce((select sum(p.amount) from loan_payments p join payroll_runs r on r.id = p.run_id where p.loan_id = l.id and r.status = 'approved'), 0)::float8 as paid,
    coalesce((select sum(p.amount) from loan_payments p join payroll_runs r on r.id = p.run_id where p.loan_id = l.id and r.status <> 'approved'), 0)::float8 as pending
  from employee_loans l join employees e on e.id = l.employee_id`;

const PENALTY_SELECT = `
  select p.*, e.code, e.full_name, exists (select 1 from payroll_runs r where r.period = p.period and r.status = 'approved') as locked
  from penalties p join employees e on e.id = p.employee_id`;

function toLoan(r: Record<string, any>): Loan {
  const paid = round2(r.paid);
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeCode: r.code,
    employeeName: r.full_name,
    kind: r.kind,
    amount: r.amount,
    installment: r.installment,
    startPeriod: r.start_period,
    note: r.note,
    status: r.status,
    paid,
    pending: round2(r.pending),
    remaining: r.status === 'cancelled' ? 0 : round2(Math.max(0, r.amount - paid)),
    createdAt: r.created_at,
  };
}

function toPenalty(r: Record<string, any>): Penalty {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeCode: r.code,
    employeeName: r.full_name,
    incidentDate: r.incident_date,
    period: r.period,
    reason: r.reason,
    days: r.days,
    amount: r.amount,
    investigated: r.investigated,
    status: r.status,
    locked: r.locked,
    createdAt: r.created_at,
  };
}

@Injectable()
export class DeductionsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly companies: CompaniesService,
  ) {}

  loans(user: AuthUser, employeeId?: string): Promise<Loan[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where = employeeId ? `where l.employee_id = $${params.push(employeeId)}` : '';
      return (await tx.query(`${LOAN_SELECT} ${where} order by l.created_at desc`, params)).rows.map(toLoan);
    });
  }

  myLoans(user: AuthUser): Promise<Loan[]> {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.loans(user, user.employeeId);
  }

  createLoan(user: AuthUser, dto: CreateLoanDto): Promise<Loan> {
    const installments = dto.kind === 'advance' ? 1 : dto.installments;
    if (!installments) throw new BadRequestException('Give the number of instalments.');
    const installment = round2(Math.ceil((dto.amount / installments) * 100) / 100);
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employee(tx, dto.employeeId);
      if (emp.status !== 'active') throw new BadRequestException('This employee has left.');
      if (await this.approved(tx, dto.startPeriod)) throw new ConflictException(`Payroll for ${dto.startPeriod} is already approved; start from the next month.`);
      const r = await tx.query(
        `insert into employee_loans (company_id, employee_id, kind, amount, installment, start_period, note, created_by)
         values (app_company_id(), $1, $2, $3, $4, $5, $6, $7) returning id`,
        [dto.employeeId, dto.kind, dto.amount, Math.min(installment, dto.amount), dto.startPeriod, dto.note ?? null, user.userId],
      );
      const id = r.rows[0].id as string;
      await this.audit.record(tx, user, {
        action: 'loan.create',
        entity: 'loan',
        entityId: id,
        entityLabel: `${emp.code} · ${emp.full_name}`,
        changes: { kind: dto.kind, amount: dto.amount, installment, startPeriod: dto.startPeriod },
      });
      const loan = await this.loanRow(tx, id);
      return { ...loan, warnings: loanWarnings(loan.installment, emp.basic_salary + emp.allowances) };
    });
  }

  /** Stops a loan: nothing more is taken from payroll. Instalments already taken stay. */
  cancelLoan(user: AuthUser, id: string): Promise<Loan> {
    return this.db.tenant(user.companyId, async (tx) => {
      const loan = await this.loanRow(tx, id);
      if (loan.status === 'cancelled') return loan;
      await tx.query(`update employee_loans set status = 'cancelled' where id = $1`, [id]);
      // Draft runs no longer take it once they are recalculated.
      await this.audit.record(tx, user, {
        action: 'loan.cancel',
        entity: 'loan',
        entityId: id,
        entityLabel: `${loan.employeeCode} · ${loan.employeeName}`,
        changes: { amount: loan.amount, paid: loan.paid, remaining: loan.remaining },
      });
      return this.loanRow(tx, id);
    });
  }

  penalties(user: AuthUser, q: { employeeId?: string; period?: string }): Promise<Penalty[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where: string[] = [];
      if (q.employeeId) where.push(`p.employee_id = $${params.push(q.employeeId)}`);
      if (q.period) where.push(`p.period = $${params.push(q.period)}`);
      const sql = `${PENALTY_SELECT} ${where.length ? `where ${where.join(' and ')}` : ''} order by p.incident_date desc, p.created_at desc`;
      return (await tx.query(sql, params)).rows.map(toPenalty);
    });
  }

  myPenalties(user: AuthUser): Promise<Penalty[]> {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.penalties(user, { employeeId: user.employeeId });
  }

  createPenalty(user: AuthUser, dto: CreatePenaltyDto): Promise<Penalty> {
    if ((dto.days === undefined) === (dto.amount === undefined)) throw new BadRequestException('Give either days or an amount.');
    const period = dto.period ?? dto.incidentDate.slice(0, 7);
    if (period < dto.incidentDate.slice(0, 7)) throw new BadRequestException('The payroll month is before the incident.');
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employee(tx, dto.employeeId);
      if (dto.incidentDate < emp.hire_date) throw new BadRequestException('The incident is before the hire date.');
      if (await this.approved(tx, period)) throw new ConflictException(`Payroll for ${period} is already approved; pick a later month.`);
      const r = await tx.query(
        `insert into penalties (company_id, employee_id, incident_date, period, reason, days, amount, investigated, created_by)
         values (app_company_id(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [dto.employeeId, dto.incidentDate, period, dto.reason, dto.days ?? null, dto.amount ?? null, dto.investigated, user.userId],
      );
      const id = r.rows[0].id as string;
      await this.audit.record(tx, user, {
        action: 'penalty.create',
        entity: 'penalty',
        entityId: id,
        entityLabel: `${emp.code} · ${emp.full_name}`,
        changes: { incidentDate: dto.incidentDate, period, reason: dto.reason, days: dto.days ?? null, amount: dto.amount ?? null, investigated: dto.investigated },
      });
      const settings = await this.companies.settings(tx);
      const dayWage = (emp.basic_salary + emp.allowances) / settings.dailyDivisor;
      const month = (
        await tx.query(`select coalesce(sum(days), 0)::float8 as days, coalesce(sum(amount), 0)::float8 as amount from penalties where employee_id = $1 and period = $2 and status = 'active'`, [
          dto.employeeId,
          period,
        ])
      ).rows[0];
      const totalDays = month.days + (dayWage > 0 ? month.amount / dayWage : 0);
      return { ...(await this.penaltyRow(tx, id)), warnings: penaltyWarnings(dto.investigated, totalDays) };
    });
  }

  cancelPenalty(user: AuthUser, id: string): Promise<Penalty> {
    return this.db.tenant(user.companyId, async (tx) => {
      const p = await this.penaltyRow(tx, id);
      if (p.status === 'cancelled') return p;
      if (p.locked) throw new ConflictException(`Payroll for ${p.period} is already approved.`);
      await tx.query(`update penalties set status = 'cancelled' where id = $1`, [id]);
      await this.audit.record(tx, user, {
        action: 'penalty.cancel',
        entity: 'penalty',
        entityId: id,
        entityLabel: `${p.employeeCode} · ${p.employeeName}`,
        changes: { period: p.period, reason: p.reason, days: p.days, amount: p.amount },
      });
      return this.penaltyRow(tx, id);
    });
  }

  /**
   * What each employee owes in a payroll month: loan instalments (the rest of the loan if smaller,
   * counting what earlier months took) and the month's penalties. Payroll applies the limits.
   */
  async dueFor(tx: Tx, period: string, runId: string | null, employeeIds: string[]): Promise<Map<string, DueDeductions>> {
    const out = new Map<string, DueDeductions>();
    if (!employeeIds.length) return out;
    const get = (id: string) => {
      let d = out.get(id);
      if (!d) out.set(id, (d = { loans: [], penaltyDays: 0, penaltyAmount: 0 }));
      return d;
    };
    const loans = await tx.query(
      `select l.id, l.employee_id, l.amount, l.installment,
         coalesce((select sum(p.amount) from loan_payments p where p.loan_id = l.id and p.period < $1 and p.run_id is distinct from $3), 0)::float8 as taken
       from employee_loans l
       where l.status = 'active' and l.start_period <= $1 and l.employee_id = any($2)
       order by l.created_at`,
      [period, employeeIds, runId],
    );
    for (const l of loans.rows) {
      const due = round2(Math.min(l.installment, l.amount - l.taken));
      if (due > 0) get(l.employee_id).loans.push({ loanId: l.id, due });
    }
    const pens = await tx.query(
      `select employee_id, coalesce(sum(days), 0)::float8 as days, coalesce(sum(amount), 0)::float8 as amount
       from penalties where status = 'active' and period = $1 and employee_id = any($2) group by employee_id`,
      [period, employeeIds],
    );
    for (const p of pens.rows) {
      const d = get(p.employee_id);
      d.penaltyDays = p.days;
      d.penaltyAmount = p.amount;
    }
    return out;
  }

  private async employee(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = await tx.query('select id, code, full_name, status, hire_date, basic_salary, allowances from employees where id = $1', [id]);
    if (!r.rows[0]) throw new NotFoundException('Employee not found.');
    return r.rows[0];
  }

  private async approved(tx: Tx, period: string): Promise<boolean> {
    return (await tx.query(`select 1 from payroll_runs where period = $1 and status = 'approved'`, [period])).rowCount! > 0;
  }

  private async loanRow(tx: Tx, id: string): Promise<Loan> {
    const r = await tx.query(`${LOAN_SELECT} where l.id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Loan not found.');
    return toLoan(r.rows[0]);
  }

  private async penaltyRow(tx: Tx, id: string): Promise<Penalty> {
    const r = await tx.query(`${PENALTY_SELECT} where p.id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Penalty not found.');
    return toPenalty(r.rows[0]);
  }
}
