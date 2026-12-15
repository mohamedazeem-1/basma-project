import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import type { Cycle, Plan, PlansInfo } from '../core/billing';
import { I18n, TPipe, type Lang } from '../core/i18n';
import { Site } from '../core/site';
import { Icon, Logo, type IconName } from '../shared/icon';
import { Copyright } from '../shared/copyright';
import { Reveal } from '../shared/reveal';
import { HeroPayslip, type SitePayslip } from './hero-payslip';
import { ProductDay } from './product-day';

type Pair = [ar: string, en: string];

/** What each person gets. Everything here exists in the product today. */
const ROLES: Array<{ title: Pair; items: Pair[] }> = [
  {
    title: ['صاحب الشركة', 'The owner'],
    items: [
      ['من حضر ومن تأخر الآن', 'Who is in and who is late, right now'],
      ['إجمالي الرواتب وتكلفتها على الشركة', 'Total payroll and what it costs the company'],
      ['صلاحيات لكل وظيفة: من يرى ماذا', 'Permissions per job role: who sees what'],
      ['سجل بكل تعديل ومن قام به', 'A log of every change and who made it'],
    ],
  },
  {
    title: ['الموارد البشرية والحسابات', 'HR and accounts'],
    items: [
      ['ورديات وجدول مناوبات وإجازات رسمية', 'Shifts, rota and public holidays'],
      ['عقود ومستندات وعهد وخطابات', 'Contracts, documents, assets and letters'],
      ['التوظيف من الإعلان حتى أول يوم عمل', 'Hiring, from the job post to the first day'],
      ['سلف وجزاءات وعلاوة سنوية وتصفية نهاية الخدمة', 'Loans, penalties, the annual raise and final settlement'],
    ],
  },
  {
    title: ['الموظف', 'The employee'],
    items: [
      ['بصمته ورصيد إجازاته في تطبيق سهل', 'Punches and leave balance in a plain Arabic app'],
      ['قسيمة راتبه كل شهر', 'A payslip every month'],
      ['طلباته وردّ المدير عليها', 'Requests and the manager’s answer'],
      ['تقييمه وإعلانات الشركة', 'Reviews and company announcements'],
    ],
  },
];

/** Everything the product does, one card each. All of it exists today. */
const FEATURES: Array<{ icon: IconName; title: Pair; text: Pair }> = [
  { icon: 'clock', title: ['الحضور والانصراف', 'Attendance'], text: ['بالموبايل مع GPS وسيلفي، أو بكود QR على شاشة المكتب، أو بضغطة واحدة للعمل عن بُعد.', 'By phone with GPS and a selfie, a QR code on an office screen, or one tap for remote teams.'] },
  { icon: 'rota', title: ['الورديات والعطلات', 'Shifts and holidays'], text: ['ورديات وجدول أسبوعي، والعطلات الرسمية المصرية جاهزة، والتأخير والإضافي يُحسبان تلقائيًا.', 'Shifts, a weekly rota and Egyptian public holidays, with lateness and overtime worked out for you.'] },
  { icon: 'calendar', title: ['الإجازات', 'Leave'], text: ['سنوية وعارضة ومرضية وغيرها بأرصدة القانون، وموافقة المدير ثم الموارد البشرية.', 'Annual, casual, sick and more, with legal balances and manager then HR approval.'] },
  { icon: 'wallet', title: ['الرواتب', 'Payroll'], text: ['كشف رواتب شهري بالتأمينات وضريبة كسب العمل، وقسيمة لكل موظف، وملف البنك.', 'A monthly payroll with insurance and salary tax, a payslip for everyone and the bank file.'] },
  { icon: 'coins', title: ['السلف والجزاءات والعلاوة', 'Loans, penalties, raises'], text: ['أقساط تُخصم تلقائيًا، وجزاءات في حدود القانون، والعلاوة الدورية بضغطة.', 'Instalments deducted for you, penalties within the law, and the annual raise in one click.'] },
  { icon: 'scale', title: ['التأمينات والضرائب', 'Insurance and tax'], text: ['ملفات التأمينات الشهرية ونموذج 4 لضريبة كسب العمل من كشوف الرواتب المعتمدة.', 'Monthly insurance files and the quarterly salary-tax form from approved payrolls.'] },
  { icon: 'users', title: ['ملفات الموظفين', 'Employee records'], text: ['البيانات والعقود والمستندات والعُهد وسجل الراتب، مع تشفير البيانات الحساسة.', 'Details, contracts, documents, company assets and pay history, with sensitive data encrypted.'] },
  { icon: 'briefcase', title: ['التوظيف', 'Hiring'], text: ['طلبات الاحتياج، وصفحة وظائف لشركتك، ومراحل المتقدمين، وعرض العمل حتى أول يوم.', 'Headcount requests, your own careers page, candidate stages and the offer, up to day one.'] },
  { icon: 'star', title: ['تقييم الأداء', 'Performance reviews'], text: ['دورات تقييم بمعايير وأوزان: تقييم ذاتي، ثم المدير، ثم المشاركة مع الموظف.', 'Review cycles with weighted criteria: self review, manager review, then shared with the employee.'] },
  { icon: 'list', title: ['المهام والتقارير اليومية', 'Tasks and daily reports'], text: ['مهام بمواعيد تسليم ومراجعة، وتقرير يومي قصير يقرؤه المدير.', 'Tasks with due dates and review, and a short daily report the manager reads.'] },
  { icon: 'letter', title: ['الخطابات والطلبات', 'Letters and requests'], text: ['شهادة مفردات راتب وخطاب تعريف وشهادة خبرة جاهزة للطباعة، واستقالة منظمة.', 'Salary certificates, letters and experience certificates ready to print, and an orderly resignation.'] },
  { icon: 'shield', title: ['الأمان والصلاحيات', 'Security and permissions'], text: ['كل دور يرى ما يخصه فقط، وتحقق بخطوتين، وسجل لا يمكن تعديله لكل تغيير مهم.', 'Each role sees only its part, two-step sign-in, and a tamper-proof log of every key change.'] },
];

