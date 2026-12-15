/**
 * Basma's plans (SDLC FR-20). Prices are EGP per active employee per month, before 14% VAT.
 * A change here is a price change for every company: update the marketing site too.
 */
export const PLAN_IDS = ['starter', 'basic', 'pro', 'enterprise'] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export type Cycle = 'monthly' | 'annual';

/** What a plan unlocks. Starter: attendance and leave only. */
export type Feature = 'payroll' | 'advanced_shifts';

export interface Plan {
  id: PlanId;
  nameAr: string;
  nameEn: string;
  /** EGP per active employee per month; null = by quote. */
  pricePerEmployee: number | null;
  /** Billed for at least this many employees. */
  minEmployees: number;
  /** Most active employees allowed; null = no limit. */
  maxEmployees: number | null;
  features: Feature[];
  highlightsAr: string[];
  highlightsEn: string[];
}

export const VAT_RATE = 0.14;
/** Annual billing: pay for 10 months, get 12. */
export const ANNUAL_MONTHS_BILLED = 10;
export const TRIAL_DAYS = 14;
export const TRIAL_PLAN: PlanId = 'pro';
/** Days after a missed payment before the account turns read-only. */
export const GRACE_DAYS = 7;
/** Tries to charge a saved card before waiting for the owner to pay. */
export const MAX_CHARGE_ATTEMPTS = 3;
export const RETRY_HOURS = 48;

export const PLANS: Record<PlanId, Plan> = {
  starter: {
    id: 'starter',
    nameAr: 'البداية',
    nameEn: 'Starter',
    pricePerEmployee: 0,
    minEmployees: 0,
    maxEmployees: 5,
    features: [],
    highlightsAr: ['حتى 5 موظفين مجانًا', 'الحضور والانصراف بالموبايل', 'الإجازات وأرصدتها', 'تطبيق الموظف'],
    highlightsEn: ['Free for up to 5 employees', 'Mobile attendance', 'Leave and balances', 'Employee app'],
  },
  basic: {
    id: 'basic',
    nameAr: 'الأساسية',
    nameEn: 'Basic',
    pricePerEmployee: 45,
    minEmployees: 10,
    maxEmployees: null,
    features: ['payroll'],
    highlightsAr: ['كل ما في البداية', 'الرواتب وقسيمة الراتب', 'التأمينات وضريبة كسب العمل', 'ملف التحويل البنكي', 'السلف والجزاءات'],
    highlightsEn: ['Everything in Starter', 'Payroll and payslips', 'Social insurance and income tax', 'Bank transfer file', 'Loans and penalties'],
  },
  pro: {
    id: 'pro',
    nameAr: 'الاحترافية',
    nameEn: 'Pro',
    pricePerEmployee: 75,
    minEmployees: 10,
    maxEmployees: null,
    features: ['payroll', 'advanced_shifts'],
    highlightsAr: ['كل ما في الأساسية', 'الورديات وجدول المناوبات', 'ملفات التأمينات والضرائب', 'التوظيف وطلبات الاحتياج', 'سجل التعديلات والتقارير'],
    highlightsEn: ['Everything in Basic', 'Shifts and rota', 'Insurance and tax files', 'Recruiting and requisitions', 'Audit log and reports'],
  },
  enterprise: {
    id: 'enterprise',
    nameAr: 'المؤسسات',
    nameEn: 'Enterprise',
    pricePerEmployee: null,
    minEmployees: 300,
    maxEmployees: null,
    features: ['payroll', 'advanced_shifts'],
    highlightsAr: ['من 300 موظف فأكثر', 'سعر حسب الاتفاق', 'دفع سنوي بتحويل بنكي', 'مدير حساب مخصص'],
    highlightsEn: ['300+ employees', 'Priced by quote', 'Annual bank transfer', 'A dedicated account manager'],
  },
};

export interface Quote {
  plan: PlanId;
  cycle: Cycle;
  employees: number;
  billedEmployees: number;
  unitPrice: number;
  months: number;
  subtotal: number;
  vat: number;
  total: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a period of a plan costs for this many active employees. */
export function quote(planId: PlanId, cycle: Cycle, employees: number): Quote {
  const plan = PLANS[planId];
  if (plan.pricePerEmployee === null) throw new Error(`The ${planId} plan is priced by quote.`);
  const billedEmployees = Math.max(employees, plan.minEmployees);
  const months = cycle === 'annual' ? ANNUAL_MONTHS_BILLED : 1;
  const subtotal = round2(billedEmployees * plan.pricePerEmployee * months);
  const vat = round2(subtotal * VAT_RATE);
  return { plan: planId, cycle, employees, billedEmployees, unitPrice: plan.pricePerEmployee, months, subtotal, vat, total: round2(subtotal + vat) };
}

export function hasFeature(planId: PlanId, feature: Feature): boolean {
  return PLANS[planId].features.includes(feature);
}

/** The day a period that starts on `start` (YYYY-MM-DD) ends: one month or one year later. */
export function periodEnd(start: string, cycle: Cycle): string {
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const months = cycle === 'annual' ? 12 : 1;
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
