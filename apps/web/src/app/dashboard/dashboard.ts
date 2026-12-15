import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, EgpPipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { LEAVE_TYPE } from '../core/labels';
import { CountUp } from '../shared/count-up';
import { AttendanceTrend } from './attendance-trend';
import { FirstSteps } from './first-steps';
import { MyHome } from './my-home';
import { PunchCard } from '../me/punch-card';
import type { AttendanceDay, AttendanceTeam, AttendanceToday, LeaveRequest, PayrollRun, Announcement, ExpiringContracts } from '../core/models';

/** Screen 02-web-hr/01-dashboard, with the HR modules that exist today. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, TPipe, DatePipe, EgpPipe, InitialsPipe, CountUp, MyHome, PunchCard, AttendanceTrend, FirstSteps],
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
      @if (auth.user()?.employeeId) { <app-punch-card (punched)="today.reload(); team.reload()" /> }
      @if (isHr()) {
        <app-first-steps [ready]="today.hasValue() && trend.hasValue() && runs.hasValue()" [employees]="!!today.value()?.total" [attendance]="anyAttendance()" [payroll]="!!lastRun()" />
      }
      <div class="stats">
        <div class="stat">
          <div class="label">{{ 'الحاضرون اليوم' | t: 'Present today' }}</div>
          <div class="value"><span [countUp]="today.value()?.present"></span>&nbsp;<span class="of">{{ 'من' | t: 'of' }} {{ today.value()?.total ?? '—' }}</span></div>
          @if (today.value()?.late) {
            <div class="note late">{{ 'تأخروا:' | t: 'Late:' }} {{ today.value()!.late }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'طلبات إجازة بانتظار القرار' | t: 'Pending leave requests' }}</div>
          <div class="value" [countUp]="pending.value()?.length"></div>
          @if (oldPending() > 0) {
            <div class="note danger">{{ oldPending() }} {{ 'منهم أكثر من يومين' | t: 'waiting over 2 days' }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'في إجازة اليوم' | t: 'On leave today' }}</div>
          <div class="value" [countUp]="today.value()?.onLeave"></div>
        </div>
        @if (canPayroll()) {
          <div class="stat">
            <div class="label">{{ 'كشف رواتب' | t: 'Payroll' }} {{ lastRun()?.period | d: 'month' }}</div>
            @if (lastRun(); as run) {
              <div class="value sm">{{ run.totals.net | egp }}</div>
              <div class="caption">
                {{ 'صافي الرواتب' | t: 'Net pay' }}
                @if (payChange(); as c) { · {{ i18n.t((c > 0 ? 'أعلى ' : 'أقل ') + abs(c) + '% عن الشهر السابق', abs(c) + '% ' + (c > 0 ? 'above' : 'below') + ' the month before') }} }
              </div>
              <a class="note" [routerLink]="['/app/payroll', run.id]">{{ run.status === 'draft' ? ('مسودة: راجعها واعتمدها' | t: 'Draft: review and approve') : ('معتمد: افتحه' | t: 'Approved: open') }}</a>
            } @else {
              <div class="value">—</div>
              <a class="note" routerLink="/app/payroll">{{ 'أنشئ أول كشف رواتب' | t: 'Run the first one' }}</a>
            }
          </div>
        }
      </div>

      <div class="wide">
        <app-attendance-trend [days]="trend.value() ?? []" />

        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'الحضور اليوم' | t: 'Attendance today' }}</h2>
            <a routerLink="/app/attendance" class="link">{{ 'كل الموظفين' | t: 'Everyone' }}</a>
          </div>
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
              <span><i class="absent"></i>{{ 'لم يحن بعد' | t: 'Not in yet' }} <b>{{ t.absent }}</b></span>
            </div>
            @for (m of missing().slice(0, 5); track m.employeeId) {
              <a class="row plain" [routerLink]="['/app/employees', m.employeeId]">
                <span class="avatar">{{ m.fullName | initials }}</span>
                <div class="grow">
                  <div class="title">{{ m.fullName }}</div>
                  <div class="caption">{{ m.checkIn ? (m.checkIn | d: 'time') : ('لم يسجّل حضوره' | t: 'No check-in') }}</div>
                </div>
                @if (m.status === 'late') {
                  <span class="badge warning">{{ i18n.t('متأخر ' + m.lateMinutes + ' د', 'Late ' + m.lateMinutes + ' min') }}</span>
                } @else {
                  <span class="badge danger">{{ 'لم يحن بعد' | t: 'Not in yet' }}</span>
                }
              </a>
            }
            @if (missing().length > 5) { <a routerLink="/app/attendance" class="link">{{ i18n.t('و' + (missing().length - 5) + ' أيضًا', 'And ' + (missing().length - 5) + ' more') }}</a> }
          }
        </section>
      </div>

      <div class="thirds">
        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'بانتظار مراجعتك' | t: 'Waiting for you' }}</h2>
            <a routerLink="/app/leave" class="link">{{ 'كل الطلبات' | t: 'All requests' }}</a>
          </div>
          @for (r of pending.value()?.slice(0, 5); track r.id) {
            <div class="row">
              <span class="avatar">{{ r.employeeName | initials }}</span>
              <div class="grow">
                <div class="title">{{ typeLabel(r) }} · {{ r.days }} {{ 'يوم' | t: r.days === 1 ? 'day' : 'days' }}</div>
                <div class="caption">{{ r.employeeName }} · {{ r.startDate | d: 'day' }}</div>
              </div>
              <a class="btn sm" routerLink="/app/leave">{{ 'مراجعة' | t: 'Review' }}</a>
            </div>
          } @empty {
            <div class="empty">{{ 'لا توجد طلبات معلقة' | t: 'Nothing waiting' }}</div>
          }
        </section>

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
            <div class="empty">{{ 'لا توجد إعلانات' | t: 'No announcements' }}</div>
          }
        </section>

        @if (isHr()) {
          <section class="card">
            <div class="card-head"><h2 class="h3">{{ 'عقود وفترات اختبار تقترب من نهايتها' | t: 'Contracts and probations ending soon' }}</h2></div>
            @if (expiring.value(); as x) {
              @for (c of x.contracts; track c.id) {
                <div class="row">
                  <div class="grow">
                    <div class="title">{{ c.employeeName }}</div>
                    <div class="caption">{{ 'عقد محدد المدة ينتهي' | t: 'Fixed-term contract ends' }} {{ c.endDate | d: 'day' }}</div>
                  </div>
                  <a class="btn sm" [routerLink]="['/app/employees', c.employeeId]">{{ 'افتح' | t: 'Open' }}</a>
                </div>
              }
              @for (c of x.probations; track c.id) {
                <div class="row">
                  <div class="grow">
                    <div class="title">{{ c.employeeName }}</div>
                    <div class="caption">{{ 'فترة الاختبار تنتهي' | t: 'Probation ends' }} {{ c.probationEnds | d: 'day' }}</div>
                  </div>
                  <a class="btn sm" [routerLink]="['/app/employees', c.employeeId]">{{ 'افتح' | t: 'Open' }}</a>
                </div>
              }
              @if (!x.contracts.length && !x.probations.length) {
                <div class="empty">{{ 'لا يوجد شيء خلال الـ 30 يومًا القادمة' | t: 'Nothing in the next 30 days' }}</div>
              }
            }
          </section>
        }
      </div>
      }
    </div>
  `,
  styles: `
    .wide { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: var(--space-5); }
    @media (max-width: 1000px) { .wide { grid-template-columns: minmax(0, 1fr); } }
    .thirds { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: var(--space-5); align-items: start; }
    .wide > *, .thirds > * { animation: rise-in var(--dur-slow) var(--ease-out) both; }
    .wide > :nth-child(2), .thirds > :nth-child(2) { animation-delay: 80ms; } .thirds > :nth-child(3) { animation-delay: 160ms; }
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
    .bar, .legend { .ok { background: var(--chart-ontime); } .late { background: var(--chart-late); } .leave { background: var(--line-strong); } .absent { background: var(--chart-absent); } }
    .legend { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; font-size: 13px;
      span { display: flex; align-items: center; gap: 8px; } b { margin-inline-start: auto; }
      i { width: 8px; height: 8px; border-radius: 2px; } }
  `,
})
export class Dashboard {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly canPayroll = computed(() => this.auth.hasRole('owner', 'hr', 'accountant'));
  /** Looks after other people; a plain employee gets their own home instead. */
  protected readonly staff = computed(() => this.auth.hasRole('owner', 'hr', 'accountant', 'manager'));
  protected readonly todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

  protected readonly today = resource({
    params: () => (this.staff() ? true : undefined),
    loader: () => this.api.get<AttendanceToday>('/attendance/today'),
  });
  protected readonly trend = resource({
    params: () => (this.staff() ? true : undefined),
    loader: () => this.api.get<AttendanceDay[]>('/attendance/trend', { days: 14 }),
  });
  /** Names behind today's numbers (accountants see only the numbers). */
  protected readonly team = resource({
    params: () => (this.auth.hasRole('owner', 'hr', 'manager') ? true : undefined),
    loader: () => this.api.get<AttendanceTeam>('/attendance/team'),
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
  /** Net pay against the run before, in whole percent; null when there is nothing to compare. */
  protected readonly payChange = computed(() => {
    const [now, before] = this.runs.value() ?? [];
    return now && before?.totals.net ? Math.round((now.totals.net / before.totals.net - 1) * 100) || null : null;
  });
  protected readonly anyAttendance = computed(() => !!this.today.value()?.present || (this.trend.value() ?? []).some((d) => d.onTime + d.late > 0));
  /** Not in yet, then the latest arrivals. */
  protected readonly missing = computed(() =>
    (this.team.value()?.members ?? [])
      .filter((m) => m.status === 'absent' || m.status === 'late')
      .sort((a, b) => Number(b.status === 'absent') - Number(a.status === 'absent') || b.lateMinutes - a.lateMinutes),
  );
  protected readonly oldPending = computed(
    () => (this.pending.value() ?? []).filter((r) => Date.now() - Date.parse(r.createdAt) > 2 * 86_400_000).length,
  );
  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(/\s+/)[0] ?? '');
  protected readonly greeting = computed(() => {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(new Date()));
    return h < 12 ? this.i18n.t('صباح الخير يا', 'Good morning,') : this.i18n.t('مساء الخير يا', 'Good evening,');
  });

  protected abs(n: number): number {
    return Math.abs(n);
  }

  protected typeLabel(r: LeaveRequest): string {
    const [ar, en] = LEAVE_TYPE[r.type];
    return this.i18n.t(`إجازة ${ar}`, `${en} leave`);
  }
}
