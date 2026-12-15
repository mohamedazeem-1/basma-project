import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n, TPipe } from '../core/i18n';
import { Copyright } from '../shared/copyright';
import { Icon, Logo } from '../shared/icon';

/** Two-column layout of the sign-in screens (02-web-hr/02-login): brand panel + form. */
@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, TPipe, Icon, Logo, Copyright],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <section class="brand">
        <a routerLink="/" class="logo"><app-logo [size]="34" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
        <div class="pitch">
          <h1>{{ 'شركتك كلها في مكان واحد' | t: 'Your whole company in one place' }}</h1>
          <p>{{ 'الحضور والرواتب والإجازات، وكل إنجاز للموظف يترك بصمة في تقييمه.' | t: 'Attendance, payroll and leave — every achievement leaves its mark.' }}</p>
        </div>
        <svg class="arcs" width="420" height="300" viewBox="0 0 420 300" aria-hidden="true">
          <g fill="none" stroke="#2DD4BF" stroke-width="8" stroke-linecap="round" opacity="0.5">
            <path d="M180 300 A30 30 0 0 1 240 300" /><path d="M150 300 A60 60 0 0 1 270 300" />
            <path d="M120 300 A90 90 0 0 1 300 300" /><path d="M90 300 A120 120 0 0 1 330 300" />
          </g>
        </svg>
      </section>
      <section class="form-side">
        <div class="inner">
          <div class="top-row">
            <a routerLink="/" class="mobile-logo" [attr.aria-label]="'بصمة' | t: 'Basma'"><app-logo [size]="30" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
            <a routerLink="/" class="home-link"><app-icon name="home" [size]="16" />{{ 'الرئيسية' | t: 'Home' }}</a>
            <div class="lang">
            <label>
              <app-icon name="globe" [size]="18" />
              <select [attr.aria-label]="'اللغة' | t: 'Language'" [value]="i18n.lang()" (change)="i18n.lang.set($any($event.target).value)">
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </label>
            </div>
          </div>
          <ng-content />
        </div>
        <footer class="page-foot"><app-copyright /></footer>
      </section>
    </div>
  `,
  styles: `
    .wrap { display: flex; min-height: 100vh; background: var(--surface-card); }
    .brand { flex: 1 1 50%; background: var(--brand-block); color: #fff; padding: 64px; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; }
    .logo { display: flex; align-items: center; gap: 12px; align-self: flex-start; color: #fff; text-decoration: none; span { font-size: 26px; font-weight: 700; } }
    .pitch { display: flex; flex-direction: column; gap: 16px; max-width: 480px; }
    h1 { font-size: 40px; line-height: 52px; font-weight: 700; }
    p { margin: 0; font-size: 17px; line-height: 28px; color: #c9d3e2; }
    .arcs { position: absolute; inset-inline-end: -40px; bottom: -60px; }
    .form-side { flex: 1 1 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 32px; padding: 64px 64px 20px; }
    .inner { margin-block: auto; }
    .top-row { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
    .home-link { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-strong); color: var(--ink); text-decoration: none; font-size: 14px; margin-inline-end: auto; white-space: nowrap; }
    .home-link:hover { border-color: var(--brand, #2dd4bf); color: var(--brand, #2dd4bf); }
    .mobile-logo { display: none; align-items: center; gap: 10px; margin-inline-end: auto; color: var(--ink); text-decoration: none; span { font-size: 22px; font-weight: 700; } }
    .page-foot { font-size: 12px; color: var(--ink-muted); text-align: center; }
    .inner { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 18px; }
    .lang { display: flex; justify-content: flex-end; label { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); font-size: 14px; } select { border: 0; outline: 0; background: transparent; font: inherit; color: inherit; } }
    @media (max-width: 900px) { .brand { display: none; } .form-side { padding: 20px 16px 16px; } .mobile-logo { display: inline-flex; } .home-link { margin-inline-end: 0; } }
  `,
})
export class AuthLayout {
  protected readonly i18n = inject(I18n);
}

/** Shared form styles for the auth screens. */
export const AUTH_FORM_STYLES = `
  form { display: flex; flex-direction: column; gap: 18px; }
  h2 { font-size: 28px; line-height: 36px; font-weight: 700; }
  .sub { font-size: 15px; color: var(--ink-muted); margin-top: -10px; }
  .switch { font-size: 14px; color: var(--ink-muted); text-align: center; a { font-weight: 600; } }
`;
