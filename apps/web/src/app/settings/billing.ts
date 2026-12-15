import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Billing, METHOD_LABELS, type BankDetails, type Cycle, type Invoice, type PlansInfo } from '../core/billing';
import { Site } from '../core/site';
import { DatePipe, EgpPipe, I18n, TPipe } from '../core/i18n';

type Method = 'card' | 'wallet' | 'kiosk' | 'bank_transfer';

/** Subscription and billing (SDLC FR-20/21/22): plan, payment, saved card and invoices. */
@Component({
  selector: 'app-billing',
  imports: [TPipe, DatePipe, EgpPipe, RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <h1 class="h1">{{ 'الاشتراك والفواتير' | t: 'Subscription and billing' }}</h1>
          <p class="muted">{{ 'السعر للموظف النشط في الشهر، بدون 14% ضريبة قيمة مضافة.' | t: 'Prices are per active employee per month, before 14% VAT.' }}</p>
        </div>
      </header>

      @if (payment() === 'success') {
        <div class="alert success" role="status">{{ 'وصلنا الدفع، شكرًا! قد يستغرق تحديث الفاتورة دقيقة.' | t: 'Payment received, thank you! The invoice may take a minute to update.' }}</div>
      } @else if (payment() === 'failed') {
        <div class="alert danger" role="alert">{{ 'لم يتم الدفع. حاول مرة أخرى أو بطريقة أخرى.' | t: 'The payment did not go through. Try again or use another method.' }}</div>
      }
      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }

      @if (billing.status.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      } @else if (!billing.status.hasValue()) {
        <div class="skeleton" style="height: 180px"></div>
      } @else if (!billing.status.value()!.paymentsOpen) {
        <section class="card">
          <h2 class="h2">{{ 'بصمة مجانية حاليًا' | t: 'Basma is free for now' }}</h2>
          <p>{{ 'نحن في فترة الإطلاق: كل المميزات متاحة لشركتك بدون حد لعدد الموظفين، ولا تحتاج إلى فعل أي شيء.' | t: 'This is the launch period: every feature is open to your company with no employee limit, and there is nothing for you to do.' }}</p>
          <p class="muted">{{ 'عند تفعيل الاشتراكات ستحصل على 14 يومًا كاملة لتختار باقة من هنا.' | t: 'When subscriptions open you will have a full 14 days to choose a plan here.' }}</p>
        </section>
      } @else {
        @let s = billing.status.value()!;
        <section class="card current">
          <div class="cur-main">
            <span class="caption">{{ 'باقتك الحالية' | t: 'Your plan' }}</span>
            <div class="plan-name">
              {{ i18n.t(s.planNameAr, s.planNameEn) }}
              <span class="badge" [class]="statusTone(s.status)">{{ statusLabel(s.status) }}</span>
            </div>
            @switch (s.status) {
              @case ('trialing') {
                <p>{{ 'تجربة مجانية' | t: 'Free trial' }} · {{ i18n.t('متبقٍ ' + (billing.trialDaysLeft() ?? 0) + ' يوم', (billing.trialDaysLeft() ?? 0) + ' days left') }} ({{ s.trialEndsAt | d }})</p>
              }
              @case ('active') {
                @if (s.periodEnd) {
                  <p>{{ 'التجديد القادم' | t: 'Next renewal' }}: {{ s.periodEnd | d }} · {{ (s.cycle === 'annual' ? 'سنوي' : 'شهري') | t: (s.cycle === 'annual' ? 'Annual' : 'Monthly') }}</p>
                } @else {
                  <p>{{ 'مجانية حتى 5 موظفين.' | t: 'Free for up to 5 employees.' }}</p>
                }
              }
              @case ('past_due') {
                <p class="warn">{{ 'توجد فاتورة بانتظار الدفع. سيصبح الحساب للقراءة فقط يوم' | t: 'A payment is due. The account becomes read-only on' }} {{ s.graceEndsAt | d }}.</p>
              }
              @case ('read_only') {
                <p class="warn">{{ 'الحساب للقراءة فقط حتى يصل الدفع. كل بياناتك محفوظة.' | t: 'The account is read-only until payment arrives. All your data is kept.' }}</p>
              }
            }
          </div>
          <div class="cur-side">
            <div class="pair"><span>{{ 'موظفون نشطون' | t: 'Active employees' }}</span><b>{{ s.activeEmployees }}{{ s.maxEmployees ? ' / ' + s.maxEmployees : '' }}</b></div>
            <div class="pair">
              <span>{{ 'التجديد التلقائي' | t: 'Automatic renewal' }}</span>
              @if (s.card) {
                <b class="ltr">{{ s.card.brand }} {{ s.card.masked }}</b>
              } @else {
                <b class="muted">{{ 'لا توجد بطاقة محفوظة' | t: 'No saved card' }}</b>
              }
            </div>
            @if (s.card && isOwner()) {
              <button type="button" class="btn sm" (click)="removeCard()" [disabled]="busy()">{{ 'حذف البطاقة' | t: 'Remove card' }}</button>
            }
          </div>
        </section>

        @if (s.openInvoice; as inv) {
          <section class="card due">
            <div>
              <h2 class="h3">{{ 'فاتورة بانتظار الدفع' | t: 'Invoice waiting for payment' }} · <span class="ltr">{{ inv.number }}</span></h2>
              <p class="muted">{{ planName(inv.plan) }} · {{ inv.periodStart | d }} → {{ inv.periodEnd | d }} · <b>{{ inv.total | egp }}</b></p>
              @if (inv.method === 'bank_transfer') {
                <ng-container *ngTemplateOutlet="bank; context: { $implicit: s.bankTransfer, inv }" />
              }
            </div>
            <div class="pay-row">
              @for (m of payMethods; track m) {
                <button type="button" class="btn" [class.primary]="m === 'card'" (click)="pay(inv, m)" [disabled]="busy()">{{ i18n.t(methodLabel(m)[0], methodLabel(m)[1]) }}</button>
              }
            </div>
          </section>
        }

        @if (isOwner()) {
          <section class="card">
            <div class="card-head">
              <h2 class="h2">{{ 'اختر باقة' | t: 'Choose a plan' }}</h2>
              <div class="chips" role="group" [attr.aria-label]="'مدة الدفع' | t: 'Billing cycle'">
                <button type="button" class="chip" [attr.aria-pressed]="cycle() === 'monthly'" (click)="cycle.set('monthly')">{{ 'شهري' | t: 'Monthly' }}</button>
                <button type="button" class="chip" [attr.aria-pressed]="cycle() === 'annual'" (click)="cycle.set('annual')">{{ 'سنوي · شهرين هدية' | t: 'Annual · 2 months free' }}</button>
              </div>
            </div>
            <div class="plans">
              @for (p of plans.value()?.plans ?? []; track p.id) {
                <div class="plan" [class.current-plan]="p.id === s.plan && s.status !== 'trialing'" [class.picked]="picked() === p.id">
                  <h3 class="h3">{{ i18n.t(p.nameAr, p.nameEn) }}</h3>
                  @if (p.pricePerEmployee === null) {
                    <div class="price">{{ 'بالاتفاق' | t: 'By quote' }}</div>
                  } @else if (p.pricePerEmployee === 0) {
                    <div class="price">{{ 'مجانًا' | t: 'Free' }}</div>
                  } @else {
                    <div class="price">{{ p.pricePerEmployee }} <small>{{ 'ج.م / موظف / شهر' | t: 'EGP / employee / month' }}</small></div>
                    @let q = quoteFor(p.id);
                    @if (q) {
                      <div class="muted small">
                        {{ i18n.t('لـ ' + q.billedEmployees + ' موظف', 'For ' + q.billedEmployees + ' employees') }}:
                        <b>{{ q.total | egp }}</b> {{ (cycle() === 'annual' ? 'في السنة شامل الضريبة' : 'في الشهر شامل الضريبة') | t: (cycle() === 'annual' ? 'a year incl. VAT' : 'a month incl. VAT') }}
                      </div>
                      @if (p.minEmployees > s.activeEmployees) {
                        <div class="muted small">{{ i18n.t('الحد الأدنى ' + p.minEmployees + ' موظفين', 'Minimum ' + p.minEmployees + ' employees') }}</div>
                      }
                    }
                  }
                  <ul>
                    @for (h of i18n.lang() === 'ar' ? p.highlightsAr : p.highlightsEn; track h) {
                      <li>{{ h }}</li>
                    }
                  </ul>
                  @if (p.id === 'enterprise') {
                    @if (site.contactEmail(); as email) {
                      <a class="btn" [href]="'mailto:' + email">{{ 'تواصل معنا' | t: 'Contact us' }}</a>
                    }
                  } @else if (p.id === 'starter') {
                    <button type="button" class="btn" (click)="choose('starter')" [disabled]="busy() || (s.plan === 'starter' && s.status === 'active') || s.activeEmployees > (p.maxEmployees ?? 0)">
                      {{ (s.plan === 'starter' && s.status === 'active' ? 'باقتك الحالية' : 'الانتقال إلى المجانية') | t: (s.plan === 'starter' && s.status === 'active' ? 'Current plan' : 'Switch to free') }}
                    </button>
                  } @else {
                    <button type="button" class="btn" [class.primary]="p.id === 'pro'" (click)="picked.set(p.id)" [disabled]="busy()">{{ 'اختر' | t: 'Choose' }}</button>
                  }
                </div>
              }
            </div>

            @if (picked(); as pid) {
              <div class="checkout">
                <h3 class="h3">{{ 'كيف ستدفع؟' | t: 'How will you pay?' }}</h3>
                <div class="chips">
                  @for (m of methods(); track m) {
                    <button type="button" class="chip" [attr.aria-pressed]="method() === m" (click)="method.set(m)">{{ i18n.t(methodLabel(m)[0], methodLabel(m)[1]) }}</button>
                  }
                </div>
                @if (method() === 'card') {
                  <p class="muted small">{{ 'اختر «احفظ البطاقة» في صفحة الدفع ليصبح التجديد تلقائيًا.' | t: 'Tick “save card” on the payment page for automatic renewal.' }}</p>
                } @else if (method() === 'kiosk') {
                  <p class="muted small">{{ 'ستحصل على كود تدفع به في أي فرع فوري أو كشك.' | t: 'You get a code to pay at any Fawry outlet or kiosk.' }}</p>
                }
                <div class="form-actions">
                  <button type="button" class="btn primary" (click)="choose(pid)" [disabled]="busy()">
                    {{ i18n.t('ادفع ' + (quoteFor(pid)?.total ?? 0).toFixed(2) + ' ج.م', 'Pay EGP ' + (quoteFor(pid)?.total ?? 0).toFixed(2)) }}
                  </button>
                  <button type="button" class="btn" (click)="picked.set(null)">{{ 'إلغاء' | t: 'Cancel' }}</button>
                </div>
              </div>
            }
            @if (bankInfo(); as b) {
              <ng-container *ngTemplateOutlet="bank; context: { $implicit: b.details, inv: b.invoice }" />
            }
          </section>
        }

        <section class="card">
          <h2 class="h2">{{ 'الفواتير' | t: 'Invoices' }}</h2>
          @if (invoices.error(); as e) {
            <div class="alert danger" role="alert">{{ message(e) }}</div>
          } @else {
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>{{ 'رقم' | t: 'Number' }}</th>
                    <th>{{ 'الباقة' | t: 'Plan' }}</th>
                    <th>{{ 'الفترة' | t: 'Period' }}</th>
                    <th class="num">{{ 'الإجمالي' | t: 'Total' }}</th>
                    <th>{{ 'الحالة' | t: 'Status' }}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (i of invoices.value() ?? []; track i.id) {
                    <tr>
                      <td class="ltr">{{ i.number }}</td>
                      <td>{{ planName(i.plan) }} · {{ (i.cycle === 'annual' ? 'سنوي' : 'شهري') | t: (i.cycle === 'annual' ? 'annual' : 'monthly') }}</td>
                      <td>{{ i.periodStart | d }} → {{ i.periodEnd | d }}</td>
                      <td class="num">{{ i.total | egp }}</td>
                      <td>
                        <span class="badge" [class.success]="i.status === 'paid'" [class.warning]="i.status === 'open'">
                          {{ (i.status === 'paid' ? 'مدفوعة' : i.status === 'open' ? 'معلّق' : 'ملغية') | t: (i.status === 'paid' ? 'Paid' : i.status === 'open' ? 'Open' : 'Void') }}
                        </span>
                      </td>
                      <td><a [routerLink]="['/app/billing/invoices', i.id]">{{ 'عرض / طباعة' | t: 'View / print' }}</a></td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6" class="muted center">{{ 'لا توجد فواتير بعد' | t: 'No invoices yet' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>

    <ng-template #bank let-b let-inv="inv">
      <div class="alert info bank">
        <b>{{ 'ادفع بتحويل بنكي أو إنستاباي' | t: 'Pay by bank transfer or InstaPay' }}</b>
        @if (b) {
          <span>{{ 'البنك' | t: 'Bank' }}: {{ b.bankName }} · {{ 'باسم' | t: 'Account name' }}: {{ b.accountName }}</span>
          <span class="ltr">IBAN: {{ b.iban }}</span>
          @if (b.instapay) { <span class="ltr">InstaPay: {{ b.instapay }}</span> }
        } @else {
          <span>{{ 'سنرسل لك بيانات الحساب على البريد الإلكتروني.' | t: 'We will email you the account details.' }}</span>
        }
        @if (inv) {
          <span>{{ 'اكتب رقم الفاتورة في التحويل' | t: 'Put the invoice number on the transfer' }}: <b class="ltr">{{ inv.number }}</b> · {{ inv.total | egp }}</span>
        }
        <span class="muted">{{ 'يُفعَّل الاشتراك بمجرد تأكيد التحويل (عادةً خلال يوم عمل).' | t: 'The subscription starts once we confirm the transfer (usually within a working day).' }}</span>
      </div>
    </ng-template>
  `,
  styles: `
    .current { display: flex; gap: 24px; justify-content: space-between; flex-wrap: wrap; }
    .plan-name { font-size: 24px; font-weight: 700; display: flex; align-items: center; gap: 10px; margin: 4px 0; }
    .cur-side { display: flex; flex-direction: column; gap: 8px; min-width: 240px; }
    .pair { display: flex; justify-content: space-between; gap: 16px; }
    .warn { color: var(--danger); font-weight: 600; }
    .due { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; border-color: var(--warning); }
    .pay-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; margin-top: 16px; }
    .plan { border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 18px; display: flex; flex-direction: column; gap: 8px; }
    .plan.current-plan { border-color: var(--accent-text); background: var(--accent-soft); }
    .plan.picked { border-color: var(--primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 25%, transparent); }
    .plan ul { margin: 4px 0 8px; padding-inline-start: 18px; font-size: 14px; flex-grow: 1; }
    .price { font-size: 26px; font-weight: 700; }
    .price small { font-size: 12px; font-weight: 400; color: var(--ink-muted); }
    .small { font-size: 13px; }
    .checkout { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; }
    .bank { margin-top: 16px; }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
    .num { text-align: end; font-variant-numeric: tabular-nums; }
    .center { text-align: center; padding: 24px; }
    .card + .card, .alert + .card, .card + .alert { margin-top: 16px; }
  `,
})
export class BillingPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly billing = inject(Billing);
  protected readonly site = inject(Site);

  /** ?payment=success|failed after coming back from the payment page. */
  readonly payment = input<string>();

  protected readonly plans = resource({ loader: () => this.api.get<PlansInfo>('/billing/plans') });
  protected readonly invoices = resource({ loader: () => this.api.get<Invoice[]>('/billing/invoices') });
  protected readonly cycle = signal<Cycle>('monthly');
  protected readonly picked = signal<'basic' | 'pro' | null>(null);
  protected readonly method = signal<Method>('card');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly bankInfo = signal<{ details: BankDetails | null; invoice: Invoice } | null>(null);
  protected readonly payMethods: Method[] = ['card', 'wallet', 'kiosk'];
  protected readonly isOwner = computed(() => this.auth.hasRole('owner'));
  protected readonly methods = computed<Method[]>(() => (this.cycle() === 'annual' ? ['card', 'wallet', 'kiosk', 'bank_transfer'] : ['card', 'wallet', 'kiosk']));

  constructor() {
    // Coming back from the payment page: the callback may land a moment later.
    this.billing.reload();
    setTimeout(() => {
      if (this.payment()) {
        this.billing.reload();
        this.invoices.reload();
      }
    }, 2500);
  }

  private returnUrl(): string {
    return `${location.origin}/app/billing`;
  }

  protected quoteFor(plan: string) {
    const s = this.billing.status.value();
    return plan === 'basic' || plan === 'pro' ? (s?.quotes[plan][this.cycle()] ?? null) : null;
  }

  protected planName(id: string): string {
    const p = this.plans.value()?.plans.find((x) => x.id === id);
    return p ? this.i18n.t(p.nameAr, p.nameEn) : id;
  }

  protected methodLabel(m: string): [string, string] {
    return METHOD_LABELS[m] ?? [m, m];
  }

  protected statusLabel(s: string): string {
    const map: Record<string, [string, string]> = {
      trialing: ['تجربة', 'Trial'],
      active: ['يعمل', 'Active'],
      past_due: ['متأخر', 'Payment due'],
      read_only: ['للقراءة فقط', 'Read-only'],
    };
    const [ar, en] = map[s] ?? [s, s];
    return this.i18n.t(ar, en);
  }

  protected statusTone(s: string): string {
    return s === 'active' ? 'badge success' : s === 'trialing' ? 'badge' : s === 'past_due' ? 'badge warning' : 'badge danger';
  }

  protected async choose(plan: 'starter' | 'basic' | 'pro'): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.bankInfo.set(null);
    try {
      const method = this.cycle() === 'monthly' && this.method() === 'bank_transfer' ? 'card' : this.method();
      const r = await this.api.post<{ done?: true; url?: string; invoice?: Invoice; bankTransfer?: BankDetails | null }>('/billing/checkout', {
        plan,
        ...(plan === 'starter' ? {} : { cycle: this.cycle(), method, returnUrl: this.returnUrl() }),
      });
      if (r.url) {
        window.location.href = r.url;
        return;
      }
      if (r.invoice) this.bankInfo.set({ details: r.bankTransfer ?? null, invoice: r.invoice });
      this.picked.set(null);
      this.billing.reload();
      this.invoices.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async pay(inv: Invoice, method: Method): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.api.post<{ url: string }>(`/billing/invoices/${inv.id}/pay`, { method, returnUrl: this.returnUrl() });
      window.location.href = r.url;
    } catch (err) {
      this.error.set(errorMessage(err));
      this.busy.set(false);
    }
  }

  protected async removeCard(): Promise<void> {
    if (!confirm(this.i18n.t('سيتوقف التجديد التلقائي، وستدفع كل فاتورة بنفسك. هل أنت متأكد؟', 'Renewals will stop being automatic; you will pay each invoice yourself. Sure?'))) return;
    this.busy.set(true);
    try {
      await this.api.delete('/billing/card');
      this.billing.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
