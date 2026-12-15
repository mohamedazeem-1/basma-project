import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { LEAVE_STATUS, LEAVE_TYPE } from '../core/labels';
import type { Employee, LeaveRequest, LeaveStatus, LeaveType } from '../core/models';
import { Icon } from '../shared/icon';

/** Screen 02-web-hr/12-leave-requests. */
@Component({
  selector: 'app-leave-requests',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, InitialsPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'الإجازات' | t: 'Leave' }}</h1>
          <span class="caption">{{ 'الطلبات والموافقات' | t: 'Requests and approvals' }}</span>
        </div>
        <div class="actions">
          @if (canSeeBalances()) {
            <a class="btn" routerLink="/app/leave/balances">{{ 'الأرصدة' | t: 'Balances' }}</a>
          }
          @if (isHr() || auth.user()?.employeeId) {
            <button class="btn primary" (click)="openNew()">{{ isHr() ? ('+ طلب لموظف' | t: '+ Request for employee') : ('+ طلب إجازة' | t: '+ Request leave') }}</button>
          }
        </div>
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'في إجازة اليوم' | t: 'On leave today' }}</div><div class="value">{{ onLeaveToday() }}</div></div>
        <div class="stat">
          <div class="label">{{ 'طلبات معلقة' | t: 'Pending requests' }}</div>
          <div class="value">{{ pending().length }}</div>
          @if (oldPending() > 0) {
            <div class="note warn">{{ oldPending() }} {{ 'منهم أكثر من يومين' | t: 'waiting over 2 days' }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'إجازات' | t: 'Leave in' }} {{ thisMonth | d: 'month' }}</div>
          <div class="value">{{ monthDays() }} {{ 'يوم' | t: 'days' }}</div>
          <div class="caption">{{ 'لـ' | t: 'for' }} {{ monthPeople() }} {{ 'موظفون' | t: 'employees' }}</div>
        </div>
      </div>

      <section class="card">
        <div class="toolbar">
          <div class="chips" role="group">
            @for (s of statuses; track s.value) {
              <button class="chip" [attr.aria-pressed]="status() === s.value" (click)="status.set(s.value)">{{ i18n.t(s.ar, s.en) }}</button>
            }
          </div>
          <label class="search">
            <app-icon name="search" [size]="18" />
            <input [placeholder]="'ابحث عن موظف' | t: 'Find an employee'" [value]="query()" (input)="query.set($any($event.target).value)" />
          </label>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'الموظف' | t: 'Employee' }}</th>
              <th>{{ 'النوع' | t: 'Type' }}</th>
              <th>{{ 'الفترة' | t: 'Period' }}</th>
              <th>{{ 'المدة' | t: 'Days' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
              <th></th>
            </tr></thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr>
                  <td>
                    <a class="person" [routerLink]="['/app/employees', r.employeeId]">
                      <span class="avatar">{{ r.employeeName | initials }}</span>
                      <div><span class="name">{{ r.employeeName }}</span><span class="sub">{{ r.reason || ('طلب إجازة' | t: 'Leave request') }}</span></div>
                    </a>
                  </td>
                  <td>{{ typeLabel(r.type) }}</td>
                  <td>{{ period(r) }}</td>
                  <td>{{ days(r.days) }}</td>
                  <td>
                    <span [class]="'badge ' + statusClass(r.status)">{{ statusLabel(r.status) }}</span>
                    @if (r.status === 'pending' && r.managerApprovedAt) {
                      <div class="sub mgr">{{ 'وافق' | t: 'Approved by' }} {{ r.managerApprovedByName }} · {{ 'بانتظار الموارد البشرية' | t: 'waiting for HR' }}</div>
                    }
                  </td>
                  <td class="row-actions">
                    @if (r.status === 'pending' && canDecide(r)) {
                      <button class="btn sm" (click)="decide(r, 'approve')">{{ 'وافق' | t: 'Approve' }}</button>
                      <button class="btn ghost-danger sm" (click)="decide(r, 'reject')">{{ 'ارفض' | t: 'Reject' }}</button>
                    } @else if (r.status === 'pending' && r.employeeId === auth.user()?.employeeId) {
                      <button class="btn ghost" (click)="decide(r, 'cancel')">{{ 'إلغاء الطلب' | t: 'Cancel' }}</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">{{ 'لا توجد طلبات' | t: 'No requests' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (actionError()) {
          <div class="alert danger" role="alert">{{ actionError() }}</div>
        }
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (submit)="$event.preventDefault(); submitNew()">
        <h2 class="h3">{{ 'طلب إجازة' | t: 'Leave request' }}</h2>
        <div class="form-grid">
          @if (isHr()) {
            <label class="field">
              <span class="label">{{ 'الموظف' | t: 'Employee' }}</span>
              <select class="input" name="employeeId" required [(ngModel)]="form.employeeId">
                @for (e of employees.value(); track e.id) {
                  <option [value]="e.id">{{ e.fullName }}</option>
                }
              </select>
            </label>
          }
          <label class="field">
            <span class="label">{{ 'النوع' | t: 'Type' }}</span>
            <select class="input" name="type" [(ngModel)]="form.type">
              @for (t of types; track t) {
                <option [value]="t">{{ typeLabel(t) }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'من' | t: 'From' }}</span>
            <input class="input" type="date" name="startDate" required [(ngModel)]="form.startDate" />
          </label>
          <label class="field">
            <span class="label">{{ 'حتى' | t: 'To' }}</span>
            <input class="input" type="date" name="endDate" required [min]="form.startDate" [(ngModel)]="form.endDate" />
          </label>
        </div>
        <label class="field">
          <span class="label">{{ 'ملاحظة' | t: 'Note' }}</span>
          <textarea class="input" name="reason" maxlength="500" [(ngModel)]="form.reason"></textarea>
        </label>
        <p class="caption">{{ 'تُحسب المدة بأيام العمل دون أيام الراحة.' | t: 'Days are counted as working days, without rest days.' }}</p>
        @if (newError()) {
          <div class="alert danger" role="alert">{{ newError() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="saving()">{{ 'إرسال الطلب' | t: 'Submit' }}</button>
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .mgr { font-size: 12px; color: var(--ink-muted); margin-top: 4px; }
    .note.warn { color: var(--warning); }
    .row-actions { display: flex; gap: 8px; justify-content: flex-end; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
  `,
})
export class LeaveRequests {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  protected readonly statuses: Array<{ value: LeaveStatus | 'all'; ar: string; en: string }> = [
    { value: 'all', ar: 'الكل', en: 'All' },
    { value: 'pending', ar: 'قيد الانتظار', en: 'Pending' },
    { value: 'approved', ar: 'تمت الموافقة', en: 'Approved' },
    { value: 'rejected', ar: 'مرفوض', en: 'Rejected' },
  ];
  protected readonly types = Object.keys(LEAVE_TYPE) as LeaveType[];
  protected readonly thisMonth = new Date().toISOString().slice(0, 7);

  protected readonly status = signal<LeaveStatus | 'all'>('all');
  protected readonly query = signal('');
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly canSeeBalances = computed(() => this.auth.hasRole('owner', 'hr', 'accountant', 'manager'));

  protected readonly requests = resource({ loader: () => this.api.get<LeaveRequest[]>('/leave/requests') });
  protected readonly employees = resource({
    params: () => this.isHr(),
    loader: ({ params }) => (params ? this.api.get<Employee[]>('/employees') : Promise.resolve([])),
  });

  protected readonly pending = computed(() => (this.requests.value() ?? []).filter((r) => r.status === 'pending'));
  protected readonly oldPending = computed(() => this.pending().filter((r) => Date.now() - Date.parse(r.createdAt) > 2 * 86_400_000).length);
  private readonly approved = computed(() => (this.requests.value() ?? []).filter((r) => r.status === 'approved'));
  protected readonly onLeaveToday = computed(() => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    return new Set(this.approved().filter((r) => r.startDate <= today && r.endDate >= today).map((r) => r.employeeId)).size;
  });
  private readonly inMonth = computed(() => this.approved().filter((r) => r.startDate.startsWith(this.thisMonth)));
  protected readonly monthDays = computed(() => this.inMonth().reduce((s, r) => s + r.days, 0));
  protected readonly monthPeople = computed(() => new Set(this.inMonth().map((r) => r.employeeId)).size);

  protected readonly rows = computed(() => {
    const s = this.status();
    const q = this.query().trim().toLowerCase();
    return (this.requests.value() ?? []).filter((r) => (s === 'all' || r.status === s) && (!q || r.employeeName.toLowerCase().includes(q)));
  });

  protected readonly actionError = signal<string | null>(null);

  protected canDecide(r: LeaveRequest): boolean {
    if (r.employeeId === this.auth.user()?.employeeId && !this.auth.hasRole('owner')) return false;
    // With two-level approval the manager has had their say; HR decides now.
    if (r.managerApprovedAt && !this.auth.hasRole('owner', 'hr')) return false;
    return this.auth.hasRole('owner', 'hr', 'manager');
  }

  protected async decide(r: LeaveRequest, action: 'approve' | 'reject' | 'cancel'): Promise<void> {
    this.actionError.set(null);
    try {
      await this.api.post(`/leave/requests/${r.id}/${action}`, {});
      this.requests.reload();
    } catch (err) {
      this.actionError.set(errorMessage(err));
    }
  }

  protected typeLabel(t: LeaveType): string {
    return this.i18n.t(...LEAVE_TYPE[t]);
  }
  protected statusLabel(s: LeaveStatus): string {
    const [ar, en] = LEAVE_STATUS[s];
    return this.i18n.t(ar, en);
  }
  protected statusClass(s: LeaveStatus): string {
    return LEAVE_STATUS[s][2];
  }
  protected days(n: number): string {
    if (this.i18n.lang() === 'en') return `${n} day${n === 1 ? '' : 's'}`;
    return n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;
  }
  protected period(r: LeaveRequest): string {
    const fmt = new Intl.DateTimeFormat(this.i18n.locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const a = new Date(`${r.startDate}T00:00:00Z`);
    const b = new Date(`${r.endDate}T00:00:00Z`);
    if (r.startDate === r.endDate) return fmt.format(a);
    if (r.startDate.slice(0, 7) === r.endDate.slice(0, 7)) {
      const month = new Intl.DateTimeFormat(this.i18n.locale, { month: 'long', timeZone: 'UTC' }).format(a);
      return `${a.getUTCDate()}–${b.getUTCDate()} ${month}`;
    }
    return `${fmt.format(a)} – ${fmt.format(b)}`;
  }

  // ── New request ─────────────────────────────────────────────────────────
  private readonly newDialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');
  protected form = { employeeId: '', type: 'annual' as LeaveType, startDate: '', endDate: '', reason: '' };
  protected readonly saving = signal(false);
  protected readonly newError = signal<string | null>(null);

  protected openNew(): void {
    this.form = { employeeId: '', type: 'annual', startDate: '', endDate: '', reason: '' };
    this.newError.set(null);
    this.newDialog().nativeElement.showModal();
  }

  protected async submitNew(): Promise<void> {
    this.saving.set(true);
    this.newError.set(null);
    try {
      const f = this.form;
      await this.api.post('/leave/requests', {
        type: f.type,
        startDate: f.startDate,
        endDate: f.endDate || f.startDate,
        ...(f.reason.trim() ? { reason: f.reason.trim() } : {}),
        ...(this.isHr() && f.employeeId ? { employeeId: f.employeeId } : {}),
      });
      this.newDialog().nativeElement.close();
      this.requests.reload();
    } catch (err) {
      this.newError.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
