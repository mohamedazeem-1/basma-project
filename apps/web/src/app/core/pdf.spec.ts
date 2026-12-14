import { pageEnd, pdfFile } from './pdf';

describe('pdf', () => {
  it('moves a row that would be cut to the next page', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ top: i * 40, bottom: (i + 1) * 40 }));
    const first = pageEnd(rows, 0, 2400);
    expect(first % 40).toBe(0);
    expect(first).toBeGreaterThan(900);
    let pages = 0;
    for (let top = 0; top < 2400; pages++) top = pageEnd(rows, top, 2400);
    expect(pages).toBe(3);
  });

  it('still cuts something taller than a page', () => {
    expect(pageEnd([{ top: 0, bottom: 5000 }], 0, 5000)).toBeGreaterThan(900);
  });

  it('writes a valid file whose index points at its objects', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const file = pdfFile([{ jpeg, width: 10, height: 10 }, { jpeg, width: 10, height: 5 }], 'قسيمة');
    const s = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsBinaryString(file);
    });
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/Count 2');
    const at = [...s.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    expect(at.length).toBe(9);
    at.forEach((o, i) => expect(s.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
