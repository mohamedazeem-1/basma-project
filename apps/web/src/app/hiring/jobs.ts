import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, resource, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { CONTRACT, JOB_STATUS, STAGE } from '../core/labels';
import type { ContractType, Department, Job, JobStatus, RecruitingSummary, Requisition } from '../core/models';
import { CountUp } from '../shared/count-up';

/** Screen 01-web-hr-egypt-new/01-jobs. */
@Component({
  selector: 'app-jobs',
  imports: [FormsModule, RouterLink, TPipe, CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'التوظيف' | t: 'Hiring' }}</h1>
          <span class="caption">{{ 'الوظائف المفتوحة والمتقدمين' | t: 'Open jobs and applicants' }}</span>
        </div>
        <div class="actions">
          @if (careersUrl()) {
            <a class="btn" [href]="careersUrl()" target="_blank" rel="noopener">{{ 'صفحة الوظائف العامة' | t: 'Public careers page' }}</a>
          } @else {
            <a class="btn" routerLink="/app/settings" fragment="careers">{{ 'فعّل صفحة الوظائف' | t: 'Turn on the careers page' }}</a>
          }
          <a class="btn" routerLink="/app/hiring/requisitions">{{ 'طلبات الاحتياج' | t: 'Requisitions' }}</a>
          <button class="btn primary" (click)="openNew()">{{ '+ إعلان وظيفة جديدة' | t: '+ New job' }}</button>
        </div>
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'وظائف مفتوحة' | t: 'Open jobs' }}</div><div class="value" [countUp]="summary.value()?.openJobs"></div></div>
        <div class="stat"><div class="label">{{ 'متقدمون جدد هذا الأسبوع' | t: 'New applicants this week' }}</div><div class="value" [countUp]="summary.value()?.newThisWeek"></div></div>
        <div class="stat"><div class="label">{{ 'مقابلات اليوم' | t: 'Interviews today' }}</div><div class="value" [countUp]="summary.value()?.interviewsToday"></div></div>
        <div class="stat"><div class="label">{{ 'عروض بانتظار الرد' | t: 'Offers awaiting reply' }}</div><div class="value" [countUp]="summary.value()?.offersPending"></div></div>
      </div>

      <section class="card">
        <div class="toolbar">
          <h2 class="h3">{{ 'الوظائف' | t: 'Jobs' }}</h2>
          <div class="chips" role="group">
            @for (s of filters; track s) {
              <button class="chip" [attr.aria-pressed]="filter() === s" (click)="filter.set(s)">{{ filterLabel(s) }}</button>
            }
          </div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>{{ 'الوظيفة' | t: 'Job' }}</th>
              <th>{{ 'القسم والمكان' | t: 'Department and place' }}</th>
              <th>{{ 'نوع العقد' | t: 'Contract' }}</th>
              <th>{{ 'المتقدمون' | t: 'Applicants' }}</th>
              <th>{{ 'المراحل' | t: 'Stages' }}</th>
              <th>{{ 'منشورة من' | t: 'Published' }}</th>
              <th>{{ 'الحالة' | t: 'Status' }}</th>
            </tr></thead>
            <tbody>
              @for (j of rows(); track j.id) {
                <tr class="clickable" (click)="open(j)">
                  <td>
                    <a class="title" [routerLink]="['/app/hiring/jobs', j.id]" (click)="$event.stopPropagation()">{{ j.title }}</a>
                    <div class="caption">{{ 'مسؤول التوظيف:' | t: 'Recruiter:' }} {{ j.recruiterName ?? '—' }}</div>
                  </td>
                  <td>{{ j.departmentName ?? '—' }} · {{ j.location || '—' }}</td>
                  <td>{{ i18n.t(contract[j.contractType][0], contract[j.contractType][1]) }}</td>
                  <td>
                    <b class="num">{{ j.total }}</b>
                    @if (j.newThisWeek) {
                      <span class="new">+{{ j.newThisWeek }} {{ 'جديد' | t: 'new' }}</span>
                    }
                  </td>
                  <td class="caption">{{ stages(j) }}</td>
                  <td>{{ age(j) }}</td>
                  <td><span [class]="'badge ' + statusLabel(j.status)[2]">{{ i18n.t(statusLabel(j.status)[0], statusLabel(j.status)[1]) }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="empty">
                  @if (jobs.isLoading()) { {{ 'جارٍ التحميل…' | t: 'Loading…' }} } @else { {{ 'لا توجد وظائف هنا. ابدأ بإعلان وظيفة.' | t: 'No jobs here. Start by posting one.' }} }
                </td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <dialog #newDialog class="card dialog">
      <form (submit)="$event.preventDefault(); create()">
        <h2 class="h3">{{ 'إعلان وظيفة جديدة' | t: 'New job' }}</h2>
        @if (fromRequisition(); as r) {
          <div class="alert info" role="status">{{ 'من طلب احتياج' | t: 'From the requisition by' }} {{ r.requestedByName }}: {{ r.justification }}</div>
        }
        <label class="field">
          <span class="label">{{ 'المسمى الوظيفي' | t: 'Job title' }}</span>
          <input class="input" name="title" required minlength="2" maxlength="150" [(ngModel)]="form.title" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'القسم' | t: 'Department' }}</span>
            <select class="input" name="departmentId" [(ngModel)]="form.departmentId">
              <option [ngValue]="null">—</option>
              @for (d of departments.value(); track d.id) {
                <option [ngValue]="d.id">{{ d.name }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'المكان' | t: 'Location' }}</span>
            <input class="input" name="location" maxlength="120" [placeholder]="'المعادي، عن بُعد…' | t: 'Maadi, remote…'" [(ngModel)]="form.location" />
          </label>
          <label class="field">
            <span class="label">{{ 'نوع العقد' | t: 'Contract' }}</span>
            <select class="input" name="contractType" [(ngModel)]="form.contractType">
              @for (c of contractTypes; track c) {
                <option [value]="c">{{ i18n.t(contract[c][0], contract[c][1]) }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'العدد المطلوب' | t: 'Openings' }}</span>
            <input class="input" type="number" name="openings" min="1" max="500" [(ngModel)]="form.openings" />
          </label>
          <label class="field">
            <span class="label">{{ 'خبرة من (سنوات)' | t: 'Experience from (years)' }}</span>
            <input class="input" type="number" name="experienceMin" min="0" max="50" [(ngModel)]="form.experienceMin" />
          </label>
          <label class="field">
            <span class="label">{{ 'حتى' | t: 'To' }}</span>
            <input class="input" type="number" name="experienceMax" min="0" max="50" [(ngModel)]="form.experienceMax" />
          </label>
          <label class="field">
            <span class="label">{{ 'الراتب من (اختياري)' | t: 'Pay from (optional)' }}</span>
            <input class="input" type="number" name="salaryMin" min="0" [(ngModel)]="form.salaryMin" />
          </label>
          <label class="field">
            <span class="label">{{ 'حتى' | t: 'To' }}</span>
            <input class="input" type="number" name="salaryMax" min="0" [(ngModel)]="form.salaryMax" />
          </label>
        </div>
        @if (form.salaryMin !== null || form.salaryMax !== null) {
          <label class="check"><input type="checkbox" name="showSalary" [(ngModel)]="form.showSalary" />{{ 'اعرض الراتب على صفحة الوظائف' | t: 'Show the pay on the careers page' }}</label>
        }
        <label class="field">
          <span class="label">{{ 'عن العمل' | t: 'About the job' }}</span>
          <textarea class="input" name="description" maxlength="5000" [(ngModel)]="form.description"></textarea>
        </label>
        <label class="field">
          <span class="label">{{ 'المطلوب' | t: 'Requirements' }}</span>
          <textarea class="input" name="requirements" maxlength="5000" [(ngModel)]="form.requirements"></textarea>
        </label>
        <label class="check">
          <input type="checkbox" name="publish" [(ngModel)]="form.publish" />
          {{ 'انشرها على صفحة الوظائف الآن' | t: 'Publish on the careers page now' }}
        </label>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <div class="form-actions">
          <button class="btn primary" type="submit" [class.busy]="saving()" [disabled]="saving()">{{ form.publish ? ('انشر الوظيفة' | t: 'Publish job') : ('احفظ كمسودة' | t: 'Save as draft') }}</button>
          <button class="btn" type="button" (click)="newDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .title { font-weight: 700; color: var(--ink); text-decoration: none; }
    .title:hover { color: var(--accent-text); }
    .new { margin-inline-start: 8px; font-size: 12px; font-weight: 600; color: var(--success); }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(640px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 16px; }
  `,
})
export class Jobs {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly contract = CONTRACT;
  protected readonly contractTypes = Object.keys(CONTRACT) as ContractType[];
  protected readonly filters = ['open', 'draft', 'closed', 'all'] as const;
  protected readonly filter = signal<JobStatus | 'all'>('open');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('newDialog');

  protected readonly summary = resource({ loader: () => this.api.get<RecruitingSummary>('/recruiting/summary') });
  protected readonly jobs = resource({ loader: () => this.api.get<Job[]>('/recruiting/jobs', { status: 'all' }) });
  protected readonly departments = resource({ loader: () => this.api.get<Department[]>('/company/departments') });

  protected readonly rows = computed(() => {
    const f = this.filter();
    return (this.jobs.value() ?? []).filter((j) => f === 'all' || j.status === f);
  });
  protected readonly careersUrl = computed(() => {
    const slug = this.auth.company()?.slug;
    return slug ? `/careers/${slug}` : null;
  });

  protected form = this.blank();

  private blank() {
    return {
      title: '',
      departmentId: null as string | null,
      location: '',
      contractType: 'open_ended' as ContractType,
      openings: 1,
      experienceMin: null as number | null,
      experienceMax: null as number | null,
      salaryMin: null as number | null,
      salaryMax: null as number | null,
      showSalary: false,
      description: '',
      requirements: '',
      publish: true,
    };
  }

  protected filterLabel(s: JobStatus | 'all'): string {
    return s === 'all' ? this.i18n.t('الكل', 'All') : this.i18n.t(JOB_STATUS[s][0], JOB_STATUS[s][1]);
  }

  protected statusLabel(s: JobStatus) {
    return JOB_STATUS[s];
  }

  protected stages(j: Job): string {
    const parts = (['screening', 'interview', 'offer', 'hired'] as const)
      .filter((s) => j.counts[s])
      .map((s) => `${this.i18n.t(STAGE[s][0], STAGE[s][1])} ${j.counts[s]}`);
    return parts.join(' · ') || '—';
  }

  protected age(j: Job): string {
    if (!j.publishedAt) return '—';
    const days = Math.max(0, Math.floor((Date.now() - new Date(j.publishedAt).getTime()) / 86_400_000));
    return days === 0 ? this.i18n.t('اليوم', 'Today') : this.i18n.t(`${days} يوم`, `${days} day(s)`);
  }

  protected open(j: Job): void {
    void this.router.navigate(['/app/hiring/jobs', j.id]);
  }

  /** ?requisition=<id>: the job form opens filled in from an approved requisition. */
  readonly requisition = input<string>();
  protected readonly fromRequisition = signal<Requisition | null>(null);

  constructor() {
    effect(() => {
      const id = this.requisition();
      if (!id) return;
      untracked(() => void this.openFromRequisition(id));
    });
  }

  private async openFromRequisition(id: string): Promise<void> {
    const r = (await this.api.get<Requisition[]>('/requisitions', { status: 'approved' }).catch(() => [])).find((x) => x.id === id);
    if (!r || r.jobId) return;
    this.form = {
      ...this.blank(),
      title: r.title,
      departmentId: r.departmentId,
      contractType: r.contractType,
      openings: r.headcount,
      salaryMin: r.salaryMin,
      salaryMax: r.salaryMax,
    };
    this.fromRequisition.set(r);
    this.error.set(null);
    this.dialog().nativeElement.showModal();
  }

  protected openNew(): void {
    this.fromRequisition.set(null);
    this.form = this.blank();
    this.error.set(null);
    this.dialog().nativeElement.showModal();
  }

  protected async create(): Promise<void> {
    const f = this.form;
    if (f.title.trim().length < 2) {
      this.error.set(this.i18n.t('اكتب المسمى الوظيفي.', 'Enter the job title.'));
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const job = await this.api.post<Job>('/recruiting/jobs', {
        title: f.title.trim(),
        departmentId: f.departmentId,
        ...(f.location.trim() ? { location: f.location.trim() } : {}),
        contractType: f.contractType,
        openings: Number(f.openings) || 1,
        ...(f.experienceMin !== null && f.experienceMin !== undefined && `${f.experienceMin}` !== '' ? { experienceMin: Number(f.experienceMin) } : {}),
        ...(f.experienceMax !== null && f.experienceMax !== undefined && `${f.experienceMax}` !== '' ? { experienceMax: Number(f.experienceMax) } : {}),
        ...(f.salaryMin !== null && `${f.salaryMin}` !== '' ? { salaryMin: Number(f.salaryMin) } : {}),
        ...(f.salaryMax !== null && `${f.salaryMax}` !== '' ? { salaryMax: Number(f.salaryMax) } : {}),
        showSalary: !!f.showSalary,
        ...(this.fromRequisition() ? { requisitionId: this.fromRequisition()!.id } : {}),
        ...(f.description.trim() ? { description: f.description.trim() } : {}),
        ...(f.requirements.trim() ? { requirements: f.requirements.trim() } : {}),
        status: f.publish ? 'open' : 'draft',
      });
      this.dialog().nativeElement.close();
      void this.router.navigate(['/app/hiring/jobs', job.id]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
