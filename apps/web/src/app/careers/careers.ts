import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { I18n, TPipe, type Lang } from '../core/i18n';
import { CONTRACT } from '../core/labels';
import type { CareersJob, CareersPage } from '../core/models';
import { Logo } from '../shared/icon';

const MAX_CV = 5 * 1024 * 1024;

/** Screen 06-website/07-careers: the company's public jobs page. No sign-in. */
@Component({
  selector: 'app-careers',
  imports: [FormsModule, TPipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="careers">
      <header class="top">
        <div class="brand">
          <span class="mark">{{ initial() }}</span>
          <span class="cname">{{ companyName() }}</span>
        </div>
        <nav>
          <span class="here">{{ 'الوظائف المتاحة' | t: 'Open jobs' }}</span>
          <button class="lang" type="button" (click)="toggleLang()">{{ i18n.lang() === 'ar' ? 'English' : 'العربية' }}</button>
        </nav>
      </header>

      @if (page.error()) {
        <main class="wrap">
          <section class="hero"><h1>{{ 'هذه الصفحة غير موجودة' | t: 'This page does not exist' }}</h1>
          <p>{{ 'تأكد من الرابط أو تواصل مع الشركة.' | t: 'Check the link or ask the company.' }}</p></section>
        </main>
      } @else if (page.value(); as p) {
        <main class="wrap">
          <section class="hero">
            <h1>{{ 'انضم إلينا' | t: 'Work with us' }}</h1>
            @if (about()) { <p>{{ about() }}</p> }
            <span class="count">{{ p.jobs.length }} {{ p.jobs.length === 1 ? ('وظيفة متاحة' | t: 'open job') : ('وظائف متاحة' | t: 'open jobs') }}</span>
          </section>

          @if (filters().length > 1) {
            <div class="chips" role="group" [attr.aria-label]="'فلتر' | t: 'Filter'">
              <button class="chip" [attr.aria-pressed]="filter() === null" (click)="filter.set(null)">{{ 'الكل' | t: 'All' }}</button>
              @for (f of filters(); track f) {
                <button class="chip" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">{{ f }}</button>
              }
            </div>
          }

          <div class="jobs">
            @for (j of shown(); track j.id; let i = $index) {
              <article class="job" [class.open]="openId() === j.id" [style.animation-delay.ms]="i * 60">
                <button class="job-head" type="button" [attr.aria-expanded]="openId() === j.id" (click)="toggle(j)">
                  <div>
                    <h2>{{ j.title }}</h2>
                    <span class="meta">{{ meta(j) }}</span>
                  </div>
                  <span class="cta">{{ openId() === j.id ? ('إغلاق' | t: 'Close') : ('التفاصيل والتقديم' | t: 'Details and apply') }}</span>
                </button>
                @if (openId() === j.id) {
                  <div class="body">
                    @if (j.description) { <p class="desc">{{ j.description }}</p> }
                    @if (j.requirements) { <p class="desc"><b>{{ 'المطلوب:' | t: 'Requirements:' }}</b> {{ j.requirements }}</p> }

                    @if (sentFor() === j.id) {
                      <div class="done" role="status">
                        <span class="tick">✓</span>
                        <div>
                          <b>{{ 'وصل طلبك' | t: 'Application received' }}</b>
                          <p>{{ 'شكرًا! سيراجع فريق التوظيف سيرتك الذاتية ويتواصل معك إذا كانت هناك خطوة تالية.' | t: 'Thank you! The hiring team will review your CV and contact you about next steps.' }}</p>
                        </div>
                      </div>
                    } @else {
                      <form (submit)="$event.preventDefault(); apply(j)">
                        <div class="grid">
                          <label class="field">
                            <span class="label">{{ 'الاسم بالكامل' | t: 'Full name' }}</span>
                            <input class="input" name="fullName" required minlength="2" maxlength="150" autocomplete="name" [(ngModel)]="form.fullName" />
                          </label>
                          <label class="field">
                            <span class="label">{{ 'رقم الموبايل' | t: 'Mobile number' }}</span>
                            <input class="input ltr" name="phone" required inputmode="tel" pattern="01[0125][0-9]{8}" placeholder="01xxxxxxxxx" autocomplete="tel" [(ngModel)]="form.phone" />
                          </label>
                          <label class="field">
                            <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
                            <input class="input ltr" type="email" name="email" required autocomplete="email" [(ngModel)]="form.email" />
                          </label>
                          <label class="field">
                            <span class="label">{{ 'سنوات الخبرة' | t: 'Years of experience' }}</span>
                            <input class="input" type="number" name="years" min="0" max="60" step="0.5" [(ngModel)]="form.years" />
                          </label>
                        </div>
                        <label class="file" [class.has]="!!cv()">
                          <input type="file" accept="application/pdf,.pdf" (change)="pickCv($event)" />
                          <span>{{ cv()?.name ?? ('السيرة الذاتية (PDF، 5 ميجابايت كحد أقصى)' | t: 'CV (PDF, up to 5 MB)') }}</span>
                        </label>
                        <label class="consent">
                          <input type="checkbox" name="consent" required [(ngModel)]="form.consent" />
                          <span>{{ 'أوافق على أن تحتفظ الشركة ببياناتي لغرض التوظيف فقط، ويمكنني طلب حذفها في أي وقت.' | t: 'I agree that the company keeps my data for hiring only, and I can ask for it to be deleted at any time.' }}</span>
                        </label>
                        @if (error()) {
                          <div class="err" role="alert">{{ error() }}</div>
                        }
                        <button class="submit" type="submit" [class.busy]="sending()" [disabled]="sending()">{{ 'قدّم على الوظيفة' | t: 'Apply for this job' }}</button>
                      </form>
                    }
                  </div>
                }
              </article>
            } @empty {
              <p class="none">{{ 'لا توجد وظائف متاحة حاليًا. عد إلينا قريبًا.' | t: 'No open jobs right now. Check back soon.' }}</p>
            }
          </div>
        </main>
      } @else {
        <main class="wrap"><div class="skeleton" style="height: 120px"></div><div class="skeleton" style="height: 80px"></div><div class="skeleton" style="height: 80px"></div></main>
      }

      <footer>
        <span>© {{ companyName() }}</span>
        <span class="powered"><app-logo [size]="18" /> {{ 'تعمل هذه الصفحة على بصمة' | t: 'This page runs on Basma' }}</span>
      </footer>
    </div>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--surface-page); }
    .careers { display: flex; flex-direction: column; min-height: 100vh; }
    .top { display: flex; justify-content: space-between; align-items: center; padding: 16px clamp(16px, 5vw, 64px); background: var(--surface-card); border-bottom: 1px solid var(--line); }
    .brand { display: flex; align-items: center; gap: 10px; }
    .mark { width: 36px; height: 36px; border-radius: 10px; background: var(--brand-navy); color: #2dd4bf; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; }
    .cname { font-weight: 700; font-size: 17px; }
    nav { display: flex; align-items: center; gap: 16px; font-size: 14px; }
    .here { font-weight: 600; }
    .lang { border: 1px solid var(--line-strong); background: none; color: var(--ink); border-radius: var(--radius-full); padding: 4px 12px; font: inherit; font-size: 13px; cursor: pointer; }
    .wrap { width: min(880px, 100%); margin: 0 auto; padding: 32px 16px 48px; display: flex; flex-direction: column; gap: 20px; flex: 1; }
    .hero { background: var(--brand-block); color: #fff; border-radius: var(--radius-lg); padding: clamp(24px, 4vw, 40px); display: flex; flex-direction: column; gap: 10px; animation: rise-in var(--dur-slow) var(--ease-out) both; position: relative; overflow: hidden; }
    .hero::after { content: ''; position: absolute; inset-inline-end: -60px; bottom: -80px; width: 220px; height: 220px; border-radius: 50%; border: 18px solid rgba(45, 212, 191, 0.18); }
    .hero h1 { font-size: clamp(26px, 4vw, 36px); line-height: 1.25; margin: 0; }
    .hero p { margin: 0; color: #c9d3e3; max-width: 60ch; }
    .count { align-self: flex-start; background: rgba(45, 212, 191, 0.16); color: #5eead4; border-radius: var(--radius-full); padding: 4px 12px; font-size: 13px; font-weight: 600; }
    .jobs { display: flex; flex-direction: column; gap: 12px; }
    .job { background: var(--surface-card); border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; animation: rise-in var(--dur-slow) var(--ease-out) both; transition: box-shadow var(--dur) var(--ease-out), border-color var(--dur); }
    .job:hover, .job.open { box-shadow: var(--shadow-card); }
    .job.open { border-color: var(--accent-text); }
    .job-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 18px 20px; border: 0; background: none; color: var(--ink); font: inherit; text-align: start; cursor: pointer; }
    .job-head h2 { margin: 0; font-size: 18px; }
    .meta { font-size: 13px; color: var(--ink-muted); }
    .cta { font-size: 14px; font-weight: 600; color: var(--accent-text); white-space: nowrap; }
    .body { padding: 0 20px 20px; display: flex; flex-direction: column; gap: 14px; animation: rise-in var(--dur) var(--ease-out) both; }
    .desc { margin: 0; white-space: pre-line; }
    form { display: flex; flex-direction: column; gap: 14px; border-top: 1px solid var(--line); padding-top: 16px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .file { display: flex; align-items: center; justify-content: center; min-height: 56px; border: 1.5px dashed var(--line-strong); border-radius: var(--radius-md); color: var(--ink-muted); font-size: 14px; cursor: pointer; position: relative; padding: 8px; text-align: center; transition: border-color var(--dur), background-color var(--dur); }
    .file:hover { border-color: var(--accent-text); }
    .file.has { border-style: solid; border-color: var(--success); color: var(--success); background: var(--success-soft); font-weight: 600; }
    .file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .consent { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: var(--ink-muted); }
    .consent input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--accent-text); flex-shrink: 0; }
    .err { color: var(--danger); background: var(--danger-soft); border-radius: var(--radius-md); padding: 10px 14px; font-size: 14px; }
    .submit { height: 48px; border: 0; border-radius: var(--radius-md); background: var(--brand-teal); color: var(--brand-navy); font: inherit; font-weight: 700; cursor: pointer; position: relative; transition: transform var(--dur-fast), box-shadow var(--dur-fast); }
    .submit:hover { box-shadow: 0 6px 18px color-mix(in srgb, var(--brand-teal) 35%, transparent); }
    .submit:active { transform: scale(0.98); }
    .done { display: flex; gap: 14px; align-items: flex-start; background: var(--success-soft); color: var(--success); border-radius: var(--radius-md); padding: 16px; animation: pop-in var(--dur) var(--ease-out); }
    .done p { margin: 4px 0 0; color: var(--ink); }
    .tick { width: 32px; height: 32px; border-radius: 50%; background: var(--success); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; flex-shrink: 0; animation: pop-in var(--dur-slow) var(--ease-out) 120ms both; }
    .none { text-align: center; color: var(--ink-muted); padding: 32px 0; }
    footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 18px clamp(16px, 5vw, 64px); font-size: 13px; color: var(--ink-muted); border-top: 1px solid var(--line); }
    .powered { display: inline-flex; align-items: center; gap: 6px; }
    @media (max-width: 560px) { .job-head { flex-direction: column; align-items: flex-start; } }
  `,
})
export class Careers {
  readonly slug = input.required<string>();
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly openId = signal<string | null>(null);
  protected readonly sentFor = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly cv = signal<File | null>(null);
  protected readonly filter = signal<string | null>(null);
  protected form = { fullName: '', phone: '', email: '', years: null as number | null, consent: false };

  protected readonly page = resource({ params: () => this.slug(), loader: ({ params }) => this.api.get<CareersPage>(`/careers/${encodeURIComponent(params)}`) });

  protected readonly companyName = computed(() => {
    const c = this.page.value()?.company;
    return (this.i18n.lang() === 'en' && c?.nameEn) || c?.name || '';
  });
  protected readonly initial = computed(() => this.companyName().trim().charAt(0));
  protected readonly about = computed(() => {
    const c = this.page.value()?.company;
    return (this.i18n.lang() === 'en' ? c?.aboutEn || c?.aboutAr : c?.aboutAr || c?.aboutEn) ?? '';
  });
  /** Filter chips: departments, plus "remote" when a job is remote. */
  protected readonly filters = computed(() => {
    const jobs = this.page.value()?.jobs ?? [];
    const set = new Set<string>();
    for (const j of jobs) {
      if (j.department) set.add(j.department);
      if (j.contractType === 'remote') set.add(this.i18n.t('عن بُعد', 'Remote'));
    }
    return [...set];
  });
  protected readonly shown = computed(() => {
    const f = this.filter();
    const remote = this.i18n.t('عن بُعد', 'Remote');
    return (this.page.value()?.jobs ?? []).filter((j) => !f || j.department === f || (f === remote && j.contractType === 'remote'));
  });

  protected meta(j: CareersJob): string {
    const parts = [j.department, j.location, this.i18n.t(CONTRACT[j.contractType][0], CONTRACT[j.contractType][1])];
    if (j.experienceMin !== null && j.experienceMax !== null) parts.push(this.i18n.t(`خبرة من ${j.experienceMin} إلى ${j.experienceMax} سنوات`, `${j.experienceMin}–${j.experienceMax} years`));
    else if (j.experienceMin !== null) parts.push(this.i18n.t(`خبرة ${j.experienceMin}+ سنوات`, `${j.experienceMin}+ years`));
    if (j.salaryMin != null || j.salaryMax != null) {
      const n = (v: number) => v.toLocaleString(this.i18n.lang() === 'ar' ? 'ar-EG' : 'en-EG');
      const range = j.salaryMin != null && j.salaryMax != null ? `${n(j.salaryMin)} – ${n(j.salaryMax)}` : n((j.salaryMin ?? j.salaryMax)!);
      parts.push(this.i18n.t(`الراتب ${range} جنيه`, `EGP ${range} a month`));
    }
    return parts.filter(Boolean).join(' · ');
  }

  protected toggleLang(): void {
    this.i18n.lang.set((this.i18n.lang() === 'ar' ? 'en' : 'ar') as Lang);
  }

  protected toggle(j: CareersJob): void {
    this.openId.set(this.openId() === j.id ? null : j.id);
    this.error.set(null);
  }

  protected pickCv(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0] ?? null;
    this.error.set(null);
    if (file && (file.size > MAX_CV || !/\.pdf$/i.test(file.name))) {
      this.error.set(this.i18n.t('يجب أن تكون السيرة الذاتية بصيغة PDF وألا تزيد على 5 ميجابايت.', 'The CV must be a PDF of 5 MB or less.'));
      this.cv.set(null);
      return;
    }
    this.cv.set(file);
  }

  protected async apply(j: CareersJob): Promise<void> {
    const f = this.form;
    const cv = this.cv();
    if (!cv) {
      this.error.set(this.i18n.t('ارفع السيرة الذاتية أولًا.', 'Attach your CV first.'));
      return;
    }
    if (!f.consent) {
      this.error.set(this.i18n.t('يجب الموافقة على الاحتفاظ بالبيانات حتى نتمكن من مراجعة طلبك.', 'Please agree to the data notice so we can review your application.'));
      return;
    }
    const body = new FormData();
    body.append('fullName', f.fullName.trim());
    body.append('phone', f.phone.trim());
    body.append('email', f.email.trim());
    body.append('consent', 'true');
    if (f.years !== null && `${f.years}` !== '') body.append('yearsExperience', String(f.years));
    body.append('cv', cv, cv.name);
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.api.post(`/careers/${encodeURIComponent(this.slug())}/jobs/${j.id}/apply`, body);
      this.sentFor.set(j.id);
      this.form = { fullName: '', phone: '', email: '', years: null, consent: false };
      this.cv.set(null);
    } catch (err) {
      this.error.set(
        err instanceof HttpErrorResponse && err.status === 429
          ? this.i18n.t('محاولات كثيرة متتالية. انتظر دقيقة ثم حاول مرة أخرى.', 'Too many attempts. Wait a minute and try again.')
          : errorMessage(err),
      );
    } finally {
      this.sending.set(false);
    }
  }
}
