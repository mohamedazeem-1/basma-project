import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import type { AttendanceRecord } from '../core/models';

function cairoMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
}

function lastDay(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y!, m!, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** The employee's own attendance, one month at a time. Punching in and out is done in the phone app. */
@Component({
  selector: 'app-my-attendance',
  imports: [TPipe, DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'حضوري' | t: 'My attendance' }}</h1>
          <span class="caption">{{ 'البصمة (حضور وانصراف) بتتعمل من تطبيق بصمة على الموبايل.' | t: 'You check in and out with the Basma phone app.' }}</span>
        </div>
        <div class="actions">
          <input class="input" type="month" [ngModel]="month()" (ngModelChange)="month.set($event || current)" [max]="current" [attr.aria-label]="'الشهر' | t: 'Month'" />
        </div>
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'أيام الحضور' | t: 'Days present' }}</div><div class="value">{{ summary().days }}</div></div>
        <div class="stat"><div class="label">{{ 'مرات التأخير' | t: 'Late arrivals' }}</div><div class="value">{{ summary().late }}</div>
          @if (summary().lateMinutes) { <div class="note late">{{ i18n.t(summary().lateMinutes + ' دقيقة في الشهر', summary().lateMinutes + ' min this month') }}</div> }
        </div>
        <div class="stat"><div class="label">{{ 'ساعات الشغل' | t: 'Hours worked' }}</div><div class="value">{{ hours(summary().worked) }}</div></div>
        <div class="stat"><div class="label">{{ 'وقت إضافي' | t: 'Overtime' }}</div><div class="value">{{ hours(summary().overtime) }}</div></div>
      </div>

      <section class="card">
        @if (records.error(); as e) {
          <div class="alert danger" role="alert">{{ message(e) }}</div>
        } @else {
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ 'اليوم' | t: 'Day' }}</th>
                  <th>{{ 'الحضور' | t: 'In' }}</th>
                  <th>{{ 'الانصراف' | t: 'Out' }}</th>
                  <th>{{ 'ساعات' | t: 'Hours' }}</th>
                  <th>{{ 'ملاحظات' | t: 'Notes' }}</th>
                </tr>
              </thead>
              <tbody>
                @for (r of rows(); track r.id) {
                  <tr>
                    <td>{{ r.workDate | d: 'long' }}</td>
                    <td>{{ r.checkIn ? (r.checkIn | d: 'time') : '—' }}</td>
                    <td>{{ r.checkOut ? (r.checkOut | d: 'time') : '—' }}</td>
                    <td>{{ r.workedMinutes ? hours(r.workedMinutes) : '—' }}</td>
                    <td class="notes">
                      @if (r.lateMinutes > 0) { <span class="badge warning">{{ i18n.t('متأخر ' + r.lateMinutes + ' د', 'Late ' + r.lateMinutes + ' min') }}</span> }
                      @if (overtime(r); as ot) { <span class="badge accent">{{ i18n.t('إضافي ' + hours(ot), 'Overtime ' + hours(ot)) }}</span> }
                      @if (r.dayType === 'holiday') { <span class="badge plain">{{ 'إجازة رسمية' | t: 'Holiday' }}</span> }
                      @if (r.dayType === 'rest') { <span class="badge plain">{{ 'يوم راحة' | t: 'Rest day' }}</span> }
                      @if (r.checkIn && !r.checkOut && r.workDate !== today) { <span class="badge danger">{{ 'مفيش انصراف' | t: 'No check-out' }}</span> }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="empty">{{ records.isLoading() ? ('بيحمّل…' | t: 'Loading…') : ('مفيش حضور مسجل في الشهر ده.' | t: 'No attendance this month.') }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          <p class="caption">{{ 'لو في بصمة غلط أو ناقصة كلّم الـ HR يصلّحها.' | t: 'If a punch is wrong or missing, ask HR to fix it.' }}</p>
        }
      </section>
    </div>
  `,
  styles: `
    .note.late { color: var(--warning); }
    .notes { display: flex; flex-wrap: wrap; gap: 4px; }
  `,
})
export class MyAttendance {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly current = cairoMonth();
  protected readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  protected readonly month = signal(this.current);

  protected readonly records = resource({
    params: () => this.month(),
    loader: ({ params }) => this.api.get<AttendanceRecord[]>('/attendance', { from: `${params}-01`, to: lastDay(params) }),
  });

  protected readonly rows = computed(() => [...(this.records.value() ?? [])].sort((a, b) => b.workDate.localeCompare(a.workDate)));

  protected readonly summary = computed(() => {
    const rows = this.records.value() ?? [];
    return {
      days: rows.filter((r) => r.checkIn).length,
      late: rows.filter((r) => r.lateMinutes > 0).length,
      lateMinutes: rows.reduce((n, r) => n + (r.lateMinutes || 0), 0),
      worked: rows.reduce((n, r) => n + (r.workedMinutes || 0), 0),
      overtime: rows.reduce((n, r) => n + this.overtime(r), 0),
    };
  });

  protected overtime(r: AttendanceRecord): number {
    return (r.overtimeDayMinutes ?? 0) + (r.overtimeNightMinutes ?? 0);
  }

  protected hours(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return this.i18n.t(m ? `${h} س ${m} د` : `${h} س`, m ? `${h}h ${m}m` : `${h}h`);
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