/** The first steps after signing up. */
const STEPS: Array<{ title: Pair; text: Pair }> = [
  { title: ['سجّل شركتك', 'Register your company'], text: ['في دقيقة، بالاسم والبريد الإلكتروني فقط.', 'In a minute, with just a name and an email.'] },
  { title: ['أضف موظفيك', 'Add your people'], text: ['بياناتهم ورواتبهم، وأنشئ لكل واحد حسابًا.', 'Their details and pay, and an account for each.'] },
  { title: ['حدّد المواعيد والمكان', 'Set hours and place'], text: ['مواعيد العمل وموقع المكتب أو العمل عن بُعد.', 'Working hours and the office location, or remote.'] },
  { title: ['أرسل رابط البصمة', 'Share the check-in link'], text: ['ويبدأ الحضور من اليوم، والرواتب آخر الشهر.', 'Attendance starts today, payroll at month end.'] },
];

/** Asked by everyone, whether or not payments are open. */
const PRODUCT_FAQ: Array<{ ar: [string, string]; en: [string, string] }> = [
  { ar: ['هل أحتاج لشراء جهاز بصمة؟', 'لا. يسجّل الموظف حضوره من موبايله، أو يمسح كود QR يتغيّر تلقائيًا على أي شاشة في المكتب.'], en: ['Do I need to buy a fingerprint device?', 'No. People clock in on their phone, or scan a QR code that keeps changing on any screen in the office.'] },
  { ar: ['وماذا لو سجّل أحدهم حضوره من بيته؟', 'تقارن بصمة موقعه بموقع الشركة لحظة البصمة فقط، وإذا كان خارجه يرى المدير ذلك. لا نتتبّع أحدًا طوال اليوم.'], en: ['What if someone clocks in from home?', 'Basma compares their location with the office at that moment only, and the manager sees if they were outside. Nobody is tracked during the day.'] },
  { ar: ['من يستطيع رؤية الرواتب؟', 'صاحب الشركة والموارد البشرية والمحاسب فقط. ويرى الموظف قسيمته فقط.'], en: ['Who can see salaries?', 'Only the owner, HR and the accountant. Employees see their own payslip.'] },
];

