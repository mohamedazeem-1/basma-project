import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { LEAVE_TYPE } from '../core/labels';
import { CountUp } from '../shared/count-up';
import { MyHome } from './my-home';
import { PunchCard } from '../me/punch-card';
import type { AttendanceToday, LeaveRequest, PayrollRun, Announcement, ExpiringContracts } from '../core/models';

/** Screen 02-web-hr/01-dashboard, with the HR modules that exist today. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, TPipe, DatePipe, InitialsPipe, CountUp, MyHome, PunchCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ greeting() }} {{ firstName() }}</h1>
          <span class="caption">{{ todayIso | d: 'long' }} · {{ auth.company()?.name }}</span>
        </div>
        @if (isHr()) {
          <div class="actions">
            <a class="btn primary" routerLink="/app/employees/new">{{ '+ موظف جديد' | t: '+ New employee' }}</a>
          </div>
        }
      </header>

      @if (!staff()) {
        <app-my-home />
      } @else {
      @if (auth.user()?.employeeId) { <app-punch-card (punched)="today.reload()" /> }
      <div class="stats">
        <div class="stat">
          <div class="label">{{ 'الحاضرين النهارده' | t: 'Present today' }}</div>
          <div class="value"><span [countUp]="today.value()?.present"></span>&nbsp;<span class="of">{{ 'من' | t: 'of' }} {{ today.value()?.total ?? '—' }}</span></div>
          @if (today.value()?.late) {
            <div class="note late">{{ today.value()!.late }} {{ 'متأخرين عن الدوام' | t: 'late' }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'طلبات إجازة مستنية' | t: 'Pending leave requests' }}</div>
          <div class="value" [countUp]="pending.value()?.length"></div>
          @if (oldPending() > 0) {
            <div class="note danger">{{ oldPending() }} {{ 'منهم من أكتر من يومين' | t: 'waiting over 2 days' }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'في إجازة النهارده' | t: 'On leave today' }}</div>
          <div class="value" [countUp]="today.value()?.onLeave"></div>
        </div>
        @if (canPayroll()) {
          <div class="stat">
            <div class="label">{{ 'مسير رواتب' | t: 'Payroll' }} {{ lastRun()?.period | d: 'month' }}</div>
            <div class="value">
              @if (!lastRun()) { — } @else if (lastRun()!.status === 'approved') { {{ 'معتمد' | t: 'Approved' }} } @else { {{ 'جاهز' | t: 'Ready' }} }
            </div>
            @if (lastRun()) {
              <a class="note" [routerLink]="['/app/payroll', lastRun()!.id]">{{ lastRun()!.status === 'draft' ? ('راجعه واعتمده' | t: 'Review and approve') : ('افتح' | t: 'Open') }}</a>
            }
          </div>
        }
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'مستني مراجعتك' | t: 'Waiting for you' }}</h2>
            <a routerLink="/app/leave" class="link">{{ 'كل الطلبات' | t: 'All requests' }}</a>
          </div>
          @for (r of pending.value()?.slice(0, 5); track r.id) {
            <div class="row">
              <span class="avatar">{{ r.employeeName | initials }}</span>
              <div class="grow">
                <div class="title">{{ 'إجازة' | t: 'Leave' }} {{ typeLabel(r) }} · {{ r.days }} {{ 'يوم' | t: 'day(s)' }}</div>
                <div class="caption">{{ r.employeeName }} · {{ r.startDate | d: 'day' }}</div>
              </div>
              <a class="btn sm" routerLink="/app/leave">{{ 'راجع' | t: 'Review' }}</a>
            </div>
          } @empty {
            <div class="empty">{{ 'مفيش طلبات مستنية' | t: 'Nothing waiting' }}</div>
          }
        </section>

        <section class="card">
          <div class="card-head"><h2 class="h3">{{ 'الحضور النهارده' | t: 'Attendance today' }}</h2></div>
          @if (today.value(); as t) {
            <div class="bar" role="img" [attr.aria-label]="'توزيع الحضور' | t: 'Attendance breakdown'">
              <span class="ok" [style.flex-grow]="t.present - t.late"></span>
              <span class="late" [style.flex-grow]="t.late"></span>
              <span class="leave" [style.flex-grow]="t.onLeave"></span>
              <span class="absent" [style.flex-grow]="t.absent"></span>
            </div>
            <div class="legend">
              <span><i class="ok"></i>{{ 'حاضر في الموعد' | t: 'On time' }} <b>{{ t.present - t.late }}</b></span>
              <span><i class="late"></i>{{ 'متأخر' | t: 'Late' }} <b>{{ t.late }}</b></span>
              <span><i class="leave"></i>{{ 'إجازة' | t: 'Leave' }} <b>{{ t.onLeave }}</b></span>
              <span><i class="absent"></i>{{ 'غايب' | t: 'Absent' }} <b>{{ t.absent }}</b></span>
            </div>
          }
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'آخر الإعلانات' | t: 'Latest announcements' }}</h2>
            <a routerLink="/app/announcements" class="link">{{ 'الكل' | t: 'All' }}</a>
          </div>
          @for (a of announcements.value()?.slice(0, 3); track a.id) {
            <a class="row plain" routerLink="/app/announcements">
              <div class="grow">
                <div class="title">@if (!a.read) { <span class="dot" aria-hidden="true"></span> }{{ a.title }}</div>
                <div class="caption clip">{{ a.body }}</div>
              </div>
              <span class="caption">{{ a.createdAt | d: 'day' }}</span>
            </a>
          } @empty {
            <div class="empty">{{ 'مفيش إعلانات' | t: 'No announcements' }}</div>
          }
        </section>

        @if (isHr()) {
          <section class="card">
            <div class="card-head"><h2 class="h3">{{ 'عقود وفترات اختبار قربت تخلص' | t: 'Contracts and probations ending soon' }}</h2></div>
            @if (expiring.value(); as x) {
              @for (c of x.contracts; track c.id) {
                <div class="row">
                  <div class="grow">
                    <div class="title">{{ c.employeeName }}</div>
                    <div class="caption">{{ 'العقد المحدد المدة بيخلص' | t: 'Fixed-term contract ends' }} {{ c.endDate | d: 'day' }}</div>
                  </div>
                  <a class="btn sm" [routerLink]="['/app/employees', c.employeeId]">{{ 'افتح' | t: 'Open' }}</a>
                </div>
              }
              @for (c of x.probations; track c.id) {
                <div class="row">
                  <div class="grow">
                    <div class="title">{{ c.employeeName }}</div>
                    <div class="caption">{{ 'فترة الاختبار بتخلص' | t: 'Probation ends' }} {{ c.probationEnds | d: 'day' }}</div>
                  </div>
                  <a class="btn sm" [routerLink]="['/app/employees', c.employeeId]">{{ 'افتح' | t: 'Open' }}</a>
                </div>
              }
              @if (!x.contracts.length && !x.probations.length) {
                <div class="empty">{{ 'مفيش حاجة خلال الـ 30 يوم الجايين' | t: 'Nothing in the next 30 days' }}</div>
              }
            }
          </section>
        }
      </div>
      }
    </div>
  `,
  styles: `
    .of { font-size: 14px; font-weight: 400; color: var(--ink-muted); }
    .note.late { color: var(--warning); }
    .note.danger { color: var(--danger); }
    a.note, .link { color: var(--accent-text); font-size: 13px; font-weight: 600; }
    .row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); &:last-child { border-bottom: 0; } }
    .grow { flex-grow: 1; min-width: 0; }
    a.plain { color: inherit; text-decoration: none; }
    .clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); margin-inline-end: 6px; vertical-align: middle; }
    .title { font-weight: 600; font-size: 14px; }
    .bar { display: flex; height: 10px; border-radius: 9999px; overflow: hidden; background: var(--surface-sunken); span { min-width: 0; } }
    .ok { background: var(--success); } .late { background: var(--brand-amber); } .leave { background: var(--brand-teal); } .absent { background: var(--danger); }
    .legend { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; font-size: 13px;
      span { display: flex; align-items: center; gap: 8px; } b { margin-inline-start: auto; }
      i { width: 8px; height: 8px; border-radius: 2px; } }
  `,
})
export class Dashboard {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly canPayroll = computed(() => this.auth.hasRole('owner', 'hr', 'accountant'));
  /** Looks after other people; a plain employee gets their own home instead. */
  protected readonly staff = computed(() => this.auth.hasRole('owner', 'hr', 'accountant', 'manager'));
  protected readonly todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

  protected readonly today = resource({
    params: () => (this.staff() ? true : undefined),
    loader: () => this.api.get<AttendanceToday>('/attendance/today'),
  });
  protected readonly pending = resource({
    params: () => (this.staff() ? true : undefined),
    loader: () => this.api.get<LeaveRequest[]>('/leave/requests', { status: 'pending' }),
  });
  protected readonly runs = resource({
    params: () => this.canPayroll(),
    loader: ({ params }) => (params ? this.api.get<PayrollRun[]>('/payroll/runs') : Promise.resolve([])),
  });

  protected readonly announcements = resource({
    params: () => (this.staff() ? true : undefined),
    loader: () => this.api.get<Announcement[]>('/announcements'),
  });
  protected readonly expiring = resource({
    params: () => (this.isHr() ? true : undefined),
    loader: () => this.api.get<ExpiringContracts>('/contracts/expiring', { days: 30 }),
  });

  protected readonly lastRun = computed(() => this.runs.value()?.[0] ?? null);
  protected readonly oldPending = computed(
    () => (this.pending.value() ?? []).filter((r) => Date.now() - Date.parse(r.createdAt) > 2 * 86_400_000).length,
  );
  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(/\s+/)[0] ?? '');
  protected readonly greeting = computed(() => {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(new Date()));
    return h < 12 ? this.i18n.t('صباح الخير يا', 'Good morning,') : this.i18n.t('مساء الخير يا', 'Good evening,');
  });

  protected typeLabel(r: LeaveRequest): string {
    const [ar, en] = LEAVE_TYPE[r.type];
    return this.i18n.t(ar, en);
  }
}
