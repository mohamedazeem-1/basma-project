import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, EgpPipe, I18n, InitialsPipe, MoneyPipe, TPipe } from '../core/i18n';
import { WARNING } from '../core/labels';
import type { PayrollAdjustment, PayrollRun } from '../core/models';

/** Screen 02-web-hr/17-payroll-employee: one employee's month inside a run. */
@Component({
  selector: 'app-payslip',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe, EgpPipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (line(); as l) {
      <div class="page">
        <header class="page-header">
          <div class="titles">
            <h1 class="h1">{{ 'تفاصيل الراتب' | t: 'Pay details' }}</h1>
            <span class="breadcrumb">
              <a [routerLink]="['/app/payroll', runId()]">{{ 'كشف رواتب' | t: 'Payroll' }} {{ run.value()?.period | d: 'month' }}</a> / {{ l.employeeName }}
            </span>
          </div>
          <div class="actions">
            <a class="btn sm" [class.off]="!prev()" [routerLink]="prev() ? ['/app/payroll', runId(), 'employees', prev()] : null" [attr.aria-disabled]="!prev()">‹ {{ 'السابق' | t: 'Previous' }}</a>
            <a class="btn sm" [class.off]="!next()" [routerLink]="next() ? ['/app/payroll', runId(), 'employees', next()] : null" [attr.aria-disabled]="!next()">{{ 'التالي' | t: 'Next' }} ›</a>
          </div>
        </header>

        <section class="card hero">
          <a class="person" [routerLink]="['/app/employees', l.employeeId]">
            <span class="avatar">{{ l.employeeName | initials }}</span>
            <div><span class="name">{{ l.employeeName }}</span><span class="sub">{{ l.employeeCode }}</span></div>
          </a>
          <div class="grow"></div>
          @if (run.value()?.status === 'approved') {
            <span class="badge success">{{ 'معتمد' | t: 'Approved' }}</span>
          } @else {
            <span class="badge accent">{{ 'جاهز' | t: 'Ready' }}</span>
            <button class="btn sm" (click)="openEdit()">{{ 'تعديل يدوي' | t: 'Manual adjustment' }}</button>
          }
        </section>

        <div class="grid-3">
          <section class="card">
            <h2 class="h3">{{ 'المستحقات' | t: 'Earnings' }}</h2>
            <div class="kv">
              <div><span>{{ 'الأساسي + البدلات' | t: 'Basic + allowances' }}@if (l.paidDays < divisor()) { ({{ l.paidDays }} {{ 'يوم' | t: 'days' }}) }</span><span>{{ l.fixedPay | money }}</span></div>
              @if (l.unpaidLeaveDeduction) {
                <div><span>{{ 'إجازة بدون راتب' | t: 'Unpaid leave' }} ({{ l.unpaidLeaveDays }} {{ 'يوم' | t: 'days' }})</span><span class="neg">−{{ l.unpaidLeaveDeduction | money }}</span></div>
              }
              @if (l.absenceDeduction) {
                <div><span>{{ 'غياب' | t: 'Absence' }} ({{ l.absentDays }} {{ 'يوم' | t: 'days' }})</span><span class="neg">−{{ l.absenceDeduction | money }}</span></div>
              }
              <div><span>{{ 'ساعات إضافية' | t: 'Overtime' }}@if (overtimeHours()) { ({{ overtimeHours() }} {{ 'ساعة' | t: 'h' }}) }</span><span>{{ l.overtime ? '+' : '' }}{{ l.overtime | money }}</span></div>
              @if (overtimeHours()) {
                <div class="sub-kv">
                  <span>{{ 'نهاري' | t: 'Day' }} {{ l.overtimeDayHours }} · {{ 'ليلي' | t: 'Night' }} {{ l.overtimeNightHours }} · {{ 'راحة وعطلات' | t: 'Rest days and holidays' }} {{ l.overtimeRestHours }}</span>
                  <span>{{ overtimeSource() }}</span>
                </div>
              }
              <div><span>{{ 'مكافأة' | t: 'Bonus' }}</span><span>{{ l.bonus ? '+' : '' }}{{ l.bonus | money }}</span></div>
              <div class="total"><span>{{ 'الإجمالي' | t: 'Gross' }}</span><span>{{ l.gross | money }}</span></div>
            </div>
          </section>
          <section class="card">
            <h2 class="h3">{{ 'الخصومات' | t: 'Deductions' }}</h2>
            <div class="kv">
              <div><span>{{ 'التأمينات الاجتماعية · حصة الموظف' | t: 'Social insurance · employee' }}</span><span>{{ l.employeeInsurance | money }}</span></div>
              <div><span>{{ 'ضريبة كسب العمل' | t: 'Salary tax' }}</span><span>{{ l.incomeTax | money }}</span></div>
              <div><span>{{ 'صندوق الشهداء' | t: 'Martyrs Fund' }}</span><span>{{ l.martyrsFund | money }}</span></div>
              @if (l.loanDeduction) {
                <div><span>{{ 'قسط سلفة' | t: 'Loan instalment' }}</span><span>{{ l.loanDeduction | money }}</span></div>
              }
              @if (l.penaltyDeduction) {
                <div><span>{{ 'جزاءات' | t: 'Penalties' }} ({{ l.penaltyDays }} {{ 'يوم' | t: 'days' }})</span><span>{{ l.penaltyDeduction | money }}</span></div>
              }
              <div><span>{{ 'خصومات أخرى' | t: 'Other deductions' }}</span><span>{{ l.otherDeductions | money }}</span></div>
              <div class="total"><span>{{ 'الإجمالي' | t: 'Total' }}</span><span>{{ l.totalDeductions | money }}</span></div>
            </div>
          </section>
          <section class="card">
            <h2 class="h3">{{ 'على الشركة' | t: 'Employer cost' }}</h2>
            <div class="kv">
              <div><span>{{ 'أجر الاشتراك التأميني' | t: 'Insurable wage' }}</span><span>{{ l.insurableWage | money }}</span></div>
              <div><span>{{ 'التأمينات · حصة صاحب العمل' | t: 'Insurance · employer share' }}</span><span>{{ l.employerInsurance | money }}</span></div>
              <div class="total"><span>{{ 'تكلفة الموظف على الشركة' | t: 'Cost to company' }}</span><span>{{ l.costToCompany | money }}</span></div>
            </div>
            @for (w of l.warnings; track w.code) {
              @if (w.code !== 'RULE_NEEDS_REVIEW') {
                <div class="alert" [class.warning]="w.code === 'BELOW_MINIMUM_WAGE'" [class.info]="w.code !== 'BELOW_MINIMUM_WAGE'">{{ warningText(w.code, w.message) }}</div>
              }
            }
          </section>
        </div>

        <div class="net-bar"><span>{{ 'صافي التحويل' | t: 'Net transfer' }}</span><span class="num">{{ l.net | egp }}</span></div>
      </div>
    }

    <dialog #editDialog class="card dialog">
      <form (submit)="$event.preventDefault(); saveEdit()">
        <h2 class="h3">{{ 'تعديل يدوي' | t: 'Manual adjustment' }} · {{ line()?.employeeName }}</h2>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'ساعات إضافية نهاري' | t: 'Day overtime hours' }}</span><input class="input ltr" type="number" min="0" max="200" step="0.5" name="d" [(ngModel)]="adj.overtimeDayHours" /></label>
          <label class="field"><span class="label">{{ 'ساعات إضافية ليلي' | t: 'Night overtime hours' }}</span><input class="input ltr" type="number" min="0" max="200" step="0.5" name="n" [(ngModel)]="adj.overtimeNightHours" /></label>
          <label class="field"><span class="label">{{ 'ساعات يوم راحة / إجازة رسمية' | t: 'Rest day / holiday hours' }}</span><input class="input ltr" type="number" min="0" max="200" step="0.5" name="r" [(ngModel)]="adj.overtimeRestDayHours" /></label>
          <label class="field"><span class="label">{{ 'مكافأة (ج.م)' | t: 'Bonus (EGP)' }}</span><input class="input ltr" type="number" min="0" step="0.01" name="b" [(ngModel)]="adj.bonus" /></label>
          <label class="field"><span class="label">{{ 'خصومات أخرى (ج.م)' | t: 'Other deductions (EGP)' }}</span><input class="input ltr" type="number" min="0" step="0.01" name="o" [(ngModel)]="adj.otherDeductions" /></label>
        </div>
        <p class="caption">{{ 'نسب الإضافي من حزمة قوانين مصر. سيُعاد حساب كشف الرواتب بعد الحفظ.' | t: 'Overtime premiums come from the Egypt rule pack. The run is recalculated on save.' }}</p>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy()">{{ 'احفظ وأعد الحساب' | t: 'Save and recalculate' }}</button>
          <button class="btn" type="button" (click)="editDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .sub-kv { font-size: 13px; color: var(--ink-muted, var(--muted)); display: flex; justify-content: space-between; gap: 8px; margin-top: -6px; }
    .hero { flex-direction: row; align-items: center; flex-wrap: wrap; }
    .grow { flex-grow: 1; }
    .neg { color: var(--danger); }
    .off { opacity: 0.4; pointer-events: none; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(600px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
  `,
})
export class Payslip {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  readonly runId = input.required<string>();
  readonly employeeId = input.required<string>();

  protected readonly run = resource({ params: () => this.runId(), loader: ({ params }) => this.api.get<PayrollRun>(`/payroll/runs/${params}`) });
  private readonly lines = computed(() => this.run.value()?.lines ?? []);
  private readonly index = computed(() => this.lines().findIndex((l) => l.employeeId === this.employeeId()));
  protected readonly line = computed(() => this.lines()[this.index()] ?? null);
  protected readonly prev = computed(() => this.lines()[this.index() - 1]?.employeeId ?? null);
  protected readonly next = computed(() => this.lines()[this.index() + 1]?.employeeId ?? null);
  protected readonly divisor = computed(() => this.auth.company()?.settings.dailyDivisor ?? 30);
  private readonly savedAdj = computed(() => this.run.value()?.adjustments.find((a) => a.employeeId === this.employeeId()));
  protected readonly overtimeHours = computed(() => {
    const l = this.line();
    return l ? Math.round(((l.overtimeDayHours ?? 0) + (l.overtimeNightHours ?? 0) + (l.overtimeRestHours ?? 0)) * 100) / 100 : 0;
  });
  /** Hours typed in for this run, or worked out from attendance. */
  protected readonly overtimeSource = computed(() => {
    const a = this.savedAdj();
    const manual = a && (a.overtimeDayHours !== undefined || a.overtimeNightHours !== undefined || a.overtimeRestDayHours !== undefined);
    return manual ? this.i18n.t('معدّلة يدويًا', 'entered by hand') : this.i18n.t('من الحضور', 'from attendance');
  });

  private readonly editDialog = viewChild.required<ElementRef<HTMLDialogElement>>('editDialog');
  protected adj: Omit<PayrollAdjustment, 'employeeId'> = {};
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected warningText(code: string, fallback: string): string {
    const text: Record<string, [string, string]> = {
      INSURABLE_WAGE_CAPPED: ['حُسب أجر الاشتراك على الحد الأقصى للتأمينات.', 'Insurable wage is capped at the legal maximum.'],
      INSURABLE_WAGE_RAISED_TO_MINIMUM: ['رُفع أجر الاشتراك إلى الحد الأدنى للتأمينات.', 'Insurable wage was raised to the legal minimum.'],
    };
    const t = text[code] ?? WARNING[code];
    return t ? this.i18n.t(...t) : fallback;
  }

  protected openEdit(): void {
    const { employeeId: _, ...rest } = this.savedAdj() ?? { employeeId: '' };
    this.adj = { ...rest };
    this.error.set(null);
    this.editDialog().nativeElement.showModal();
  }

  protected async saveEdit(): Promise<void> {
    const run = this.run.value();
    if (!run) return;
    const clean: PayrollAdjustment = { employeeId: this.employeeId() };
    for (const [k, v] of Object.entries(this.adj)) {
      if (v !== null && v !== undefined && (v as unknown) !== '' && Number(v) > 0) (clean as unknown as Record<string, number>)[k] = Number(v);
    }
    const others = run.adjustments.filter((a) => a.employeeId !== this.employeeId());
    const adjustments = Object.keys(clean).length > 1 ? [...others, clean] : others;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.post('/payroll/runs', { period: run.period, adjustments });
      this.editDialog().nativeElement.close();
      this.run.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
