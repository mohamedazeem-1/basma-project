/**
 * Suggested official holidays in Egypt, which HR copies into the company calendar and edits.
 *
 * Fixed-date holidays are set by law. Hijri holidays (Eid al-Fitr, Arafat, Eid al-Adha, Hijri new
 * year, the Prophet's birthday) depend on the moon sighting and the Cabinet's decree, and the
 * government often moves a holiday to a Thursday: those are marked tentative and HR confirms
 * them when the decree comes out. Sham El-Nessim is the Monday after Coptic (Orthodox) Easter.
 */
export interface SuggestedHoliday {
  date: string;
  nameAr: string;
  nameEn: string;
  tentative: boolean;
}

const FIXED: Array<[string, string, string]> = [
  ['01-07', 'عيد الميلاد المجيد', 'Coptic Christmas'],
  ['01-25', 'عيد الشرطة وثورة 25 يناير', 'Police Day and 25 January Revolution'],
  ['04-25', 'عيد تحرير سيناء', 'Sinai Liberation Day'],
  ['05-01', 'عيد العمال', 'Labour Day'],
  ['06-30', 'ذكرى ثورة 30 يونيو', '30 June Revolution'],
  ['07-23', 'عيد ثورة 23 يوليو', '23 July Revolution'],
  ['10-06', 'عيد القوات المسلحة', 'Armed Forces Day'],
];

/** Estimated Hijri holidays (to be confirmed by decree). */
const HIJRI: Record<number, Array<[string, string, string]>> = {
  2026: [
    ['03-20', 'عيد الفطر', 'Eid al-Fitr'],
    ['03-21', 'عيد الفطر (اليوم الثاني)', 'Eid al-Fitr (day 2)'],
    ['03-22', 'عيد الفطر (اليوم الثالث)', 'Eid al-Fitr (day 3)'],
    ['05-26', 'وقفة عرفات', 'Arafat Day'],
    ['05-27', 'عيد الأضحى', 'Eid al-Adha'],
    ['05-28', 'عيد الأضحى (اليوم الثاني)', 'Eid al-Adha (day 2)'],
    ['05-29', 'عيد الأضحى (اليوم الثالث)', 'Eid al-Adha (day 3)'],
    ['06-16', 'رأس السنة الهجرية', 'Islamic New Year'],
    ['08-25', 'المولد النبوي الشريف', "Prophet's Birthday"],
  ],
  2027: [
    ['03-10', 'عيد الفطر', 'Eid al-Fitr'],
    ['03-11', 'عيد الفطر (اليوم الثاني)', 'Eid al-Fitr (day 2)'],
    ['03-12', 'عيد الفطر (اليوم الثالث)', 'Eid al-Fitr (day 3)'],
    ['05-16', 'وقفة عرفات', 'Arafat Day'],
    ['05-17', 'عيد الأضحى', 'Eid al-Adha'],
    ['05-18', 'عيد الأضحى (اليوم الثاني)', 'Eid al-Adha (day 2)'],
    ['05-19', 'عيد الأضحى (اليوم الثالث)', 'Eid al-Adha (day 3)'],
    ['06-06', 'رأس السنة الهجرية', 'Islamic New Year'],
    ['08-15', 'المولد النبوي الشريف', "Prophet's Birthday"],
  ],
};

/** Orthodox Easter Sunday (Julian computus, converted to the Gregorian calendar; valid 1900–2099). */
export function orthodoxEaster(year: number): string {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const julian = new Date(Date.UTC(year, month - 1, day));
  julian.setUTCDate(julian.getUTCDate() + 13);
  return julian.toISOString().slice(0, 10);
}

export const SUGGESTED_YEARS = Object.keys(HIJRI).map(Number);

export function suggestedHolidays(year: number): SuggestedHoliday[] {
  const easter = new Date(`${orthodoxEaster(year)}T00:00:00Z`);
  easter.setUTCDate(easter.getUTCDate() + 1);
  const list: SuggestedHoliday[] = [
    ...FIXED.map(([md, nameAr, nameEn]) => ({ date: `${year}-${md}`, nameAr, nameEn, tentative: false })),
    { date: easter.toISOString().slice(0, 10), nameAr: 'شم النسيم', nameEn: 'Sham El-Nessim', tentative: false },
    ...(HIJRI[year] ?? []).map(([md, nameAr, nameEn]) => ({ date: `${year}-${md}`, nameAr, nameEn, tentative: true })),
  ];
  return list.sort((x, y) => x.date.localeCompare(y.date));
}
