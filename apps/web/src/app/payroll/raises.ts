import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import type { RaiseCandidate } from '../core/models';

interface Row extends RaiseCandidate {
  selected: boolean;
  amount: number;
}

/**
 * Payroll → annual raise. Labour Law 14/2025: at least 3% of the insurable wage a year after a
 * year of service. Basma suggests the minimum; HR can give more, never less.
 */
@Component({
  selector: 'app-raises',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'العلاوة السنوية' | t: 'Annual raise' }}</h1>
          <span class="caption">{{ 'قانون العمل 14/2025: علاوة دورية لا تقل عن 3% من أجر الاشتراك التأميني' | t: 'Labour Law 14/2025: a periodic raise of at least 3% of the insurable wage' }}</span>
        </div>
      </header>

      <section class="card">
        <div class="toolbar">
          <label class="field date"><span class="label">{{ 'تاريخ الاستحقاق' | t: 'Effective date' }}</span>
            <input class="input" type="date" name="eff" [ngModel]="date()" (ngModelChange)="date.set($event)" />
          </label>
          <div class="chips" role="group">
            <button class="chip" type="button" [attr.aria-pressed]="!showAll()" (click)="showAll.set(false)">{{ 'المستحقين' | t: 'Due' }}</button>
            <button class="chip" type="button" [attr.aria-pressed]="showAll()" (click)="showAll.set(true)">{{ 'الكل' | t: 'Everyone' }}</button>
          </div>
        </div>

        @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
        @if (done()) { <div class="alert success" role="status">{{ done() }}</div> }

        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th><input type="checkbox" [checked]="allSelected()" (change)="selectAll($any($event.target).checked)" [attr.aria-label]="'اختيار الكل' | t: 'Select all'" /></th>
              <th>{{ 'الموظف' | t: 'Employee' }}</th>
              <th>{{ 'التعيين' | t: 'Hired' }}</th>
              <th class="end">{{ 'الأساسي' | t: 'Basic' }}</th>
              <th class="end">{{ 'أجر الاشتراك' | t: 'Insurable wage' }}</th>
              <th class="end">{{ 'الحد الأدنى' | t: 'Minimum' }}</th>
              <th class="end">{{ 'العلاوة' | t: 'Raise' }}</th>
              <th class="end">{{ 'الأساسي الجديد' | t: 'New basic' }}</th>
            </tr></thead>
            <tbody>
              @for (r of visible(); track r.employeeId) {
                <tr [class.muted]="!r.eligible">
                  <td><input type="checkbox" [disabled]="!r.eligible" [(ngModel)]="r.selected" [name]="'s' + r.employeeId" (ngModelChange)="touch()" /></td>
                  <td>
                    <a [routerLink]="['/app/employees', r.employeeId]">{{ r.fullName }}</a> <span class="caption">{{ r.code }}</span>
                    @if (!r.eligible) { <div class="caption">{{ 'لم يكمل سنة بعد' | t: 'Under a year of service' }}</div> }
                    @else if (r.raisedThisYear) { <div class="caption warn">{{ 'حصل على علاوة' | t: 'Raised on' }} {{ r.lastRaiseDate | d: 'date' }}</div> }
                  </td>
                  <td>{{ r.hireDate | d: 'date' }}</td>
                  <td class="end">{{ r.basicSalary | money }}</td>
                  <td class="end">{{ r.insurableWage | money }}</td>
                  <td class="end">{{ r.minimumRaise | money }}</td>
                  <td class="end">
                    <input class="input ltr amount" type="number" step="0.01" [min]="r.minimumRaise" [disabled]="!r.eligible" [(ngModel)]="r.amount" [name]="'a' + r.employeeId" (ngModelChange)="touch()" [class.bad]="r.selected && r.amount < r.minimumRaise" />
                  </td>
                  <td class="end strong">{{ r.basicSalary + (r.selected ? +r.amount || 0 : 0) | money }}</td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="empty">{{ list.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا يوجد مستحق في هذا التاريخ' | t: 'Nobody is due on this date') }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        <div class="row-end summary">
          <span class="caption">{{ selected().length }} {{ 'موظف' | t: 'employees' }} · {{ 'زيادة شهرية' | t: 'monthly increase' }} {{ increase() | money }}</span>
          <button class="btn primary" type="button" [disabled]="busy() || !selected().length || invalid()" (click)="apply()">{{ 'طبّق العلاوة' | t: 'Apply raise' }}</button>
        </div>
        <p class="caption">{{ 'تُضاف العلاوة إلى الأساسي من الآن، وتُسجَّل في سجل الراتب. إذا كان أجر الاشتراك محددًا يدويًا فإنه يزيد بنفس المبلغ.' | t: 'The raise is added to the basic salary now and kept in the salary history. A manually set insurable wage goes up by the same amount.' }}</p>
      </section>
    </div>
  `,
  styles: `
    .date { max-width: 220px; }
    .muted td { opacity: 0.6; }
    .strong { font-weight: 600; }
    .warn { color: var(--warning); }
    .amount { width: 120px; text-align: end; }
    .amount.bad { border-color: var(--danger); }
    .summary { align-items: center; gap: 16px; margin-top: 12px; }
  `,
})
export class Raises {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly date = signal(new Date().toISOString().slice(0, 10));
  protected readonly showAll = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);
  /** Bumped when a row changes (rows are plain objects edited in place). */
  private readonly version = signal(0);

  protected readonly list = resource({
    params: () => this.date(),
    loader: async ({ params }) =>
      (await this.api.get<RaiseCandidate[]>('/raises/annual', { date: params })).map<Row>((c) => ({
        ...c,
        selected: c.eligible && !c.raisedThisYear,
        amount: c.minimumRaise,
      })),
  });
  protected readonly visible = computed(() => (this.list.value() ?? []).filter((r) => this.showAll() || r.eligible));
  protected readonly selected = computed(() => {
    this.version();
    return (this.list.value() ?? []).filter((r) => r.eligible && r.selected);
  });
  protected readonly allSelected = computed(() => {
    const due = (this.list.value() ?? []).filter((r) => r.eligible);
    return due.length > 0 && this.selected().length === due.length;
  });
  protected readonly increase = computed(() => this.selected().reduce((s, r) => s + (Number(r.amount) || 0), 0));
  protected readonly invalid = computed(() => this.selected().some((r) => !(Number(r.amount) >= r.minimumRaise)));

  protected touch(): void {
    this.version.update((v) => v + 1);
  }

  protected selectAll(on: boolean): void {
    for (const r of this.list.value() ?? []) if (r.eligible) r.selected = on;
    this.touch();
  }

  protected async apply(): Promise<void> {
    const items = this.selected().map((r) => ({ employeeId: r.employeeId, amount: Number(r.amount) }));
    const msg = this.i18n.t(`تطبيق العلاوة على ${items.length} موظف من ${this.date()}؟`, `Apply the raise to ${items.length} employees from ${this.date()}?`);
    if (!confirm(msg)) return;
    this.busy.set(true);
    this.error.set(null);
    this.done.set(null);
    try {
      const r = await this.api.post<{ applied: number }>('/raises/annual', { effectiveDate: this.date(), items });
      this.done.set(this.i18n.t(`طُبّقت العلاوة على ${r.applied} موظف`, `Raise applied to ${r.applied} employees`));
      this.list.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
