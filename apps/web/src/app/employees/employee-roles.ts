import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { ROLE_COLORS, type DailyReport, type JobRole, type RoleChip } from '../core/reports';
import { DatePipe } from '../core/i18n';
import { RouterLink } from '@angular/router';
import { REVIEW_STATUS, type PerformanceReview } from '../core/reviews';

/** Employee profile header: the employee's job roles; HR can change them. */
@Component({
  selector: 'app-employee-roles',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="roles">
      @for (r of roles.value() ?? []; track r.id) {
        <span class="role" [style.background]="color(r.color).bg" [style.color]="color(r.color).fg">{{ i18n.lang() === 'en' && r.nameEn ? r.nameEn : r.name }}</span>
      }
      @if (canEdit()) {
        <button type="button" class="add" (click)="toggleEdit()">{{ (editing() ? 'تم' : '+ دور') | t: (editing() ? 'Done' : '+ Role') }}</button>
      }
    </div>
    @if (editing()) {
      <div class="picker">
        @for (r of all.value() ?? []; track r.id) {
          <label class="check">
            <input type="checkbox" [checked]="has(r.id)" (change)="toggle(r.id)" [disabled]="busy()" />
            {{ r.name }}
          </label>
        } @empty {
          <span class="muted small">{{ 'لا توجد أدوار. أنشئها من صفحة «الأدوار الوظيفية».' | t: 'No roles yet. Create them on the Job roles page.' }}</span>
        }
      </div>
      @if (error()) { <span class="err">{{ error() }}</span> }
    }
  `,
  styles: `
    :host { display: block; }
    .roles { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .role { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .add { border: 1px dashed var(--line-strong); background: none; color: var(--ink-muted); border-radius: 999px; padding: 2px 10px; font: inherit; font-size: 12px; cursor: pointer; }
    .picker { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--surface-sunken); }
    .small { font-size: 12px; }
    .err { color: var(--danger); font-size: 13px; }
  `,
})
export class EmployeeRoles {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  readonly employeeId = input.required<string>();
  protected readonly canEdit = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly roles = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<RoleChip[]>(`/employees/${params}/job-roles`) });
  protected readonly all = resource({ params: () => (this.editing() ? true : undefined), loader: () => this.api.get<JobRole[]>('/job-roles') });

  protected color(c: string) {
    return ROLE_COLORS[c] ?? ROLE_COLORS['teal']!;
  }

  protected has(id: string): boolean {
    return (this.roles.value() ?? []).some((r) => r.id === id);
  }

  protected toggleEdit(): void {
    this.editing.update((v) => !v);
  }

  protected async toggle(id: string): Promise<void> {
    const ids = new Set((this.roles.value() ?? []).map((r) => r.id));
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    this.busy.set(true);
    this.error.set(null);
    try {
      const next = await this.api.put<RoleChip[]>(`/employees/${this.employeeId()}/job-roles`, { roleIds: [...ids] });
      this.roles.set(next);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Employee profile → daily reports of the last 30 days. */
@Component({
  selector: 'app-employee-reports',
  imports: [TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h3 class="h3">{{ 'التقارير اليومية (آخر 30 يوم)' | t: 'Daily reports (last 30 days)' }}</h3>
      @if (reports.error(); as e) {
        <div class="alert danger">{{ message(e) }}</div>
      } @else {
        @for (r of reports.value() ?? []; track r.id) {
          <article class="report">
            <div class="head">
              <b>{{ r.date | d: 'long' }}</b>
              @if (r.hours !== null) { <span class="badge">{{ i18n.t(r.hours + ' ساعة', r.hours + ' h') }}</span> }
              <span class="badge" [class.success]="!!r.reviewedAt" [class.warning]="!r.reviewedAt">{{ (r.reviewedAt ? 'مقروء' : 'لم يُقرأ بعد') | t: (r.reviewedAt ? 'Reviewed' : 'Not reviewed') }}</span>
            </div>
            <p class="summary">{{ r.summary }}</p>
            @for (a of r.answers; track a.roleId + a.key) {
              <div class="muted small">{{ a.label }}: {{ a.value }}</div>
            }
            @if (r.blockers) { <div class="small warn">{{ 'ما يعيقه:' | t: 'Blocked by:' }} {{ r.blockers }}</div> }
          </article>
        } @empty {
          <p class="muted">{{ 'لا توجد تقارير في آخر 30 يومًا.' | t: 'No reports in the last 30 days.' }}</p>
        }
      }
    </section>
  `,
  styles: `
    .report { padding: 10px 0; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
    .report:last-child { border-bottom: 0; }
    .head { display: flex; gap: 8px; align-items: center; }
    .summary { margin: 0; white-space: pre-wrap; }
    .small { font-size: 13px; }
    .warn { color: var(--warning); }
  `,
})
export class EmployeeReports {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  readonly employeeId = input.required<string>();
  protected readonly reports = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<DailyReport[]>('/reports', { employeeId: params }) });

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}

/** Employee profile → performance reviews. The employee sees the manager's part once it is shared. */
@Component({
  selector: 'app-employee-reviews',
  imports: [TPipe, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h3 class="h3">{{ 'تقييمات الأداء' | t: 'Performance reviews' }}</h3>
      @if (reviews.error(); as e) {
        <div class="alert danger">{{ message(e) }}</div>
      } @else {
        @for (r of reviews.value() ?? []; track r.id) {
          <a class="review" [routerLink]="['/app/reviews', r.id]">
            <div class="grow">
              <b>{{ r.cycleName }}</b>
              <div class="muted small">{{ r.periodStart | d: 'day' }} – {{ r.periodEnd | d }}@if (r.reviewerName) { · {{ r.reviewerName }} }</div>
            </div>
            @if (r.overall !== null) { <span class="score">{{ r.overall }} / 5</span> }
            <span [class]="'badge ' + status(r)[2]">{{ i18n.t(status(r)[0], status(r)[1]) }}</span>
          </a>
        } @empty {
          <p class="muted">{{ 'لا توجد تقييمات حتى الآن.' | t: 'No reviews yet.' }}</p>
        }
      }
    </section>
  `,
  styles: `
    .review { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); color: inherit; text-decoration: none; }
    .review:last-child { border-bottom: 0; }
    .grow { flex-grow: 1; }
    .small { font-size: 13px; }
    .score { font-weight: 700; }
  `,
})
export class EmployeeReviews {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  readonly employeeId = input.required<string>();
  protected readonly reviews = resource({ params: () => this.employeeId(), loader: ({ params }) => this.api.get<PerformanceReview[]>('/reviews', { employeeId: params }) });

  protected status(r: PerformanceReview) {
    return REVIEW_STATUS[r.status];
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
