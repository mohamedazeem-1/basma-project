import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TPipe } from '../core/i18n';
import { Icon } from '../shared/icon';

/** A working day on Basma, from the first punch to payday, shown with the product's own screens. */
@Component({
  selector: 'app-product-day',
  imports: [TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article>
      <div class="words">
        <span class="when">{{ '8:57 الصبح' | t: '8:57 am' }}</span>
        <h3>{{ 'الموظف بيبصم من موبايله' | t: 'People clock in from their phone' }}</h3>
        <p>{{ 'بصمة بتتأكد إنه في مكان الشغل، أو يمسح كود QR على شاشة المكتب. لو النت قطع، البصمة بتتسجل وتتبعت لما يرجع.' | t: 'Basma checks they are at work, or they scan a QR code on the office screen. If the internet drops, the punch is saved and sent later.' }}</p>
        <p>{{ 'التأخير والإضافي والغياب بيتحسبوا من غير ما حد يفتح شيت.' | t: 'Lateness, overtime and absence are worked out without anyone opening a sheet.' }}</p>
      </div>
      <div class="show" aria-hidden="true">
        <div class="phone">
          <span class="cap">{{ 'صباح الخير' | t: 'Good morning' }}</span>
          <b class="who">{{ 'أحمد' | t: 'Ahmed' }}</b>
          <div class="punch">
            <span>{{ 'الأحد 13 ديسمبر' | t: 'Sunday 13 December' }}</span>
            <strong>{{ '8:57 ص' | t: '8:57 am' }}</strong>
            <span class="go">{{ 'سجّل حضورك' | t: 'Check in' }}</span>
            <span>{{ 'الدوام من 9:00 ص لـ 5:00 م' | t: 'Hours 9:00 am – 5:00 pm' }}</span>
          </div>
          <div class="ok"><app-icon name="check" [size]="16" />{{ 'اتسجّل حضورك. يومك سعيد!' | t: 'Checked in. Have a good day!' }}</div>
        </div>
      </div>
    </article>

    <article>
      <div class="words">
        <span class="when">{{ '11:20 الصبح' | t: '11:20 am' }}</span>
        <h3>{{ 'الإجازة بتتطلب وتتوافق في دقيقة' | t: 'Leave is asked for and approved in a minute' }}</h3>
        <p>{{ 'المدير بيوصله إشعار، ويشوف الرصيد الباقي قبل ما يوافق. والرصيد بيتخصم لوحده.' | t: 'The manager gets a notification and sees the remaining balance before approving. The balance updates itself.' }}</p>
        <p>{{ 'وخطابات الـ HR وطلبات الاحتياج بتتقدّم من نفس التطبيق.' | t: 'HR letters and hiring requests go through the same app.' }}</p>
      </div>
      <div class="show" aria-hidden="true">
        <div class="sheet">
          <div class="req">
            <span class="av">{{ 'س' | t: 'S' }}</span>
            <div><b>{{ 'سارة محمود' | t: 'Sara Mahmoud' }}</b><span class="cap">{{ 'إجازة اعتيادية · يومين' | t: 'Annual leave · 2 days' }}</span></div>
          </div>
          <div class="line"><span>{{ 'من' | t: 'From' }}</span><b>{{ 'الأربعاء 16 ديسمبر' | t: 'Wednesday 16 December' }}</b></div>
          <div class="line"><span>{{ 'لحد' | t: 'To' }}</span><b>{{ 'الخميس 17 ديسمبر' | t: 'Thursday 17 December' }}</b></div>
          <div class="line"><span>{{ 'الرصيد بعدها' | t: 'Balance after' }}</span><b>{{ '9 أيام' | t: '9 days' }}</b></div>
          <div class="acts"><span class="yes">{{ 'موافقة' | t: 'Approve' }}</span><span>{{ 'رفض' | t: 'Reject' }}</span></div>
        </div>
      </div>
    </article>

    <article>
      <div class="words">
        <span class="when">{{ 'آخر الشهر' | t: 'Payday' }}</span>
        <h3>{{ 'المسير بيطلع من الحضور نفسه' | t: 'Payroll comes straight from attendance' }}</h3>
        <p>{{ 'الأيام والإضافي والسلف والجزاءات داخلين الحساب لوحدهم. تراجع، تعتمد، وتنزّل ملف البنك وملفات التأمينات والضرايب.' | t: 'Days, overtime, loans and penalties are already in. Review, approve, then download the bank, insurance and tax files.' }}</p>
        <p>{{ 'وكل موظف بيشوف قسيمته على موبايله.' | t: 'Each employee sees their payslip on their phone.' }}</p>
      </div>
      <div class="show" aria-hidden="true">
        <div class="sheet wide">
          <div class="line"><b>{{ 'مسير ديسمبر' | t: 'December payroll' }}</b><span class="tag">{{ 'جاهز للاعتماد' | t: 'Ready to approve' }}</span></div>
          <div class="row th"><span>{{ 'الموظف' | t: 'Employee' }}</span><span>{{ 'الإجمالي' | t: 'Gross' }}</span><span>{{ 'الخصومات' | t: 'Deductions' }}</span><span>{{ 'الصافي' | t: 'Net' }}</span></div>
          @for (p of people; track p.en) {
            <div class="row"><span>{{ p.ar | t: p.en }}</span><span>{{ p.gross }}</span><span>{{ p.cut }}</span><b>{{ p.net }}</b></div>
          }
          <div class="acts"><span class="yes">{{ 'اعتمد المسير' | t: 'Approve payroll' }}</span><span><app-icon name="download" [size]="16" />{{ 'ملف البنك' | t: 'Bank file' }}</span></div>
        </div>
      </div>
    </article>
  `,
  styles: `
    :host { display: block; }
    article { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(28px, 6vw, 88px); align-items: center; padding: 36px 0; }
    article:nth-child(even) .show { order: -1; }
    .when { display: inline-block; font-size: 15px; font-weight: 700; color: var(--accent-text); padding-bottom: 4px; border-bottom: 3px solid var(--brand-amber); }
    h3 { font-size: clamp(22px, 2.6vw, 30px); line-height: 1.45; margin: 16px 0 10px; }
    p { margin: 0 0 10px; color: var(--ink-muted); font-size: 16px; line-height: 1.85; max-width: 46ch; }
    .show { display: flex; justify-content: center; background: var(--surface-sunken); border-radius: 20px; padding: 36px 20px; min-width: 0; overflow: hidden; }
    .cap { display: block; font-size: 13px; color: var(--ink-muted); }

    .phone { width: 270px; margin-bottom: -60px; padding: 26px 16px 70px; border: 7px solid color-mix(in srgb, var(--line-strong) 40%, #0e1626); border-radius: 34px; background: var(--surface-page); display: flex; flex-direction: column; }
    .who { font-size: 18px; margin-bottom: 12px; }
    .punch { display: flex; flex-direction: column; gap: 8px; padding: 16px; border-radius: 16px; background: var(--brand-block); color: #c9d3e3; font-size: 13px; }
    .punch strong { font-size: 28px; line-height: 34px; color: #fff; }
    .go { text-align: center; padding: 10px; border-radius: 10px; background: #2dd4bf; color: #1b2a4a; font-weight: 700; font-size: 15px; }
    .ok { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: var(--success-soft); color: var(--success); font-weight: 600; font-size: 13px; }

    .sheet { width: 100%; max-width: 340px; padding: 20px; border-radius: 16px; background: var(--surface-card); box-shadow: var(--shadow-pop); font-size: 14px; }
    .sheet.wide { max-width: 440px; }
    .req { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .av { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: var(--accent-soft); color: var(--accent-text); font-weight: 700; }
    .line { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
    .line span:not(.tag) { color: var(--ink-muted); }
    .acts { display: flex; gap: 10px; margin-top: 16px; }
    .acts span { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 9px; border: 1px solid var(--line-strong); border-radius: 10px; font-weight: 600; }
    .acts .yes { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
    .tag { padding: 2px 10px; border-radius: 99px; background: var(--warning-soft); color: var(--warning); font-size: 12px; font-weight: 600; }
    .row { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--line); font-variant-numeric: tabular-nums; }
    .th { color: var(--ink-muted); font-size: 12px; }

    @media (max-width: 860px) {
      article { grid-template-columns: minmax(0, 1fr); padding: 28px 0; gap: 20px; }
      article:nth-child(even) .show { order: 0; }
      .show { padding: 28px 14px; }
    }
    @media (max-width: 480px) { .sheet { padding: 16px 14px; font-size: 13px; } }
  `,
})
export class ProductDay {
  /** Examples worked out by libs/payroll-eg for December 2026. */
  protected readonly people = [
    { ar: 'أحمد علي', en: 'Ahmed Ali', gross: '12,000', cut: '2,274.50', net: '9,725.50' },
    { ar: 'سارة محمود', en: 'Sara Mahmoud', gross: '18,000', cut: '3,891.10', net: '14,108.90' },
    { ar: 'كريم حسن', en: 'Karim Hassan', gross: '9,000', cut: '1,409.00', net: '7,591.00' },
  ];
}
