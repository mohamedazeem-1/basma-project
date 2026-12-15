import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdminAuth } from '../core/admin-auth';
import { I18n, InitialsPipe, TPipe } from '../core/i18n';
import { Icon, Logo } from '../shared/icon';

/** Screen 01-web-hr-egypt-new/10-admin-rules: the top bar of Basma's internal admin panel. */
@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo, TPipe, InitialsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="bar">
      <a routerLink="/admin" class="brand">
        <app-logo [size]="30" />
        <span class="name">{{ 'بصمة' | t: 'Basma' }}</span>
        <span class="tag">{{ 'لوحة الأدمن الداخلية' | t: 'Internal admin' }}</span>
      </a>
      <nav [attr.aria-label]="'أقسام الأدمن' | t: 'Admin sections'">
        <a routerLink="/admin" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" #c="routerLinkActive" [attr.aria-current]="c.isActive ? 'page' : null">
          <app-icon name="building" [size]="18" />{{ 'الشركات' | t: 'Companies' }}
        </a>
        <a routerLink="/admin/billing" routerLinkActive="active" #b="routerLinkActive" [attr.aria-current]="b.isActive ? 'page' : null">
          <app-icon name="card" [size]="18" />{{ 'الاشتراكات' | t: 'Subscriptions' }}
        </a>
        <span class="soon" [title]="'ليس بعد' | t: 'Not built yet'">{{ 'الاشتراكات' | t: 'Subscriptions' }}</span>
        <a routerLink="/admin/rules" routerLinkActive="active" #r="routerLinkActive" [attr.aria-current]="r.isActive ? 'page' : null">
          <app-icon name="scale" [size]="18" />{{ 'قوانين الدول' | t: 'Country rules' }}
        </a>
        <span class="soon" [title]="'ليس بعد' | t: 'Not built yet'">{{ 'الدعم' | t: 'Support' }}</span>
      </nav>
      <div class="end">
        <select class="lang" [attr.aria-label]="'اللغة' | t: 'Language'" [value]="i18n.lang()" (change)="i18n.lang.set($any($event.target).value)">
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
        <span class="avatar" [title]="auth.admin()?.fullName ?? ''">{{ auth.admin()?.fullName | initials }}</span>
        <button type="button" class="out" (click)="auth.logout()" [attr.aria-label]="'خروج' | t: 'Sign out'" [title]="'خروج' | t: 'Sign out'">
          <app-icon name="logout" [size]="18" />
        </button>
      </div>
    </header>
    <main><router-outlet /></main>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--surface-page); }
    .bar {
      position: sticky; top: 0; z-index: 5;
      display: flex; align-items: center; gap: 24px; flex-wrap: wrap;
      padding: 10px 24px; background: var(--nav-bg); color: #e8eef7;
    }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: #fff; }
    .brand .name { font-size: 20px; font-weight: 700; }
    .brand .tag { font-size: 12px; padding: 3px 8px; border-radius: 999px; background: rgba(45, 212, 191, 0.15); color: #5eead4; }
    nav { display: flex; gap: 4px; flex-wrap: wrap; }
    nav a, nav .soon {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 10px;
      font-size: 14px; color: var(--nav-ink); text-decoration: none;
      transition: background-color var(--dur) var(--ease-out), color var(--dur) var(--ease-out);
    }
    nav a:hover { background: rgba(255, 255, 255, 0.06); }
    nav a.active { background: var(--nav-item-active); color: #fff; font-weight: 600; }
    nav a.active app-icon { color: #2dd4bf; }
    nav .soon { opacity: 0.45; cursor: default; }
    .end { margin-inline-start: auto; display: flex; align-items: center; gap: 10px; }
    .lang { background: transparent; color: #fff; border: 1px solid var(--nav-border); border-radius: 8px; padding: 5px 8px; font: inherit; font-size: 13px; }
    .lang option { background: var(--nav-bg); }
    .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: #0f766e; color: #fff; font-size: 13px; font-weight: 600; }
    .out { background: transparent; border: 0; color: var(--nav-ink); cursor: pointer; padding: 6px; border-radius: 8px; display: inline-flex; }
    .out:hover { color: #fff; background: rgba(255, 255, 255, 0.06); }
    main { max-width: 1200px; margin: 0 auto; padding: 24px; }
    @media (max-width: 720px) {
      .bar { padding: 10px 16px; gap: 10px; }
      main { padding: 16px; }
    }
  `,
})
export class AdminShell {
  protected readonly auth = inject(AdminAuth);
  protected readonly i18n = inject(I18n);
}
