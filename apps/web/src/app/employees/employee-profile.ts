import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { EmployeeDocuments } from './employee-documents';
import { EmployeeLogin } from './employee-login';
import { AuditTrail } from '../settings/audit-trail';
import { EmployeePay } from './employee-pay';
import { EmployeeContracts } from './employee-contracts';
import { EmployeeReports, EmployeeReviews, EmployeeRoles } from './employee-roles';
import { Auth } from '../core/auth';
import { DatePipe, I18n, InitialsPipe, MoneyPipe, TPipe } from '../core/i18n';
import { LEAVE_STATUS, LEAVE_TYPE, TERMINATION } from '../core/labels';
import type { AttendanceRecord, Employee, LeaveBalance, LeaveRequest, TerminationType } from '../core/models';

type Tab = 'overview' | 'attendance' | 'leave' | 'pay' | 'contract' | 'reports' | 'reviews' | 'documents' | 'history';

interface Resignation {
  id: string;
  lastDay: string;
  reason: string | null;
  note: string | null;
  status: 'pending' | 'accepted' | 'withdrawn';
  createdAt: string;
}

const REASON: Record<string, [string, string]> = {
  better_offer: ['فرصة أفضل', 'Better offer'],
  personal: ['ظروف شخصية', 'Personal'],
  travel_study: ['سفر أو دراسة', 'Travel or study'],
  other: ['سبب آخر', 'Other'],
};

