import { EGYPT_RULES } from './rules/egypt.ts';
import { pick } from './rules/pick.ts';
import { round2 } from './money.ts';
import { calculateMonthlyPayroll } from './payroll.ts';
import { dailyWage } from './labour.ts';
import type { CountryRulePack, ISODate, Warning } from './types.ts';

export type TerminationType =
  | 'resignation'
  | 'fixed_term_ended'
  | 'economic'
  | 'court_dismissal'
  | 'retirement'
  | 'death_or_disability';

export interface SettlementInput {
  terminationType: TerminationType;
  /** First day of service. */
  serviceStart: ISODate;
  /** Last working day. */
  lastDay: ISODate;
  /** Monthly gross wage. */
  monthlyWage: number;
  /** Days worked in the final month that have not been paid yet. */
  finalMonthDaysWorked: number;
  unusedLeaveDays: number;
  /** Advances / loans still owed by the employee. */
  outstandingAdvances?: number;
  /** Company setting for the daily wage. Usually 30. */
  dailyDivisor?: number;
  rules?: CountryRulePack;
}

export interface SettlementLine {
  key: 'final_salary' | 'leave_balance' | 'severance' | 'employee_insurance' | 'income_tax' | 'martyrs_fund' | 'advances';
  amount: number;
}

export interface SettlementResult {
  lines: SettlementLine[];
  serviceYears: number;
  severanceMonths: number;
  net: number;
  warnings: Warning[];
}

/** Years between two dates as a decimal (365.25-day years). */
export function serviceYears(start: ISODate, end: ISODate): number {
  const ms = Date.parse(end) - Date.parse(start);
  return ms / (365.25 * 24 * 3600 * 1000);
}

/** Months of wage due on termination for economic reasons (Labour Law 14/2025). */
export function economicSeveranceMonths(years: number, date: ISODate, rules: CountryRulePack = EGYPT_RULES): number {
  const r = pick(rules.severance, date, 'severance');
  const first = Math.min(years, r.firstYears);
  const after = Math.max(years - r.firstYears, 0);
  return first * r.monthsPerYearFirst + after * r.monthsPerYearAfter;
}

/**
 * End-of-service settlement.
 *
 * Final month salary is taxed and insured like a normal month on the days worked.
 * Leave balance is paid at the daily wage. Severance is only due for economic
 * termination; other types depend on the contract and court decisions and are left
 * at zero here for HR to add manually.
 */
export function calculateSettlement(input: SettlementInput): SettlementResult {
  const rules = input.rules ?? EGYPT_RULES;
  const basis = { monthlyWage: input.monthlyWage, dailyDivisor: input.dailyDivisor ?? 30 };
  const day = dailyWage(basis);

  const finalSalary = round2(day * input.finalMonthDaysWorked);
  const monthly = calculateMonthlyPayroll({ date: input.lastDay, gross: finalSalary, insurableWage: finalSalary, rules });
  const leave = round2(day * input.unusedLeaveDays);

  const years = serviceYears(input.serviceStart, input.lastDay);
  const severanceMonths = input.terminationType === 'economic' ? economicSeveranceMonths(years, input.lastDay, rules) : 0;
  const severance = round2(severanceMonths * input.monthlyWage);

  const lines: SettlementLine[] = [
    { key: 'final_salary', amount: finalSalary },
    { key: 'leave_balance', amount: leave },
    { key: 'severance', amount: severance },
    { key: 'employee_insurance', amount: -monthly.employeeInsurance },
    { key: 'income_tax', amount: -monthly.incomeTax },
    { key: 'martyrs_fund', amount: -monthly.martyrsFund },
    { key: 'advances', amount: -round2(input.outstandingAdvances ?? 0) },
  ];
  const net = round2(lines.reduce((s, l) => s + l.amount, 0));
  // The partial month is usually below the minimum wage; that warning does not apply here.
  const warnings = monthly.warnings.filter((w) => w.code !== 'BELOW_MINIMUM_WAGE' && w.code !== 'INSURABLE_WAGE_RAISED_TO_MINIMUM');
  return { lines, serviceYears: years, severanceMonths, net, warnings };
}
