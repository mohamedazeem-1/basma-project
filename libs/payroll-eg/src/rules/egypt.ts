import type { CountryRulePack } from '../types.ts';

/**
 * Egypt rule pack.
 *
 * Each list holds dated entries; the engine always uses the newest entry whose `from`
 * date is on or before the payroll date. To apply a new decree, ADD an entry with its
 * start date. Never edit an old entry: past payrolls must stay reproducible.
 *
 * Figures collected in December 2026. Entries marked `needsReview` must be confirmed by
 * a labour lawyer / payroll accountant before launch.
 */
export const EGYPT_RULES: CountryRulePack = {
  country: 'EG',
  currency: 'EGP',

  minimumWage: [
    { from: '2025-03-01', monthly: 7000, source: 'National Wages Council — private sector minimum wage from March 2025' },
    { from: '2027-01-01', monthly: 8500, source: 'National Wages Council decision (Nov 2026) — applies from January 2027 salaries' },
  ],

  socialInsurance: [
    {
      from: '2026-01-01',
      minInsurableWage: 2700,
      maxInsurableWage: 16700,
      employeeRate: 0.11,
      employerRate: 0.1875,
      source: 'Social Insurance Law 148/2019; NOSI announcement of 30 Nov 2025 (limits from 1 Jan 2026)',
    },
  ],

  incomeTax: [
    {
      from: '2024-01-01',
      personalExemption: 20000,
      brackets: [
        { upTo: 40000, rate: 0 },
        { upTo: 55000, rate: 0.1 },
        { upTo: 70000, rate: 0.15 },
        { upTo: 200000, rate: 0.2 },
        { upTo: 400000, rate: 0.225 },
        { upTo: 1200000, rate: 0.25 },
        { upTo: null, rate: 0.275 },
      ],
      source: 'Income Tax Law 91/2005 as amended',
      // The start date and the rules that remove lower brackets for high incomes still need confirming.
      needsReview: true,
    },
  ],

  martyrsFund: [
    { from: '2021-03-01', rate: 0.0005, source: 'Law 4/2021 — 5 per 10,000 of monthly salary' },
  ],

  overtime: [
    {
      from: '2025-09-01',
      dayPremium: 0.35,
      nightPremium: 0.7,
      restDayPremium: 1.0,
      source: 'Labour Law 14/2025, art. 121',
      // Some press reports quote 25% for daytime overtime.
      needsReview: true,
    },
  ],

  annualRaise: [
    { from: '2025-09-01', minRateOfInsurableWage: 0.03, source: 'Labour Law 14/2025 — periodic raise ≥ 3% of the insurable wage' },
  ],

  annualLeave: [
    {
      from: '2025-09-01',
      firstYearDays: 15,
      fromSecondYearDays: 21,
      longServiceDays: 30,
      longServiceYears: 10,
      seniorAge: 50,
      disabilityDays: 45,
      hazardousExtraDays: 7,
      settleBalanceEveryYears: 3,
      source: 'Labour Law 14/2025',
      // The age condition for 30 days needs confirming against the law text.
      needsReview: true,
    },
  ],

  severance: [
    {
      from: '2025-09-01',
      monthsPerYearFirst: 1,
      firstYears: 5,
      monthsPerYearAfter: 1.5,
      source: 'Labour Law 14/2025, art. 241 — termination for economic reasons',
    },
  ],
};
