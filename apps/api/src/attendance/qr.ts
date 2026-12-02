/**
 * Rotating attendance QR codes. The office screen shows a code that changes every
 * WINDOW_SECONDS; the phone scans it and sends it with the check-in. A code is accepted
 * for the window it was made in and the one before (scan + network delay, offline sync
 * uses the event time).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const WINDOW_SECONDS = 30;

function sign(secret: string, companyId: string, window: number): string {
  return createHmac('sha256', secret).update(`basma-qr:${companyId}:${window}`).digest('base64url').slice(0, 22);
}

export function issueQrToken(secret: string, companyId: string, at = Date.now()): { token: string; expiresAt: string } {
  const window = Math.floor(at / 1000 / WINDOW_SECONDS);
  return { token: `${window}.${sign(secret, companyId, window)}`, expiresAt: new Date((window + 1) * WINDOW_SECONDS * 1000).toISOString() };
}

export function verifyQrToken(secret: string, companyId: string, token: string, at = Date.now()): boolean {
  const [w, sig] = token.split('.');
  const window = Number(w);
  if (!Number.isInteger(window) || !sig) return false;
  const current = Math.floor(at / 1000 / WINDOW_SECONDS);
  if (window > current || window < current - 1) return false;
  const expected = Buffer.from(sign(secret, companyId, window));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
