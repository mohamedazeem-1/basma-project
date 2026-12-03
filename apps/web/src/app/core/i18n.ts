import { DOCUMENT } from '@angular/common';
import { Injectable, Pipe, effect, inject, signal, type PipeTransform } from '@angular/core';

export type Lang = 'ar' | 'en';
const LANG_KEY = 'basma.lang';

/**
 * Arabic first (RTL), English (LTR) on request. Strings live next to the markup as
 * `{{ 'عربي' | t: 'English' }}` so both versions are reviewed together.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  readonly lang = signal<Lang>(readLang());

  constructor() {
    effect(() => {
      const lang = this.lang();
      const html = this.doc.documentElement;
      html.lang = lang;
      html.dir = lang === 'ar' ? 'rtl' : 'ltr';
      this.doc.title = lang === 'ar' ? 'بصمة' : 'Basma';
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch {
        /* ignore */
      }
    });
  }

  t(ar: string, en: string): string {
    return this.lang() === 'ar' ? ar : en;
  }

  /** Latin digits in both languages, like the design. */
  get locale(): string {
    return this.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  }
}

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(ar: string, en: string): string {
    return this.i18n.t(ar, en);
  }
}

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** 23,457.16 (no currency). */
export function formatMoney(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : money.format(n);
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(n: number | null | undefined): string {
    return formatMoney(n);
  }
}

/** 23,457.16 ج.م  /  EGP 23,457.16 */
@Pipe({ name: 'egp', pure: false })
export class EgpPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(n: number | null | undefined): string {
    if (n === null || n === undefined) return '—';
    return this.i18n.lang() === 'ar' ? `${money.format(n)} ج.م` : `EGP ${money.format(n)}`;
  }
}

@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(n: number | null | undefined): string {
    return n === null || n === undefined ? '—' : integer.format(n);
  }
}

/**
 * Dates: 'short' → 15/03/2023, 'day' → 19 نوفمبر, 'long' → الخميس 19 نوفمبر 2026,
 * 'month' → نوفمبر 2026, 'time' → 7:56 ص.
 */
@Pipe({ name: 'd', pure: false })
export class DatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(value: string | null | undefined, style: 'short' | 'day' | 'date' | 'long' | 'month' | 'time' = 'short'): string {
    if (!value) return '—';
    const isDateOnly = /^\d{4}-\d{2}(-\d{2})?$/.test(value);
    const d = new Date(isDateOnly ? `${value.length === 7 ? value + '-01' : value}T00:00:00Z` : value);
    const tz = isDateOnly ? 'UTC' : 'Africa/Cairo';
    const opts: Record<string, Intl.DateTimeFormatOptions> = {
      short: { day: '2-digit', month: '2-digit', year: 'numeric' },
      day: { day: 'numeric', month: 'long' },
      date: { day: 'numeric', month: 'long', year: 'numeric' },
      long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
      month: { month: 'long', year: 'numeric' },
      time: { hour: 'numeric', minute: '2-digit', hour12: true },
    };
    return new Intl.DateTimeFormat(this.i18n.locale, { ...opts[style], timeZone: tz }).format(d);
  }
}

/** First letters of the first two words: "أحمد علي" → "أع". */
export function initials(name: string | null | undefined): string {
  return (name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('');
}

@Pipe({ name: 'initials' })
export class InitialsPipe implements PipeTransform {
  transform(name: string | null | undefined): string {
    return initials(name);
  }
}

export const SHARED_PIPES = [TPipe, MoneyPipe, EgpPipe, NumPipe, DatePipe, InitialsPipe] as const;
