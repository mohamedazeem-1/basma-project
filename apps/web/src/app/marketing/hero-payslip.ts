import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal } from '@angular/core';
import { Api } from '../core/api';
import { I18n, TPipe } from '../core/i18n';

export interface SitePayslip {
  date: string;
  gross: number;
  employeeInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  net: number;
  employerInsurance: number;
  costToCompany: number;
  law: {
    minimumWage: number;
    nextMinimumWage: { from: string; monthly: number } | null;
    maxInsurableWage: number;
    employeeRate: number;
    employerRate: number;
    annualRaise: number;
  };
}

/** A payslip the visitor fills in: type a gross salary, the API works out the rest. */
@Component({
  selector: 'app-hero-payslip',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="paper" [class.busy]="busy()">
      <div class="head">
        <b>{{ 'قسيمة راتب' | t: 'Payslip' }}</b>
        <span>{{ month() }}</span>
      </div>

      <label class="gross">
        <span>{{ 'اكتب الراتب الإجمالي' | t: 'Type a gross salary' }}</span>
        <span class="amount">
          <input inputmode="numeric" maxlength="9" autocomplete="off" [value]="text()" (input)="onInput($any($event.target))" />
          <i>{{ 'ج.م' | t: 'EGP' }}</i>
        </span>
      </label>

      <dl aria-live="polite">
        <div><dt>{{ 'التأمينات (حصة الموظف)' | t: 'Social insurance (employee)' }}</dt><dd>{{ minus(slip()?.employeeInsurance) }}</dd></div>
        <div><dt>{{ 'ضريبة كسب العمل' | t: 'Income tax' }}</dt><dd>{{ minus(slip()?.incomeTax) }}</dd></div>
        <div><dt>{{ 'صندوق الشهداء' | t: 'Martyrs fund' }}</dt><dd>{{ minus(slip()?.martyrsFund) }}</dd></div>
        <div class="net"><dt>{{ 'الصافي للموظف' | t: 'Net pay' }}</dt><dd>{{ money(slip()?.net) }}</dd></div>
        <div class="cost"><dt>{{ 'تكلفته على الشركة بالتأمينات' | t: 'Cost to the company with insurance' }}</dt><dd>{{ money(slip()?.costToCompany) }}</dd></div>
      </dl>

      @if (failed()) {
        <p class="note">{{ 'تعذّر الحساب الآن. حاول مرة أخرى بعد قليل.' | t: 'We cannot work it out right now. Try again shortly.' }}</p>
      } @else if (belowMinimum(); as min) {
        <p class="note warn">{{ i18n.t('هذا أقل من الحد الأدنى للأجور: ' + whole(min) + ' ج.م', 'This is below the minimum wage: EGP ' + whole(min)) }}</p>
      } @else {
        <p class="note">{{ 'حساب تقديري لشهر كامل، بدون بدلات معفاة أو خصومات.' | t: 'An estimate for a full month, without exempt allowances or deductions.' }}</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; filter: drop-shadow(0 24px 40px rgba(5, 12, 28, 0.45)); }
    /* Paper stays white in dark mode: it is a printed slip. The torn edge is the mask. */
    .paper { color-scheme: light; color: #1b2a4a; background: #fff; border-radius: 10px 10px 0 0; padding: 24px 26px 34px;
      mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 18px 100%; }
    .head { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 14px; border-bottom: 2px solid #1b2a4a; }
    .head b { font-size: 19px; }
    .head span { font-size: 14px; color: #5b6b82; }
    .gross { display: flex; flex-direction: column; gap: 6px; margin: 18px 0 8px; font-size: 14px; font-weight: 600; }
    .amount { display: flex; align-items: center; gap: 8px; border: 2px solid #0f766e; border-radius: 10px; padding: 4px 14px; background: #f1fdfa; }
    .amount:focus-within { outline: 3px solid #99f6e4; }
    input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: inherit; font-size: 30px; line-height: 44px; font-weight: 700; color: #1b2a4a; font-variant-numeric: tabular-nums; }
    i { font-style: normal; font-weight: 500; color: #5b6b82; }
    dl { margin: 0; transition: opacity 0.15s; }
    .busy dl { opacity: 0.45; }
    dl div { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px dashed #c3cedb; font-size: 15px; }
    dt { color: #5b6b82; }
    dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; direction: ltr; }
    .net { align-items: baseline; border-bottom: 0; padding: 14px 0 4px; }
    .net dt { color: #1b2a4a; font-weight: 700; font-size: 17px; }
    .net dd { font-size: 32px; line-height: 40px; font-weight: 700; color: #0f766e; }
    .cost { border: 0; padding: 0; font-size: 13px; }
    .note { margin: 14px 0 0; font-size: 12.5px; line-height: 20px; color: #5b6b82; }
    .warn { color: #92400e; font-weight: 600; }
    @media (max-width: 480px) { .paper { padding: 20px 18px 30px; } .net dd { font-size: 28px; } }
  `,
})
export class HeroPayslip {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  /** Every result, so the page can show the legal figures that came with it. */
  readonly worked = output<SitePayslip>();

  private readonly gross = signal(12000);
  protected readonly text = computed(() => (this.gross() ? this.whole(this.gross()) : ''));
  protected readonly slip = signal<SitePayslip | null>(null);
  protected readonly busy = signal(true);
  protected readonly failed = signal(false);
  protected readonly month = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale, { month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date()),
  );
  protected readonly belowMinimum = computed(() => {
    const s = this.slip();
    return s && s.gross < s.law.minimumWage ? s.law.minimumWage : null;
  });

  constructor() {
    let first = true;
    effect((onCleanup) => {
      const gross = this.gross();
      let stale = false;
      const timer = setTimeout(() => void this.load(gross, () => stale), first ? 0 : 300);
      first = false;
      onCleanup(() => {
        stale = true;
        clearTimeout(timer);
      });
    });
  }

  private async load(gross: number, stale: () => boolean): Promise<void> {
    if (!gross) return;
    this.busy.set(true);
    try {
      const slip = await this.api.get<SitePayslip>('/site/payslip', { gross });
      if (stale()) return;
      this.slip.set(slip);
      this.failed.set(false);
      this.worked.emit(slip);
    } catch {
      if (stale()) return;
      this.slip.set(null);
      this.failed.set(true);
    }
    this.busy.set(false);
  }

  /** Digits only (Arabic digits too), at most a million, shown with separators as typed. */
  protected onInput(input: HTMLInputElement): void {
    const digits = input.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, '');
    const value = Math.min(Number(digits), 1_000_000);
    input.value = value ? this.whole(value) : '';
    if (!value) this.slip.set(null);
    this.gross.set(value);
  }

  protected money(n: number | undefined): string {
    return n === undefined ? '—' : new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  }
  protected whole(n: number): string {
    return new Intl.NumberFormat('en-US').format(n);
  }
  protected minus(n: number | undefined): string {
    return n === undefined ? '—' : `− ${this.money(n)}`;
  }
}
