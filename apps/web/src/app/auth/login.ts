import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';
import { I18n, TPipe } from '../core/i18n';
import { AUTH_FORM_STYLES, AuthLayout } from './auth-layout';

/** Screen 02-web-hr/02-login. */
@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink, TPipe, AuthLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      <form (ngSubmit)="submit()">
        <h2>{{ 'أهلًا بعودتك' | t: 'Welcome back' }}</h2>
        <span class="sub">{{ 'سجّل الدخول ببريد العمل' | t: 'Sign in with your work email' }}</span>
        @if (!needTotp()) {
          <label class="field">
            <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
            <input class="input ltr" type="email" name="email" autocomplete="username" required [(ngModel)]="email" />
          </label>
          <label class="field">
            <span class="label">{{ 'كلمة المرور' | t: 'Password' }}</span>
            <input class="input" type="password" name="password" autocomplete="current-password" required [(ngModel)]="password" />
          </label>
          <a class="forgot" routerLink="/forgot-password">{{ 'نسيت كلمة المرور؟' | t: 'Forgot your password?' }}</a>
        } @else {
          <label class="field">
            <span class="label">{{ 'كود التحقق من تطبيق المصادقة' | t: 'Code from your authenticator app' }}</span>
            <input class="input ltr" name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required [(ngModel)]="totp" />
          </label>
        }
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <button class="btn primary block" type="submit" [disabled]="busy()">{{ 'دخول' | t: 'Sign in' }}</button>
        <span class="switch">
          {{ 'شركتك ليست على بصمة بعد؟' | t: 'Company not on Basma yet?' }}
          <a routerLink="/signup">{{ 'سجّل شركتك' | t: 'Register your company' }}</a>
        </span>
        <span class="legal">
          <a routerLink="/privacy">{{ 'سياسة الخصوصية' | t: 'Privacy' }}</a> · <a routerLink="/terms">{{ 'شروط الاستخدام' | t: 'Terms' }}</a>
        </span>
      </form>
    </app-auth-layout>
  `,
  styles: `${AUTH_FORM_STYLES}
    .legal { font-size: 13px; text-align: center; color: var(--ink-muted); a { color: var(--ink-muted); } }
    .forgot { font-size: 14px; font-weight: 600; margin-top: -8px; align-self: flex-start; }
  `,
})
export class Login {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  protected email = '';
  protected password = '';
  protected totp = '';
  protected readonly needTotp = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.auth.login(this.email, this.password, this.needTotp() ? this.totp : undefined);
      if (r === 'totp') {
        this.needTotp.set(true);
        return;
      }
      const u = this.auth.user();
      if (u) this.i18n.lang.set(u.locale);
      await this.router.navigateByUrl('/app');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
