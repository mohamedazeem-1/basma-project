import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { Payslip } from './models';

interface Labels {
  lang: 'ar' | 'en';
  t: (ar: string, en: string) => string;
  money: (n: number) => string;
  month: string;
  company: string;
  code: string | null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

/** The payslip as a printable page. The phone's own web view lays out the Arabic, so it shapes correctly. */
export function payslipHtml(s: Payslip, l: Labels): string {
  const { t, money } = l;
  const row = (label: string, value: number, sign = '') => `<tr><td>${esc(label)}</td><td class="n">${sign}${money(value)}</td></tr>`;
  const earnings = [
    row(t(`الأجر الأساسي + البدلات (${s.paidDays} يوم)`, `Basic + allowances (${s.paidDays} days)`), s.fixedPay),
    s.unpaidLeaveDeduction ? row(t(`إجازة بدون راتب (${s.unpaidLeaveDays} يوم)`, `Unpaid leave (${s.unpaidLeaveDays} days)`), s.unpaidLeaveDeduction, '−') : '',
    s.overtime ? row(t('ساعات إضافية', 'Overtime'), s.overtime) : '',
    s.bonus ? row(t('مكافأة', 'Bonus'), s.bonus) : '',
  ].join('');
  const deductions = [
    row(t('التأمينات الاجتماعية (حصة الموظف)', 'Social insurance (employee share)'), s.employeeInsurance),
    row(t('ضريبة كسب العمل', 'Salary tax'), s.incomeTax),
    row(t('صندوق الشهداء', 'Martyrs Fund'), s.martyrsFund),
    s.loanDeduction ? row(t('قسط سلفة', 'Loan instalment'), s.loanDeduction) : '',
    s.penaltyDeduction ? row(t('جزاءات', 'Penalties'), s.penaltyDeduction) : '',
    s.otherDeductions ? row(t('خصومات أخرى', 'Other deductions'), s.otherDeductions) : '',
  ].join('');
  const dir = l.lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${l.lang}" dir="${dir}"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(t('قسيمة مرتب', 'Payslip'))} ${esc(s.period)}</title>
<style>
  @page { margin: 18mm; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, 'Noto Sans Arabic', Tahoma, sans-serif; color: #0e1626; font-size: 13px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #26395f; padding-bottom: 10px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0; color: #26395f; }
  .muted { color: #5b6b85; font-size: 12px; }
  .net { background: #26395f; color: #fff; border-radius: 10px; padding: 14px 16px; margin: 14px 0; display: flex; justify-content: space-between; align-items: center; }
  .net b { font-size: 22px; }
  h2 { font-size: 14px; margin: 18px 0 6px; color: #26395f; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 7px 4px; border-bottom: 1px solid #e3e8f0; }
  td.n { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; direction: ltr; unicode-bidi: isolate; }
  tr.total td { font-weight: 700; border-top: 2px solid #0e1626; border-bottom: 0; }
  footer { margin-top: 22px; font-size: 11px; color: #5b6b85; }
</style></head>
<body>
  <header>
    <div><h1>${esc(t('قسيمة مرتب', 'Payslip'))}</h1><div class="muted">${esc(l.month)}</div></div>
    <div style="text-align:end"><b>${esc(l.company)}</b><div class="muted">${esc(s.employeeName)}${l.code ? ` · ${esc(l.code)}` : ''}</div></div>
  </header>
  <div class="net"><span>${esc(t('صافي المرتب', 'Net pay'))}</span><b dir="ltr">${money(s.net)} ${esc(t('ج.م', 'EGP'))}</b></div>
  <h2>${esc(t('المستحقات', 'Earnings'))}</h2>
  <table>${earnings}<tr class="total"><td>${esc(t('الإجمالي', 'Gross'))}</td><td class="n">${money(s.gross)}</td></tr></table>
  <h2>${esc(t('الاستقطاعات', 'Deductions'))}</h2>
  <table>${deductions}<tr class="total"><td>${esc(t('إجمالي الاستقطاعات', 'Total deductions'))}</td><td class="n">${money(s.totalDeductions)}</td></tr></table>
  <footer>${esc(
    t(
      `الشركة بتدفع كمان ${money(s.employerInsurance)} ج تأمينات (حصة صاحب العمل) على أجر اشتراك ${money(s.insurableWage)} ج. اتعملت من تطبيق بصمة.`,
      `The company also pays EGP ${money(s.employerInsurance)} employer social insurance on an insurable wage of EGP ${money(s.insurableWage)}. Made with Basma.`,
    ),
  )}</footer>
</body></html>`;
}

/** Makes a PDF and opens the share sheet (save to Files, WhatsApp, email). On the web, opens the print dialog. */
export async function sharePayslip(s: Payslip, l: Labels): Promise<void> {
  const html = payslipHtml(s, l);
  if (Platform.OS === 'web') {
    // expo-print on the web prints the whole app page, so print the payslip from its own frame.
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    await new Promise((r) => setTimeout(r, 150));
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 60_000);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${l.t('قسيمة', 'Payslip')} ${s.period}` });
  } else {
    await Print.printAsync({ uri });
  }
}
