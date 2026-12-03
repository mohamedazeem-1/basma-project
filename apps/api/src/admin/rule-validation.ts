import { BadRequestException } from '@nestjs/common';
import type { RuleKind } from '../rules/rule-kinds.js';

/** [min, max, whole number] for each numeric field of a rule kind. */
type FieldSpec = readonly [min: number, max: number, integer?: boolean];

const NUMERIC_FIELDS: Record<Exclude<RuleKind, 'incomeTax'>, Record<string, FieldSpec>> = {
  minimumWage: { monthly: [1, 1_000_000] },
  socialInsurance: {
    minInsurableWage: [1, 1_000_000],
    maxInsurableWage: [1, 10_000_000],
    employeeRate: [0, 0.5],
    employerRate: [0, 0.5],
  },
  martyrsFund: { rate: [0, 0.01] },
  overtime: { dayPremium: [0, 3], nightPremium: [0, 3], restDayPremium: [0, 3] },
  annualRaise: { minRateOfInsurableWage: [0, 1] },
  annualLeave: {
    firstYearDays: [0, 90, true],
    fromSecondYearDays: [0, 90, true],
    longServiceDays: [0, 90, true],
    longServiceYears: [0, 60, true],
    seniorAge: [18, 80, true],
    disabilityDays: [0, 120, true],
    hazardousExtraDays: [0, 60, true],
    settleBalanceEveryYears: [1, 10, true],
  },
  severance: { monthsPerYearFirst: [0, 12], firstYears: [0, 60, true], monthsPerYearAfter: [0, 12] },
};

function num(kind: string, field: string, v: unknown, [min, max, integer]: FieldSpec): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new BadRequestException(`${kind}.${field} must be a number.`);
  if (v < min || v > max) throw new BadRequestException(`${kind}.${field} must be between ${min} and ${max}.`);
  if (integer && !Number.isInteger(v)) throw new BadRequestException(`${kind}.${field} must be a whole number.`);
  return v;
}

/**
 * Checks the figures of one rule entry (everything except from / source / needsReview) and
 * returns them with no extra fields. A typo here would reach every company's payroll, so
 * the ranges are deliberately tight.
 */
export function validateRuleData(kind: RuleKind, data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new BadRequestException('data must be an object.');
  const d = data as Record<string, unknown>;

  if (kind === 'incomeTax') {
    const extra = Object.keys(d).filter((k) => k !== 'personalExemption' && k !== 'brackets');
    if (extra.length) throw new BadRequestException(`Unknown fields: ${extra.join(', ')}.`);
    const personalExemption = num(kind, 'personalExemption', d['personalExemption'], [0, 10_000_000]);
    const raw = d['brackets'];
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) throw new BadRequestException('incomeTax.brackets must list 1 to 20 brackets.');
    let last = 0;
    const brackets = raw.map((b: unknown, i: number) => {
      const x = (b ?? {}) as Record<string, unknown>;
      const isLast = i === raw.length - 1;
      const rate = num(kind, `brackets[${i}].rate`, x['rate'], [0, 0.9]);
      if (isLast) {
        if (x['upTo'] !== null) throw new BadRequestException('The last tax bracket must have no upper limit (upTo: null).');
        return { upTo: null, rate };
      }
      const upTo = num(kind, `brackets[${i}].upTo`, x['upTo'], [1, 1_000_000_000]);
      if (upTo <= last) throw new BadRequestException('Tax brackets must go up in order.');
      last = upTo;
      return { upTo, rate };
    });
    return { personalExemption, brackets };
  }

  const spec = NUMERIC_FIELDS[kind];
  if (!spec) throw new BadRequestException(`Unknown rule kind ${kind}.`);
  const extra = Object.keys(d).filter((k) => !(k in spec));
  if (extra.length) throw new BadRequestException(`Unknown fields: ${extra.join(', ')}.`);
  const out: Record<string, unknown> = {};
  for (const [field, s] of Object.entries(spec)) out[field] = num(kind, field, d[field], s);

  if (kind === 'socialInsurance' && (out['maxInsurableWage'] as number) <= (out['minInsurableWage'] as number)) {
    throw new BadRequestException('The highest insurable wage must be above the lowest.');
  }
  return out;
}
