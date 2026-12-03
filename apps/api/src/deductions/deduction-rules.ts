/**
 * Limits on what can be taken from a wage. Taken from the old Labour Law 12/2003 (arts. 43 and 61),
 * which Law 14/2025 is understood to keep; listed in docs/legal-review.md to confirm.
 */

/** A disciplinary deduction can't exceed this many days' wage in one month. */
export const PENALTY_MAX_DAYS_PER_MONTH = 5;

/** Loan instalments above this share of the monthly wage get a warning. */
export const LOAN_MAX_SHARE_OF_WAGE = 0.1;

export interface DeductionWarning {
  code: 'LOAN_OVER_10_PERCENT' | 'NOT_INVESTIGATED' | 'PENALTY_OVER_MONTH_LIMIT';
  message: string;
}

export function loanWarnings(installment: number, monthlyWage: number): DeductionWarning[] {
  if (monthlyWage > 0 && installment > monthlyWage * LOAN_MAX_SHARE_OF_WAGE) {
    return [
      {
        code: 'LOAN_OVER_10_PERCENT',
        message: `The instalment is more than ${LOAN_MAX_SHARE_OF_WAGE * 100}% of the monthly wage; the law limits what can be taken each month for a loan.`,
      },
    ];
  }
  return [];
}

/** daysThisMonth: all the employee's active penalties in the month, in days of wage, including this one. */
export function penaltyWarnings(investigated: boolean, daysThisMonth: number): DeductionWarning[] {
  const out: DeductionWarning[] = [];
  if (!investigated) out.push({ code: 'NOT_INVESTIGATED', message: 'The employee must be told in writing and heard before a penalty is applied.' });
  if (daysThisMonth > PENALTY_MAX_DAYS_PER_MONTH) {
    out.push({
      code: 'PENALTY_OVER_MONTH_LIMIT',
      message: `Penalties this month add up to more than ${PENALTY_MAX_DAYS_PER_MONTH} days' wage; payroll takes ${PENALTY_MAX_DAYS_PER_MONTH} days at most.`,
    });
  }
  return out;
}
