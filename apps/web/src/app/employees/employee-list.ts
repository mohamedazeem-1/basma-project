import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, InitialsPipe, TPipe } from '../core/i18n';
import type { Department, Employee } from '../core/models';
import { Icon } from '../shared/icon';

/** Screen 02-web-hr/04-employees. */
@Component({
  selector: 'app-employee-list',
  imports: [RouterLink, TPipe, DatePipe, InitialsPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ 'الموظفين' | t: 'Employees' }}</h1>
          <span class="caption">{{ active().length }} {{ 'موظف في' | t: 'employees in' }} {{ departments.value()?.length ?? 0 }} {{ 'أقسام' | t: 'departments' }}</span>
        </div>
        @if (isHr()) {
          <div class="actions">
            <a class="btn primary" routerLink="/app/employees/new">{{ '+ موظف جديد' | t: '+ New employee' }}</a>
          </div>
        }
      </header>

      <div class="stats">
        <div class="stat"><div class="label">{{ 'كل الموظفين' | t: 'All employees' }}</div><div class="value">{{ active().length }}</div></div>
        <div class="stat">
          <div class="label">{{ 'في فترة التجربة' | t: 'On probation' }}</div>
          <div class="value">{{ probation() }}</div>
          <div class="note muted">{{ 'أول 3 أشهر' | t: 'First 3 months' }}</div>
        </div>
        <div class="stat">
          <div class="label">{{ 'بدون حساب على بصمة' | t: 'Without a Basma account' }}</div>
          <div class="value">{{ noLogin() }}</div>
          @if (noLogin() > 0) {
            <div class="note warn">{{ 'لن يتمكنوا من تسجيل الحضور من الموبايل' | t: 'Cannot check in from the app' }}</div>
          }
        </div>
        <div class="stat">
          <div class="label">{{ 'ينقصهم الرقم القومي' | t: 'Missing national ID' }}</div>
          <div class="value">{{ noNationalId() }}</div>
          @if (noNationalId() > 0) {
            <div class="note danger">{{ 'مطلوب للتأمينات' | t: 'Needed for insurance' }}</div>
          }
        </div>
      </div>

      <section class="card">
        <div class="toolbar">
          <label class="search">
            <app-icon name="search" [size]="18" />
            <input [placeholder]="'ابحث بالاسم أو الكود' | t: 'Search by name or code'" [attr.aria-label]="'ابحث بالاسم أو الكود' | t: 'Search by name or code'"
              [value]="query()" (input)="query.set($any($event.target).value)" />
          </label>
          <div class="chips" role="group">
            <button class="chip" [attr.aria-pressed]="dept() === null" (click)="dept.set(null)">{{ 'الكل' | t: 'All' }}</button>
            @for (d of departments.value(); track d.id) {
              <button class="chip" [attr.aria-pressed]="dept() === d.id" (click)="dept.set(d.id)">{{ d.name }}</button>
            }
            <button class="chip" [attr.aria-pressed]="dept() === 'terminated'" (click)="dept.set('terminated')">{{ 'من تركوا العمل' | t: 'Former' }}</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>{{ 'الموظف' | t: 'Employee' }}</th>
                <th>{{ 'الكود' | t: 'Code' }}</th>
                <th>{{ 'القسم' | t: 'Department' }}</th>
                <th>{{ 'المدير المباشر' | t: 'Manager' }}</th>
                <th>{{ 'تاريخ التعيين' | t: 'Hire date' }}</th>
                <th>{{ 'الحالة' | t: 'Status' }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (e of rows(); track e.id) {
                <tr class="clickable" (click)="open(e)">
                  <td>
                    <a class="person" [routerLink]="['/app/employees', e.id]" (click)="$event.stopPropagation()">
                      <span class="avatar">{{ e.fullName | initials }}</span>
                      <div><span class="name">{{ e.fullName }}</span><span class="sub">{{ e.jobTitle || '—' }}</span></div>
                    </a>
                  </td>
                  <td class="ltr">{{ e.code }}</td>
                  <td>{{ e.departmentName || '—' }}</td>
                  <td>{{ e.managerName || '—' }}</td>
                  <td>{{ e.hireDate | d }}</td>
                  <td>
                    @if (e.status === 'terminated') {
                      <span class="badge">{{ 'ترك الشركة' | t: 'Left' }}</span>
                    } @else if (onProbation(e)) {
                      <span class="badge warning">{{ 'فترة تجربة' | t: 'Probation' }}</span>
                    } @else {
                      <span class="badge success">{{ 'نشط' | t: 'Active' }}</span>
                    }
                  </td>
                  <td><a class="btn ghost" [routerLink]="['/app/employees', e.id]" (click)="$event.stopPropagation()">{{ 'عرض' | t: 'View' }}</a></td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="empty">
                  @if (employees.isLoading()) { {{ 'جارٍ التحميل…' | t: 'Loading…' }} } @else { {{ 'لا يوجد موظفون' | t: 'No employees' }} }
                </td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="table-foot">{{ 'عرض' | t: 'Showing' }} {{ rows().length }} {{ 'من' | t: 'of' }} {{ (employees.value() ?? []).length }}</div>
      </section>
    </div>
  `,
  styles: `.note.warn { color: var(--warning); } .note.danger { color: var(--danger); } .note.muted { font-weight: 400; color: var(--ink-muted); }`,
})
export class EmployeeList {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);

  protected readonly isHr = computed(() => this.auth.hasRole('owner', 'hr'));
  protected readonly query = signal('');
  protected readonly dept = signal<string | null>(null);

  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees', { status: 'all' }) });
  protected readonly departments = resource({ loader: () => this.api.get<Department[]>('/company/departments') });

  protected readonly active = computed(() => (this.employees.value() ?? []).filter((e) => e.status === 'active'));
  protected readonly probation = computed(() => this.active().filter((e) => this.onProbation(e)).length);
  protected readonly noLogin = computed(() => this.active().filter((e) => !e.userId).length);
  protected readonly noNationalId = computed(() => this.active().filter((e) => !e.nationalId).length);

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const d = this.dept();
    return (this.employees.value() ?? []).filter((e) => {
      if (d === 'terminated') {
        if (e.status !== 'terminated') return false;
      } else if (e.status !== 'active' || (d && e.departmentId !== d)) return false;
      return !q || [e.fullName, e.fullNameEn, e.code, e.nationalId].some((v) => v?.toLowerCase().includes(q));
    });
  });

  protected onProbation(e: Employee): boolean {
    return Date.now() - Date.parse(e.hireDate) < 90 * 86_400_000;
  }

  protected open(e: Employee): void {
    void this.router.navigate(['/app/employees', e.id]);
  }
}
