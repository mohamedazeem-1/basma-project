import { ChangeDetectionStrategy, Component, computed, effect, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { REVIEW_STATUS, SCALE, overallScore, scoreLabel, type Criterion, type PerformanceReview } from '../core/reviews';

/** One performance review. What can be done depends on who is looking and where the review is. */
@Component({
  selector: 'app-review',
  imports: [TPipe, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ r()?.cycleName ?? ('التقييم' | t: 'Review') }}</h1>
          <span class="breadcrumb"><a routerLink="/app/reviews">{{ 'تقييم الأداء' | t: 'Performance reviews' }}</a> / {{ r()?.employeeName }}</span>
        </div>
      </header>

      @if (review.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      }
      @if (r(); as r) {
        <section class="card hero">
          <div class="who">
            <h2 class="h2">{{ r.employeeName }}</h2>
            <span class="caption">{{ r.jobTitle || r.employeeCode }} · {{ 'الفترة' | t: 'Period' }} {{ r.periodStart | d: 'day' }} – {{ r.periodEnd | d }} · {{ 'آخر موعد' | t: 'due' }} {{ r.dueDate | d }}@if (r.reviewerName) { · {{ 'المقيّم:' | t: 'Reviewer:' }} {{ r.reviewerName }} }</span>
          </div>
          <span [class]="'badge ' + status()[2]">{{ i18n.t(status()[0], status()[1]) }}</span>
          @if (shownOverall() !== null) {
            <div class="overall">
              <b>{{ shownOverall() }}</b><span>/ 5</span>
              <small>{{ i18n.t(label(shownOverall())[0], label(shownOverall())[1]) }}</small>
            </div>
          }
        </section>

        @if (r.cycleStatus === 'closed' && (canSelf() || canManage())) {
          <div class="alert info">{{ 'أُغلقت الدورة، لا يمكن التعديل.' | t: 'This cycle is closed; it cannot be changed.' }}</div>
        }
        @if (mode() === 'employee' && (r.status === 'manager' || r.status === 'hr')) {
          <div class="alert info">{{ 'تم إرسال تقييمك لنفسك. سترى تقييم مديرك عندما تشاركه الموارد البشرية معك.' | t: 'Your self review was sent. You will see your manager’s review once HR shares it.' }}</div>
        }

        <section class="card">
          <h3 class="h3">{{ 'المعايير' | t: 'Criteria' }}</h3>
          <div class="scale caption">@for (s of scale; track s[0]) { <span><b>{{ s[0] }}</b> {{ i18n.t(s[1], s[2]) }}</span> }</div>
          @for (c of r.criteria; track c.key) {
            <div class="crit">
              <div class="crit-head">
                <div>
                  <div class="title">{{ i18n.lang() === 'en' && c.labelEn ? c.labelEn : c.label }} <span class="caption">{{ c.weight }}%</span></div>
                  @if (c.description) { <div class="caption">{{ c.description }}</div> }
                </div>
              </div>

              @if (r.selfReview) {
                <div class="line">
                  <span class="who-label">{{ (mode() === 'employee' ? 'تقييمك لنفسك' : 'تقييم الموظف لنفسه') | t: (mode() === 'employee' ? 'Your rating' : 'Self rating') }}</span>
                  @if (canSelf()) {
                    <div class="stars" role="radiogroup" [attr.aria-label]="c.label">
                      @for (s of scale; track s[0]) {
                        <button type="button" role="radio" [attr.aria-checked]="selfScores()[c.key] === s[0]" [title]="i18n.t(s[1], s[2])" (click)="setSelf(c, s[0])">{{ s[0] }}</button>
                      }
                    </div>
                  } @else {
                    <span class="val">{{ r.selfRatings[c.key] ?? '—' }}</span>
                  }
                </div>
              }

              @if (canManage() || r.ratings) {
                <div class="line">
                  <span class="who-label">{{ 'تقييم المدير' | t: "Manager's rating" }}</span>
                  @if (canManage()) {
                    <div class="stars" role="radiogroup" [attr.aria-label]="c.label">
                      @for (s of scale; track s[0]) {
                        <button type="button" role="radio" [attr.aria-checked]="mgr()[c.key]?.score === s[0]" [title]="i18n.t(s[1], s[2])" (click)="setScore(c, s[0])">{{ s[0] }}</button>
                      }
                    </div>
                  } @else {
                    <span class="val">{{ r.ratings?.[c.key]?.score ?? '—' }}</span>
                  }
                </div>
                @if (canManage()) {
                  <input class="input note" [ngModel]="mgr()[c.key]?.note ?? ''" (ngModelChange)="setNote(c, $event)" [placeholder]="'ملاحظة على هذا المعيار (اختياري)' | t: 'A note on this criterion (optional)'" />
                } @else if (r.ratings?.[c.key]?.note) {
                  <div class="caption quote">“{{ r.ratings![c.key]!.note }}”</div>
                }
              }
            </div>
          }
        </section>

        @if (r.selfReview && (canSelf() || r.selfComment)) {
          <section class="card">
            <h3 class="h3">{{ (mode() === 'employee' ? 'كلمة منك' : 'تعليق الموظف') | t: (mode() === 'employee' ? 'Your comment' : "Employee's comment") }}</h3>
            @if (canSelf()) {
              <textarea class="input" rows="3" [(ngModel)]="selfComment" [placeholder]="'ما الذي أنجزته جيدًا في هذه الفترة؟ وأين تحتاج إلى دعم؟' | t: 'What went well? Where do you need support?'"></textarea>
              <div class="form-actions">
                <button class="btn primary" type="button" [disabled]="busy() || !selfComplete()" (click)="saveSelf(true)">{{ 'إرسال تقييمي' | t: 'Send my review' }}</button>
                <button class="btn" type="button" [disabled]="busy()" (click)="saveSelf(false)">{{ 'احفظ مسودة' | t: 'Save draft' }}</button>
                @if (!selfComplete()) { <span class="caption">{{ 'قيّم كل المعايير لتتمكن من الإرسال.' | t: 'Rate every criterion to send.' }}</span> }
              </div>
            } @else {
              <p class="text">{{ r.selfComment }}</p>
            }
          </section>
        }

        @if (canManage() || r.strengths || r.improvements || r.goals || r.managerComment) {
          <section class="card">
            <h3 class="h3">{{ 'رأي المدير' | t: "Manager's assessment" }}</h3>
            @if (canManage()) {
              <div class="grid-2">
                <label class="field"><span class="label">{{ 'نقاط القوة' | t: 'Strengths' }}</span><textarea class="input" rows="3" [(ngModel)]="form.strengths"></textarea></label>
                <label class="field"><span class="label">{{ 'يحتاج إلى تحسين في' | t: 'To improve' }}</span><textarea class="input" rows="3" [(ngModel)]="form.improvements"></textarea></label>
                <label class="field"><span class="label">{{ 'أهداف الفترة القادمة' | t: 'Goals for next period' }}</span><textarea class="input" rows="3" [(ngModel)]="form.goals"></textarea></label>
                <label class="field"><span class="label">{{ 'تعليق عام' | t: 'Overall comment' }}</span><textarea class="input" rows="3" [(ngModel)]="form.comment"></textarea></label>
              </div>
              <div class="form-actions">
                <button class="btn primary" type="button" [disabled]="busy() || !mgrComplete()" (click)="saveManager(true)">{{ (r.status === 'hr' ? 'حفظ التعديل' : 'إرسال للموارد البشرية') | t: (r.status === 'hr' ? 'Save changes' : 'Send to HR') }}</button>
                @if (r.status !== 'hr') { <button class="btn" type="button" [disabled]="busy()" (click)="saveManager(false)">{{ 'احفظ مسودة' | t: 'Save draft' }}</button> }
                @if (!mgrComplete()) { <span class="caption">{{ 'قيّم كل المعايير لتتمكن من الإرسال.' | t: 'Rate every criterion to send.' }}</span> }
                @if (r.status === 'self') { <span class="caption">{{ 'لم يقيّم الموظف نفسه بعد. إذا أرسلت الآن سيُلغى التقييم الذاتي.' | t: 'The employee has not rated themself yet; sending now skips the self review.' }}</span> }
              </div>
            } @else {
              <div class="kv-text">
                @if (r.strengths) { <div><b>{{ 'نقاط القوة' | t: 'Strengths' }}</b><p>{{ r.strengths }}</p></div> }
                @if (r.improvements) { <div><b>{{ 'يحتاج إلى تحسين في' | t: 'To improve' }}</b><p>{{ r.improvements }}</p></div> }
                @if (r.goals) { <div><b>{{ 'أهداف الفترة القادمة' | t: 'Goals for next period' }}</b><p>{{ r.goals }}</p></div> }
                @if (r.managerComment) { <div><b>{{ 'تعليق عام' | t: 'Overall comment' }}</b><p>{{ r.managerComment }}</p></div> }
              </div>
            }
          </section>
        }

        @if (isHr() && r.status === 'hr') {
          <section class="card row-card">
            <span>{{ 'أنهى المدير التقييم. شاركه مع الموظف ليراه.' | t: 'The manager has finished. Share it so the employee can read it.' }}</span>
            <button class="btn primary" type="button" [disabled]="busy()" (click)="share()">{{ 'مشاركة مع الموظف' | t: 'Share with the employee' }}</button>
          </section>
        }

        @if (mode() === 'employee' && r.status === 'shared') {
          <section class="card">
            <h3 class="h3">{{ 'هل اطّلعت على تقييمك؟' | t: 'Have you read your review?' }}</h3>
            <textarea class="input" rows="3" [(ngModel)]="ackComment" [placeholder]="'تعليق (اختياري): موافق، أو لديك رأي آخر' | t: 'Comment (optional): agree, or see it differently'"></textarea>
            <div class="form-actions">
              <button class="btn primary" type="button" [disabled]="busy()" (click)="acknowledge()">{{ 'اطّلعت عليه' | t: 'I have read it' }}</button>
              <span class="caption">{{ 'هذا يعني أنك قرأته، وليس بالضرورة أنك موافق.' | t: 'This confirms you read it, not necessarily that you agree.' }}</span>
            </div>
          </section>
        }

        @if (r.acknowledgedAt) {
          <section class="card">
            <h3 class="h3">{{ 'رد الموظف' | t: "Employee's response" }}</h3>
            <span class="caption">{{ 'اطّلع عليه' | t: 'Read on' }} {{ r.acknowledgedAt | d: 'long' }}</span>
            @if (r.employeeComment) { <p class="text">{{ r.employeeComment }}</p> }
          </section>
        }

        @if (msg()) { <div class="alert" [class.success]="msg()!.ok" [class.danger]="!msg()!.ok" role="status">{{ msg()!.text }}</div> }
      }
    </div>
  `,
  styles: `
    .hero { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 16px; }
    .who { flex-grow: 1; }
    .overall { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; b { font-size: 32px; } small { width: 100%; color: var(--ink-muted); } }
    .scale { display: flex; flex-wrap: wrap; gap: 4px 14px; }
    .crit { padding: 12px 0; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; &:last-child { border-bottom: 0; } }
    .title { font-weight: 700; }
    .line { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .who-label { width: 150px; font-size: 13px; color: var(--ink-muted); }
    .val { font-weight: 700; font-size: 18px; }
    .stars { display: flex; gap: 6px; }
    .stars button { width: 38px; height: 38px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--surface-card); color: var(--ink); font: inherit; font-weight: 700; cursor: pointer; }
    .stars button[aria-checked='true'] { background: var(--brand-teal); border-color: var(--brand-teal); color: #fff; }
    .note { max-width: 520px; }
    .quote { font-style: italic; }
    .label { font-size: 12px; color: var(--ink-muted); font-weight: 600; }
    .form-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .text, .kv-text p { margin: 0; white-space: pre-wrap; }
    .kv-text { display: flex; flex-direction: column; gap: 12px; }
    .row-card { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  `,
})
export class ReviewPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  readonly id = input.required<string>();
  protected readonly scale = SCALE;

  protected readonly review = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<PerformanceReview>(`/reviews/${params}`) });
  protected readonly r = computed(() => this.review.value() ?? null);
  protected readonly busy = signal(false);
  protected readonly msg = signal<{ ok: boolean; text: string } | null>(null);

  protected readonly selfScores = signal<Record<string, number>>({});
  protected readonly mgr = signal<Record<string, { score?: number; note?: string }>>({});
  protected selfComment = '';
  protected ackComment = '';
  protected form = { strengths: '', improvements: '', goals: '', comment: '' };

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  /** How the signed-in person relates to this review. */
  protected readonly mode = computed<'employee' | 'reviewer' | 'hr' | null>(() => {
    const r = this.r();
    if (!r) return null;
    if (r.employeeId === this.auth.user()?.employeeId) return 'employee';
    return this.isHr() ? 'hr' : 'reviewer';
  });
  protected readonly canSelf = computed(() => {
    const r = this.r();
    return !!r && this.mode() === 'employee' && r.status === 'self' && r.cycleStatus === 'open';
  });
  protected readonly canManage = computed(() => {
    const r = this.r();
    return !!r && (this.mode() === 'reviewer' || this.mode() === 'hr') && ['self', 'manager', 'hr'].includes(r.status) && r.cycleStatus === 'open';
  });
  protected readonly status = computed(() => REVIEW_STATUS[this.r()?.status ?? 'self']);
  protected readonly selfComplete = computed(() => (this.r()?.criteria ?? []).every((c) => !!this.selfScores()[c.key]));
  protected readonly mgrComplete = computed(() => (this.r()?.criteria ?? []).every((c) => !!this.mgr()[c.key]?.score));
  /** Live while the manager rates; the saved score otherwise. */
  protected readonly shownOverall = computed(() => {
    const r = this.r();
    if (!r) return null;
    if (this.canManage()) return overallScore(r.criteria, Object.fromEntries(Object.entries(this.mgr()).map(([k, v]) => [k, v.score])));
    return r.overall;
  });

  constructor() {
    // Fill the forms with what is saved.
    effect(() => {
      const r = this.r();
      if (!r) return;
      this.selfScores.set({ ...r.selfRatings });
      this.selfComment = r.selfComment ?? '';
      this.mgr.set(Object.fromEntries(Object.entries(r.ratings ?? {}).map(([k, v]) => [k, { ...v }])));
      this.form = { strengths: r.strengths ?? '', improvements: r.improvements ?? '', goals: r.goals ?? '', comment: r.managerComment ?? '' };
    });
  }

  protected label(s: number | null) {
    return scoreLabel(s);
  }

  protected setSelf(c: Criterion, score: number): void {
    this.selfScores.update((m) => ({ ...m, [c.key]: score }));
  }

  protected setScore(c: Criterion, score: number): void {
    this.mgr.update((m) => ({ ...m, [c.key]: { ...m[c.key], score } }));
  }

  protected setNote(c: Criterion, note: string): void {
    this.mgr.update((m) => ({ ...m, [c.key]: { ...m[c.key], note } }));
  }

  protected saveSelf(submit: boolean): Promise<void> {
    return this.run(async () => {
      const r = await this.api.put<PerformanceReview>(`/reviews/${this.id()}/self`, { ratings: this.selfScores(), comment: this.selfComment, submit });
      this.review.set(r);
      return submit ? this.i18n.t('تم إرسال تقييمك إلى مديرك.', 'Your review was sent to your manager.') : this.i18n.t('تم حفظ المسودة.', 'Draft saved.');
    });
  }

  protected saveManager(submit: boolean): Promise<void> {
    return this.run(async () => {
      const ratings = Object.fromEntries(
        Object.entries(this.mgr())
          .filter(([, v]) => !!v.score)
          .map(([k, v]) => [k, { score: v.score, ...(v.note?.trim() ? { note: v.note.trim() } : {}) }]),
      );
      const r = await this.api.put<PerformanceReview>(`/reviews/${this.id()}/manager`, { ratings, ...this.form, submit });
      this.review.set(r);
      return submit ? this.i18n.t('تم إرسال التقييم إلى الموارد البشرية.', 'Review sent to HR.') : this.i18n.t('تم حفظ المسودة.', 'Draft saved.');
    });
  }

  protected share(): Promise<void> {
    return this.run(async () => {
      this.review.set(await this.api.post<PerformanceReview>(`/reviews/${this.id()}/share`, {}));
      return this.i18n.t('تمت المشاركة مع الموظف ووصله إشعار.', 'Shared; the employee was notified.');
    });
  }

  protected acknowledge(): Promise<void> {
    return this.run(async () => {
      this.review.set(await this.api.post<PerformanceReview>(`/reviews/${this.id()}/acknowledge`, { comment: this.ackComment }));
      return this.i18n.t('شكرًا، علم مديرك والموارد البشرية أنك اطّلعت عليه.', 'Thanks; your manager and HR know you read it.');
    });
  }

  private async run(fn: () => Promise<string>): Promise<void> {
    this.busy.set(true);
    this.msg.set(null);
    try {
      this.msg.set({ ok: true, text: await fn() });
    } catch (err) {
      this.msg.set({ ok: false, text: errorMessage(err) });
    } finally {
      this.busy.set(false);
    }
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
