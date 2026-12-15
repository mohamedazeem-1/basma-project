import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, MoneyPipe, NumPipe, TPipe } from '../core/i18n';
import { WARNING } from '../core/labels';
import type { PayrollLine, PayrollRun, RuleEntry } from '../core/models';

/**
 * Screen 01-web-hr-egypt-new/07-payroll-egypt (and 07b, English).
 * Every number comes from the API (libs/payroll-eg); nothing is recomputed here.
 */
@Component({
  selector: 'app-payroll-run',
  imports: [RouterLink, TPipe, DatePipe, MoneyPipe, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (run.value(); as r) {
      <div class="page">
        <header class="page-header">
          <div class="titles">
            <h1 class="h1">{{ 'كشف رواتب' | t: 'Payroll' }} {{ r.period | d: 'month' }}</h1>
            <span class="breadcrumb">
              <a routerLink="/app/payroll">{{ 'الرواتب' | t: 'Payroll' }}</a> /
              {{ auth.company()?.name }} · {{ r.totals.employees }} {{ 'موظفون' | t: 'employees' }}
              @if (r.status === 'approved') { · {{ 'معتمد' | t: 'approved' }} {{ r.approvedAt | d: 'day' }} }
            </span>
          </div>
          <div class="actions">
            <button class="btn" (click)="toggleLang()">{{ i18n.lang() === 'ar' ? 'English' : 'العربية' }}</button>
            @if (r.status === 'draft') {
              <button class="btn" (click)="recalculate(r)" [disabled]="busy()">{{ 'أعد الحساب' | t: 'Recalculate' }}</button>
              @if (canApprove()) {
                <button class="btn primary" (click)="approve(r)" [disabled]="busy()">{{ 'اعتمد كشف الرواتب' | t: 'Approve payroll' }}</button>
              }
            } @else if (canApprove()) {
              <button class="btn primary" (click)="bankFile(r)">{{ 'ملف التحويل البنكي' | t: 'Bank transfer file' }}</button>
            }
            @if (r.status === 'approved') {
              <button class="btn" (click)="insuranceFile(r)" [disabled]="busy()">{{ 'ملف التأمينات' | t: 'Insurance file' }}</button>
            }
          </div>
        </header>

        <div class="stats">
          <div class="stat"><div class="label">{{ 'إجمالي الرواتب' | t: 'Total gross' }}</div><div class="value sm">{{ r.totals.gross | money }}</div></div>
          <div class="stat"><div class="label">{{ 'صافي للصرف' | t: 'Net to pay' }}</div><div class="value sm">{{ r.totals.net | money }}</div></div>
          <div class="stat">
            <div class="label">{{ 'تأمينات (موظف + شركة)' | t: 'Insurance (employee + employer)' }}</div>
            <div class="value sm">{{ r.totals.employeeInsurance + r.totals.employerInsurance | money }}</div>
            <div class="caption ltr">{{ r.totals.employerInsurance | num }} + {{ r.totals.employeeInsurance | num }}</div>
          </div>
          <div class="stat"><div class="label">{{ 'ضريبة كسب العمل' | t: 'Salary tax' }}</div><div class="value sm">{{ r.totals.incomeTax | money }}</div></div>
          <div class="stat"><div class="label">{{ 'التكلفة على الشركة' | t: 'Cost to company' }}</div><div class="value sm">{{ r.totals.costToCompany | money }}</div></div>
        </div>

        @if (alerts().length && r.status === 'draft') {
          <section class="alert warning" role="status">
            <strong>{{ 'تنبيهات قبل الاعتماد' | t: 'Check before approving' }}</strong>
            @for (a of alerts(); track a) {
              <span>• {{ a }}</span>
            }
          </section>
        }
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }

        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'تفاصيل الموظفين' | t: 'Employee details' }} <span class="caption">{{ 'بالجنيه المصري' | t: 'in EGP' }}</span></h2>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th>{{ 'الموظف' | t: 'Employee' }}</th>
                <th class="end">{{ 'الإجمالي' | t: 'Gross' }}</th>
                <th class="end">{{ 'أجر الاشتراك' | t: 'Insurable wage' }}</th>
                <th class="end">{{ 'تأمينات' | t: 'Insurance' }} {{ pct(employeeRate()) }}</th>
                <th class="end">{{ 'ضريبة كسب العمل' | t: 'Salary tax' }}</th>
                <th class="end">{{ 'الشهداء' | t: 'Martyrs Fund' }}</th>
                <th class="end">{{ 'سلف وجزاءات وخصومات' | t: 'Loans, penalties, other' }}</th>
                <th class="end">{{ 'الصافي' | t: 'Net' }}</th>
                <th class="end">{{ 'حصة الشركة' | t: 'Employer' }} {{ pct(employerRate()) }}</th>
              </tr></thead>
              <tbody>
                @for (l of r.lines; track l.employeeId) {
                  <tr class="clickable" (click)="openLine(r, l)">
                    <td>
                      <a class="person" [routerLink]="['/app/payroll', r.id, 'employees', l.employeeId]" (click)="$event.stopPropagation()">
                        <div><span class="name">{{ l.employeeName }}</span><span class="sub" [class.warn]="partial(l)">{{ sub(l) }}</span></div>
                      </a>
                    </td>
                    <td class="end">{{ l.gross | money }}</td>
                    <td class="end">
                      {{ l.insurableWage | money }}
                      @if (capNote(l); as n) { <div class="sub">{{ n }}</div> }
                    </td>
                    <td class="end">{{ l.employeeInsurance | money }}</td>
                    <td class="end">{{ l.incomeTax | money }}</td>
                    <td class="end">{{ l.martyrsFund | money }}</td>
                    <td class="end">{{ l.otherDeductions + l.loanDeduction + l.penaltyDeduction | money }}</td>
                    <td class="end strong">{{ l.net | money }}</td>
                    <td class="end muted">{{ l.employerInsurance | money }}</td>
                  </tr>
                }
                <tr class="total">
                  <td>{{ 'الإجمالي' | t: 'Total' }}</td>
                  <td class="end">{{ r.totals.gross | money }}</td>
                  <td class="end">—</td>
                  <td class="end">{{ r.totals.employeeInsurance | money }}</td>
                  <td class="end">{{ r.totals.incomeTax | money }}</td>
                  <td class="end">{{ r.totals.martyrsFund | money }}</td>
                  <td class="end">{{ otherTotal(r) | money }}</td>
                  <td class="end">{{ r.totals.net | money }}</td>
                  <td class="end">{{ r.totals.employerInsurance | money }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          @if (footnote(); as f) {
            <p class="table-foot">{{ f }}</p>
          }
        </section>
      </div>
    } @else if (run.error()) {
      <div class="page"><div class="alert danger">{{ 'كشف الرواتب غير موجود' | t: 'Payroll run not found' }}</div></div>
    }
  `,
  styles: `.sub { font-size: 12px; color: var(--ink-muted); font-weight: 400; } .sub.warn { color: var(--warning); }`,
})
export class PayrollRunPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  readonly id = input.required<string>();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canApprove = computed(() => this.auth.hasRole('owner', 'accountant'));

  protected readonly run = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<PayrollRun>(`/payroll/runs/${params}`) });
  private readonly rules = resource({ loader: () => this.api.get<RuleEntry[]>('/rules/EG') });

  /** The rule entry in force at the end of the run's month. */
  private rule(kind: string): Record<string, any> | null {
    const period = this.run.value()?.period;
    if (!period) return null;
    const end = `${period}-31`;
    const entries = (this.rules.value() ?? []).filter((r) => r.kind === kind && r.from <= end);
    return entries.at(-1)?.data ?? null;
  }

  protected readonly employeeRate = computed(() => (this.rule('socialInsurance')?.['employeeRate'] as number | undefined) ?? null);
  protected readonly employerRate = computed(() => (this.rule('socialInsurance')?.['employerRate'] as number | undefined) ?? null);

  protected readonly footnote = computed(() => {
    const si = this.rule('socialInsurance');
    const tax = this.rule('incomeTax');
    if (!si || !tax) return null;
    const n = (v: unknown) => Number(v).toLocaleString('en-US');
    return this.i18n.t(
      `أجر الاشتراك بين ${n(si['minInsurableWage'])} و${n(si['maxInsurableWage'])} ج. الضريبة بالشرائح السنوية بعد خصم التأمينات والإعفاء الشخصي ${n(tax['personalExemption'])} ج. هذه الأرقام من حزمة قواعد مصر.`,
      `Insurable wage between ${n(si['minInsurableWage'])} and ${n(si['maxInsurableWage'])} EGP. Tax uses the annual brackets after insurance and the ${n(tax['personalExemption'])} EGP personal exemption. Figures come from the Egypt rule pack.`,
    );
  });

  protected readonly alerts = computed(() => {
    const out: string[] = [];
    for (const l of this.run.value()?.lines ?? []) {
      for (const w of l.warnings) {
        if (w.code === 'BELOW_MINIMUM_WAGE') out.push(`${l.employeeName}: ${this.i18n.t(...WARNING['BELOW_MINIMUM_WAGE']!)}`);
      }
      if (l.unpaidLeaveDays > 0) out.push(this.i18n.t(`${l.employeeName}: خُصم ${l.unpaidLeaveDays} يوم إجازة بدون راتب.`, `${l.employeeName}: ${l.unpaidLeaveDays} unpaid leave day(s) deducted.`));
    }
    const review = (this.run.value()?.lines ?? []).some((l) => l.warnings.some((w) => w.code === 'RULE_NEEDS_REVIEW'));
    if (review) out.push(this.i18n.t('بعض القواعد القانونية المستخدمة ما زالت بانتظار مراجعة محامٍ ومحاسب (docs/legal-review.md).', 'Some legal rules in use still await lawyer / accountant review (docs/legal-review.md).'));
    return out;
  });

  protected pct(rate: number | null): string {
    return rate === null ? '' : `${+(rate * 100).toFixed(2)}%`;
  }
  protected partial(l: PayrollLine): boolean {
    return l.paidDays < (this.auth.company()?.settings.dailyDivisor ?? 30);
  }
  protected sub(l: PayrollLine): string {
    if (this.partial(l)) return this.i18n.t(`${l.paidDays} يوم فقط في الشهر`, `${l.paidDays} days this month`);
    if (l.overtime || l.bonus) return this.i18n.t('يوجد إضافي أو مكافأة', 'Overtime or bonus');
    return l.employeeCode;
  }
  protected capNote(l: PayrollLine): string | null {
    if (l.warnings.some((w) => w.code === 'INSURABLE_WAGE_CAPPED')) return this.i18n.t(...WARNING['INSURABLE_WAGE_CAPPED']!);
    if (l.warnings.some((w) => w.code === 'INSURABLE_WAGE_RAISED_TO_MINIMUM')) return this.i18n.t(...WARNING['INSURABLE_WAGE_RAISED_TO_MINIMUM']!);
    return null;
  }

  protected toggleLang(): void {
    this.i18n.lang.update((l) => (l === 'ar' ? 'en' : 'ar'));
  }

  protected openLine(r: PayrollRun, l: PayrollLine): void {
    void this.router.navigate(['/app/payroll', r.id, 'employees', l.employeeId]);
  }

  protected async recalculate(r: PayrollRun): Promise<void> {
    await this.act(() => this.api.post('/payroll/runs', { period: r.period, adjustments: r.adjustments }));
  }

  protected async approve(r: PayrollRun): Promise<void> {
    const msg = this.i18n.t(`اعتماد كشف رواتب ${r.period}؟ لا يمكن التعديل بعد الاعتماد.`, `Approve payroll ${r.period}? It cannot be changed afterwards.`);
    if (!confirm(msg)) return;
    await this.act(() => this.api.post(`/payroll/runs/${r.id}/approve`));
  }

  protected otherTotal(r: PayrollRun): number {
    return Math.round((r.lines ?? []).reduce((s, l) => s + l.otherDeductions + l.loanDeduction + l.penaltyDeduction, 0) * 100) / 100;
  }

  protected async insuranceFile(r: PayrollRun): Promise<void> {
    await this.act(() => this.api.download(`/payroll/runs/${r.id}/insurance-file`, `basma-insurance-${r.period}.csv`), false);
  }

  protected async bankFile(r: PayrollRun): Promise<void> {
    await this.act(() => this.api.download(`/payroll/runs/${r.id}/bank-file`, `basma-payroll-${r.period}-bank.csv`), false);
  }

  private async act(fn: () => Promise<unknown>, reload = true): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
      if (reload) this.run.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
