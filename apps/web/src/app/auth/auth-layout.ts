import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n, TPipe } from '../core/i18n';
import { Copyright } from '../shared/copyright';
import { Icon, Logo } from '../shared/icon';

/** Two-column layout of the sign-in screens (02-web-hr/02-login): brand panel + form. */
@Component({
  selector: 'app-auth-layout',
  imports: [TPipe, Icon, Logo, Copyright],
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
        <app-copyright class="foot" />
      </section>
      <section class="form-side">
        <div class="inner">
          <div class="lang">
            <label>
              <app-icon name="globe" [size]="18" />
              <select [attr.aria-label]="'اللغة' | t: 'Language'" [value]="i18n.lang()" (change)="i18n.lang.set($any($event.target).value)">
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <ng-content />
        </div>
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
    .inner { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 18px; }
    .lang { display: flex; justify-content: flex-end; label { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); font-size: 14px; } select { border: 0; outline: 0; background: transparent; font: inherit; color: inherit; } }
    @media (max-width: 900px) { .brand { display: none; } .form-side { padding: 24px 16px; } }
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
