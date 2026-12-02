/** ISO date string, e.g. "2026-12-31". */
export type ISODate = string;

/** One value of a rule that applies from a given date until a newer entry replaces it. */
export interface Dated {
  /** First day this entry applies (inclusive). */
  from: ISODate;
  /** Where the number comes from (law, decree, authority statement). */
  source: string;
  /** True while the entry still needs legal / accounting review before launch. */
  needsReview?: boolean;
}

export interface MinimumWageRule extends Dated {
  /** Private-sector monthly minimum wage, EGP. */
  monthly: number;
}

export interface SocialInsuranceRule extends Dated {
  /** Lowest monthly insurable wage, EGP. */
  minInsurableWage: number;
  /** Highest monthly insurable wage, EGP. */
  maxInsurableWage: number;
  /** Employee share of the insurable wage (0.11 = 11%). */
  employeeRate: number;
  /** Employer share of the insurable wage (0.1875 = 18.75%). */
  employerRate: number;
}

export interface TaxBracket {
  /** Upper limit of the bracket on annual taxable income, EGP. `null` = no limit. */
  upTo: number | null;
  rate: number;
}

export interface IncomeTaxRule extends Dated {
  /** Annual personal exemption deducted before the brackets, EGP. */
  personalExemption: number;
  /** Progressive brackets on annual taxable income, lowest first. */
  brackets: TaxBracket[];
}

export interface MartyrsFundRule extends Dated {
  /** Share of the monthly gross salary (0.0005 = 5 per 10,000). */
  rate: number;
}

export interface OvertimeRule extends Dated {
  /** Premium on the hourly wage for daytime overtime (0.35 = +35%). */
  dayPremium: number;
  /** Premium on the hourly wage for night overtime (0.70 = +70%). */
  nightPremium: number;
  /** Premium for working on the weekly rest day or a public holiday (1.0 = +100%, i.e. double pay). */
  restDayPremium: number;
}

export interface AnnualRaiseRule extends Dated {
  /** Minimum periodic raise as a share of the insurable wage (0.03 = 3%). */
  minRateOfInsurableWage: number;
}

export interface AnnualLeaveRule extends Dated {
  firstYearDays: number;
  fromSecondYearDays: number;
  /** Days after `longServiceYears` of service (or from `seniorAge`). */
  longServiceDays: number;
  longServiceYears: number;
  seniorAge: number;
  disabilityDays: number;
  /** Extra days for hazardous work or remote areas. */
  hazardousExtraDays: number;
  /** Maximum years before an unused balance must be settled or paid. */
  settleBalanceEveryYears: number;
}

export interface SeveranceRule extends Dated {
  /** Months of wage per year of service for the first `firstYears` years. */
  monthsPerYearFirst: number;
  firstYears: number;
  /** Months of wage per year of service after that. */
  monthsPerYearAfter: number;
}

export interface CountryRulePack {
  country: 'EG';
  currency: 'EGP';
  minimumWage: MinimumWageRule[];
  socialInsurance: SocialInsuranceRule[];
  incomeTax: IncomeTaxRule[];
  martyrsFund: MartyrsFundRule[];
  overtime: OvertimeRule[];
  annualRaise: AnnualRaiseRule[];
  annualLeave: AnnualLeaveRule[];
  severance: SeveranceRule[];
}

export interface Warning {
  code: 'BELOW_MINIMUM_WAGE' | 'INSURABLE_WAGE_CAPPED' | 'INSURABLE_WAGE_RAISED_TO_MINIMUM' | 'RULE_NEEDS_REVIEW';
  message: string;
}
