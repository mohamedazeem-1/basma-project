import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.module.js';
import { openText } from '../common/crypto.js';
import {
  calculateMonthlyPayroll,
  calculateSettlement,
  dailyWage,
  overtimePay,
  round2,
  type CountryRulePack,
  type SettlementResult,
  type Warning,
} from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { CompaniesService } from '../companies/companies.service.js';
import { EmployeesService } from '../employees/employees.service.js';
import { RulesService } from '../rules/rules.service.js';
import { LeaveService } from '../leave/leave.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { AuthUser } from '../common/auth-user.js';
import { addDays, eachDay, maxDate, minDate, periodBounds, todayInCairo } from '../common/dates.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import { DeductionsService, type DueDeductions } from '../deductions/deductions.service.js';
import { PENALTY_MAX_DAYS_PER_MONTH } from '../deductions/deduction-rules.js';

type LineWarning = Omit<Warning, 'code'> & { code: Warning['code'] | 'PENALTY_CAPPED' | 'PENALTY_NOT_FULLY_DEDUCTED' | 'LOAN_NOT_FULLY_DEDUCTED' };

interface AttendanceFigures {
  dayHours: number;
  nightHours: number;
  restHours: number;
  absentDays: number;
}
import type { CompanySettings } from '../companies/company-settings.js';
import type { CreatePayrollRunDto, PayrollAdjustmentDto, SettlementDto } from './payroll.dto.js';

export interface PayrollLine {
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  paidDays: number;
  fixedPay: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  /** Working days with no check-in, no leave and no holiday (only when the company deducts absence). */
  absentDays: number;
  absenceDeduction: number;
  /** Hours paid as overtime: from attendance, unless entered by hand for this run. */
  overtimeDayHours: number;
  overtimeNightHours: number;
  overtimeRestHours: number;
  overtime: number;
  bonus: number;
  gross: number;
  /** Loan and advance instalments, after tax. */
  loanDeduction: number;
  /** Disciplinary deductions (days of wage, capped by law), after tax. */
  penaltyDays: number;
  penaltyDeduction: number;
  insurableWage: number;
  employeeInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  otherDeductions: number;
  totalDeductions: number;
  net: number;
  costToCompany: number;
  warnings: LineWarning[];
  /** Instalment taken from each loan this month (not stored on the line). */
  loanPayments?: Array<{ loanId: string; amount: number }>;
}

export interface PayrollTotals {
  employees: number;
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  otherDeductions: number;
  net: number;
  costToCompany: number;
  warnings: number;
}

const LINE_COLUMNS: Array<[keyof PayrollLine, string]> = [
  ['paidDays', 'paid_days'],
  ['fixedPay', 'fixed_pay'],
  ['unpaidLeaveDays', 'unpaid_leave_days'],
  ['unpaidLeaveDeduction', 'unpaid_leave_deduction'],
  ['absentDays', 'absent_days'],
  ['absenceDeduction', 'absence_deduction'],
  ['overtimeDayHours', 'overtime_day_hours'],
  ['overtimeNightHours', 'overtime_night_hours'],
  ['overtimeRestHours', 'overtime_rest_hours'],
  ['overtime', 'overtime'],
  ['bonus', 'bonus'],
  ['gross', 'gross'],
  ['insurableWage', 'insurable_wage'],
  ['employeeInsurance', 'employee_insurance'],
  ['employerInsurance', 'employer_insurance'],
  ['incomeTax', 'income_tax'],
  ['martyrsFund', 'martyrs_fund'],
  ['loanDeduction', 'loan_deduction'],
  ['penaltyDays', 'penalty_days'],
  ['penaltyDeduction', 'penalty_deduction'],
  ['otherDeductions', 'other_deductions'],
  ['totalDeductions', 'total_deductions'],
  ['net', 'net'],
  ['costToCompany', 'cost_to_company'],
];

/** CSV with a BOM so Excel shows Arabic; every field quoted, spreadsheet formulas neutralised. */
function toCsv(rows: unknown[][]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + rows.map((row) => row.map(esc).join(',')).join('\r\n') + '\r\n';
}

