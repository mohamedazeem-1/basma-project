import { HttpInterceptorFn } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, NavigationStart, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { TPipe } from '../core/i18n';

/** Long enough for the fingerprint to draw once. */
const SHOW_MS = 650;
/** A slow request must not hide the page for ever; after this the page shows its own loading state. */
const WAIT_MS = 6000;
const FADE_MS = 200;

let loading = 0;

/** Counts the reads in progress, so the loader can wait for the new page's data. */
export const pageLoadInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'GET') return next(req);
  loading++;
  return next(req).pipe(finalize(() => loading--));
};

/**
 * The fingerprint draws itself over the content area on every page change, until the page and its
 * data are ready. The same markup is in index.html for the time before Angular starts.
 * While it shows, <html class="page-loading"> holds the new page's entrance animations.
 */
@Component({
  selector: 'app-page-loader',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (phase() !== 'off') {
      <div class="page-loader" [class.beside-menu]="besideMenu()" [class.leaving]="phase() === 'leaving'" role="status" [attr.aria-label]="'جارٍ التحميل' | t: 'Loading'">
        <svg viewBox="8 18 48 40" aria-hidden="true">
          <g class="ridges">
            <path pathLength="1" d="M32 40 V50" /><path pathLength="1" d="M26 47 V40 A6 6 0 0 1 38 40 V43" />
            <path pathLength="1" d="M20 50 V40 A12 12 0 0 1 44 40 V42" /><path pathLength="1" d="M14 46 V40 A18 18 0 0 1 50 40" />
          </g>
          <path class="tick" pathLength="1" d="M36 48 L41.5 53.5 L50 42" />
        </svg>
      </div>
    }
  `,
})
export class PageLoader {
  protected readonly phase = signal<'on' | 'leaving' | 'off'>('on');
  /** Moving between pages inside the app keeps the side menu in view. */
  protected readonly besideMenu = signal(false);

  private readonly router = inject(Router);
  private startedAt = performance.now();
  private forward = false;
  private poll = 0;
  private fade = 0;

  constructor() {
    document.documentElement.classList.add('page-loading');
    let first = true;
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) {
        // Filters and in-page links only change what follows the path.
        if (first || path(e.url) !== path(this.router.url)) this.show(e.url);
        first = false;
        this.forward = e.navigationTrigger === 'imperative';
      } else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError || e instanceof NavigationSkipped) {
        this.hideWhenReady();
      }
    });
    inject(DestroyRef).onDestroy(() => this.stopTimers());
  }

  private show(url: string): void {
    this.stopTimers();
    if (this.phase() !== 'on') {
      this.startedAt = performance.now();
      this.besideMenu.set(url.startsWith('/app') && !!document.querySelector('app-shell'));
      document.documentElement.classList.add('page-loading');
      this.phase.set('on');
    }
  }

  private hideWhenReady(): void {
    if (this.phase() !== 'on') return;
    this.stopTimers();
    const arrived = performance.now();
    let quiet = 0;
    this.poll = window.setInterval(() => {
      // Two quiet checks in a row: one request often leads to the next.
      quiet = loading === 0 ? quiet + 1 : 0;
      const now = performance.now();
      if ((quiet >= 2 && now - this.startedAt >= SHOW_MS) || now - arrived >= WAIT_MS) this.hide();
    }, 40);
  }

  private hide(): void {
    this.stopTimers();
    // A new page starts at its top; Back returns to where the browser was.
    if (this.forward && !location.hash) scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.classList.remove('page-loading');
    this.phase.set('leaving');
    this.fade = window.setTimeout(() => this.phase.set('off'), FADE_MS);
  }

  private stopTimers(): void {
    clearInterval(this.poll);
    clearTimeout(this.fade);
  }
}

function path(url: string): string {
  return url.split(/[?#]/)[0] ?? '';
}
