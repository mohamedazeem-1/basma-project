import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { ONBOARDING_PHASE, TASK_OWNER } from '../core/labels';
import type { Onboarding, OnboardingPhase, OnboardingTask } from '../core/models';
import { Icon } from '../shared/icon';

/** Screen 01-web-hr-egypt-new/04-new-hire: the new employee's checklist. */
@Component({
  selector: 'app-onboarding',
  imports: [RouterLink, TPipe, DatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <span class="breadcrumb"><a routerLink="/app/employees">{{ 'الموظفين' | t: 'Employees' }}</a> / <a [routerLink]="['/app/employees', id()]">{{ data.value()?.employeeName ?? '…' }}</a></span>
          <h1 class="h1">{{ 'تعيين' | t: 'Onboarding' }} {{ data.value()?.employeeName }}</h1>
          @if (data.value(); as d) {
            <span class="caption">{{ d.jobTitle ?? '' }} · {{ 'تبدأ' | t: 'Starts' }} {{ d.hireDate | d: 'long' }}</span>
          }
        </div>
        @if (data.value(); as d) {
          @if (d.total) {
            <div class="progress-wrap" [attr.aria-label]="'التقدم' | t: 'Progress'">
              <span class="caption">{{ d.done }} {{ 'من' | t: 'of' }} {{ d.total }} {{ 'مهمة منتهية' | t: 'tasks done' }}</span>
              <div class="meter"><span [style.width.%]="(d.done / d.total) * 100"></span></div>
            </div>
          }
        }
      </header>

      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }
      @if (startsIn() !== null) {
        @let n = startsIn()!;
        <div class="alert info">
          <strong>{{ n > 0 ? i18n.t('متبقٍ ' + n + ' يوم على أول يوم', n + ' day(s) to the first day') : i18n.t('أول يوم اليوم', 'First day is today') }}</strong>
          @if (insuranceOpen()) {
            <span>{{ 'التسجيل في التأمينات (استمارة 1) لم يكتمل بعد.' | t: 'Social insurance registration (Form 1) is not done yet.' }}</span>
          }
        </div>
      }

      @if (data.value(); as d) {
        @if (!d.total) {
          <section class="card empty-card">
            <p>{{ 'لا توجد قائمة تعيين لهذا الموظف.' | t: 'This employee has no onboarding checklist.' }}</p>
            @if (isHr()) {
              <button class="btn primary" [class.busy]="busy() === 'start'" (click)="start()">{{ 'أنشئ قائمة التعيين' | t: 'Create the checklist' }}</button>
            }
          </section>
        } @else {
          <div class="grid-3">
            @for (phase of phases; track phase) {
              <section class="card">
                <div class="card-head">
                  <h2 class="h3">{{ i18n.t(phaseLabel[phase][0], phaseLabel[phase][1]) }}</h2>
                  <span class="caption">{{ phaseDone(phase) }}/{{ byPhase()[phase].length }}</span>
                </div>
                <span class="caption">{{ ownerOf(phase) }}</span>
                <ul class="tasks">
                  @for (t of byPhase()[phase]; track t.id) {
                    <li [class.done]="!!t.doneAt">
                      <button
                        type="button"
                        class="tick"
                        role="checkbox"
                        [attr.aria-checked]="!!t.doneAt"
                        [attr.aria-label]="i18n.t(t.titleAr, t.titleEn)"
                        [disabled]="!canTick(t) || busy() === t.id"
                        (click)="toggle(t)"
                      >
                        @if (t.doneAt) { <app-icon name="check" [size]="14" [weight]="2.6" /> }
                      </button>
                      <div class="txt">
                        <span class="title">{{ i18n.t(t.titleAr, t.titleEn) }}</span>
                        <span class="caption">
                          @if (t.doneAt) {
                            {{ 'انتهت' | t: 'Done' }} {{ t.doneAt | d: 'day' }} @if (t.doneByName) { · {{ t.doneByName }} }
                          } @else if (t.dueDate) {
                            <span [class.late]="isLate(t)">{{ 'مطلوب قبل' | t: 'Due' }} {{ t.dueDate | d: 'day' }}</span>
                          }
                        </span>
                      </div>
                    </li>
                  }
                </ul>
              </section>
            }
          </div>
        }
      } @else {
        <div class="grid-3"><div class="skeleton" style="height: 260px"></div><div class="skeleton" style="height: 260px"></div><div class="skeleton" style="height: 260px"></div></div>
      }
    </div>
  `,
  styles: `
    .progress-wrap { display: flex; flex-direction: column; gap: 6px; min-width: 220px; }
    .meter { height: 8px; border-radius: var(--radius-full); background: var(--surface-sunken); overflow: hidden; }
    .meter span { display: block; height: 100%; background: var(--brand-teal); border-radius: inherit; transition: width var(--dur-slow) var(--ease-out); }
    .tasks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .tasks li { display: flex; gap: 10px; align-items: flex-start; }
    .tick {
      flex-shrink: 0; width: 22px; height: 22px; margin-top: 1px; border-radius: 6px; border: 1.5px solid var(--line-strong); background: var(--surface-card);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: #fff;
      transition: background-color var(--dur) var(--ease-out), border-color var(--dur) var(--ease-out), transform var(--dur-fast) var(--ease-out);
    }
    .tick:active:not(:disabled) { transform: scale(0.88); }
    .tick:disabled { cursor: default; opacity: 0.6; }
    li.done .tick { background: var(--success); border-color: var(--success); opacity: 1; }
    li.done .tick app-icon { animation: pop-in var(--dur) var(--ease-out); }
    .txt { display: flex; flex-direction: column; }
    .title { font-size: 14px; font-weight: 600; transition: color var(--dur); }
    li.done .title { color: var(--ink-muted); text-decoration: line-through; text-decoration-color: var(--line-strong); }
    .late { color: var(--danger); font-weight: 600; }
    .empty-card { align-items: flex-start; }
  `,
})
export class OnboardingPage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly phases: OnboardingPhase[] = ['before', 'documents', 'first_week'];
  protected readonly phaseLabel = ONBOARDING_PHASE;
  protected readonly busy = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly data = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<Onboarding>(`/onboarding/${params}`) });
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));

  protected readonly byPhase = computed(() => {
    const g: Record<OnboardingPhase, OnboardingTask[]> = { before: [], documents: [], first_week: [] };
    for (const t of this.data.value()?.tasks ?? []) g[t.phase].push(t);
    return g;
  });

  protected readonly startsIn = computed(() => {
    const d = this.data.value();
    if (!d?.total) return null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    const n = Math.round((Date.parse(d.hireDate) - Date.parse(today)) / 86_400_000);
    return n >= 0 ? n : null;
  });
  protected readonly insuranceOpen = computed(() => (this.data.value()?.tasks ?? []).some((t) => t.code === 'insurance_form1' && !t.doneAt));

  protected phaseDone(p: OnboardingPhase): number {
    return this.byPhase()[p].filter((t) => t.doneAt).length;
  }

  protected ownerOf(p: OnboardingPhase): string {
    const owners = [...new Set(this.byPhase()[p].map((t) => t.owner))];
    return owners.map((o) => this.i18n.t(TASK_OWNER[o][0], TASK_OWNER[o][1])).join(' · ');
  }

  protected canTick(t: OnboardingTask): boolean {
    const u = this.auth.user();
    if (this.isHr()) return true;
    if (t.owner === 'employee') return u?.employeeId === t.employeeId;
    return t.owner === 'manager' && this.auth.hasRole('manager');
  }

  protected isLate(t: OnboardingTask): boolean {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    return !!t.dueDate && t.dueDate < today;
  }

  protected async toggle(t: OnboardingTask): Promise<void> {
    this.busy.set(t.id);
    this.error.set(null);
    const done = !t.doneAt;
    // Tick on screen first; the server reply fills in who and when.
    this.data.update((d) => d && { ...d, done: d.done + (done ? 1 : -1), tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, doneAt: done ? new Date().toISOString() : null } : x)) });
    try {
      const saved = await this.api.patch<OnboardingTask>(`/onboarding/tasks/${t.id}`, { done });
      this.data.update((d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? saved : x)) });
    } catch (err) {
      this.error.set(errorMessage(err));
      this.data.reload();
    } finally {
      this.busy.set(null);
    }
  }

  protected async start(): Promise<void> {
    this.busy.set('start');
    try {
      this.data.set(await this.api.post<Onboarding>(`/onboarding/${this.id()}/start`));
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(null);
    }
  }
}
