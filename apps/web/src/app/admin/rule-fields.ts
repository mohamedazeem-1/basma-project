/** How each rule kind is labelled, edited and summarised in the admin panel. */

export type RuleKind = 'minimumWage' | 'socialInsurance' | 'incomeTax' | 'martyrsFund' | 'overtime' | 'annualRaise' | 'annualLeave' | 'severance';
export type RuleStatus = 'in_force' | 'scheduled' | 'superseded';

export interface AdminRuleEntry {
  kind: RuleKind;
  from: string;
  data: Record<string, unknown>;
  source: string;
  needsReview: boolean;
  status: RuleStatus;
}

export interface RuleChange {
  id: string;
  kind: RuleKind;
  from: string;
  action: 'add' | 'remove' | 'review';
  data: Record<string, unknown> | null;
  source: string | null;
  note: string | null;
  by: string | null;
  at: string;
}

export interface RulePackView {
  country: string;
  today: string;
  entries: AdminRuleEntry[];
  changes: RuleChange[];
}

interface Figures {
  net: number;
  incomeTax: number;
  employeeInsurance: number;
  costToCompany: number;
}

export interface RulePreview {
  checked: number;
  retroactive: boolean;
  cases: { gross: number; before: Figures; after: Figures }[];
}

export interface AdminCompany {
  id: string;
  name: string;
  nameEn: string | null;
  slug: string | null;
  createdAt: string;
  employees: number;
  users: number;
  lastPayroll: string | null;
  openJobs: number;
}

/** 'egp' amounts, 'pct' shares shown as percentages (0.11 ↔ 11), 'int' whole numbers. */
export type FieldUnit = 'egp' | 'pct' | 'int' | 'num';

export interface FieldDef {
  key: string;
  ar: string;
  en: string;
  unit: FieldUnit;
}

export interface KindDef {
  ar: string;
  en: string;
  fields: FieldDef[];
}

export const KINDS: Record<RuleKind, KindDef> = {
  minimumWage: { ar: 'الحد الأدنى للأجور (خاص)', en: 'Minimum wage (private sector)', fields: [{ key: 'monthly', ar: 'شهريًا', en: 'Monthly', unit: 'egp' }] },
  socialInsurance: {
    ar: 'التأمينات الاجتماعية',
    en: 'Social insurance',
    fields: [
      { key: 'minInsurableWage', ar: 'أقل أجر اشتراك', en: 'Lowest insurable wage', unit: 'egp' },
      { key: 'maxInsurableWage', ar: 'أعلى أجر اشتراك', en: 'Highest insurable wage', unit: 'egp' },
      { key: 'employeeRate', ar: 'حصة الموظف', en: 'Employee share', unit: 'pct' },
      { key: 'employerRate', ar: 'حصة الشركة', en: 'Employer share', unit: 'pct' },
    ],
  },
  incomeTax: {
    ar: 'شرائح ضريبة كسب العمل (سنوي)',
    en: 'Salary tax brackets (annual)',
    fields: [{ key: 'personalExemption', ar: 'الإعفاء الشخصي (سنوي)', en: 'Personal exemption (annual)', unit: 'egp' }],
  },
  martyrsFund: { ar: 'صندوق الشهداء', en: 'Martyrs Fund', fields: [{ key: 'rate', ar: 'النسبة من الإجمالي', en: 'Share of gross', unit: 'pct' }] },
  overtime: {
    ar: 'العمل الإضافي',
    en: 'Overtime',
    fields: [
      { key: 'dayPremium', ar: 'نهاري', en: 'Day', unit: 'pct' },
      { key: 'nightPremium', ar: 'ليلي', en: 'Night', unit: 'pct' },
      { key: 'restDayPremium', ar: 'يوم الراحة / الإجازة الرسمية', en: 'Rest day / public holiday', unit: 'pct' },
    ],
  },
  annualRaise: {
    ar: 'العلاوة الدورية',
    en: 'Periodic raise',
    fields: [{ key: 'minRateOfInsurableWage', ar: 'أقل نسبة من الأجر التأميني', en: 'Minimum share of insurable wage', unit: 'pct' }],
  },
  annualLeave: {
    ar: 'الإجازة السنوية',
    en: 'Annual leave',
    fields: [
      { key: 'firstYearDays', ar: 'أول سنة (يوم)', en: 'First year (days)', unit: 'int' },
      { key: 'fromSecondYearDays', ar: 'من السنة الثانية (يوم)', en: 'From the second year (days)', unit: 'int' },
      { key: 'longServiceDays', ar: 'خدمة طويلة أو سن كبيرة (يوم)', en: 'Long service or senior age (days)', unit: 'int' },
      { key: 'longServiceYears', ar: 'سنوات الخدمة الطويلة', en: 'Long service from (years)', unit: 'int' },
      { key: 'seniorAge', ar: 'من سن', en: 'Senior from age', unit: 'int' },
      { key: 'disabilityDays', ar: 'ذوي الإعاقة (يوم)', en: 'Disability (days)', unit: 'int' },
      { key: 'hazardousExtraDays', ar: 'زيادة الأعمال الخطرة (يوم)', en: 'Hazardous work extra (days)', unit: 'int' },
      { key: 'settleBalanceEveryYears', ar: 'تسوية الرصيد كل (سنة)', en: 'Settle the balance every (years)', unit: 'int' },
    ],
  },
  severance: {
    ar: 'مكافأة نهاية الخدمة',
    en: 'Severance',
    fields: [
      { key: 'monthsPerYearFirst', ar: 'أشهر عن كل سنة (الفترة الأولى)', en: 'Months per year (first period)', unit: 'num' },
      { key: 'firstYears', ar: 'الفترة الأولى (سنوات)', en: 'First period (years)', unit: 'int' },
      { key: 'monthsPerYearAfter', ar: 'أشهر عن كل سنة بعدها', en: 'Months per year after', unit: 'num' },
    ],
  },
};

