import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';
import { I18n, TPipe, type Lang } from '../core/i18n';
import { Icon, Logo } from '../shared/icon';

/** Screen 02-web-hr/02-login. */
@Component({
  selector: 'app-login',
  imports: [FormsModule, TPipe, Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <section class="brand">
        <div class="logo"><app-logo [size]="34" /><span>{{ 'بصمة' | t: 'Basma' }}</span></div>
        <div class="pitch">
          <h1>{{ 'شركتك كلها في مكان واحد' | t: 'Your whole company in one place' }}</h1>
          <p>{{ 'الحضور والرواتب والإجازات، وكل إنجاز لموظف بيسيب بصمة في تقييمه.' | t: 'Attendance, payroll and leave — every achievement leaves its mark.' }}</p>
        </div>
        <svg class="arcs" width="420" height="300" viewBox="0 0 420 300" aria-hidden="true">
          <g fill="none" stroke="#2DD4BF" stroke-width="8" stroke-linecap="round" opacity="0.5">
            <path d="M180 300 A30 30 0 0 1 240 300" /><path d="M150 300 A60 60 0 0 1 270 300" />
            <path d="M120 300 A90 90 0 0 1 300 300" /><path d="M90 300 A120 120 0 0 1 330 300" />
          </g>
        </svg>
        <span class="foot">{{ 'مصر' | t: 'Egypt' }}</span>
      </section>
      <section class="form-side">
        <form (ngSubmit)="submit()">
          <div class="lang">
            <label>
              <app-icon name="globe" [size]="18" />
              <select [attr.aria-label]="'اللغة' | t: 'Language'" [value]="i18n.lang()" (change)="i18n.lang.set($any($event.target).value)">
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <h2>{{ 'أهلاً بيك تاني' | t: 'Welcome back' }}</h2>
          <span class="sub">{{ 'سجّل دخولك بإيميل الشغل' | t: 'Sign in with your work email' }}</span>
          @if (!needTotp()) {
            <label class="field">
              <span class="label">{{ 'البريد الإلكتروني' | t: 'Email' }}</span>
              <input class="input ltr" type="email" name="email" autocomplete="username" required [(ngModel)]="email" />
            </label>
            <label class="field">
              <span class="label">{{ 'كلمة المرور' | t: 'Password' }}</span>
              <input class="input" type="password" name="password" autocomplete="current-password" required [(ngModel)]="password" />
            </label>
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
        </form>
      </section>
    </div>
  `,
  styles: `
    .wrap { display: flex; min-height: 100vh; background: var(--surface-card); }
    .brand { flex: 1 1 50%; background: var(--brand-block); color: #fff; padding: 64px; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; }
    .logo { display: flex; align-items: center; gap: 12px; span { font-size: 26px; font-weight: 700; } }
    .pitch { display: flex; flex-direction: column; gap: 16px; max-width: 480px; }
    h1 { font-size: 40px; line-height: 52px; font-weight: 700; }
    p { margin: 0; font-size: 17px; line-height: 28px; color: #c9d3e2; }
    .arcs { position: absolute; inset-inline-end: -40px; bottom: -60px; }
    .foot { font-size: 13px; color: #c9d3e2; }
    .form-side { flex: 1 1 50%; display: flex; align-items: center; justify-content: center; padding: 64px; }
    form { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 18px; }
    .lang { display: flex; justify-content: flex-end; label { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); font-size: 14px; } select { border: 0; outline: 0; background: transparent; font: inherit; color: inherit; } }
    h2 { font-size: 28px; font-weight: 700; }
    .sub { font-size: 15px; color: var(--ink-muted); margin-top: -10px; }
    @media (max-width: 900px) { .brand { display: none; } .form-side { padding: 24px 16px; } }
  `,
})
export class Login {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);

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
      if (r === 'totp') this.needTotp.set(true);
      else {
        const u = this.auth.user();
        if (u) this.i18n.lang.set(u.locale as Lang);
        await this.router.navigateByUrl('/app');
      }
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
