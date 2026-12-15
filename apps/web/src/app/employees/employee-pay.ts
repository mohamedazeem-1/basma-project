import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import type { Loan, Penalty, SalaryChange } from '../core/models';

const KIND: Record<SalaryChange['kind'], [string, string]> = {
  annual_raise: ['علاوة سنوية', 'Annual raise'],
  promotion: ['ترقية', 'Promotion'],
  adjustment: ['تعديل', 'Edit'],
};

/** Employee profile → pay: salary history, loans and penalties. */
@Component({
  selector: 'app-employee-pay',
  imports: [TPipe, DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h3 class="h3">{{ 'سجل الراتب' | t: 'Salary history' }}</h3>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>{{ 'من' | t: 'From' }}</th>
            <th>{{ 'النوع' | t: 'Type' }}</th>
            <th class="end">{{ 'الأساسي' | t: 'Basic' }}</th>
            <th class="end">{{ 'البدلات' | t: 'Allowances' }}</th>
            <th>{{ 'بواسطة' | t: 'By' }}</th>
          </tr></thead>
          <tbody>
            @for (c of history.value() ?? []; track c.id) {
              <tr>
                <td>{{ c.effectiveDate | d: 'date' }}</td>
                <td>{{ kind(c.kind) }} @if (c.note) { <div class="caption">{{ c.note }}</div> }</td>
                <td class="end">{{ c.basicBefore | money }} → <strong>{{ c.basicAfter | money }}</strong></td>
                <td class="end">{{ c.allowancesBefore | money }} → {{ c.allowancesAfter | money }}</td>
                <td>{{ c.createdByName || '—' }}</td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty">{{ 'لا توجد تغييرات في الراتب بعد' | t: 'No pay changes yet' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h3 class="h3">{{ 'السلف' | t: 'Loans' }}</h3>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>{{ 'النوع' | t: 'Type' }}</th>
            <th class="end">{{ 'المبلغ' | t: 'Amount' }}</th>
            <th class="end">{{ 'القسط' | t: 'Instalment' }}</th>
            <th>{{ 'من شهر' | t: 'From' }}</th>
            <th class="end">{{ 'المتبقي' | t: 'Left' }}</th>
          </tr></thead>
          <tbody>
            @for (l of loans.value() ?? []; track l.id) {
              <tr>
                <td>{{ l.kind === 'advance' ? ('سلفة مقدّمة' | t: 'Advance') : ('سلفة بأقساط' | t: 'Loan') }} @if (l.status === 'cancelled') { <span class="badge">{{ 'متوقفة' | t: 'Stopped' }}</span> }</td>
                <td class="end">{{ l.amount | money }}</td>
                <td class="end">{{ l.installment | money }}</td>
                <td>{{ l.startPeriod | d: 'month' }}</td>
                <td class="end"><strong>{{ l.remaining | money }}</strong></td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty">{{ 'لا توجد سلف' | t: 'No loans' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (isHr()) {
      <section class="card">
        <h3 class="h3">{{ 'الجزاءات' | t: 'Penalties' }}</h3>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'التاريخ' | t: 'Date' }}</th>
              <th>{{ 'السبب' | t: 'Reason' }}</th>
              <th class="end">{{ 'الخصم' | t: 'Deduction' }}</th>
              <th>{{ 'كشف رواتب' | t: 'Payroll' }}</th>
            </tr></thead>
            <tbody>
              @for (p of penalties.value() ?? []; track p.id) {
                <tr>
                  <td>{{ p.incidentDate | d: 'date' }}</td>
                  <td>{{ p.reason }} @if (p.status === 'cancelled') { <span class="badge">{{ 'ملغي' | t: 'Cancelled' }}</span> }</td>
                  <td class="end">@if (p.days) { {{ p.days }} {{ 'يوم' | t: 'days' }} } @else { {{ p.amount | money }} }</td>
                  <td>{{ p.period | d: 'month' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="empty">{{ 'لا توجد جزاءات' | t: 'No penalties' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
  host: { style: 'display:flex;flex-direction:column;gap:16px' },
})
export class EmployeePay {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  readonly employeeId = input.required<string>();
  protected readonly isHr = () => this.auth.hasRole('owner', 'hr');

  protected readonly history = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<SalaryChange[]>(`/employees/${params}/salary-history`) });
  protected readonly loans = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<Loan[]>('/loans', { employeeId: params }) });
  protected readonly penalties = resource({
    params: () => (this.isHr() ? this.employeeId() : undefined),
    loader: ({ params }) => this.api.get<Penalty[]>('/penalties', { employeeId: params }),
  });

  protected kind(k: SalaryChange['kind']): string {
    return this.i18n.t(...KIND[k]);
  }
}
