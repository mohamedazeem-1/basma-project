import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import type { Cycle, Plan, PlansInfo } from '../core/billing';
import { I18n, TPipe, type Lang } from '../core/i18n';
import { Site } from '../core/site';
import { Icon, Logo, type IconName } from '../shared/icon';

interface Feature {
  icon: IconName;
  ar: [string, string];
  en: [string, string];
}

const FEATURES: Feature[] = [
  { icon: 'clock', ar: ['حضور بالموبايل', 'بصمة بالموقع أو بكود QR، والتأخير والإضافي بيتحسبوا لوحدهم.'], en: ['Mobile attendance', 'Clock in by location or QR code; lateness and overtime are worked out for you.'] },
  { icon: 'wallet', ar: ['رواتب مظبوطة', 'التأمينات وضريبة كسب العمل وصندوق الشهداء بأحدث الأرقام، وملف التحويل للبنك.'], en: ['Payroll done right', 'Social insurance, income tax and the martyrs fund at current rates, plus the bank file.'] },
  { icon: 'calendar', ar: ['إجازات من غير ورق', 'الموظف يطلب من التطبيق، والمدير يوافق بضغطة، والرصيد بيتحدث لوحده.'], en: ['Paperless leave', 'Employees ask in the app, managers approve in one tap, balances update themselves.'] },
  { icon: 'scale', ar: ['متوافق مع قانون العمل الجديد', 'قانون العمل 14 لسنة 2025: العقود، الإجازات، العلاوة السنوية ومكافأة نهاية الخدمة.'], en: ['Labour Law 14/2025 ready', 'Contracts, leave, the annual raise and end-of-service pay under the new law.'] },
  { icon: 'users', ar: ['تطبيق للموظف بالعامية', 'قسيمة المرتب، الطلبات، الإعلانات والإشعارات، بلغة الموظف.'], en: ['An employee app in plain Arabic', 'Payslips, requests, announcements and notifications, in the language people speak.'] },
  { icon: 'shield', ar: ['بياناتك في أمان', 'تشفير للبيانات الحساسة، صلاحيات لكل دور، وسجل لكل تعديل.'], en: ['Your data is safe', 'Sensitive data encrypted, permissions per role, and a log of every change.'] },
];

const FAQ: Array<{ ar: [string, string]; en: [string, string] }> = [
  { ar: ['محتاج كارت عشان أجرّب؟', 'لأ. التجربة 14 يوم على الباقة الاحترافية من غير أي بيانات دفع.'], en: ['Do I need a card to try it?', 'No. The 14-day Pro trial needs no payment details.'] },
  { ar: ['بتحسبوا الموظفين إزاي؟', 'بنحسب الموظفين النشطين بس وقت الفاتورة. اللي ساب الشغل مش بيتحسب.'], en: ['How are employees counted?', 'Only active employees on the invoice date. People who left are not counted.'] },
  { ar: ['أدفع إزاي؟', 'كارت (وبيتجدد لوحده)، محفظة موبايل، فوري، أو تحويل بنكي/إنستاباي للاشتراك السنوي. الدفع عن طريق Paymob.'], en: ['How do I pay?', 'Card (renews automatically), mobile wallet, Fawry, or bank transfer / InstaPay for annual plans. Payments go through Paymob.'] },
  { ar: ['لو مادفعتش، بياناتي هتتمسح؟', 'لأ. بعد 7 أيام سماح الحساب بيبقى للقراءة بس، وكل بياناتك موجودة لحد ما تدفع.'], en: ['If I miss a payment, is my data deleted?', 'No. After 7 days of grace the account becomes read-only; all your data stays until you pay.'] },
  { ar: ['في فاتورة ضريبية؟', 'أيوه، فاتورة بضريبة القيمة المضافة 14% مع كل دفعة، ومتسجلة في منظومة الفاتورة الإلكترونية.'], en: ['Do I get a tax invoice?', 'Yes, an invoice with 14% VAT for every payment, registered with the e-invoice system.'] },
];

