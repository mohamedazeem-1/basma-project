import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { InitialsPipe, TPipe } from '../core/i18n';
import type { LeaveBalance } from '../core/models';

/** Screen 02-web-hr/13-leave-balances. Entitlements come from the labour-law rule pack via the API. */
@Component({
  selector: 'app-leave-balances',
  imports: [FormsModule, RouterLink, TPipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'أرصدة الإجازات' | t: 'Leave balances' }}</h1>
          <span class="breadcrumb"><a routerLink="/app/leave">{{ 'الإجازات' | t: 'Leave' }}</a> / {{ 'سنة' | t: 'Year' }} {{ year() }}</span>
        </div>
      </header>

      <div class="alert info">
        {{ 'تُحسب الأرصدة تلقائيًا وفقًا لقانون العمل المصري ومدة خدمة الموظف وعمره: 15 يومًا في السنة الأولى، و21 بعدها، و30 بعد 10 سنوات خدمة أو سن 50، و45 لذوي الإعاقة. تُخصم العارضة من السنوية.' | t: 'Balances follow Egyptian labour law, service and age: 15 days in the first year, 21 after, 30 after 10 years or from age 50, 45 with a disability. Casual leave comes out of annual leave.' }}
      </div>

      <section class="card">
        <div class="toolbar">
          <h2 class="h3">{{ 'السنوية والعارضة' | t: 'Annual and casual' }}</h2>
          <select class="input year" [ngModel]="year()" (ngModelChange)="year.set(+$event)" [attr.aria-label]="'السنة' | t: 'Year'">
            @for (y of years; track y) {
              <option [value]="y">{{ y }}</option>
            }
          </select>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'الموظف' | t: 'Employee' }}</th>
              <th class="end">{{ 'المستحق' | t: 'Entitled' }}</th>
              <th class="end">{{ 'المستخدم' | t: 'Used' }}</th>
              <th class="end">{{ 'بانتظار الموافقة' | t: 'Pending' }}</th>
              <th>{{ 'المتبقي' | t: 'Remaining' }}</th>
              <th class="end">{{ 'العارضة' | t: 'Casual' }}</th>
              <th class="end">{{ 'المرضية المستخدمة' | t: 'Sick used' }}</th>
            </tr></thead>
            <tbody>
              @for (b of balances.value(); track b.employeeId) {
                <tr>
                  <td>
                    <a class="person" [routerLink]="['/app/employees', b.employeeId]">
                      <span class="avatar">{{ b.employeeName | initials }}</span>
                      <div><span class="name">{{ b.employeeName }}</span><span class="sub">{{ b.entitlement }} {{ 'يوم سنوي' | t: 'days a year' }}</span></div>
                    </a>
                  </td>
                  <td class="end">{{ b.entitlement }}</td>
                  <td class="end">{{ b.used }}</td>
                  <td class="end">{{ b.pending }}</td>
                  <td>
                    <div class="remain">
                      <b class="num" [class.zero]="b.available <= 0">{{ b.available }}</b>
                      <span class="track"><span [style.width.%]="pct(b)"></span></span>
                    </div>
                  </td>
                  <td class="end">{{ b.casualUsed }} / {{ b.casualLimit }}</td>
                  <td class="end">{{ b.sickDaysUsed ?? 0 }}</td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="empty">{{ balances.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا يوجد موظفون' | t: 'No employees') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: `
    .year { width: auto; }
    .remain { display: flex; align-items: center; gap: 10px; }
    .remain b { min-width: 24px; } .zero { color: var(--danger); }
    .track { width: 80px; height: 6px; border-radius: 9999px; background: var(--surface-sunken); overflow: hidden; span { display: block; height: 100%; background: var(--accent-text); border-radius: inherit; } }
  `,
})
export class LeaveBalances {
  private readonly api = inject(Api);
  private readonly currentYear = new Date().getFullYear();
  protected readonly years = [this.currentYear + 1, this.currentYear, this.currentYear - 1, this.currentYear - 2];
  protected readonly year = signal(this.currentYear);
  protected readonly balances = resource({
    params: () => this.year(),
    loader: ({ params }) => this.api.get<Required<LeaveBalance>[]>('/leave/balances', { year: params }),
  });

  protected pct(b: LeaveBalance): number {
    return b.entitlement ? Math.max(0, Math.min(100, (b.available / b.entitlement) * 100)) : 0;
  }
}