export const KIND_ORDER: RuleKind[] = ['minimumWage', 'socialInsurance', 'incomeTax', 'martyrsFund', 'overtime', 'annualRaise', 'annualLeave', 'severance'];

/** 0.1875 → 18.75 without floating-point noise. */
export function toPct(v: unknown): number {
  return Math.round(Number(v) * 100 * 1e6) / 1e6;
}

/** 18.75 → 0.1875 without floating-point noise. */
export function fromPct(v: number): number {
  return Math.round((v / 100) * 1e10) / 1e10;
}

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
export const fmt = (n: unknown): string => nf.format(Number(n));
const pct = (v: unknown) => `${fmt(toPct(v))}%`;
/** Keeps a run of numbers and symbols left-to-right inside Arabic text ("2,700 – 16,700" would flip). */
export const ltr = (s: string) => `\u2066${s}\u2069`;

/** A one-line summary of an entry's figures. */
export function summary(kind: RuleKind, d: Record<string, unknown>, ar: boolean): string {
  const egp = ar ? 'ج' : 'EGP';
  switch (kind) {
    case 'minimumWage':
      return `${fmt(d['monthly'])} ${egp}`;
    case 'socialInsurance':
      return `${ltr(`${fmt(d['minInsurableWage'])} – ${fmt(d['maxInsurableWage'])}`)} ${egp} · ${ltr(`${pct(d['employeeRate'])} / ${pct(d['employerRate'])}`)}`;
    case 'incomeTax': {
      const n = Array.isArray(d['brackets']) ? d['brackets'].length : 0;
      return ar ? `إعفاء ${fmt(d['personalExemption'])} ج · ${n} شرائح` : `Exemption ${fmt(d['personalExemption'])} EGP · ${n} brackets`;
    }
    case 'martyrsFund':
      return pct(d['rate']);
    case 'overtime':
      return ltr(`+${pct(d['dayPremium'])} / +${pct(d['nightPremium'])} / +${pct(d['restDayPremium'])}`);
    case 'annualRaise':
      return ar ? `${pct(d['minRateOfInsurableWage'])} من الأجر التأميني` : `${pct(d['minRateOfInsurableWage'])} of insurable wage`;
    case 'annualLeave':
      return ar
        ? `${ltr(`${d['firstYearDays']} / ${d['fromSecondYearDays']} / ${d['longServiceDays']}`)} يوم`
        : `${d['firstYearDays']} / ${d['fromSecondYearDays']} / ${d['longServiceDays']} days`;
    case 'severance':
      return ar
        ? `${fmt(d['monthsPerYearFirst'])} شهر/سنة لأول ${d['firstYears']} سنوات، بعدها ${fmt(d['monthsPerYearAfter'])}`
        : `${fmt(d['monthsPerYearFirst'])} mo/yr for ${d['firstYears']} yrs, then ${fmt(d['monthsPerYearAfter'])}`;
  }
}

/** Splits a summary into plain text and the left-to-right runs marked by `ltr()`, for <span dir="ltr">. */
export function parts(s: string): { text: string; ltr: boolean }[] {
  const out: { text: string; ltr: boolean }[] = [];
  for (const [i, chunk] of s.split(/[⁦⁩]/).entries()) if (chunk) out.push({ text: chunk, ltr: i % 2 === 1 });
  return out;
}
