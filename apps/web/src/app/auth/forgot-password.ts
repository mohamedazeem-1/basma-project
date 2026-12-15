import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Site } from '../core/site';
import { I18n, TPipe } from '../core/i18n';
import { AUTH_FORM_STYLES, AuthLayout } from './auth-layout';

const STYLES = `${AUTH_FORM_STYLES}
  .done { display: flex; flex-direction: column; gap: 14px; }
  .done p { font-size: 15px; line-height: 1.7; color: var(--ink-muted); }
`;

/** "Forgot password": asks for the email and sends a one-time link. */
@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterLink, TPipe, AuthLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      @if (site.noResetEmail()) {
        <div class="done">
          <h2>{{ 'نسيت كلمة المرور؟' | t: 'Forgot your password?' }}</h2>
          <p>{{ 'إذا كنت موظفًا: تواصل مع الموارد البشرية في شركتك، وسيضعون لك كلمة مرور جديدة من ملفك خلال ثوانٍ.' | t: 'Employees: ask HR in your company. They can set a new password from your profile in seconds.' }}</p>
          <p>
            @if (site.contactEmail(); as address) {
              {{ 'إذا كنت صاحب الشركة: راسلنا من بريد حسابك، وبعد التأكد من هويتك سنرسل لك رابطًا لاختيار كلمة مرور جديدة:' | t: 'Company owners: write to us from your account email. Once we confirm it is you, we will send you a link to choose a new password:' }}
              <a class="ltr" [href]="'mailto:' + address">{{ address }}</a>
            }
          </p>
          <span class="switch"><a routerLink="/login">{{ 'العودة لتسجيل الدخول' | t: 'Back to sign in' }}</a></span>
        </div>
      } @else if (!sent()) {
        <form (ngSubmit)="submit()">
          <h2>{{ 'نسيت كلمة المرور؟' | t: 'Forgot your password?' }}</h2>
          <span class="sub">{{ 'اكتب بريد العمل وسنرسل لك رابطًا لاختيار كلمة مرور جديدة' | t: 'Enter your work email and we will send you a link to choose a new one' }}</span>
          <label class="field">
            <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
            <input class="input ltr" type="email" name="email" autocomplete="username" required [(ngModel)]="email" />
          </label>
          @if (error()) {
            <div class="alert danger" role="alert">{{ error() }}</div>
          }
          <button class="btn primary block" type="submit" [disabled]="busy() || !email.trim()">{{ 'أرسل الرابط' | t: 'Send the link' }}</button>
          <span class="switch"><a routerLink="/login">{{ 'العودة لتسجيل الدخول' | t: 'Back to sign in' }}</a></span>
        </form>
      } @else {
        <div class="done" role="status">
          <h2>{{ 'تحقق من بريدك الإلكتروني' | t: 'Check your email' }}</h2>
          <p>
            {{ 'إذا كان' | t: 'If' }} <b class="ltr">{{ email.trim() }}</b>
            {{ 'مسجّلًا في بصمة، سيصلك رابط خلال دقيقة. الرابط صالح 30 دقيقة ولمرة واحدة. إذا لم تجده فراجع مجلد الرسائل غير المرغوب فيها (Spam).' | t: 'has a Basma account, a link is on its way. It works once, for 30 minutes. Not there? Look in spam.' }}
          </p>
          <span class="switch"><a routerLink="/login">{{ 'العودة لتسجيل الدخول' | t: 'Back to sign in' }}</a></span>
        </div>
      }
    </app-auth-layout>
  `,
  styles: STYLES,
})
export class ForgotPassword {
  protected readonly site = inject(Site);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  protected email = '';
  protected readonly sent = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.post('/auth/password/forgot', { email: this.email.trim() });
      this.sent.set(true);
    } catch (err) {
      const status = err instanceof HttpErrorResponse ? err.status : 0;
      this.error.set(
        status === 503
          ? this.i18n.t('تغيير كلمة المرور بالبريد غير متاح حاليًا. تواصل مع مسؤول الحساب في شركتك.', 'Password reset by email is not available. Ask your company admin.')
          : status === 429
            ? this.i18n.t('طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', 'Too many tries. Wait a minute and try again.')
            : errorMessage(err),
      );
    } finally {
      this.busy.set(false);
    }
  }
}

/** The page the emailed link opens: choose a new password. */
@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink, TPipe, AuthLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      @if (!token()) {
        <div class="done">
          <h2>{{ 'الرابط غير مكتمل' | t: 'This link is incomplete' }}</h2>
          <p>{{ 'افتح الرابط من البريد مرة أخرى، أو اطلب رابطًا جديدًا.' | t: 'Open the link from the email again, or ask for a new one.' }}</p>
          <a class="btn primary block" routerLink="/forgot-password">{{ 'اطلب رابطًا جديدًا' | t: 'Ask for a new link' }}</a>
        </div>
      } @else if (!done()) {
        <form (ngSubmit)="submit()">
          <h2>{{ 'اختر كلمة مرور جديدة' | t: 'Choose a new password' }}</h2>
          <span class="sub">{{ '10 أحرف على الأقل' | t: 'At least 10 characters' }}</span>
          <label class="field">
            <span class="label">{{ 'كلمة المرور الجديدة' | t: 'New password' }}</span>
            <input class="input" type="password" name="password" autocomplete="new-password" minlength="10" required [(ngModel)]="password" />
          </label>
          <label class="field">
            <span class="label">{{ 'أعد كتابتها' | t: 'Type it again' }}</span>
            <input class="input" type="password" name="confirm" autocomplete="new-password" required [(ngModel)]="confirm" />
          </label>
          @if (error()) {
            <div class="alert danger" role="alert">{{ error() }}</div>
            @if (expired()) {
              <a routerLink="/forgot-password">{{ 'اطلب رابطًا جديدًا' | t: 'Ask for a new link' }}</a>
            }
          }
          <button class="btn primary block" type="submit" [disabled]="busy()">{{ 'حفظ كلمة المرور' | t: 'Save the password' }}</button>
        </form>
      } @else {
        <div class="done" role="status">
          <h2>{{ 'تم تغيير كلمة المرور' | t: 'Password changed' }}</h2>
          <p>{{ 'سجّل الدخول الآن بكلمة المرور الجديدة.' | t: 'Sign in with your new password.' }}</p>
          <a class="btn primary block" routerLink="/login">{{ 'دخول' | t: 'Sign in' }}</a>
        </div>
      }
    </app-auth-layout>
  `,
  styles: STYLES,
})
export class ResetPassword {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);

  /** From ?token= in the emailed link. */
  readonly token = input<string>();
  protected password = '';
  protected confirm = '';
  protected readonly done = signal(false);
  protected readonly busy = signal(false);
  protected readonly expired = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.expired.set(false);
    if (this.password.length < 10) {
      this.error.set(this.i18n.t('يجب أن تكون كلمة المرور 10 أحرف على الأقل.', 'The password needs at least 10 characters.'));
      return;
    }
    if (this.password !== this.confirm) {
      this.error.set(this.i18n.t('كلمتا المرور غير متطابقتين.', 'The two passwords do not match.'));
      return;
    }
    this.busy.set(true);
    try {
      await this.api.post('/auth/password/reset', { token: this.token(), password: this.password });
      this.done.set(true);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 400) {
        this.expired.set(true);
        this.error.set(this.i18n.t('هذا الرابط غير صحيح أو انتهت صلاحيته. اطلب رابطًا جديدًا.', 'This link is wrong or expired. Ask for a new one.'));
      } else {
        this.error.set(errorMessage(err));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
