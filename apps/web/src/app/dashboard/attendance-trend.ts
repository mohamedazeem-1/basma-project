import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import type { AttendanceDay } from '../core/models';

/** The last working days as stacked columns: on time, late, absent. Hover, focus or the table give exact numbers. */
@Component({
  selector: 'app-attendance-trend',
  imports: [TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <div class="card-head">
        <h2 class="h3">{{ 'الحضور في آخر أسبوعين' | t: 'Attendance, last two weeks' }}</h2>
        @if (worked().length) {
          <button type="button" class="link" [attr.aria-pressed]="table()" (click)="table.set(!table())">{{ table() ? i18n.t('رسم', 'Chart') : i18n.t('جدول', 'Table') }}</button>
        }
      </div>

      @if (!worked().length) {
        <div class="empty">{{ 'بمجرد أن يبدأ الموظفون في تسجيل الحضور، سترى هنا من يحضر ومن يتأخر كل يوم.' | t: 'Once people start checking in, you will see who comes in and who is late each day.' }}</div>
      } @else if (table()) {
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>{{ 'اليوم' | t: 'Day' }}</th><th>{{ 'في الموعد' | t: 'On time' }}</th><th>{{ 'متأخر' | t: 'Late' }}</th><th>{{ 'غائب' | t: 'Absent' }}</th><th>{{ 'إجازة' | t: 'Leave' }}</th></tr></thead>
            <tbody>
              @for (d of worked(); track d.date) {
                <tr><td>{{ d.date | d: 'day' }}</td><td>{{ d.onTime }}</td><td>{{ d.late }}</td><td>{{ d.absent }}</td><td>{{ d.onLeave }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="summary">
          <b>{{ rate() }}%</b> {{ 'متوسط الحضور' | t: 'average attendance' }}
          <span class="muted">· {{ i18n.t('التأخير ' + lateRate() + '% ممن حضروا', lateRate() + '% of those came late') }}</span>
        </p>
        <div class="plot" (mouseleave)="active.set(null)">
          <div class="grid" aria-hidden="true">
            @for (t of ticks(); track t) { <span [style.bottom.%]="(t / top()) * 100"><i>{{ t }}</i></span> }
          </div>
          @for (d of worked(); track d.date) {
            <button type="button" class="day" [class.on]="active() === d" [attr.aria-label]="label(d)" (mouseenter)="active.set(d)" (focus)="active.set(d)" (blur)="active.set(null)" (click)="active.set(d)" [style.--i]="$index">
              <span class="stack">
                @if (d.absent) { <span class="absent" [style.height.%]="(d.absent / top()) * 100"></span> }
                @if (d.late) { <span class="late" [style.height.%]="(d.late / top()) * 100"></span> }
                @if (d.onTime) { <span class="ontime" [style.height.%]="(d.onTime / top()) * 100"></span> }
              </span>
            </button>
          }
        </div>
        <div class="axis" aria-hidden="true">
          @for (d of worked(); track d.date) { <span>{{ dayNumber(d.date) }}</span> }
        </div>
        <!-- The readout and the legend are one line, so nothing covers the columns. -->
        <div class="legend">
          <span class="when">{{ active() ? (active()!.date | d: 'day') : i18n.t('المجموع', 'Total') }}</span>
          <span><i class="ontime"></i>{{ 'في الموعد' | t: 'On time' }} <b>{{ shown().onTime }}</b></span>
          <span><i class="late"></i>{{ 'متأخر' | t: 'Late' }} <b>{{ shown().late }}</b></span>
          <span><i class="absent"></i>{{ 'غائب' | t: 'Absent' }} <b>{{ shown().absent }}</b></span>
          <span class="muted">{{ 'إجازة' | t: 'Leave' }} <b>{{ shown().onLeave }}</b></span>
        </div>
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .card { height: 100%; }
    .link { padding: 4px 8px; border: 0; background: none; color: var(--accent-text); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .table { min-width: 0; th, td { padding: 8px 6px; } }
    .summary { margin: 0; font-size: 14px; }
    .summary b { font-size: 26px; line-height: 34px; }
    .plot { position: relative; display: flex; height: 170px; margin-top: 8px; padding-inline-start: 26px; }
    .grid { position: absolute; inset: 0; }
    .grid span { position: absolute; inset-inline: 26px 0; border-top: 1px solid var(--line); }
    .grid i { position: absolute; inset-inline-end: 100%; top: -10px; width: 26px; padding-inline-end: 8px; text-align: end; font-style: normal; font-size: 11px; line-height: 20px; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
    .day { position: relative; flex: 1; min-width: 0; padding: 0; border: 0; border-radius: 6px; background: none; cursor: default; }
    .day.on { background: color-mix(in srgb, var(--ink) 6%, transparent); }
    .stack { display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; height: 100%; width: min(20px, 64%); margin: 0 auto; transform-origin: bottom; animation: grow-y 560ms var(--ease-out) calc(160ms + var(--i) * 45ms) both; }
    .stack > :first-child { border-radius: 4px 4px 0 0; }
    .ontime { background: var(--chart-ontime); } .late { background: var(--chart-late); } .absent { background: var(--chart-absent); }
    .axis { display: flex; padding-inline-start: 26px; span { flex: 1; text-align: center; font-size: 11px; color: var(--ink-muted); font-variant-numeric: tabular-nums; } }
    .legend { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 13px; span { display: inline-flex; align-items: center; gap: 6px; } i { width: 10px; height: 10px; border-radius: 3px; } b { font-variant-numeric: tabular-nums; } }
    .when { min-width: 92px; font-weight: 600; }
  `,
})
export class AttendanceTrend {
  protected readonly i18n = inject(I18n);
  readonly days = input<AttendanceDay[]>([]);
  protected readonly table = signal(false);
  protected readonly active = signal<AttendanceDay | null>(null);

  /** Rest days and holidays have nobody due in, and the days before the first check-in say nothing. */
  protected readonly worked = computed(() => {
    const days = this.days();
    const first = days.findIndex((d) => d.onTime + d.late > 0);
    return first < 0 ? [] : days.slice(first).filter((d) => d.onTime + d.late + d.absent + d.onLeave > 0);
  });
  protected readonly total = computed(() =>
    this.worked().reduce((a, d) => ({ onTime: a.onTime + d.onTime, late: a.late + d.late, absent: a.absent + d.absent, onLeave: a.onLeave + d.onLeave }), { onTime: 0, late: 0, absent: 0, onLeave: 0 }),
  );
  protected readonly shown = computed(() => this.active() ?? this.total());
  /** Of the people due in (leave is not an absence). */
  protected readonly rate = computed(() => {
    const t = this.total();
    return Math.round(((t.onTime + t.late) / Math.max(1, t.onTime + t.late + t.absent)) * 100);
  });
  protected readonly lateRate = computed(() => Math.round((this.total().late / Math.max(1, this.total().onTime + this.total().late)) * 100));

  private readonly step = computed(() => {
    const most = Math.max(1, ...this.worked().map((d) => d.onTime + d.late + d.absent));
    const raw = most / 4;
    const unit = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
    return [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= raw)!;
  });
  protected readonly top = computed(() => Math.ceil(Math.max(1, ...this.worked().map((d) => d.onTime + d.late + d.absent)) / this.step()) * this.step());
  protected readonly ticks = computed(() => Array.from({ length: this.top() / this.step() + 1 }, (_, i) => i * this.step()));

  protected dayNumber(date: string): number {
    return Number(date.slice(8));
  }

  protected label(d: AttendanceDay): string {
    const day = new Intl.DateTimeFormat(this.i18n.locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d.date));
    return this.i18n.t(`${day}: ${d.onTime} في الموعد، ${d.late} متأخر، ${d.absent} غائب، ${d.onLeave} إجازة`, `${day}: ${d.onTime} on time, ${d.late} late, ${d.absent} absent, ${d.onLeave} on leave`);
  }
}
