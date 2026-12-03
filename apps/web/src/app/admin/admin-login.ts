import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AdminAuth } from '../core/admin-auth';
import { errorMessage } from '../core/api';
import { TPipe } from '../core/i18n';
import { AUTH_FORM_STYLES, AuthLayout } from '../auth/auth-layout';

/** Sign-in for Basma's own staff. The two-factor code is always required. */
@Component({
  selector: 'app-admin-login',
  imports: [FormsModule, TPipe, AuthLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      <form (ngSubmit)="submit()">
        <h2>{{ 'لوحة الأدمن الداخلية' | t: 'Internal admin panel' }}</h2>
        <span class="sub">{{ 'لفريق بصمة بس. الشركات بتدخل من صفحة الدخول العادية.' | t: 'Basma staff only. Companies sign in on the usual page.' }}</span>
        <label class="field">
          <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
          <input class="input ltr" type="email" name="email" autocomplete="username" required [(ngModel)]="email" />
        </label>
        <label class="field">
          <span class="label">{{ 'كلمة المرور' | t: 'Password' }}</span>
          <input class="input" type="password" name="password" autocomplete="current-password" required [(ngModel)]="password" />
        </label>
        <label class="field">
          <span class="label">{{ 'كود التحقق من تطبيق المصادقة' | t: 'Code from your authenticator app' }}</span>
          <input class="input ltr" name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required [(ngModel)]="totp" />
        </label>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <button class="btn primary block" type="submit" [class.busy]="busy()" [disabled]="busy()">{{ 'دخول' | t: 'Sign in' }}</button>
      </form>
    </app-auth-layout>
  `,
  styles: AUTH_FORM_STYLES,
})
export class AdminLogin {
  private readonly auth = inject(AdminAuth);
  private readonly router = inject(Router);

  protected email = '';
  protected password = '';
  protected totp = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.login(this.email, this.password, this.totp.trim());
      await this.router.navigateByUrl('/admin');
    } catch (err) {
      this.error.set(errorMessage(err));
      this.totp = '';
    } finally {
      this.busy.set(false);
    }
  }
}