const FAQ: typeof PRODUCT_FAQ = [
  { ar: ['هل أحتاج بطاقة دفع للتجربة؟', 'لا. التجربة 14 يومًا على الباقة الاحترافية بدون أي بيانات دفع.'], en: ['Do I need a card to try it?', 'No. The 14-day Pro trial needs no payment details.'] },
  { ar: ['كيف تحسبون عدد الموظفين؟', 'نحسب الموظفين النشطين فقط وقت إصدار الفاتورة. من ترك العمل لا يُحسب.'], en: ['How are employees counted?', 'Only active employees on the invoice date. People who left are not counted.'] },
  { ar: ['كيف أدفع؟', 'بطاقة (تتجدد تلقائيًا)، محفظة موبايل، فوري، أو تحويل بنكي/إنستاباي للاشتراك السنوي. الدفع عن طريق Paymob.'], en: ['How do I pay?', 'Card (renews automatically), mobile wallet, Fawry, or bank transfer / InstaPay for annual plans. Payments go through Paymob.'] },
  { ar: ['إذا لم أدفع، هل ستُحذف بياناتي؟', 'لا. بعد 7 أيام سماح يصبح الحساب للقراءة فقط، وتبقى كل بياناتك محفوظة حتى تدفع.'], en: ['If I miss a payment, is my data deleted?', 'No. After 7 days of grace the account becomes read-only; all your data stays until you pay.'] },
  { ar: ['هل توجد فاتورة ضريبية؟', 'نعم، فاتورة بضريبة القيمة المضافة 14% مع كل دفعة، ومسجّلة في منظومة الفاتورة الإلكترونية.'], en: ['Do I get a tax invoice?', 'Yes, an invoice with 14% VAT for every payment, registered with the e-invoice system.'] },
];

/** While payments are not open yet (the launch period). */
const FREE_FAQ: typeof PRODUCT_FAQ = [
  { ar: ['كم سأدفع الآن؟', 'لا شيء. بصمة مجانية بكل المميزات في فترة الإطلاق، وبدون أي بيانات دفع.'], en: ['What do I pay now?', 'Nothing. Basma is free with every feature during the launch period, and needs no payment details.'] },
  { ar: ['وعند تفعيل الاشتراكات؟', 'ستحصل على 14 يومًا تجربة كاملة من ذلك اليوم لتختار باقة، والباقة مجانية حتى 5 موظفين.'], en: ['And when subscriptions open?', 'You get a full 14-day trial from that day to choose a plan, and up to 5 employees stay free.'] },
  { ar: ['هل ستبقى بياناتي محفوظة؟', 'نعم. لا نحذف بيانات أحد بسبب الاشتراك، ويمكنك تنزيل تقاريرك في أي وقت.'], en: ['Will my data stay?', 'Yes. We never delete data because of a subscription, and you can download your reports any time.'] },
];

