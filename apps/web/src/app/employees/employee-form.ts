import { ChangeDetectionStrategy, Component, computed, effect, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { ROLE } from '../core/labels';
import type { Department, Employee, Role, Shift } from '../core/models';

interface Model {
  code: string;
  fullName: string;
  fullNameEn: string;
  nationalId: string;
  birthDate: string;
  gender: '' | 'male' | 'female';
  phone: string;
  email: string;
  hasDisability: boolean;
  hazardousWork: boolean;
  jobTitle: string;
  departmentId: string;
  managerId: string;
  shiftId: string;
  hireDate: string;
  basicSalary: number | null;
  allowances: number | null;
  insurableWage: number | null;
  insuranceNumber: string;
  bankName: string;
  bankAccount: string;
  createLogin: boolean;
  loginEmail: string;
  loginPassword: string;
  loginRole: Exclude<Role, 'owner'>;
}

const EMPTY: Model = {
  code: '', fullName: '', fullNameEn: '', nationalId: '', birthDate: '', gender: '', phone: '', email: '',
  hasDisability: false, hazardousWork: false, jobTitle: '', departmentId: '', managerId: '', shiftId: '',
  hireDate: new Date().toISOString().slice(0, 10), basicSalary: null, allowances: 0, insurableWage: null, insuranceNumber: '',
  bankName: '', bankAccount: '', createLogin: true, loginEmail: '', loginPassword: '', loginRole: 'employee',
};

const NEW_DEPARTMENT = '__new__';

/** Screen 02-web-hr/06-add-employee (also used to edit). Egyptian fields: national ID, 01x mobile, IBAN. */
@Component({
  selector: 'app-employee-form',
  imports: [FormsModule, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="page" (ngSubmit)="save()" #f="ngForm">
      <header class="page-header">
        <div class="titles">
          <h1 class="h1">{{ id() ? ('تعديل بيانات موظف' | t: 'Edit employee') : ('موظف جديد' | t: 'New employee') }}</h1>
          <span class="breadcrumb">
            <a routerLink="/app/employees">{{ 'الموظفين' | t: 'Employees' }}</a> /
            {{ id() ? m().fullName : ('إضافة' | t: 'Add') }}
          </span>
        </div>
      </header>

      <section class="card">
        <h2 class="h3">{{ 'البيانات الشخصية' | t: 'Personal details' }}</h2>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'الاسم الكامل بالعربية' | t: 'Full name (Arabic)' }}</span>
            <input class="input" name="fullName" required minlength="2" [(ngModel)]="m().fullName" [placeholder]="'كما هو مكتوب في البطاقة' | t: 'As on the ID card'" />
          </label>
          <label class="field">
            <span class="label">{{ 'الاسم بالإنجليزية' | t: 'Name in English' }}</span>
            <input class="input ltr" name="fullNameEn" [(ngModel)]="m().fullNameEn" placeholder="Full name" />
          </label>
          <label class="field">
            <span class="label">{{ 'الرقم القومي' | t: 'National ID' }}</span>
            <input class="input ltr" name="nationalId" inputmode="numeric" maxlength="14" pattern="[23][0-9]{13}" [(ngModel)]="m().nationalId" #nid="ngModel"
              [class.invalid]="nid.invalid && nid.touched" />
            @if (nid.invalid && nid.touched) {
              <span class="error">{{ 'الرقم القومي 14 رقمًا ويبدأ بـ 2 أو 3' | t: 'National ID is 14 digits starting with 2 or 3' }}</span>
            } @else {
              <span class="hint">{{ 'يُؤخذ منه تاريخ الميلاد والنوع' | t: 'Birth date and gender are read from it' }}</span>
            }
          </label>
          <label class="field">
            <span class="label">{{ 'تاريخ الميلاد' | t: 'Birth date' }}</span>
            <input class="input" type="date" name="birthDate" [(ngModel)]="m().birthDate" />
          </label>
          <label class="field">
            <span class="label">{{ 'الموبايل' | t: 'Mobile' }}</span>
            <input class="input ltr" name="phone" inputmode="tel" pattern="01[0125][0-9]{8}" [(ngModel)]="m().phone" placeholder="01x xxxx xxxx" #ph="ngModel" [class.invalid]="ph.invalid && ph.touched" />
            @if (ph.invalid && ph.touched) {
              <span class="error">{{ 'رقم موبايل مصري: 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015' | t: 'Egyptian mobile: 11 digits starting 010, 011, 012 or 015' }}</span>
            }
          </label>
          <label class="field">
            <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
            <input class="input ltr" type="email" name="email" [(ngModel)]="m().email" placeholder="name@company.com" />
          </label>
          <label class="field">
            <span class="label">{{ 'النوع' | t: 'Gender' }}</span>
            <select class="input" name="gender" [(ngModel)]="m().gender">
              <option value="">—</option>
              <option value="male">{{ 'ذكر' | t: 'Male' }}</option>
              <option value="female">{{ 'أنثى' | t: 'Female' }}</option>
            </select>
          </label>
          <div class="field checks">
            <label class="check"><input type="checkbox" name="hasDisability" [(ngModel)]="m().hasDisability" />{{ 'من ذوي الإعاقة' | t: 'Has a disability' }}</label>
            <label class="check"><input type="checkbox" name="hazardousWork" [(ngModel)]="m().hazardousWork" />{{ 'عمل خطر أو منطقة نائية' | t: 'Hazardous work or remote area' }}</label>
          </div>
        </div>
      </section>

      <section class="card">
        <h2 class="h3">{{ 'الوظيفة' | t: 'Job' }}</h2>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'كود الموظف' | t: 'Employee code' }}</span>
            <input class="input ltr" name="code" required [(ngModel)]="m().code" placeholder="E-001" />
          </label>
          <label class="field">
            <span class="label">{{ 'المسمى الوظيفي' | t: 'Job title' }}</span>
            <input class="input" name="jobTitle" [(ngModel)]="m().jobTitle" [placeholder]="'مثلًا: محاسب أول' | t: 'e.g. Senior accountant'" />
          </label>
          <label class="field">
            <span class="label">{{ 'القسم' | t: 'Department' }}</span>
            <select class="input" name="departmentId" [(ngModel)]="m().departmentId">
              <option value="">—</option>
              @for (d of departments.value(); track d.id) {
                <option [value]="d.id">{{ d.name }}</option>
              }
              <option [value]="NEW_DEPARTMENT">{{ '+ قسم جديد…' | t: '+ New department…' }}</option>
            </select>
          </label>
          @if (m().departmentId === NEW_DEPARTMENT) {
            <label class="field">
              <span class="label">{{ 'اسم القسم الجديد' | t: 'New department name' }}</span>
              <input class="input" name="newDepartment" required [(ngModel)]="newDepartment" />
            </label>
          }
          <label class="field">
            <span class="label">{{ 'المدير المباشر' | t: 'Direct manager' }}</span>
            <select class="input" name="managerId" [(ngModel)]="m().managerId">
              <option value="">—</option>
              @for (e of managers(); track e.id) {
                <option [value]="e.id">{{ e.fullName }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'الوردية' | t: 'Shift' }}</span>
            <select class="input" name="shiftId" [(ngModel)]="m().shiftId">
              <option value="">{{ 'مواعيد الشركة العادية' | t: 'Company working hours' }}</option>
              @for (s of shifts.value() ?? []; track s.id) {
                @if (s.isActive || s.id === m().shiftId) {
                  <option [value]="s.id">{{ s.name }} · {{ s.startTime }}–{{ s.endTime }}</option>
                }
              }
            </select>
          </label>
          <label class="field">
            <span class="label">{{ 'تاريخ التعيين' | t: 'Hire date' }}</span>
            <input class="input" type="date" name="hireDate" required [(ngModel)]="m().hireDate" />
          </label>
        </div>
      </section>

      <section class="card">
        <h2 class="h3">{{ 'الراتب والبنك' | t: 'Pay and bank' }}</h2>
        <div class="form-grid">
          <label class="field">
            <span class="label">{{ 'الأساسي (ج.م / شهر)' | t: 'Basic (EGP / month)' }}</span>
            <input class="input ltr" type="number" min="0" step="0.01" name="basicSalary" required [(ngModel)]="m().basicSalary" />
          </label>
          <label class="field">
            <span class="label">{{ 'البدلات الخاضعة للضريبة' | t: 'Taxable allowances' }}</span>
            <input class="input ltr" type="number" min="0" step="0.01" name="allowances" [(ngModel)]="m().allowances" />
          </label>
          <label class="field">
            <span class="label">{{ 'أجر الاشتراك التأميني' | t: 'Insurable wage' }}</span>
            <input class="input ltr" type="number" min="0" step="0.01" name="insurableWage" [(ngModel)]="m().insurableWage" />
            <span class="hint">{{ 'إذا تُرك فارغًا = الأساسي + البدلات. الحد الأدنى والأقصى يُطبَّقان تلقائيًا.' | t: 'Empty = basic + allowances. Legal limits apply automatically.' }}</span>
          </label>
          <label class="field">
            <span class="label">{{ 'الرقم التأميني' | t: 'Social insurance number' }}</span>
            <input class="input ltr" name="insuranceNumber" inputmode="numeric" pattern="\d{4,20}" [(ngModel)]="m().insuranceNumber" />
            <span class="hint">{{ 'يظهر في ملف التأمينات الشهري' | t: 'Goes into the monthly insurance file' }}</span>
          </label>
          <label class="field">
            <span class="label">{{ 'البنك' | t: 'Bank' }}</span>
            <input class="input" name="bankName" [(ngModel)]="m().bankName" placeholder="CIB, NBE, Banque Misr…" />
          </label>
          <label class="field">
            <span class="label">{{ 'رقم الحساب / IBAN' | t: 'Account / IBAN' }}</span>
            <input class="input ltr" name="bankAccount" pattern="[A-Z0-9]{8,34}" [(ngModel)]="m().bankAccount" placeholder="EG38 0019 …" #iban="ngModel" [class.invalid]="iban.invalid && iban.touched" />
            @if (iban.invalid && iban.touched) {
              <span class="error">{{ 'حروف إنجليزية كبيرة وأرقام بدون مسافات' | t: 'Capital letters and digits, no spaces' }}</span>
            }
          </label>
        </div>
      </section>

      @if (!id()) {
        <section class="card">
          <div class="card-head">
            <h2 class="h3">{{ 'حساب على بصمة' | t: 'Basma account' }}</h2>
            <label class="check"><input type="checkbox" name="createLogin" [(ngModel)]="m().createLogin" />{{ 'أنشئ له حسابًا الآن' | t: 'Create it now' }}</label>
          </div>
          @if (m().createLogin) {
            <div class="form-grid">
              <label class="field">
                <span class="label">{{ 'بريد الدخول' | t: 'Sign-in email' }}</span>
                <input class="input ltr" type="email" name="loginEmail" required [(ngModel)]="m().loginEmail" [placeholder]="m().email || 'name@company.com'" />
              </label>
              <label class="field">
                <span class="label">{{ 'كلمة مرور مبدئية' | t: 'Initial password' }}</span>
                <input class="input" type="text" name="loginPassword" required minlength="10" autocomplete="new-password" [(ngModel)]="m().loginPassword" />
                <span class="hint">{{ '10 أحرف على الأقل. أرسلها للموظف ليغيّرها عند أول دخول.' | t: 'At least 10 characters. The employee should change it after signing in.' }}</span>
              </label>
              <label class="field">
                <span class="label">{{ 'الدور في بصمة' | t: 'Role in Basma' }}</span>
                <select class="input" name="loginRole" [(ngModel)]="m().loginRole">
                  @for (r of roles(); track r) {
                    <option [value]="r">{{ roleLabel(r) }}</option>
                  }
                </select>
                <span class="hint">{{ 'يحدد صلاحياته' | t: 'Sets what they can see and do' }}</span>
              </label>
            </div>
          }
        </section>
      }

      @if (error()) {
        <div class="alert danger" role="alert">{{ error() }}</div>
      }
      <div class="form-actions">
        <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'احفظ' | t: 'Save' }}</button>
        <a class="btn" [routerLink]="id() ? ['/app/employees', id()] : '/app/employees'">{{ 'إلغاء' | t: 'Cancel' }}</a>
      </div>
    </form>
  `,
  styles: `.checks { justify-content: flex-end; gap: 10px; }`,
})
export class EmployeeForm {
  private readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  /** Route param: present when editing. */
  readonly id = input<string>();

  protected readonly NEW_DEPARTMENT = NEW_DEPARTMENT;
  /** Only the owner hands out the HR role. */
  protected readonly roles = computed<Array<Exclude<Role, 'owner'>>>(() => (this.auth.hasRole('owner') ? ['employee', 'manager', 'hr', 'accountant'] : ['employee', 'manager', 'accountant']));
  protected readonly m = signal<Model>({ ...EMPTY });
  protected newDepartment = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly departments = resource({ loader: () => this.api.get<Department[]>('/company/departments') });
  protected readonly employees = resource({ loader: () => this.api.get<Employee[]>('/employees') });
  protected readonly shifts = resource({ loader: () => this.api.get<Shift[]>('/shifts') });
  protected readonly managers = computed(() => (this.employees.value() ?? []).filter((e) => e.id !== this.id()));

  private readonly existing = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.get<Employee>(`/employees/${params}`),
  });

  constructor() {
    effect(() => {
      const e = this.existing.value();
      if (!e) return;
      this.m.set({
        ...EMPTY,
        code: e.code, fullName: e.fullName, fullNameEn: e.fullNameEn ?? '', nationalId: e.nationalId ?? '',
        birthDate: e.birthDate ?? '', gender: e.gender ?? '', phone: e.phone ?? '', email: e.email ?? '',
        hasDisability: e.hasDisability, hazardousWork: e.hazardousWork, jobTitle: e.jobTitle ?? '',
        departmentId: e.departmentId ?? '', managerId: e.managerId ?? '', shiftId: e.shiftId ?? '', hireDate: e.hireDate,
        basicSalary: e.basicSalary ?? null, allowances: e.allowances ?? 0, insurableWage: e.insurableWage ?? null, insuranceNumber: e.insuranceNumber ?? '',
        bankName: e.bankName ?? '', bankAccount: e.bankAccount ?? '', createLogin: false,
      });
    });
  }

  protected roleLabel(r: Role): string {
    return this.i18n.t(...ROLE[r]);
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      let departmentId = this.m().departmentId;
      if (departmentId === NEW_DEPARTMENT) {
        departmentId = (await this.api.post<{ id: string }>('/company/departments', { name: this.newDepartment.trim() })).id;
      }
      const m = this.m();
      const opt = (v: string) => (v.trim() ? v.trim() : undefined);
      const body: Record<string, unknown> = {
        code: m.code.trim(),
        fullName: m.fullName.trim(),
        fullNameEn: opt(m.fullNameEn),
        nationalId: opt(m.nationalId),
        birthDate: opt(m.birthDate),
        gender: m.gender || undefined,
        phone: opt(m.phone),
        email: opt(m.email),
        hasDisability: m.hasDisability,
        hazardousWork: m.hazardousWork,
        jobTitle: opt(m.jobTitle),
        departmentId: departmentId || undefined,
        managerId: m.managerId || undefined,
        shiftId: m.shiftId || null,
        hireDate: m.hireDate,
        basicSalary: Number(m.basicSalary),
        allowances: Number(m.allowances ?? 0),
        insurableWage: m.insurableWage === null || (m.insurableWage as unknown) === '' ? undefined : Number(m.insurableWage),
        insuranceNumber: m.insuranceNumber.trim() || (this.id() ? null : undefined),
        bankName: opt(m.bankName),
        bankAccount: opt(m.bankAccount.replace(/\s+/g, '')),
      };
      if (!this.id() && m.createLogin) {
        body['login'] = { email: (m.loginEmail || m.email).trim(), password: m.loginPassword, role: m.loginRole };
      }
      const saved = this.id()
        ? await this.api.patch<Employee>(`/employees/${this.id()}`, body)
        : await this.api.post<Employee>('/employees', body);
      await this.router.navigate(['/app/employees', saved.id]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
