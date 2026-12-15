import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import type { Invoice } from '../core/billing';
import { DatePipe, EgpPipe, I18n, TPipe } from '../core/i18n';
import { CountUp } from '../shared/count-up';

interface AdminSubscription {
  companyId: string;
  name: string;
  plan: string;
  cycle: string;
  status: 'trialing' | 'active' | 'past_due' | 'read_only';
  trialEndsAt: string | null;
  periodEnd: string | null;
  graceEndsAt: string | null;
  hasCard: boolean;
  employees: number;
  paidTotal: number;
  openTotal: number;
  lastPaidAt: string | null;
}

const STATUS: Record<AdminSubscription['status'], [string, string, string]> = {
  trialing: ['تجربة', 'Trial', ''],
  active: ['يعمل', 'Active', 'success'],
  past_due: ['متأخر', 'Past due', 'warning'],
  read_only: ['للقراءة فقط', 'Read-only', 'danger'],
};

const PLAN: Record<string, [string, string]> = {
  starter: ['البداية', 'Starter'],
  basic: ['الأساسية', 'Basic'],
  pro: ['الاحترافية', 'Pro'],
  enterprise: ['المؤسسات', 'Enterprise'],
};

/** Every company's subscription; confirm bank transfers and extend trials. */
@Component({
  selector: 'app-admin-billing',
  imports: [TPipe, DatePipe, EgpPipe, CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header>
        <h1 class="h1">{{ 'الاشتراكات' | t: 'Subscriptions' }}</h1>
        <p class="muted">{{ 'باقة كل شركة وحالة الدفع. يتم تأكيد التحويلات البنكية من هنا.' | t: 'Each company’s plan and payment status. Confirm bank transfers here.' }}</p>
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'مدفوعة' | t: 'Paying' }}</div><div class="value" [countUp]="totals().paying"></div></div>
        <div class="stat"><div class="label">{{ 'في التجربة' | t: 'On trial' }}</div><div class="value" [countUp]="totals().trial"></div></div>
        <div class="stat"><div class="label">{{ 'متأخرة / موقوفة' | t: 'Past due / read-only' }}</div><div class="value" [countUp]="totals().late"></div></div>
        <div class="stat"><div class="label">{{ 'إيراد محصّل' | t: 'Collected' }}</div><div class="value">{{ totals().collected | egp }}</div></div>
      </div>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      <section class="card">
        <div class="tools">
          <div class="chips">
            @for (f of filters; track f[0]) {
              <button type="button" class="chip" [attr.aria-pressed]="filter() === f[0]" (click)="filter.set(f[0])">{{ i18n.t(f[1], f[2]) }}</button>
            }
          </div>
          <button type="button" class="btn sm" (click)="runJob()" [disabled]="busy()">{{ 'شغّل التجديدات الآن' | t: 'Run renewals now' }}</button>
        </div>
        @if (list.error(); as e) {
          <div class="alert danger" role="alert">{{ message(e) }}</div>
        } @else if (list.isLoading() && !list.hasValue()) {
          <div class="skeleton" style="height: 160px"></div>
        } @else {
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ 'الشركة' | t: 'Company' }}</th>
                  <th>{{ 'الباقة' | t: 'Plan' }}</th>
                  <th>{{ 'الحالة' | t: 'Status' }}</th>
                  <th>{{ 'حتى' | t: 'Until' }}</th>
                  <th class="num">{{ 'موظفون' | t: 'Employees' }}</th>
                  <th class="num">{{ 'مدفوع' | t: 'Paid' }}</th>
                  <th class="num">{{ 'قيد الانتظار' | t: 'Open' }}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (s of filtered(); track s.companyId) {
                  <tr>
                    <td><div class="name">{{ s.name }}</div>@if (s.hasCard) { <span class="muted small">{{ 'بطاقة محفوظة' | t: 'Saved card' }}</span> }</td>
                    <td>{{ plan(s.plan) }} · {{ (s.cycle === 'annual' ? 'سنوي' : 'شهري') | t: (s.cycle === 'annual' ? 'annual' : 'monthly') }}</td>
                    <td><span class="badge" [class]="'badge ' + statusOf(s)[2]">{{ i18n.t(statusOf(s)[0], statusOf(s)[1]) }}</span></td>
                    <td>{{ (s.status === 'trialing' ? s.trialEndsAt : s.status === 'active' ? s.periodEnd : s.graceEndsAt) | d }}</td>
                    <td class="num">{{ s.employees }}</td>
                    <td class="num">{{ s.paidTotal | egp }}</td>
                    <td class="num">{{ s.openTotal ? (s.openTotal | egp) : '—' }}</td>
                    <td class="actions">
                      <button type="button" class="btn sm" (click)="toggle(s.companyId)">{{ (open() === s.companyId ? 'إغلاق' : 'الفواتير') | t: (open() === s.companyId ? 'Close' : 'Invoices') }}</button>
                      <button type="button" class="btn sm" (click)="extend(s)" [disabled]="busy()">{{ '+7 أيام تجربة' | t: '+7 trial days' }}</button>
                    </td>
                  </tr>
                  @if (open() === s.companyId) {
                    <tr class="sub">
                      <td colspan="8">
                        @if (invoices.isLoading()) {
                          <div class="skeleton" style="height: 60px"></div>
                        } @else {
                          @for (i of invoices.value() ?? []; track i.id) {
                            <div class="inv">
                              <span class="ltr">{{ i.number }}</span>
                              <span>{{ plan(i.plan) }}</span>
                              <span>{{ i.periodStart | d }} → {{ i.periodEnd | d }}</span>
                              <b>{{ i.total | egp }}</b>
                              <span class="badge" [class.success]="i.status === 'paid'" [class.warning]="i.status === 'open'">{{ i.status }}</span>
                              <span class="muted">{{ i.method ?? '' }}</span>
                              @if (i.status === 'open') {
                                <button type="button" class="btn sm primary" (click)="markPaid(s, i)" [disabled]="busy()">{{ 'وصل التحويل' | t: 'Transfer received' }}</button>
                              }
                            </div>
                          } @empty {
                            <span class="muted">{{ 'لا توجد فواتير' | t: 'No invoices' }}</span>
                          }
                        }
                      </td>
                    </tr>
                  }
                } @empty {
                  <tr><td colspan="8" class="muted center">{{ 'لا يوجد' | t: 'None' }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .tools { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .name { font-weight: 600; }
    .small { font-size: 12px; }
    .num { text-align: end; font-variant-numeric: tabular-nums; }
    .center { text-align: center; padding: 24px; }
    .actions { display: flex; gap: 6px; justify-content: flex-end; }
    .sub td { background: var(--surface-sunken); }
    .inv { display: flex; gap: 14px; align-items: center; padding: 6px 0; flex-wrap: wrap; font-size: 14px; }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
  `,
})
export class AdminBilling {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly filter = signal<'all' | 'trialing' | 'active' | 'late'>('all');
  protected readonly open = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly filters: Array<['all' | 'trialing' | 'active' | 'late', string, string]> = [
    ['all', 'الكل', 'All'],
    ['trialing', 'تجربة', 'Trial'],
    ['active', 'يعمل', 'Active'],
    ['late', 'متأخر / موقوف', 'Past due / read-only'],
  ];

  protected readonly list = resource({ loader: () => this.api.get<AdminSubscription[]>('/admin/billing/subscriptions') });
  protected readonly invoices = resource({
    params: () => this.open() ?? undefined,
    loader: ({ params }) => this.api.get<Invoice[]>(`/admin/billing/companies/${params}/invoices`),
  });

  protected readonly filtered = computed(() => {
    const all = this.list.value() ?? [];
    const f = this.filter();
    if (f === 'all') return all;
    if (f === 'late') return all.filter((s) => s.status === 'past_due' || s.status === 'read_only');
    return all.filter((s) => s.status === f);
  });

  protected readonly totals = computed(() => {
    const all = this.list.value() ?? [];
    return {
      paying: all.filter((s) => s.status === 'active' && s.plan !== 'starter').length,
      trial: all.filter((s) => s.status === 'trialing').length,
      late: all.filter((s) => s.status === 'past_due' || s.status === 'read_only').length,
      collected: all.reduce((n, s) => n + s.paidTotal, 0),
    };
  });

  protected plan(p: string): string {
    const [ar, en] = PLAN[p] ?? [p, p];
    return this.i18n.t(ar, en);
  }

  protected statusOf(s: AdminSubscription) {
    return STATUS[s.status];
  }

  protected toggle(id: string): void {
    this.open.set(this.open() === id ? null : id);
  }

  private async act(fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
      this.list.reload();
      this.invoices.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected markPaid(s: AdminSubscription, i: Invoice): void {
    if (!confirm(this.i18n.t(`تأكيد وصول ${i.total} ج.م من ${s.name} عن فاتورة ${i.number}؟`, `Confirm EGP ${i.total} arrived from ${s.name} for ${i.number}?`))) return;
    void this.act(() => this.api.post(`/admin/billing/companies/${s.companyId}/invoices/${i.id}/mark-paid`));
  }

  protected extend(s: AdminSubscription): void {
    void this.act(() => this.api.post(`/admin/billing/companies/${s.companyId}/extend-trial`, { days: 7 }));
  }

  protected runJob(): void {
    void this.act(() => this.api.post('/admin/billing/run', {}));
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