/** The public site: what Basma is, transparent prices in EGP, and the free trial. */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, TPipe, Icon, Logo, HeroPayslip, ProductDay, Reveal, Copyright],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <a routerLink="/" class="brand"><app-logo [size]="34" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
      <nav>
        <a href="#day">{{ 'كيف تعمل' | t: 'How it works' }}</a>
        <a href="#features">{{ 'المميزات' | t: 'Features' }}</a>
        <a href="#law">{{ 'القانون' | t: 'The law' }}</a>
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
      <svg class="arcs" viewBox="0 0 640 400" aria-hidden="true">
        <g fill="none" stroke="#2DD4BF" stroke-width="15" stroke-linecap="round">
          <path pathLength="1" d="M320 400 V350" /><path pathLength="1" d="M260 400 V350 A60 60 0 0 1 380 350 V400" /><path pathLength="1" d="M200 400 V350 A120 120 0 0 1 440 350 V400" />
          <path pathLength="1" d="M140 400 V350 A180 180 0 0 1 500 350 V400" /><path pathLength="1" d="M80 400 V350 A240 240 0 0 1 560 350 V400" /><path pathLength="1" d="M20 400 V350 A300 300 0 0 1 620 350 V400" />
        </g>
      </svg>
      <div class="inner">
        <div class="hero-text">
          <h1>{{ 'من بصمة الصباح إلى راتب آخر الشهر' | t: 'From the morning punch to the monthly payslip' }}</h1>
          <p class="lead">
            {{ 'بصمة نظام حضور ورواتب للشركات المصرية من 10 إلى 300 موظف. يسجّل الحضور بالموبايل، ويحسب الرواتب بالتأمينات والضرائب المصرية.' | t: 'Basma is attendance and payroll for Egyptian companies of 10 to 300 people. It records attendance by phone and works out pay with Egyptian insurance and tax.' }}
          </p>
          <div class="cta">
            <a routerLink="/signup" class="btn lg go">{{ site.free() ? i18n.t('سجّل شركتك مجانًا', 'Register free') : i18n.t('جرّب 14 يومًا مجانًا', 'Try free for 14 days') }}</a>
            <a href="#day" class="btn lg quiet">{{ 'شاهد كيف تعمل' | t: 'See how it works' }}</a>
          </div>
          <p class="fine">{{ site.free() ? i18n.t('كل المميزات مجانًا في فترة الإطلاق، وبدون بطاقة دفع.', 'Every feature is free during the launch period, no card needed.') : i18n.t('بدون بطاقة دفع، ويمكنك الإلغاء في أي وقت.', 'No card needed, and you can cancel any time.') }}</p>
        </div>
        <app-hero-payslip (worked)="law.set($event.law)" />
      </div>
    </section>

    <div class="strip">
      <span><app-icon name="check" [size]="16" />{{ 'بدون جهاز بصمة' | t: 'No fingerprint device' }}</span>
      <span><app-icon name="check" [size]="16" />{{ 'وفق قانون العمل 14 لسنة 2025' | t: 'Labour Law 14 of 2025' }}</span>
      <span><app-icon name="check" [size]="16" />{{ 'تطبيق موبايل للموظف' | t: 'A phone app for employees' }}</span>
      <span><app-icon name="check" [size]="16" />{{ 'عربي وإنجليزي' | t: 'Arabic and English' }}</span>
      <span><app-icon name="check" [size]="16" />{{ 'بياناتك مشفّرة' | t: 'Your data encrypted' }}</span>
    </div>

    <section reveal id="day" class="section">
      <h2>{{ 'يوم عمل عادي على بصمة' | t: 'An ordinary day on Basma' }}</h2>
      <app-product-day />
    </section>

    <section reveal id="law" class="law">
      <div class="section law-grid">
        <div>
          <h2>{{ 'القانون يتغيّر، وحساباتك تبقى صحيحة' | t: 'The law changes, your numbers stay right' }}</h2>
          <p>{{ 'هذه الأرقام محفوظة في بصمة بتاريخ سريانها. عند صدور قرار جديد نحدّثها بأنفسنا، ويُحسب كل شهر بقانون وقته.' | t: 'These figures live in Basma with the date they apply from. When a new decree comes out we update them, and each month is worked out under the law of its time.' }}</p>
          <p>{{ 'والعقود والإجازات والعلاوة ونهاية الخدمة تسير وفق قانون العمل 14 لسنة 2025.' | t: 'Contracts, leave, raises and end of service follow Labour Law 14 of 2025.' }}</p>
        </div>
        @if (law(); as l) {
          <dl>
            <div>
              <dt>{{ 'الحد الأدنى للأجور' | t: 'Minimum wage' }}</dt>
              <dd>
                {{ fmt(l.minimumWage) }} <small>{{ 'ج.م' | t: 'EGP' }}</small>
                @if (l.nextMinimumWage; as n) {
                  <span class="next">{{ i18n.t('وسيصبح ' + fmt(n.monthly) + ' من ' + monthOf(n.from), 'rising to ' + fmt(n.monthly) + ' from ' + monthOf(n.from)) }}</span>
                }
              </dd>
            </div>
            <div><dt>{{ 'أقصى أجر تأميني' | t: 'Highest insurable wage' }}</dt><dd>{{ fmt(l.maxInsurableWage) }} <small>{{ 'ج.م' | t: 'EGP' }}</small></dd></div>
            <div><dt>{{ 'تأمينات الموظف' | t: 'Employee insurance' }}</dt><dd>{{ pct(l.employeeRate) }}</dd></div>
            <div><dt>{{ 'تأمينات الشركة' | t: 'Employer insurance' }}</dt><dd>{{ pct(l.employerRate) }}</dd></div>
            <div><dt>{{ 'أقل علاوة سنوية' | t: 'Lowest annual raise' }}</dt><dd>{{ pct(l.annualRaise) }} <small>{{ 'من الأجر التأميني' | t: 'of the insurable wage' }}</small></dd></div>
          </dl>
        }
      </div>
    </section>

    <section reveal id="features" class="section">
      <h2>{{ 'كل ما تحتاجه شركتك في مكان واحد' | t: 'Everything your company needs, in one place' }}</h2>
      <p class="sub">{{ 'من أول يوم للموظف حتى آخر يوم، بدون جداول بيانات ولا ورق.' | t: 'From an employee’s first day to their last, without spreadsheets or paper.' }}</p>
      <div class="features">
        @for (f of features; track f.icon) {
          <div class="feature">
            <span class="f-icon"><app-icon [name]="f.icon" [size]="22" /></span>
            <h3>{{ f.title[0] | t: f.title[1] }}</h3>
            <p>{{ f.text[0] | t: f.text[1] }}</p>
          </div>
        }
      </div>
    </section>

    <section reveal class="section">
      <h2>{{ 'كل شخص يرى ما يخصه' | t: 'Everyone sees what is theirs' }}</h2>
      <div class="roles">
        @for (r of roles; track r.title[1]) {
          <div>
            <h3>{{ r.title[0] | t: r.title[1] }}</h3>
            <ul>
              @for (x of r.items; track x[1]) { <li>{{ x[0] | t: x[1] }}</li> }
            </ul>
          </div>
        }
      </div>
    </section>

    <section reveal class="steps-band">
      <div class="section">
        <h2>{{ 'ابدأ في أربع خطوات' | t: 'Up and running in four steps' }}</h2>
        <ol class="steps">
          @for (s of steps; track $index) {
            <li>
              <span class="num">{{ $index + 1 }}</span>
              <h3>{{ s.title[0] | t: s.title[1] }}</h3>
              <p>{{ s.text[0] | t: s.text[1] }}</p>
            </li>
          }
        </ol>
      </div>
    </section>

    <section reveal id="pricing" class="section pricing">
      <h2>{{ 'أسعار واضحة بالجنيه' | t: 'Clear prices in EGP' }}</h2>
      @if (site.free()) {
        <p class="launch">{{ 'بصمة مجانية بكل المميزات في فترة الإطلاق. هذه الأسعار تُطبَّق عند تفعيل الاشتراكات، وحينها ستحصل على 14 يومًا تجربة كاملة.' | t: 'Basma is free with every feature during the launch period. These prices apply once subscriptions open, and you will have a full 14-day trial from that day.' }}</p>
      }
      <p class="sub">{{ 'تدفع عن كل موظف نشط في الشهر. الأسعار لا تشمل ضريبة القيمة المضافة 14%.' | t: 'You pay per active employee per month. Prices exclude 14% VAT.' }}</p>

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
        @for (p of plans.hasValue() ? plans.value().plans : []; track p.id) {
          <div class="plan" [class.featured]="p.id === 'pro'">
            @if (p.id === 'pro') { <span class="ribbon">{{ 'ننصح بها' | t: 'Our pick' }}</span> }
            <h3>{{ i18n.lang() === 'ar' ? p.nameAr : p.nameEn }}</h3>
            @if (p.pricePerEmployee === null) {
              <div class="price">{{ 'بالاتفاق' | t: 'Let’s talk' }}</div>
              <div class="per">{{ 'لـ 300 موظف فأكثر' | t: 'For 300+ employees' }}</div>
            } @else if (p.pricePerEmployee === 0) {
              <div class="price">0 <small>{{ 'ج.م' | t: 'EGP' }}</small></div>
              <div class="per">{{ 'حتى 5 موظفين' | t: 'Up to 5 employees' }}</div>
            } @else {
              <div class="price">{{ p.pricePerEmployee }} <small>{{ 'ج.م' | t: 'EGP' }}</small></div>
              <div class="per">{{ 'للموظف في الشهر' | t: 'per employee per month' }}</div>
              <div class="est">
                {{ cycle() === 'annual' ? i18n.t('سنويًا', 'A year') : i18n.t('شهريًا', 'A month') }}:
                <b>{{ fmt(estimate(p)) }} {{ 'ج.م' | t: 'EGP' }}</b>
                <span>{{ 'شامل الضريبة' | t: 'incl. VAT' }}</span>
                @if (p.minEmployees > employees()) {
                  <span>{{ i18n.t('(الحد الأدنى ' + p.minEmployees + ' موظفين)', '(minimum ' + p.minEmployees + ' employees)') }}</span>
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
                <a class="btn" [href]="'mailto:' + email">{{ 'تواصل معنا' | t: 'Contact sales' }}</a>
              }
            } @else {
              <a class="btn" [class.primary]="p.id === 'pro'" routerLink="/signup">{{ p.id === 'starter' || site.free() ? i18n.t('ابدأ مجانًا', 'Start free') : i18n.t('جرّب 14 يومًا مجانًا', 'Try free for 14 days') }}</a>
            }
          </div>
        } @empty {
          @if (plans.error()) {
            <p class="sub">{{ 'تعذّر تحميل الأسعار الآن.' | t: 'Prices could not be loaded right now.' }}</p>
          }
        }
      </div>
      @if (!site.free()) {
        <p class="pay-note">{{ 'ادفع بالبطاقة، أو محافظ الموبايل، أو فوري، أو تحويل بنكي / إنستاباي للسنوي · فاتورة ضريبية مع كل دفعة' | t: 'Pay by card, mobile wallet, Fawry, or bank transfer / InstaPay for annual · a tax invoice with every payment' }}</p>
      }
    </section>

    <section reveal id="faq" class="section faq">
      <h2>{{ 'أسئلة شائعة' | t: 'Common questions' }}</h2>
      @for (q of faq(); track $index) {
        <details>
          <summary>{{ i18n.lang() === 'ar' ? q.ar[0] : q.en[0] }}</summary>
          <p>{{ i18n.lang() === 'ar' ? q.ar[1] : q.en[1] }}</p>
        </details>
      }
    </section>

    <section reveal class="final">
      <h2>{{ 'اجعل كشف رواتب الشهر القادم على بصمة' | t: 'Run next month’s payroll on Basma' }}</h2>
      <p class="final-sub">{{ site.free() ? i18n.t('مجانًا بكل المميزات في فترة الإطلاق، وبدون بطاقة دفع.', 'Free with every feature during the launch period, no card needed.') : i18n.t('14 يومًا تجربة مجانية، وبدون بطاقة دفع.', 'A 14-day free trial, no card needed.') }}</p>
      <div class="cta">
        <a routerLink="/signup" class="btn lg go">{{ 'سجّل شركتك' | t: 'Register your company' }}</a>
        <a routerLink="/login" class="btn lg quiet">{{ 'لديّ حساب' | t: 'I have an account' }}</a>
      </div>
    </section>

    <footer class="foot">
      <div class="foot-main">
        <div class="foot-brand">
          <a routerLink="/" class="brand"><app-logo [size]="30" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
          <p>{{ 'الحضور والرواتب والإجازات للشركات المصرية، وفق قانون العمل والتأمينات والضرائب المصرية.' | t: 'Attendance, payroll and leave for Egyptian companies, on Egyptian labour, insurance and tax law.' }}</p>
        </div>
        <nav class="links" [attr.aria-label]="'روابط' | t: 'Links'">
          <a routerLink="/login">{{ 'دخول' | t: 'Sign in' }}</a>
          <a routerLink="/signup">{{ 'سجّل شركتك' | t: 'Register your company' }}</a>
          <a routerLink="/privacy">{{ 'سياسة الخصوصية' | t: 'Privacy policy' }}</a>
          <a routerLink="/terms">{{ 'شروط الاستخدام' | t: 'Terms of service' }}</a>
          @if (site.contactEmail(); as email) {
            <a [href]="'mailto:' + email">{{ 'تواصل معنا' | t: 'Contact us' }}</a>
          }
        </nav>
      </div>
      <div class="foot-bottom"><app-copyright /></div>
    </footer>
  `,
  styles: `
    :host { display: block; background: var(--surface-page); color: var(--ink); min-height: 100vh; }
    .top { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 28px; padding: 12px clamp(16px, 5vw, 64px); background: var(--nav-bg); color: #fff; }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: #fff; font-weight: 700; font-size: 22px; }
    .top nav { display: flex; gap: 24px; flex-grow: 1; }
    .top nav a { color: var(--nav-ink); text-decoration: none; font-size: 15px; }
    .top nav a:hover { color: #fff; }
    .end { display: flex; gap: 8px; align-items: center; margin-inline-start: auto; }
    .lang { background: none; border: 0; color: var(--nav-ink); font: inherit; cursor: pointer; padding: 10px; }
    .top .ghost { color: #fff; }
    .btn.lg { height: 52px; padding: 0 28px; font-size: 16px; }
    .btn.go, .top .btn.primary { background: #2dd4bf; border-color: #2dd4bf; color: #1b2a4a; }
    .btn.go:hover, .top .btn.primary:hover { background: #5eead4; }
    .quiet { background: transparent; border-color: var(--nav-border); color: #fff; }
    .top :focus-visible, .hero-text :focus-visible, .final :focus-visible { outline-color: #5eead4; }

    .hero { position: relative; overflow: hidden; background: var(--nav-bg); color: #fff; }
    .arcs { position: absolute; inset-inline-end: -60px; bottom: 0; width: min(820px, 110vw); opacity: 0.16; }
    .arcs path { stroke-dasharray: 1; animation: ridge 900ms var(--ease-out) both; }
    .arcs path:nth-child(2) { animation-delay: 90ms; } .arcs path:nth-child(3) { animation-delay: 180ms; } .arcs path:nth-child(4) { animation-delay: 270ms; } .arcs path:nth-child(5) { animation-delay: 360ms; } .arcs path:nth-child(6) { animation-delay: 450ms; }
    @keyframes ridge { from { stroke-dashoffset: 1; opacity: 0; } }
    .hero-text > * { animation: rise-in 560ms var(--ease-out) both; }
    .hero-text > :nth-child(2) { animation-delay: 90ms; } .hero-text > :nth-child(3) { animation-delay: 180ms; } .hero-text > :nth-child(4) { animation-delay: 270ms; }
    app-hero-payslip { display: block; animation: rise-in 700ms var(--ease-out) 220ms both; }
    .inner { position: relative; display: grid; grid-template-columns: 1.15fr minmax(0, 430px); gap: clamp(32px, 6vw, 88px); align-items: center; max-width: 1240px; margin: 0 auto; padding: clamp(36px, 5vw, 68px) clamp(16px, 5vw, 64px) clamp(48px, 6vw, 84px); }
    h1 { font-size: clamp(34px, 5vw, 60px); line-height: 1.3; font-weight: 700; margin: 0 0 18px; text-wrap: balance; }
    .lead { font-size: 18px; color: var(--nav-ink); line-height: 1.85; margin: 0; max-width: 52ch; }
    .cta { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 28px; }
    .fine { color: var(--nav-ink); font-size: 14px; margin: 14px 0 0; }

    .section { padding: clamp(48px, 7vw, 88px) clamp(16px, 5vw, 64px); max-width: 1240px; margin: 0 auto; scroll-margin-top: 48px; }
    h2 { font-size: clamp(26px, 3.4vw, 40px); line-height: 1.4; margin: 0 0 12px; text-wrap: balance; }
    .sub { color: var(--ink-muted); margin: 0 0 28px; }

    .law { background: var(--surface-card); border-block: 1px solid var(--line); scroll-margin-top: 60px; }
    .law-grid { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(28px, 6vw, 88px); align-items: center; }
    .law p { color: var(--ink-muted); font-size: 16px; line-height: 1.85; margin: 0 0 10px; max-width: 48ch; }
    .law dl { margin: 0; }
    .law dl div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--line); }
    .law dl div:last-child { border: 0; }
    .law dt { color: var(--ink-muted); }
    .law dd { margin: 0; font-size: 24px; line-height: 32px; font-weight: 700; text-align: end; font-variant-numeric: tabular-nums; }
    .law small { font-size: 14px; font-weight: 500; color: var(--ink-muted); }
    .next { display: block; font-size: 14px; line-height: 22px; font-weight: 600; color: var(--accent-text); }

    .strip { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 28px; padding: 16px clamp(16px, 5vw, 64px); background: var(--surface-card); border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 600; color: var(--ink-muted); }
    .strip span { display: inline-flex; align-items: center; gap: 6px; }
    .strip app-icon { color: var(--brand-teal); }

    .features { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px; margin-top: 8px; }
    .feature { background: var(--surface-card); border: 1px solid var(--line); border-radius: 16px; padding: 22px; transition: transform 160ms var(--ease-out), border-color 160ms; }
    .feature:hover { transform: translateY(-3px); border-color: color-mix(in srgb, var(--brand-teal) 55%, var(--line)); }
    .f-icon { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; background: color-mix(in srgb, var(--brand-teal) 16%, transparent); color: var(--brand-teal); }
    .feature h3 { font-size: 17px; margin: 14px 0 6px; }
    .feature p { margin: 0; color: var(--ink-muted); font-size: 14px; line-height: 1.75; }

    .steps-band { background: var(--surface-card); border-block: 1px solid var(--line); }
    .steps { list-style: none; margin: 24px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 24px; counter-reset: none; }
    .steps li { position: relative; }
    .num { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: #2dd4bf; color: #1b2a4a; font-weight: 700; font-size: 18px; }
    .steps h3 { font-size: 18px; margin: 14px 0 6px; }
    .steps p { margin: 0; color: var(--ink-muted); line-height: 1.7; }

    .roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 32px clamp(28px, 5vw, 64px); margin-top: 28px; }
    .roles h3 { font-size: 20px; padding-bottom: 12px; border-bottom: 3px solid var(--brand-teal); }
    .roles ul { list-style: none; margin: 0; padding: 0; }
    .roles li { padding: 12px 0; border-bottom: 1px solid var(--line); line-height: 1.7; }

    .calc { display: flex; gap: 24px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-bottom: 28px; }
    .calc label { display: flex; flex-direction: column; gap: 6px; min-width: 280px; }
    .calc input[type='range'] { accent-color: var(--primary); }
    .launch { max-width: 760px; margin: 0 0 16px; padding: 12px 18px; border-radius: 12px; background: var(--accent-soft); color: var(--accent-text); font-weight: 600; line-height: 1.7; }
    .plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; align-items: stretch; }
    .plan { position: relative; background: var(--surface-card); border: 1px solid var(--line); border-radius: 18px; padding: 24px; display: flex; flex-direction: column; gap: 6px; }
    .plan.featured { border: 2px solid var(--primary); box-shadow: 0 16px 40px color-mix(in srgb, var(--primary) 18%, transparent); }
    .ribbon { position: absolute; top: -12px; inset-inline-start: 20px; background: var(--primary); color: var(--on-primary); font-size: 12px; font-weight: 600; padding: 3px 12px; border-radius: 999px; }
    .plan h3 { margin: 0; font-size: 20px; }
    .price { font-size: 38px; line-height: 1.35; font-weight: 700; margin-top: 8px; }
    .price small { font-size: 15px; font-weight: 500; color: var(--ink-muted); }
    .per { color: var(--ink-muted); font-size: 14px; }
    .est { display: flex; flex-wrap: wrap; gap: 4px 6px; font-size: 14px; background: var(--surface-sunken); border-radius: 10px; padding: 8px 10px; margin-top: 8px; }
    .est span { color: var(--ink-muted); }
    .plan ul { list-style: none; padding: 0; margin: 14px 0; display: flex; flex-direction: column; gap: 8px; flex-grow: 1; font-size: 14px; }
    .plan li { display: flex; gap: 8px; align-items: flex-start; }
    .plan li app-icon { color: var(--success); margin-top: 2px; }
    .pay-note { color: var(--ink-muted); font-size: 14px; margin-top: 24px; }

    .faq details { max-width: 820px; }
    details { background: var(--surface-card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 20px; margin-top: 12px; }
    summary { font-weight: 600; cursor: pointer; }
    details p { color: var(--ink-muted); line-height: 1.7; margin: 10px 0 0; }

    .final-sub { margin: 0; color: var(--nav-ink); }
    .final .cta { justify-content: center; margin-top: 10px; }
    .final { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; padding: clamp(56px, 8vw, 96px) 16px; background: var(--nav-bg); color: #fff; }
    .foot { background: #142039; border-top: 1px solid rgba(255, 255, 255, 0.08); color: var(--nav-ink); font-size: 14px; padding: 40px clamp(16px, 5vw, 64px) 20px; }
    .foot-main { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 28px; padding-bottom: 28px; border-bottom: 1px solid rgba(255, 255, 255, 0.1); }
    .foot-brand { display: flex; flex-direction: column; gap: 12px; max-width: 380px; }
    .foot-brand p { margin: 0; line-height: 24px; }
    .foot .links { display: flex; gap: 12px 24px; flex-wrap: wrap; align-items: center; }
    .foot .links a { color: var(--nav-ink); }
    .foot .links a:hover { color: #fff; }
    .foot-bottom { padding-top: 18px; text-align: center; font-size: 13px; opacity: 0.85; }
    @media (max-width: 640px) { .foot .links { flex-direction: column; align-items: flex-start; gap: 14px; } }
    .foot a { text-decoration: none; }
    .foot .links a:hover { text-decoration: underline; }

    @media (max-width: 860px) {
      .inner, .law-grid { grid-template-columns: minmax(0, 1fr); }
      .top nav { display: none; }
      .top { gap: 8px; }
      .top .ghost { padding: 0 8px; }
    }
    @media (max-width: 420px) { .end { gap: 2px; } .brand { font-size: 19px; gap: 8px; } .lang { padding: 10px 6px; font-size: 14px; } .top .btn { padding: 0 10px; font-size: 14px; } .top .ghost { padding: 0 6px; } .cta .btn { flex: 1 1 100%; } }
  `,
})
export class Landing {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly roles = ROLES;
  protected readonly features = FEATURES;
  protected readonly steps = STEPS;
  /** The legal figures behind the payslip, from the same answer. */
  protected readonly law = signal<SitePayslip['law'] | null>(null);
  protected readonly site = inject(Site);

  protected readonly faq = computed(() => [...PRODUCT_FAQ, ...(this.site.free() ? FREE_FAQ : FAQ)]);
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

  protected pct(rate: number): string {
    return `${Math.round(rate * 10000) / 100}%`;
  }

  protected monthOf(date: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
  }

  protected toggleLang(): void {
    this.i18n.lang.set((this.i18n.lang() === 'ar' ? 'en' : 'ar') as Lang);
  }
}