/** Screen 02-web-hr/05-employee-profile. */
@Component({
  selector: 'app-employee-profile',
  imports: [RouterLink, TPipe, DatePipe, InitialsPipe, MoneyPipe, EmployeeDocuments, EmployeeLogin, AuditTrail, EmployeePay, EmployeeContracts, EmployeeRoles, EmployeeReports, EmployeeReviews],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'ملف الموظف' | t: 'Employee profile' }}</h1>
          @if (auth.hasRole('owner', 'hr', 'accountant', 'manager')) {
            <span class="breadcrumb"><a routerLink="/app/employees">{{ 'الموظفين' | t: 'Employees' }}</a> / {{ e()?.fullName }}</span>
          }
        </div>
      </header>

      @if (e(); as e) {
        <section class="card hero">
          <span class="avatar lg">{{ e.fullName | initials }}</span>
          <div class="who">
            <h2 class="h2">{{ e.fullName }}</h2>
            <span class="caption">
              {{ e.jobTitle || '—' }}@if (e.departmentName) { · {{ e.departmentName }} }@if (e.managerName) { · {{ 'يتابع' | t: 'reports to' }} {{ e.managerName }} }
            </span>
            <div class="chips">
              @if (e.status === 'active') {
                <span class="badge success">{{ 'نشط' | t: 'Active' }}</span>
              } @else {
                <span class="badge danger">{{ 'ترك الشركة' | t: 'Left' }} {{ e.terminationDate | d }}</span>
              }
              <span class="badge plain">{{ e.code }}</span>
              <span class="badge plain">{{ tenure() }}</span>
            </div>
            <app-employee-roles [employeeId]="e.id" />
          </div>
          @if (isHr() || e.id === auth.user()?.employeeId) {
            <button class="btn" type="button" [disabled]="exporting()" (click)="exportData(e.id)"
              [title]="'نسخة من كل البيانات المحفوظة عن الموظف (قانون حماية البيانات)' | t: 'A copy of everything stored about this employee (data protection law)'">
              {{ 'تنزيل البيانات' | t: 'Download data' }}
            </button>
          }
          @if (isHr() && e.status === 'active') {
            <div class="actions">
              <a class="btn" [routerLink]="['/app/employees', e.id, 'onboarding']">{{ 'قائمة التعيين' | t: 'Onboarding' }}</a>
              <a class="btn" [routerLink]="['/app/employees', e.id, 'edit']">{{ 'تعديل' | t: 'Edit' }}</a>
              <a class="btn ghost-danger" [routerLink]="['/app/employees', e.id, 'offboarding']">{{ 'إنهاء الخدمة' | t: 'End service' }}</a>
            </div>
          }
        </section>

        @if (resignation.value()?.resignation; as r) {
          <div class="alert" [class.warning]="r.status === 'pending'" [class.info]="r.status === 'accepted'" role="status">
            <strong>
              @if (r.status === 'pending') {
                {{ 'قدّم استقالة' | t: 'Handed in a resignation' }}
              } @else {
                {{ 'تم قبول الاستقالة' | t: 'Resignation accepted' }}
              }
              · {{ 'آخر يوم' | t: 'last day' }} {{ r.lastDay | d: 'long' }}
            </strong>
            <span>
              {{ r.createdAt | d }}@if (r.reason) { · {{ reason(r.reason) }} }@if (r.note) { · “{{ r.note }}” }
            </span>
            @if (resignError()) { <span>{{ resignError() }}</span> }
            <div class="alert-actions">
              @if (r.status === 'pending') {
                <button class="btn sm primary" type="button" (click)="acceptResignation(r.id)">{{ 'قبول الاستقالة' | t: 'Accept' }}</button>
              } @else if (e.status === 'active') {
                <a class="btn sm" [routerLink]="['/app/employees', e.id, 'offboarding']">{{ 'ابدأ إنهاء الخدمة' | t: 'Start offboarding' }}</a>
              }
            </div>
          </div>
        }

        <nav class="tabs" role="tablist">
          <button role="tab" [attr.aria-selected]="tab() === 'overview'" (click)="tab.set('overview')">{{ 'نظرة عامة' | t: 'Overview' }}</button>
          <button role="tab" [attr.aria-selected]="tab() === 'attendance'" (click)="tab.set('attendance')">{{ 'الحضور' | t: 'Attendance' }}</button>
          <button role="tab" [attr.aria-selected]="tab() === 'leave'" (click)="tab.set('leave')">{{ 'الإجازات' | t: 'Leave' }}</button>
          @if (seesPay()) {
            <button role="tab" [attr.aria-selected]="tab() === 'pay'" (click)="tab.set('pay')">{{ 'الراتب والسلف' | t: 'Pay and loans' }}</button>
          }
          @if (isHr() || e.id === auth.user()?.employeeId) {
            <button role="tab" [attr.aria-selected]="tab() === 'contract'" (click)="tab.set('contract')">{{ 'العقد والعهد' | t: 'Contract and assets' }}</button>
          }
          @if (isHr() || e.id === auth.user()?.employeeId || (e.managerId && e.managerId === auth.user()?.employeeId)) {
            <button role="tab" [attr.aria-selected]="tab() === 'reports'" (click)="tab.set('reports')">{{ 'التقارير اليومية' | t: 'Daily reports' }}</button>
            <button role="tab" [attr.aria-selected]="tab() === 'reviews'" (click)="tab.set('reviews')">{{ 'التقييمات' | t: 'Reviews' }}</button>
          }
          @if (isHr()) {
            <button role="tab" [attr.aria-selected]="tab() === 'documents'" (click)="tab.set('documents')">{{ 'المستندات' | t: 'Documents' }}</button>
            <button role="tab" [attr.aria-selected]="tab() === 'history'" (click)="tab.set('history')">{{ 'سجل التغييرات' | t: 'Change history' }}</button>
          }
        </nav>

        @if (exportError()) {
          <div class="alert danger" role="alert">{{ exportError() }}</div>
        }
        @switch (tab()) {
          @case ('pay') {
            <app-employee-pay [employeeId]="e.id" />
          }
          @case ('contract') {
            <app-employee-contracts [employee]="e" />
          }
          @case ('reports') {
            <app-employee-reports [employeeId]="e.id" />
          }
          @case ('reviews') {
            <app-employee-reviews [employeeId]="e.id" />
          }
          @case ('history') {
            <section class="card">
              <app-audit-trail [filter]="{ entity: 'employee', entityId: e.id }" [showRecord]="false" />
            </section>
          }
          @case ('overview') {
            <div class="grid-3">
              <section class="card">
                <h3 class="h3">{{ 'البيانات الشخصية' | t: 'Personal details' }}</h3>
                <div class="kv">
                  <div><span>{{ 'الرقم القومي' | t: 'National ID' }}</span><span class="ltr">{{ e.nationalId || '—' }}</span></div>
                  <div><span>{{ 'تاريخ الميلاد' | t: 'Birth date' }}</span><span>{{ e.birthDate | d }}</span></div>
                  <div><span>{{ 'الموبايل' | t: 'Mobile' }}</span><span class="ltr">{{ e.phone || '—' }}</span></div>
                  <div><span>{{ 'البريد' | t: 'Email' }}</span><span class="ltr">{{ e.email || '—' }}</span></div>
                  <div><span>{{ 'البنك' | t: 'Bank' }}</span><span class="ltr">{{ bank() }}</span></div>
                </div>
              </section>
              <section class="card">
                <h3 class="h3">{{ 'الوظيفة' | t: 'Job' }}</h3>
                <div class="kv">
                  <div><span>{{ 'تاريخ التعيين' | t: 'Hire date' }}</span><span>{{ e.hireDate | d }}</span></div>
                  <div><span>{{ 'القسم' | t: 'Department' }}</span><span>{{ e.departmentName || '—' }}</span></div>
                  <div><span>{{ 'المدير المباشر' | t: 'Manager' }}</span><span>{{ e.managerName || '—' }}</span></div>
                  @if (!isHr()) {
                    <div><span>{{ 'حساب على بصمة' | t: 'Basma account' }}</span><span>{{ e.userId ? ('موجود' | t: 'Yes') : ('لا يوجد' | t: 'No') }}</span></div>
                  }
                  @if (e.terminationType) {
                    <div><span>{{ 'سبب الإنهاء' | t: 'Reason for leaving' }}</span><span>{{ termination(e.terminationType) }}</span></div>
                  }
                </div>
              </section>
              @if (isHr()) {
                <app-employee-login [employee]="e" (changed)="employee.reload()" />
              }
              @if (e.basicSalary !== undefined) {
                <section class="card">
                  <h3 class="h3">{{ 'الراتب الشهري' | t: 'Monthly pay' }}</h3>
                  <div class="kv">
                    <div><span>{{ 'الأساسي' | t: 'Basic' }}</span><span>{{ e.basicSalary | money }}</span></div>
                    <div><span>{{ 'البدلات' | t: 'Allowances' }}</span><span>{{ e.allowances | money }}</span></div>
                    <div><span>{{ 'أجر الاشتراك التأميني' | t: 'Insurable wage' }}</span><span>{{ e.insurableWage ?? (e.basicSalary + (e.allowances ?? 0)) | money }}</span></div>
                    <div class="total"><span>{{ 'الإجمالي' | t: 'Total' }}</span><span>{{ e.basicSalary + (e.allowances ?? 0) | money }}</span></div>
                  </div>
                </section>
              }
              <section class="card">
                <h3 class="h3">{{ 'الإجازات' | t: 'Leave' }} {{ balance.value()?.year }}</h3>
                @if (balance.value(); as b) {
                  <div class="kv">
                    <div><span>{{ 'السنوية' | t: 'Annual' }}</span><span>{{ b.available }} {{ 'يوم متبقي من' | t: 'days left of' }} {{ b.entitlement }}</span></div>
                    <div><span>{{ 'المستخدم' | t: 'Used' }}</span><span>{{ b.used }}</span></div>
                    <div><span>{{ 'العارضة' | t: 'Casual' }}</span><span>{{ b.casualUsed }} / {{ b.casualLimit }}</span></div>
                    <div><span>{{ 'آخر إجازة' | t: 'Last leave' }}</span><span>{{ lastLeave()?.startDate | d: 'day' }}</span></div>
                  </div>
                }
              </section>
            </div>
          }
          @case ('attendance') {
            <section class="card">
              <div class="table-wrap">
                <table class="table">
                  <thead><tr>
                    <th>{{ 'اليوم' | t: 'Day' }}</th><th>{{ 'الدخول' | t: 'In' }}</th><th>{{ 'الخروج' | t: 'Out' }}</th>
                    <th>{{ 'ساعات العمل' | t: 'Hours' }}</th><th>{{ 'الحالة' | t: 'Status' }}</th>
                  </tr></thead>
                  <tbody>
                    @for (a of attendance.value(); track a.id) {
                      <tr>
                        <td>{{ a.workDate | d: 'long' }}</td>
                        <td>{{ a.checkIn | d: 'time' }}</td>
                        <td>{{ a.checkOut | d: 'time' }}</td>
                        <td class="num">{{ hours(a.workedMinutes) }}</td>
                        <td>
                          @if (a.lateMinutes > 0) {
                            <span class="badge warning">{{ 'متأخر' | t: 'Late' }} {{ a.lateMinutes }} {{ 'دقيقة' | t: 'min' }}</span>
                          } @else {
                            <span class="badge success">{{ 'في الموعد' | t: 'On time' }}</span>
                          }
                        </td>
                      </tr>
                    } @empty {
                      <tr><td colspan="5" class="empty">{{ 'لا يوجد حضور في آخر 30 يومًا' | t: 'No attendance in the last 30 days' }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
          @case ('documents') {
            <app-employee-documents [employeeId]="e.id" />
          }
          @case ('leave') {
            <section class="card">
              <div class="table-wrap">
                <table class="table">
                  <thead><tr>
                    <th>{{ 'النوع' | t: 'Type' }}</th><th>{{ 'الفترة' | t: 'Period' }}</th><th>{{ 'المدة' | t: 'Days' }}</th><th>{{ 'الحالة' | t: 'Status' }}</th>
                  </tr></thead>
                  <tbody>
                    @for (r of leaves.value(); track r.id) {
                      <tr>
                        <td>{{ leaveType(r) }}</td>
                        <td>{{ r.startDate | d: 'day' }} – {{ r.endDate | d: 'day' }}</td>
                        <td class="num">{{ r.days }}</td>
                        <td><span class="badge" [class]="'badge ' + statusClass(r)">{{ statusLabel(r) }}</span></td>
                      </tr>
                    } @empty {
                      <tr><td colspan="4" class="empty">{{ 'لا توجد طلبات إجازة' | t: 'No leave requests' }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
        }
      } @else if (employee.error()) {
        <div class="alert danger">{{ 'الموظف غير موجود' | t: 'Employee not found' }}</div>
      }
    </div>
  `,
  styles: `
    .hero { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 16px; }
    .who { display: flex; flex-direction: column; gap: 4px; flex-grow: 1; min-width: 0; }
    .actions { display: flex; gap: 12px; }
    .alert-actions { display: flex; gap: 8px; margin-top: 6px; }
  `,
})
export class EmployeeProfile {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  readonly id = input.required<string>();
  protected readonly tab = signal<Tab>('overview');
  protected readonly exporting = signal(false);
  protected readonly exportError = signal<string | null>(null);
  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly seesPay = computed(() => this.auth.hasRole('owner', 'hr', 'accountant'));

  protected readonly employee = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<Employee>(`/employees/${params}`) });
  protected readonly balance = resource({ params: () => this.id(), loader: ({ params }) => this.api.get<LeaveBalance>(`/leave/balance/${params}`) });
  protected readonly attendance = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.get<AttendanceRecord[]>('/attendance', { employeeId: params }),
  });
  protected readonly leaves = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.get<LeaveRequest[]>('/leave/requests', { employeeId: params }),
  });

  protected readonly resignation = resource({
    params: () => (this.isHr() ? this.id() : undefined),
    loader: ({ params }) => this.api.get<{ resignation: Resignation | null }>(`/resignations/employee/${params}`),
  });
  protected readonly resignError = signal<string | null>(null);
  protected readonly e = computed(() => this.employee.value());
  protected readonly lastLeave = computed(() => (this.leaves.value() ?? []).find((r) => r.status === 'approved'));
  protected readonly bank = computed(() => {
    const e = this.e();
    if (!e?.bankAccount) return '—';
    return `${e.bankName ?? ''} ${e.bankAccount.slice(0, 4)} •••• ${e.bankAccount.slice(-4)}`.trim();
  });
  protected readonly tenure = computed(() => {
    const e = this.e();
    if (!e) return '';
    const end = e.terminationDate ? Date.parse(e.terminationDate) : Date.now();
    const months = Math.max(0, Math.floor((end - Date.parse(e.hireDate)) / (30.44 * 86_400_000)));
    const y = Math.floor(months / 12);
    const m = months % 12;
    return this.i18n.lang() === 'ar'
      ? `${y ? `${y} سنة ` : ''}${m ? `${y ? 'و' : ''}${m} شهر ` : ''}في الشركة`.trim()
      : `${y ? `${y}y ` : ''}${m}m at the company`;
  });

  protected reason(r: string): string {
    const l = REASON[r];
    return l ? this.i18n.t(...l) : r;
  }

  protected async exportData(id: string): Promise<void> {
    this.exporting.set(true);
    this.exportError.set(null);
    try {
      await this.api.download(`/employees/${id}/export`, 'basma-employee-data.json');
    } catch (err) {
      this.exportError.set(errorMessage(err));
    } finally {
      this.exporting.set(false);
    }
  }

  protected async acceptResignation(id: string): Promise<void> {
    this.resignError.set(null);
    try {
      await this.api.post(`/resignations/${id}/accept`);
      this.resignation.reload();
    } catch (err) {
      this.resignError.set(errorMessage(err));
    }
  }

  protected hours(minutes: number): string {
    return minutes ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}` : '—';
  }
  protected termination(t: string): string {
    const l = TERMINATION[t as TerminationType];
    return l ? this.i18n.t(...l) : t;
  }
  protected leaveType(r: LeaveRequest): string {
    return this.i18n.t(...LEAVE_TYPE[r.type]);
  }
  protected statusLabel(r: LeaveRequest): string {
    const [ar, en] = LEAVE_STATUS[r.status];
    return this.i18n.t(ar, en);
  }
  protected statusClass(r: LeaveRequest): string {
    return LEAVE_STATUS[r.status][2];
  }
}
