import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, resource, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, TPipe } from '../core/i18n';
import { shiftDate, type DailyReport, type JobRole, type MyReports, type TeamDay } from '../core/reports';

type View = 'mine' | 'team';

/** Daily reports: each employee writes what they did; managers and HR read and review them. */
@Component({
  selector: 'app-daily-reports',
  imports: [FormsModule, RouterLink, NgTemplateOutlet, TPipe, DatePipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <h1 class="h1">{{ 'التقارير اليومية' | t: 'Daily reports' }}</h1>
          <p class="muted">{{ 'اكتب عملت إيه النهارده، إيه اللي واقف قدامك، وهتعمل إيه بكرة.' | t: 'What you did today, what is blocking you, and what is next.' }}</p>
        </div>
      </header>

      @if (canWrite() && canReadTeam()) {
        <nav class="tabs" role="tablist">
          <button role="tab" [attr.aria-selected]="view() === 'mine'" (click)="view.set('mine')">{{ 'تقريري' | t: 'My report' }}</button>
          <button role="tab" [attr.aria-selected]="view() === 'team'" (click)="view.set('team')">{{ (isHr() ? 'تقارير الموظفين' : 'تقارير فريقي') | t: (isHr() ? 'Everyone’s reports' : 'My team’s reports') }}</button>
        </nav>
      }

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      @if (saved()) { <div class="alert success" role="status">{{ 'التقرير اتحفظ.' | t: 'Report saved.' }}</div> }

      @if (view() === 'mine' && canWrite()) {
        @if (mine.value(); as m) {
          <section class="card">
            <div class="card-head">
              <h2 class="h3">{{ 'تقرير يوم' | t: 'Report for' }} {{ day() | d: 'long' }}</h2>
              <div class="day-nav">
                <button class="btn sm" type="button" (click)="moveDay(-1)" [disabled]="day() <= m.earliest">{{ '→ قبله' | t: '← Earlier' }}</button>
                <button class="btn sm" type="button" (click)="moveDay(1)" [disabled]="day() >= m.today">{{ 'بعده ←' | t: 'Later →' }}</button>
              </div>
            </div>
            @if (current()?.reviewedAt) {
              <div class="alert success">
                {{ 'اتقرا من' | t: 'Reviewed by' }} {{ current()!.reviewedByName }}@if (current()!.reviewNote) { : «{{ current()!.reviewNote }}» }
              </div>
            }
            <form class="form" (ngSubmit)="save()">
              <label class="field">
                <span class="label">{{ 'عملت إيه؟' | t: 'What did you do?' }} *</span>
                <textarea class="input" name="summary" rows="4" required minlength="3" [(ngModel)]="summary" [disabled]="locked()"></textarea>
              </label>
              @for (f of m.template; track f.id) {
                <label class="field">
                  <span class="label">{{ i18n.lang() === 'en' && f.labelEn ? f.labelEn : f.label }}@if (f.required) { * } <span class="role-tag">{{ f.roleName }}</span></span>
                  <input class="input" [class.ltr]="f.type !== 'text'" [type]="f.type === 'number' ? 'number' : f.type === 'link' ? 'url' : 'text'" [name]="f.id" [required]="f.required" [(ngModel)]="answers[f.id]" [disabled]="locked()" />
                </label>
              }
              <div class="form-grid">
                <label class="field">
                  <span class="label">{{ 'في حاجة واقفة قدامك؟' | t: 'Anything blocking you?' }}</span>
                  <textarea class="input" name="blockers" rows="2" [(ngModel)]="blockers" [disabled]="locked()"></textarea>
                </label>
                <label class="field">
                  <span class="label">{{ 'هتعمل إيه بكرة؟' | t: 'What is next?' }}</span>
                  <textarea class="input" name="tomorrow" rows="2" [(ngModel)]="tomorrow" [disabled]="locked()"></textarea>
                </label>
              </div>
              <label class="field hours">
                <span class="label">{{ 'عدد الساعات' | t: 'Hours' }}</span>
                <input class="input" type="number" name="hours" min="0" max="24" step="0.5" [(ngModel)]="hours" [disabled]="locked()" />
              </label>
              @if (!locked()) {
                <div class="form-actions">
                  <button class="btn primary" type="submit" [disabled]="busy() || summary.trim().length < 3">{{ (current() ? 'حدّث التقرير' : 'ابعت التقرير') | t: (current() ? 'Update report' : 'Send report') }}</button>
                </div>
              }
            </form>
          </section>

          <section class="card">
            <h2 class="h3">{{ 'تقاريري اللي فاتت' | t: 'My past reports' }}</h2>
            @for (r of m.reports; track r.id) {
              <ng-container *ngTemplateOutlet="reportCard; context: { $implicit: r, own: true }" />
            } @empty {
              <p class="muted">{{ 'لسه مكتبتش تقارير.' | t: 'No reports yet.' }}</p>
            }
          </section>
        } @else if (mine.error(); as e) {
          <div class="alert danger">{{ message(e) }}</div>
        } @else {
          <div class="skeleton" style="height: 260px"></div>
        }
      }

      @if (view() === 'team' && canReadTeam()) {
        <section class="card">
          <div class="toolbar">
            <div class="day-nav">
              <button class="btn sm" type="button" (click)="moveTeamDay(-1)">{{ '→' | t: '←' }}</button>
              <input class="input" type="date" [value]="teamDay()" (change)="teamDay.set($any($event.target).value)" />
              <button class="btn sm" type="button" (click)="moveTeamDay(1)" [disabled]="teamDay() >= todayIso">{{ '←' | t: '→' }}</button>
            </div>
            <select class="input role-filter" [value]="roleId()" (change)="roleId.set($any($event.target).value)">
              <option value="">{{ 'كل الأدوار' | t: 'All roles' }}</option>
              @for (r of roles.value() ?? []; track r.id) { <option [value]="r.id">{{ r.name }}</option> }
            </select>
            @if (team.value(); as tv) {
              <span class="muted">{{ i18n.t(tv.reports.length + ' كتبوا · ' + tv.missing.length + ' لسه', tv.reports.length + ' written · ' + tv.missing.length + ' not yet') }}</span>
            }
          </div>
        </section>

        @if (team.value(); as tv) {
          @if (tv.weekend) { <div class="alert info">{{ 'اليوم ده إجازة أسبوعية.' | t: 'This day is a weekend.' }}</div> }
          @for (r of tv.reports; track r.id) {
            <section class="card">
              <ng-container *ngTemplateOutlet="reportCard; context: { $implicit: r, own: false }" />
            </section>
          }
          @if (tv.missing.length) {
            <section class="card">
              <h2 class="h3">{{ 'لسه ماكتبوش' | t: 'Not written yet' }}</h2>
              <div class="missing">
                @for (m of tv.missing; track m.employeeId) {
                  <a class="person" [routerLink]="['/app/employees', m.employeeId]">
                    <span class="avatar sm">{{ m.fullName | initials }}</span>
                    <span>{{ m.fullName }}</span>
                    @if (m.onLeave) { <span class="badge">{{ 'إجازة' | t: 'On leave' }}</span> }
                    @for (rn of m.roles; track rn) { <span class="role-tag">{{ rn }}</span> }
                  </a>
                }
              </div>
            </section>
          }
          @if (!tv.reports.length && !tv.missing.length) {
            <div class="card empty">{{ 'مفيش موظفين هنا.' | t: 'Nobody here.' }}</div>
          }
        } @else if (team.error(); as e) {
          <div class="alert danger">{{ message(e) }}</div>
        } @else {
          <div class="skeleton" style="height: 200px"></div>
        }
      }
    </div>

    <ng-template #reportCard let-r let-own="own">
      <article class="report">
        <div class="report-head">
          @if (!own) {
            <span class="avatar sm">{{ r.employeeName | initials }}</span>
            <div class="who">
              <a [routerLink]="['/app/employees', r.employeeId]"><b>{{ r.employeeName }}</b></a>
              <span class="muted small">{{ r.jobTitle ?? '' }}@for (rn of r.roles; track rn) { <span class="role-tag">{{ rn }}</span> }</span>
            </div>
          } @else {
            <b>{{ r.date | d: 'long' }}</b>
          }
          <span class="grow"></span>
          @if (r.hours !== null) { <span class="badge">{{ i18n.t(r.hours + ' ساعة', r.hours + ' h') }}</span> }
          @if (r.reviewedAt) {
            <span class="badge success">{{ 'اتقرا' | t: 'Reviewed' }}</span>
          } @else {
            <span class="badge warning">{{ 'لسه ماتقراش' | t: 'Not reviewed' }}</span>
          }
        </div>
        <p class="summary">{{ r.summary }}</p>
        @if (r.answers.length) {
          <dl class="answers">
            @for (a of r.answers; track a.roleId + a.key) {
              <dt>{{ a.label }}</dt>
              <dd>
                @if (a.type === 'link') { <a [href]="a.value" target="_blank" rel="noopener noreferrer" class="ltr">{{ a.value }}</a> } @else { {{ a.value }} }
              </dd>
            }
          </dl>
        }
        @if (r.blockers) { <p class="blockers"><b>{{ 'واقف قدامه:' | t: 'Blocked by:' }}</b> {{ r.blockers }}</p> }
        @if (r.tomorrow) { <p class="muted"><b>{{ 'بكرة:' | t: 'Next:' }}</b> {{ r.tomorrow }}</p> }
        @if (r.reviewedAt && r.reviewNote) { <p class="note">💬 {{ r.reviewedByName }}: {{ r.reviewNote }}</p> }
        @if (!own && !r.reviewedAt) {
          <div class="review">
            <input class="input" [placeholder]="'تعليق (اختياري)' | t: 'Comment (optional)'" [value]="notes()[r.id] ?? ''" (input)="setNote(r.id, $any($event.target).value)" />
            <button class="btn sm primary" type="button" (click)="review(r)" [disabled]="busy()">{{ 'قريته' | t: 'Mark as read' }}</button>
          </div>
        }
      </article>
    </ng-template>
  `,
  styles: `
    .card + .card, .tabs + .card, .alert + .card, .card + .alert { margin-top: 16px; }
    .tabs { margin-bottom: 16px; }
    .form { display: flex; flex-direction: column; gap: 12px; }
    .hours { max-width: 160px; }
    .day-nav { display: flex; gap: 8px; align-items: center; }
    .toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .role-filter { max-width: 200px; }
    .role-tag { display: inline-block; font-size: 11px; font-weight: 600; background: var(--accent-soft); color: var(--accent-text); border-radius: 999px; padding: 1px 8px; margin-inline-start: 6px; }
    .report { display: flex; flex-direction: column; gap: 8px; padding: 12px 0; border-bottom: 1px solid var(--line); }
    .report:last-child { border-bottom: 0; }
    .report-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .who { display: flex; flex-direction: column; }
    .grow { flex-grow: 1; }
    .small { font-size: 12px; }
    .summary { white-space: pre-wrap; margin: 0; line-height: 1.7; }
    .answers { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; font-size: 14px; }
    .answers dt { color: var(--ink-muted); }
    .answers dd { margin: 0; }
    .blockers { margin: 0; color: var(--warning); }
    .note { margin: 0; background: var(--surface-sunken); border-radius: 8px; padding: 8px 12px; }
    .review { display: flex; gap: 8px; }
    .review .input { flex-grow: 1; }
    .missing { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
    .person { display: flex; gap: 10px; align-items: center; color: inherit; text-decoration: none; padding: 4px; border-radius: 8px; }
    .person:hover { background: var(--surface-sunken); }
    .empty { text-align: center; color: var(--ink-muted); }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
    p { margin: 0; }
  `,
})
export class DailyReports {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);

  protected readonly canWrite = computed(() => !!this.auth.user()?.employeeId);
  protected readonly canReadTeam = computed(() => this.auth.hasRole('owner', 'hr', 'manager'));
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly view = signal<View>(this.auth.user()?.employeeId ? 'mine' : 'team');

  protected readonly mine = resource({ params: () => (this.canWrite() ? true : undefined), loader: () => this.api.get<MyReports>('/reports/me') });
  protected readonly day = signal<string>('');
  protected readonly current = computed(() => this.mine.value()?.reports.find((r) => r.date === this.day()) ?? null);
  protected readonly locked = computed(() => !!this.current()?.reviewedAt);

  /** Today in Egypt, as YYYY-MM-DD. */
  protected readonly todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  protected readonly teamDay = signal(this.todayIso);
  protected readonly roleId = signal('');
  protected readonly roles = resource({ params: () => (this.canReadTeam() ? true : undefined), loader: () => this.api.get<JobRole[]>('/job-roles') });
  protected readonly team = resource({
    params: () => (this.canReadTeam() && this.view() === 'team' ? { date: this.teamDay(), roleId: this.roleId() } : undefined),
    loader: ({ params }) => this.api.get<TeamDay>('/reports/team', params),
  });

  protected summary = '';
  protected blockers = '';
  protected tomorrow = '';
  protected hours: number | null = null;
  protected answers: Record<string, string | number> = {};
  protected readonly notes = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal(false);

  constructor() {
    // Open on today, and fill the form with what is already written for the chosen day.
    effect(() => {
      const m = this.mine.value();
      if (!m) return;
      if (!this.day()) {
        this.day.set(m.today);
        return;
      }
      const r = this.current();
      untracked(() => {
        this.summary = r?.summary ?? '';
        this.blockers = r?.blockers ?? '';
        this.tomorrow = r?.tomorrow ?? '';
        this.hours = r?.hours ?? null;
        this.answers = Object.fromEntries((r?.answers ?? []).map((x) => [`${x.roleId}.${x.key}`, x.value]));
      });
    });
  }

  protected moveDay(n: number): void {
    const m = this.mine.value();
    if (!m) return;
    this.day.set(shiftDate(this.day(), n));
    this.saved.set(false);
  }

  protected moveTeamDay(n: number): void {
    this.teamDay.set(shiftDate(this.teamDay(), n));
  }

  protected setNote(id: string, v: string): void {
    this.notes.update((n) => ({ ...n, [id]: v }));
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.saved.set(false);
    try {
      const answers = Object.fromEntries(Object.entries(this.answers).filter(([, v]) => v !== '' && v !== null && v !== undefined));
      await this.api.put(`/reports/me/${this.day()}`, {
        summary: this.summary.trim(),
        answers,
        ...(this.blockers.trim() ? { blockers: this.blockers.trim() } : {}),
        ...(this.tomorrow.trim() ? { tomorrow: this.tomorrow.trim() } : {}),
        ...(this.hours !== null && (this.hours as unknown) !== '' ? { hours: Number(this.hours) } : {}),
      });
      this.saved.set(true);
      this.mine.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async review(r: DailyReport): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const note = (this.notes()[r.id] ?? '').trim();
      await this.api.post(`/reports/${r.id}/review`, note ? { note } : {});
      this.team.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
