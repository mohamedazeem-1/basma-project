import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { DatePipe, TPipe } from '../core/i18n';
import { CountUp } from '../shared/count-up';
import type { AdminCompany } from './rule-fields';

/** Every company on Basma, with summary figures only (no employee data). */
@Component({
  selector: 'app-admin-companies',
  imports: [TPipe, DatePipe, CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="head">
        <div>
          <h1 class="h1">{{ 'الشركات' | t: 'Companies' }}</h1>
          <p class="muted">{{ 'كل الشركات المسجّلة على بصمة. أرقام إجمالية فقط، بدون بيانات الموظفين.' | t: 'Every company on Basma. Totals only, no employee data.' }}</p>
        </div>
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'شركات' | t: 'Companies' }}</div><div class="value" [countUp]="totals().companies"></div></div>
        <div class="stat"><div class="label">{{ 'موظفون نشطون' | t: 'Active employees' }}</div><div class="value" [countUp]="totals().employees"></div></div>
        <div class="stat"><div class="label">{{ 'شغّلت رواتب' | t: 'Ran payroll' }}</div><div class="value" [countUp]="totals().payroll"></div></div>
        <div class="stat"><div class="label">{{ 'صفحة وظائف مفعّلة' | t: 'Careers page on' }}</div><div class="value" [countUp]="totals().careers"></div></div>
      </div>

      <section class="card">
        <div class="tools">
          <input class="input" type="search" [placeholder]="'ابحث باسم الشركة' | t: 'Search by company name'" [value]="q()" (input)="q.set($any($event.target).value)" />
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
                  <th>{{ 'تاريخ التسجيل' | t: 'Joined' }}</th>
                  <th class="num">{{ 'موظفون' | t: 'Employees' }}</th>
                  <th class="num">{{ 'مستخدمين' | t: 'Users' }}</th>
                  <th>{{ 'آخر رواتب' | t: 'Last payroll' }}</th>
                  <th class="num">{{ 'وظائف مفتوحة' | t: 'Open jobs' }}</th>
                </tr>
              </thead>
              <tbody>
                @for (c of filtered(); track c.id) {
                  <tr>
                    <td>
                      <div class="name">{{ c.name }}</div>
                      @if (c.nameEn) { <div class="muted small ltr-text">{{ c.nameEn }}</div> }
                      @if (c.slug) { <a class="small ltr-text" [href]="'/careers/' + c.slug" target="_blank" rel="noopener">/careers/{{ c.slug }}</a> }
                    </td>
                    <td>{{ c.createdAt | d }}</td>
                    <td class="num">{{ c.employees }}</td>
                    <td class="num">{{ c.users }}</td>
                    <td>{{ c.lastPayroll ?? '—' }}</td>
                    <td class="num">{{ c.openJobs }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="muted center">{{ 'لا توجد شركات' | t: 'No companies' }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .tools { display: flex; gap: 12px; margin-bottom: 12px; }
    .tools .input { max-width: 320px; }
    .name { font-weight: 600; }
    .small { font-size: 12px; }
    .ltr-text { direction: ltr; display: block; text-align: start; unicode-bidi: plaintext; }
    .num { text-align: end; font-variant-numeric: tabular-nums; }
    .center { text-align: center; padding: 24px; }
  `,
})
export class AdminCompanies {
  private readonly api = inject(Api);
  protected readonly q = signal('');
  protected readonly list = resource({ loader: () => this.api.get<AdminCompany[]>('/admin/companies') });

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const all = this.list.value() ?? [];
    return q ? all.filter((c) => c.name.toLowerCase().includes(q) || (c.nameEn ?? '').toLowerCase().includes(q) || (c.slug ?? '').includes(q)) : all;
  });

  protected readonly totals = computed(() => {
    const all = this.list.value() ?? [];
    return {
      companies: all.length,
      employees: all.reduce((s, c) => s + c.employees, 0),
      payroll: all.filter((c) => c.lastPayroll).length,
      careers: all.filter((c) => c.slug).length,
    };
  });

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
