import type { CountryRulePack } from '@basma/payroll-eg';

export type RuleKind = Exclude<keyof CountryRulePack, 'country' | 'currency'>;

export const RULE_KINDS: readonly RuleKind[] = [
  'minimumWage',
  'socialInsurance',
  'incomeTax',
  'martyrsFund',
  'overtime',
  'annualRaise',
  'annualLeave',
  'severance',
];
