import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { DatePipe, formatMoney, I18n, TPipe } from '../core/i18n';
import { ROLE } from '../core/labels';
import type { Role } from '../core/models';

export interface AuditRow {
  seq: number;
  at: string;
  actorName: string | null;
  actorRole: Role | null;
  action: string;
  entity: 'employee' | 'payroll' | 'company' | 'shift' | 'holiday' | 'loan' | 'penalty' | 'asset' | 'requisition';
  entityId: string | null;
  entityLabel: string | null;
  changes: Record<string, unknown> | null;
}

export interface AuditFilter {
  entity?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

const ACTION: Record<string, [string, string]> = {
  'employee.create': ['أضاف موظفًا', 'Added an employee'],
  'employee.update': ['عدّل بيانات موظف', 'Edited an employee'],
  'employee.terminate': ['أنهى خدمة موظف', 'Ended employment'],
  'login.create': ['أنشأ حسابًا لموظف', 'Created a sign-in'],
  'login.update': ['غيّر حساب موظف', 'Changed a sign-in'],
  'login.password': ['غيّر كلمة مرور موظف', 'Set a new password'],
  'employee.export': ['نزّل بيانات موظف', 'Downloaded employee data'],
  'payroll.calculate': ['حسب كشف الرواتب', 'Calculated payroll'],
  'payroll.recalculate': ['أعاد حساب كشف الرواتب', 'Recalculated payroll'],
  'payroll.approve': ['اعتمد كشف الرواتب', 'Approved payroll'],
  'payroll.bank_file': ['نزّل ملف البنك', 'Downloaded the bank file'],
  'payroll.insurance_file': ['نزّل ملف التأمينات', 'Downloaded the insurance file'],
  'payroll.tax_file': ['نزّل ملف ضريبة كسب العمل', 'Downloaded the salary tax file'],
  'employee.raise': ['طبّق العلاوة السنوية', 'Applied the annual raise'],
  'loan.create': ['أضاف سلفة', 'Added a loan'],
  'loan.cancel': ['أوقف سلفة', 'Stopped a loan'],
  'penalty.create': ['أضاف جزاء', 'Added a penalty'],
  'penalty.cancel': ['ألغى جزاء', 'Cancelled a penalty'],
  'company.update': ['غيّر إعدادات الشركة', 'Changed company settings'],
  'shift.create': ['أنشأ وردية', 'Created a shift'],
  'shift.update': ['عدّل وردية', 'Edited a shift'],
  'shift.delete': ['حذف وردية', 'Deleted a shift'],
  'holiday.import': ['أضاف العطلات الرسمية المقترحة', 'Added the suggested holidays'],
  'holiday.create': ['أضاف عطلة رسمية', 'Added a holiday'],
  'holiday.update': ['عدّل عطلة رسمية', 'Edited a holiday'],
  'holiday.delete': ['حذف عطلة رسمية', 'Deleted a holiday'],
  'contract.create': ['سجّل عقد عمل', 'Recorded a contract'],
  'asset.create': ['أضاف عهدة', 'Added an asset'],
  'asset.update': ['عدّل عهدة', 'Edited an asset'],
  'asset.assign': ['سلّم عهدة', 'Handed over an asset'],
  'asset.return': ['استلم عهدة مُرجعة', 'Took an asset back'],
  'announcement.create': ['نشر إعلان', 'Posted an announcement'],
  'announcement.delete': ['حذف إعلان', 'Deleted an announcement'],
  'requisition.approve': ['وافق على طلب احتياج', 'Approved a requisition'],
  'requisition.reject': ['رفض طلب احتياج', 'Declined a requisition'],
  'task.delete': ['حذف مهمة', 'Deleted a task'],
};

const FIELD: Record<string, [string, string]> = {
  basicSalary: ['الأساسي', 'Basic salary'],
  allowances: ['البدلات', 'Allowances'],
  insurableWage: ['الأجر التأميني', 'Insurable wage'],
  nationalId: ['الرقم القومي', 'National ID'],
  bankAccount: ['الحساب البنكي', 'Bank account'],
  bankName: ['البنك', 'Bank'],
  fullName: ['الاسم', 'Name'],
  fullNameEn: ['الاسم بالإنجليزية', 'Name (English)'],
  code: ['الكود', 'Code'],
  phone: ['الموبايل', 'Mobile'],
  email: ['البريد الإلكتروني', 'Email'],
  birthDate: ['تاريخ الميلاد', 'Birth date'],
  gender: ['النوع', 'Gender'],
  hasDisability: ['من ذوي الإعاقة', 'Has a disability'],
  hazardousWork: ['عمل خطر', 'Hazardous work'],
  departmentId: ['القسم', 'Department'],
  managerId: ['المدير', 'Manager'],
  jobTitle: ['الوظيفة', 'Job title'],
  hireDate: ['تاريخ التعيين', 'Hire date'],
  lastDay: ['آخر يوم', 'Last day'],
  role: ['الدور', 'Role'],
  active: ['الحساب مفعّل', 'Account on'],
  twoFactor: ['التحقق بخطوتين', 'Two-factor sign-in'],
  terminationType: ['سبب الإنهاء', 'Reason'],
  employees: ['عدد الموظفين', 'Employees'],
  shiftId: ['الوردية', 'Shift'],
  effectiveDate: ['من تاريخ', 'Effective'],
  kind: ['النوع', 'Type'],
  amount: ['المبلغ', 'Amount'],
  installment: ['القسط', 'Instalment'],
  startPeriod: ['أول شهر', 'First month'],
  paid: ['تم الخصم', 'Taken'],
  remaining: ['المتبقي', 'Left'],
  incidentDate: ['تاريخ المخالفة', 'Incident date'],
  period: ['شهر كشف الرواتب', 'Payroll month'],
  reason: ['السبب', 'Reason'],
  days: ['أيام', 'Days'],
  investigated: ['تم سماع أقواله', 'Heard'],
  missingInsuranceNumbers: ['بدون رقم تأميني', 'Missing insurance numbers'],
  monthsNotApproved: ['أشهر غير معتمدة', 'Months not approved'],
  startTime: ['من', 'Starts'],
  endTime: ['حتى', 'Ends'],
  breakMinutes: ['الراحة (دقيقة)', 'Break (min)'],
  graceMinutes: ['السماح (دقيقة)', 'Grace (min)'],
  workDays: ['أيام العمل', 'Working days'],
  isActive: ['مفعّلة', 'Active'],
  date: ['التاريخ', 'Date'],
  nameAr: ['الاسم', 'Name'],
  tentative: ['تقديري', 'Estimated'],
  added: ['تمت الإضافة', 'Added'],
  'settings.overtimeFromAttendance': ['الإضافي من الحضور', 'Overtime from attendance'],
  'settings.overtimeMinMinutes': ['أقل إضافي (دقيقة)', 'Minimum overtime (min)'],
  'settings.nightStart': ['بداية الليل', 'Night starts'],
  'settings.nightEnd': ['نهاية الليل', 'Night ends'],
  'settings.deductAbsence': ['خصم الغياب', 'Deduct absence'],
  adjustments: ['تعديلات يدوية', 'Manual adjustments'],
  totals: ['الإجمالي', 'Totals'],
  name: ['اسم الشركة', 'Company name'],
  nameEn: ['الاسم بالإنجليزية', 'Name (English)'],
  commercialRegister: ['السجل التجاري', 'Commercial register'],
  taxCardNumber: ['التسجيل الضريبي', 'Tax registration'],
  insuranceNumber: ['الرقم التأميني', 'Insurance number'],
  slug: ['رابط صفحة الوظائف', 'Careers page address'],
  'settings.dailyDivisor': ['قاسم اليوم', 'Daily divisor'],
  'settings.hoursPerDay': ['ساعات اليوم', 'Hours per day'],
  'settings.workStart': ['بداية الدوام', 'Work starts'],
  'settings.workEnd': ['نهاية الدوام', 'Work ends'],
  'settings.graceMinutes': ['سماحية التأخير', 'Grace minutes'],
  'settings.weekendDays': ['أيام الإجازة الأسبوعية', 'Weekend'],
  'settings.remoteWork': ['الشركة تعمل عن بُعد', 'Remote company'],
  'settings.geofence': ['نطاق الموقع', 'Geofence'],
  'settings.requireGeofence': ['الحضور من الموقع فقط', 'Require geofence'],
  'settings.casualLeaveDaysPerYear': ['أيام العارضة', 'Casual leave days'],
  'settings.careers': ['نبذة صفحة الوظائف', 'Careers page text'],
};

const MONEY_FIELDS = new Set(['basicSalary', 'allowances', 'insurableWage', 'amount', 'installment', 'paid', 'remaining']);

interface Change {
  label: string;
  text: string;
}

/**
 * The audit log as a list: who did what and when. Used on its own screen (with filters) and on
 * an employee's profile (that employee only).
 */
@Component({
  selector: 'app-audit-trail',
  imports: [RouterLink, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <div class="alert danger" role="alert">{{ error() }}</div>
    }
    @if (rows().length) {
      <ol class="trail">
        @for (r of rows(); track r.seq) {
          <li>
            <div class="when">
              <span>{{ r.at | d: 'date' }}</span>
              <span class="caption">{{ r.at | d: 'time' }}</span>
            </div>
            <div class="what">
              <div>
                <strong>{{ r.actorName || ('مستخدم محذوف' | t: 'Deleted user') }}</strong>
                @if (r.actorRole) { <span class="caption"> · {{ role(r.actorRole) }}</span> }
              </div>
              <div>
                {{ action(r.action) }}
                @if (showRecord() && r.entityLabel) {
                  ·
                  @if (link(r); as l) {
                    <a [routerLink]="l">{{ r.entityLabel }}</a>
                  } @else {
                    {{ r.entityLabel }}
                  }
                }
              </div>
              @if (changes(r); as list) {
                @if (list.length) {
                  <ul class="changes">
                    @for (c of list; track c.label) {
                      <li><span class="caption">{{ c.label }}:</span> <bdi>{{ c.text }}</bdi></li>
                    }
                  </ul>
                }
              }
            </div>
          </li>
        }
      </ol>
      @if (next()) {
        <button class="btn more" type="button" [disabled]="busy()" (click)="load(true)">{{ 'عرض الأقدم' | t: 'Show older' }}</button>
      }
    } @else if (!busy()) {
      <p class="caption empty">{{ 'لا يوجد شيء مسجّل هنا بعد' | t: 'Nothing recorded here yet' }}</p>
    }
  `,
  styles: `
    .trail { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .trail > li { display: grid; grid-template-columns: 120px 1fr; gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--line); }
    .trail > li:last-child { border-bottom: 0; }
    .when { display: flex; flex-direction: column; gap: 2px; }
    .what { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .changes { margin: 4px 0 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 2px; }
    .more { align-self: center; margin-top: 12px; }
    .empty { padding: 16px 0; }
    @media (max-width: 600px) { .trail > li { grid-template-columns: 1fr; gap: 6px; } .when { flex-direction: row; gap: 8px; } }
  `,
  host: { style: 'display:flex;flex-direction:column' },
})
export class AuditTrail {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  readonly filter = input<AuditFilter>({});
  /** Show which record each entry is about (off on an employee's own page). */
  readonly showRecord = input(true);

  protected readonly rows = signal<AuditRow[]>([]);
  protected readonly next = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly key = computed(() => JSON.stringify(this.filter()));

  constructor() {
    effect(() => {
      this.key();
      void this.load(false);
    });
  }

  async load(more: boolean): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.api.get<{ items: AuditRow[]; nextBefore: number | null }>('/audit', {
        ...this.filter(),
        ...(more && this.next() ? { before: this.next()! } : {}),
      });
      this.rows.set(more ? [...this.rows(), ...r.items] : r.items);
      this.next.set(r.nextBefore);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected role(r: Role): string {
    return ROLE[r] ? this.i18n.t(...ROLE[r]) : r;
  }

  protected action(a: string): string {
    return ACTION[a] ? this.i18n.t(...ACTION[a]) : a;
  }

  protected link(r: AuditRow): unknown[] | null {
    if (!r.entityId) return null;
    if (r.action.startsWith('announcement.')) return r.action === 'announcement.delete' ? null : ['/app/announcements'];
    if (r.entity === 'asset') return ['/app/assets'];
    if (r.entity === 'requisition') return ['/app/hiring/requisitions'];
    if (r.entity === 'employee') return ['/app/employees', r.entityId];
    if (r.entity === 'payroll') return ['/app/payroll', r.entityId];
    if (r.entity === 'company') return ['/app/settings'];
    if (r.entity === 'shift' || r.entity === 'holiday') return ['/app/schedule'];
    if (r.entity === 'loan' || r.entity === 'penalty') return ['/app/deductions'];
    return null;
  }

  protected changes(r: AuditRow): Change[] {
    if (!r.changes) return [];
    return Object.entries(r.changes).map(([k, v]) => {
      const label = FIELD[k] ? this.i18n.t(...FIELD[k]) : k;
      if (v && typeof v === 'object' && 'changed' in v) return { label, text: this.i18n.t('تم التغيير (القيمة لا تُسجَّل)', 'changed (value not logged)') };
      if (v && typeof v === 'object' && 'from' in v && 'to' in v) {
        const c = v as { from: unknown; to: unknown };
        return { label, text: `${this.value(k, c.from)} ${this.i18n.t('←', '→')} ${this.value(k, c.to)}` };
      }
      return { label, text: this.value(k, v) };
    });
  }

  private value(field: string, v: unknown): string {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? this.i18n.t('نعم', 'yes') : this.i18n.t('لا', 'no');
    if (typeof v === 'number') return MONEY_FIELDS.has(field) ? formatMoney(v) : String(v);
    if (field === 'totals' && typeof v === 'object') {
      const t = v as { net?: number; employees?: number };
      return `${this.i18n.t('الصافي', 'net')} ${formatMoney(t.net)} · ${t.employees ?? 0} ${this.i18n.t('موظف', 'employees')}`;
    }
    if (field === 'role' && typeof v === 'string' && v in ROLE) return this.i18n.t(...ROLE[v as Role]);
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
}
