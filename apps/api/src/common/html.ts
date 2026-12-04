/** Escapes text for HTML. Every value put into a generated page goes through this. */
export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function money(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 2026-12-03 → 3 ديسمبر 2026 / 3 December 2026 (Latin digits, as on Egyptian payslips). */
export function longDate(iso: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * A printable A4 page. Static: no scripts, no external resources, so it is safe to open from a
 * blob and to turn into a PDF on the phone.
 */
export function printablePage(opts: { lang: 'ar' | 'en'; title: string; company: string; companyLine?: string; body: string; footer?: string }): string {
  const dir = opts.lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${opts.lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
<style>
  @page { size: A4; margin: 22mm 20mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Tahoma, "Noto Naskh Arabic", Arial, sans-serif; color: #111; line-height: 1.9; font-size: 15px; margin: 0; padding: 24px; background: #fff; }
  header { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 28px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  header .co { font-size: 20px; font-weight: 700; }
  header .meta { font-size: 12px; color: #444; }
  h1 { text-align: center; font-size: 20px; margin: 8px 0 24px; }
  h2 { font-size: 15px; margin: 18px 0 6px; }
  p { margin: 0 0 12px; text-align: justify; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0 14px; }
  td { border: 1px solid #999; padding: 6px 10px; vertical-align: top; }
  td:first-child { width: 36%; background: #f4f4f4; font-weight: 600; }
  ol { padding-inline-start: 22px; margin: 0 0 12px; }
  .sign { display: flex; justify-content: space-between; gap: 24px; margin-top: 48px; }
  .sign div { flex: 1; border-top: 1px solid #555; padding-top: 6px; text-align: center; font-size: 13px; }
  footer { margin-top: 36px; font-size: 11px; color: #666; text-align: center; }
  .ltr { direction: ltr; unicode-bidi: embed; }
  p.meta { font-size: 12px; color: #444; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
<header><div class="co">${esc(opts.company)}</div><div class="meta">${esc(opts.companyLine ?? '')}</div></header>
${opts.body}
${opts.footer ? `<footer>${esc(opts.footer)}</footer>` : ''}
</body>
</html>`;
}
