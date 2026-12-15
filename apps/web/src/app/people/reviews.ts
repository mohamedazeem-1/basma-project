import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, computed, inject, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import type { Department } from '../core/models';
import { REVIEW_STATUS, scoreLabel, type Criterion, type PerformanceReview, type ReviewCycle } from '../core/reviews';

type Tab = 'mine' | 'team' | 'cycles';
interface CriterionDraft { label: string; labelEn: string; description: string; weight: number }

/** Performance reviews: my own, my team's, and (HR) the review cycles. */
@Component({
  selector: 'app-reviews',
  imports: [TPipe, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'تقييم الأداء' | t: 'Performance reviews' }}</h1>
          <span class="caption">{{ 'يقيّم الموظف نفسه، ويقيّمه المدير، وتشارك الموارد البشرية النتيجة معه.' | t: 'The employee rates themself, the manager reviews, HR shares the result.' }}</span>
        </div>
        @if (isHr()) {
          <div class="actions"><button class="btn primary" type="button" (click)="openNew()">{{ '+ دورة تقييم' | t: '+ Review cycle' }}</button></div>
        }
      </header>

      @if (tabs().length > 1) {
        <nav class="tabs" role="tablist">
          @for (t of tabs(); track t) {
            <button role="tab" [attr.aria-selected]="tab() === t" (click)="tab.set(t)">{{ tabLabel(t) }}</button>
          }
        </nav>
      }
      @if (message()) { <div class="alert" [class.success]="message()!.ok" [class.danger]="!message()!.ok" role="status">{{ message()!.text }}</div> }

      @switch (tab()) {
        @case ('mine') {
          @for (r of mine.value() ?? []; track r.id) {
            <a class="card review" [routerLink]="['/app/reviews', r.id]">
              <div class="card-head">
                <h2 class="h3">{{ r.cycleName }}</h2>
                <span class="badge" [class]="'badge ' + status(r)[2]">{{ myStatus(r) }}</span>
              </div>
              <span class="caption">{{ r.periodStart | d: 'day' }} – {{ r.periodEnd | d }} · {{ 'آخر موعد' | t: 'due' }} {{ r.dueDate | d }}</span>
              @if (r.overall !== null) {
                <div class="score"><b>{{ r.overall }}</b> / 5 · {{ i18n.t(label(r.overall)[0], label(r.overall)[1]) }}</div>
              }
              @if (r.status === 'self' && r.cycleStatus === 'open') { <span class="link">{{ 'قيّم نفسك ←' | t: 'Rate yourself →' }}</span> }
              @if (r.status === 'shared') { <span class="link">{{ 'اقرأ تقييمك ←' | t: 'Read your review →' }}</span> }
            </a>
          } @empty {
            <section class="card"><div class="empty">{{ mine.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد تقييمات لك حتى الآن.' | t: 'No reviews for you yet.') }}</div></section>
          }
        }

        @case ('team') {
          <section class="card">
            <div class="toolbar">
              @if (isHr() && cycleFilter()) {
                <span class="caption">{{ 'دورة:' | t: 'Cycle:' }} <b>{{ cycleName(cycleFilter()!) }}</b> · <button type="button" class="linkish" (click)="cycleFilter.set(null)">{{ 'كل الدورات المفتوحة' | t: 'All open cycles' }}</button></span>
              } @else {
                <span class="caption">{{ 'التقييمات في الدورات المفتوحة' | t: 'Reviews in open cycles' }}</span>
              }
            </div>
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>{{ 'الموظف' | t: 'Employee' }}</th>
                    <th>{{ 'الدورة' | t: 'Cycle' }}</th>
                    <th>{{ 'الحالة' | t: 'Status' }}</th>
                    <th>{{ 'النتيجة' | t: 'Score' }}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of team.value() ?? []; track r.id) {
                    <tr>
                      <td><a class="name" [routerLink]="['/app/reviews', r.id]">{{ r.employeeName }}</a><div class="caption">{{ r.jobTitle || r.employeeCode }}@if (isHr() && r.reviewerName) { · {{ 'المدير:' | t: 'manager:' }} {{ r.reviewerName }} }</div></td>
                      <td>{{ r.cycleName }}<div class="caption">{{ 'آخر موعد' | t: 'due' }} {{ r.dueDate | d }}</div></td>
                      <td><span [class]="'badge ' + status(r)[2]">{{ i18n.t(status(r)[0], status(r)[1]) }}</span></td>
                      <td>{{ r.overall ?? '—' }}</td>
                      <td class="end">
                        <a class="btn sm" [class.primary]="needsMe(r)" [routerLink]="['/app/reviews', r.id]">{{ (needsMe(r) ? 'قيّم' : 'افتح') | t: (needsMe(r) ? 'Review' : 'Open') }}</a>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="empty">{{ team.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد تقييمات مطلوبة منك حاليًا.' | t: 'No reviews for you to write right now.') }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @case ('cycles') {
          @for (c of cycles.value() ?? []; track c.id) {
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="h3">{{ c.name }}</h2>
                  <span class="caption">{{ c.periodStart | d: 'day' }} – {{ c.periodEnd | d }} · {{ 'آخر موعد' | t: 'due' }} {{ c.dueDate | d }}@if (!c.selfReview) { · {{ 'بدون تقييم ذاتي' | t: 'no self review' }} }</span>
                </div>
                <span class="badge" [class.success]="c.status === 'open'" [class.plain]="c.status === 'closed'">{{ (c.status === 'open' ? 'مفتوحة' : 'مغلقة') | t: (c.status === 'open' ? 'Open' : 'Closed') }}</span>
              </div>
              @if (c.counts; as n) {
                <div class="progress" role="img" [attr.aria-label]="'التقدم' | t: 'Progress'">
                  <span class="s-self" [style.flex-grow]="n.self"></span>
                  <span class="s-manager" [style.flex-grow]="n.manager"></span>
                  <span class="s-hr" [style.flex-grow]="n.hr"></span>
                  <span class="s-done" [style.flex-grow]="n.shared + n.acknowledged"></span>
                </div>
                <div class="legend">
                  <span><i class="s-self"></i>{{ 'تقييم ذاتي' | t: 'Self review' }} <b>{{ n.self }}</b></span>
                  <span><i class="s-manager"></i>{{ 'عند المدير' | t: 'With manager' }} <b>{{ n.manager }}</b></span>
                  <span><i class="s-hr"></i>{{ 'جاهز للمشاركة' | t: 'Ready to share' }} <b>{{ n.hr }}</b></span>
                  <span><i class="s-done"></i>{{ 'تمت المشاركة' | t: 'Shared' }} <b>{{ n.shared + n.acknowledged }}</b> ({{ n.acknowledged }} {{ 'اطّلعوا' | t: 'read' }})</span>
                </div>
              }
              <span class="caption">{{ 'المعايير:' | t: 'Criteria:' }} @for (k of c.criteria; track k.key; let last = $last) { {{ k.label }} ({{ k.weight }}%)@if (!last) {، } }</span>
              <div class="form-actions">
                <button class="btn sm" type="button" (click)="showCycle(c.id)">{{ 'عرض التقييمات' | t: 'See reviews' }}</button>
                @if (c.counts?.hr) {
                  <button class="btn sm primary" type="button" [disabled]="busy()" (click)="shareCycle(c)">{{ i18n.t('مشاركة الجاهز (' + c.counts!.hr + ')', 'Share ready (' + c.counts!.hr + ')') }}</button>
                }
                @if (c.status === 'open') {
                  <button class="btn sm ghost-danger" type="button" [disabled]="busy()" (click)="closeCycle(c)">{{ 'إغلاق الدورة' | t: 'Close cycle' }}</button>
                }
              </div>
            </section>
          } @empty {
            <section class="card"><div class="empty">{{ 'لا توجد دورات تقييم. ابدأ أول دورة من «+ دورة تقييم».' | t: 'No review cycles yet. Start one with “+ Review cycle”.' }}</div></section>
          }
        }
      }
    </div>

    <dialog #cycleDialog class="card dialog">
      <form (ngSubmit)="create()" class="form">
        <h2 class="h3">{{ 'دورة تقييم جديدة' | t: 'New review cycle' }}</h2>
        <label class="field"><span class="label">{{ 'الاسم' | t: 'Name' }}</span><input class="input" name="name" required minlength="3" [(ngModel)]="draft.name" [placeholder]="'مثلًا: تقييم النصف الثاني 2026' | t: 'e.g. H2 2026 review'" /></label>
        <div class="form-grid three">
          <label class="field"><span class="label">{{ 'الفترة من' | t: 'Period from' }}</span><input class="input" type="date" name="ps" required [(ngModel)]="draft.periodStart" /></label>
          <label class="field"><span class="label">{{ 'إلى' | t: 'to' }}</span><input class="input" type="date" name="pe" required [(ngModel)]="draft.periodEnd" /></label>
          <label class="field"><span class="label">{{ 'آخر موعد للتقييم' | t: 'Due date' }}</span><input class="input" type="date" name="due" required [(ngModel)]="draft.dueDate" /></label>
        </div>
        <div class="form-grid">
          <label class="field"><span class="label">{{ 'من؟' | t: 'Who?' }}</span>
            <select class="input" name="dep" [(ngModel)]="draft.departmentId">
              <option value="">{{ 'كل الموظفين' | t: 'All employees' }}</option>
              @for (d of departments.value() ?? []; track d.id) { <option [value]="d.id">{{ d.name }}</option> }
            </select>
          </label>
          <label class="check self"><input type="checkbox" name="self" [(ngModel)]="draft.selfReview" />{{ 'الموظف يقيّم نفسه أولًا' | t: 'Employees rate themselves first' }}</label>
        </div>
        <div class="field">
          <span class="label">{{ 'المعايير والأوزان (يجب أن يكون المجموع 100%)' | t: 'Criteria and weights (must add up to 100%)' }}</span>
          @for (k of draft.criteria; track $index; let i = $index) {
            <div class="crit-row">
              <input class="input" [name]="'cl' + i" required minlength="2" [(ngModel)]="k.label" [placeholder]="'المعيار' | t: 'Criterion'" />
              <input class="input" [name]="'cd' + i" [(ngModel)]="k.description" [placeholder]="'وصف (اختياري)' | t: 'Description (optional)'" />
              <input class="input num" type="number" min="1" max="100" [name]="'cw' + i" required [(ngModel)]="k.weight" />
              <button type="button" class="btn sm" (click)="draft.criteria.splice(i, 1)" [disabled]="draft.criteria.length < 2" [attr.aria-label]="'حذف' | t: 'Remove'">✕</button>
            </div>
          }
          <div class="form-actions">
            @if (draft.criteria.length < 12) { <button type="button" class="btn sm" (click)="draft.criteria.push({ label: '', labelEn: '', description: '', weight: 10 })">{{ '+ معيار' | t: '+ Criterion' }}</button> }
            <span class="caption" [class.bad]="weightSum() !== 100">{{ i18n.t('المجموع ' + weightSum() + '%', 'Total ' + weightSum() + '%') }}</span>
          </div>
        </div>
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="form-actions">
          <button class="btn primary" type="submit" [disabled]="busy() || weightSum() !== 100">{{ 'ابدأ الدورة' | t: 'Start the cycle' }}</button>
          <button class="btn" type="button" (click)="cycleDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <span class="caption">{{ 'سيُنشأ تقييم لكل موظف نشط، وسيصل إشعار للموظفين والمديرين.' | t: 'Every active employee gets a review; employees and managers are notified.' }}</span>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    a.review { color: inherit; text-decoration: none; margin-bottom: 12px; }
    a.review:hover { border-color: var(--line-strong); }
    .score { font-size: 15px; } .score b { font-size: 22px; }
    .link, .linkish { color: var(--accent-text); font-size: 13px; font-weight: 600; }
    .linkish { background: none; border: 0; padding: 0; cursor: pointer; font: inherit; font-size: 13px; }
    .end { text-align: end; }
    a.name { font-weight: 700; color: inherit; }
    section.card + section.card { margin-top: 12px; }
    .progress { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: var(--surface-sunken); }
    .s-self { background: var(--brand-amber); } .s-manager { background: var(--warning); } .s-hr { background: var(--brand-teal); } .s-done { background: var(--success); }
    .legend { display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 13px;
      span { display: flex; align-items: center; gap: 6px; } i { width: 8px; height: 8px; border-radius: 2px; } }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(760px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    .form { display: flex; flex-direction: column; gap: 12px; }
    .form-grid.three { grid-template-columns: repeat(3, 1fr); }
    .label { font-size: 12px; color: var(--ink-muted); font-weight: 600; }
    .check.self { align-self: end; padding-bottom: 10px; }
    .crit-row { display: grid; grid-template-columns: 1fr 1.3fr 80px auto; gap: 8px; margin-bottom: 8px; }
    .form-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .bad { color: var(--danger); font-weight: 700; }
    @media (max-width: 640px) { .form-grid.three, .crit-row { grid-template-columns: 1fr; } }
  `,
})
export class Reviews {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly cycleDialog = viewChild.required<ElementRef<HTMLDialogElement>>('cycleDialog');

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  private readonly lead = computed(() => this.auth.hasRole('owner', 'hr', 'manager'));
  protected readonly tabs = computed<Tab[]>(() => [
    ...(this.auth.user()?.employeeId ? (['mine'] as Tab[]) : []),
    ...(this.lead() ? (['team'] as Tab[]) : []),
    ...(this.isHr() ? (['cycles'] as Tab[]) : []),
  ]);
  protected readonly tab = signal<Tab>(this.auth.hasRole('owner', 'hr') ? 'cycles' : this.auth.hasRole('manager') ? 'team' : 'mine');
  protected readonly cycleFilter = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);
  protected readonly formError = signal<string | null>(null);

  protected readonly mine = resource({
    params: () => (this.auth.user()?.employeeId ? true : undefined),
    loader: () => this.api.get<PerformanceReview[]>('/reviews/me'),
  });
  protected readonly team = resource({
    params: () => (this.lead() ? { cycleId: this.cycleFilter() } : undefined),
    loader: ({ params }) => this.api.get<PerformanceReview[]>('/reviews/team', params.cycleId ? { cycleId: params.cycleId } : {}),
  });
  protected readonly cycles = resource({
    params: () => (this.isHr() ? true : undefined),
    loader: () => this.api.get<ReviewCycle[]>('/review-cycles'),
  });
  protected readonly departments = resource({
    params: () => (this.isHr() ? true : undefined),
    loader: () => this.api.get<Department[]>('/company/departments'),
  });

  protected draft = this.emptyDraft();
  protected readonly weightSum = () => this.draft.criteria.reduce((n, c) => n + (Number(c.weight) || 0), 0);

  protected tabLabel(t: Tab): string {
    return t === 'mine' ? this.i18n.t('تقييمي', 'My reviews') : t === 'team' ? this.i18n.t('تقييم فريقي', 'My team') : this.i18n.t('دورات التقييم', 'Review cycles');
  }

  protected status(r: PerformanceReview) {
    return REVIEW_STATUS[r.status];
  }

  protected myStatus(r: PerformanceReview): string {
    const t = (ar: string, en: string) => this.i18n.t(ar, en);
    switch (r.status) {
      case 'self': return r.cycleStatus === 'open' ? t('بانتظار تقييمك لنفسك', 'Rate yourself') : t('أُغلقت الدورة', 'Cycle closed');
      case 'manager': return t('عند مديرك', 'With your manager');
      case 'hr': return t('قيد المراجعة', 'Being finalised');
      case 'shared': return t('جاهز، اقرأه', 'Ready to read');
      default: return t('اطّلعت عليه', 'Acknowledged');
    }
  }

  protected label(score: number) {
    return scoreLabel(score);
  }

  /** The signed-in manager (or HR) still has to write this one. */
  protected needsMe(r: PerformanceReview): boolean {
    return r.cycleStatus === 'open' && (r.status === 'manager' || r.status === 'self') && r.employeeId !== this.auth.user()?.employeeId;
  }

  protected cycleName(id: string): string {
    return this.cycles.value()?.find((c) => c.id === id)?.name ?? '';
  }

  protected showCycle(id: string): void {
    this.cycleFilter.set(id);
    this.tab.set('team');
  }

  protected async openNew(): Promise<void> {
    this.draft = this.emptyDraft();
    this.formError.set(null);
    this.cycleDialog().nativeElement.showModal();
    try {
      const defaults = await this.api.get<Array<Omit<Criterion, 'key'>>>('/review-cycles/defaults');
      this.draft.criteria = defaults.map((c) => ({ label: c.label, labelEn: c.labelEn ?? '', description: c.description ?? '', weight: c.weight }));
      this.cdr.markForCheck();
    } catch {
      /* keep the empty row */
    }
  }

  protected async create(): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      const d = this.draft;
      const c = await this.api.post<ReviewCycle>('/review-cycles', {
        name: d.name.trim(),
        periodStart: d.periodStart,
        periodEnd: d.periodEnd,
        dueDate: d.dueDate,
        selfReview: d.selfReview,
        ...(d.departmentId ? { departmentId: d.departmentId } : {}),
        criteria: d.criteria.map((k) => ({ label: k.label.trim(), weight: Number(k.weight), ...(k.labelEn.trim() ? { labelEn: k.labelEn.trim() } : {}), ...(k.description.trim() ? { description: k.description.trim() } : {}) })),
      });
      this.cycleDialog().nativeElement.close();
      this.message.set({ ok: true, text: this.i18n.t(`بدأت «${c.name}». وصل إشعار للموظفين والمديرين.`, `“${c.name}” started. Employees and managers were notified.`) });
      this.cycles.reload();
      this.team.reload();
      this.mine.reload();
    } catch (err) {
      this.formError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async shareCycle(c: ReviewCycle): Promise<void> {
    await this.run(async () => {
      const r = await this.api.post<{ shared: number }>(`/review-cycles/${c.id}/share`, {});
      return this.i18n.t(`تمت مشاركة ${r.shared} تقييم مع الموظفين.`, `${r.shared} review(s) shared with employees.`);
    });
  }

  protected async closeCycle(c: ReviewCycle): Promise<void> {
    if (!confirm(this.i18n.t(`إغلاق «${c.name}»؟ لن يتمكن أحد من تعديل تقييمه بعد ذلك.`, `Close “${c.name}”? Nobody can change their review after that.`))) return;
    await this.run(async () => {
      await this.api.post(`/review-cycles/${c.id}/close`, {});
      return this.i18n.t('أُغلقت الدورة.', 'Cycle closed.');
    });
  }

  private async run(fn: () => Promise<string>): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      this.message.set({ ok: true, text: await fn() });
      this.cycles.reload();
      this.team.reload();
    } catch (err) {
      this.message.set({ ok: false, text: errorMessage(err) });
    } finally {
      this.busy.set(false);
    }
  }

  private emptyDraft() {
    const y = new Date().getFullYear();
    return {
      name: '',
      periodStart: `${y}-01-01`,
      periodEnd: `${y}-12-31`,
      dueDate: '',
      selfReview: true,
      departmentId: '',
      criteria: [{ label: '', labelEn: '', description: '', weight: 100 }] as CriterionDraft[],
    };
  }
}
