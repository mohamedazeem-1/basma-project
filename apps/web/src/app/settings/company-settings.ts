import { ChangeDetectionStrategy, Component, computed, effect, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { WEEKDAYS } from '../core/labels';
import type { Company, RuleEntry } from '../core/models';

interface Form {
  name: string;
  nameEn: string;
  commercialRegister: string;
  taxCardNumber: string;
  insuranceNumber: string;
  dailyDivisor: number;
  hoursPerDay: number;
  workStart: string;
  workEnd: string;
  graceMinutes: number;
  weekend: string;
  remoteWork: boolean;
  geofenceOn: boolean;
  lat: number | null;
  lng: number | null;
  radiusM: number;
  requireGeofence: boolean;
  casualLeaveDaysPerYear: number;
  overtimeFromAttendance: boolean;
  overtimeMinMinutes: number;
  nightStart: string;
  nightEnd: string;
  deductAbsence: boolean;
  leaveHrApproval: boolean;
  careersOn: boolean;
  slug: string;
  aboutAr: string;
  aboutEn: string;
}

const WEEKENDS: Record<string, number[]> = { 'fri-sat': [5, 6], fri: [5], 'sat-sun': [6, 0] };

/** Screen 01-web-hr-egypt-new/09-company-settings-egypt. */
@Component({
  selector: 'app-company-settings',
  imports: [FormsModule, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="page" (ngSubmit)="save()" #f="ngForm">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'إعدادات الشركة' | t: 'Company settings' }}</h1>
          <span class="caption">{{ 'البيانات الرسمية، والقوانين، والدوام' | t: 'Official details, rules and working hours' }}</span>
        </div>
        <div class="actions">
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'حفظ التغييرات' | t: 'Save changes' }}</button>
        </div>
      </header>
      @if (saved()) {
        <div class="alert success" role="status">{{ 'تم الحفظ' | t: 'Saved' }}</div>
      }
      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }

      <div class="grid-2">
        <section class="card">
          <h2 class="h3">{{ 'البيانات الرسمية' | t: 'Official details' }}</h2>
          <div class="form-grid">
            <label class="field"><span class="label">{{ 'اسم الشركة بالعربية' | t: 'Company name (Arabic)' }}</span><input class="input" name="name" required minlength="2" [(ngModel)]="m().name" /></label>
            <label class="field"><span class="label">{{ 'اسم الشركة بالإنجليزية' | t: 'Company name (English)' }}</span><input class="input ltr" name="nameEn" [(ngModel)]="m().nameEn" /></label>
            <label class="field"><span class="label">{{ 'رقم السجل التجاري' | t: 'Commercial register no.' }}</span><input class="input ltr" name="cr" [(ngModel)]="m().commercialRegister" /></label>
            <label class="field"><span class="label">{{ 'رقم التسجيل الضريبي' | t: 'Tax registration no.' }}</span><input class="input ltr" name="tax" [(ngModel)]="m().taxCardNumber" placeholder="000-000-000" /></label>
            <label class="field"><span class="label">{{ 'رقم المنشأة في التأمينات' | t: 'Social insurance employer no.' }}</span><input class="input ltr" name="ins" [(ngModel)]="m().insuranceNumber" /></label>
          </div>
          <p class="caption">{{ 'تظهر هذه البيانات على قسائم الرواتب وملفات التأمينات والضرائب.' | t: 'These appear on payslips and on insurance and tax files.' }}</p>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'الدولة والقوانين' | t: 'Country and rules' }}</h2>
            @if (reviewCount()) {
              <span class="badge warning">{{ reviewCount() }} {{ 'تحتاج مراجعة قانونية' | t: 'need legal review' }}</span>
            } @else {
              <span class="badge success">{{ 'محدّثة' | t: 'Up to date' }}</span>
            }
          </div>
          <div class="pack">
            <span class="flag">EG</span>
            <div>
              <div class="strong">{{ 'مصر · حزمة قوانين' | t: 'Egypt · rule pack' }} {{ year }}</div>
              <div class="caption">{{ 'قانون العمل 14/2025 · تأمينات 148/2019 · ضريبة الدخل 91/2005' | t: 'Labour Law 14/2025 · Insurance 148/2019 · Income Tax 91/2005' }}</div>
            </div>
          </div>
          <div class="kv">
            <div>
              <span>{{ 'الحد الأدنى للأجور' | t: 'Minimum wage' }}</span>
              <span>
                {{ fmt(minWageNow()?.data?.['monthly']) }} {{ 'ج' | t: 'EGP' }}
                @if (minWageNext(); as n) { · <b class="next">{{ fmt(n.data['monthly']) }} {{ 'من' | t: 'from' }} {{ n.from | d: 'day' }} {{ n.from.slice(0, 4) }}</b> }
              </span>
            </div>
            <div><span>{{ 'أجر الاشتراك التأميني' | t: 'Insurable wage' }}</span><span>{{ fmt(si()?.['minInsurableWage']) }} – {{ fmt(si()?.['maxInsurableWage']) }} {{ 'ج' | t: 'EGP' }}</span></div>
            <div><span>{{ 'نسب التأمينات' | t: 'Insurance rates' }}</span><span>{{ pct(si()?.['employeeRate']) }} {{ 'موظف' | t: 'employee' }} · {{ pct(si()?.['employerRate']) }} {{ 'شركة' | t: 'employer' }}</span></div>
          </div>
          <p class="caption">{{ 'يحدّث فريق بصمة هذه الأرقام فور صدور قرار جديد، ولكل قاعدة تاريخ سريان.' | t: 'The Basma team updates these when a new decree is issued; each rule has an effective date.' }}</p>
        </section>

        <section class="card">
          <h2 class="h3">{{ 'الدوام والصرف' | t: 'Working hours and pay' }}</h2>
          <div class="form-grid">
            <label class="field">
              <span class="label">{{ 'الراحة الأسبوعية' | t: 'Weekly rest' }}</span>
              <select class="input" name="weekend" [(ngModel)]="m().weekend">
                <option value="fri-sat">{{ 'الجمعة والسبت' | t: 'Friday and Saturday' }}</option>
                <option value="fri">{{ 'الجمعة فقط' | t: 'Friday only' }}</option>
                <option value="sat-sun">{{ 'السبت والأحد' | t: 'Saturday and Sunday' }}</option>
                @if (m().weekend === 'custom') { <option value="custom">{{ weekendLabel() }}</option> }
              </select>
            </label>
            <label class="field">
              <span class="label">{{ 'حساب الأجر اليومي' | t: 'Daily wage' }}</span>
              <select class="input" name="divisor" [(ngModel)]="m().dailyDivisor">
                <option [ngValue]="30">{{ 'الشهري ÷ 30' | t: 'Monthly ÷ 30' }}</option>
                <option [ngValue]="26">{{ 'الشهري ÷ 26' | t: 'Monthly ÷ 26' }}</option>
              </select>
            </label>
            <label class="field"><span class="label">{{ 'بداية الدوام' | t: 'Work starts' }}</span><input class="input" type="time" name="start" required [(ngModel)]="m().workStart" /></label>
            <label class="field"><span class="label">{{ 'نهاية الدوام' | t: 'Work ends' }}</span><input class="input" type="time" name="end" required [(ngModel)]="m().workEnd" /></label>
            <label class="field"><span class="label">{{ 'ساعات العمل في اليوم' | t: 'Hours per day' }}</span><input class="input ltr" type="number" min="1" max="12" name="hours" required [(ngModel)]="m().hoursPerDay" /></label>
            <label class="field">
              <span class="label">{{ 'فترة السماح (دقيقة)' | t: 'Grace period (minutes)' }}</span>
              <input class="input ltr" type="number" min="0" max="120" name="grace" required [(ngModel)]="m().graceMinutes" />
              <span class="hint">{{ 'بعدها يُحسب الدخول تأخيرًا' | t: 'Check-ins after this count as late' }}</span>
            </label>
          </div>
          <p class="caption">{{ 'هذه مواعيد من ليس لهم وردية. الورديات والعطلات الرسمية من صفحة الدوام والورديات.' | t: 'These hours apply to employees with no shift. Shifts and holidays are on the Shifts and holidays page.' }}</p>
        </section>

        <section class="card">
          <h2 class="h3">{{ 'الإضافي والغياب' | t: 'Overtime and absence' }}</h2>
          <label class="check"><input type="checkbox" name="otAuto" [(ngModel)]="m().overtimeFromAttendance" />{{ 'احسب الإضافي من الحضور في كشف الرواتب' | t: 'Take overtime hours from attendance in payroll' }}</label>
          <div class="form-grid">
            <label class="field">
              <span class="label">{{ 'أقل إضافي يُحسب (دقيقة)' | t: 'Minimum overtime (minutes)' }}</span>
              <input class="input ltr" type="number" min="0" max="240" name="otMin" required [(ngModel)]="m().overtimeMinMinutes" />
              <span class="hint">{{ 'البقاء بعد الوردية أقل من ذلك لا يُحسب إضافيًا' | t: 'Staying less than this after the shift is not overtime' }}</span>
            </label>
            <label class="field"><span class="label">{{ 'الليل من' | t: 'Night from' }}</span><input class="input" type="time" name="nightStart" required [(ngModel)]="m().nightStart" /></label>
            <label class="field"><span class="label">{{ 'إلى' | t: 'Until' }}</span><input class="input" type="time" name="nightEnd" required [(ngModel)]="m().nightEnd" /></label>
          </div>
          <p class="caption">{{ 'النهاري +35% والليلي +70% وأيام الراحة والعطلات +100% وفقًا للقانون 14/2025. الساعات المكتوبة يدويًا في كشف الرواتب لها الأولوية.' | t: 'Day +35%, night +70%, rest days and holidays +100% under Law 14/2025. Hours typed into a payroll run win.' }}</p>
          <label class="check"><input type="checkbox" name="absence" [(ngModel)]="m().deductAbsence" />{{ 'اخصم يومًا عن كل يوم غياب (يوم عمل بدون بصمة أو إجازة)' | t: 'Deduct a day for each absence (a working day with no check-in and no leave)' }}</label>
        </section>

        <section class="card">
          <h2 class="h3">{{ 'تسجيل الحضور والإجازات' | t: 'Check-in and leave' }}</h2>
          <label class="check"><input type="checkbox" name="remoteWork" [(ngModel)]="m().remoteWork" />{{ 'شركتنا تعمل عن بُعد ولا يوجد مكتب' | t: 'We work remotely, with no office' }}</label>
          @if (m().remoteWork) {
            <p class="caption">{{ 'يسجّل كل موظف حضوره وانصرافه بضغطة واحدة من مكانه، بدون موقع أو سيلفي أو كود. ويُحسب التأخير على مواعيد العمل بشكل عادي.' | t: 'Everyone checks in and out with one tap from wherever they are, with no location, selfie or code. Lateness still follows the working hours.' }}</p>
          } @else {
          <label class="check"><input type="checkbox" name="geoOn" [(ngModel)]="m().geofenceOn" />{{ 'حدّد مكان المكتب للبصمة بالـGPS' | t: 'Set the office location for GPS check-in' }}</label>
          @if (m().geofenceOn) {
            <div class="form-grid">
              <label class="field"><span class="label">{{ 'خط العرض' | t: 'Latitude' }}</span><input class="input ltr" type="number" step="any" min="-90" max="90" name="lat" required [(ngModel)]="m().lat" /></label>
              <label class="field"><span class="label">{{ 'خط الطول' | t: 'Longitude' }}</span><input class="input ltr" type="number" step="any" min="-180" max="180" name="lng" required [(ngModel)]="m().lng" /></label>
              <label class="field"><span class="label">{{ 'نصف القطر (متر)' | t: 'Radius (metres)' }}</span><input class="input ltr" type="number" min="20" max="5000" name="radius" required [(ngModel)]="m().radiusM" /></label>
            </div>
            <div class="geo-actions">
              <button class="btn sm" type="button" (click)="useMyLocation()">{{ 'استخدم مكاني الحالي' | t: 'Use my current location' }}</button>
              <label class="check"><input type="checkbox" name="req" [(ngModel)]="m().requireGeofence" />{{ 'رفض البصمة من خارج المكتب' | t: 'Reject check-ins outside the office' }}</label>
            </div>
          }
          }
          <label class="field">
            <span class="label">{{ 'أيام الإجازة العارضة في السنة' | t: 'Casual leave days a year' }}</span>
            <input class="input ltr" type="number" min="0" max="30" name="casual" required [(ngModel)]="m().casualLeaveDaysPerYear" />
            <span class="hint">{{ 'تُخصم من رصيد السنوية' | t: 'Taken from the annual balance' }}</span>
          </label>
          <label class="check"><input type="checkbox" name="leaveHr" [(ngModel)]="m().leaveHrApproval" />{{ 'بعد موافقة المدير تنتقل الإجازة إلى الموارد البشرية لاعتمادها' | t: 'After the manager approves leave, HR approves it too' }}</label>
        </section>

        <section class="card" id="careers">
          <h2 class="h3">{{ 'صفحة الوظائف العامة' | t: 'Public careers page' }}</h2>
          <label class="check"><input type="checkbox" name="careersOn" [(ngModel)]="m().careersOn" />{{ 'افتح صفحة وظائف للشركة يمكن لأي شخص التقديم منها' | t: 'Turn on a careers page anyone can apply from' }}</label>
          @if (m().careersOn) {
            <label class="field">
              <span class="label">{{ 'عنوان الصفحة' | t: 'Page address' }}</span>
              <div class="slug ltr"><span class="muted">{{ origin }}/careers/</span><input class="input" name="slug" required pattern="[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])" maxlength="40" [(ngModel)]="m().slug" /></div>
              <span class="hint">{{ 'حروف إنجليزية صغيرة وأرقام وشرطة (-). مثال: nile-solutions' | t: 'Lowercase letters, digits and dashes. Example: nile-solutions' }}</span>
            </label>
            <label class="field">
              <span class="label">{{ 'عن الشركة (بالعربية)' | t: 'About the company (Arabic)' }}</span>
              <textarea class="input" name="aboutAr" maxlength="2000" [(ngModel)]="m().aboutAr"></textarea>
            </label>
            <label class="field">
              <span class="label">{{ 'عن الشركة (بالإنجليزية)' | t: 'About the company (English)' }}</span>
              <textarea class="input ltr-text" name="aboutEn" maxlength="2000" [(ngModel)]="m().aboutEn"></textarea>
            </label>
            @if (auth.company()?.slug) {
              <a class="btn sm" [href]="'/careers/' + auth.company()!.slug" target="_blank" rel="noopener">{{ 'افتح الصفحة' | t: 'Open the page' }}</a>
            }
          }
        </section>
      </div>
    </form>
  `,
  styles: `
    .pack { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 10px; background: var(--surface-page); }
    .flag { width: 40px; height: 40px; border-radius: 10px; background: var(--brand-navy); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px; }
    .strong { font-weight: 600; }
    .next { color: var(--warning); }
    .geo-actions { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; }
    .slug { display: flex; align-items: center; gap: 6px; font-size: 14px; }
    .slug .input { flex: 1; min-width: 120px; }
    .ltr-text { direction: ltr; }
  `,
})
export class CompanySettings {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly origin = location.origin;
  private readonly i18n = inject(I18n);

  protected readonly year = new Date().getFullYear();
  protected readonly m = signal<Form>(this.toForm(this.auth.company()));
  protected readonly busy = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly rules = resource({ loader: () => this.api.get<RuleEntry[]>('/rules/EG') });
  private readonly today = new Date().toISOString().slice(0, 10);
  private current(kind: string): RuleEntry | undefined {
    return (this.rules.value() ?? []).filter((r) => r.kind === kind && r.from <= this.today).at(-1);
  }
  protected readonly minWageNow = computed(() => this.current('minimumWage'));
  protected readonly minWageNext = computed(() => (this.rules.value() ?? []).find((r) => r.kind === 'minimumWage' && r.from > this.today));
  protected readonly si = computed(() => this.current('socialInsurance')?.data ?? null);
  protected readonly reviewCount = computed(() => (this.rules.value() ?? []).filter((r) => r.needsReview).length);

  constructor() {
    effect(() => {
      const c = this.auth.company();
      if (c) this.m.set(this.toForm(c));
    });
  }

  protected fmt(v: unknown): string {
    return v === undefined || v === null ? '—' : Number(v).toLocaleString('en-US');
  }
  protected pct(v: unknown): string {
    return v === undefined || v === null ? '—' : `${+(Number(v) * 100).toFixed(2)}%`;
  }
  protected weekendLabel(): string {
    return (this.auth.company()?.settings.weekendDays ?? []).map((d) => this.i18n.t(...WEEKDAYS[d]!)).join(' + ');
  }

  protected useMyLocation(): void {
    navigator.geolocation?.getCurrentPosition(
      (p) => this.m.update((f) => ({ ...f, lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) })),
      () => this.error.set(this.i18n.t('تعذّر الوصول إلى موقعك', 'Could not get your location')),
    );
  }

  protected async save(): Promise<void> {
    const f = this.m();
    this.busy.set(true);
    this.saved.set(false);
    this.error.set(null);
    try {
      const weekendDays = WEEKENDS[f.weekend] ?? this.auth.company()?.settings.weekendDays ?? [5, 6];
      await this.api.patch<Company>('/company', {
        name: f.name.trim(),
        nameEn: f.nameEn.trim() || undefined,
        commercialRegister: f.commercialRegister.trim() || undefined,
        taxCardNumber: f.taxCardNumber.trim() || undefined,
        insuranceNumber: f.insuranceNumber.trim() || undefined,
        slug: f.careersOn && f.slug.trim() ? f.slug.trim().toLowerCase() : null,
        settings: {
          dailyDivisor: Number(f.dailyDivisor),
          hoursPerDay: Number(f.hoursPerDay),
          workStart: f.workStart,
          workEnd: f.workEnd,
          graceMinutes: Number(f.graceMinutes),
          weekendDays,
          remoteWork: f.remoteWork,
          geofence: f.geofenceOn && f.lat !== null && f.lng !== null ? { lat: Number(f.lat), lng: Number(f.lng), radiusM: Number(f.radiusM) } : null,
          requireGeofence: f.geofenceOn && f.requireGeofence,
          casualLeaveDaysPerYear: Number(f.casualLeaveDaysPerYear),
          overtimeFromAttendance: f.overtimeFromAttendance,
          overtimeMinMinutes: Number(f.overtimeMinMinutes),
          nightStart: f.nightStart,
          nightEnd: f.nightEnd,
          deductAbsence: f.deductAbsence,
          leaveHrApproval: f.leaveHrApproval,
          careers: { aboutAr: f.aboutAr.trim(), aboutEn: f.aboutEn.trim() },
        },
      });
      await this.auth.refreshCompany();
      this.saved.set(true);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private toForm(c: Company | null): Form {
    const s = c?.settings;
    const wk = s ? Object.entries(WEEKENDS).find(([, v]) => v.length === s.weekendDays.length && v.every((d) => s.weekendDays.includes(d)))?.[0] : 'fri-sat';
    return {
      name: c?.name ?? '',
      nameEn: c?.nameEn ?? '',
      commercialRegister: c?.commercialRegister ?? '',
      taxCardNumber: c?.taxCardNumber ?? '',
      insuranceNumber: c?.insuranceNumber ?? '',
      dailyDivisor: s?.dailyDivisor ?? 30,
      hoursPerDay: s?.hoursPerDay ?? 8,
      workStart: s?.workStart ?? '09:00',
      workEnd: s?.workEnd ?? '17:00',
      graceMinutes: s?.graceMinutes ?? 15,
      weekend: wk ?? 'custom',
      remoteWork: s?.remoteWork ?? false,
      geofenceOn: !!s?.geofence,
      lat: s?.geofence?.lat ?? null,
      lng: s?.geofence?.lng ?? null,
      radiusM: s?.geofence?.radiusM ?? 150,
      requireGeofence: s?.requireGeofence ?? false,
      casualLeaveDaysPerYear: s?.casualLeaveDaysPerYear ?? 6,
      overtimeFromAttendance: s?.overtimeFromAttendance ?? true,
      overtimeMinMinutes: s?.overtimeMinMinutes ?? 30,
      nightStart: s?.nightStart ?? '19:00',
      nightEnd: s?.nightEnd ?? '07:00',
      deductAbsence: s?.deductAbsence ?? false,
      leaveHrApproval: s?.leaveHrApproval ?? false,
      careersOn: !!c?.slug,
      slug: c?.slug ?? '',
      aboutAr: s?.careers?.aboutAr ?? '',
      aboutEn: s?.careers?.aboutEn ?? '',
    };
  }
}
