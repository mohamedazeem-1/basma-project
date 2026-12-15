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

test('shift law checks (Labour Law 14/2025)', async () => {
  const { shiftWarnings, shiftLength } = await import('../dist/schedule/schedule-rules.js');
  const codes = (s: object) => shiftWarnings(s).map((w: { code: string }) => w.code);
  assert.deepEqual(codes({ startTime: '09:00', endTime: '17:00', breakMinutes: 60, workDays: [0, 1, 2, 3, 4] }), []);
  assert.deepEqual(codes({ startTime: '07:00', endTime: '19:00', breakMinutes: 30, workDays: [0, 1, 2, 3, 4, 6] }), ['WORK_OVER_8H', 'PRESENCE_OVER_10H', 'BREAK_TOO_SHORT', 'WEEK_OVER_48H']);
  assert.deepEqual(codes({ startTime: '09:00', endTime: '15:00', breakMinutes: 0, workDays: [0, 1, 2, 3, 4, 5, 6] }), ['BREAK_TOO_SHORT', 'NO_WEEKLY_REST']);
  assert.equal(shiftLength('22:00', '06:00'), 480);
});

test('lateness and overtime for one day', async () => {
  const { dayFigures, nightMinutes } = await import('../dist/schedule/schedule-rules.js');
  const o = { overtimeMinMinutes: 30, nightStart: '19:00', nightEnd: '07:00' };
  const day = { dayType: 'work', shiftId: 's', startTime: '09:00', endTime: '17:00', breakMinutes: 60, graceMinutes: 15 };
  // 09:40 → 20:30: 40 late; 17:00–19:00 day overtime, 19:00–20:30 night.
  assert.deepEqual(dayFigures(day, 580, 1230, o), { lateMinutes: 40, workedMinutes: 650, scheduledMinutes: 420, overtimeDayMinutes: 120, overtimeNightMinutes: 90, overtimeRestMinutes: 0 });
  // Within grace, and 20 minutes after the end is under the minimum.
  const short = dayFigures(day, 550, 1040, o);
  assert.equal(short.lateMinutes, 0);
  assert.equal(short.overtimeDayMinutes + short.overtimeNightMinutes, 0);
  // Rest day: all of it is rest-day overtime.
  assert.equal(dayFigures({ dayType: 'rest', shiftId: null }, 600, 840, o).overtimeRestMinutes, 240);
  // Night shift 22:00–06:00, out at 07:30 next day: 06:00–07:00 night, 07:00–07:30 day.
  const night = dayFigures({ dayType: 'work', shiftId: 'n', startTime: '22:00', endTime: '06:00', breakMinutes: 60, graceMinutes: 15 }, 1325, 1890, o);
  assert.deepEqual([night.lateMinutes, night.overtimeNightMinutes, night.overtimeDayMinutes, night.scheduledMinutes], [0, 60, 30, 420]);
  assert.equal(nightMinutes(0, 1440, '19:00', '07:00'), 720);
});

test('Sham El-Nessim follows Coptic Easter', async () => {
  const { orthodoxEaster, suggestedHolidays } = await import('../dist/schedule/egypt-holidays.js');
  assert.equal(orthodoxEaster(2025), '2025-04-20');
  assert.equal(orthodoxEaster(2026), '2026-04-12');
  assert.equal(orthodoxEaster(2027), '2027-05-02');
  const h = suggestedHolidays(2027);
  assert.ok(h.some((x: { date: string; nameEn: string }) => x.date === '2027-05-03' && x.nameEn === 'Sham El-Nessim'));
  assert.ok(h.filter((x: { tentative: boolean }) => x.tentative).length >= 5);
});

test('production refuses to start with missing or example settings, and lists them all', async () => {
  const { checkProductionConfig } = await import('../dist/production-check.js');
  const quiet = { warn: () => undefined } as never;
  assert.doesNotThrow(() => checkProductionConfig({ NODE_ENV: 'development' }, quiet));
  assert.throws(
    () => checkProductionConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://basma_app:change-me-app@db/basma', APP_URL: 'http://basma.app' }, quiet),
    (err: Error) => ['DATABASE_URL', 'JWT_SECRET', 'DATA_ENCRYPTION_KEY', 'APP_URL', 'API_PUBLIC_URL', 'CORS_ORIGINS'].every((n) => err.message.includes(n)),
  );
  const ready = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://basma_app:s3cret@db/basma',
    MIGRATION_DATABASE_URL: 'postgres://basma:s3cret2@db/basma',
    APP_DB_PASSWORD: 's3cret',
    JWT_SECRET: 'a'.repeat(20) + 'bcdefghijklmnopqrstu',
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    APP_URL: 'https://basma.app',
    API_PUBLIC_URL: 'https://basma.app',
    CORS_ORIGINS: 'https://basma.app',
  };
  const warned: string[] = [];
  assert.doesNotThrow(() => checkProductionConfig(ready, { warn: (m: string) => warned.push(m) } as never));
  assert.equal(warned.length, 6);
  // Render with Neon: no DATABASE_URL, it is made from the owner connection and APP_DB_PASSWORD.
  const { DATABASE_URL: _left, ...render } = ready;
  assert.doesNotThrow(() => checkProductionConfig(render, { warn: () => {} } as never));
});

test('TRUST_PROXY accepts a hop count, true/false or addresses', async () => {
  const { trustProxySetting } = await import('../dist/app.factory.js');
  assert.equal(trustProxySetting('1'), 1);
  assert.equal(trustProxySetting('true'), true);
  assert.equal(trustProxySetting(' TRUE '), true);
  assert.equal(trustProxySetting('false'), false);
  assert.equal(trustProxySetting('loopback, 10.0.0.0/8'), 'loopback, 10.0.0.0/8');
});
