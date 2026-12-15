import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { DatePipe, EgpPipe, I18n, TPipe } from '../core/i18n';
import { LEAVE_TYPE } from '../core/labels';
import type { Announcement, AttendanceRecord, LeaveBalance, LeaveRequest, MyPayslip } from '../core/models';
import type { MyReports } from '../core/reports';
import { PunchCard } from '../me/punch-card';

/** Home for a plain employee: my day, my report, my leave and my last payslip. */
@Component({
  selector: 'app-my-home',
  imports: [RouterLink, TPipe, DatePipe, EgpPipe, PunchCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-punch-card (punched)="attendance.reload()" />
    <div class="stats">
      <a class="stat plain" routerLink="/app/my-attendance">
        <div class="label">{{ 'حضوري اليوم' | t: 'My day' }}</div>
        @if (todayRecord(); as r) {
          <div class="value sm">{{ r.checkIn | d: 'time' }}@if (r.checkOut) { – {{ r.checkOut | d: 'time' }} }</div>
          @if (r.lateMinutes > 0) {
            <div class="note late">{{ i18n.t('متأخر ' + r.lateMinutes + ' دقيقة', 'Late by ' + r.lateMinutes + ' min') }}</div>
          } @else {
            <div class="note ok">{{ (r.checkOut ? 'انصرفت' : 'حاضر') | t: (r.checkOut ? 'Checked out' : 'Checked in') }}</div>
          }
        } @else {
          <div class="value sm">{{ 'لم تسجّل حضورك بعد' | t: 'Not checked in' }}</div>
        }
      </a>
      <a class="stat plain" routerLink="/app/reports">
        <div class="label">{{ 'تقرير اليوم' | t: "Today's report" }}</div>
        @if (todayReport(); as r) {
          <div class="value sm">{{ 'مكتوب' | t: 'Written' }}</div>
          <div class="note" [class.ok]="!!r.reviewedAt">{{ (r.reviewedAt ? 'قرأه مديرك' : 'بانتظار أن يقرأه مديرك') | t: (r.reviewedAt ? 'Read by your manager' : 'Waiting for your manager') }}</div>
        } @else {
          <div class="value sm">{{ 'ليس بعد' | t: 'Not yet' }}</div>
          <div class="note link">{{ 'اكتبه الآن' | t: 'Write it now' }}</div>
        }
      </a>
      <a class="stat plain" routerLink="/app/leave">
        <div class="label">{{ 'رصيد الإجازات' | t: 'Leave balance' }} {{ balance.value()?.year }}</div>
        <div class="value">{{ balance.value()?.available ?? '—' }} <span class="of">{{ 'من' | t: 'of' }} {{ balance.value()?.entitlement ?? '—' }} {{ 'يوم' | t: 'days' }}</span></div>
        <div class="note link">{{ 'اطلب إجازة' | t: 'Request leave' }}</div>
      </a>
      <a class="stat plain" routerLink="/app/my-pay">
        <div class="label">{{ 'آخر راتب' | t: 'Last pay' }} @if (lastSlip()) { {{ lastSlip()!.period | d: 'month' }} }</div>
        <div class="value sm">{{ lastSlip() ? (lastSlip()!.net | egp) : '—' }}</div>
        <div class="note link">{{ 'القسائم' | t: 'Payslips' }}</div>
      </a>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head">
          <h2 class="h3">{{ 'طلبات إجازتي' | t: 'My leave requests' }}</h2>
          <a routerLink="/app/leave" class="link">{{ 'الكل' | t: 'All' }}</a>
        </div>
        @for (r of leave.value()?.slice(0, 4); track r.id) {
          <div class="row">
            <div class="grow">
              <div class="title">{{ 'إجازة' | t: 'Leave' }} {{ typeLabel(r) }} · {{ r.days }} {{ 'يوم' | t: 'day(s)' }}</div>
              <div class="caption">{{ r.startDate | d: 'day' }}@if (r.endDate !== r.startDate) { – {{ r.endDate | d: 'day' }} }</div>
            </div>
            <span class="badge" [class.success]="r.status === 'approved'" [class.warning]="r.status === 'pending'" [class.danger]="r.status === 'rejected'" [class.plain]="r.status === 'cancelled'">{{ statusLabel(r) }}</span>
          </div>
        } @empty {
          <div class="empty">{{ 'لا توجد طلبات.' | t: 'No requests.' }}</div>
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
    </div>
  `,
  styles: `
    :host { display: contents; }
    a.plain { color: inherit; text-decoration: none; }
    a.stat:hover { border-color: var(--line-strong); }
    .of { font-size: 14px; font-weight: 400; color: var(--ink-muted); }
    .note.late { color: var(--warning); }
    .note.ok { color: var(--success); }
    .note.link, .link { color: var(--accent-text); font-size: 13px; font-weight: 600; }
    .row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); &:last-child { border-bottom: 0; } }
    .grow { flex-grow: 1; min-width: 0; }
    .clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); margin-inline-end: 6px; vertical-align: middle; }
    .title { font-weight: 600; font-size: 14px; }
  `,
})
export class MyHome {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  private readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

  protected readonly attendance = resource({ loader: () => this.api.get<AttendanceRecord[]>('/attendance', { from: this.today, to: this.today }) });
  private readonly reports = resource({ loader: () => this.api.get<MyReports>('/reports/me') });
  protected readonly balance = resource({ loader: () => this.api.get<LeaveBalance>('/leave/balance/me') });
  private readonly slips = resource({ loader: () => this.api.get<MyPayslip[]>('/payroll/payslips/me') });
  protected readonly leave = resource({ loader: () => this.api.get<LeaveRequest[]>('/leave/requests') });
  protected readonly announcements = resource({ loader: () => this.api.get<Announcement[]>('/announcements') });

  protected readonly todayRecord = computed(() => (this.attendance.value() ?? []).find((r) => r.checkIn) ?? null);
  protected readonly todayReport = computed(() => {
    const m = this.reports.value();
    return m ? (m.reports.find((r) => r.date === m.today) ?? null) : null;
  });
  protected readonly lastSlip = computed(() => this.slips.value()?.[0] ?? null);

  protected typeLabel(r: LeaveRequest): string {
    const [ar, en] = LEAVE_TYPE[r.type];
    return this.i18n.t(ar, en);
  }

  protected statusLabel(r: LeaveRequest): string {
    const t = (ar: string, en: string) => this.i18n.t(ar, en);
    switch (r.status) {
      case 'approved': return t('تمت الموافقة عليها', 'Approved');
      case 'rejected': return t('مرفوضة', 'Rejected');
      case 'cancelled': return t('ملغاة', 'Cancelled');
      default: return r.managerApprovedAt ? t('بانتظار الموارد البشرية', 'Waiting for HR') : t('بانتظار الرد', 'Pending');
    }
  }
}
