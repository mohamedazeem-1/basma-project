import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, EgpPipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import { SETTLEMENT_LINE, TERMINATION } from '../core/labels';
import type { AssetHolding, Employee, Settlement, TerminationType } from '../core/models';

/** Screen 01-web-hr-egypt-new/06-offboarding: termination details and the settlement from the API. */
@Component({
  selector: 'app-offboarding',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe, EgpPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'إنهاء خدمة' | t: 'End of service:' }} {{ employee.value()?.fullName }}</h1>
          <span class="breadcrumb">
            <a routerLink="/app/employees">{{ 'الموظفين' | t: 'Employees' }}</a> /
            {{ employee.value()?.jobTitle || '—' }} · {{ 'من' | t: 'since' }} {{ employee.value()?.hireDate | d: 'long' }}
          </span>
        </div>
        @if (lastDay) {
          <span class="badge warning plain">{{ 'آخر يوم عمل:' | t: 'Last working day:' }} {{ lastDay | d: 'long' }}</span>
        }
      </header>

      @if (held().length) {
        <div class="alert warning assets-alert" role="status">
          <div>
            <strong>{{ 'ما زالت معه عُهد لم تُرجع:' | t: 'Assets not yet returned:' }}</strong>
            @for (h of held(); track h.assignmentId; let last = $last) { {{ h.assetName }}@if (h.serial) { ({{ h.serial }}) }@if (!last) {، } }
          </div>
          <a class="btn sm" routerLink="/app/assets">{{ 'استلمها' | t: 'Take them back' }}</a>
        </div>
      }

      <div class="grid-2">
        <section class="card">
          <h2 class="h3">{{ 'بيانات الإنهاء' | t: 'Termination details' }}</h2>
          <div class="form-grid">
            <label class="field">
              <span class="label">{{ 'نوع الإنهاء' | t: 'Type' }}</span>
              <select class="input" [(ngModel)]="type" (ngModelChange)="calculate()">
                @for (t of types; track t) {
                  <option [value]="t">{{ typeLabel(t) }}</option>
                }
              </select>
            </label>
            <label class="field">
              <span class="label">{{ 'آخر يوم عمل' | t: 'Last working day' }}</span>
              <input class="input" type="date" [(ngModel)]="lastDay" (ngModelChange)="calculate()" />
            </label>
            <label class="field">
              <span class="label">{{ 'أيام عمله في آخر شهر' | t: 'Days worked in the last month' }}</span>
              <input class="input ltr" type="number" min="0" max="31" [(ngModel)]="finalMonthDays" (ngModelChange)="calculate()" [placeholder]="'تلقائي' | t: 'Automatic'" />
            </label>
            <label class="field">
              <span class="label">{{ 'رصيد إجازات غير مستخدم' | t: 'Unused leave days' }}</span>
              <input class="input ltr" type="number" min="0" step="0.5" [(ngModel)]="unusedLeave" (ngModelChange)="calculate()" [placeholder]="'من الرصيد' | t: 'From balance'" />
            </label>
            <label class="field">
              <span class="label">{{ 'سلف متبقية عليه' | t: 'Outstanding advances' }}</span>
              <input class="input ltr" type="number" min="0" step="0.01" [(ngModel)]="advances" (ngModelChange)="calculate()" />
            </label>
          </div>
        </section>

        <section class="card">
          <h2 class="h3">{{ 'تسوية المستحقات' | t: 'Final settlement' }}</h2>
          @if (settlement(); as s) {
            <div class="kv">
              <div><span>{{ 'الأجر الشهري الإجمالي' | t: 'Monthly gross wage' }}</span><span>{{ monthly() | money }}</span></div>
              @for (l of s.lines; track l.key) {
                @if (l.amount !== 0 || l.key === 'severance') {
                  <div>
                    <span>{{ lineLabel(l.key) }}@if (l.key === 'leave_balance') { ({{ s.unusedLeaveDays }} {{ 'يوم' | t: 'days' }}) }@if (l.key === 'severance' && s.severanceMonths) { ({{ s.severanceMonths.toFixed(2) }} {{ 'شهر' | t: 'months' }}) }</span>
                    <span [class.neg]="l.amount < 0">{{ l.amount > 0 ? '+' : '' }}{{ l.amount | money }}</span>
                  </div>
                }
              }
            </div>
            <div class="net-bar"><span>{{ 'الصافي المستحق' | t: 'Net due' }}</span><span class="num">{{ s.net | egp }}</span></div>
            <p class="caption note">
              {{ 'مدة الخدمة' | t: 'Service' }} {{ s.serviceYears.toFixed(2) }} {{ 'سنة.' | t: 'years.' }}
              {{ 'يُحسب التعويض فقط عند الإنهاء لأسباب اقتصادية وفقًا لقانون العمل 14 لسنة 2025: شهر عن كل سنة من أول 5 سنوات، وشهر ونصف عن كل سنة بعدها. أي تعويض آخر يُضاف يدويًا.' | t: 'Severance is only calculated for economic termination under Labour Law 14/2025: one month per year for the first 5 years, then 1.5. Any other compensation is added manually.' }}
            </p>
          } @else if (busy()) {
            <div class="empty">{{ 'جارٍ الحساب…' | t: 'Calculating…' }}</div>
          } @else {
            <div class="empty">{{ 'اختر آخر يوم عمل لنحسب' | t: 'Pick the last working day to calculate' }}</div>
          }
          @if (error()) {
            <div class="alert danger" role="alert">{{ error() }}</div>
          }
          <div class="form-actions">
            <button class="btn primary" type="button" [disabled]="!settlement() || saving()" (click)="confirm()">{{ 'اعتماد الإنهاء' | t: 'Confirm termination' }}</button>
            <a class="btn" [routerLink]="['/app/employees', id()]">{{ 'رجوع' | t: 'Back' }}</a>
          </div>
          <p class="caption">{{ 'الاعتماد يغلق حساب الموظف على بصمة. تُصرف التسوية نفسها مع كشف رواتب آخر شهر.' | t: 'Confirming disables the employee’s Basma sign-in. The settlement is paid with the final payroll.' }}</p>
        </section>
      </div>
    </div>
  `,
  styles: `.neg { color: var(--danger); } .note { background: var(--surface-page); padding: 12px; border-radius: 10px; margin: 0; } .assets-alert { display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; } .assets-alert .btn { flex: none; }`,
})
export class Offboarding {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  readonly id = input.required<string>();

  protected readonly types = Object.keys(TERMINATION) as TerminationType[];
  protected type: TerminationType = 'resignation';
  protected lastDay = '';
  protected finalMonthDays: number | null = null;
  protected unusedLeave: number | null = null;
  protected advances: number | null = null;

  protected readonly settlement = signal<Settlement | null>(null);
  protected readonly busy = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly employee = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<Employee>(`/employees/${params}`) });
  protected readonly assets = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<AssetHolding[]>(`/employees/${params}/assets`) });
  protected readonly held = computed(() => (this.assets.value() ?? []).filter((h) => !h.returnedOn));
  protected readonly monthly = computed(() => {
    const e = this.employee.value();
    return e ? (e.basicSalary ?? 0) + (e.allowances ?? 0) : null;
  });

  private seq = 0;

  protected async calculate(): Promise<void> {
    if (!this.lastDay) return;
    const n = ++this.seq;
    this.busy.set(true);
    this.error.set(null);
    const num = (v: number | null) => (v === null || (v as unknown) === '' ? undefined : Number(v));
    try {
      const s = await this.api.post<Settlement>(`/payroll/settlement/${this.id()}`, {
        lastDay: this.lastDay,
        terminationType: this.type,
        finalMonthDaysWorked: num(this.finalMonthDays),
        unusedLeaveDays: num(this.unusedLeave),
        outstandingAdvances: num(this.advances),
      });
      if (n === this.seq) this.settlement.set(s);
    } catch (err) {
      if (n === this.seq) {
        this.settlement.set(null);
        this.error.set(errorMessage(err));
      }
    } finally {
      if (n === this.seq) this.busy.set(false);
    }
  }

  protected async confirm(): Promise<void> {
    const name = this.employee.value()?.fullName ?? '';
    if (!confirm(this.i18n.t(`تأكيد إنهاء خدمة ${name}؟`, `End ${name}'s service?`))) return;
    this.saving.set(true);
    try {
      await this.api.post(`/employees/${this.id()}/terminate`, { lastDay: this.lastDay, terminationType: this.type });
      await this.router.navigate(['/app/employees', this.id()]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected typeLabel(t: TerminationType): string {
    return this.i18n.t(...TERMINATION[t]);
  }
  protected lineLabel(k: string): string {
    const l = SETTLEMENT_LINE[k];
    return l ? this.i18n.t(...l) : k;
  }
}
