import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { WEEKDAYS } from '../core/labels';
import type { Holiday, Shift, ShiftWarning } from '../core/models';

type Tab = 'rota' | 'shifts' | 'holidays';

interface RotaDay {
  date: string;
  dayType: 'work' | 'rest' | 'holiday';
  shiftId: string | null;
  startTime: string | null;
  endTime: string | null;
  override: boolean;
}

interface Rota {
  from: string;
  to: string;
  holidays: Holiday[];
  employees: Array<{ id: string; code: string; fullName: string; shiftId: string | null; days: RotaDay[]; warnings: ShiftWarning[] }>;
}

interface Suggested {
  year: number;
  available: number[];
  holidays: Array<{ date: string; nameAr: string; nameEn: string; tentative: boolean; added: boolean }>;
}

interface ShiftForm {
  id: string | null;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  workDays: number[];
}

const WARNING_TEXT: Record<ShiftWarning['code'], [string, string]> = {
  WORK_OVER_8H: ['أكثر من 8 ساعات عمل في اليوم', 'More than 8 working hours a day'],
  PRESENCE_OVER_10H: ['أكثر من 10 ساعات تواجد بالاستراحة', 'More than 10 hours on the premises'],
  BREAK_TOO_SHORT: ['استراحة أقل من ساعة لعمل أكثر من 5 ساعات', 'Break under an hour for more than 5 hours of work'],
  WEEK_OVER_48H: ['أكثر من 48 ساعة في الأسبوع', 'More than 48 hours a week'],
  NO_WEEKLY_REST: ['لا يوجد يوم راحة في الأسبوع', 'No weekly rest day'],
  SEVEN_DAYS_IN_A_ROW: ['7 أيام عمل متتالية بدون راحة', 'Seven working days in a row'],
};

/** Saturday on or before the date: Egyptian work weeks start on Saturday. */
function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}

/**
 * Shifts and holidays: the weekly rota (variable shifts and days off), the shift patterns with
 * Labour Law 14/2025 checks, and the official holiday calendar. Managers see the rota of their
 * team; HR manages everything.
 */
