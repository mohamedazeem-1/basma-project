import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, EgpPipe, MoneyPipe, TPipe } from '../core/i18n';
import type { PayrollRun } from '../core/models';

/** Screen 02-web-hr/15-payroll-runs. */
@Component({
  selector: 'app-payroll-runs',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe, EgpPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'الرواتب' | t: 'Payroll' }}</h1>
          <span class="caption">{{ 'كل كشوف الرواتب الشهرية' | t: 'All monthly payroll runs' }}</span>
        </div>
        <div class="actions">
          <button class="btn" (click)="openTax()">{{ 'ملف ضريبة كسب العمل' | t: 'Salary tax file' }}</button>
          <button class="btn primary" (click)="openNew()">{{ '+ كشف رواتب جديد' | t: '+ New payroll run' }}</button>
        </div>
      </header>

      <div class="stats">
        <div class="stat">
          <div class="label">{{ 'تكلفة الرواتب الشهرية' | t: 'Monthly payroll cost' }}</div>
          <div class="value">{{ latest()?.totals?.costToCompany | egp }}</div>
          <div class="caption">{{ latest()?.period | d: 'month' }}</div>
        </div>
        <div class="stat">
          <div class="label">{{ 'صافي التحويل' | t: 'Net transfer' }}</div>
          <div class="value">{{ latest()?.totals?.net | egp }}</div>
          <div class="caption">{{ latest()?.totals?.employees ?? 0 }} {{ 'موظف' | t: 'employees' }}</div>
        </div>
        <div class="stat">
          <div class="label">{{ 'تأمينات الشركة' | t: 'Employer insurance' }}</div>
          <div class="value">{{ latest()?.totals?.employerInsurance | egp }}</div>
          <div class="caption">{{ 'حصة صاحب العمل' | t: 'Employer share' }}</div>
        </div>
      </div>

      <section class="card">
        <div class="toolbar">
          <h2 class="h3">{{ 'كشوف الرواتب' | t: 'Runs' }}</h2>
          <select class="input year" [ngModel]="year()" (ngModelChange)="year.set($event)" [attr.aria-label]="'السنة' | t: 'Year'">
            @for (y of years(); track y) {
              <option [value]="y">{{ y }}</option>
            }
          </select>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'كشف الرواتب' | t: 'Run' }}</th>
              <th class="end">{{ 'الموظفين' | t: 'Employees' }}</th>
              <th class="end">{{ 'الإجمالي' | t: 'Gross' }}</th>
              <th class="end">{{ 'صافي التحويل' | t: 'Net transfer' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
              <th></th>
            </tr></thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr class="clickable" (click)="open(r)">
                  <td class="strong">{{ r.period | d: 'month' }}</td>
                  <td class="end">{{ r.totals.employees }}</td>
                  <td class="end">{{ r.totals.gross | money }}</td>
                  <td class="end">{{ r.totals.net | money }}</td>
                  <td>
                    @if (r.status === 'approved') {
                      <span class="badge success">{{ 'معتمد' | t: 'Approved' }}</span>
                    } @else {
                      <span class="badge warning">{{ 'بانتظار الاعتماد' | t: 'Awaiting approval' }}</span>
                    }
                  </td>
                  <td><a class="btn ghost" [routerLink]="['/app/payroll', r.id]" (click)="$event.stopPropagation()">{{ 'افتح' | t: 'Open' }}</a></td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">
                  {{ runs.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد كشوف رواتب بعد. ابدأ بكشف رواتب هذا الشهر.' | t: 'No payroll runs yet. Start with this month.') }}
                </td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (submit)="$event.preventDefault(); create()">
        <h2 class="h3">{{ 'كشف رواتب جديد' | t: 'New payroll run' }}</h2>
        <label class="field">
          <span class="label">{{ 'الشهر' | t: 'Month' }}</span>
          <input class="input" type="month" name="period" required [(ngModel)]="period" />
          <span class="hint">{{ 'يُحسب لكل الموظفين الذين عملوا في هذا الشهر. يمكنك التعديل وإعادة الحساب حتى تعتمده.' | t: 'Calculated for everyone employed that month. You can edit and recalculate until you approve it.' }}</span>
        </label>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy() || !period">{{ 'احسب كشف الرواتب' | t: 'Calculate' }}</button>
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>

    <dialog #taxDialog class="card dialog">
      <form (submit)="$event.preventDefault(); taxFile()">
        <h2 class="h3">{{ 'ملف ضريبة كسب العمل' | t: 'Salary tax file' }}</h2>
        <p class="caption">{{ 'أرقام الإقرار الربع سنوي (نموذج 4) لكل موظف من كشوف الرواتب المعتمدة في الربع.' | t: 'Figures for the quarterly salary tax return (Form 4) per employee, from the approved runs of the quarter.' }}</p>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'السنة' | t: 'Year' }}</span>
            <select class="input" name="ty" [(ngModel)]="taxYear">@for (y of years(); track y) { <option [value]="y">{{ y }}</option> }</select>
          </label>
          <label class="field"><span class="label">{{ 'الربع' | t: 'Quarter' }}</span>
            <select class="input" name="tq" [(ngModel)]="taxQuarter">
              <option [value]="1">{{ 'الأول (يناير–مارس)' | t: 'Q1 (Jan–Mar)' }}</option>
              <option [value]="2">{{ 'الثاني (أبريل–يونيو)' | t: 'Q2 (Apr–Jun)' }}</option>
              <option [value]="3">{{ 'الثالث (يوليو–سبتمبر)' | t: 'Q3 (Jul–Sep)' }}</option>
              <option [value]="4">{{ 'الرابع (أكتوبر–ديسمبر)' | t: 'Q4 (Oct–Dec)' }}</option>
            </select>
          </label>
        </div>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy()">{{ 'تنزيل الملف' | t: 'Download' }}</button>
          <button class="btn" type="button" (click)="taxDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .year { width: auto; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(480px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
  `,
})
export class PayrollRuns {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected readonly runs = resource({ loader: () => this.api.get<PayrollRun[]>('/payroll/runs') });
  protected readonly latest = computed(() => this.runs.value()?.[0] ?? null);
  protected readonly years = computed(() => {
    const ys = new Set((this.runs.value() ?? []).map((r) => r.period.slice(0, 4)));
    ys.add(String(new Date().getFullYear()));
    return [...ys].sort().reverse();
  });
  protected readonly year = signal(String(new Date().getFullYear()));
  protected readonly rows = computed(() => (this.runs.value() ?? []).filter((r) => r.period.startsWith(this.year())));

  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  protected period = new Date().toISOString().slice(0, 7);
  private readonly taxDialog = viewChild.required<ElementRef<HTMLDialogElement>>('taxDialog');
  protected taxYear = String(new Date().getFullYear());
  protected taxQuarter = String(Math.floor(new Date().getMonth() / 3) + 1);

  protected openTax(): void {
    this.error.set(null);
    this.taxDialog().nativeElement.showModal();
  }

  protected async taxFile(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.download(`/payroll/tax-file?year=${this.taxYear}&quarter=${this.taxQuarter}`, `basma-salary-tax-${this.taxYear}-Q${this.taxQuarter}.csv`);
      this.taxDialog().nativeElement.close();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected open(r: PayrollRun): void {
    void this.router.navigate(['/app/payroll', r.id]);
  }

  protected openNew(): void {
    this.error.set(null);
    this.newDialog().nativeElement.showModal();
  }

  protected async create(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const existing = this.runs.value()?.find((r) => r.period === this.period);
      // Recalculating keeps the run's saved adjustments.
      const run = await this.api.post<PayrollRun>('/payroll/runs', { period: this.period, adjustments: existing?.adjustments ?? [] });
      this.newDialog().nativeElement.close();
      await this.router.navigate(['/app/payroll', run.id]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
