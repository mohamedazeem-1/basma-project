/**
 * Egyptian national ID (الرقم القومي): 14 digits.
 *   C YYMMDD GG SSS G K
 *   C   century (2 = 1900s, 3 = 2000s)
 *   GG  governorate of birth
 *   G   9th digit of the serial — odd for male, even for female (13th digit overall)
 *   K   check digit (not validated: the algorithm is not published)
 */
export interface NationalIdInfo {
  birthDate: string;
  gender: 'male' | 'female';
  governorateCode: string;
}

export function parseNationalId(id: string): NationalIdInfo | null {
  if (!/^[23]\d{13}$/.test(id)) return null;
  const century = id[0] === '2' ? 1900 : 2000;
  const year = century + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5));
  const day = Number(id.slice(5, 7));
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const birthDate = d.toISOString().slice(0, 10);
  if (birthDate > new Date().toISOString().slice(0, 10)) return null;
  return {
    birthDate,
    gender: Number(id[12]) % 2 === 1 ? 'male' : 'female',
    governorateCode: id.slice(7, 9),
  };
}
