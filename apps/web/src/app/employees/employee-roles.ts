import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { ROLE_COLORS, type DailyReport, type JobRole, type RoleChip } from '../core/reports';
import { DatePipe } from '../core/i18n';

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
          <span class="muted small">{{ 'مفيش أدوار. اعملها من صفحة «الأدوار الوظيفية».' | t: 'No roles yet. Create them on the Job roles page.' }}</span>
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
              <span class="badge" [class.success]="!!r.reviewedAt" [class.warning]="!r.reviewedAt">{{ (r.reviewedAt ? 'اتقرا' : 'لسه ماتقراش') | t: (r.reviewedAt ? 'Reviewed' : 'Not reviewed') }}</span>
            </div>
            <p class="summary">{{ r.summary }}</p>
            @for (a of r.answers; track a.roleId + a.key) {
              <div class="muted small">{{ a.label }}: {{ a.value }}</div>
            }
            @if (r.blockers) { <div class="small warn">{{ 'واقف قدامه:' | t: 'Blocked by:' }} {{ r.blockers }}</div> }
          </article>
        } @empty {
          <p class="muted">{{ 'مفيش تقارير في آخر 30 يوم.' | t: 'No reports in the last 30 days.' }}</p>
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
