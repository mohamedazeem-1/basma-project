import { EGYPT_RULES } from './rules/egypt.ts';
import { pick } from './rules/pick.ts';
import { round2 } from './money.ts';
import type { CountryRulePack, ISODate } from './types.ts';

export interface WageBasis {
  monthlyWage: number;
  /** Company setting: monthly wage ÷ divisor = daily wage. Usually 30. */
  dailyDivisor?: number;
  /** Working hours in a normal day. Usually 8. */
  hoursPerDay?: number;
}

export function dailyWage({ monthlyWage, dailyDivisor = 30 }: WageBasis): number {
  return monthlyWage / dailyDivisor;
}

export function hourlyWage(basis: WageBasis): number {
  return dailyWage(basis) / (basis.hoursPerDay ?? 8);
}

export type OvertimeKind = 'day' | 'night' | 'restDay';

/** Overtime pay for `hours` of the given kind: hours × hourly wage × (1 + premium). */
export function overtimePay(
  hours: number,
  kind: OvertimeKind,
  basis: WageBasis,
  date: ISODate,
  rules: CountryRulePack = EGYPT_RULES,
): number {
  const r = pick(rules.overtime, date, 'overtime');
  const premium = kind === 'day' ? r.dayPremium : kind === 'night' ? r.nightPremium : r.restDayPremium;
  return round2(hours * hourlyWage(basis) * (1 + premium));
}

/** Minimum periodic (annual) raise on the insurable wage. */
export function minimumAnnualRaise(insurableWage: number, date: ISODate, rules: CountryRulePack = EGYPT_RULES): number {
  return round2(insurableWage * pick(rules.annualRaise, date, 'annual raise').minRateOfInsurableWage);
}

export interface LeaveEntitlementInput {
  date: ISODate;
  /** Completed years of service (0 during the first year). */
  completedYears: number;
  age?: number;
  hasDisability?: boolean;
  /** Hazardous work or a remote area. */
  hazardous?: boolean;
}

/** Annual paid leave days for the coming year of service. */
export function annualLeaveDays(input: LeaveEntitlementInput, rules: CountryRulePack = EGYPT_RULES): number {
  const r = pick(rules.annualLeave, input.date, 'annual leave');
  let days: number;
  if (input.hasDisability) days = r.disabilityDays;
  else if (input.completedYears >= r.longServiceYears || (input.age ?? 0) >= r.seniorAge) days = r.longServiceDays;
  else if (input.completedYears >= 1) days = r.fromSecondYearDays;
  else days = r.firstYearDays;
  if (input.hazardous) days += r.hazardousExtraDays;
  return days;
}
