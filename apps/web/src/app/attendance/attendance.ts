import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import type { AttendanceRecord, Employee, LeaveRequest } from '../core/models';
import { Icon } from '../shared/icon';

type Status = 'onTime' | 'late' | 'leave' | 'absent' | 'off' | 'holiday';

interface TeamDay {
  holiday: { nameAr: string; nameEn: string } | null;
  members: Array<{ employeeId: string; status: Status }>;
}
type Filter = 'all' | 'late' | 'absent' | 'leave';

interface Row {
  employee: Employee;
  record: AttendanceRecord | null;
  status: Status;
}

function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}

/** Screen 02-web-hr/08-attendance: one day, every employee. */
@Component({
  selector: 'app-attendance',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, InitialsPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'الحضور اليومي' | t: 'Daily attendance' }}</h1>
          <span class="caption">
            {{ date() | d: 'long' }}
            @if (team.value()?.holiday; as h) { · <span class="badge accent">{{ i18n.t('إجازة رسمية: ' + h.nameAr, 'Official holiday: ' + h.nameEn) }}</span> }
          </span>
        </div>
        @if (canQr() && !remote()) {
          <div class="actions">
            <a class="btn" routerLink="/app/attendance/qr">{{ 'شاشة QR للمكتب' | t: 'Office QR screen' }}</a>
          </div>
        }
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'حاضر' | t: 'Present' }}</div><div class="value">{{ count('onTime') + count('late') }}</div><div class="caption">{{ 'من' | t: 'of' }} {{ working().length }} {{ 'موظف' | t: 'employees' }}</div></div>
        <div class="stat"><div class="label">{{ 'متأخر' | t: 'Late' }}</div><div class="value">{{ count('late') }}</div><div class="note warn">{{ 'بعد فترة السماح' | t: 'After the grace period' }}</div></div>
        <div class="stat"><div class="label">{{ 'إجازة' | t: 'On leave' }}</div><div class="value">{{ count('leave') }}</div></div>
        <div class="stat"><div class="label">{{ 'غائب' | t: 'Absent' }}</div><div class="value">{{ count('absent') }}</div></div>
      </div>

      <section class="card">
        <div class="toolbar">
          <div class="chips">
            <input class="input date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event || today)" [max]="today" [attr.aria-label]="'اليوم' | t: 'Day'" />
            <button class="chip" [attr.aria-pressed]="filter() === 'all'" (click)="filter.set('all')">{{ 'الكل' | t: 'All' }}</button>
            <button class="chip" [attr.aria-pressed]="filter() === 'late'" (click)="filter.set('late')">{{ 'متأخر' | t: 'Late' }}</button>
            <button class="chip" [attr.aria-pressed]="filter() === 'absent'" (click)="filter.set('absent')">{{ 'غائب' | t: 'Absent' }}</button>
            <button class="chip" [attr.aria-pressed]="filter() === 'leave'" (click)="filter.set('leave')">{{ 'إجازة' | t: 'Leave' }}</button>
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
              <th>{{ 'الدخول' | t: 'In' }}</th>
              <th>{{ 'الخروج' | t: 'Out' }}</th>
              <th>{{ 'طريقة التسجيل' | t: 'Method' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
              <th></th>
            </tr></thead>
            <tbody>
              @for (r of rows(); track r.employee.id) {
                <tr>
                  <td>
                    <a class="person" [routerLink]="['/app/employees', r.employee.id]">
                      <span class="avatar">{{ r.employee.fullName | initials }}</span>
                      <div><span class="name">{{ r.employee.fullName }}</span><span class="sub">{{ r.employee.jobTitle || '—' }}</span></div>
                    </a>
                  </td>
                  <td>{{ r.record?.checkIn ? (r.record!.checkIn | d: 'time') : '—' }}</td>
                  <td>{{ r.record?.checkOut ? (r.record!.checkOut | d: 'time') : '—' }}</td>
                  <td>
                    <span class="method">
                      {{ method(r.record, r.employee) }}
                      @if (r.record?.selfieId; as sid) {
                        <button class="btn ghost icon-btn" type="button" (click)="openSelfie(r, sid)" [attr.aria-label]="('سيلفي الحضور' | t: 'Check-in selfie') + ' · ' + r.employee.fullName">
                          <app-icon name="camera" [size]="17" />
                        </button>
                      }
                    </span>
                  </td>
                  <td>
                    @switch (r.status) {
                      @case ('onTime') { <span class="badge success">{{ 'في الموعد' | t: 'On time' }}</span> }
                      @case ('late') { <span class="badge warning">{{ 'متأخر' | t: 'Late' }} {{ r.record!.lateMinutes }} {{ 'دقيقة' | t: 'min' }}</span> }
                      @case ('leave') { <span class="badge accent">{{ 'إجازة' | t: 'On leave' }}</span> }
                      @case ('absent') { <span class="badge danger">{{ 'غائب' | t: 'Absent' }}</span> }
                      @case ('off') { <span class="badge">{{ 'راحة' | t: 'Rest day' }}</span> }
                      @case ('holiday') { <span class="badge accent">{{ 'إجازة رسمية' | t: 'Holiday' }}</span> }
                    }
                    @if (overtime(r.record); as ot) {
                      <span class="badge plain" [title]="'ساعات إضافية محسوبة من الوردية' | t: 'Overtime worked out from the shift'">+{{ ot }} {{ 'إضافي' | t: 'overtime' }}</span>
                    }
                  </td>
                  <td>
                    @if (isHr()) {
                      <button class="btn ghost" (click)="openFix(r)">{{ 'تصحيح' | t: 'Correct' }}</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">{{ 'لا توجد نتائج' | t: 'No results' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #selfieDialog class="card dialog selfie" (close)="closeSelfie()">
      @if (selfie(); as s) {
        <h2 class="h3">{{ s.name }}</h2>
        <p class="caption">{{ 'سيلفي الحضور' | t: 'Check-in selfie' }} · {{ s.at | d: 'time' }} · {{ 'تُحذف بعد 90 يومًا' | t: 'Deleted after 90 days' }}</p>
        @if (s.url) {
          <img [src]="s.url" [alt]="('سيلفي الحضور' | t: 'Check-in selfie') + ' · ' + s.name" />
        } @else if (s.error) {
          <div class="alert danger">{{ s.error }}</div>
        } @else {
          <div class="ph" aria-busy="true"></div>
        }
        <div class="form-actions">
          <button class="btn" type="button" (click)="selfieDialog.close()">{{ 'إغلاق' | t: 'Close' }}</button>
        </div>
      }
    </dialog>

    <dialog #fixDialog class="card dialog" (close)="fixFor.set(null)">
      @if (fixFor(); as r) {
        <form method="dialog" (submit)="$event.preventDefault(); saveFix()">
          <h2 class="h3">{{ 'تصحيح حضور' | t: 'Correct attendance' }} · {{ r.employee.fullName }}</h2>
          <p class="caption">{{ 'يُسجَّل كتسجيل يدوي من الموارد البشرية.' | t: 'Recorded as a manual entry by HR.' }}</p>
          <div class="form-grid">
            <label class="field">
              <span class="label">{{ 'النوع' | t: 'Type' }}</span>
              <select class="input" name="kind" [(ngModel)]="fixKind">
                <option value="in">{{ 'دخول' | t: 'Check-in' }}</option>
                <option value="out">{{ 'خروج' | t: 'Check-out' }}</option>
              </select>
            </label>
            <label class="field">
              <span class="label">{{ 'الوقت' | t: 'Time' }}</span>
              <input class="input" type="time" name="time" required [(ngModel)]="fixTime" />
            </label>
          </div>
          @if (fixError()) {
            <div class="alert danger">{{ fixError() }}</div>
          }
          <div class="form-actions">
            <button class="btn primary" type="submit" [disabled]="!fixTime">{{ 'احفظ' | t: 'Save' }}</button>
            <button class="btn" type="button" (click)="fixDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
  styles: `
    .note.warn { color: var(--warning); }
    .input.date { width: auto; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(520px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
    .method { display: inline-flex; align-items: center; gap: 6px; }
    .icon-btn { padding: 4px 6px; min-height: 0; }
    .selfie { width: min(380px, calc(100vw - 32px)); display: flex; flex-direction: column; gap: 10px; }
    .selfie:not([open]) { display: none; }
    .selfie img, .selfie .ph { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: var(--radius-md); background: var(--surface-sunken); }
    .selfie img { animation: fade-in var(--dur) var(--ease-out) both; }
  `,
})
export class Attendance {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  protected readonly today = cairoToday();
  protected readonly date = signal(this.today);
  protected readonly filter = signal<Filter>('all');
  protected readonly query = signal('');
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly remote = computed(() => !!this.auth.company()?.settings.remoteWork);
  protected readonly canQr = computed(() => this.auth.hasRole('owner', 'hr', 'manager'));

  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly records = resource({
    params: () => this.date(),
    loader: ({ params }) => this.api.get<AttendanceRecord[]>('/attendance', { from: params, to: params }),
  });
  protected readonly leaves = resource({ loader: () => this.api.get<LeaveRequest[]>('/leave/requests', { status: 'approved' }) });
  /** Who is due in that day (shifts, rota, holidays), worked out by the API. */
  protected readonly team = resource({
    params: () => (this.canQr() ? this.date() : undefined),
    loader: ({ params }) => this.api.get<TeamDay>('/attendance/team', { date: params }),
  });

  protected readonly working = computed(() => this.all().filter((r) => r.status !== 'off' && r.status !== 'holiday'));
  private readonly all = computed<Row[]>(() => {
    const date = this.date();
    const weekend = this.auth.company()?.settings.weekendDays ?? [5, 6];
    const restDay = weekend.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const byEmp = new Map((this.records.value() ?? []).map((r) => [r.employeeId, r]));
    const planned = new Map((this.team.value()?.members ?? []).map((m) => [m.employeeId, m.status]));
    const onLeave = new Set((this.leaves.value() ?? []).filter((l) => l.startDate <= date && l.endDate >= date).map((l) => l.employeeId));
    return (this.employees.value() ?? [])
      .filter((e) => e.hireDate <= date)
      .map((employee) => {
        const record = byEmp.get(employee.id) ?? null;
        const status: Status = record?.checkIn
          ? record.lateMinutes > 0 ? 'late' : 'onTime'
          : onLeave.has(employee.id) ? 'leave'
          : planned.get(employee.id) === 'holiday' ? 'holiday'
          : planned.get(employee.id) === 'off' || (!planned.has(employee.id) && restDay) ? 'off'
          : 'absent';
        return { employee, record, status };
      });
  });

  protected readonly rows = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    return this.all().filter(
      (r) => (f === 'all' || r.status === (f === 'late' ? 'late' : f)) && (!q || r.employee.fullName.toLowerCase().includes(q) || r.employee.code.toLowerCase().includes(q)),
    );
  });

  protected count(s: Status): number {
    return this.all().filter((r) => r.status === s).length;
  }

  /** Overtime on the day as h:mm, or null. */
  protected overtime(r: AttendanceRecord | null): string | null {
    const m = r ? (r.overtimeDayMinutes ?? 0) + (r.overtimeNightMinutes ?? 0) + (r.overtimeRestMinutes ?? 0) : 0;
    return m > 0 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : null;
  }

  protected method(r: AttendanceRecord | null, e: Employee): string {
    if (!r?.method) return '—';
    if (r.method === 'qr') return this.i18n.t('كود QR في المكتب', 'Office QR code');
    if (r.method === 'manual') return this.i18n.t('تسجيل يدوي', 'Manual entry');
    if (r.withinGeofence === false) return this.i18n.t('الموبايل · خارج المكتب', 'Phone · outside office');
    if (r.withinGeofence === null && (this.remote() || e.workMode === 'remote')) return this.i18n.t('عن بُعد', 'Remote');
    return this.i18n.t('الموبايل · GPS', 'Phone · GPS');
  }

  // ── Check-in selfie ─────────────────────────────────────────────────────
  private readonly selfieDialog = viewChild.required<ElementRef<HTMLDialogElement>>('selfieDialog');
  protected readonly selfie = signal<{ name: string; at: string; url: string | null; error: string | null } | null>(null);

  protected async openSelfie(r: Row, id: string): Promise<void> {
    this.selfie.set({ name: r.employee.fullName, at: r.record?.checkIn ?? '', url: null, error: null });
    this.selfieDialog().nativeElement.showModal();
    try {
      const url = await this.api.objectUrl(`/attendance/selfies/${id}`);
      this.selfie.update((s) => (s ? { ...s, url } : (URL.revokeObjectURL(url), s)));
    } catch (err) {
      this.selfie.update((s) => s && { ...s, error: errorMessage(err) });
    }
  }

  protected closeSelfie(): void {
    const url = this.selfie()?.url;
    if (url) URL.revokeObjectURL(url);
    this.selfie.set(null);
  }

  // ── Manual correction ───────────────────────────────────────────────────
  private readonly fixDialog = viewChild.required<ElementRef<HTMLDialogElement>>('fixDialog');
  protected readonly fixFor = signal<Row | null>(null);
  protected readonly fixError = signal<string | null>(null);
  protected fixKind: 'in' | 'out' = 'in';
  protected fixTime = '';

  protected openFix(r: Row): void {
    this.fixKind = r.record?.checkIn ? 'out' : 'in';
    this.fixTime = '';
    this.fixError.set(null);
    this.fixFor.set(r);
    this.fixDialog().nativeElement.showModal();
  }

  protected async saveFix(): Promise<void> {
    const r = this.fixFor();
    if (!r) return;
    try {
      await this.api.post('/attendance/manual', { employeeId: r.employee.id, kind: this.fixKind, at: cairoInstant(this.date(), this.fixTime) });
      this.fixDialog().nativeElement.close();
      this.records.reload();
    } catch (err) {
      this.fixError.set(errorMessage(err));
    }
  }
}

/** ISO instant for a Cairo wall-clock date and time (handles Egypt's summer time). */
function cairoInstant(date: string, time: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess);
  const [h, m] = parts.split(':').map(Number) as [number, number];
  const [th, tm] = time.split(':').map(Number) as [number, number];
  let offsetMin = h * 60 + m - (th * 60 + tm);
  if (offsetMin < -720) offsetMin += 1440;
  if (offsetMin > 720) offsetMin -= 1440;
  return new Date(guess.getTime() - offsetMin * 60_000).toISOString();
}
