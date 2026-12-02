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
          <span class="caption">{{ 'كل المسيرات الشهرية' | t: 'All monthly payroll runs' }}</span>
        </div>
        <div class="actions">
          <button class="btn primary" (click)="openNew()">{{ '+ مسير جديد' | t: '+ New payroll run' }}</button>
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
          <h2 class="h3">{{ 'المسيرات' | t: 'Runs' }}</h2>
          <select class="input year" [ngModel]="year()" (ngModelChange)="year.set($event)" [attr.aria-label]="'السنة' | t: 'Year'">
            @for (y of years(); track y) {
              <option [value]="y">{{ y }}</option>
            }
          </select>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'المسير' | t: 'Run' }}</th>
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
                      <span class="badge warning">{{ 'مستني اعتماده' | t: 'Awaiting approval' }}</span>
                    }
                  </td>
                  <td><a class="btn ghost" [routerLink]="['/app/payroll', r.id]" (click)="$event.stopPropagation()">{{ 'افتح' | t: 'Open' }}</a></td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">
                  {{ runs.isLoading() ? ('بيحمّل…' | t: 'Loading…') : ('لسه مفيش مسيرات. ابدأ بمسير الشهر ده.' | t: 'No payroll runs yet. Start with this month.') }}
                </td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (submit)="$event.preventDefault(); create()">
        <h2 class="h3">{{ 'مسير جديد' | t: 'New payroll run' }}</h2>
        <label class="field">
          <span class="label">{{ 'الشهر' | t: 'Month' }}</span>
          <input class="input" type="month" name="period" required [(ngModel)]="period" />
          <span class="hint">{{ 'بيتحسب لكل الموظفين اللي اشتغلوا في الشهر ده. تقدر تعدّل وتعيد الحساب لحد ما تعتمده.' | t: 'Calculated for everyone employed that month. You can edit and recalculate until you approve it.' }}</span>
        </label>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy() || !period">{{ 'احسب المسير' | t: 'Calculate' }}</button>
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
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
