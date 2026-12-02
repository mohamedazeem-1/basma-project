import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hotp, base32Decode, base32Encode, verifyTotp, totp } from '../dist/auth/totp.js';
import { hashPassword, verifyPassword } from '../dist/auth/password.js';
import { parseNationalId } from '../dist/employees/egypt-id.js';
import { issueQrToken, verifyQrToken } from '../dist/attendance/qr.js';
import { distanceMeters } from '../dist/attendance/geo.js';
import { cairoParts, completedYears, periodBounds, workingDays } from '../dist/common/dates.js';

test('HOTP matches the RFC 4226 test vectors', () => {
  const key = Buffer.from('12345678901234567890');
  const expected = ['755224', '287082', '359152', '969429', '338314'];
  expected.forEach((code, i) => assert.equal(hotp(key, i), code));
});

test('TOTP round trip and base32', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode(secret), Buffer.from('12345678901234567890'));
  const now = Date.now();
  assert.equal(verifyTotp(secret, totp(secret, now), now), true);
  assert.equal(verifyTotp(secret, totp(secret, now - 30_000), now), true);
  assert.equal(verifyTotp(secret, totp(secret, now - 120_000), now), false);
});

test('password hashing', async () => {
  const h = await hashPassword('s3cret-password');
  assert.equal(await verifyPassword('s3cret-password', h), true);
  assert.equal(await verifyPassword('wrong', h), false);
});

test('Egyptian national ID', () => {
  assert.deepEqual(parseNationalId('29001010100015'), { birthDate: '1990-01-01', gender: 'male', governorateCode: '01' });
  assert.equal(parseNationalId('30503150100026')?.gender, 'female');
  assert.equal(parseNationalId('29002300100015'), null, 'Feb 30');
  assert.equal(parseNationalId('19001010100015'), null);
});

test('QR tokens rotate and cannot be forged', () => {
  const now = Date.now();
  const { token } = issueQrToken('secret', 'company-a', now);
  assert.equal(verifyQrToken('secret', 'company-a', token, now), true);
  assert.equal(verifyQrToken('secret', 'company-b', token, now), false);
  assert.equal(verifyQrToken('other', 'company-a', token, now), false);
  assert.equal(verifyQrToken('secret', 'company-a', token, now + 90_000), false);
});

test('geo distance', () => {
  // Tahrir Square → Giza pyramids ≈ 13 km
  const d = distanceMeters({ lat: 30.0444, lng: 31.2357 }, { lat: 29.9792, lng: 31.1342 });
  assert.ok(d > 11_000 && d < 13_500, String(d));
});

test('date helpers (Cairo time, working days, periods)', () => {
  assert.deepEqual(cairoParts(new Date('2026-11-10T07:40:00Z')), { date: '2026-11-10', minutes: 9 * 60 + 40 });
  assert.equal(cairoParts(new Date('2026-11-10T22:30:00Z')).date, '2026-11-11');
  assert.equal(workingDays('2026-12-13', '2026-12-19', [5, 6]), 5);
  assert.deepEqual(periodBounds('2026-02'), { start: '2026-02-01', end: '2026-02-28', days: 28 });
  assert.equal(completedYears('2020-03-15', '2026-03-14'), 5);
  assert.equal(completedYears('2020-03-15', '2026-03-15'), 6);
});
