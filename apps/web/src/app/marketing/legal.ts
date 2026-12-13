import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe, I18n, TPipe, type Lang } from '../core/i18n';
import { Site } from '../core/site';
import { Logo } from '../shared/icon';
import { LEGAL, PRIVACY, TERMS, type LegalSection } from './legal-text';

/** /privacy and /terms: public pages, Arabic and English. The route data says which one. */
@Component({
  selector: 'app-legal',
  imports: [RouterLink, TPipe, DatePipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <a routerLink="/" class="brand"><app-logo [size]="30" /><span>{{ 'بصمة' | t: 'Basma' }}</span></a>
      <nav>
        <a routerLink="/privacy" [class.on]="page() === 'privacy'">{{ 'سياسة الخصوصية' | t: 'Privacy policy' }}</a>
        <a routerLink="/terms" [class.on]="page() === 'terms'">{{ 'شروط الاستخدام' | t: 'Terms of service' }}</a>
      </nav>
      <button type="button" class="lang" (click)="toggleLang()">{{ i18n.lang() === 'ar' ? 'English' : 'العربية' }}</button>
    </header>
    <main class="doc">
      <h1>{{ page() === 'privacy' ? i18n.t('سياسة الخصوصية', 'Privacy policy') : i18n.t('شروط الاستخدام', 'Terms of service') }}</h1>
      <p class="updated">{{ 'آخر تحديث:' | t: 'Last updated:' }} {{ legal.updated | d: 'long' }}</p>
      @for (s of sections(); track $index; let last = $last) {
        <section>
          <h2>{{ $index + 1 }}. {{ pick(s.title) }}</h2>
          @for (p of s.paragraphs ?? []; track $index; let lastP = $last) {
            <p>
              {{ pick(p) }}
              @if (last && lastP && site.contactEmail()) { <a class="ltr" [href]="'mailto:' + site.contactEmail()">{{ site.contactEmail() }}</a>. }
            </p>
          }
          @if (s.bullets?.length) {
            <ul>
              @for (b of s.bullets; track $index) { <li>{{ pick(b) }}</li> }
            </ul>
          }
        </section>
      }
      <p class="entity">
        {{ pick(legal.entity) }}@if (pick(legal.address)) { · {{ pick(legal.address) }} }
      </p>
    </main>
  `,
  styles: `
    :host { display: block; background: var(--surface-page); color: var(--ink); min-height: 100vh; }
    .top { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 20px; flex-wrap: wrap; padding: 12px clamp(16px, 5vw, 64px); background: var(--surface-card); border-bottom: 1px solid var(--line); }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--ink); font-weight: 700; font-size: 20px; }
    nav { display: flex; gap: 18px; flex-grow: 1; }
    nav a { color: var(--ink-muted); text-decoration: none; font-size: 15px; }
    nav a.on, nav a:hover { color: var(--ink); font-weight: 600; }
    .lang { background: none; border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; color: var(--ink); cursor: pointer; font: inherit; font-size: 14px; }
    .doc { max-width: 760px; margin: 0 auto; padding: 40px clamp(16px, 5vw, 32px) 80px; line-height: 1.9; font-size: 16px; }
    h1 { font-size: 32px; line-height: 1.3; margin-bottom: 4px; }
    .updated { color: var(--ink-muted); font-size: 14px; margin-bottom: 28px; }
    h2 { font-size: 20px; margin: 28px 0 8px; }
    p { margin: 0 0 10px; }
    ul { margin: 0 0 10px; padding-inline-start: 22px; display: flex; flex-direction: column; gap: 6px; }
    .entity { margin-top: 40px; color: var(--ink-muted); font-size: 14px; border-top: 1px solid var(--line); padding-top: 16px; }
  `,
})
export class LegalPage {
  protected readonly i18n = inject(I18n);
  protected readonly site = inject(Site);
  protected readonly legal = LEGAL;
  /** From the route data. */
  readonly page = input<'privacy' | 'terms'>('privacy');
  protected readonly sections = computed<LegalSection[]>(() => (this.page() === 'terms' ? TERMS : PRIVACY));

  protected pick(t: [string, string]): string {
    return this.i18n.lang() === 'en' ? t[1] : t[0];
  }

  protected toggleLang(): void {
    this.i18n.lang.set((this.i18n.lang() === 'ar' ? 'en' : 'ar') as Lang);
  }
}
