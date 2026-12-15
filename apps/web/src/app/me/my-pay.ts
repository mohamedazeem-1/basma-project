import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, EgpPipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import type { Loan, MyPayslip, Penalty } from '../core/models';
import { elementPdf } from '../core/pdf';
import { PdfButton } from '../shared/pdf-button';

/** The employee's own pay: payslips of approved payroll runs, loans and penalties. */
@Component({
  selector: 'app-my-pay',
  imports: [TPipe, DatePipe, MoneyPipe, EgpPipe, PdfButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'راتبي' | t: 'My pay' }}</h1>
          <span class="caption">{{ 'تظهر قسائم الراتب هنا بعد أن تعتمد الشركة كشف الرواتب.' | t: 'Payslips appear here once the company approves the payroll.' }}</span>
        </div>
        @if (slip()) {
          <div class="actions no-print">
            <button class="btn" type="button" (click)="print()">{{ 'طباعة القسيمة' | t: 'Print payslip' }}</button>
            <app-pdf-button [make]="pdf" />
          </div>
        }
      </header>

      @if (slips.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      } @else if (slips.isLoading() && !slips.hasValue()) {
        <div class="card skeleton" style="height: 220px"></div>
      } @else if (!(slips.value() ?? []).length) {
        <section class="card"><div class="empty">{{ 'لا توجد قسائم راتب معتمدة بعد.' | t: 'No approved payslips yet.' }}</div></section>
      } @else {
        <div class="chips no-print" role="tablist">
          @for (s of slips.value(); track s.runId) {
            <button type="button" class="chip" role="tab" [attr.aria-selected]="s.runId === slip()?.runId" (click)="selected.set(s.runId)">{{ s.period | d: 'month' }}</button>
          }
        </div>

        @if (slip(); as s) {
          <section #sheet class="card slip">
            <div class="card-head">
              <h2 class="h3">{{ 'قسيمة راتب' | t: 'Payslip' }} {{ s.period | d: 'month' }}</h2>
              <span class="caption">{{ companyName() }} · {{ s.employeeName }} · <span style="white-space: nowrap">{{ s.employeeCode }}</span></span>
            </div>
            <div class="grid-2">
              <div class="kv">
                <div class="head"><span>{{ 'المستحقات' | t: 'Earnings' }}</span></div>
                <div><span>{{ 'الراتب الثابت' | t: 'Fixed pay' }} ({{ s.paidDays }} {{ 'يوم' | t: 'days' }})</span><span>{{ s.fixedPay | money }}</span></div>
                @if (s.overtime) { <div><span>{{ 'الوقت الإضافي' | t: 'Overtime' }}</span><span>{{ s.overtime | money }}</span></div> }
                @if (s.bonus) { <div><span>{{ 'مكافأة' | t: 'Bonus' }}</span><span>{{ s.bonus | money }}</span></div> }
                <div class="total"><span>{{ 'الإجمالي' | t: 'Gross' }}</span><span>{{ s.gross | money }}</span></div>
              </div>
              <div class="kv">
                <div class="head"><span>{{ 'الاستقطاعات' | t: 'Deductions' }}</span></div>
                <div><span>{{ 'التأمينات (حصتك)' | t: 'Social insurance (your share)' }}</span><span>{{ s.employeeInsurance | money }}</span></div>
                <div><span>{{ 'ضريبة كسب العمل' | t: 'Income tax' }}</span><span>{{ s.incomeTax | money }}</span></div>
                <div><span>{{ 'صندوق الشهداء' | t: 'Martyrs Fund' }}</span><span>{{ s.martyrsFund | money }}</span></div>
                @if (s.unpaidLeaveDeduction) { <div><span>{{ 'إجازة بدون راتب' | t: 'Unpaid leave' }} ({{ s.unpaidLeaveDays }})</span><span>{{ s.unpaidLeaveDeduction | money }}</span></div> }
                @if (s.absenceDeduction) { <div><span>{{ 'غياب' | t: 'Absence' }} ({{ s.absentDays }})</span><span>{{ s.absenceDeduction | money }}</span></div> }
                @if (s.loanDeduction) { <div><span>{{ 'قسط سلفة' | t: 'Loan instalment' }}</span><span>{{ s.loanDeduction | money }}</span></div> }
                @if (s.penaltyDeduction) { <div><span>{{ 'جزاء' | t: 'Penalty' }}</span><span>{{ s.penaltyDeduction | money }}</span></div> }
                @if (s.otherDeductions) { <div><span>{{ 'استقطاعات أخرى' | t: 'Other' }}</span><span>{{ s.otherDeductions | money }}</span></div> }
                <div class="total"><span>{{ 'إجمالي الاستقطاعات' | t: 'Total deductions' }}</span><span>{{ s.totalDeductions | money }}</span></div>
              </div>
            </div>
            <div class="net-bar"><span>{{ 'صافي الراتب' | t: 'Net pay' }}</span><span>{{ s.net | egp }}</span></div>
          </section>
        }
      }

      <div class="grid-2 no-print">
        <section class="card">
          <h2 class="h3">{{ 'السلف' | t: 'Loans and advances' }}</h2>
          @for (l of loans.value() ?? []; track l.id) {
            <div class="row">
              <div class="grow">
                <div class="title">{{ (l.kind === 'loan' ? 'سلفة' : 'مقدّم راتب') | t: (l.kind === 'loan' ? 'Loan' : 'Advance') }} · {{ l.amount | egp }}</div>
                <div class="caption">{{ 'القسط' | t: 'Instalment' }} {{ l.installment | money }} · {{ 'من' | t: 'from' }} {{ l.startPeriod | d: 'month' }}</div>
              </div>
              @if (l.status === 'cancelled') {
                <span class="badge plain">{{ 'ملغاة' | t: 'Cancelled' }}</span>
              } @else {
                <span class="badge" [class.success]="l.remaining === 0" [class.warning]="l.remaining > 0">{{ l.remaining === 0 ? ('انتهت' | t: 'Paid off') : i18n.t('متبقي ' + fmt(l.remaining), fmt(l.remaining) + ' left') }}</span>
              }
            </div>
          } @empty {
            <div class="empty">{{ 'لا توجد سلف.' | t: 'No loans.' }}</div>
          }
        </section>
        <section class="card">
          <h2 class="h3">{{ 'الجزاءات' | t: 'Penalties' }}</h2>
          @for (p of penalties.value() ?? []; track p.id) {
            <div class="row">
              <div class="grow">
                <div class="title">{{ p.reason }}</div>
                <div class="caption">{{ p.incidentDate | d: 'day' }} · {{ p.days ? i18n.t(p.days + ' يوم', p.days + ' day(s)') : (p.amount | egp) }}</div>
              </div>
              @if (p.status === 'cancelled') { <span class="badge plain">{{ 'ملغي' | t: 'Cancelled' }}</span> }
            </div>
          } @empty {
            <div class="empty">{{ 'لا توجد جزاءات.' | t: 'No penalties.' }}</div>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .chips { flex-wrap: wrap; }
    .chip[aria-selected='true'] { background: var(--ink); color: var(--surface-card); border-color: var(--ink); }
    .kv .head span { font-weight: 700; color: var(--ink); }
    .row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); &:last-child { border-bottom: 0; } }
    .grow { flex-grow: 1; min-width: 0; }
    .title { font-weight: 600; font-size: 14px; }
    @media print { .no-print { display: none !important; } }
  `,
})
export class MyPay {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly selected = signal<string | null>(null);

  protected readonly slips = resource({ loader: () => this.api.get<MyPayslip[]>('/payroll/payslips/me') });
  protected readonly loans = resource({ loader: () => this.api.get<Loan[]>('/loans/me') });
  protected readonly penalties = resource({ loader: () => this.api.get<Penalty[]>('/penalties/me') });

  protected readonly slip = computed(() => {
    const all = this.slips.value() ?? [];
    return all.find((s) => s.runId === this.selected()) ?? all[0] ?? null;
  });

  protected fmt(n: number): string {
    return new MoneyPipe().transform(n);
  }

  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private readonly auth = inject(Auth);
  protected readonly companyName = computed(() => {
    const c = this.auth.company();
    return (this.i18n.lang() === 'en' && c?.nameEn) || c?.name || '';
  });
  protected readonly pdf = (): Promise<void> => {
    const s = this.slip()!;
    return elementPdf(this.sheet()!.nativeElement, `${this.i18n.t('قسيمة راتب', 'Payslip')} ${s.employeeName} ${s.period}`);
  };

  protected print(): void {
    window.print();
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
