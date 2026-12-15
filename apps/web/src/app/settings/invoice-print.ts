import { ChangeDetectionStrategy, Component, ElementRef, inject, input, resource, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { METHOD_LABELS, type PrintableInvoice } from '../core/billing';
import { DatePipe, I18n, MoneyPipe, TPipe } from '../core/i18n';
import { elementPdf } from '../core/pdf';
import { PdfButton } from '../shared/pdf-button';

const PLAN_NAMES: Record<string, [string, string]> = {
  basic: ['الباقة الأساسية', 'Basic plan'],
  pro: ['الباقة الاحترافية', 'Pro plan'],
  enterprise: ['باقة المؤسسات', 'Enterprise plan'],
};

/** A Basma invoice laid out for printing or saving as PDF. */
@Component({
  selector: 'app-invoice-print',
  imports: [TPipe, DatePipe, MoneyPipe, RouterLink, PdfButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="toolbar no-print">
        <a routerLink="/app/billing" class="btn sm">{{ '→ الفواتير' | t: '← Invoices' }}</a>
        @if (inv.hasValue()) {
          <div class="acts">
            <button type="button" class="btn primary sm" (click)="print()">{{ 'طباعة' | t: 'Print' }}</button>
            <app-pdf-button [small]="true" [make]="pdf" />
          </div>
        }
      </div>
      @if (inv.error(); as e) {
        <div class="alert danger" role="alert">{{ message(e) }}</div>
      } @else if (inv.value(); as v) {
        <article #sheet class="sheet">
          <header>
            <div>
              <h1>{{ 'فاتورة ضريبية' | t: 'Tax invoice' }}</h1>
              <div class="ltr">{{ v.number }}</div>
            </div>
            <div class="seller">
              <b>{{ v.seller.name }}</b>
              @if (v.seller.taxNumber) { <span>{{ 'رقم التسجيل الضريبي' | t: 'Tax registration no.' }}: {{ v.seller.taxNumber }}</span> }
              @if (v.seller.address) { <span>{{ v.seller.address }}</span> }
            </div>
          </header>
          <section class="meta">
            <div>
              <span class="label">{{ 'العميل' | t: 'Customer' }}</span>
              <b>{{ i18n.lang() === 'en' && v.customer.nameEn ? v.customer.nameEn : v.customer.name }}</b>
              @if (v.customer.taxCardNumber) { <span>{{ 'البطاقة الضريبية' | t: 'Tax card' }}: {{ v.customer.taxCardNumber }}</span> }
              @if (v.customer.commercialRegister) { <span>{{ 'السجل التجاري' | t: 'Commercial register' }}: {{ v.customer.commercialRegister }}</span> }
            </div>
            <div>
              <span class="label">{{ 'تاريخ الإصدار' | t: 'Issued' }}</span><b>{{ v.createdAt | d }}</b>
              <span class="label">{{ 'الحالة' | t: 'Status' }}</span>
              <b>{{ (v.status === 'paid' ? 'مدفوعة' : v.status === 'open' ? 'بانتظار الدفع' : 'ملغية') | t: (v.status === 'paid' ? 'Paid' : v.status === 'open' ? 'Awaiting payment' : 'Void') }}</b>
              @if (v.paidAt) { <span>{{ v.paidAt | d }} · {{ method(v.method) }}</span> }
            </div>
          </section>
          <table>
            <thead>
              <tr>
                <th>{{ 'البيان' | t: 'Description' }}</th>
                <th class="num">{{ 'العدد' | t: 'Qty' }}</th>
                <th class="num">{{ 'السعر' | t: 'Unit price' }}</th>
                <th class="num">{{ 'المبلغ' | t: 'Amount' }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  {{ planName(v.plan) }} · {{ (v.cycle === 'annual' ? 'اشتراك سنوي (10 أشهر بسعر 12)' : 'اشتراك شهري') | t: (v.cycle === 'annual' ? 'Annual subscription (12 months for the price of 10)' : 'Monthly subscription') }}
                  <div class="muted">{{ v.periodStart | d }} → {{ v.periodEnd | d }} · {{ i18n.t(v.employees + ' موظف نشط', v.employees + ' active employees') }}</div>
                </td>
                <td class="num">{{ v.billedEmployees }} × {{ v.cycle === 'annual' ? 10 : 1 }}</td>
                <td class="num">{{ v.unitPrice | money }}</td>
                <td class="num">{{ v.subtotal | money }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr><td colspan="3">{{ 'الإجمالي قبل الضريبة' | t: 'Subtotal' }}</td><td class="num">{{ v.subtotal | money }}</td></tr>
              <tr><td colspan="3">{{ i18n.t('ضريبة القيمة المضافة ' + pct(v.vatRate) + '%', 'VAT ' + pct(v.vatRate) + '%') }}</td><td class="num">{{ v.vat | money }}</td></tr>
              <tr class="total"><td colspan="3">{{ 'الإجمالي (ج.م)' | t: 'Total (EGP)' }}</td><td class="num">{{ v.total | money }}</td></tr>
            </tfoot>
          </table>
          <p class="muted small">
            @switch (v.etaStatus) {
              @case ('valid') { {{ 'الفاتورة مسجّلة في منظومة الفاتورة الإلكترونية.' | t: 'Registered with the ETA e-invoice system.' }} }
              @case ('pending') { {{ 'ستُسجَّل في منظومة الفاتورة الإلكترونية لمصلحة الضرائب.' | t: 'Will be registered with the Tax Authority e-invoice system.' }} }
              @default { }
            }
          </p>
        </article>
      } @else {
        <div class="skeleton" style="height: 400px"></div>
      }
    </div>
  `,
  styles: `
    .toolbar { display: flex; justify-content: space-between; margin-bottom: 16px; }
    .acts { display: flex; gap: 8px; align-items: flex-start; }
    .sheet { background: #fff; color: #111; border: 1px solid var(--line); border-radius: 12px; padding: 32px; max-width: 820px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #111; padding-bottom: 16px; }
    h1 { margin: 0 0 4px; font-size: 26px; }
    .seller, .meta > div { display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
    .meta { display: flex; justify-content: space-between; gap: 24px; margin: 20px 0; }
    .label { font-size: 12px; color: #666; margin-top: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #ddd; text-align: start; }
    th { background: #f4f6f8; }
    .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    tfoot td { border: 0; padding: 6px 8px; }
    tfoot .total td { font-weight: 700; font-size: 16px; border-top: 2px solid #111; }
    .muted { color: #666; font-size: 12px; }
    .small { margin-top: 20px; }
    .ltr { direction: ltr; unicode-bidi: plaintext; }
    @media print {
      .no-print { display: none !important; }
      .sheet { border: 0; padding: 0; }
    }
  `,
})
export class InvoicePrint {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  readonly id = input.required<string>();
  protected readonly inv = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<PrintableInvoice>(`/billing/invoices/${params}`) });

  protected planName(p: string): string {
    const [ar, en] = PLAN_NAMES[p] ?? [p, p];
    return this.i18n.t(ar, en);
  }

  protected method(m: string | null): string {
    const [ar, en] = (m && METHOD_LABELS[m]) || ['—', '—'];
    return this.i18n.t(ar, en);
  }

  protected pct(rate: number): number {
    return Math.round(rate * 10000) / 100;
  }

  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  protected readonly pdf = (): Promise<void> =>
    elementPdf(this.sheet()!.nativeElement, `${this.i18n.t('فاتورة', 'Invoice')} ${this.inv.value()!.number}`);

  protected print(): void {
    window.print();
  }

  protected message(e: unknown): string {
    return errorMessage(e);
  }
}
