import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';
import { Site } from '../core/site';
import { I18n, TPipe } from '../core/i18n';
import { AUTH_FORM_STYLES, AuthLayout } from './auth-layout';

/** Company sign-up: creates the company and its owner account. */
@Component({
  selector: 'app-signup',
  imports: [FormsModule, RouterLink, TPipe, AuthLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      <form (ngSubmit)="submit()" #f="ngForm">
        <h2>{{ 'سجّل شركتك' | t: 'Register your company' }}</h2>
        <span class="sub">{{ 'ستكون صاحب الحساب ويمكنك إضافة فريقك لاحقًا' | t: 'You will own the account and can add your team later' }}</span>
        <span class="trial">{{ site.free() ? i18n.t('مجاني بكل المميزات في فترة الإطلاق، بدون بطاقة دفع.', 'Free with every feature during the launch period, no card needed.') : i18n.t('14 يومًا تجربة مجانية للباقة الاحترافية، بدون بطاقة دفع.', '14-day free trial of the Pro plan, no card needed.') }}</span>
        <label class="field">
          <span class="label">{{ 'اسم الشركة بالعربية' | t: 'Company name (Arabic)' }}</span>
          <input class="input" name="companyName" required minlength="2" [(ngModel)]="companyName" />
        </label>
        <label class="field">
          <span class="label">{{ 'اسم الشركة بالإنجليزية' | t: 'Company name (English)' }}</span>
          <input class="input ltr" name="companyNameEn" [(ngModel)]="companyNameEn" />
        </label>
        <label class="field">
          <span class="label">{{ 'اسمك' | t: 'Your name' }}</span>
          <input class="input" name="ownerName" autocomplete="name" required minlength="2" [(ngModel)]="ownerName" />
        </label>
        <label class="field">
          <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
          <input class="input ltr" type="email" name="email" autocomplete="username" required [(ngModel)]="email" />
        </label>
        <label class="field">
          <span class="label">{{ 'كلمة المرور' | t: 'Password' }}</span>
          <input class="input" type="password" name="password" autocomplete="new-password" required minlength="10" [(ngModel)]="password" />
          <span class="hint">{{ '10 أحرف على الأقل' | t: 'At least 10 characters' }}</span>
        </label>
        <label class="check terms">
          <input type="checkbox" name="acceptTerms" required [(ngModel)]="acceptTerms" />
          <span>
            {{ 'أوافق على' | t: 'I agree to the' }}
            <a routerLink="/terms" target="_blank">{{ 'شروط الاستخدام' | t: 'terms of service' }}</a>
            {{ 'و' | t: 'and the' }}
            <a routerLink="/privacy" target="_blank">{{ 'سياسة الخصوصية' | t: 'privacy policy' }}</a>{{ '، وأنني مفوّض بالموافقة نيابة عن الشركة.' | t: ', and I may agree on the company’s behalf.' }}
          </span>
        </label>
        @if (error()) {
          <div class="alert danger" role="alert">{{ error() }}</div>
        }
        <button class="btn primary block" type="submit" [disabled]="busy() || f.invalid">{{ 'ابدأ' | t: 'Get started' }}</button>
        <span class="switch">
          {{ 'لديك حساب؟' | t: 'Already have an account?' }} <a routerLink="/login">{{ 'دخول' | t: 'Sign in' }}</a>
        </span>
      </form>
    </app-auth-layout>
  `,
  styles: [AUTH_FORM_STYLES, '.terms { align-items: flex-start; line-height: 1.6; input { margin-top: 3px; flex-shrink: 0; } } .trial { display: block; background: var(--accent-soft); color: var(--accent-text); border-radius: 10px; padding: 8px 12px; font-size: 13px; font-weight: 600; }'],
})
export class Signup {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly site = inject(Site);

  protected companyName = '';
  protected companyNameEn = '';
  protected ownerName = '';
  protected email = '';
  protected password = '';
  protected acceptTerms = false;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.register({
        companyName: this.companyName,
        ...(this.companyNameEn ? { companyNameEn: this.companyNameEn } : {}),
        ownerName: this.ownerName,
        email: this.email,
        password: this.password,
        locale: this.i18n.lang(),
        acceptTerms: this.acceptTerms,
      });
      await this.router.navigateByUrl('/app/settings');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
