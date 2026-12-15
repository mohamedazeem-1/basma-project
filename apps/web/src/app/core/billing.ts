import { Injectable, computed, inject, resource } from '@angular/core';
import { Api } from './api';
import { Auth } from './auth';

export type PlanId = 'starter' | 'basic' | 'pro' | 'enterprise';
export type Cycle = 'monthly' | 'annual';
export type SubStatus = 'trialing' | 'active' | 'past_due' | 'read_only';

export interface Plan {
  id: PlanId;
  nameAr: string;
  nameEn: string;
  pricePerEmployee: number | null;
  minEmployees: number;
  maxEmployees: number | null;
  highlightsAr: string[];
  highlightsEn: string[];
}

export interface PlansInfo {
  currency: 'EGP';
  vatRate: number;
  annualMonthsBilled: number;
  trialDays: number;
  trialPlan: PlanId;
  plans: Plan[];
}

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

export interface Invoice {
  id: string;
  number: string;
  plan: PlanId;
  cycle: Cycle;
  periodStart: string;
  periodEnd: string;
  employees: number;
  billedEmployees: number;
  unitPrice: number;
  subtotal: number;
  vat: number;
  total: number;
  status: 'open' | 'paid' | 'void';
  kind: 'new' | 'renewal';
  method: string | null;
  paidAt: string | null;
  etaStatus: string;
  createdAt: string;
}

export interface BankDetails {
  bankName: string;
  accountName: string;
  iban: string;
  instapay: string | null;
}

export interface BillingStatus {
  plan: PlanId;
  planNameAr: string;
  planNameEn: string;
  cycle: Cycle;
  status: SubStatus;
  readOnly: boolean;
  /** False while payments are not open yet: everything is free. */
  paymentsOpen: boolean;
  trialEndsAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  graceEndsAt: string | null;
  activeEmployees: number;
  maxEmployees: number | null;
  card: { masked: string; brand: string | null } | null;
  failedAttempts: number;
  openInvoice: Invoice | null;
  quotes: Record<'basic' | 'pro', Record<Cycle, Quote>>;
  bankTransfer: BankDetails | null;
}

export interface PrintableInvoice extends Invoice {
  customer: { name: string; nameEn: string | null; taxCardNumber: string | null; commercialRegister: string | null };
  seller: { name: string; taxNumber: string | null; address: string | null };
  vatRate: number;
}

export const METHOD_LABELS: Record<string, [string, string]> = {
  card: ['بطاقة', 'Card'],
  wallet: ['محفظة موبايل', 'Mobile wallet'],
  kiosk: ['فوري / كشك', 'Fawry / kiosk'],
  bank_transfer: ['تحويل بنكي / إنستاباي', 'Bank transfer / InstaPay'],
  saved_card: ['البطاقة المحفوظة', 'Saved card'],
  manual: ['تأكيد يدوي', 'Confirmed by hand'],
};

/** The company's subscription, shared by the shell's banner and the billing page. */
@Injectable({ providedIn: 'root' })
export class Billing {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);

  readonly status = resource({
    params: () => this.auth.user()?.id,
    loader: ({ params }) => (params ? this.api.get<BillingStatus>('/billing/subscription') : Promise.resolve(undefined)),
  });

  /** Whole days left in the trial (null when not trialing). */
  readonly trialDaysLeft = computed(() => {
    const s = this.status.value();
    if (s?.status !== 'trialing' || !s.trialEndsAt) return null;
    return Math.max(0, Math.ceil((new Date(s.trialEndsAt).getTime() - Date.now()) / 86_400_000));
  });

  reload(): void {
    this.status.reload();
  }
}
