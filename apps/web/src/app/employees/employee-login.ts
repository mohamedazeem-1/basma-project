import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, resource, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { I18n, TPipe } from '../core/i18n';
import { ROLE } from '../core/labels';
import type { Employee, Role } from '../core/models';

interface Login {
  email: string;
  role: Role;
  active: boolean;
  twoFactorEnabled: boolean;
  canManage: boolean;
}

type GivenRole = Exclude<Role, 'owner'>;

/** A password easy to read out loud: no 0/O, 1/l/I. */
export function suggestPassword(): string {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  // 31 letters fit 8 times in a byte; higher bytes are dropped so every letter is as likely.
  const out: string[] = [];
  while (out.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 12) out.push(set[b % 31]!);
  return [out.slice(0, 4), out.slice(4, 8), out.slice(8)].map((p) => p.join('')).join('-');
}

/** The employee's Basma sign-in, for HR: create it, change its role or email, stop it, set a new password. */
@Component({
  selector: 'app-employee-login',
  imports: [FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h3 class="h3">{{ 'حساب على بصمة' | t: 'Basma account' }}</h3>
      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      @if (data.error()) {
        <div class="alert danger" role="alert">{{ loadError() }}</div>
      } @else if (login(); as l) {
        <div class="kv">
          <div><span>{{ 'بريد الدخول' | t: 'Sign-in email' }}</span><span class="ltr">{{ l.email }}</span></div>
          <div><span>{{ 'الدور' | t: 'Role' }}</span><span>{{ roleLabel(l.role) }}</span></div>
          <div><span>{{ 'الحالة' | t: 'Status' }}</span>
            @if (l.active) { <span class="badge success">{{ 'مفعّل' | t: 'On' }}</span> } @else { <span class="badge danger">{{ 'موقوف' | t: 'Stopped' }}</span> }
          </div>
          <div><span>{{ 'التحقق بخطوتين' | t: 'Two-factor sign-in' }}</span><span>{{ l.twoFactorEnabled ? ('مفعّل' | t: 'On') : ('غير مفعّل' | t: 'Off') }}</span></div>
        </div>
        @if (l.canManage) {
          <div class="buttons">
            @if (l.active) {
              <button class="btn sm" type="button" [disabled]="busy()" (click)="openPassword()">{{ 'كلمة مرور جديدة' | t: 'New password' }}</button>
            }
            <button class="btn sm" type="button" [disabled]="busy()" (click)="openEdit(l)">{{ 'تغيير الدور أو البريد' | t: 'Change role or email' }}</button>
            @if (l.twoFactorEnabled) {
              <button class="btn sm" type="button" [disabled]="busy()" (click)="twoFactorOff()">{{ 'إيقاف التحقق بخطوتين' | t: 'Turn off two-factor' }}</button>
            }
            @if (l.active) {
              <button class="btn sm ghost-danger" type="button" [disabled]="busy()" (click)="setActive(false)">{{ 'إيقاف الحساب' | t: 'Stop account' }}</button>
            } @else if (employee().status === 'active') {
              <button class="btn sm primary" type="button" [disabled]="busy()" (click)="setActive(true)">{{ 'تفعيل الحساب' | t: 'Turn on' }}</button>
            }
          </div>
        } @else {
          <span class="caption">{{ mine() ? ('هذا حسابك. عدّله من «حسابي والأمان».' | t: 'This is your own account. Change it from Account and security.') : ('صاحب الشركة فقط يمكنه تعديل هذا الحساب.' | t: 'Only the company owner can change this account.') }}</span>
        }
      } @else if (data.hasValue()) {
        <span class="caption">{{ 'هذا الموظف ليس لديه حساب، لذلك لن يتمكن من تسجيل الحضور أو رؤية راتبه من الموقع.' | t: 'No account, so this employee cannot check in or see their pay on the website.' }}</span>
        @if (employee().status === 'active') {
          <div class="buttons"><button class="btn sm primary" type="button" (click)="openCreate()">{{ 'أنشئ له حسابًا' | t: 'Create an account' }}</button></div>
        }
      } @else {
        <span class="caption">{{ 'جارٍ التحميل…' | t: 'Loading…' }}</span>
      }
    </section>

    <dialog #accountDialog class="card dialog">
      <form (ngSubmit)="save()" #f="ngForm">
        <h2 class="h3">{{ creating() ? ('حساب جديد' | t: 'New account') : ('تعديل الحساب' | t: 'Change the account') }} · {{ employee().fullName }}</h2>
        <label class="field"><span class="label">{{ 'بريد الدخول' | t: 'Sign-in email' }}</span>
          <input class="input ltr" type="email" name="email" required email maxlength="254" autocomplete="off" [(ngModel)]="form.email" />
        </label>
        <label class="field"><span class="label">{{ 'الدور في بصمة' | t: 'Role in Basma' }}</span>
          <select class="input" name="role" [(ngModel)]="form.role">
            @for (r of roles(); track r) { <option [value]="r">{{ roleLabel(r) }}</option> }
          </select>
          <span class="hint">{{ roleHint(form.role) }}</span>
        </label>
        @if (creating()) {
          <label class="field"><span class="label">{{ 'كلمة مرور مبدئية' | t: 'Initial password' }}</span>
            <input class="input ltr" type="text" name="password" required minlength="10" maxlength="200" autocomplete="off" [(ngModel)]="form.password" />
            <span class="hint">{{ 'انسخها وأرسلها للموظف. سيغيّرها عند أول دخول.' | t: 'Copy it and send it to the employee. They should change it after signing in.' }}</span>
          </label>
        } @else {
          <span class="caption">{{ 'بعد الحفظ سيحتاج الموظف لتسجيل الدخول من جديد.' | t: 'The employee will need to sign in again after you save.' }}</span>
        }
        @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
        <div class="row-end">
          <button class="btn" type="button" (click)="accountDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
          <button class="btn primary" type="submit" [disabled]="busy() || f.invalid">{{ 'احفظ' | t: 'Save' }}</button>
        </div>
      </form>
    </dialog>

    <dialog #passwordDialog class="card dialog">
      <form (ngSubmit)="savePassword()" #p="ngForm">
        <h2 class="h3">{{ 'كلمة مرور جديدة' | t: 'New password' }} · {{ employee().fullName }}</h2>
        @if (passwordSaved()) {
          <div class="alert success" role="status">{{ 'تم التغيير. أرسلها للموظف، لن تظهر مرة أخرى بعد الإغلاق.' | t: 'Changed. Send it to the employee; it will not be shown again.' }}</div>
          <code class="secret ltr">{{ newPassword }}</code>
          <div class="row-end"><button class="btn primary" type="button" (click)="passwordDialog.close()">{{ 'تم' | t: 'Done' }}</button></div>
        } @else {
          <label class="field"><span class="label">{{ 'كلمة المرور' | t: 'Password' }}</span>
            <input class="input ltr" type="text" name="newPassword" required minlength="10" maxlength="200" autocomplete="off" [(ngModel)]="newPassword" />
            <span class="hint">{{ 'سيخرج الموظف من كل أجهزته ويدخل بها.' | t: 'The employee is signed out everywhere and signs in with it.' }}</span>
          </label>
          @if (formError()) { <div class="alert danger" role="alert">{{ formError() }}</div> }
          <div class="row-end">
            <button class="btn" type="button" (click)="passwordDialog.close()">{{ 'إلغاء' | t: 'Cancel' }}</button>
            <button class="btn primary" type="submit" [disabled]="busy() || p.invalid">{{ 'غيّرها' | t: 'Change it' }}</button>
          </div>
        }
      </form>
    </dialog>
  `,
  styles: `
    .buttons, .row-end { display: flex; flex-wrap: wrap; gap: 8px; }
    .row-end { justify-content: flex-end; }
    .dialog { border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); width: min(480px, calc(100vw - 32px)); padding: 20px; }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.5); }
    form { display: flex; flex-direction: column; gap: 14px; }
    .secret { display: block; padding: 12px; border: 1px dashed var(--line); border-radius: 8px; font-size: 18px; text-align: center; user-select: all; overflow-wrap: anywhere; }
  `,
})
export class EmployeeLogin {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);

  readonly employee = input.required<Employee>();
  /** The employee record changed (it now has an account). */
  readonly changed = output<void>();

  protected readonly data = resource({ params: () => this.employee().id, loader: ({ params }) => this.api.get<{ login: Login | null }>(`/employees/${params}/login`) });
  protected readonly login = computed(() => (this.data.hasValue() ? this.data.value().login : null));
  protected readonly loadError = computed(() => errorMessage(this.data.error()));
  protected readonly mine = computed(() => this.employee().id === this.auth.user()?.employeeId);
  protected readonly roles = computed<GivenRole[]>(() => (this.auth.hasRole('owner') ? ['employee', 'manager', 'accountant', 'hr'] : ['employee', 'manager', 'accountant']));

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly passwordSaved = signal(false);
  protected form: { email: string; role: Role; password: string } = { email: '', role: 'employee', password: '' };
  protected newPassword = '';

  private readonly accountDialog = viewChild.required<ElementRef<HTMLDialogElement>>('accountDialog');
  private readonly passwordDialog = viewChild.required<ElementRef<HTMLDialogElement>>('passwordDialog');

  protected roleLabel(r: Role): string {
    return this.i18n.t(...ROLE[r]);
  }

  protected roleHint(r: Role): string {
    const hints: Record<Role, [string, string]> = {
      owner: ['', ''],
      hr: ['يرى ويعدّل كل الموظفين والرواتب والإعدادات.', 'Sees and changes all employees, pay and settings.'],
      accountant: ['يرى الموظفين والرواتب، دون تعديل بيانات الموظفين.', 'Sees employees and payroll, without editing employees.'],
      manager: ['يتابع فريقه: الحضور والإجازات والمهام، دون الرواتب.', 'Follows their team: attendance, leave and tasks, without pay.'],
      employee: ['يرى بياناته فقط.', 'Sees only their own things.'],
    };
    return this.i18n.t(...hints[r]);
  }

  protected openCreate(): void {
    this.creating.set(true);
    this.formError.set(null);
    this.form = { email: this.employee().email ?? '', role: 'employee', password: suggestPassword() };
    this.accountDialog().nativeElement.showModal();
  }

  protected openEdit(l: Login): void {
    this.creating.set(false);
    this.formError.set(null);
    this.form = { email: l.email, role: l.role, password: '' };
    this.accountDialog().nativeElement.showModal();
  }

  protected openPassword(): void {
    this.passwordSaved.set(false);
    this.formError.set(null);
    this.newPassword = suggestPassword();
    this.passwordDialog().nativeElement.showModal();
  }

  protected save(): Promise<void> {
    const url = `/employees/${this.employee().id}/login`;
    const { email, role, password } = this.form;
    return this.act(this.formError, async () => {
      if (this.creating()) await this.api.post(url, { email: email.trim(), role, password });
      else await this.api.patch(url, { email: email.trim(), role });
      this.accountDialog().nativeElement.close();
    });
  }

  protected savePassword(): Promise<void> {
    return this.act(this.formError, async () => {
      await this.api.post(`/employees/${this.employee().id}/login/password`, { password: this.newPassword });
      this.passwordSaved.set(true);
    });
  }

  protected async setActive(active: boolean): Promise<void> {
    const name = this.employee().fullName;
    if (!active && !confirm(this.i18n.t(`إيقاف حساب ${name}؟ سيخرج فورًا ولن يتمكن من الدخول حتى تعيد تفعيله.`, `Stop ${name}'s account? They are signed out now and cannot sign in until you turn it on.`))) return;
    await this.act(this.error, () => this.api.patch(`/employees/${this.employee().id}/login`, { active }));
  }

  protected async twoFactorOff(): Promise<void> {
    const ok = confirm(
      this.i18n.t(
        'إيقاف التحقق بخطوتين؟ افعل ذلك فقط إذا فقد الموظف موبايله وتأكدت من هويته. سيكون الدخول بكلمة المرور فقط.',
        'Turn off two-factor sign-in? Only if the employee lost their phone and you made sure it is them. Sign-in will need the password only.',
      ),
    );
    if (ok) await this.act(this.error, () => this.api.patch(`/employees/${this.employee().id}/login`, { twoFactorOff: true }));
  }

  private async act(problem: typeof this.error, fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    problem.set(null);
    try {
      await fn();
      this.data.reload();
      this.changed.emit();
    } catch (err) {
      problem.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