/** While payments are not open yet (the launch period). */
const FREE_FAQ: typeof FAQ = [
  { ar: ['هدفع كام دلوقتي؟', 'ولا حاجة. بصمة مجاني بكل المميزات في فترة الإطلاق، ومن غير أي بيانات دفع.'], en: ['What do I pay now?', 'Nothing. Basma is free with every feature during the launch period, and needs no payment details.'] },
  { ar: ['ولما الاشتراكات تفتح؟', 'هيبقى معاك 14 يوم تجربة كاملة من يومها تختار فيهم باقة، ولحد 5 موظفين الباقة مجانية.'], en: ['And when subscriptions open?', 'You get a full 14-day trial from that day to choose a plan, and up to 5 employees stay free.'] },
  { ar: ['بياناتي هتفضل موجودة؟', 'أيوه. مش بنمسح بيانات حد بسبب الاشتراك، وتقدر تنزّل تقاريرك في أي وقت.'], en: ['Will my data stay?', 'Yes. We never delete data because of a subscription, and you can download your reports any time.'] },
];

/** The public site: what Basma is, transparent prices in EGP, and the free trial. */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, TPipe, Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <a routerLink="/" class="brand"><app-logo [size]="34" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
      <nav>
        <a href="#features">{{ 'المميزات' | t: 'Features' }}</a>
        <a href="#pricing">{{ 'الأسعار' | t: 'Pricing' }}</a>
        <a href="#faq">{{ 'أسئلة' | t: 'FAQ' }}</a>
      </nav>
      <div class="end">
        <button type="button" class="lang" (click)="toggleLang()">{{ i18n.lang() === 'ar' ? 'English' : 'العربية' }}</button>
        @if (signedIn()) {
          <a routerLink="/app" class="btn primary">{{ 'افتح بصمة' | t: 'Open Basma' }}</a>
        } @else {
          <a routerLink="/login" class="btn ghost">{{ 'دخول' | t: 'Sign in' }}</a>
          <a routerLink="/signup" class="btn primary">{{ 'جرّب مجانًا' | t: 'Try it free' }}</a>
        }
      </div>
    </header>

    <section class="hero">
      <div class="hero-text">
        <span class="pill">{{ 'متوافق مع قانون العمل 14 لسنة 2025' | t: 'Ready for Labour Law 14/2025' }}</span>
        <h1>{{ 'أسهل نظام حضور ورواتب للشركات المصرية' | t: 'The easiest attendance and payroll system for Egyptian companies' }}</h1>
        <p class="lead">
          {{ 'للشركات من 10 لـ 300 موظف: حضور بالموبايل، رواتب بالتأمينات والضرايب، إجازات وطلبات، وتطبيق موظف بالعامية المصرية. بسعر معلن بالجنيه.' | t: 'For companies of 10 to 300 people: mobile attendance, payroll with insurance and tax, leave and requests, and an employee app in Egyptian Arabic. Priced openly in EGP.' }}
        </p>
        <div class="cta">
          <a routerLink="/signup" class="btn primary lg">{{ site.free() ? i18n.t('ابدأ مجانًا', 'Start free') : i18n.t('ابدأ تجربة 14 يوم مجانًا', 'Start a free 14-day trial') }}</a>
          <a href="#pricing" class="btn lg">{{ 'شوف الأسعار' | t: 'See prices' }}</a>
        </div>
        <p class="fine">{{ 'من غير كارت · تلغي في أي وقت · بياناتك عندنا في أمان' | t: 'No card needed · cancel any time · your data stays safe' }}</p>
      </div>
      <div class="hero-card" aria-hidden="true">
        <div class="mock-row"><span class="dot ok"></span>{{ 'أحمد حضر 8:57 ص · المقر الرئيسي' | t: 'Ahmed clocked in 8:57 · Head office' }}</div>
        <div class="mock-row"><span class="dot warn"></span>{{ 'سارة طلبت إجازة اعتيادية يومين' | t: 'Sara asked for 2 days of annual leave' }}</div>
        <div class="mock-row"><span class="dot ok"></span>{{ 'رواتب نوفمبر جاهزة · 42 موظف' | t: 'November payroll ready · 42 people' }}</div>
        <div class="mock-total">
          <span>{{ 'صافي المرتبات' | t: 'Net pay' }}</span>
          <b>{{ i18n.lang() === 'ar' ? '384,250 ج.م' : 'EGP 384,250' }}</b>
        </div>
      </div>
    </section>

    <section id="features" class="section">
      <h2>{{ 'كل اللي الموارد البشرية محتاجاه، في مكان واحد' | t: 'Everything HR needs, in one place' }}</h2>
      <div class="features">
        @for (f of features; track f.icon) {
          <div class="feature">
            <span class="ficon"><app-icon [name]="f.icon" /></span>
            <h3>{{ i18n.lang() === 'ar' ? f.ar[0] : f.en[0] }}</h3>
            <p>{{ i18n.lang() === 'ar' ? f.ar[1] : f.en[1] }}</p>
          </div>
        }
      </div>
    </section>

    <section id="pricing" class="section pricing">
      <h2>{{ 'أسعار واضحة بالجنيه' | t: 'Clear prices in EGP' }}</h2>
      @if (site.free()) {
        <p class="launch">{{ 'بصمة مجاني بكل المميزات في فترة الإطلاق. الأسعار دي لما الاشتراكات تفتح، وساعتها هيبقى معاك 14 يوم تجربة كاملة.' | t: 'Basma is free with every feature during the launch period. These prices apply once subscriptions open, and you will have a full 14-day trial from that day.' }}</p>
      }
      <p class="sub">{{ 'بتدفع على الموظف النشط في الشهر. الأسعار من غير 14% ضريبة قيمة مضافة.' | t: 'You pay per active employee per month. Prices exclude 14% VAT.' }}</p>

      <div class="calc">
        <label>
          <span>{{ 'عدد الموظفين' | t: 'Employees' }}: <b>{{ employees() }}</b></span>
          <input type="range" min="1" max="300" [value]="employees()" (input)="employees.set(+$any($event.target).value)" />
        </label>
        <div class="chips" role="group">
          <button type="button" class="chip" [attr.aria-pressed]="cycle() === 'monthly'" (click)="cycle.set('monthly')">{{ 'شهري' | t: 'Monthly' }}</button>
          <button type="button" class="chip" [attr.aria-pressed]="cycle() === 'annual'" (click)="cycle.set('annual')">{{ 'سنوي · شهرين هدية' | t: 'Annual · 2 months free' }}</button>
        </div>
      </div>

      <div class="plans">
        @for (p of plans.value()?.plans ?? []; track p.id) {
          <div class="plan" [class.featured]="p.id === 'pro'">
            @if (p.id === 'pro') { <span class="ribbon">{{ 'الأكثر طلبًا' | t: 'Most popular' }}</span> }
            <h3>{{ i18n.lang() === 'ar' ? p.nameAr : p.nameEn }}</h3>
            @if (p.pricePerEmployee === null) {
              <div class="price">{{ 'بالاتفاق' | t: 'Let’s talk' }}</div>
              <div class="per">{{ 'لـ 300 موظف وأكتر' | t: 'For 300+ employees' }}</div>
            } @else if (p.pricePerEmployee === 0) {
              <div class="price">0 <small>{{ 'ج.م' | t: 'EGP' }}</small></div>
              <div class="per">{{ 'لحد 5 موظفين' | t: 'Up to 5 employees' }}</div>
            } @else {
              <div class="price">{{ p.pricePerEmployee }} <small>{{ 'ج.م' | t: 'EGP' }}</small></div>
              <div class="per">{{ 'للموظف في الشهر' | t: 'per employee per month' }}</div>
              <div class="est">
                {{ cycle() === 'annual' ? i18n.t('سنويًا', 'A year') : i18n.t('شهريًا', 'A month') }}:
                <b>{{ fmt(estimate(p)) }} {{ 'ج.م' | t: 'EGP' }}</b>
                <span>{{ 'شامل الضريبة' | t: 'incl. VAT' }}</span>
                @if (p.minEmployees > employees()) {
                  <span>{{ i18n.t('(أقل حاجة ' + p.minEmployees + ' موظفين)', '(minimum ' + p.minEmployees + ' employees)') }}</span>
                }
              </div>
            }
            <ul>
              @for (h of i18n.lang() === 'ar' ? p.highlightsAr : p.highlightsEn; track h) {
                <li><app-icon name="check" [size]="16" />{{ h }}</li>
              }
            </ul>
            @if (p.id === 'enterprise') {
              @if (site.contactEmail(); as email) {
                <a class="btn" [href]="'mailto:' + email">{{ 'كلّمنا' | t: 'Contact sales' }}</a>
              }
            } @else {
              <a class="btn" [class.primary]="p.id === 'pro'" routerLink="/signup">{{ p.id === 'starter' || site.free() ? i18n.t('ابدأ مجانًا', 'Start free') : i18n.t('جرّب 14 يوم مجانًا', 'Try free for 14 days') }}</a>
            }
          </div>
        } @empty {
          @if (plans.error()) {
            <p class="sub">{{ 'مش قادرين نحمّل الأسعار دلوقتي.' | t: 'Prices could not be loaded right now.' }}</p>
          }
        }
      </div>
      @if (!site.free()) {
        <p class="pay-note">{{ 'ادفع بالكارت، محافظ الموبايل، فوري، أو تحويل بنكي / إنستاباي للسنوي · فاتورة ضريبية مع كل دفعة' | t: 'Pay by card, mobile wallet, Fawry, or bank transfer / InstaPay for annual · a tax invoice with every payment' }}</p>
      }
    </section>

    <section id="faq" class="section faq">
      <h2>{{ 'أسئلة بتتسأل كتير' | t: 'Common questions' }}</h2>
      @for (q of faq(); track $index) {
        <details>
          <summary>{{ i18n.lang() === 'ar' ? q.ar[0] : q.en[0] }}</summary>
          <p>{{ i18n.lang() === 'ar' ? q.ar[1] : q.en[1] }}</p>
        </details>
      }
    </section>

    <section class="final">
      <h2>{{ 'جاهز تبطّل الإكسيل؟' | t: 'Ready to drop the spreadsheets?' }}</h2>
      <a routerLink="/signup" class="btn primary lg">{{ 'سجّل شركتك في دقيقتين' | t: 'Register your company in two minutes' }}</a>
    </section>

    <footer class="foot">
      <span>© {{ year }} {{ 'بصمة' | t: 'Basma' }}</span>
      <span class="links">
        <a routerLink="/privacy">{{ 'سياسة الخصوصية' | t: 'Privacy policy' }}</a>
        <a routerLink="/terms">{{ 'شروط الاستخدام' | t: 'Terms of service' }}</a>
        @if (site.contactEmail(); as email) {
          <a [href]="'mailto:' + email">{{ 'تواصل معانا' | t: 'Contact us' }}</a>
        }
      </span>
      <span>{{ 'صُنع في مصر' | t: 'Made in Egypt' }}</span>
    </footer>
  `,
  styles: `
    :host { display: block; background: var(--surface-page); color: var(--ink); min-height: 100vh; }
    .top { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 24px; padding: 14px clamp(16px, 5vw, 64px); background: color-mix(in srgb, var(--surface-card) 92%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--ink); font-weight: 700; font-size: 22px; }
    .top nav { display: flex; gap: 20px; flex-grow: 1; }
    .top nav a { color: var(--ink-muted); text-decoration: none; font-size: 15px; }
    .top nav a:hover { color: var(--ink); }
    .end { display: flex; gap: 8px; align-items: center; }
    .lang { background: none; border: 0; color: var(--ink-muted); font: inherit; cursor: pointer; padding: 6px 10px; }
    .btn.ghost { background: transparent; border-color: transparent; }
    .btn.lg { height: 50px; padding: 0 26px; font-size: 16px; }

    .hero { display: grid; grid-template-columns: 1.3fr 1fr; gap: 48px; align-items: center; padding: clamp(40px, 8vw, 96px) clamp(16px, 5vw, 64px) 48px; max-width: 1240px; margin: 0 auto; }
    .pill { display: inline-block; background: var(--accent-soft); color: var(--accent-text); border-radius: 999px; padding: 4px 14px; font-size: 13px; font-weight: 600; }
    h1 { font-size: clamp(30px, 4.4vw, 50px); line-height: 1.25; margin: 16px 0; }
    .lead { font-size: 18px; color: var(--ink-muted); line-height: 1.8; }
    .cta { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 24px; }
    .fine { color: var(--ink-muted); font-size: 13px; margin-top: 12px; }
    .hero-card { background: var(--surface-card); border: 1px solid var(--line); border-radius: 20px; padding: 20px; box-shadow: 0 20px 50px rgba(27, 42, 74, 0.12); display: flex; flex-direction: column; gap: 10px; }
    .mock-row { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px; background: var(--surface-sunken); font-size: 14px; }
    .dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
    .dot.ok { background: var(--success); }
    .dot.warn { background: var(--warning); }
    .mock-total { display: flex; justify-content: space-between; align-items: center; padding: 16px 14px 4px; border-top: 1px dashed var(--line); margin-top: 6px; }
    .mock-total b { font-size: 22px; }

    .section { padding: 64px clamp(16px, 5vw, 64px); max-width: 1240px; margin: 0 auto; }
    .section h2 { font-size: clamp(24px, 3vw, 34px); text-align: center; margin: 0 0 12px; }
    .sub { text-align: center; color: var(--ink-muted); margin: 0 0 28px; }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px; margin-top: 32px; }
    .feature { background: var(--surface-card); border: 1px solid var(--line); border-radius: 16px; padding: 22px; }
    .feature h3 { margin: 12px 0 6px; font-size: 18px; }
    .feature p { margin: 0; color: var(--ink-muted); line-height: 1.7; font-size: 15px; }
    .ficon { display: inline-flex; padding: 10px; border-radius: 12px; background: var(--accent-soft); color: var(--accent-text); }

    .calc { display: flex; gap: 24px; align-items: center; justify-content: center; flex-wrap: wrap; margin-bottom: 28px; }
    .calc label { display: flex; flex-direction: column; gap: 6px; min-width: 280px; }
    .calc input[type='range'] { accent-color: var(--primary); }
    .launch { max-width: 640px; margin: 0 auto 20px; padding: 12px 18px; border-radius: 12px; background: var(--accent-soft); color: var(--accent-text); font-weight: 600; text-align: center; line-height: 1.7; }
    .plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; align-items: stretch; }
    .plan { position: relative; background: var(--surface-card); border: 1px solid var(--line); border-radius: 18px; padding: 24px; display: flex; flex-direction: column; gap: 6px; }
    .plan.featured { border: 2px solid var(--primary); box-shadow: 0 16px 40px color-mix(in srgb, var(--primary) 18%, transparent); }
    .ribbon { position: absolute; top: -12px; inset-inline-start: 20px; background: var(--primary); color: #fff; font-size: 12px; font-weight: 600; padding: 3px 12px; border-radius: 999px; }
    .plan h3 { margin: 0; font-size: 20px; }
    .price { font-size: 38px; font-weight: 800; margin-top: 8px; }
    .price small { font-size: 15px; font-weight: 500; color: var(--ink-muted); }
    .per { color: var(--ink-muted); font-size: 14px; }
    .est { display: flex; flex-wrap: wrap; gap: 4px 6px; font-size: 14px; background: var(--surface-sunken); border-radius: 10px; padding: 8px 10px; margin-top: 8px; }
    .est span { color: var(--ink-muted); }
    .plan ul { list-style: none; padding: 0; margin: 14px 0; display: flex; flex-direction: column; gap: 8px; flex-grow: 1; font-size: 14px; }
    .plan li { display: flex; gap: 8px; align-items: flex-start; }
    .plan li app-icon { color: var(--success); margin-top: 2px; }
    .pay-note { text-align: center; color: var(--ink-muted); font-size: 14px; margin-top: 24px; }

    .faq { max-width: 800px; }
    details { background: var(--surface-card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 20px; margin-top: 12px; }
    summary { font-weight: 600; cursor: pointer; }
    details p { color: var(--ink-muted); line-height: 1.7; margin: 10px 0 0; }

    .final { text-align: center; padding: 64px 16px; background: var(--nav-bg); color: #fff; }
    .final h2 { margin: 0 0 20px; font-size: clamp(24px, 3vw, 34px); }
    .foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 20px clamp(16px, 5vw, 64px); color: var(--ink-muted); font-size: 13px; }
    .foot .links { display: flex; gap: 18px; flex-wrap: wrap; }
    .foot a { color: var(--ink-muted); text-decoration: none; }
    .foot a:hover { color: var(--ink); text-decoration: underline; }

    @media (max-width: 860px) {
      .hero { grid-template-columns: 1fr; }
      .top nav { display: none; }
      .top { justify-content: space-between; }
    }
  `,
})
export class Landing {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly features = FEATURES;
  protected readonly site = inject(Site);

  protected readonly faq = computed(() => (this.site.free() ? FREE_FAQ : FAQ));
  protected readonly year = new Date().getFullYear();
  protected readonly employees = signal(25);
  protected readonly cycle = signal<Cycle>('monthly');
  protected readonly signedIn = computed(() => !!this.auth.user());
  protected readonly plans = resource({ loader: () => this.api.get<PlansInfo>('/billing/plans') });

  /** The same formula as the API (src/billing/plans.ts): billed employees × price × months, plus VAT. */
  protected estimate(p: Plan): number {
    const info = this.plans.value();
    if (!info || p.pricePerEmployee === null) return 0;
    const months = this.cycle() === 'annual' ? info.annualMonthsBilled : 1;
    const subtotal = Math.max(this.employees(), p.minEmployees) * p.pricePerEmployee * months;
    return Math.round(subtotal * (1 + info.vatRate) * 100) / 100;
  }

  protected fmt(n: number): string {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
  }

  protected toggleLang(): void {
    this.i18n.lang.set((this.i18n.lang() === 'ar' ? 'en' : 'ar') as Lang);
  }
}
