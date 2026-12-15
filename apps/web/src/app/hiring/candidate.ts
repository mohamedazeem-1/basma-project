import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, EgpPipe, I18n, InitialsPipe, MoneyPipe, TPipe } from '../core/i18n';
import { CONTRACT, OFFER_STATUS, PIPELINE, SOURCE, STAGE } from '../core/labels';
import type { CandidateDetail, CandidateEvent, ContractType, Department, Employee, OfferStatus, PayEstimate, Stage } from '../core/models';

interface OfferForm {
  jobTitle: string;
  contractType: ContractType;
  startDate: string;
  probationMonths: number;
  basicSalary: number | null;
  allowances: number | null;
  termMonths: number | null;
  expiresOn: string;
}

/** Screen 01-web-hr-egypt-new/03-candidate-offer, and the hire step that leads to 04-new-hire. */
@Component({
  selector: 'app-candidate',
  imports: [FormsModule, RouterLink, TPipe, DatePipe, InitialsPipe, EgpPipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (c(); as c) {
      <div class="page">
        <header class="page-header">
          <div class="person head">
            <span class="avatar lg">{{ c.fullName | initials }}</span>
            <div>
              <span class="breadcrumb"><a routerLink="/app/hiring">{{ 'التوظيف' | t: 'Hiring' }}</a> / <a [routerLink]="['/app/hiring/jobs', c.jobId]">{{ c.jobTitle }}</a></span>
              <h1 class="h1">{{ c.fullName }}</h1>
              <span class="caption">
                @if (c.yearsExperience !== null) { {{ c.yearsExperience }} {{ 'سنوات خبرة' | t: 'yrs experience' }} · }
                {{ sourceLabel() }}
                @if (c.email) { · <span class="ltr">{{ c.email }}</span> }
                @if (c.phone) { · <span class="ltr">{{ c.phone }}</span> }
              </span>
            </div>
          </div>
          <div class="actions">
            @if (c.hasCv) {
              <button class="btn" (click)="openCv()">{{ 'السيرة الذاتية' | t: 'CV' }}</button>
            }
            @if (c.stage === 'hired' && c.employeeId) {
              <a class="btn primary" [routerLink]="['/app/employees', c.employeeId, 'onboarding']">{{ 'قائمة التعيين' | t: 'Onboarding checklist' }}</a>
            } @else {
              @if (c.stage !== 'rejected' && c.stage !== 'withdrawn') {
                <button class="btn ghost-danger" (click)="move('rejected')">{{ 'رفض' | t: 'Reject' }}</button>
              }
              @if (c.offer?.status === 'accepted') {
                <button class="btn primary" (click)="openHire()">{{ 'قبِل العرض: حوّله إلى موظف' | t: 'Offer accepted: hire' }}</button>
              }
            }
          </div>
        </header>

        <ol class="stepper" [attr.aria-label]="'المراحل' | t: 'Stages'">
          @for (s of steps; track s; let i = $index) {
            <li [class.done]="stepIndex() > i" [class.current]="stepIndex() === i">
              <span class="dot">@if (stepIndex() > i) { ✓ } @else { {{ i + 1 }} }</span>
              <button type="button" class="step-btn" [disabled]="c.stage === 'hired' || s === 'hired'" (click)="move(s)">{{ i18n.t(stage[s][0], stage[s][1]) }}</button>
            </li>
          }
        </ol>
        @if (c.stage === 'rejected' || c.stage === 'withdrawn') {
          <div class="alert warning">
            <strong>{{ i18n.t(stage[c.stage][0], stage[c.stage][1]) }}</strong>
            <span>{{ 'اضغط على أي مرحلة بالأعلى لإرجاعه إليها.' | t: 'Press any stage above to bring them back.' }}</span>
          </div>
        }
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }

        <div class="grid-2">
          <div class="col">
            <section class="card">
              <div class="card-head">
                <h2 class="h3">{{ 'تقييم المقابلات' | t: 'Interviews' }}</h2>
                @if (c.rating) { <span class="stars">★ {{ c.rating }}</span> }
              </div>
              @for (e of interviews(); track e.id) {
                <div class="iv">
                  <div class="iv-head">
                    <b>{{ e.title || ('مقابلة' | t: 'Interview') }}</b>
                    <span class="caption">{{ e.byName }}</span>
                    @if (e.rating) { <span class="stars">★ {{ e.rating }}</span> }
                    @if (e.scheduledAt && !e.rating) { <span class="badge warning">{{ e.scheduledAt | d: 'day' }} {{ e.scheduledAt | d: 'time' }}</span> }
                  </div>
                  @if (e.note) { <p class="quote">«{{ e.note }}»</p> }
                </div>
              } @empty {
                <div class="caption">{{ 'لا توجد مقابلات بعد.' | t: 'No interviews yet.' }}</div>
              }
              <form class="mini" (submit)="$event.preventDefault(); addInterview()">
                <div class="form-grid">
                  <input class="input" name="ivTitle" [placeholder]="'مقابلة HR، مقابلة فنية…' | t: 'HR interview, technical…'" [(ngModel)]="iv.title" />
                  <input class="input" type="datetime-local" name="ivAt" [(ngModel)]="iv.at" [attr.aria-label]="'الميعاد' | t: 'When'" />
                </div>
                <div class="rating" role="radiogroup" [attr.aria-label]="'التقييم' | t: 'Rating'">
                  @for (n of [1, 2, 3, 4, 5]; track n) {
                    <button type="button" role="radio" [attr.aria-label]="n + ' / 5'" [attr.aria-checked]="iv.rating === n" [class.on]="(iv.rating ?? 0) >= n" (click)="iv.rating = iv.rating === n ? null : n">★</button>
                  }
                </div>
                <textarea class="input" name="ivNote" maxlength="2000" [placeholder]="'رأي المقابل' | t: 'Interviewer notes'" [(ngModel)]="iv.note"></textarea>
                <button class="btn sm" type="submit" [class.busy]="busy() === 'iv'">{{ iv.rating ? ('سجّل التقييم' | t: 'Save rating') : ('حدّد مقابلة' | t: 'Schedule interview') }}</button>
              </form>
            </section>

            <section class="card">
              <h2 class="h3">{{ 'سجل النشاط' | t: 'Activity' }}</h2>
              <form class="note-form" (submit)="$event.preventDefault(); addNote()">
                <input class="input" name="note" maxlength="2000" [placeholder]="'أضف ملاحظة…' | t: 'Add a note…'" [(ngModel)]="note" />
                <button class="btn sm" type="submit" [disabled]="!note.trim()">{{ 'إضافة' | t: 'Add' }}</button>
              </form>
              <ul class="timeline">
                @for (e of activity(); track e.id) {
                  <li>
                    <span class="what">{{ eventText(e) }}</span>
                    @if (e.note && e.kind !== 'interview') { <span class="note">{{ e.note }}</span> }
                    <span class="caption">{{ e.at | d: 'day' }} {{ e.at | d: 'time' }} @if (e.byName) { · {{ e.byName }} }</span>
                  </li>
                }
              </ul>
              @if (c.consentAt) {
                <p class="caption">{{ 'وافق على الاحتفاظ ببياناته لأغراض التوظيف فقط' | t: 'Consented to keeping the data for hiring only' }} · {{ c.consentAt | d: 'short' }}</p>
              }
              @if (c.stage !== 'hired') {
                <button class="btn ghost-danger sm erase" (click)="erase()">{{ 'حذف بيانات المتقدم' | t: 'Erase applicant data' }}</button>
              }
            </section>
          </div>

          <section class="card offer" id="offer">
            <div class="card-head">
              <h2 class="h3">{{ 'عرض العمل' | t: 'Job offer' }}</h2>
              @if (c.offer) {
                <span [class]="'badge ' + offerStatus[c.offer.status][2]">{{ i18n.t(offerStatus[c.offer.status][0], offerStatus[c.offer.status][1]) }}</span>
              }
            </div>
            <form (submit)="$event.preventDefault()">
              <label class="field">
                <span class="label">{{ 'المسمى الوظيفي' | t: 'Job title' }}</span>
                <input class="input" name="jobTitle" [disabled]="locked()" [(ngModel)]="offer.jobTitle" />
              </label>
              <div class="field">
                <span class="label">{{ 'نوع العقد' | t: 'Contract' }}</span>
                <div class="chips">
                  @for (ct of contractTypes; track ct) {
                    <button type="button" class="chip" [disabled]="locked()" [attr.aria-pressed]="offer.contractType === ct" (click)="offer.contractType = ct">{{ i18n.t(contract[ct][0], contract[ct][1]) }}</button>
                  }
                </div>
              </div>
              <div class="form-grid">
                <label class="field">
                  <span class="label">{{ 'تاريخ بدء العمل' | t: 'Start date' }}</span>
                  <input class="input" type="date" name="startDate" [disabled]="locked()" [(ngModel)]="offer.startDate" />
                </label>
                <label class="field">
                  <span class="label">{{ 'فترة الاختبار (أشهر)' | t: 'Probation (months)' }}</span>
                  <input class="input" type="number" min="0" max="6" name="probation" [disabled]="locked()" [(ngModel)]="offer.probationMonths" />
                  <span class="hint">{{ 'عادةً 3 أشهر. الحد الأقصى القانوني في قائمة المراجعة القانونية.' | t: 'Usually 3 months. The legal maximum is on the legal review list.' }}</span>
                </label>
                @if (offer.contractType === 'fixed_term') {
                  <label class="field">
                    <span class="label">{{ 'مدة العقد (أشهر)' | t: 'Term (months)' }}</span>
                    <input class="input" type="number" min="1" max="120" name="term" [disabled]="locked()" [(ngModel)]="offer.termMonths" />
                  </label>
                }
                <label class="field">
                  <span class="label">{{ 'الأجر الأساسي (ج.م)' | t: 'Basic salary (EGP)' }}</span>
                  <input class="input ltr" type="number" min="0" step="0.01" name="basic" [disabled]="locked()" [ngModel]="offer.basicSalary" (ngModelChange)="offer.basicSalary = $event; recalc()" />
                </label>
                <label class="field">
                  <span class="label">{{ 'بدلات (ج.م)' | t: 'Allowances (EGP)' }}</span>
                  <input class="input ltr" type="number" min="0" step="0.01" name="allow" [disabled]="locked()" [ngModel]="offer.allowances" (ngModelChange)="offer.allowances = $event; recalc()" />
                </label>
                <label class="field">
                  <span class="label">{{ 'العرض ينتهي' | t: 'Offer expires' }}</span>
                  <input class="input" type="date" name="expires" [disabled]="locked()" [(ngModel)]="offer.expiresOn" />
                </label>
              </div>

              @if (estimate(); as e) {
                <div class="kv est" aria-live="polite">
                  <div><span>{{ 'إجمالي الراتب الشهري' | t: 'Monthly gross' }}</span><span>{{ e.gross | egp }}</span></div>
                  <div><span>{{ 'تأمينات حصة الموظف' | t: 'Employee insurance' }}</span><span>−{{ e.employeeInsurance | money }}</span></div>
                  <div><span>{{ 'ضريبة كسب العمل (تقديري)' | t: 'Salary tax (estimate)' }}</span><span>−{{ e.incomeTax | money }}</span></div>
                  <div><span>{{ 'صندوق الشهداء' | t: 'Martyrs Fund' }}</span><span>−{{ e.martyrsFund | money }}</span></div>
                  <div class="total"><span>{{ 'الصافي المتوقع' | t: 'Expected net' }}</span><span>{{ e.net | egp }}</span></div>
                  <div><span>{{ 'التكلفة على الشركة (+ تأمينات صاحب العمل)' | t: 'Cost to company (+ employer insurance)' }}</span><span>{{ e.costToCompany | egp }}</span></div>
                </div>
              }

              @if (c.stage !== 'hired') {
                <div class="form-actions">
                  @if (!c.offer || c.offer.status === 'draft' || c.offer.status === 'declined') {
                    <button class="btn" type="button" [class.busy]="busy() === 'draft'" (click)="saveOffer('draft')">{{ 'احفظ مسودة' | t: 'Save draft' }}</button>
                    <button class="btn primary" type="button" [class.busy]="busy() === 'sent'" (click)="saveOffer('sent')">{{ 'أُرسل للمرشح' | t: 'Mark as sent' }}</button>
                  } @else if (c.offer.status === 'sent') {
                    <button class="btn primary" type="button" [class.busy]="busy() === 'accepted'" (click)="saveOffer('accepted')">{{ 'قبِل المرشح' | t: 'Candidate accepted' }}</button>
                    <button class="btn ghost-danger" type="button" (click)="saveOffer('declined')">{{ 'رفض المرشح' | t: 'Candidate declined' }}</button>
                    <button class="btn ghost" type="button" (click)="saveOffer('draft')">{{ 'أعده مسودة وعدّله' | t: 'Back to draft to edit' }}</button>
                  } @else if (c.offer.status === 'accepted') {
                    <button class="btn primary" type="button" (click)="openHire()">{{ 'حوّله إلى موظف' | t: 'Hire' }}</button>
                  }
                </div>
                <p class="caption">{{ 'بصمة لا ترسل العرض بالبريد بعد: أرسله بنفسك، وسجّل هنا عند الإرسال وعند رد المرشح.' | t: 'Basma does not email the offer yet: send it yourself and record here when it is sent and answered.' }}</p>
              }
            </form>
          </section>
        </div>
      </div>

      <dialog #hireDialog class="card dialog" id="hire">
        <form (submit)="$event.preventDefault(); hire()">
          <h2 class="h3">{{ 'تعيين' | t: 'Hire' }} {{ c.fullName }}</h2>
          <p class="caption">{{ 'سيُنشأ ملف موظف بالراتب والمسمى الموجودين في العرض، وقائمة تعيين تشمل التأمينات والمستندات.' | t: 'An employee file is created with the pay and title from the offer, plus an onboarding checklist (insurance, documents).' }}</p>
          <div class="form-grid">
            <label class="field">
              <span class="label">{{ 'كود الموظف' | t: 'Employee code' }}</span>
              <input class="input" name="code" required maxlength="30" [(ngModel)]="hireForm.code" />
            </label>
            <label class="field">
              <span class="label">{{ 'الرقم القومي' | t: 'National ID' }}</span>
              <input class="input ltr" name="nid" inputmode="numeric" pattern="[23][0-9]{13}" maxlength="14" [(ngModel)]="hireForm.nationalId" />
            </label>
            <label class="field">
              <span class="label">{{ 'القسم' | t: 'Department' }}</span>
              <select class="input" name="dep" [(ngModel)]="hireForm.departmentId">
                <option [ngValue]="null">—</option>
                @for (d of departments.value(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }
              </select>
            </label>
            <label class="field">
              <span class="label">{{ 'المدير المباشر' | t: 'Manager' }}</span>
              <select class="input" name="mgr" [(ngModel)]="hireForm.managerId">
                <option [ngValue]="null">—</option>
                @for (e of employees.value(); track e.id) { <option [ngValue]="e.id">{{ e.fullName }}</option> }
              </select>
            </label>
            <label class="field">
              <span class="label">{{ 'أول يوم عمل' | t: 'First working day' }}</span>
              <input class="input" type="date" name="hireDate" required [(ngModel)]="hireForm.hireDate" />
            </label>
          </div>
          <label class="check">
            <input type="checkbox" name="withLogin" [(ngModel)]="hireForm.withLogin" />
            {{ 'أنشئ له حسابًا على تطبيق بصمة' | t: 'Create a Basma app account' }}
          </label>
          @if (hireForm.withLogin) {
            <div class="form-grid">
              <label class="field">
                <span class="label">{{ 'بريد الدخول' | t: 'Sign-in email' }}</span>
                <input class="input ltr" type="email" name="loginEmail" required [(ngModel)]="hireForm.email" />
              </label>
              <label class="field">
                <span class="label">{{ 'كلمة مرور مؤقتة' | t: 'Temporary password' }}</span>
                <input class="input ltr" type="text" name="loginPw" minlength="10" required autocomplete="off" [(ngModel)]="hireForm.password" />
                <span class="hint">{{ '10 أحرف على الأقل. أعطها للموظف واطلب منه تغييرها.' | t: 'At least 10 characters. Give it to the employee and ask them to change it.' }}</span>
              </label>
            </div>
          }
          @if (hireError()) {
            <div class="alert danger" role="alert">{{ hireError() }}</div>
          }
          <div class="form-actions">
            <button class="btn primary" type="submit" [class.busy]="busy() === 'hire'">{{ 'عيّنه وافتح قائمة التعيين' | t: 'Hire and open the checklist' }}</button>
            <button class="btn" type="button" (click)="hireDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          </div>
        </form>
      </dialog>
    } @else {
      <div class="page"><div class="skeleton" style="height: 64px"></div><div class="skeleton" style="height: 320px"></div></div>
    }
  `,
  styles: `
    .head { align-items: center; gap: 14px; }
    .head .h1 { margin: 2px 0; }
    .stepper { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
    .stepper li { display: flex; align-items: center; gap: 6px; padding: 6px 12px 6px 6px; border-radius: var(--radius-full); background: var(--surface-sunken); color: var(--ink-muted); transition: background-color var(--dur) var(--ease-out), color var(--dur) var(--ease-out); }
    :host-context([dir='rtl']) .stepper li { padding: 6px 6px 6px 12px; }
    .stepper li.done { background: var(--success-soft); color: var(--success); }
    .stepper li.current { background: var(--primary); color: var(--on-primary); }
    .dot { width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; background: color-mix(in srgb, currentColor 18%, transparent); }
    .step-btn { border: 0; background: none; color: inherit; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; padding: 0; }
    .step-btn:disabled { cursor: default; }
    .col { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
    .stars { color: var(--rating); font-weight: 700; }
    .iv { border-bottom: 1px solid var(--line); padding-bottom: 10px; }
    .iv-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .quote { margin: 6px 0 0; font-size: 14px; color: var(--ink-muted); }
    .mini { display: flex; flex-direction: column; gap: 10px; padding-top: 8px; }
    .rating { display: flex; gap: 2px; }
    .rating button { border: 0; background: none; font-size: 22px; line-height: 1; color: var(--line-strong); cursor: pointer; padding: 2px; transition: transform var(--dur-fast) var(--ease-out), color var(--dur-fast); }
    .rating button.on { color: var(--rating); }
    .rating button:hover { transform: scale(1.2); }
    .note-form { display: flex; gap: 8px; }
    .timeline { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .timeline li { display: flex; flex-direction: column; padding-inline-start: 14px; border-inline-start: 2px solid var(--line); animation: rise-in var(--dur) var(--ease-out) both; }
    .what { font-size: 14px; font-weight: 600; }
    .note { font-size: 14px; }
    .erase { align-self: flex-start; }
    .offer form { display: flex; flex-direction: column; gap: 14px; }
    .est { background: var(--surface-page); border-radius: var(--radius-md); padding: 4px 14px; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(640px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    .dialog form { display: flex; flex-direction: column; gap: 16px; }
  `,
})
export class CandidatePage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly stage = STAGE;
  protected readonly steps = PIPELINE;
  protected readonly contract = CONTRACT;
  protected readonly contractTypes = Object.keys(CONTRACT) as ContractType[];
  protected readonly offerStatus = OFFER_STATUS;
  protected readonly error = signal<string | null>(null);
  protected readonly hireError = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly estimate = signal<PayEstimate | null>(null);
  private readonly hireDialog = viewChild<ElementRef<HTMLDialogElement>>('hireDialog');

  protected readonly detail = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<CandidateDetail>(`/recruiting/candidates/${params}`) });
  protected readonly c = computed(() => this.detail.value() ?? null);
  protected readonly departments = resource({ loader: () => this.api.get<Department[]>('/company/departments') });
  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });

  protected readonly stepIndex = computed(() => {
    const s = this.c()?.stage;
    return s ? PIPELINE.indexOf(s) : -1;
  });
  protected readonly interviews = computed(() => (this.c()?.events ?? []).filter((e) => e.kind === 'interview'));
  protected readonly activity = computed(() => (this.c()?.events ?? []).filter((e) => e.kind !== 'interview'));
  protected readonly locked = computed(() => {
    const s = this.c()?.offer?.status;
    return s === 'sent' || s === 'accepted' || this.c()?.stage === 'hired';
  });

  protected offer: OfferForm = this.blankOffer();
  protected iv = { title: '', at: '', rating: null as number | null, note: '' };
  protected note = '';
  protected hireForm = { code: '', nationalId: '', departmentId: null as string | null, managerId: null as string | null, hireDate: '', withLogin: true, email: '', password: '' };
  private estimateTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Fill the offer form from the saved offer (or the job title) whenever the candidate loads.
    effect(() => {
      const c = this.c();
      if (!c) return;
      const o = c.offer;
      this.offer = o
        ? {
            jobTitle: o.jobTitle,
            contractType: o.contractType,
            startDate: o.startDate,
            probationMonths: o.probationMonths,
            basicSalary: o.basicSalary,
            allowances: o.allowances,
            termMonths: o.termMonths ?? null,
            expiresOn: o.expiresOn ?? '',
          }
        : { ...this.blankOffer(), jobTitle: c.jobTitle };
      this.estimate.set(o?.estimate ?? null);
      if (!o) this.recalc();
    });
  }

  private blankOffer(): OfferForm {
    return { jobTitle: '', contractType: 'open_ended', startDate: '', probationMonths: 3, basicSalary: null, allowances: null, termMonths: null, expiresOn: '' };
  }

  protected sourceLabel(): string {
    const s = this.c()?.source;
    return s ? this.i18n.t(`المصدر: ${SOURCE[s][0]}`, `Source: ${SOURCE[s][1]}`) : '';
  }

  protected eventText(e: CandidateEvent): string {
    if (e.kind === 'stage' && e.title && e.title in STAGE) {
      const s = STAGE[e.title as Stage];
      return this.i18n.t(`انتقل إلى مرحلة: ${s[0]}`, `Moved to: ${s[1]}`);
    }
    if (e.kind === 'offer') {
      const s = OFFER_STATUS[e.title as OfferStatus];
      return s ? this.i18n.t(`عرض العمل: ${s[0]}`, `Offer: ${s[1]}`) : this.i18n.t('تم تعديل عرض العمل', 'Offer updated');
    }
    return e.kind === 'note' ? this.i18n.t('ملاحظة', 'Note') : (e.title ?? '');
  }

  /** Live net estimate while typing the salary (debounced). */
  protected recalc(): void {
    clearTimeout(this.estimateTimer);
    const basic = Number(this.offer.basicSalary);
    if (!basic || basic < 0) {
      this.estimate.set(null);
      return;
    }
    this.estimateTimer = setTimeout(async () => {
      try {
        this.estimate.set(
          await this.api.post<PayEstimate>('/recruiting/estimate', {
            basicSalary: basic,
            allowances: Number(this.offer.allowances) || 0,
            ...(this.offer.startDate ? { date: this.offer.startDate } : {}),
          }),
        );
      } catch {
        /* keep the last estimate */
      }
    }, 300);
  }

  protected async move(stage: Stage): Promise<void> {
    if (stage === 'hired') return;
    await this.run(stage, () => this.api.post(`/recruiting/candidates/${this.id()}/stage`, { stage }));
  }

  protected async addInterview(): Promise<void> {
    const v = this.iv;
    if (!v.title.trim() && !v.rating && !v.at) return;
    await this.run('iv', () =>
      this.api.post(`/recruiting/candidates/${this.id()}/events`, {
        kind: 'interview',
        ...(v.title.trim() ? { title: v.title.trim() } : {}),
        ...(v.note.trim() ? { note: v.note.trim() } : {}),
        ...(v.rating ? { rating: v.rating } : {}),
        ...(v.at ? { scheduledAt: new Date(v.at).toISOString() } : {}),
      }),
    );
    this.iv = { title: '', at: '', rating: null, note: '' };
  }

  protected async addNote(): Promise<void> {
    const text = this.note.trim();
    if (!text) return;
    await this.run('note', () => this.api.post(`/recruiting/candidates/${this.id()}/events`, { kind: 'note', note: text }));
    this.note = '';
  }

  protected async saveOffer(status: OfferStatus): Promise<void> {
    const o = this.offer;
    if (!o.jobTitle.trim() || !o.startDate || !o.basicSalary) {
      this.error.set(this.i18n.t('اكتب المسمى وتاريخ البدء والأجر الأساسي.', 'Enter the title, start date and basic salary.'));
      return;
    }
    await this.run(status, () =>
      this.api.put(`/recruiting/candidates/${this.id()}/offer`, {
        jobTitle: o.jobTitle.trim(),
        contractType: o.contractType,
        startDate: o.startDate,
        probationMonths: Number(o.probationMonths) || 0,
        basicSalary: Number(o.basicSalary),
        allowances: Number(o.allowances) || 0,
        ...(o.contractType === 'fixed_term' && o.termMonths ? { termMonths: Number(o.termMonths) } : {}),
        ...(o.expiresOn ? { expiresOn: o.expiresOn } : {}),
        status,
      }),
    );
  }

  protected openHire(): void {
    const c = this.c();
    if (!c) return;
    this.hireForm = {
      code: '',
      nationalId: '',
      departmentId: null,
      managerId: null,
      hireDate: c.offer?.startDate ?? '',
      withLogin: !!c.email,
      email: c.email ?? '',
      password: '',
    };
    this.hireError.set(null);
    this.hireDialog()?.nativeElement.showModal();
  }

  protected async hire(): Promise<void> {
    const f = this.hireForm;
    this.busy.set('hire');
    this.hireError.set(null);
    try {
      const r = await this.api.post<{ employeeId: string }>(`/recruiting/candidates/${this.id()}/hire`, {
        code: f.code.trim(),
        ...(f.nationalId.trim() ? { nationalId: f.nationalId.trim() } : {}),
        ...(f.departmentId ? { departmentId: f.departmentId } : {}),
        ...(f.managerId ? { managerId: f.managerId } : {}),
        ...(f.hireDate ? { hireDate: f.hireDate } : {}),
        ...(f.withLogin ? { login: { email: f.email.trim(), password: f.password } } : {}),
      });
      this.hireDialog()?.nativeElement.close();
      void this.router.navigate(['/app/employees', r.employeeId, 'onboarding']);
    } catch (err) {
      this.hireError.set(errorMessage(err));
    } finally {
      this.busy.set(null);
    }
  }

  protected async openCv(): Promise<void> {
    try {
      await this.api.open(`/recruiting/candidates/${this.id()}/cv`);
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  protected async erase(): Promise<void> {
    const ok = confirm(
      this.i18n.t('ستُحذف كل بيانات المتقدم وسيرته الذاتية نهائيًا. هل أنت متأكد؟', 'All of this applicant’s data and CV will be deleted for good. Are you sure?'),
    );
    if (!ok) return;
    const jobId = this.c()?.jobId;
    await this.run('erase', () => this.api.delete(`/recruiting/candidates/${this.id()}`), false);
    if (!this.error()) void this.router.navigate(['/app/hiring/jobs', jobId]);
  }

  private async run(key: string, fn: () => Promise<unknown>, reload = true): Promise<void> {
    this.busy.set(key);
    this.error.set(null);
    try {
      await fn();
      if (reload) this.detail.reload();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(null);
    }
  }
}
