/**
 * Real PDF files made in the browser, so a payslip or a letter never leaves the device to be
 * converted. The browser itself draws the page (Arabic joins and numbers come out exactly as on
 * screen) and each A4 page goes into the file as a picture: it prints sharply, but its text cannot
 * be selected.
 */

/** A4 at 96 dpi, with 12 mm margins. */
const MM = 96 / 25.4;
const MARGIN = 12 * MM;
const WIDTH = 210 * MM - 2 * MARGIN;
const HEIGHT = 297 * MM - 2 * MARGIN;
/** Print sharpness: 2.5 × 96 dpi = 240 dpi. */
const SCALE = 2.5;
/** Phones refuse larger canvases. */
const MAX_PIXELS = 16_000_000;
/** Never cut in the middle of these. */
const WHOLE = 'tr, p, li, h1, h2, h3, header, footer, .sign, .kv > div, .net-bar, .meta';

/** A part of the page as it looks on paper (light colours), whatever the screen shows. */
export async function elementPdf(element: HTMLElement, name: string): Promise<void> {
  const paper = document.createElement('div');
  paper.className = 'on-paper';
  // The picture keeps the position of what it is taken from, so the part that is off screen is the
  // wrapper, not the sheet itself.
  const sheet = document.createElement('div');
  sheet.style.cssText = `width:${WIDTH}px;background:#fff`;
  sheet.append(element.cloneNode(true));
  paper.append(sheet);
  document.body.append(paper);
  try {
    await document.fonts.ready;
    await save(sheet, name);
  } finally {
    paper.remove();
  }
}

/** A printable HTML page from the API (contract, HR letter). */
export async function htmlPdf(html: string, name: string): Promise<void> {
  const frame = document.createElement('iframe');
  // No scripts inside; same origin only so that the page can be measured and drawn.
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;top:0;left:-9999px;width:${WIDTH}px;height:${HEIGHT}px;border:0`;
  frame.srcdoc = html;
  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      frame.onerror = () => reject(new Error('pdf'));
      document.body.append(frame);
    });
    const doc = frame.contentDocument!;
    doc.body.style.padding = '0';
    const sheet = doc.createElement('div');
    sheet.style.background = '#fff';
    sheet.append(...doc.body.childNodes);
    doc.body.append(sheet);
    await save(sheet, name, true);
  } finally {
    frame.remove();
  }
}

async function save(node: HTMLElement, name: string, systemFonts = false): Promise<void> {
  const { toCanvas } = await import('html-to-image');
  const box = node.getBoundingClientRect();
  const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS / (box.width * box.height)));
  const options = { pixelRatio: scale, backgroundColor: '#ffffff', skipFonts: systemFonts };
  // Safari draws the first time before the fonts inside the picture are ready.
  if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await toCanvas(node, options);
  const whole = await toCanvas(node, options);

  const blocks = [...node.querySelectorAll<HTMLElement>(WHOLE)].map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - box.top, bottom: r.bottom - box.top };
  });
  const pages: Array<{ jpeg: Uint8Array<ArrayBuffer>; width: number; height: number }> = [];
  for (let top = 0; top < box.height - 1; ) {
    const bottom = pageEnd(blocks, top, box.height);
    const canvas = document.createElement('canvas');
    canvas.width = whole.width;
    canvas.height = Math.max(1, Math.round((bottom - top) * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(whole, 0, -Math.round(top * scale));
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('pdf');
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
    top = bottom;
  }

  const url = URL.createObjectURL(pdfFile(pages, name));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The lowest place on this page that does not cut a row or a paragraph in two. */
export function pageEnd(blocks: Array<{ top: number; bottom: number }>, top: number, total: number): number {
  const limit = top + HEIGHT;
  if (total <= limit) return total;
  let end = limit;
  for (let moved = true; moved; ) {
    moved = false;
    for (const b of blocks) {
      if (b.top < end && b.bottom > end + 0.5 && b.top > top) {
        end = b.top;
        moved = true;
      }
    }
  }
  return end > top + 1 ? end : limit;
}

/** The smallest valid PDF: one JPEG per A4 page. */
export function pdfFile(pages: Array<{ jpeg: Uint8Array<ArrayBuffer>; width: number; height: number }>, title: string): Blob {
  const text = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (p: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof p === 'string' ? text.encode(p) : p;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (n: number, body: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets[n] = length;
    add(`${n} 0 obj\n${body}\n`);
    if (stream) {
      add('stream\n');
      add(stream);
      add('\nendstream\n');
    }
    add('endobj\n');
  };

  const pt = 72 / 96;
  const [pageW, pageH] = [((210 * 72) / 25.4).toFixed(2), (297 * 72) / 25.4];
  const utf16 = [...title].flatMap((ch) => Array.from({ length: ch.length }, (_, i) => ch.charCodeAt(i).toString(16).padStart(4, '0'))).join('');
  add('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  object(3, `<< /Title <feff${utf16}> /Creator (Basma) >>`);
  pages.forEach((p, i) => {
    const n = 4 + i * 3;
    const w = WIDTH * pt;
    const h = (p.height / p.width) * w;
    const draw = text.encode(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${(MARGIN * pt).toFixed(2)} ${(pageH - MARGIN * pt - h).toFixed(2)} cm /Im Do Q`);
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH.toFixed(2)}] /Resources << /XObject << /Im ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    object(n + 1, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    object(n + 2, `<< /Length ${draw.length} >>`, draw);
  });
  const start = length;
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const at of offsets.slice(1)) add(`${String(at).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
