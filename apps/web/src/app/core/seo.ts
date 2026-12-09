import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { I18n } from './i18n';

/** The public address of the website. Also in index.html, public/robots.txt and public/sitemap.xml. */
export const SITE_URL = 'https://basma.app';

type T = [ar: string, en: string];

/** Route `data.seo`: the page title and description, in both languages. */
export interface SeoData {
  title?: T;
  description?: T;
  /** Keep the page out of search results (the signed-in app always is). */
  noindex?: boolean;
}

const SITE: T = ['بصمة', 'Basma'];
const HOME_TITLE: T = ['بصمة | نظام الحضور والرواتب للشركات المصرية', 'Basma | Attendance and payroll for Egyptian companies'];
const HOME_DESCRIPTION: T = [
  'بصمة: حضور بالموبايل، رواتب بالتأمينات والضرايب، إجازات وطلبات، وتطبيق للموظف بالعامية المصرية. متوافق مع قانون العمل 14 لسنة 2025. جرّب 14 يوم مجانًا.',
  'Basma: mobile check-in, payroll with social insurance and tax, leave and requests, and an employee app in plain Arabic. Ready for Labour Law 14 of 2025. Try it free for 14 days.',
];

/** Keeps the tab title, description, canonical link and robots tag in step with the page and language. */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly i18n = inject(I18n);
  private readonly page = signal<{ path: string; seo: SeoData }>({ path: '/', seo: {} });

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let snap: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
      let seo: SeoData = {};
      while (snap) {
        if (snap.data['seo']) seo = { ...seo, ...(snap.data['seo'] as SeoData) };
        snap = snap.firstChild;
      }
      this.page.set({ path: this.router.url.split(/[?#]/)[0] || '/', seo });
    });
    effect(() => this.apply());
  }

  private apply(): void {
    const { path, seo } = this.page();
    const en = this.i18n.lang() === 'en';
    const pick = (t: T) => (en ? t[1] : t[0]);
    const home = path === '/';
    const title = home ? pick(HOME_TITLE) : seo.title ? `${pick(seo.title)} · ${pick(SITE)}` : pick(SITE);
    const description = pick(seo.description ?? HOME_DESCRIPTION);
    const hidden = seo.noindex || path.startsWith('/app') || path.startsWith('/admin');

    this.doc.title = title;
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: SITE_URL + path });
    this.meta.updateTag({ property: 'og:locale', content: en ? 'en_US' : 'ar_EG' });
    if (hidden) this.meta.updateTag({ name: 'robots', content: 'noindex' });
    else this.meta.removeTag('name="robots"');

    let canonical = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = this.doc.createElement('link');
      canonical.rel = 'canonical';
      this.doc.head.appendChild(canonical);
    }
    canonical.href = SITE_URL + path;
  }
}
