import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { Auth } from '../core/auth';
import { Billing } from '../core/billing';
import { I18n, InitialsPipe, TPipe, type Lang } from '../core/i18n';
import type { Role } from '../core/models';
import { Copyright } from '../shared/copyright';
import { Icon, Logo, type IconName } from '../shared/icon';
import { NotificationBell } from './notification-bell';

interface NavItem {
  path: string;
  icon: IconName;
  ar: string;
  en: string;
  roles?: Role[];
  /** Only for a sign-in linked to an employee record (their own profile, pay…). */
  self?: boolean;
  exact?: boolean;
}

/** Roles that look after other people. A plain employee sees only their own things. */
const STAFF: Role[] = ['owner', 'hr', 'accountant', 'manager'];

/** The modules that exist today. CRM … join the menu as they are built. */
const NAV: NavItem[] = [
  { path: '/app', icon: 'home', ar: 'الرئيسية', en: 'Home', exact: true },
  { path: '/app/me', icon: 'user', ar: 'ملفي', en: 'My profile', self: true },
  { path: '/app/hiring', icon: 'briefcase', ar: 'التوظيف', en: 'Hiring', roles: ['owner', 'hr'], exact: true },
  { path: '/app/hiring/requisitions', icon: 'list', ar: 'طلبات الاحتياج', en: 'Requisitions', roles: ['owner', 'hr', 'manager'] },
  { path: '/app/employees', icon: 'users', ar: 'الموظفين', en: 'Employees', roles: STAFF },
  { path: '/app/attendance', icon: 'clock', ar: 'الحضور', en: 'Attendance', roles: STAFF },
  { path: '/app/my-attendance', icon: 'clock', ar: 'حضوري', en: 'My attendance', roles: ['employee'] },
  { path: '/app/leave', icon: 'calendar', ar: 'الإجازات', en: 'Leave' },
  { path: '/app/tasks', icon: 'check', ar: 'التاسكات', en: 'Tasks' },
  { path: '/app/reports', icon: 'note', ar: 'التقارير اليومية', en: 'Daily reports' },
  { path: '/app/reviews', icon: 'star', ar: 'تقييم الأداء', en: 'Performance' },
  { path: '/app/my-pay', icon: 'wallet', ar: 'مرتبي', en: 'My pay', self: true },
  { path: '/app/my-requests', icon: 'letter', ar: 'طلباتي ومستنداتي', en: 'My requests', self: true },
  { path: '/app/job-roles', icon: 'tag', ar: 'الأدوار الوظيفية', en: 'Job roles', roles: ['owner', 'hr'] },
  { path: '/app/announcements', icon: 'megaphone', ar: 'الإعلانات', en: 'Announcements' },
  { path: '/app/requests', icon: 'letter', ar: 'طلبات الموظفين', en: 'Employee requests', roles: ['owner', 'hr'] },
  { path: '/app/assets', icon: 'box', ar: 'العهد', en: 'Assets', roles: ['owner', 'hr'] },
  { path: '/app/schedule', icon: 'rota', ar: 'الدوام والورديات', en: 'Shifts', roles: ['owner', 'hr', 'manager'] },
  { path: '/app/payroll', icon: 'wallet', ar: 'الرواتب', en: 'Payroll', roles: ['owner', 'hr', 'accountant'] },
  { path: '/app/deductions', icon: 'coins', ar: 'السلف والجزاءات', en: 'Loans and penalties', roles: ['owner', 'hr', 'accountant'] },
  { path: '/app/raises', icon: 'trend', ar: 'العلاوة السنوية', en: 'Annual raise', roles: ['owner', 'hr'] },
  { path: '/app/audit', icon: 'shield', ar: 'سجل التغييرات', en: 'Audit log', roles: ['owner', 'hr'] },
  { path: '/app/settings', icon: 'settings', ar: 'الإعدادات', en: 'Settings', roles: ['owner', 'hr'] },
  { path: '/app/billing', icon: 'card', ar: 'الاشتراك', en: 'Subscription', roles: ['owner', 'accountant'] },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo, TPipe, InitialsPipe, NotificationBell, Copyright],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="layout" [class.nav-open]="navOpen()">
      <nav class="sidebar" [attr.aria-label]="'القائمة الرئيسية' | t: 'Main menu'">
        <a routerLink="/app" class="brand">
          <app-logo [size]="36" />
          <span>{{ 'بصمة' | t: 'Basma' }}</span>
        </a>
        @for (item of items(); track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: !!item.exact }"
            #rla="routerLinkActive"
            [attr.aria-current]="rla.isActive ? 'page' : null"
            class="item"
          >
            <app-icon [name]="item.icon" [weight]="rla.isActive ? 1.8 : 1.75" />
            {{ i18n.t(item.ar, item.en) }}
          </a>
        }
        <div class="grow"></div>
        <app-notification-bell />
        <div class="lang">
          <label>
            <app-icon name="globe" [size]="18" />
            <select [attr.aria-label]="'اللغة' | t: 'Language'" [value]="i18n.lang()" (change)="setLang($any($event.target).value)">
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
        <div class="me">
          <span class="avatar">{{ auth.user()?.fullName | initials }}</span>
          <a class="who" routerLink="/app/account" [title]="'حسابي والأمان' | t: 'Account and security'">
            <span class="name">{{ auth.user()?.fullName }}</span>
            <span class="company">{{ companyName() }}</span>
          </a>
          <button type="button" class="out" (click)="auth.logout()" [attr.aria-label]="'خروج' | t: 'Sign out'" [title]="'خروج' | t: 'Sign out'">
            <app-icon name="logout" [size]="18" />
          </button>
        </div>
      </nav>
      <div class="scrim" (click)="navOpen.set(false)"></div>
      <div class="content">
        <header class="mobile-bar">
          <button type="button" class="btn sm" (click)="navOpen.set(true)" [attr.aria-label]="'القائمة' | t: 'Menu'">
            <app-icon name="menu" />
          </button>
          <app-logo [size]="28" />
        </header>
        @if (banner(); as b) {
          <div class="sub-banner" [class]="'sub-banner ' + b.tone" role="status">
            <span>{{ b.text }}</span>
            @if (canBill()) {
              <a routerLink="/app/billing">{{ b.action }}</a>
            }
          </div>
        }
        <main><router-outlet /></main>
        <footer class="app-foot"><app-copyright /></footer>
      </div>
    </div>
  `,
  styles: `
    .layout {
      display: flex;
      min-height: 100vh;
      background: var(--surface-page);
    }
    .sidebar {
      width: 260px;
      flex-shrink: 0;
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
      background: var(--nav-bg);
      color: #e8eef7;
      padding: 20px 14px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 8px 20px;
      text-decoration: none;
      span {
        font-size: 22px;
        font-weight: 700;
        color: #ffffff;
      }
    }
    .item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      color: var(--nav-ink);
      text-decoration: none;
      font-size: 14px;
      position: relative;
      transition:
        background-color var(--dur) var(--ease-out),
        color var(--dur) var(--ease-out);
      app-icon {
        transition: transform var(--dur) var(--ease-out), color var(--dur) var(--ease-out);
      }
      &::before {
        content: '';
        position: absolute;
        inset-inline-start: -14px;
        top: 8px;
        bottom: 8px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: #2dd4bf;
        transform: scaleY(0);
        transition: transform var(--dur) var(--ease-out);
      }
      &:hover {
        background: rgba(255, 255, 255, 0.05);
        app-icon {
          transform: scale(1.08);
        }
      }
      &.active::before {
        transform: scaleY(1);
      }
      &.active {
        background: var(--nav-item-active);
        color: #ffffff;
        font-weight: 600;
        app-icon {
          color: #2dd4bf;
        }
      }
    }
    .grow {
      flex-grow: 1;
    }
    .lang {
      padding: 12px 4px 0;
      label {
        display: flex;
        align-items: center;
        gap: 6px;
        height: 40px;
        padding: 0 10px;
        border-radius: 10px;
        border: 1px solid var(--nav-border);
        background: var(--nav-item-active);
        color: #ffffff;
        font-size: 14px;
      }
      select {
        border: 0;
        outline: 0;
        background: transparent;
        font: inherit;
        color: inherit;
        cursor: pointer;
        flex-grow: 1;
      }
      option {
        background: var(--nav-bg);
        color: #ffffff;
      }
    }
    .me {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px;
      margin-top: 12px;
      border-radius: 12px;
      background: var(--nav-item-active);
      .avatar {
        background: #ccfbf1;
        color: #0f766e;
        font-size: 12px;
      }
      .who {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex-grow: 1;
        text-decoration: none;
        border-radius: 6px;
      }
      .who:hover .name {
        text-decoration: underline;
      }
      .name {
        font-size: 13px;
        font-weight: 600;
        color: #ffffff;
      }
      .company {
        font-size: 11px;
        color: var(--nav-ink);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .out {
        border: 0;
        background: none;
        color: var(--nav-ink);
        cursor: pointer;
        padding: 4px;
        border-radius: 6px;
        &:hover {
          color: #ffffff;
        }
      }
    }
    .content {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .content > main {
      flex: 1;
    }
    .app-foot {
      padding: 16px 24px 20px;
      border-top: 1px solid var(--line);
      font-size: 12px;
      color: var(--ink-muted);
      text-align: center;
    }
    .mobile-bar,
    .scrim {
      display: none;
    }
    .sub-banner {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      padding: 9px 16px;
      font-size: 14px;
      background: var(--accent-soft);
      color: var(--accent-text);
      a { font-weight: 700; color: inherit; }
    }
    .sub-banner.warning { background: var(--warning-soft); color: var(--warning); }
    .sub-banner.danger { background: var(--danger-soft); color: var(--danger); }
    @media print {
      .sidebar, .mobile-bar, .sub-banner { display: none !important; }
    }
    @media (max-width: 900px) {
      .sidebar {
        position: fixed;
        inset-block: 0;
        inset-inline-start: 0;
        z-index: 20;
        transform: translateX(100%);
        transition: transform 0.2s;
      }
      :host-context([dir='ltr']) .sidebar {
        transform: translateX(-100%);
      }
      .nav-open .sidebar {
        transform: none !important;
      }
      .nav-open .scrim {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 10;
        background: rgba(14, 22, 38, 0.5);
      }
      .mobile-bar {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
        background: var(--surface-card);
        border-bottom: 1px solid var(--line);
      }
    }
  `,
})
export class Shell {
  protected readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  protected readonly navOpen = signal(false);
  private readonly billing = inject(Billing);
  protected readonly canBill = computed(() => this.auth.hasRole('owner'));

  /** Trial days (owner only), a payment due, or a read-only account (everyone). */
  protected readonly banner = computed(() => {
    const s = this.billing.status.value();
    if (!s || !s.paymentsOpen) return null;
    const t = (ar: string, en: string) => this.i18n.t(ar, en);
    if (s.status === 'read_only') {
      return { tone: 'danger', text: t('الحساب للقراءة بس لحد ما الاشتراك يتدفع. بياناتك كلها موجودة.', 'The account is read-only until the subscription is paid. All data is kept.'), action: t('ادفع دلوقتي', 'Pay now') };
    }
    if (s.status === 'past_due') {
      return { tone: 'warning', text: t('في دفعة متأخرة على الاشتراك.', 'A subscription payment is overdue.'), action: t('ادفع', 'Pay') };
    }
    const days = this.billing.trialDaysLeft();
    if (days !== null && this.canBill()) {
      return { tone: 'info', text: t(`فاضل ${days} يوم في التجربة المجانية.`, `${days} days left in your free trial.`), action: t('اختار باقة', 'Choose a plan') };
    }
    return null;
  });

  protected readonly items = computed(() => NAV.filter((i) => (!i.roles || this.auth.hasRole(...i.roles)) && (!i.self || !!this.auth.user()?.employeeId)));
  protected readonly companyName = computed(() => {
    const c = this.auth.company();
    return (this.i18n.lang() === 'en' && c?.nameEn) || c?.name || '';
  });

  constructor() {
    // Close the mobile drawer after navigating.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.navOpen.set(false));
  }

  protected setLang(lang: Lang): void {
    this.i18n.lang.set(lang);
  }
}
