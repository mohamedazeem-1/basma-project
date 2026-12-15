import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { sentSms } = await import('../dist/sms/sms.js');
const { normalizeEgPhone } = await import('../dist/auth/phone-login.service.js');
const { totp } = await import('../dist/auth/totp.js');

let api: TestApi;
let owner: string;
let hrId: string;
const PASSWORD = 'correct-horse-battery';

async function hire(token: string, code: string, email: string, phone: string, role = 'employee'): Promise<string> {
  const r = await api.call('POST', '/employees', {
    token,
    body: { code, fullName: `Person ${code}`, hireDate: '2024-01-01', basicSalary: 9000, phone, login: { email, password: PASSWORD, role } },
  });
  assert.equal(r.status, 201, r.text);
  return r.body.id;
}

/** Clears codes between tests, so the per-number limit starts fresh. */
async function clearCodes(): Promise<void> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('delete from phone_login_codes');
  await c.end();
}

function lastCode(to: string): string {
  const m = [...sentSms].reverse().find((s) => s.to === to);
  assert.ok(m, `no SMS to ${to}`);
  const code = /\d{6}/.exec(m.text)?.[0];
  assert.ok(code);
  return code;
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Phone Co', ownerName: 'Owner', email: 'owner@phone.test', password: PASSWORD } })).body.accessToken;
  await hire(owner, 'P-1', 'ali@phone.test', '01012345678');
  hrId = await hire(owner, 'P-2', 'hr@phone.test', '01122223333', 'hr');
});
beforeEach(clearCodes);
after(async () => api?.close());

describe('sign-in by phone', () => {
  test('numbers are read the same way in TypeScript and SQL', async () => {
    const samples = ['01012345678', '+201012345678', '00201012345678', '010-1234-5678', '٠١٠١٢٣٤٥٦٧٨', '0221234567', '01312345678', '12345', ''];
    const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await c.connect();
    try {
      for (const s of samples) {
        const sql = (await c.query('select normalize_eg_phone($1) as p', [s])).rows[0].p;
        assert.equal(normalizeEgPhone(s), sql, s);
      }
    } finally {
      await c.end();
    }
    assert.equal(normalizeEgPhone('٠١٠١٢٣٤٥٦٧٨'), '201012345678');
    assert.equal(normalizeEgPhone('0221234567'), null, 'landlines cannot get SMS');
  });

  test('code by SMS signs the employee in once', async () => {
    assert.deepEqual((await api.call('GET', '/auth/methods')).body, { email: true, phone: true, passwordReset: true });
    const before = sentSms.length;
    const req = await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } });
    assert.equal(req.status, 200, req.text);
    assert.equal(sentSms.length, before + 1);
    const code = lastCode('201012345678');
    assert.match(sentSms.at(-1)!.text, /كود الدخول إلى بصمة/);

    const wrong = await api.call('POST', '/auth/phone/verify', { body: { phone: '01012345678', code: code === '000000' ? '111111' : '000000' } });
    assert.equal(wrong.status, 401);
    // Any way of typing the number works, Arabic digits included.
    const ok = await api.call('POST', '/auth/phone/verify', { body: { phone: '+20 10 1234 5678', code } });
    assert.equal(ok.status, 200, ok.text);
    assert.ok(ok.body.accessToken);
    assert.equal(ok.body.user.email, 'ali@phone.test');
    assert.ok(ok.body.user.employeeId);

    const again = await api.call('POST', '/auth/phone/verify', { body: { phone: '01012345678', code } });
    assert.equal(again.status, 401, 'a code works once');
  });

  test('unknown numbers get the same answer and no SMS', async () => {
    const before = sentSms.length;
    for (const phone of ['01099999999', 'not a phone']) {
      const r = await api.call('POST', '/auth/phone/request', { body: { phone } });
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, { sent: true, expiresIn: 300 });
    }
    assert.equal(sentSms.length, before);
  });

  test('a code locks after 5 wrong tries; 3 codes per number per 15 minutes', async () => {
    await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } });
    const code = lastCode('201012345678');
    const bad = code === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) assert.equal((await api.call('POST', '/auth/phone/verify', { body: { phone: '01012345678', code: bad } })).status, 401);
    assert.equal((await api.call('POST', '/auth/phone/verify', { body: { phone: '01012345678', code } })).status, 401, 'locked even with the right code');

    assert.equal((await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } })).status, 200);
    assert.equal((await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } })).status, 200);
    assert.equal((await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } })).status, 429);
  });

  test('an authenticator app is still asked for', async () => {
    const hr = (await api.call('POST', '/auth/login', { body: { email: 'hr@phone.test', password: PASSWORD } })).body.accessToken;
    const setup = await api.call('POST', '/auth/2fa/setup', { token: hr });
    assert.equal((await api.call('POST', '/auth/2fa/enable', { token: hr, body: { code: totp(setup.body.secret) } })).status, 200);

    await api.call('POST', '/auth/phone/request', { body: { phone: '٠١١٢٢٢٢٣٣٣٣' } });
    const code = lastCode('201122223333');
    const first = await api.call('POST', '/auth/phone/verify', { body: { phone: '01122223333', code } });
    assert.deepEqual(first.body, { twoFactorRequired: true });
    const ok = await api.call('POST', '/auth/phone/verify', { body: { phone: '01122223333', code, totpCode: totp(setup.body.secret) } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.user.employeeId, hrId);
  });

  test('a number on two accounts must use email', async () => {
    const other = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Second', ownerName: 'Owner', email: 'owner@second.test', password: PASSWORD } })).body.accessToken;
    await hire(other, 'S-1', 'ali2@second.test', '01012345678');
    await api.call('POST', '/auth/phone/request', { body: { phone: '01012345678' } });
    const r = await api.call('POST', '/auth/phone/verify', { body: { phone: '01012345678', code: lastCode('201012345678') } });
    assert.equal(r.status, 409);
  });
});
