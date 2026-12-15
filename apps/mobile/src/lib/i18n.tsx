import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { prefs } from './storage';

export type Lang = 'ar' | 'en';

interface I18nValue {
  lang: Lang;
  rtl: boolean;
  setLang: (l: Lang) => void;
  /** Picks the Arabic or English text. */
  t: (ar: string, en: string) => string;
  money: (n: number | null | undefined) => string;
  date: (iso: string | null | undefined, style?: 'day' | 'weekday' | 'month' | 'long') => string;
  time: (iso: string | null | undefined) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLocales()[0]?.languageCode === 'en' ? 'en' : 'ar');

  useEffect(() => {
    void prefs.get<Lang | null>('lang', null).then((l) => l && setLangState(l));
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    void prefs.set('lang', l);
  }, []);

  const value = useMemo<I18nValue>(() => {
    // Latin digits in both languages, as in the design.
    const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'Africa/Cairo', ...opts });
    const dateStyles: Record<string, Intl.DateTimeFormatOptions> = {
      day: { day: 'numeric', month: 'long' },
      weekday: { weekday: 'long', day: 'numeric' },
      month: { month: 'long', year: 'numeric' },
      long: { weekday: 'long', day: 'numeric', month: 'long' },
    };
    return {
      lang,
      rtl: lang === 'ar',
      setLang,
      t: (ar, en) => (lang === 'ar' ? ar : en),
      money: (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
      date: (iso, style = 'day') => {
        if (!iso) return '—';
        // Plain dates ("2026-11-05") and periods ("2026-11") are read at Cairo noon so the day never shifts.
        const d = iso.length <= 10 ? new Date(`${iso.length === 7 ? iso + '-01' : iso}T12:00:00+02:00`) : new Date(iso);
        return fmt(dateStyles[style] ?? {}).format(d);
      },
      time: (iso) => (iso ? fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—'),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(I18nContext);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}

export const LEAVE_TYPE: Record<string, [string, string]> = {
  annual: ['اعتيادي', 'Annual'],
  casual: ['عارضة', 'Casual'],
  sick: ['مرضي', 'Sick'],
  unpaid: ['بدون راتب', 'Unpaid'],
  maternity: ['وضع', 'Maternity'],
  hajj: ['حج', 'Hajj'],
  exam: ['امتحانات', 'Exams'],
  other: ['أخرى', 'Other'],
};

export const LEAVE_STATUS: Record<string, [string, string, 'warning' | 'success' | 'danger' | 'plain']> = {
  pending: ['بانتظار الموافقة', 'Pending', 'warning'],
  approved: ['تمت الموافقة عليها', 'Approved', 'success'],
  rejected: ['مرفوضة', 'Rejected', 'danger'],
  cancelled: ['ملغاة', 'Cancelled', 'plain'],
};
