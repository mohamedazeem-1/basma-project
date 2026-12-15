import { ChangeDetectionStrategy, Component, ElementRef, inject, input, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import { htmlPdf } from '../core/pdf';
import { PdfButton } from '../shared/pdf-button';
import { ASSET_CATEGORY, CONTRACT_PATTERN, CONTRACT_TERM, RETURN_CONDITION } from '../core/labels';
import type { AssetHolding, Contract, Employee } from '../core/models';

const WARNING: Record<string, [string, string]> = {
  PROBATION_OVER_3_MONTHS: ['لا يجوز أن تزيد فترة الاختبار على 3 أشهر', 'Probation cannot exceed 3 months'],
  PROBATION_REPEATED: ['لا يجوز وضع الموظف تحت الاختبار مرتين لدى نفس صاحب العمل', 'An employee cannot be on probation twice with the same employer'],
  FIXED_TERM_RENEWED: ['تجديد عقد محدد المدة: راجع عدد مرات التجديد قبل أن يصبح غير محدد المدة', 'Renewing a fixed-term contract: check how many renewals are allowed before it becomes indefinite'],
};

/** Employee profile → contract and assets. */
@Component({
  selector: 'app-employee-contracts',
  imports: [FormsModule, TPipe, DatePipe, MoneyPipe, PdfButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notice().length) {
      <div class="alert warning" role="status">@for (n of notice(); track n) { <div>{{ n }}</div> }</div>
    }
    @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

    <section class="card">
      <div class="card-head">
        <h3 class="h3">{{ 'العقود' | t: 'Contracts' }}</h3>
        @if (isHr()) { <button class="btn sm primary" type="button" (click)="openNew()">{{ '+ عقد' | t: '+ Contract' }}</button> }
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>{{ 'النوع' | t: 'Type' }}</th>
            <th>{{ 'من' | t: 'From' }}</th>
            <th>{{ 'حتى' | t: 'To' }}</th>
            <th>{{ 'الاختبار' | t: 'Probation' }}</th>
            <th class="end">{{ 'الأجر' | t: 'Pay' }}</th>
            <th></th>
          </tr></thead>
          <tbody>
            @for (c of contracts.value() ?? []; track c.id) {
              <tr [class.muted]="c.status !== 'active'">
                <td>{{ term(c.term) }} · {{ pattern(c.pattern) }}@if (c.weeklyHours) { ({{ c.weeklyHours }} {{ 'ساعة/أسبوع' | t: 'h/week' }}) }
                  @if (c.status === 'active') { <span class="badge success">{{ 'ساري' | t: 'Current' }}</span> }
                </td>
                <td>{{ c.startDate | d: 'date' }}</td>
                <td>@if (c.endDate) { <span [class.warn]="c.status === 'active' && soon(c.endDate)">{{ c.endDate | d: 'date' }}</span> } @else { — }</td>
                <td>@if (c.probationEnds) { {{ 'حتى' | t: 'until' }} {{ c.probationEnds | d: 'date' }} } @else { — }</td>
                <td class="end">{{ c.basicSalary + c.allowances | money }}</td>
                <td class="end" style="white-space: nowrap"><button class="btn ghost sm" type="button" (click)="print(c)">{{ 'طباعة' | t: 'Print' }}</button> <app-pdf-button [small]="true" [make]="pdf" [of]="c" /></td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="empty">{{ 'لا يوجد عقد مسجّل' | t: 'No contract on file' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h3 class="h3">{{ 'العهد' | t: 'Assets' }}</h3>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>{{ 'العهدة' | t: 'Asset' }}</th>
            <th>{{ 'استلمها' | t: 'Received' }}</th>
            <th>{{ 'أرجعها' | t: 'Returned' }}</th>
          </tr></thead>
          <tbody>
            @for (h of assets.value() ?? []; track h.assignmentId) {
              <tr [class.muted]="!!h.returnedOn">
                <td>{{ h.assetName }} <span class="caption">· {{ category(h) }}@if (h.serial) { · {{ h.serial }} }</span></td>
                <td>{{ h.assignedOn | d: 'date' }}
                  @if (!h.returnedOn) {
                    @if (h.acknowledgedAt) { <div class="caption ok">{{ 'أكّد الاستلام' | t: 'Confirmed' }} {{ h.acknowledgedAt | d: 'date' }}</div> }
                    @else { <div class="caption warn">{{ 'لم يؤكد بعد' | t: 'Not confirmed yet' }}</div> }
                  }
                </td>
                <td>@if (h.returnedOn) { {{ h.returnedOn | d: 'date' }} · {{ condition(h) }} @if (h.returnNote) { <div class="caption">{{ h.returnNote }}</div> } } @else { <span class="badge warning">{{ 'معه' | t: 'Holding' }}</span> }</td>
              </tr>
            } @empty {
              <tr><td colspan="3" class="empty">{{ 'لا توجد عُهد' | t: 'No assets' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <dialog #contractDialog class="card dialog">
      <form (ngSubmit)="save()" #f="ngForm">
        <h2 class="h3">{{ 'عقد جديد' | t: 'New contract' }}</h2>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'المدة' | t: 'Term' }}</span>
            <select class="input" name="term" [(ngModel)]="form.term"><option value="indefinite">{{ term('indefinite') }}</option><option value="fixed">{{ term('fixed') }}</option></select>
          </label>
          <label class="field"><span class="label">{{ 'نظام العمل' | t: 'Work pattern' }}</span>
            <select class="input" name="pattern" [(ngModel)]="form.pattern">
              <option value="full_time">{{ pattern('full_time') }}</option><option value="part_time">{{ pattern('part_time') }}</option><option value="remote">{{ pattern('remote') }}</option>
            </select>
          </label>
          <label class="field"><span class="label">{{ 'يبدأ' | t: 'Starts' }}</span><input class="input" type="date" name="s" required [(ngModel)]="form.startDate" /></label>
          @if (form.term === 'fixed') {
            <label class="field"><span class="label">{{ 'ينتهي' | t: 'Ends' }}</span><input class="input" type="date" name="e" required [(ngModel)]="form.endDate" /></label>
          }
          <label class="field"><span class="label">{{ 'فترة الاختبار (أشهر)' | t: 'Probation (months)' }}</span><input class="input ltr" type="number" min="0" max="6" name="p" required [(ngModel)]="form.probationMonths" /></label>
          @if (form.pattern === 'part_time') {
            <label class="field"><span class="label">{{ 'ساعات في الأسبوع' | t: 'Hours a week' }}</span><input class="input ltr" type="number" min="1" max="48" name="h" required [(ngModel)]="form.weeklyHours" /></label>
          }
        </div>
        @if (form.pattern === 'remote') {
          <p class="caption">{{ 'الموظف عن بُعد يسجّل حضوره دون أن يكون في نطاق المكتب.' | t: 'A remote employee checks in without being in the office area.' }}</p>
        }
        <p class="caption">{{ 'يُؤخذ الأجر والوظيفة من ملف الموظف الحالي.' | t: 'Pay and job title are taken from the employee’s current record.' }}</p>
        <label class="field"><span class="label">{{ 'بنود إضافية' | t: 'Extra terms' }}</span><textarea class="input" name="n" rows="3" maxlength="2000" [(ngModel)]="form.notes"></textarea></label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="contractDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'حفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .muted td { opacity: 0.6; }
    td .badge { margin-inline-start: 8px; }
    .warn { color: var(--warning); }
    .ok { color: var(--success); }
    .card-head { display: flex; justify-content: space-between; align-items: center; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(600px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
  `,
  host: { style: 'display:flex;flex-direction:column;gap:16px' },
})
export class EmployeeContracts {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  readonly employee = input.required<Employee>();
  protected readonly isHr = () => this.auth.hasRole('owner', 'hr');
  protected readonly contracts = resource({ params: () => this.employee().id, loader: ({ params }) => this.api.get<Contract[]>(`/employees/${params}/contracts`) });
  protected readonly assets = resource({ params: () => this.employee().id, loader: ({ params }) => this.api.get<AssetHolding[]>(`/employees/${params}/assets`) });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string[]>([]);
  private readonly contractDialog = viewChild.required<ElementRef<HTMLDialogElement>>('contractDialog');

  protected form = this.blank();

  private blank() {
    return { term: 'indefinite' as 'indefinite' | 'fixed', pattern: 'full_time' as 'full_time' | 'part_time' | 'remote', startDate: '', endDate: '', probationMonths: 0, weeklyHours: null as number | null, notes: '' };
  }

  protected term(t: 'indefinite' | 'fixed'): string {
    return this.i18n.t(...CONTRACT_TERM[t]);
  }

  protected pattern(p: 'full_time' | 'part_time' | 'remote'): string {
    return this.i18n.t(...CONTRACT_PATTERN[p]);
  }

  protected category(h: AssetHolding): string {
    return this.i18n.t(...ASSET_CATEGORY[h.category]);
  }

  protected condition(h: AssetHolding): string {
    return h.returnCondition ? this.i18n.t(...RETURN_CONDITION[h.returnCondition]) : '';
  }

  /** Within 60 days. */
  protected soon(iso: string): boolean {
    return Date.parse(iso) - Date.now() < 60 * 86_400_000;
  }

  protected openNew(): void {
    const has = (this.contracts.value() ?? []).length > 0;
    this.form = { ...this.blank(), startDate: has ? new Date().toISOString().slice(0, 10) : this.employee().hireDate, probationMonths: has ? 0 : 3 };
    this.formError.set(null);
    this.contractDialog().nativeElement.showModal();
  }

  protected async save(): Promise<void> {
    const f = this.form;
    this.busy.set(true);
    this.formError.set(null);
    try {
      const c = await this.api.post<Contract>(`/employees/${this.employee().id}/contracts`, {
        term: f.term,
        pattern: f.pattern,
        startDate: f.startDate,
        ...(f.term === 'fixed' ? { endDate: f.endDate } : {}),
        probationMonths: Number(f.probationMonths),
        ...(f.pattern === 'part_time' ? { weeklyHours: Number(f.weeklyHours) } : {}),
        ...(f.notes ? { notes: f.notes } : {}),
      });
      this.notice.set((c.warnings ?? []).map((w) => this.i18n.t(...(WARNING[w.code] ?? [w.message, w.message]))));
      this.contractDialog().nativeElement.close();
      this.contracts.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly pdf = async (c: Contract): Promise<void> =>
    htmlPdf(await this.api.text(`/contracts/${c.id}/document`), `${this.i18n.t('عقد عمل', 'Contract')} ${this.employee().fullName} ${c.startDate}`);

  protected async print(c: Contract): Promise<void> {
    this.error.set(null);
    try {
      await this.api.open(`/contracts/${c.id}/document`);
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