function toLine(r: Record<string, any>): PayrollLine {
  const line = { employeeId: r.employee_id, employeeCode: r.code, employeeName: r.full_name, warnings: r.warnings } as PayrollLine;
  for (const [k, col] of LINE_COLUMNS) (line as unknown as Record<string, number>)[k] = r[col];
  return line;
}

function toRun(r: Record<string, any>) {
  return {
    id: r.id,
    period: r.period,
    status: r.status,
    totals: r.totals as PayrollTotals,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    approvedAt: r.approved_at,
    adjustments: r.adjustments as PayrollAdjustmentDto[],
  };
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly db: DbService,
    private readonly companies: CompaniesService,
    private readonly employees: EmployeesService,
    private readonly rules: RulesService,
    private readonly leave: LeaveService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly schedule: ScheduleService,
    private readonly deductions: DeductionsService,
  ) {}

  /** Calculates (or recalculates) the draft run for a month. Approved runs are locked. */
  run(user: AuthUser, dto: CreatePayrollRunDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const existing = (await tx.query('select * from payroll_runs where period = $1 for update', [dto.period])).rows[0];
      if (existing?.status === 'approved') throw new ConflictException(`Payroll for ${dto.period} is already approved.`);

      const rules = await this.rules.pack(tx);
      const settings = await this.companies.settings(tx);
      const { start, end } = periodBounds(dto.period);

      const emps = (
        await tx.query(
          `select * from employees where hire_date <= $2 and (termination_date is null or termination_date >= $1) order by code`,
          [start, end],
        )
      ).rows;
      const adjustments = new Map((dto.adjustments ?? []).map((a) => [a.employeeId, a]));
      for (const id of adjustments.keys()) {
        if (!emps.some((e) => e.id === id)) throw new BadRequestException(`Adjustment for an employee not paid in ${dto.period}: ${id}`);
      }
      const unpaid = (
        await tx.query(
          `select employee_id, start_date, end_date from leave_requests
           where status = 'approved' and type = 'unpaid' and start_date <= $2 and end_date >= $1`,
          [start, end],
        )
      ).rows;

      const fromAttendance = await this.attendanceFigures(tx, emps, start, end, settings);
      const due = await this.deductions.dueFor(tx, dto.period, existing?.id ?? null, emps.map((e) => e.id));
      const lines = emps.map((e) =>
        this.calculateLine(e, dto.period, rules, settings, adjustments.get(e.id), unpaid.filter((u) => u.employee_id === e.id), fromAttendance.get(e.id), due.get(e.id)),
      );
      const totals = this.totals(lines);

      const run = existing
        ? (
            await tx.query(
              `update payroll_runs set totals = $2, rules_snapshot = $3, adjustments = $5, updated_at = now(), created_by = $4 where id = $1 returning *`,
              [existing.id, totals, rules, user.userId, JSON.stringify(dto.adjustments ?? [])],
            )
          ).rows[0]
        : (
            await tx.query(
              `insert into payroll_runs (company_id, period, totals, rules_snapshot, created_by, adjustments) values ($1, $2, $3, $4, $5, $6) returning *`,
              [user.companyId, dto.period, totals, rules, user.userId, JSON.stringify(dto.adjustments ?? [])],
            )
          ).rows[0];

      await tx.query('delete from payroll_lines where run_id = $1', [run.id]);
      await tx.query('delete from loan_payments where run_id = $1', [run.id]);
      for (const l of lines) {
        for (const p of l.loanPayments ?? []) {
          await tx.query('insert into loan_payments (company_id, loan_id, run_id, period, amount) values ($1, $2, $3, $4, $5)', [user.companyId, p.loanId, run.id, dto.period, p.amount]);
        }
      }
      for (const l of lines) {
        const cols = LINE_COLUMNS.map(([, c]) => c);
        await tx.query(
          `insert into payroll_lines (company_id, run_id, employee_id, warnings, ${cols.join(', ')})
           values ($1, $2, $3, $4, ${cols.map((_, i) => `$${i + 5}`).join(', ')})`,
          [user.companyId, run.id, l.employeeId, JSON.stringify(l.warnings), ...LINE_COLUMNS.map(([k]) => l[k])],
        );
      }
      await this.audit.record(tx, user, {
        action: existing ? 'payroll.recalculate' : 'payroll.calculate',
        entity: 'payroll',
        entityId: run.id,
        entityLabel: dto.period,
        changes: { employees: lines.length, totals, adjustments: dto.adjustments?.length ?? 0 },
      });
      return this.loadRun(tx, run.id);
    });
  }

  approve(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const run = (await tx.query('select * from payroll_runs where id = $1 for update', [id])).rows[0];
      if (!run) throw new NotFoundException('Payroll run not found.');
      if (run.status === 'approved') throw new ConflictException('Already approved.');
      await tx.query(`update payroll_runs set status = 'approved', approved_by = $2, approved_at = now(), updated_at = now() where id = $1`, [id, user.userId]);
      await this.audit.record(tx, user, { action: 'payroll.approve', entity: 'payroll', entityId: id, entityLabel: run.period, changes: { totals: run.totals } });
      // Each employee with the app hears that their payslip is out, with their own net pay.
      const lines = await tx.query(
        `select e.user_id, l.net from payroll_lines l join employees e on e.id = l.employee_id join users u on u.id = e.user_id where l.run_id = $1 and u.is_active`,
        [id],
      );
      for (const l of lines.rows) {
        const net = Number(l.net).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        await this.notifications.notify(tx, user.companyId, [l.user_id], {
          category: 'pay',
          titleAr: `كشف راتب ${run.period} نزل`,
          titleEn: `Your ${run.period} payslip is ready`,
          bodyAr: `الصافي ${net} ج.م`,
          bodyEn: `Net pay EGP ${net}`,
          link: `payslip:${run.period}`,
        }, user.userId);
      }
      return this.loadRun(tx, id);
    });
  }

  list(user: AuthUser) {
    return this.db.tenant(user.companyId, async (tx) => (await tx.query('select * from payroll_runs order by period desc')).rows.map(toRun));
  }

  get(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, (tx) => this.loadRun(tx, id));
  }

  /** The signed-in employee's payslips from approved runs. */
  myPayslips(user: AuthUser) {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select l.*, e.code, e.full_name, r.period, r.id as run_id from payroll_lines l
         join payroll_runs r on r.id = l.run_id join employees e on e.id = l.employee_id
         where l.employee_id = $1 and r.status = 'approved' order by r.period desc`,
        [user.employeeId],
      );
      return r.rows.map((x) => ({ runId: x.run_id, period: x.period, ...toLine(x) }));
    });
  }

  /** CSV for the bank transfer of an approved run (UTF-8 with BOM so Excel shows Arabic). */
  bankFile(user: AuthUser, id: string): Promise<{ filename: string; csv: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const run = (await tx.query('select * from payroll_runs where id = $1', [id])).rows[0];
      if (!run) throw new NotFoundException('Payroll run not found.');
      if (run.status !== 'approved') throw new ConflictException('Approve the payroll before exporting the bank file.');
      const r = await tx.query(
        `select e.code, e.full_name, e.national_id_enc, e.bank_name, e.bank_account_enc, l.net
         from payroll_lines l join employees e on e.id = l.employee_id where l.run_id = $1 order by e.code`,
        [id],
      );
      const rows = [['code', 'name', 'national_id', 'bank', 'account', 'net'], ...r.rows.map((x) => [x.code, x.full_name, openText(x.national_id_enc), x.bank_name, openText(x.bank_account_enc), x.net.toFixed(2)])];
      await this.audit.record(tx, user, { action: 'payroll.bank_file', entity: 'payroll', entityId: id, entityLabel: run.period, changes: { employees: r.rows.length } });
      return { filename: `basma-payroll-${run.period}-bank.csv`, csv: toCsv(rows) };
    });
  }

  /**
   * Monthly social insurance file for an approved run: each employee's insurance number,
   * insurable wage and both shares, for the NOSI portal (Form 2 figures).
   */
  insuranceFile(user: AuthUser, id: string): Promise<{ filename: string; csv: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const run = await this.approvedRun(tx, id);
      const company = (await tx.query('select insurance_number from companies where id = app_company_id()')).rows[0];
      const r = await tx.query(
        `select e.code, e.full_name, e.national_id_enc, e.insurance_number, l.insurable_wage, l.employee_insurance, l.employer_insurance
         from payroll_lines l join employees e on e.id = l.employee_id where l.run_id = $1 order by e.code`,
        [id],
      );
      const rows: unknown[][] = [['employer_insurance_no', 'period', 'code', 'name', 'national_id', 'insurance_no', 'insurable_wage', 'employee_share', 'employer_share', 'total', 'note']];
      let missing = 0;
      for (const x of r.rows) {
        if (!x.insurance_number) missing++;
        rows.push([
          company?.insurance_number ?? '',
          run.period,
          x.code,
          x.full_name,
          openText(x.national_id_enc),
          x.insurance_number ?? '',
          x.insurable_wage.toFixed(2),
          x.employee_insurance.toFixed(2),
          x.employer_insurance.toFixed(2),
          round2(x.employee_insurance + x.employer_insurance).toFixed(2),
          x.insurance_number ? '' : 'missing insurance number',
        ]);
      }
      await this.audit.record(tx, user, { action: 'payroll.insurance_file', entity: 'payroll', entityId: id, entityLabel: run.period, changes: { employees: r.rows.length, missingInsuranceNumbers: missing } });
      return { filename: `basma-insurance-${run.period}.csv`, csv: toCsv(rows) };
    });
  }

  /**
   * Salary tax for a quarter (the figures for the Tax Authority's quarterly salary return, Form 4),
   * per employee from the approved runs of its three months.
   */
  taxFile(user: AuthUser, year: number, quarter: number): Promise<{ filename: string; csv: string }> {
    const periods = [1, 2, 3].map((m) => `${year}-${String((quarter - 1) * 3 + m).padStart(2, '0')}`);
    return this.db.tenant(user.companyId, async (tx) => {
      const runs = (await tx.query(`select id, period, status from payroll_runs where period = any($1)`, [periods])).rows;
      const notApproved = periods.filter((p) => !runs.some((r) => r.period === p && r.status === 'approved'));
      if (notApproved.length === 3) throw new ConflictException('No approved payroll in this quarter.');
      const company = (await tx.query('select tax_card_number from companies where id = app_company_id()')).rows[0];
      const r = await tx.query(
        `select e.code, e.full_name, e.national_id_enc, count(*)::int as months,
           sum(l.gross)::float8 as gross, sum(l.employee_insurance)::float8 as insurance, sum(l.income_tax)::float8 as tax, sum(l.martyrs_fund)::float8 as martyrs
         from payroll_lines l join payroll_runs r on r.id = l.run_id join employees e on e.id = l.employee_id
         where r.status = 'approved' and r.period = any($1)
         group by e.id, e.code, e.full_name, e.national_id_enc order by e.code`,
        [periods],
      );
      const rows: unknown[][] = [['tax_registration_no', 'year', 'quarter', 'code', 'name', 'national_id', 'months', 'gross', 'employee_insurance', 'taxable', 'salary_tax', 'martyrs_fund']];
      const sum = { gross: 0, insurance: 0, tax: 0, martyrs: 0 };
      for (const x of r.rows) {
        sum.gross += x.gross; sum.insurance += x.insurance; sum.tax += x.tax; sum.martyrs += x.martyrs;
        rows.push([company?.tax_card_number ?? '', year, quarter, x.code, x.full_name, openText(x.national_id_enc), x.months, x.gross.toFixed(2), x.insurance.toFixed(2), round2(x.gross - x.insurance).toFixed(2), x.tax.toFixed(2), x.martyrs.toFixed(2)]);
      }
      rows.push(['', year, quarter, '', 'TOTAL', '', '', round2(sum.gross).toFixed(2), round2(sum.insurance).toFixed(2), round2(sum.gross - sum.insurance).toFixed(2), round2(sum.tax).toFixed(2), round2(sum.martyrs).toFixed(2)]);
      await this.audit.record(tx, user, {
        action: 'payroll.tax_file',
        entity: 'payroll',
        entityLabel: `${year} Q${quarter}`,
        changes: { employees: r.rows.length, monthsNotApproved: notApproved },
      });
      return { filename: `basma-salary-tax-${year}-Q${quarter}.csv`, csv: toCsv(rows) };
    });
  }

  private async approvedRun(tx: Tx, id: string): Promise<Record<string, any>> {
    const run = (await tx.query('select * from payroll_runs where id = $1', [id])).rows[0];
    if (!run) throw new NotFoundException('Payroll run not found.');
    if (run.status !== 'approved') throw new ConflictException('Approve the payroll before exporting files.');
    return run;
  }

  /** End-of-service settlement preview (offboarding). Nothing is saved. */
  settlement(user: AuthUser, employeeId: string, dto: SettlementDto): Promise<SettlementResult & { employeeId: string; unusedLeaveDays: number }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employees.findRow(tx, employeeId);
      if (dto.lastDay < emp.hire_date) throw new BadRequestException('Last day is before the hire date.');
      const rules = await this.rules.pack(tx);
      const settings = await this.companies.settings(tx);
      const unusedLeaveDays =
        dto.unusedLeaveDays ?? Math.max(0, (await this.leave.computeBalance(tx, emp, Number(dto.lastDay.slice(0, 4)), rules, settings)).available);
      const result = calculateSettlement({
        terminationType: dto.terminationType,
        serviceStart: emp.hire_date,
        lastDay: dto.lastDay,
        monthlyWage: emp.basic_salary + emp.allowances,
        finalMonthDaysWorked: dto.finalMonthDaysWorked ?? Math.min(Number(dto.lastDay.slice(8, 10)), settings.dailyDivisor),
        unusedLeaveDays,
        outstandingAdvances: dto.outstandingAdvances ?? 0,
        dailyDivisor: settings.dailyDivisor,
        rules,
      });
      return { employeeId, unusedLeaveDays, ...result };
    });
  }

  /**
   * Overtime hours and absent days from attendance for the month. Days are measured again first,
   * so a shift, rota or holiday change since the punches is reflected.
   */
  private async attendanceFigures(tx: Tx, emps: Array<Record<string, any>>, start: string, end: string, settings: CompanySettings): Promise<Map<string, AttendanceFigures>> {
    const out = new Map<string, AttendanceFigures>();
    if (!emps.length) return out;
    const ids = emps.map((e) => e.id as string);
    await this.schedule.recompute(tx, start, end, ids);
    const sums = await tx.query(
      `select employee_id, sum(overtime_day_minutes)::int as day, sum(overtime_night_minutes)::int as night, sum(overtime_rest_minutes)::int as rest
       from attendance_records where work_date between $1 and $2 and employee_id = any($3) group by employee_id`,
      [start, end, ids],
    );
    for (const s of sums.rows) out.set(s.employee_id, { dayHours: round2(s.day / 60), nightHours: round2(s.night / 60), restHours: round2(s.rest / 60), absentDays: 0 });

    if (settings.deductAbsence) {
      // Only days that are over: today's check-in may still come.
      const last = minDate(end, addDays(todayInCairo(), -1));
      if (last >= start) {
        const plans = await this.schedule.plans(tx, start, last, ids);
        const present = new Set(
          (await tx.query('select employee_id, work_date from attendance_records where work_date between $1 and $2 and check_in is not null', [start, last])).rows.map(
            (r) => `${r.employee_id}|${r.work_date}`,
          ),
        );
        const leaves = (
          await tx.query(`select employee_id, start_date, end_date from leave_requests where status = 'approved' and start_date <= $2 and end_date >= $1`, [start, last])
        ).rows;
        for (const e of emps) {
          const from = maxDate(start, e.hire_date);
          const to = e.termination_date ? minDate(last, e.termination_date) : last;
          let absent = 0;
          for (const d of from <= to ? eachDay(from, to) : []) {
            if (plans.get(e.id)?.get(d)?.dayType !== 'work') continue;
            if (present.has(`${e.id}|${d}`)) continue;
            if (leaves.some((l) => l.employee_id === e.id && l.start_date <= d && l.end_date >= d)) continue;
            absent++;
          }
          const f = out.get(e.id) ?? { dayHours: 0, nightHours: 0, restHours: 0, absentDays: 0 };
          out.set(e.id, { ...f, absentDays: absent });
        }
      }
    }
    return out;
  }

  /**
   * One employee's month.
   *  - Fixed pay = basic + allowances; a partial month (joined / left during it) is paid
   *    per calendar day at the daily wage (monthly ÷ company divisor).
   *  - Approved unpaid leave is deducted per calendar day at the daily wage.
   *  - Overtime uses the rule pack premiums on the hourly wage of basic + allowances.
   */
  private calculateLine(
    e: Record<string, any>,
    period: string,
    rules: CountryRulePack,
    settings: CompanySettings,
    adj: PayrollAdjustmentDto | undefined,
    unpaidLeaves: Array<{ start_date: string; end_date: string }>,
    fromAttendance?: AttendanceFigures,
    due?: DueDeductions,
  ): PayrollLine {
    const { start, end } = periodBounds(period);
    const monthly = e.basic_salary + e.allowances;
    const basis = { monthlyWage: monthly, dailyDivisor: settings.dailyDivisor, hoursPerDay: settings.hoursPerDay };
    const day = dailyWage(basis);

    const from = maxDate(start, e.hire_date);
    const to = e.termination_date ? minDate(end, e.termination_date) : end;
    const fullMonth = from === start && to === end;
    const calendarDays = eachDay(from, to).length;
    const paidDays = fullMonth ? settings.dailyDivisor : Math.min(calendarDays, settings.dailyDivisor);
    const fixedPay = fullMonth ? monthly : round2(Math.min(monthly, day * paidDays));

    let unpaidLeaveDays = 0;
    for (const l of unpaidLeaves) {
      const a = maxDate(l.start_date, from);
      const b = minDate(l.end_date, to);
      if (a <= b) unpaidLeaveDays += eachDay(a, b).length;
    }
    unpaidLeaveDays = Math.min(unpaidLeaveDays, paidDays);
    const unpaidLeaveDeduction = round2(Math.min(fixedPay, day * unpaidLeaveDays));

    const absentDays = Math.min(fromAttendance?.absentDays ?? 0, Math.max(0, paidDays - unpaidLeaveDays));
    const absenceDeduction = round2(Math.min(fixedPay - unpaidLeaveDeduction, day * absentDays));

    // Hours typed in for this run win; otherwise attendance, if the company uses it for overtime.
    const auto = settings.overtimeFromAttendance ? fromAttendance : undefined;
    const overtimeDayHours = adj?.overtimeDayHours ?? auto?.dayHours ?? 0;
    const overtimeNightHours = adj?.overtimeNightHours ?? auto?.nightHours ?? 0;
    const overtimeRestHours = adj?.overtimeRestDayHours ?? auto?.restHours ?? 0;
    const overtime = round2(
      overtimePay(overtimeDayHours, 'day', basis, end, rules) +
        overtimePay(overtimeNightHours, 'night', basis, end, rules) +
        overtimePay(overtimeRestHours, 'restDay', basis, end, rules),
    );
    const bonus = round2(adj?.bonus ?? 0);
    const gross = round2(fixedPay - unpaidLeaveDeduction - absenceDeduction + overtime + bonus);

    const fullInsurable = e.insurable_wage ?? monthly;
    const insurable = fullMonth ? fullInsurable : round2(fullInsurable * Math.min(1, paidDays / settings.dailyDivisor));
    const manual = adj?.otherDeductions ?? 0;
    const base = calculateMonthlyPayroll({ date: end, gross, insurableWage: insurable, otherDeductions: manual, rules });
    // A partial month is naturally below the minimum wage and insurable minimum.
    const warnings: LineWarning[] = fullMonth ? base.warnings : base.warnings.filter((w) => w.code !== 'BELOW_MINIMUM_WAGE' && w.code !== 'INSURABLE_WAGE_RAISED_TO_MINIMUM');

    // Penalties, then loans, out of what is left of the net: never below zero.
    let room = Math.max(0, base.net);
    const penaltyWanted = (due?.penaltyDays ?? 0) * day + (due?.penaltyAmount ?? 0);
    const penaltyCap = PENALTY_MAX_DAYS_PER_MONTH * day;
    const penaltyDeduction = round2(Math.min(penaltyWanted, penaltyCap, room));
    const penaltyDays = day > 0 ? Math.round((penaltyDeduction / day) * 10) / 10 : 0;
    if (penaltyWanted > penaltyCap + 0.005) {
      warnings.push({ code: 'PENALTY_CAPPED', message: `Penalties capped at ${PENALTY_MAX_DAYS_PER_MONTH} days' wage for the month.` });
    }
    room = round2(room - penaltyDeduction);
    const loanPayments: Array<{ loanId: string; amount: number }> = [];
    for (const l of due?.loans ?? []) {
      const amount = round2(Math.min(l.due, room));
      if (amount > 0) loanPayments.push({ loanId: l.loanId, amount });
      room = round2(room - amount);
    }
    const loanDeduction = round2(loanPayments.reduce((s, p) => s + p.amount, 0));
    const loanDue = round2((due?.loans ?? []).reduce((s, l) => s + l.due, 0));
    if (loanDeduction + 0.005 < loanDue) {
      warnings.push({ code: 'LOAN_NOT_FULLY_DEDUCTED', message: `Only ${loanDeduction} of ${loanDue} EGP loan instalments fit in the net pay; the rest stays on the loan.` });
    }
    if (penaltyWanted > 0 && penaltyDeduction + 0.005 < Math.min(penaltyWanted, penaltyCap)) {
      warnings.push({ code: 'PENALTY_NOT_FULLY_DEDUCTED', message: 'The net pay was too small for the whole penalty.' });
    }
    const r = calculateMonthlyPayroll({ date: end, gross, insurableWage: insurable, otherDeductions: round2(manual + penaltyDeduction + loanDeduction), rules });

    return {
      employeeId: e.id,
      paidDays,
      fixedPay,
      unpaidLeaveDays,
      unpaidLeaveDeduction,
      absentDays,
      absenceDeduction,
      overtimeDayHours,
      overtimeNightHours,
      overtimeRestHours,
      overtime,
      bonus,
      gross: r.gross,
      loanDeduction,
      penaltyDays,
      penaltyDeduction,
      insurableWage: r.insurableWage,
      employeeInsurance: r.employeeInsurance,
      employerInsurance: r.employerInsurance,
      incomeTax: r.incomeTax,
      martyrsFund: r.martyrsFund,
      otherDeductions: round2(manual),
      totalDeductions: r.totalDeductions,
      net: r.net,
      costToCompany: r.costToCompany,
      warnings,
      loanPayments,
    };
  }

  private totals(lines: PayrollLine[]): PayrollTotals {
    const sum = (k: keyof PayrollLine) => round2(lines.reduce((s, l) => s + (l[k] as number), 0));
    return {
      employees: lines.length,
      gross: sum('gross'),
      employeeInsurance: sum('employeeInsurance'),
      employerInsurance: sum('employerInsurance'),
      incomeTax: sum('incomeTax'),
      martyrsFund: sum('martyrsFund'),
      otherDeductions: sum('otherDeductions'),
      net: sum('net'),
      costToCompany: sum('costToCompany'),
      warnings: lines.reduce((s, l) => s + l.warnings.filter((w) => w.code !== 'RULE_NEEDS_REVIEW').length, 0),
    };
  }

  private async loadRun(tx: Tx, id: string) {
    const run = (await tx.query('select * from payroll_runs where id = $1', [id])).rows[0];
    if (!run) throw new NotFoundException('Payroll run not found.');
    const lines = (
      await tx.query(
        `select l.*, e.code, e.full_name from payroll_lines l join employees e on e.id = l.employee_id where l.run_id = $1 order by e.code`,
        [id],
      )
    ).rows.map(toLine);
    return { ...toRun(run), lines };
  }
}
