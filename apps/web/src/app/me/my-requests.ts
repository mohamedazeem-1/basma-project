import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { ASSET_CATEGORY, HR_REQUEST_TYPE } from '../core/labels';
import type { AssetHolding, HrRequest, HrRequestType } from '../core/models';
import { htmlPdf } from '../core/pdf';
import { DOC_KIND, type DocumentKind, type EmployeeDocument } from '../employees/employee-documents';
import { PdfButton } from '../shared/pdf-button';

const TABS = ['letters', 'documents', 'assets', 'resign'] as const;
type Tab = (typeof TABS)[number];
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

interface Resignation {
  id: string;
  lastDay: string;
  note: string | null;
  status: 'pending' | 'accepted' | 'withdrawn';
  createdAt: string;
}

function cairoDay(offset = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + offset * 86_400_000));
}

/**
 * What an employee does for themself with HR: ask for a letter, hand in documents, confirm
 * received assets, resign. Notifications open the right tab with ?tab=….
 */
@Component({
  selector: 'app-my-requests',
  imports: [FormsModule, TPipe, DatePipe, PdfButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'طلباتي ومستنداتي' | t: 'My requests and documents' }}</h1>
          <span class="caption">{{ 'كل ما بينك وبين الموارد البشرية' | t: 'Everything between you and HR' }}</span>
        </div>
      </header>

      <nav class="tabs" role="tablist">
        <button role="tab" type="button" [attr.aria-selected]="current() === 'letters'" (click)="go('letters')">{{ 'الخطابات والطلبات' | t: 'Letters and requests' }}</button>
        <button role="tab" type="button" [attr.aria-selected]="current() === 'documents'" (click)="go('documents')">{{ 'مستنداتي' | t: 'My documents' }}</button>
        <button role="tab" type="button" [attr.aria-selected]="current() === 'assets'" (click)="go('assets')">
          {{ 'عهدتي' | t: 'My assets' }} @if (unconfirmed(); as n) { <span class="badge warning">{{ n }}</span> }
        </button>
        <button role="tab" type="button" [attr.aria-selected]="current() === 'resign'" (click)="go('resign')">{{ 'الاستقالة' | t: 'Resignation' }}</button>
      </nav>

      @if (message(); as m) { <div class="alert" [class.success]="m.ok" [class.danger]="!m.ok" [attr.role]="m.ok ? 'status' : 'alert'">{{ m.text }}</div> }
      @if (loadError(); as e) { <div class="alert danger" role="alert">{{ e }}</div> }

      @switch (current()) {
        @case ('letters') {
          <section class="card">
            <h2 class="h3">{{ 'طلب جديد' | t: 'New request' }}</h2>
            <form (ngSubmit)="sendRequest()" #f="ngForm">
              <div class="form-grid">
                <label class="field"><span class="label">{{ 'ماذا تحتاج؟' | t: 'What do you need?' }}</span>
                  <select class="input" name="type" [(ngModel)]="request.type">@for (k of requestTypes; track k) { <option [value]="k">{{ requestLabel(k) }}</option> }</select>
                </label>
                @if (request.type !== 'other') {
                  <label class="field"><span class="label">{{ 'اللغة' | t: 'Language' }}</span>
                    <select class="input" name="language" [(ngModel)]="request.language"><option value="ar">عربي</option><option value="en">English</option></select>
                  </label>
                  <label class="field"><span class="label">{{ 'موجّه لـ (اختياري)' | t: 'Addressed to (optional)' }}</span>
                    <input class="input" name="to" maxlength="200" [(ngModel)]="request.addressedTo" [placeholder]="'مثلًا: بنك مصر' | t: 'e.g. the embassy'" />
                  </label>
                }
              </div>
              <label class="field"><span class="label">{{ request.type === 'other' ? ('اكتب طلبك' | t: 'Your request') : ('تفاصيل (اختياري)' | t: 'Details (optional)') }}</span>
                <textarea class="input" name="details" rows="3" maxlength="1000" [required]="request.type === 'other'" [(ngModel)]="request.details"></textarea>
              </label>
              <div><button class="btn primary" type="submit" [class.busy]="busy()" [disabled]="busy() || f.invalid">{{ 'إرسال الطلب' | t: 'Send request' }}</button></div>
            </form>
          </section>
          <section class="card">
            <h2 class="h3">{{ 'طلباتي' | t: 'My requests' }}</h2>
            <ul class="rows">
              @for (r of requests(); track r.id) {
                <li>
                  <div class="what">
                    <strong>{{ requestLabel(r.type) }}</strong>
                    <span class="caption">{{ r.createdAt | d: 'date' }}@if (r.addressedTo) { · {{ r.addressedTo }} }@if (r.details) { · {{ r.details }} }</span>
                    @if (r.decisionNote) { <span class="caption">{{ 'رد الموارد البشرية' | t: 'HR says' }}: {{ r.decisionNote }}</span> }
                  </div>
                  @switch (r.status) {
                    @case ('pending') {
                      <span class="badge warning">{{ 'قيد الانتظار' | t: 'Waiting' }}</span>
                      <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="cancelRequest(r)">{{ 'إلغاء الطلب' | t: 'Cancel request' }}</button>
                    }
                    @case ('done') { <span class="badge success">{{ 'جاهز' | t: 'Ready' }}</span> }
                    @case ('rejected') { <span class="badge danger">{{ 'مرفوض' | t: 'Declined' }}</span> }
                    @default { <span class="badge">{{ 'ملغي' | t: 'Cancelled' }}</span> }
                  }
                  @if (r.status === 'done' && r.hasLetter) {
                    <button class="btn sm" type="button" (click)="openLetter(r)">{{ 'طباعة' | t: 'Print' }}</button>
                    <app-pdf-button [small]="true" [make]="letterPdf" [of]="r" />
                  }
                </li>
              } @empty { <li class="empty">{{ requestList.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لم تطلب شيئًا بعد' | t: 'No requests yet') }}</li> }
            </ul>
          </section>
        }

        @case ('documents') {
          <section class="card">
            <h2 class="h3">{{ 'ارفع مستند' | t: 'Upload a document' }}</h2>
            <form class="upload" (ngSubmit)="upload(file)">
              <label class="field"><span class="label">{{ 'نوع المستند' | t: 'Document type' }}</span>
                <select class="input" name="kind" [(ngModel)]="kind">@for (k of kinds; track k) { <option [value]="k">{{ docLabel(k) }}</option> }</select>
              </label>
              <label class="field"><span class="label">{{ 'الملف' | t: 'File' }}</span>
                <input #file class="input" type="file" accept="application/pdf,image/jpeg,image/png" />
              </label>
              <button class="btn primary" type="submit" [class.busy]="busy()" [disabled]="busy()">{{ 'رفع' | t: 'Upload' }}</button>
            </form>
            <span class="caption">{{ 'PDF أو JPG أو PNG، حتى 8 ميجابايت. الموارد البشرية فقط ترى مستنداتك.' | t: 'PDF, JPG or PNG, up to 8 MB. Only HR sees your documents.' }}</span>
          </section>
          <section class="card">
            <h2 class="h3">{{ 'ملفي' | t: 'My file' }}</h2>
            <ul class="rows">
              @for (d of documents(); track d.id) {
                <li>
                  <div class="what">
                    <strong>{{ docLabel(d.kind) }}</strong>
                    <span class="caption"><bdi>{{ d.fileName }}</bdi> · {{ d.createdAt | d: 'date' }}</span>
                    @if (d.status === 'rejected' && d.reviewNote) { <span class="caption bad">{{ d.reviewNote }}</span> }
                  </div>
                  @switch (d.status) {
                    @case ('approved') { <span class="badge success">{{ 'تم القبول' | t: 'Accepted' }}</span> }
                    @case ('rejected') { <span class="badge danger">{{ 'يحتاج إلى إعادة رفع' | t: 'Upload it again' }}</span> }
                    @default { <span class="badge warning">{{ 'بانتظار المراجعة' | t: 'In review' }}</span> }
                  }
                  <button class="btn sm" type="button" (click)="openDocument(d)">{{ 'افتح' | t: 'Open' }}</button>
                  @if (d.status === 'pending') { <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="removeDocument(d)">{{ 'حذف' | t: 'Remove' }}</button> }
                </li>
              } @empty { <li class="empty">{{ documentList.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لم ترفع مستندات بعد' | t: 'No documents yet') }}</li> }
            </ul>
          </section>
        }

        @case ('assets') {
          <section class="card">
            <h2 class="h3">{{ 'العُهد التي معك' | t: 'What you are holding' }}</h2>
            <ul class="rows">
              @for (h of held(); track h.assignmentId) {
                <li>
                  <div class="what">
                    <strong>{{ h.assetName }}</strong>
                    <span class="caption">{{ category(h) }}@if (h.serial) { · <bdi>{{ h.serial }}</bdi> } · {{ 'من' | t: 'since' }} {{ h.assignedOn | d: 'date' }}</span>
                    @if (h.conditionOut) { <span class="caption">{{ 'الحالة وقت التسليم' | t: 'Condition at hand-over' }}: {{ h.conditionOut }}</span> }
                    @if (!h.acknowledgedAt) {
                      <span class="caption">{{ 'بالتأكيد تُقر بأنك استلمت هذه العهدة بالحالة المكتوبة، وستحافظ عليها وتعيدها عندما تطلبها الشركة أو عند ترك العمل.' | t: 'By confirming, you acknowledge receiving this item in the stated condition, and agree to look after it and return it when asked or when you leave.' }}</span>
                    }
                  </div>
                  @if (h.acknowledgedAt) { <span class="badge success">{{ 'أكّدت الاستلام' | t: 'Confirmed' }}</span> }
                  @else { <button class="btn primary sm" type="button" [disabled]="busy()" (click)="acknowledge(h)">{{ 'أؤكد أنني استلمتها' | t: 'I confirm I received it' }}</button> }
                </li>
              } @empty { <li class="empty">{{ assetList.isLoading() ? ('جارٍ التحميل…' | t: 'Loading…') : ('لا توجد عهدة معك حاليًا' | t: 'You are not holding any company assets') }}</li> }
            </ul>
          </section>
          @if (returned().length) {
            <section class="card">
              <h2 class="h3">{{ 'أُعيدت من قبل' | t: 'Returned' }}</h2>
              <ul class="rows">
                @for (h of returned(); track h.assignmentId) {
                  <li><div class="what"><strong>{{ h.assetName }}</strong><span class="caption">{{ h.assignedOn | d: 'date' }} – {{ h.returnedOn | d: 'date' }}</span></div></li>
                }
              </ul>
            </section>
          }
        }

        @case ('resign') {
          <section class="card">
            @if (resignation(); as r) {
              <h2 class="h3">{{ r.status === 'pending' ? ('وصلت استقالتك وهي بانتظار الموارد البشرية' | t: 'Your resignation is with HR') : ('تم قبول استقالتك' | t: 'Your resignation was accepted') }}</h2>
              <div class="kv">
                <div><span>{{ 'آخر يوم' | t: 'Last day' }}</span><span>{{ r.lastDay | d: 'long' }}</span></div>
                <div><span>{{ 'مقدّمة' | t: 'Sent' }}</span><span>{{ r.createdAt | d: 'date' }}</span></div>
                @if (r.note) { <div><span>{{ 'ملاحظتك' | t: 'Your note' }}</span><span>{{ r.note }}</span></div> }
              </div>
              @if (r.status === 'pending') {
                <div><button class="btn" type="button" [disabled]="busy()" (click)="withdraw(r)">{{ 'اسحب الاستقالة' | t: 'Withdraw it' }}</button></div>
              } @else {
                <span class="caption">{{ 'ستتواصل معك الموارد البشرية بخصوص المستحقات وتسليم العهدة.' | t: 'HR will contact you about your final pay and returning equipment.' }}</span>
              }
            } @else if (resignationData.hasValue()) {
              <h2 class="h3">{{ 'تقديم استقالة' | t: 'Hand in a resignation' }}</h2>
              <span class="caption">{{ 'ستصل إلى مديرك والموارد البشرية، ويمكنك سحبها ما دامت لم تُقبل بعد.' | t: 'It goes to your manager and HR. You can withdraw it until it is accepted.' }}</span>
              <form (ngSubmit)="resign()" #g="ngForm">
                <div class="form-grid">
                  <label class="field"><span class="label">{{ 'آخر يوم عمل' | t: 'Last working day' }}</span>
                    <input class="input" type="date" name="lastDay" required [min]="today" [(ngModel)]="leaving.lastDay" />
                  </label>
                  <label class="field"><span class="label">{{ 'السبب (اختياري)' | t: 'Reason (optional)' }}</span>
                    <select class="input" name="reason" [(ngModel)]="leaving.reason">
                      <option value="">—</option>
                      <option value="better_offer">{{ 'فرصة أفضل' | t: 'Better offer' }}</option>
                      <option value="personal">{{ 'ظروف شخصية' | t: 'Personal' }}</option>
                      <option value="travel_study">{{ 'سفر أو دراسة' | t: 'Travel or study' }}</option>
                      <option value="other">{{ 'سبب آخر' | t: 'Other' }}</option>
                    </select>
                  </label>
                </div>
                <label class="field"><span class="label">{{ 'ملاحظة (اختياري)' | t: 'Note (optional)' }}</span>
                  <textarea class="input" name="note" rows="3" maxlength="1000" [(ngModel)]="leaving.note"></textarea>
                </label>
                <div><button class="btn ghost-danger" type="submit" [disabled]="busy() || g.invalid">{{ 'قدّم الاستقالة' | t: 'Send resignation' }}</button></div>
              </form>
            }
          </section>
        }
      }
    </div>
  `,
  styles: `
    form { display: flex; flex-direction: column; gap: 14px; }
    .upload { flex-direction: row; flex-wrap: wrap; align-items: flex-end; }
    .upload .field { flex: 1 1 220px; min-width: 0; }
    .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .rows li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 0; border-top: 1px solid var(--line); }
    .rows li:first-child { border-top: 0; }
    .what { display: flex; flex-direction: column; gap: 2px; flex: 1 1 240px; min-width: 0; overflow-wrap: anywhere; }
    .bad { color: var(--danger-text, var(--danger)); }
  `,
})
export class MyRequests {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);

  /** From ?tab=… */
  readonly tab = input<string>();
  protected readonly current = computed<Tab>(() => TABS.find((t) => t === this.tab()) ?? 'letters');

  protected readonly requestList = resource({ loader: () => this.api.get<HrRequest[]>('/requests/me') });
  protected readonly documentList = resource({ loader: () => this.api.get<EmployeeDocument[]>('/documents/me') });
  protected readonly assetList = resource({ loader: () => this.api.get<AssetHolding[]>('/assets/me') });
  protected readonly resignationData = resource({ loader: () => this.api.get<{ resignation: Resignation | null }>('/resignations/me') });

  protected readonly requests = computed(() => (this.requestList.hasValue() ? this.requestList.value() : []));
  protected readonly documents = computed(() => (this.documentList.hasValue() ? this.documentList.value() : []));
  private readonly assets = computed(() => (this.assetList.hasValue() ? this.assetList.value() : []));
  protected readonly held = computed(() => this.assets().filter((h) => !h.returnedOn));
  protected readonly returned = computed(() => this.assets().filter((h) => h.returnedOn));
  protected readonly unconfirmed = computed(() => this.held().filter((h) => !h.acknowledgedAt).length);
  protected readonly resignation = computed(() => {
    const r = this.resignationData.hasValue() ? this.resignationData.value().resignation : null;
    return r && r.status !== 'withdrawn' ? r : null;
  });
  protected readonly loadError = computed(() => {
    const e = { letters: this.requestList, documents: this.documentList, assets: this.assetList, resign: this.resignationData }[this.current()].error();
    return e ? errorMessage(e) : null;
  });

  protected readonly busy = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);
  protected readonly today = cairoDay();

  /** An experience certificate comes from HR after leaving, so it is not offered here. */
  protected readonly requestTypes: HrRequestType[] = ['salary_certificate', 'employment_letter', 'other'];
  protected request = this.blankRequest();
  protected readonly kinds = (Object.keys(DOC_KIND) as DocumentKind[]).filter((k) => k !== 'contract');
  protected kind: DocumentKind = 'national_id';
  protected leaving = { lastDay: cairoDay(30), reason: '', note: '' };

  private blankRequest() {
    return { type: 'salary_certificate' as HrRequestType, language: 'ar' as 'ar' | 'en', addressedTo: '', details: '' };
  }

  protected go(tab: Tab): void {
    this.message.set(null);
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }

  protected requestLabel(k: HrRequestType): string {
    return this.i18n.t(...HR_REQUEST_TYPE[k]);
  }
  protected docLabel(k: DocumentKind): string {
    return this.i18n.t(...DOC_KIND[k]);
  }
  protected category(h: AssetHolding): string {
    return this.i18n.t(...ASSET_CATEGORY[h.category]);
  }

  protected sendRequest(): Promise<void> {
    const r = this.request;
    return this.act(
      async () => {
        await this.api.post('/requests', {
          type: r.type,
          ...(r.type !== 'other' ? { language: r.language } : {}),
          ...(r.type !== 'other' && r.addressedTo.trim() ? { addressedTo: r.addressedTo.trim() } : {}),
          ...(r.details.trim() ? { details: r.details.trim() } : {}),
        });
        this.request = this.blankRequest();
        this.requestList.reload();
      },
      ['وصل الطلب إلى الموارد البشرية. سيصلك إشعار عندما يجهز.', 'Sent to HR. You will get a notification when it is ready.'],
    );
  }

  protected cancelRequest(r: HrRequest): Promise<void> {
    return this.act(async () => {
      await this.api.post(`/requests/${r.id}/cancel`);
      this.requestList.reload();
    });
  }

  protected openLetter(r: HrRequest): Promise<void> {
    return this.act(() => this.api.open(`/requests/${r.id}/letter`));
  }

  protected readonly letterPdf = async (r: HrRequest): Promise<void> => htmlPdf(await this.api.text(`/requests/${r.id}/letter`), `${this.requestLabel(r.type)} ${r.employeeName}`);

  protected async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return this.message.set({ ok: false, text: this.i18n.t('اختر ملف PDF أو صورة.', 'Choose a PDF or an image.') });
    if (file.size > MAX_UPLOAD_BYTES) return this.message.set({ ok: false, text: this.i18n.t('الملف أكبر من 8 ميجابايت.', 'The file is larger than 8 MB.') });
    const form = new FormData();
    form.append('kind', this.kind);
    form.append('file', file, file.name);
    await this.act(
      async () => {
        await this.api.post('/documents/me', form);
        input.value = '';
        this.documentList.reload();
      },
      ['تم الرفع. ستراجعه الموارد البشرية.', 'Uploaded. HR will review it.'],
    );
  }

  protected openDocument(d: EmployeeDocument): Promise<void> {
    return this.act(() => this.api.open(`/documents/${d.id}/file`));
  }

  protected removeDocument(d: EmployeeDocument): Promise<void> | void {
    if (!confirm(this.i18n.t(`حذف «${this.docLabel(d.kind)}»؟`, `Remove "${this.docLabel(d.kind)}"?`))) return;
    return this.act(async () => {
      await this.api.delete(`/documents/${d.id}`);
      this.documentList.reload();
    });
  }

  protected acknowledge(h: AssetHolding): Promise<void> {
    return this.act(
      async () => {
        await this.api.post(`/assets/assignments/${h.assignmentId}/acknowledge`);
        this.assetList.reload();
      },
      ['تم تسجيل استلامك لها.', 'Receipt confirmed.'],
    );
  }

  protected resign(): Promise<void> | void {
    const l = this.leaving;
    if (!confirm(this.i18n.t(`تقديم الاستقالة؟ آخر يوم: ${l.lastDay}`, `Send your resignation? Last day: ${l.lastDay}`))) return;
    return this.act(
      async () => {
        await this.api.post('/resignations', { lastDay: l.lastDay, ...(l.reason ? { reason: l.reason } : {}), ...(l.note.trim() ? { note: l.note.trim() } : {}) });
        this.resignationData.reload();
      },
      ['وصلت الاستقالة إلى مديرك والموارد البشرية.', 'Your manager and HR have your resignation.'],
    );
  }

  protected withdraw(r: Resignation): Promise<void> | void {
    if (!confirm(this.i18n.t('سحب الاستقالة؟ سيعلم مديرك والموارد البشرية.', 'Withdraw your resignation? Your manager and HR will be told.'))) return;
    return this.act(
      async () => {
        await this.api.post(`/resignations/${r.id}/withdraw`);
        this.resignationData.reload();
      },
      ['تم سحب الاستقالة.', 'Your resignation was withdrawn.'],
    );
  }

  private async act(fn: () => Promise<unknown>, done?: [string, string]): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await fn();
      if (done) this.message.set({ ok: true, text: this.i18n.t(...done) });
    } catch (err) {
      this.message.set({ ok: false, text: errorMessage(err) });
    } finally {
      this.busy.set(false);
    }
  }
}
