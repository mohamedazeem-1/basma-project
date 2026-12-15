import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { Api } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { Icon } from '../shared/icon';
import { AuditTrail, type AuditFilter } from './audit-trail';

const ENTITIES: Array<{ value: string; ar: string; en: string }> = [
  { value: '', ar: 'الكل', en: 'All' },
  { value: 'employee', ar: 'الموظفين', en: 'Employees' },
  { value: 'payroll', ar: 'الرواتب', en: 'Payroll' },
  { value: 'company', ar: 'الإعدادات', en: 'Settings' },
  { value: 'shift', ar: 'الورديات', en: 'Shifts' },
  { value: 'holiday', ar: 'العطلات', en: 'Holidays' },
  { value: 'loan', ar: 'السلف', en: 'Loans' },
  { value: 'penalty', ar: 'الجزاءات', en: 'Penalties' },
  { value: 'asset', ar: 'العهد', en: 'Assets' },
  { value: 'requisition', ar: 'طلبات الاحتياج', en: 'Requisitions' },
  { value: 'task', ar: 'المهام', en: 'Tasks' },
];

/**
 * Settings → audit log: every change to pay, payroll approvals, settings and data exports.
 * Read-only; the API refuses edits and checks the hash chain (GET /audit/verify).
 */
@Component({
  selector: 'app-audit-log',
  imports: [TPipe, Icon, AuditTrail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'سجل التغييرات' | t: 'Audit log' }}</h1>
          <span class="caption">{{ 'من غيّر راتبًا، أو اعتمد كشف رواتب، أو عدّل إعدادًا، أو نزّل بيانات موظف، ومتى' | t: 'Who changed pay, approved payroll, edited settings or downloaded employee data, and when' }}</span>
        </div>
        @if (verify.value(); as v) {
          @if (v.ok) {
            <span class="badge success" [title]="'كل سطر مرتبط بالسطر السابق، ولم يُعدَّل أو يُحذف شيء' | t: 'Each entry is chained to the one before; nothing was edited or removed'">
              <app-icon name="shield" [size]="14" /> {{ 'السجل سليم' | t: 'Log intact' }} · {{ v.checked }}
            </span>
          } @else {
            <span class="badge danger">{{ 'يوجد تعديل على السجل من خارج النظام عند السطر' | t: 'Tampered with outside the app at entry' }} {{ v.brokenAt }}</span>
          }
        }
      </header>

      <section class="card">
        <div class="toolbar">
          <div class="chips" role="group">
            @for (e of entities; track e.value) {
              <button class="chip" type="button" [attr.aria-pressed]="entity() === e.value" (click)="entity.set(e.value)">{{ i18n.t(e.ar, e.en) }}</button>
            }
          </div>
          <div class="dates">
            <label class="field"><span class="label">{{ 'من' | t: 'From' }}</span><input class="input" type="date" [value]="from()" (change)="from.set($any($event.target).value)" /></label>
            <label class="field"><span class="label">{{ 'إلى' | t: 'To' }}</span><input class="input" type="date" [value]="to()" (change)="to.set($any($event.target).value)" /></label>
          </div>
        </div>
        <app-audit-trail [filter]="filter()" />
      </section>
    </div>
  `,
  styles: `
    .dates { display: flex; gap: 12px; flex-wrap: wrap; }
    .dates .field { min-width: 150px; }
    .badge { display: inline-flex; align-items: center; gap: 6px; }
  `,
})
export class AuditLog {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly entities = ENTITIES;
  protected readonly entity = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly filter = computed<AuditFilter>(() => ({
    ...(this.entity() ? { entity: this.entity() } : {}),
    ...(this.from() ? { from: this.from() } : {}),
    ...(this.to() ? { to: this.to() } : {}),
  }));
  protected readonly verify = resource({ loader: () => this.api.get<{ ok: boolean; checked: number; brokenAt: number | null }>('/audit/verify') });
}
