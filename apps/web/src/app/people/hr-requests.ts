import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { htmlPdf } from '../core/pdf';
import { PdfButton } from '../shared/pdf-button';
import { HR_REQUEST_TYPE } from '../core/labels';
import type { Employee, HrRequest, HrRequestType } from '../core/models';

type Filter = 'pending' | 'all';

/** Requests to HR: salary certificates, employment letters, experience certificates. */
@Component({
  selector: 'app-hr-requests',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, PdfButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'طلبات الموظفين' | t: 'Employee requests' }}</h1>
          <span class="caption">{{ 'تصدر الخطابات جاهزة للطباعة بالأرقام وقت إصدارها' | t: 'Letters come out ready to print, with the figures as of when they are issued' }}</span>
        </div>
        <div class="actions"><button class="btn primary" type="button" (click)="openNew()">{{ '+ خطاب لموظف' | t: '+ Letter for an employee' }}</button></div>
      </header>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      <section class="card">
        <div class="toolbar">
          <div class="chips" role="group">
            <button class="chip" type="button" [attr.aria-pressed]="filter() === 'pending'" (click)="filter.set('pending')">{{ 'معلّق' | t: 'Waiting' }}</button>
            <button class="chip" type="button" [attr.aria-pressed]="filter() === 'all'" (click)="filter.set('all')">{{ 'الكل' | t: 'All' }}</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'الموظف' | t: 'Employee' }}</th>
              <th>{{ 'الطلب' | t: 'Request' }}</th>
              <th>{{ 'موجّه لـ' | t: 'Addressed to' }}</th>
              <th>{{ 'التاريخ' | t: 'Date' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
              <th></th>
            </tr></thead>
            <tbody>
              @for (r of list.value() ?? []; track r.id) {
                <tr>
                  <td><a [routerLink]="['/app/employees', r.employeeId]">{{ r.employeeName }}</a> <span class="caption">{{ r.employeeCode }}</span></td>
                  <td>{{ type(r.type) }} <span class="caption">· {{ r.language === 'ar' ? 'عربي' : 'English' }}</span>
                    @if (r.details) { <div class="caption">{{ r.details }}</div> }
                  </td>
                  <td>{{ r.addressedTo || '—' }}</td>
                  <td>{{ r.createdAt | d: 'date' }}</td>
                  <td>
                    @switch (r.status) {
                      @case ('pending') { <span class="badge warning">{{ 'قيد الانتظار' | t: 'Waiting' }}</span> }
                      @case ('done') { <span class="badge success">{{ 'صدر' | t: 'Done' }}</span> }
                      @case ('rejected') { <span class="badge danger">{{ 'مرفوض' | t: 'Declined' }}</span> }
                      @default { <span class="badge">{{ 'ملغي' | t: 'Cancelled' }}</span> }
                    }
                    @if (r.decisionNote) { <div class="caption">{{ r.decisionNote }}</div> }
                  </td>
                  <td class="end nowrap">
                    @if (r.status === 'pending') {
                      <button class="btn primary sm" type="button" [disabled]="busy()" (click)="issue(r)">{{ r.type === 'other' ? ('صدر' | t: 'Mark done') : ('أصدر الخطاب' | t: 'Issue letter') }}</button>
                      <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="reject(r)">{{ 'ارفض' | t: 'Decline' }}</button>
                    } @else if (r.hasLetter) {
                      <button class="btn sm" type="button" (click)="open(r)">{{ 'طباعة' | t: 'Print' }}</button>
                      <app-pdf-button [small]="true" [make]="pdf" [of]="r" />
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">{{ list.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد طلبات' | t: 'No requests') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (ngSubmit)="create()" #f="ngForm">
        <h2 class="h3">{{ 'خطاب لموظف' | t: 'Letter for an employee' }}</h2>
        <label class="field"><span class="label">{{ 'الموظف' | t: 'Employee' }}</span>
          <select class="input" name="e" required [(ngModel)]="form.employeeId">
            <option value="" disabled>{{ 'اختر' | t: 'Choose' }}</option>
            @for (e of employees.value() ?? []; track e.id) { <option [value]="e.id">{{ e.fullName }} · {{ e.code }}@if (e.status !== 'active') { ({{ 'ترك العمل' | t: 'left' }}) }</option> }
          </select>
        </label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'النوع' | t: 'Type' }}</span>
            <select class="input" name="t" [(ngModel)]="form.type">@for (t of letterTypes; track t) { <option [value]="t">{{ type(t) }}</option> }</select>
          </label>
          <label class="field"><span class="label">{{ 'اللغة' | t: 'Language' }}</span>
            <select class="input" name="l" [(ngModel)]="form.language"><option value="ar">عربي</option><option value="en">English</option></select>
          </label>
        </div>
        <label class="field"><span class="label">{{ 'موجّه لـ' | t: 'Addressed to' }}</span><input class="input" name="to" maxlength="200" [(ngModel)]="form.addressedTo" [placeholder]="'إلى من يهمه الأمر' | t: 'To whom it may concern'" /></label>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'أصدر' | t: 'Issue' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .nowrap { white-space: nowrap; }
    .nowrap .btn + .btn { margin-inline-start: 6px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
  `,
})
export class HrRequests {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly filter = signal<Filter>('pending');
  protected readonly list = resource({
    params: () => this.filter(),
    loader: ({ params }) => this.api.get<HrRequest[]>('/requests', { status: params === 'pending' ? 'pending' : undefined }),
  });
  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly letterTypes: HrRequestType[] = ['salary_certificate', 'employment_letter', 'experience_certificate'];
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  protected form = { employeeId: '', type: 'experience_certificate' as HrRequestType, language: 'ar' as 'ar' | 'en', addressedTo: '' };

  protected readonly pendingCount = computed(() => (this.list.value() ?? []).filter((r) => r.status === 'pending').length);

  protected type(t: HrRequestType): string {
    return this.i18n.t(...HR_REQUEST_TYPE[t]);
  }

  protected openNew(): void {
    this.form = { employeeId: '', type: 'experience_certificate', language: 'ar', addressedTo: '' };
    this.formError.set(null);
    this.newDialog().nativeElement.showModal();
  }

  /** HR files the request and issues it straight away, then opens it to print. */
  protected async create(): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      const f = this.form;
      const r = await this.api.post<HrRequest>('/requests', { employeeId: f.employeeId, type: f.type, language: f.language, ...(f.addressedTo ? { addressedTo: f.addressedTo } : {}) });
      await this.api.post(`/requests/${r.id}/issue`, {});
      this.newDialog().nativeElement.close();
      this.list.reload();
      await this.api.open(`/requests/${r.id}/letter`);
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async issue(r: HrRequest): Promise<void> {
    await this.act(async () => {
      await this.api.post(`/requests/${r.id}/issue`, {});
      if (r.type !== 'other') await this.api.open(`/requests/${r.id}/letter`);
    });
  }

  protected async reject(r: HrRequest): Promise<void> {
    const note = prompt(this.i18n.t('سبب الرفض (سيصل للموظف)', 'Reason (the employee will see it)'));
    if (note === null) return;
    await this.act(() => this.api.post(`/requests/${r.id}/reject`, note ? { note } : {}));
  }

  protected readonly pdf = async (r: HrRequest): Promise<void> =>
    htmlPdf(await this.api.text(`/requests/${r.id}/letter`), `${this.i18n.t(...HR_REQUEST_TYPE[r.type])} ${r.employeeName}`);

  protected async open(r: HrRequest): Promise<void> {
    await this.act(() => this.api.open(`/requests/${r.id}/letter`), false);
  }

  private async act(fn: () => Promise<unknown>, reload = true): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
      if (reload) this.list.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