@Component({
  selector: 'app-schedule',
  imports: [FormsModule, RouterLink, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'الدوام والورديات' | t: 'Shifts and holidays' }}</h1>
          <span class="caption">{{ 'من يعمل ومتى، ويُحسب الإضافي والتأخير على أساس ذلك' | t: 'Who works when; lateness and overtime are measured against it' }}</span>
        </div>
      </header>

      <nav class="tabs" role="tablist">
        <button role="tab" [attr.aria-selected]="tab() === 'rota'" (click)="tab.set('rota')">{{ 'جدول الأسبوع' | t: 'Weekly rota' }}</button>
        <button role="tab" [attr.aria-selected]="tab() === 'shifts'" (click)="tab.set('shifts')">{{ 'الورديات' | t: 'Shifts' }}</button>
        <button role="tab" [attr.aria-selected]="tab() === 'holidays'" (click)="tab.set('holidays')">{{ 'العطلات الرسمية' | t: 'Official holidays' }}</button>
      </nav>

      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }

      @switch (tab()) {
        @case ('rota') {
          <section class="card">
            <div class="toolbar">
              <div class="chips">
                <button class="btn sm" type="button" (click)="moveWeek(-7)">{{ '‹ الأسبوع الماضي' | t: '‹ Previous week' }}</button>
                <span class="strong">{{ week() | d: 'day' }} – {{ weekEnd() | d: 'date' }}</span>
                <button class="btn sm" type="button" (click)="moveWeek(7)">{{ 'الأسبوع القادم ›' | t: 'Next week ›' }}</button>
              </div>
              @if (pending().size) {
                <div class="chips">
                  <span class="caption">{{ pending().size }} {{ 'تغيير' | t: 'changes' }}</span>
                  <button class="btn sm" type="button" (click)="discard()">{{ 'إلغاء' | t: 'Discard' }}</button>
                  <button class="btn sm primary" type="button" [disabled]="busy()" (click)="saveRota()">{{ 'حفظ الجدول' | t: 'Save rota' }}</button>
                </div>
              }
            </div>
            @if (rotaWarnings().length) {
              <div class="alert warning" role="status">
                @for (w of rotaWarnings(); track w) { <div>{{ w }}</div> }
              </div>
            }
            <div class="table-wrap">
              <table class="table rota">
                <thead>
                  <tr>
                    <th>{{ 'الموظف' | t: 'Employee' }}</th>
                    @for (d of days(); track d) {
                      <th [class.holiday]="holidayOn(d)">
                        <div>{{ dayName(d) }}</div>
                        <div class="caption">{{ d | d: 'day' }}</div>
                        @if (holidayOn(d); as h) { <div class="badge accent tiny">{{ i18n.t(h.nameAr, h.nameEn) }}</div> }
                      </th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (e of rota.value()?.employees ?? []; track e.id) {
                    <tr>
                      <td>
                        <a [routerLink]="['/app/employees', e.id]">{{ e.fullName }}</a>
                        <div class="caption">{{ shiftName(e.shiftId) }}</div>
                        @for (w of e.warnings; track w.code) { <span class="badge warning tiny">{{ warnText(w) }}</span> }
                      </td>
                      @for (d of e.days; track d.date) {
                        <td [class.rest]="d.dayType !== 'work'" [class.changed]="pending().has(e.id + '|' + d.date)" [class.override]="d.override">
                          <select class="input cell" [ngModel]="cellValue(e.id, d)" (ngModelChange)="setCell(e.id, d.date, $event)" [attr.aria-label]="e.fullName + ' · ' + d.date">
                            <option value="auto">{{ autoLabel(e.shiftId, d.date) }}</option>
                            @for (s of activeShifts(); track s.id) { <option [value]="s.id">{{ s.name }} {{ s.startTime }}</option> }
                            <option value="off">{{ 'راحة' | t: 'Day off' }}</option>
                          </select>
                          @if (d.dayType === 'holiday') { <div class="caption">{{ 'عطلة رسمية' | t: 'Holiday' }}</div> }
                        </td>
                      }
                    </tr>
                  } @empty {
                    <tr><td [attr.colspan]="8" class="empty">{{ 'لا يوجد موظفون' | t: 'No employees' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="caption">{{ 'تلقائي = الوردية الأساسية للموظف. اليوم الذي تغيّره هنا له الأولوية في هذا اليوم فقط.' | t: 'Auto = the employee’s usual shift. A day changed here overrides it for that day only.' }}</p>
          </section>
        }

        @case ('shifts') {
          <section class="card">
            <div class="card-head">
              <h2 class="h3">{{ 'الورديات' | t: 'Shifts' }}</h2>
              @if (isHr()) { <button class="btn primary sm" type="button" (click)="openShift(null)">{{ '+ وردية جديدة' | t: '+ New shift' }}</button> }
            </div>
            <div class="table-wrap">
              <table class="table">
                <thead><tr>
                  <th>{{ 'الوردية' | t: 'Shift' }}</th>
                  <th>{{ 'المواعيد' | t: 'Hours' }}</th>
                  <th>{{ 'أيام العمل' | t: 'Working days' }}</th>
                  <th>{{ 'الموظفين' | t: 'Employees' }}</th>
                  <th>{{ 'القانون' | t: 'Law check' }}</th>
                  <th></th>
                </tr></thead>
                <tbody>
                  @for (s of shifts.value() ?? []; track s.id) {
                    <tr [class.muted]="!s.isActive">
                      <td><strong>{{ s.name }}</strong>@if (!s.isActive) { <span class="badge tiny">{{ 'مغلقة' | t: 'Off' }}</span> }</td>
                      <td class="ltr-cell">{{ s.startTime }}–{{ s.endTime }} <span class="caption">· {{ s.workHours }} {{ 'ساعة عمل' | t: 'h work' }} · {{ s.breakMinutes }} {{ 'د راحة' | t: 'min break' }}</span></td>
                      <td>{{ daysLabel(s.workDays) }}</td>
                      <td>{{ s.employees }}</td>
                      <td>
                        @for (w of s.warnings; track w.code) { <span class="badge warning tiny">{{ warnText(w) }}</span> }
                        @if (!s.warnings.length) { <span class="badge success tiny">{{ 'تم' | t: 'OK' }}</span> }
                      </td>
                      <td>
                        @if (isHr()) {
                          <button class="btn ghost sm" type="button" (click)="openShift(s)">{{ 'تعديل' | t: 'Edit' }}</button>
                          <button class="btn ghost sm" type="button" (click)="toggleShift(s)">{{ s.isActive ? ('إيقافها' | t: 'Turn off') : ('تفعيلها' | t: 'Turn on') }}</button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6" class="empty">{{ 'لا توجد ورديات بعد. من ليس لهم وردية يعملون بمواعيد الشركة من الإعدادات.' | t: 'No shifts yet. Employees without one work the company hours from settings.' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @case ('holidays') {
          <section class="card">
            <div class="card-head">
              <div class="chips">
                @for (y of years; track y) {
                  <button class="chip" type="button" [attr.aria-pressed]="year() === y" (click)="year.set(y)">{{ y }}</button>
                }
              </div>
              @if (isHr() && missing() > 0) {
                <button class="btn primary sm" type="button" [disabled]="busy()" (click)="importHolidays()">
                  {{ i18n.t('إضافة العطلات المقترحة (' + missing() + ')', 'Add suggested holidays (' + missing() + ')') }}
                </button>
              }
            </div>
            <p class="caption">{{ 'الأعياد الهجرية تقديرية حتى يصدر قرار رئيس الوزراء، وأحيانًا تنقل الحكومة الإجازة إلى الخميس. عدّلها عند صدور القرار.' | t: 'Hijri holidays are estimates until the Cabinet decree; the government sometimes moves a holiday to a Thursday. Update them when the decree is out.' }}</p>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>{{ 'التاريخ' | t: 'Date' }}</th><th>{{ 'المناسبة' | t: 'Holiday' }}</th><th></th><th></th></tr></thead>
                <tbody>
                  @for (h of holidays.value() ?? []; track h.id) {
                    <tr>
                      <td>{{ h.date | d: 'long' }}</td>
                      <td>{{ i18n.t(h.nameAr, h.nameEn) }}</td>
                      <td>@if (h.tentative) { <span class="badge warning tiny">{{ 'تقديري' | t: 'Estimated' }}</span> }</td>
                      <td>
                        @if (isHr()) {
                          @if (h.tentative) { <button class="btn ghost sm" type="button" (click)="confirmHoliday(h)">{{ 'تأكيد بقرار' | t: 'Confirmed' }}</button> }
                          <button class="btn ghost sm" type="button" (click)="editHoliday(h)">{{ 'تغيير التاريخ' | t: 'Move' }}</button>
                          <button class="btn ghost-danger sm" type="button" (click)="removeHoliday(h)">{{ 'حذف' | t: 'Delete' }}</button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4" class="empty">{{ 'لا توجد عطلات مسجّلة لهذه السنة' | t: 'No holidays for this year yet' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
            @if (isHr()) {
              <form class="add-holiday" (ngSubmit)="addHoliday()" #hf="ngForm">
                <label class="field"><span class="label">{{ 'التاريخ' | t: 'Date' }}</span><input class="input" type="date" name="hd" required [(ngModel)]="newHoliday.date" /></label>
                <label class="field"><span class="label">{{ 'الاسم بالعربية' | t: 'Name (Arabic)' }}</span><input class="input" name="ha" required [(ngModel)]="newHoliday.nameAr" /></label>
                <label class="field"><span class="label">{{ 'الاسم بالإنجليزية' | t: 'Name (English)' }}</span><input class="input ltr" name="he" required [(ngModel)]="newHoliday.nameEn" /></label>
                <button class="btn" type="submit" [disabled]="busy() || hf.invalid">{{ 'إضافة عطلة' | t: 'Add holiday' }}</button>
              </form>
            }
          </section>
        }
      }
    </div>

    <dialog #shiftDialog class="card dialog">
      <form (ngSubmit)="saveShift()" #sf="ngForm">
        <h2 class="h3">{{ form.id ? ('تعديل الوردية' | t: 'Edit shift') : ('وردية جديدة' | t: 'New shift') }}</h2>
        <label class="field"><span class="label">{{ 'الاسم' | t: 'Name' }}</span><input class="input" name="name" required maxlength="80" [(ngModel)]="form.name" [placeholder]="'مثلًا: صباحي' | t: 'e.g. Morning'" /></label>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'من' | t: 'Starts' }}</span><input class="input" type="time" name="st" required [(ngModel)]="form.startTime" (ngModelChange)="checkLater()" /></label>
          <label class="field"><span class="label">{{ 'إلى' | t: 'Ends' }}</span><input class="input" type="time" name="en" required [(ngModel)]="form.endTime" (ngModelChange)="checkLater()" /></label>
          <label class="field"><span class="label">{{ 'الراحة (دقيقة)' | t: 'Break (minutes)' }}</span><input class="input ltr" type="number" min="0" max="240" name="br" required [(ngModel)]="form.breakMinutes" (ngModelChange)="checkLater()" /></label>
          <label class="field"><span class="label">{{ 'السماح (دقيقة)' | t: 'Grace (minutes)' }}</span><input class="input ltr" type="number" min="0" max="120" name="gr" required [(ngModel)]="form.graceMinutes" /></label>
        </div>
        <fieldset class="days">
          <legend class="label">{{ 'أيام العمل' | t: 'Working days' }}</legend>
          @for (d of weekOrder; track d) {
            <label class="check"><input type="checkbox" [name]="'d' + d" [ngModel]="form.workDays.includes(d)" (ngModelChange)="toggleDay(d, $event)" />{{ i18n.t(weekdays[d]![0], weekdays[d]![1]) }}</label>
          }
        </fieldset>
        @if (check(); as c) {
          <div class="alert" [class.warning]="c.warnings.length" [class.success]="!c.warnings.length" role="status">
            <strong>{{ c.workHours }} {{ 'ساعة عمل في اليوم' | t: 'working hours a day' }}</strong>
            @for (w of c.warnings; track w.code) { <div>{{ warnText(w) }}</div> }
            @if (!c.warnings.length) { <div>{{ 'متوافقة مع قانون العمل 14/2025' | t: 'Within Labour Law 14/2025' }}</div> }
          </div>
        }
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="shiftDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || sf.invalid || !form.workDays.length">{{ 'حفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .rota th, .rota td { vertical-align: top; min-width: 112px; }
    .rota th:first-child, .rota td:first-child { min-width: 160px; }
    .rota td.rest { background: var(--surface-sunken); }
    .rota td.override .cell { border-color: var(--accent); }
    .rota td.changed .cell { border-color: var(--warning); border-width: 2px; }
    .rota th.holiday { color: var(--accent); }
    .cell { padding: 4px 6px; min-height: 32px; font-size: 13px; }
    .tiny { font-size: 11px; padding: 1px 6px; margin-top: 2px; }
    .strong { font-weight: 600; }
    .muted td { opacity: 0.6; }
    .ltr-cell { white-space: nowrap; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(560px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    .dialog form { display: flex; flex-direction: column; gap: 14px; }
    .days { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 8px 16px; }
    .row-end { display: flex; justify-content: flex-end; gap: 8px; }
    .add-holiday { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-top: 16px; }
    .add-holiday .field { min-width: 160px; flex: 1; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  `,
})
export class Schedule {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  protected readonly weekdays = WEEKDAYS;
  protected readonly weekOrder = [6, 0, 1, 2, 3, 4, 5];
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly tab = signal<Tab>('rota');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  // ── Rota ──
  protected readonly week = signal(weekStart(cairoToday()));
  protected readonly weekEnd = computed(() => addDays(this.week(), 6));
  protected readonly days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(this.week(), i)));
  protected readonly rota = resource({ params: () => this.week(), loader: ({ params }) => this.api.get<Rota>('/rota', { from: params, to: addDays(params, 6) }) });
  /** employeeId|date → 'auto' | shift id | 'off' */
  protected readonly pending = signal(new Map<string, string>());
  protected readonly rotaWarnings = signal<string[]>([]);

  protected readonly shifts = resource({ loader: () => this.api.get<Shift[]>('/shifts') });
  protected readonly activeShifts = computed(() => (this.shifts.value() ?? []).filter((s) => s.isActive));

  // ── Holidays ──
  protected readonly years = (() => {
    const y = Number(cairoToday().slice(0, 4));
    return [y, y + 1];
  })();
  protected readonly year = signal(this.years[0]!);
  protected readonly holidays = resource({ params: () => this.year(), loader: ({ params }) => this.api.get<Holiday[]>('/holidays', { year: params }) });
  protected readonly suggested = resource({
    params: () => (this.isHr() ? this.year() : undefined),
    loader: ({ params }) => this.api.get<Suggested>('/holidays/suggested', { year: params }),
  });
  protected readonly missing = computed(() => (this.suggested.value()?.holidays ?? []).filter((h) => !h.added).length);
  protected newHoliday = { date: '', nameAr: '', nameEn: '' };

  // ── Shift form ──
  protected readonly shiftDialog = viewChild.required<ElementRef<HTMLDialogElement>>('shiftDialog');
  protected form: ShiftForm = this.blankForm();
  protected readonly check = signal<{ warnings: ShiftWarning[]; workHours: number } | null>(null);
  protected readonly formError = signal<string | null>(null);
  private checkTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Week changes drop unsaved edits for the old week.
    effect(() => {
      this.week();
      this.pending.set(new Map());
      this.rotaWarnings.set([]);
    });
  }

  protected dayName(d: string): string {
    return this.i18n.t(...WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]!);
  }

  protected daysLabel(days: number[]): string {
    return this.weekOrder.filter((d) => days.includes(d)).map((d) => this.i18n.t(...WEEKDAYS[d]!)).join('، ');
  }

  protected holidayOn(d: string): Holiday | undefined {
    return this.rota.value()?.holidays.find((h) => h.date === d);
  }

  protected shiftName(id: string | null): string {
    if (!id) return this.i18n.t('مواعيد الشركة', 'Company hours');
    return this.shifts.value()?.find((s) => s.id === id)?.name ?? '';
  }

  protected autoLabel(shiftId: string | null, date: string): string {
    const s = shiftId ? this.shifts.value()?.find((x) => x.id === shiftId) : undefined;
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    const weekend = this.auth.company()?.settings.weekendDays ?? [5, 6];
    const works = s ? s.workDays.includes(day) : !weekend.includes(day);
    return works ? `${this.i18n.t('تلقائي', 'Auto')} · ${s ? s.startTime : this.auth.company()?.settings.workStart ?? ''}` : `${this.i18n.t('تلقائي', 'Auto')} · ${this.i18n.t('راحة', 'off')}`;
  }

  protected cellValue(employeeId: string, d: RotaDay): string {
    const p = this.pending().get(`${employeeId}|${d.date}`);
    if (p) return p;
    if (!d.override) return 'auto';
    return d.dayType === 'rest' || !d.shiftId ? 'off' : d.shiftId;
  }

  protected setCell(employeeId: string, date: string, value: string): void {
    const next = new Map(this.pending());
    next.set(`${employeeId}|${date}`, value);
    this.pending.set(next);
  }

  protected discard(): void {
    this.pending.set(new Map());
  }

  protected moveWeek(n: number): void {
    this.week.set(addDays(this.week(), n));
  }

  protected async saveRota(): Promise<void> {
    const cells = [...this.pending().entries()].map(([key, v]) => {
      const [employeeId, date] = key.split('|') as [string, string];
      return v === 'off' ? { employeeId, date, off: true } : v === 'auto' ? { employeeId, date } : { employeeId, date, shiftId: v };
    });
    await this.run(async () => {
      const r = await this.api.put<{ warnings: Array<{ employeeId: string; warnings: ShiftWarning[] }> }>('/rota', { cells });
      const names = new Map((this.rota.value()?.employees ?? []).map((e) => [e.id, e.fullName]));
      this.rotaWarnings.set(r.warnings.flatMap((w) => w.warnings.map((x) => `${names.get(w.employeeId) ?? ''}: ${this.warnText(x)}`)));
      this.pending.set(new Map());
      this.rota.reload();
    });
  }

  protected warnText(w: ShiftWarning): string {
    const t = WARNING_TEXT[w.code];
    return t ? this.i18n.t(...t) : w.message;
  }

  // ── Shifts ──

  private blankForm(): ShiftForm {
    return { id: null, name: '', startTime: '09:00', endTime: '17:00', breakMinutes: 60, graceMinutes: 15, workDays: [6, 0, 1, 2, 3] };
  }

  protected openShift(s: Shift | null): void {
    this.form = s
      ? { id: s.id, name: s.name, startTime: s.startTime, endTime: s.endTime, breakMinutes: s.breakMinutes, graceMinutes: s.graceMinutes, workDays: [...s.workDays] }
      : this.blankForm();
    this.formError.set(null);
    this.check.set(null);
    void this.runCheck();
    this.shiftDialog().nativeElement.showModal();
  }

  protected toggleDay(d: number, on: boolean): void {
    this.form.workDays = on ? [...new Set([...this.form.workDays, d])] : this.form.workDays.filter((x) => x !== d);
    this.checkLater();
  }

  protected checkLater(): void {
    clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => void this.runCheck(), 250);
  }

  private async runCheck(): Promise<void> {
    const f = this.form;
    if (!f.startTime || !f.endTime || !f.workDays.length) return;
    try {
      this.check.set(await this.api.post('/shifts/check', { startTime: f.startTime, endTime: f.endTime, breakMinutes: Number(f.breakMinutes) || 0, workDays: f.workDays }));
    } catch {
      this.check.set(null);
    }
  }

  protected async saveShift(): Promise<void> {
    const f = this.form;
    const body = { name: f.name.trim(), startTime: f.startTime, endTime: f.endTime, breakMinutes: Number(f.breakMinutes), graceMinutes: Number(f.graceMinutes), workDays: f.workDays };
    this.busy.set(true);
    this.formError.set(null);
    try {
      if (f.id) await this.api.patch(`/shifts/${f.id}`, body);
      else await this.api.post('/shifts', body);
      this.shiftDialog().nativeElement.close();
      this.shifts.reload();
      this.rota.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected toggleShift(s: Shift): Promise<void> {
    return this.run(async () => {
      await this.api.patch(`/shifts/${s.id}`, { isActive: !s.isActive });
      this.shifts.reload();
    });
  }

  // ── Holidays ──

  protected importHolidays(): Promise<void> {
    return this.run(async () => {
      await this.api.post('/holidays/import', { year: this.year() });
      this.holidays.reload();
      this.suggested.reload();
      this.rota.reload();
    });
  }

  protected addHoliday(): Promise<void> {
    return this.run(async () => {
      await this.api.post('/holidays', { ...this.newHoliday, nameEn: this.newHoliday.nameEn.trim(), nameAr: this.newHoliday.nameAr.trim() });
      this.newHoliday = { date: '', nameAr: '', nameEn: '' };
      this.holidays.reload();
      this.suggested.reload();
      this.rota.reload();
    });
  }

  protected confirmHoliday(h: Holiday): Promise<void> {
    return this.run(async () => {
      await this.api.patch(`/holidays/${h.id}`, { tentative: false });
      this.holidays.reload();
    });
  }

  protected editHoliday(h: Holiday): Promise<void> {
    const date = window.prompt(this.i18n.t('التاريخ الجديد (YYYY-MM-DD)', 'New date (YYYY-MM-DD)'), h.date);
    if (!date || date === h.date) return Promise.resolve();
    return this.run(async () => {
      await this.api.patch(`/holidays/${h.id}`, { date, tentative: false });
      this.holidays.reload();
      this.suggested.reload();
      this.rota.reload();
    });
  }

  protected removeHoliday(h: Holiday): Promise<void> {
    if (!window.confirm(this.i18n.t(`حذف ${h.nameAr} (${h.date})؟`, `Delete ${h.nameEn} (${h.date})?`))) return Promise.resolve();
    return this.run(async () => {
      await this.api.delete(`/holidays/${h.id}`);
      this.holidays.reload();
      this.suggested.reload();
      this.rota.reload();
    });
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
