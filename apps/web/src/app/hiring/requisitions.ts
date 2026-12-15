import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import { CONTRACT, JOB_STATUS } from '../core/labels';
import type { ContractType, Department, Employee, Requisition } from '../core/models';

type Filter = 'pending' | 'all';

/** Job requisitions (SDLC FR-25): managers ask for headcount, owner or HR approve, HR posts the job. */
@Component({
  selector: 'app-requisitions',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'طلبات الاحتياج الوظيفي' | t: 'Job requisitions' }}</h1>
          <span class="caption">
            {{ isHr() ? ('يطلب المديرون موظفين، وأنت توافق وتنشر الإعلان' | t: 'Managers ask for people; you approve and post the job') : ('اطلب موظفين لفريقك، وتراجع الموارد البشرية الطلب' | t: 'Ask for people for your team; HR reviews it') }}
          </span>
        </div>
        <div class="actions"><button class="btn primary" type="button" (click)="openNew()">{{ '+ طلب احتياج' | t: '+ New requisition' }}</button></div>
      </header>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      <section class="card">
        <div class="toolbar">
          <div class="chips" role="group">
            <button class="chip" type="button" [attr.aria-pressed]="filter() === 'pending'" (click)="filter.set('pending')">{{ 'معلّق' | t: 'Waiting' }} @if (pendingCount()) { ({{ pendingCount() }}) }</button>
            <button class="chip" type="button" [attr.aria-pressed]="filter() === 'all'" (click)="filter.set('all')">{{ 'الكل' | t: 'All' }}</button>
          </div>
        </div>
        <div class="list">
          @for (r of rows(); track r.id) {
            <article class="req">
              <div class="head">
                <div>
                  <div class="title">{{ r.title }} <span class="count">× {{ r.headcount }}</span></div>
                  <div class="caption">
                    {{ r.departmentName || ('بدون قسم' | t: 'No department') }} · {{ contractLabel(r.contractType) }}
                    · {{ r.reason === 'new' ? ('وظيفة جديدة' | t: 'New position') : (('بديل' | t: 'Replacing') + ' ' + (r.replacesEmployeeName || '—')) }}
                    @if (r.targetDate) { · {{ 'مطلوب قبل' | t: 'Needed by' }} {{ r.targetDate | d: 'date' }} }
                  </div>
                </div>
                @switch (r.status) {
                  @case ('pending') { <span class="badge warning">{{ 'بانتظار الموافقة' | t: 'Waiting' }}</span> }
                  @case ('approved') { <span class="badge success">{{ 'تمت الموافقة عليه' | t: 'Approved' }}</span> }
                  @case ('rejected') { <span class="badge danger">{{ 'مرفوض' | t: 'Declined' }}</span> }
                  @default { <span class="badge">{{ 'ملغي' | t: 'Cancelled' }}</span> }
                }
              </div>
              <p class="why">{{ r.justification }}</p>
              <div class="caption">
                {{ 'طلبه' | t: 'Asked by' }} {{ r.requestedByName }} · {{ r.createdAt | d: 'date' }}
                @if (r.salaryMin !== null || r.salaryMax !== null) {
                  · {{ 'الميزانية' | t: 'Budget' }} {{ r.salaryMin !== null ? (r.salaryMin | money) : '…' }} – {{ r.salaryMax !== null ? (r.salaryMax | money) : '…' }}
                }
                @if (r.decidedByName && r.status !== 'pending') { · {{ r.status === 'cancelled' ? ('ألغاه' | t: 'Cancelled by') : ('قرّر' | t: 'Decided by') }} {{ r.decidedByName }} }
              </div>
              @if (r.decisionNote) { <div class="note" [class.bad]="r.status === 'rejected'">{{ r.decisionNote }}</div> }

              <div class="foot">
                @if (r.jobId) {
                  <a class="link" [routerLink]="['/app/hiring/jobs', r.jobId]">{{ 'إعلان الوظيفة' | t: 'Job posting' }}: {{ jobStatus(r) }} @if (r.hired) { · {{ 'تم تعيينه' | t: 'hired' }} {{ r.hired }} {{ 'من' | t: 'of' }} {{ r.headcount }} }</a>
                }
                <span class="grow"></span>
                @if (r.status === 'pending' && isHr() && (r.requestedBy !== me() || isOwner())) {
                  <button class="btn primary sm" type="button" [disabled]="busy()" (click)="approve(r)">{{ 'وافق' | t: 'Approve' }}</button>
                  <button class="btn ghost-danger sm" type="button" [disabled]="busy()" (click)="reject(r)">{{ 'ارفض' | t: 'Decline' }}</button>
                }
                @if (r.status === 'pending' && (r.requestedBy === me() || isHr())) {
                  <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="cancel(r)">{{ 'إلغاء الطلب' | t: 'Cancel' }}</button>
                }
                @if (r.status === 'approved' && !r.jobId && isHr()) {
                  <button class="btn primary sm" type="button" (click)="post(r)">{{ 'نشر إعلان الوظيفة' | t: 'Post the job' }}</button>
                }
              </div>
            </article>
          } @empty {
            <p class="caption empty">{{ list.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد طلبات' | t: 'No requisitions') }}</p>
          }
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (ngSubmit)="create()" #f="ngForm">
        <h2 class="h3">{{ 'طلب احتياج وظيفي' | t: 'Job requisition' }}</h2>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'المسمى الوظيفي' | t: 'Job title' }}</span><input class="input" name="t" required minlength="2" maxlength="150" [(ngModel)]="form.title" /></label>
          <label class="field"><span class="label">{{ 'العدد' | t: 'How many' }}</span><input class="input ltr" type="number" name="n" required min="1" max="100" [(ngModel)]="form.headcount" /></label>
          <label class="field"><span class="label">{{ 'القسم' | t: 'Department' }}</span>
            <select class="input" name="d" [(ngModel)]="form.departmentId">
              <option value="">—</option>
              @for (d of departments.value() ?? []; track d.id) { <option [value]="d.id">{{ d.name }}</option> }
            </select>
          </label>
          <label class="field"><span class="label">{{ 'نوع العقد' | t: 'Contract' }}</span>
            <select class="input" name="c" [(ngModel)]="form.contractType">@for (c of contractTypes; track c) { <option [value]="c">{{ contractLabel(c) }}</option> }</select>
          </label>
          <label class="field"><span class="label">{{ 'الراتب من (اختياري)' | t: 'Pay from (optional)' }}</span><input class="input ltr" type="number" name="smin" min="0" [(ngModel)]="form.salaryMin" /></label>
          <label class="field"><span class="label">{{ 'إلى' | t: 'To' }}</span><input class="input ltr" type="number" name="smax" min="0" [(ngModel)]="form.salaryMax" /></label>
          <label class="field"><span class="label">{{ 'مطلوب قبل' | t: 'Needed by' }}</span><input class="input" type="date" name="td" [(ngModel)]="form.targetDate" /></label>
          <label class="field"><span class="label">{{ 'السبب' | t: 'Reason' }}</span>
            <select class="input" name="r" [(ngModel)]="form.reason"><option value="new">{{ 'وظيفة جديدة' | t: 'New position' }}</option><option value="replacement">{{ 'بديل موظف' | t: 'Replacing someone' }}</option></select>
          </label>
          @if (form.reason === 'replacement') {
            <label class="field"><span class="label">{{ 'بديلًا عن' | t: 'Replacing' }}</span>
              <select class="input" name="x" required [(ngModel)]="form.replacesEmployeeId">
                <option value="" disabled>{{ 'اختر' | t: 'Choose' }}</option>
                @for (e of employees.value() ?? []; track e.id) { <option [value]="e.id">{{ e.fullName }} · {{ e.code }}</option> }
              </select>
            </label>
          }
        </div>
        <label class="field"><span class="label">{{ 'لماذا تحتاجه؟' | t: 'Why is it needed?' }}</span>
          <textarea class="input" name="j" rows="3" required minlength="10" maxlength="2000" [(ngModel)]="form.justification" [placeholder]="'ضغط العمل، مشروع جديد، موظف سيغادر…' | t: 'Workload, a new project, someone leaving…'"></textarea>
        </label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'إرسال الطلب' | t: 'Send' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .list { display: flex; flex-direction: column; }
    .req { padding: 14px 0; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 6px; &:last-child { border-bottom: 0; } }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .title { font-weight: 700; font-size: 15px; }
    .count { color: var(--ink-muted); font-weight: 600; }
    .why { margin: 0; white-space: pre-wrap; line-height: 1.6; }
    .note { font-size: 13px; padding: 8px 10px; border-radius: 8px; background: var(--surface-sunken); &.bad { color: var(--danger); } }
    .foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .grow { flex-grow: 1; }
    .link { color: var(--accent-text); font-weight: 600; font-size: 13px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(640px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
  `,
})
export class Requisitions {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly isOwner = computed(() => this.auth.hasRole('owner'));
  protected readonly me = computed(() => this.auth.user()?.id ?? null);
  protected readonly filter = signal<Filter>('pending');
  protected readonly list = resource({ loader: () => this.api.get<Requisition[]>('/requisitions') });
  /** Waiting: a decision, or (for HR) an approved requisition whose job is not posted yet. */
  private readonly waiting = (r: Requisition) => r.status === 'pending' || (this.isHr() && r.status === 'approved' && !r.jobId);
  protected readonly rows = computed(() => (this.list.value() ?? []).filter((r) => this.filter() === 'all' || this.waiting(r)));
  protected readonly pendingCount = computed(() => (this.list.value() ?? []).filter((r) => this.waiting(r)).length);
  protected readonly departments = resource({ loader: () => this.api.get<Department[]>('/company/departments') });
  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly contractTypes = Object.keys(CONTRACT) as ContractType[];
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  protected form = this.blank();

  private blank() {
    return {
      title: '',
      headcount: 1,
      departmentId: '',
      contractType: 'open_ended' as ContractType,
      reason: 'new' as 'new' | 'replacement',
      replacesEmployeeId: '',
      salaryMin: null as number | null,
      salaryMax: null as number | null,
      targetDate: '',
      justification: '',
    };
  }

  protected contractLabel(c: string): string {
    const l = CONTRACT[c as ContractType];
    return l ? this.i18n.t(l[0], l[1]) : c;
  }

  protected jobStatus(r: Requisition): string {
    return r.jobStatus ? this.i18n.t(JOB_STATUS[r.jobStatus][0], JOB_STATUS[r.jobStatus][1]) : '';
  }

  protected openNew(): void {
    // A manager's requisition is for their own department by default.
    const own = (this.employees.value() ?? []).find((e) => e.id === this.auth.user()?.employeeId);
    this.form = { ...this.blank(), departmentId: own?.departmentId ?? '' };
    this.formError.set(null);
    this.newDialog().nativeElement.showModal();
  }

  protected async create(): Promise<void> {
    const f = this.form;
    const num = (v: number | null) => (v === null || `${v}` === '' ? undefined : Number(v));
    this.busy.set(true);
    this.formError.set(null);
    try {
      await this.api.post('/requisitions', {
        title: f.title.trim(),
        headcount: Number(f.headcount),
        reason: f.reason,
        contractType: f.contractType,
        justification: f.justification.trim(),
        ...(f.departmentId ? { departmentId: f.departmentId } : {}),
        ...(f.reason === 'replacement' ? { replacesEmployeeId: f.replacesEmployeeId } : {}),
        ...(num(f.salaryMin) !== undefined ? { salaryMin: num(f.salaryMin) } : {}),
        ...(num(f.salaryMax) !== undefined ? { salaryMax: num(f.salaryMax) } : {}),
        ...(f.targetDate ? { targetDate: f.targetDate } : {}),
      });
      this.newDialog().nativeElement.close();
      this.filter.set('pending');
      this.list.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected approve(r: Requisition): Promise<void> {
    return this.act(() => this.api.post(`/requisitions/${r.id}/approve`, {}));
  }

  protected async reject(r: Requisition): Promise<void> {
    const note = prompt(this.i18n.t('سبب الرفض (سيصل للمدير)', 'Reason (the manager will see it)'));
    if (!note?.trim()) return;
    await this.act(() => this.api.post(`/requisitions/${r.id}/reject`, { note: note.trim() }));
  }

  protected async cancel(r: Requisition): Promise<void> {
    if (!confirm(this.i18n.t(`إلغاء طلب "${r.title}"؟`, `Cancel "${r.title}"?`))) return;
    await this.act(() => this.api.post(`/requisitions/${r.id}/cancel`, {}));
  }

  /** The job form opens filled in from the requisition. */
  protected post(r: Requisition): void {
    void this.router.navigate(['/app/hiring'], { queryParams: { requisition: r.id } });
  }

  private async act(fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
      this.list.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
