import { EGYPT_RULES } from './rules/egypt.ts';
import { pick } from './rules/pick.ts';
import { clamp, round2 } from './money.ts';
import type { CountryRulePack, IncomeTaxRule, ISODate, Warning } from './types.ts';

export interface PayrollInput {
  /** Payroll date (any day in the month being paid). */
  date: ISODate;
  /** Monthly gross salary subject to tax, EGP (basic + taxable allowances + overtime …). */
  gross: number;
  /**
   * Actual wage the employee is insured on, before the legal min/max are applied.
   * Defaults to `gross`. Law 148/2019 requires insuring the actual wage.
   */
  insurableWage?: number;
  /** Other deductions after tax (advances, penalties), EGP. */
  otherDeductions?: number;
  /** Rule pack to use. Defaults to Egypt. */
  rules?: CountryRulePack;
}

export interface PayrollResult {
  gross: number;
  /** Insurable wage after applying the legal limits. */
  insurableWage: number;
  employeeInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  otherDeductions: number;
  totalDeductions: number;
  net: number;
  /** Gross + employer insurance. */
  costToCompany: number;
  warnings: Warning[];
}

/** Annual salary tax on annual taxable income (after the personal exemption). */
export function annualIncomeTax(annualTaxable: number, rule: IncomeTaxRule): number {
  let tax = 0;
  let lower = 0;
  for (const b of rule.brackets) {
    const upper = b.upTo ?? Infinity;
    if (annualTaxable > lower) tax += (Math.min(annualTaxable, upper) - lower) * b.rate;
    lower = upper;
    if (annualTaxable <= upper) break;
  }
  return tax;
}

/**
 * Monthly payroll for one employee.
 *
 * Tax method: the month is annualised — (gross − employee insurance) × 12 − personal
 * exemption — taxed on the annual brackets, then divided by 12. This matches the
 * standard monthly withholding. Year-to-date (cumulative) correction for salaries that
 * change during the year is handled by the payroll run, not here.
 */
export function calculateMonthlyPayroll(input: PayrollInput): PayrollResult {
  const rules = input.rules ?? EGYPT_RULES;
  const warnings: Warning[] = [];

  const si = pick(rules.socialInsurance, input.date, 'social insurance');
  const taxRule = pick(rules.incomeTax, input.date, 'income tax');
  const martyrs = pick(rules.martyrsFund, input.date, 'Martyrs Fund');
  const minWage = pick(rules.minimumWage, input.date, 'minimum wage');

  if (input.gross < minWage.monthly) {
    warnings.push({
      code: 'BELOW_MINIMUM_WAGE',
      message: `Gross ${input.gross} is below the minimum wage of ${minWage.monthly} EGP that applies from ${minWage.from}.`,
    });
  }

  const actualInsurable = input.insurableWage ?? input.gross;
  const insurableWage = clamp(actualInsurable, si.minInsurableWage, si.maxInsurableWage);
  if (actualInsurable > si.maxInsurableWage) {
    warnings.push({ code: 'INSURABLE_WAGE_CAPPED', message: `Insurable wage capped at ${si.maxInsurableWage} EGP.` });
  } else if (actualInsurable < si.minInsurableWage) {
    warnings.push({ code: 'INSURABLE_WAGE_RAISED_TO_MINIMUM', message: `Insurable wage raised to the minimum of ${si.minInsurableWage} EGP.` });
  }
  for (const r of [si, taxRule, martyrs, minWage]) {
    if (r.needsReview) warnings.push({ code: 'RULE_NEEDS_REVIEW', message: `Rule from ${r.from} (${r.source}) still needs legal review.` });
  }

  const employeeInsurance = round2(insurableWage * si.employeeRate);
  const employerInsurance = round2(insurableWage * si.employerRate);

  const annualTaxable = Math.max(0, (input.gross - employeeInsurance) * 12 - taxRule.personalExemption);
  const incomeTax = round2(annualIncomeTax(annualTaxable, taxRule) / 12);
  const martyrsFund = round2(input.gross * martyrs.rate);
  const otherDeductions = round2(input.otherDeductions ?? 0);

  const totalDeductions = round2(employeeInsurance + incomeTax + martyrsFund + otherDeductions);
  return {
    gross: round2(input.gross),
    insurableWage,
    employeeInsurance,
    employerInsurance,
    incomeTax,
    martyrsFund,
    otherDeductions,
    totalDeductions,
    net: round2(input.gross - totalDeductions),
    costToCompany: round2(input.gross + employerInsurance),
    warnings,
  };
}
