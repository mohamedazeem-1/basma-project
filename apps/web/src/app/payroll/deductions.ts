import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import type { DeductionWarning, Employee, Loan, Penalty } from '../core/models';

type Tab = 'loans' | 'penalties';

const WARNING_TEXT: Record<DeductionWarning['code'], [string, string]> = {
  LOAN_OVER_10_PERCENT: ['القسط أكثر من 10% من الراتب، والقانون يحدد ما يُخصم للسلف كل شهر', 'The instalment is over 10% of the wage; the law limits monthly loan deductions'],
  NOT_INVESTIGATED: ['يجب إبلاغ الموظف كتابةً وسماع أقواله قبل الجزاء', 'The employee must be told in writing and heard before a penalty'],
  PENALTY_OVER_MONTH_LIMIT: ['تجاوزت جزاءات الشهر أجر 5 أيام، وسيأخذ كشف الرواتب 5 أيام فقط', "This month's penalties exceed 5 days' wage; payroll takes 5 days at most"],
};

function thisMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Payroll → loans, advances and penalties: added here, taken by the payroll run of their month. */
@Component({
  selector: 'app-deductions',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'السلف والجزاءات' | t: 'Loans and penalties' }}</h1>
          <span class="caption">{{ 'تُخصم تلقائيًا في كشف رواتب الشهر بعد الضريبة' | t: 'Taken automatically by the month’s payroll, after tax' }}</span>
        </div>
        <div class="actions">
          @if (tab() === 'loans') {
            <button class="btn primary" type="button" (click)="openLoan()">{{ '+ سلفة' | t: '+ Loan or advance' }}</button>
          } @else {
            <button class="btn primary" type="button" (click)="openPenalty()">{{ '+ جزاء' | t: '+ Penalty' }}</button>
          }
        </div>
      </header>

      @if (canPenalise()) {
        <nav class="tabs" role="tablist">
          <button role="tab" [attr.aria-selected]="tab() === 'loans'" (click)="tab.set('loans')">{{ 'السلف' | t: 'Loans' }}</button>
          <button role="tab" [attr.aria-selected]="tab() === 'penalties'" (click)="tab.set('penalties')">{{ 'الجزاءات' | t: 'Penalties' }}</button>
        </nav>
      }

      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }
      @if (notice().length) {
        <div class="alert warning" role="status">
          @for (n of notice(); track n) { <div>{{ n }}</div> }
        </div>
      }

      @if (tab() === 'loans') {
        <section class="card">
          <div class="toolbar">
            <div class="chips" role="group">
              <button class="chip" type="button" [attr.aria-pressed]="!showDone()" (click)="showDone.set(false)">{{ 'الجارية' | t: 'Open' }}</button>
              <button class="chip" type="button" [attr.aria-pressed]="showDone()" (click)="showDone.set(true)">{{ 'الكل' | t: 'All' }}</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th>{{ 'الموظف' | t: 'Employee' }}</th>
                <th>{{ 'النوع' | t: 'Type' }}</th>
                <th class="end">{{ 'المبلغ' | t: 'Amount' }}</th>
                <th class="end">{{ 'القسط' | t: 'Instalment' }}</th>
                <th>{{ 'من شهر' | t: 'From' }}</th>
                <th class="end">{{ 'تم الخصم' | t: 'Taken' }}</th>
                <th class="end">{{ 'المتبقي' | t: 'Left' }}</th>
                <th></th>
              </tr></thead>
              <tbody>
                @for (l of loanRows(); track l.id) {
                  <tr [class.muted]="l.status === 'cancelled' || !l.remaining">
                    <td><a [routerLink]="['/app/employees', l.employeeId]">{{ l.employeeName }}</a> <span class="caption">{{ l.employeeCode }}</span>
                      @if (l.note) { <div class="caption">{{ l.note }}</div> }
                    </td>
                    <td>{{ l.kind === 'advance' ? ('سلفة مقدّمة' | t: 'Advance') : ('سلفة بأقساط' | t: 'Loan') }}</td>
                    <td class="end">{{ l.amount | money }}</td>
                    <td class="end">{{ l.installment | money }}</td>
                    <td>{{ l.startPeriod | d: 'month' }}</td>
                    <td class="end">
                      {{ l.paid | money }}
                      @if (l.pending) { <div class="caption">+ {{ l.pending | money }} {{ 'في كشف رواتب غير معتمد' | t: 'in a draft run' }}</div> }
                    </td>
                    <td class="end strong">{{ l.remaining | money }}</td>
                    <td class="end">
                      @if (l.status === 'cancelled') {
                        <span class="badge">{{ 'متوقفة' | t: 'Stopped' }}</span>
                      } @else if (!l.remaining) {
                        <span class="badge success">{{ 'تم السداد' | t: 'Paid off' }}</span>
                      } @else {
                        <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="cancelLoan(l)">{{ 'أوقفها' | t: 'Stop' }}</button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="8" class="empty">{{ loans.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد سلف' | t: 'No loans') }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @else {
        <section class="card">
          <div class="toolbar">
            <label class="field month"><span class="label">{{ 'شهر كشف الرواتب' | t: 'Payroll month' }}</span>
              <input class="input" type="month" [ngModel]="period()" (ngModelChange)="period.set($event)" name="pf" />
            </label>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th>{{ 'الموظف' | t: 'Employee' }}</th>
                <th>{{ 'التاريخ' | t: 'Date' }}</th>
                <th>{{ 'السبب' | t: 'Reason' }}</th>
                <th class="end">{{ 'الخصم' | t: 'Deduction' }}</th>
                <th>{{ 'التحقيق' | t: 'Hearing' }}</th>
                <th></th>
              </tr></thead>
              <tbody>
                @for (p of penalties.value() ?? []; track p.id) {
                  <tr [class.muted]="p.status === 'cancelled'">
                    <td><a [routerLink]="['/app/employees', p.employeeId]">{{ p.employeeName }}</a> <span class="caption">{{ p.employeeCode }}</span></td>
                    <td>{{ p.incidentDate | d: 'date' }}</td>
                    <td>{{ p.reason }}</td>
                    <td class="end">
                      @if (p.days) { {{ p.days }} {{ 'يوم' | t: 'days' }} } @else { {{ p.amount | money }} }
                    </td>
                    <td>
                      @if (p.investigated) { <span class="badge success">{{ 'تم سماع أقواله' | t: 'Heard' }}</span> }
                      @else { <span class="badge warning">{{ 'بدون تحقيق' | t: 'Not heard' }}</span> }
                    </td>
                    <td class="end">
                      @if (p.status === 'cancelled') {
                        <span class="badge">{{ 'ملغي' | t: 'Cancelled' }}</span>
                      } @else if (p.locked) {
                        <span class="caption">{{ 'تم اعتماد كشف الرواتب' | t: 'Payroll approved' }}</span>
                      } @else {
                        <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="cancelPenalty(p)">{{ 'إلغاء' | t: 'Cancel' }}</button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="empty">{{ penalties.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد جزاءات في هذا الشهر' | t: 'No penalties this month') }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          <p class="caption">{{ 'القانون: يكون الجزاء بعد إبلاغ الموظف كتابةً وسماع أقواله، ولا يزيد ما يُخصم في الشهر على أجر 5 أيام.' | t: 'The law: a penalty follows written notice and hearing the employee, and no more than 5 days’ wage is deducted in a month.' }}</p>
        </section>
      }
    </div>

    <dialog #loanDialog class="card dialog">
      <form (ngSubmit)="saveLoan()" #lf="ngForm">
        <h2 class="h3">{{ 'سلفة جديدة' | t: 'New loan or advance' }}</h2>
        <label class="field"><span class="label">{{ 'الموظف' | t: 'Employee' }}</span>
          <select class="input" name="le" required [(ngModel)]="loan.employeeId">
            <option value="" disabled>{{ 'اختر' | t: 'Choose' }}</option>
            @for (e of active(); track e.id) { <option [value]="e.id">{{ e.fullName }} · {{ e.code }}</option> }
          </select>
        </label>
        <div class="chips" role="radiogroup">
          <button class="chip" type="button" [attr.aria-pressed]="loan.kind === 'loan'" (click)="loan.kind = 'loan'">{{ 'بأقساط' | t: 'In instalments' }}</button>
          <button class="chip" type="button" [attr.aria-pressed]="loan.kind === 'advance'" (click)="loan.kind = 'advance'">{{ 'مقدّم من الراتب (مرة واحدة)' | t: 'Salary advance (one deduction)' }}</button>
        </div>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'المبلغ (ج.م)' | t: 'Amount (EGP)' }}</span><input class="input ltr" type="number" min="1" step="0.01" name="la" required [(ngModel)]="loan.amount" /></label>
          @if (loan.kind === 'loan') {
            <label class="field"><span class="label">{{ 'عدد الأقساط' | t: 'Instalments' }}</span><input class="input ltr" type="number" min="1" max="120" name="li" required [(ngModel)]="loan.installments" /></label>
          }
          <label class="field"><span class="label">{{ 'أول شهر خصم' | t: 'First month' }}</span><input class="input" type="month" name="ls" required [(ngModel)]="loan.startPeriod" /></label>
        </div>
        @if (loan.kind === 'loan' && loan.amount && loan.installments) {
          <p class="caption">{{ 'القسط' | t: 'Instalment' }}: {{ loanInstallment() | money }} {{ 'ج.م في الشهر' | t: 'EGP a month' }}</p>
        }
        <label class="field"><span class="label">{{ 'ملاحظة' | t: 'Note' }}</span><input class="input" name="ln" maxlength="300" [(ngModel)]="loan.note" /></label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="loanDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || lf.invalid">{{ 'حفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>

    <dialog #penaltyDialog class="card dialog">
      <form (ngSubmit)="savePenalty()" #pf="ngForm">
        <h2 class="h3">{{ 'جزاء جديد' | t: 'New penalty' }}</h2>
        <label class="field"><span class="label">{{ 'الموظف' | t: 'Employee' }}</span>
          <select class="input" name="pe" required [(ngModel)]="penalty.employeeId">
            <option value="" disabled>{{ 'اختر' | t: 'Choose' }}</option>
            @for (e of active(); track e.id) { <option [value]="e.id">{{ e.fullName }} · {{ e.code }}</option> }
          </select>
        </label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'تاريخ المخالفة' | t: 'Date of the incident' }}</span><input class="input" type="date" name="pd" required [(ngModel)]="penalty.incidentDate" /></label>
          <label class="field"><span class="label">{{ 'يُخصم في كشف رواتب' | t: 'Deduct in payroll of' }}</span><input class="input" type="month" name="pp" [(ngModel)]="penalty.period" /></label>
        </div>
        <label class="field"><span class="label">{{ 'السبب' | t: 'Reason' }}</span><input class="input" name="pr" required minlength="3" maxlength="500" [(ngModel)]="penalty.reason" /></label>
        <div class="chips" role="radiogroup">
          <button class="chip" type="button" [attr.aria-pressed]="penalty.by === 'days'" (click)="penalty.by = 'days'">{{ 'أيام من الأجر' | t: 'Days of wage' }}</button>
          <button class="chip" type="button" [attr.aria-pressed]="penalty.by === 'amount'" (click)="penalty.by = 'amount'">{{ 'مبلغ' | t: 'Amount' }}</button>
        </div>
        @if (penalty.by === 'days') {
          <label class="field"><span class="label">{{ 'عدد الأيام' | t: 'Days' }}</span><input class="input ltr" type="number" min="0.5" max="30" step="0.5" name="pdy" required [(ngModel)]="penalty.days" /></label>
        } @else {
          <label class="field"><span class="label">{{ 'المبلغ (ج.م)' | t: 'Amount (EGP)' }}</span><input class="input ltr" type="number" min="1" step="0.01" name="pam" required [(ngModel)]="penalty.amount" /></label>
        }
        <label class="check"><input type="checkbox" name="pi" [(ngModel)]="penalty.investigated" />{{ 'تم إبلاغ الموظف كتابةً وسماع أقواله' | t: 'The employee was told in writing and heard' }}</label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="penaltyDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || pf.invalid">{{ 'حفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .muted td { opacity: 0.6; }
    .strong { font-weight: 600; }
    .month { max-width: 220px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
  `,
})
export class Deductions {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  protected readonly tab = signal<Tab>('loans');
  protected readonly canPenalise = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly showDone = signal(false);
  protected readonly period = signal(thisMonth());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string[]>([]);

  protected readonly loans = resource({ loader: () => this.api.get<Loan[]>('/loans') });
  protected readonly loanRows = computed(() => (this.loans.value() ?? []).filter((l) => this.showDone() || (l.status === 'active' && l.remaining > 0)));
  protected readonly penalties = resource({
    params: () => (this.tab() === 'penalties' ? this.period() : undefined),
    loader: ({ params }) => this.api.get<Penalty[]>('/penalties', { period: params }),
  });
  private readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly active = computed(() => (this.employees.value() ?? []).filter((e) => e.status === 'active'));

  private readonly loanDialog = viewChild.required<ElementRef<HTMLDialogElement>>('loanDialog');
  private readonly penaltyDialog = viewChild.required<ElementRef<HTMLDialogElement>>('penaltyDialog');

  protected loan = { employeeId: '', kind: 'loan' as 'loan' | 'advance', amount: null as number | null, installments: 6 as number | null, startPeriod: thisMonth(), note: '' };
  protected penalty = {
    employeeId: '',
    incidentDate: new Date().toISOString().slice(0, 10),
    period: '',
    reason: '',
    by: 'days' as 'days' | 'amount',
    days: 1 as number | null,
    amount: null as number | null,
    investigated: false,
  };

  protected loanInstallment(): number {
    const a = Number(this.loan.amount);
    const n = Number(this.loan.installments);
    return n > 0 ? Math.ceil((a / n) * 100) / 100 : 0;
  }

  protected openLoan(): void {
    this.formError.set(null);
    this.loan = { employeeId: '', kind: 'loan', amount: null, installments: 6, startPeriod: thisMonth(), note: '' };
    this.loanDialog().nativeElement.showModal();
  }

  protected openPenalty(): void {
    this.formError.set(null);
    this.penalty = { employeeId: '', incidentDate: new Date().toISOString().slice(0, 10), period: '', reason: '', by: 'days', days: 1, amount: null, investigated: false };
    this.penaltyDialog().nativeElement.showModal();
  }

  protected async saveLoan(): Promise<void> {
    const l = this.loan;
    await this.save(this.loanDialog(), async () => {
      const r = await this.api.post<Loan>('/loans', {
        employeeId: l.employeeId,
        kind: l.kind,
        amount: Number(l.amount),
        ...(l.kind === 'loan' ? { installments: Number(l.installments) } : {}),
        startPeriod: l.startPeriod,
        ...(l.note ? { note: l.note } : {}),
      });
      this.loans.reload();
      return r.warnings ?? [];
    });
  }

  protected async savePenalty(): Promise<void> {
    const p = this.penalty;
    await this.save(this.penaltyDialog(), async () => {
      const r = await this.api.post<Penalty>('/penalties', {
        employeeId: p.employeeId,
        incidentDate: p.incidentDate,
        ...(p.period ? { period: p.period } : {}),
        reason: p.reason,
        ...(p.by === 'days' ? { days: Number(p.days) } : { amount: Number(p.amount) }),
        investigated: p.investigated,
      });
      this.period.set(r.period);
      this.penalties.reload();
      return r.warnings ?? [];
    });
  }

  protected async cancelLoan(l: Loan): Promise<void> {
    if (!confirm(this.i18n.t(`إيقاف سلفة ${l.employeeName}؟ لن يُخصم المتبقي (${l.remaining}).`, `Stop ${l.employeeName}'s loan? The rest (${l.remaining}) will not be deducted.`))) return;
    await this.act(async () => {
      await this.api.post(`/loans/${l.id}/cancel`);
      this.loans.reload();
    });
  }

  protected async cancelPenalty(p: Penalty): Promise<void> {
    if (!confirm(this.i18n.t(`إلغاء جزاء ${p.employeeName}؟`, `Cancel ${p.employeeName}'s penalty?`))) return;
    await this.act(async () => {
      await this.api.post(`/penalties/${p.id}/cancel`);
      this.penalties.reload();
    });
  }

  private async save(dialog: ElementRef<HTMLDialogElement>, fn: () => Promise<DeductionWarning[]>): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      const warnings = await fn();
      this.notice.set(warnings.map((w) => this.i18n.t(...WARNING_TEXT[w.code])));
      dialog.nativeElement.close();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private async act(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set([]);
    try {
      await fn();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
