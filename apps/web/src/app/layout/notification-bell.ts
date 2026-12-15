import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, effect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../core/api';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import { Icon } from '../shared/icon';
import { NotifySound } from '../core/notify-sound';

interface AppNotification {
  id: string;
  category: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string | null;
  bodyEn: string | null;
  link: string | null;
  createdAt: string;
  read: boolean;
}

/** Notifications about the person's own papers, and their tab on the "My requests" page. */
const MINE = ['letters', 'documents', 'assets', 'resign'];

/** Where a notification's link goes in the dashboard. */
function route(link: string | null): string | null {
  if (!link) return null;
  if (MINE.includes(link)) return `/app/my-requests?tab=${link}`;
  if (link.startsWith('employee:')) return `/app/employees/${link.slice(9)}`;
  if (link === 'approvals' || link === 'requests') return '/app/leave';
  if (link === 'hr-requests') return '/app/requests';
  if (link === 'requisitions') return '/app/hiring/requisitions';
  if (link === 'account') return '/app/account';
  if (link === 'billing') return '/app/billing';
  if (link === 'tasks') return '/app/tasks';
  if (link === 'reports') return '/app/reports';
  if (link === 'reviews') return '/app/reviews';
  if (link.startsWith('announcement:')) return '/app/announcements';
  if (link.startsWith('payslip:')) return '/app/my-pay';
  return null;
}

/** The sidebar's notifications entry: unread count, and a panel with the latest ones. */
@Component({
  selector: 'app-notification-bell',
  imports: [Icon, TPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="item" [attr.aria-expanded]="open()" (click)="toggle()">
      <app-icon name="bell" />
      {{ 'الإشعارات' | t: 'Notifications' }}
      @if (unread()) { <span class="count" [attr.aria-label]="unread() + ' ' + ('جديدة' | t: 'new')">{{ unread() > 9 ? '9+' : unread() }}</span> }
    </button>
    <div #panel popover="manual" class="panel card" role="dialog" [attr.aria-label]="'الإشعارات' | t: 'Notifications'">
        <div class="head">
          <strong>{{ 'الإشعارات' | t: 'Notifications' }}</strong>
          <div class="actions">
            <button type="button" class="link sound" [attr.aria-pressed]="sound.enabled()" (click)="sound.toggle()">
              {{ sound.enabled() ? ('الصوت: يعمل' | t: 'Sound: on') : ('الصوت: متوقف' | t: 'Sound: off') }}
            </button>
            @if (unread()) { <button type="button" class="link" (click)="readAll()">{{ 'تحديد الكل كمقروء' | t: 'Mark all read' }}</button> }
          </div>
        </div>
        <ul>
          @for (n of items(); track n.id) {
            <li [class.unread]="!n.read">
              <button type="button" (click)="go(n)">
                <span class="title">{{ i18n.lang() === 'ar' ? n.titleAr : n.titleEn }}</span>
                @if (i18n.lang() === 'ar' ? n.bodyAr : n.bodyEn; as body) { <span class="body">{{ body }}</span> }
                <span class="when">{{ n.createdAt | d }} {{ n.createdAt | d: 'time' }}</span>
              </button>
            </li>
          } @empty {
            <li class="none">{{ 'لا توجد إشعارات' | t: 'No notifications' }}</li>
          }
        </ul>
    </div>
  `,
  styles: `
    :host { display: block; position: relative; }
    .item {
      width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 10px;
      background: transparent; border: 0; color: var(--nav-ink); font: inherit; font-size: 14px; cursor: pointer; text-align: start;
      transition: background-color var(--dur) var(--ease-out);
    }
    .item:hover { background: rgba(255, 255, 255, 0.05); }
    .count { margin-inline-start: auto; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--danger); color: #fff; font-size: 12px; font-weight: 700; display: grid; place-items: center; animation: pop-in var(--dur) var(--ease-out) both; }
    .panel {
      position: fixed; inset: auto; margin: 0; bottom: 90px; inset-inline-start: 270px; border: 1px solid var(--line); width: min(380px, calc(100vw - 32px));
      max-height: min(520px, 70vh); overflow: auto; padding: 12px; box-shadow: var(--shadow-pop); color: var(--ink);
      animation: pop-in var(--dur) var(--ease-out) both;
    }
    .panel:not(:popover-open) { display: none; }
    .head { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px 10px; }
    .actions { display: flex; gap: 14px; align-items: center; }
    .sound { color: var(--ink-muted); }
    .link { background: none; border: 0; color: var(--accent-text); cursor: pointer; font: inherit; font-size: 13px; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    li button { width: 100%; text-align: start; background: transparent; border: 0; border-radius: 8px; padding: 8px 10px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; color: inherit; font: inherit; }
    li button:hover { background: var(--surface-sunken); }
    li.unread button { background: var(--accent-soft); }
    .title { font-weight: 600; font-size: 14px; }
    .body, .when { font-size: 12px; color: var(--ink-muted); }
    .none { padding: 16px; text-align: center; color: var(--ink-muted); font-size: 14px; }
    @media (max-width: 900px) { .panel { inset-inline-start: 16px; bottom: auto; top: 70px; } }
  `,
})
export class NotificationBell {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly i18n = inject(I18n);
  protected readonly sound = inject(NotifySound);
  /** The count from the last check; null until the first one, so opening the site is silent. */
  private lastCount: number | null = null;

  protected readonly open = signal(false);
  protected readonly unread = signal(0);
  protected readonly items = signal<AppNotification[]>([]);
  // A popover sits in the top layer, so the sidebar's transform can't trap or clip it.
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  constructor() {
    void this.refreshCount();
    // A light poll for the count; the list loads when the panel opens.
    const id = setInterval(() => void this.refreshCount(), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
    effect(() => {
      const el = this.panel().nativeElement;
      const shown = el.matches(':popover-open');
      if (this.open() && !shown) el.showPopover();
      else if (!this.open() && shown) el.hidePopover();
    });
  }

  @HostListener('document:click', ['$event'])
  protected outside(ev: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(ev.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.open.set(false);
  }

  protected async toggle(): Promise<void> {
    this.open.update((v) => !v);
    if (this.open()) await this.load();
  }

  protected async go(n: AppNotification): Promise<void> {
    if (!n.read) {
      await this.api.post(`/notifications/${n.id}/read`).catch(() => undefined);
      void this.load();
    }
    const to = route(n.link);
    if (to) {
      this.open.set(false);
      await this.router.navigateByUrl(to);
    }
  }

  protected async readAll(): Promise<void> {
    await this.api.post('/notifications/read-all').catch(() => undefined);
    await this.load();
  }

  private async load(): Promise<void> {
    const r = await this.api.get<{ unread: number; items: AppNotification[] }>('/notifications').catch(() => null);
    if (!r) return;
    this.items.set(r.items.slice(0, 30));
    this.setCount(r.unread);
  }

  private async refreshCount(): Promise<void> {
    const r = await this.api.get<{ unread: number }>('/notifications/unread').catch(() => null);
    if (r) this.setCount(r.unread);
  }

  /** Chimes when the unread count goes up, that is, when a new notification has arrived. */
  private setCount(count: number): void {
    if (this.lastCount !== null && count > this.lastCount) {
      this.sound.play();
      if (this.open()) void this.load();
    }
    this.lastCount = count;
    this.unread.set(count);
  }
}
