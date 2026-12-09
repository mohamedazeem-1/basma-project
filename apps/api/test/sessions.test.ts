import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { sentMail } = await import('../dist/mail/mail.js');

let api: TestApi;
const PASSWORD = 'correct-horse-battery';

async function sql(q: string, params: unknown[] = []): Promise<any[]> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(q, params)).rows;
  } finally {
    await c.end();
  }
}

async function signIn(email: string, password = PASSWORD): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

const me = async (token: string) => (await api.call('GET', '/auth/me', { token })).status;

before(async () => {
  await resetDatabase();
  api = await startApi();
  const owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Session Co', ownerName: 'Owner', email: 'owner@session.test', password: PASSWORD } })).body.accessToken;
  for (const [code, email] of [['S-1', 'sara@session.test'], ['S-2', 'samy@session.test'], ['S-3', 'salma@session.test']]) {
    const r = await api.call('POST', '/employees', {
      token: owner,
      body: { code, fullName: `Person ${code}`, hireDate: '2024-01-01', basicSalary: 9000, login: { email, password: PASSWORD } },
    });
    assert.equal(r.status, 201, r.text);
  }
});
after(async () => api?.close());

describe('security headers', () => {
  test('every answer carries them', async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'none'.*frame-ancestors 'none'/);
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('ending sessions', () => {
  test('a new password signs out other devices; this device keeps working', async () => {
    const phone = await signIn('sara@session.test');
    const laptop = await signIn('sara@session.test');
    const r = await api.call('POST', '/auth/change-password', { token: laptop, body: { currentPassword: PASSWORD, newPassword: 'sara-new-password' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(await me(phone), 401);
    assert.equal(await me(laptop), 401);
    assert.equal(await me(r.body.accessToken), 200);
  });

  test('"sign out of other devices"', async () => {
    const phone = await signIn('samy@session.test');
    const laptop = await signIn('samy@session.test');
    const r = await api.call('POST', '/auth/sign-out-others', { token: laptop });
    assert.equal(r.status, 200, r.text);
    assert.equal(await me(phone), 401);
    assert.equal(await me(laptop), 401);
    assert.equal(await me(r.body.accessToken), 200);
    assert.equal(r.body.user.email, 'samy@session.test');
  });

  test('a reset by email signs out every device', async () => {
    const phone = await signIn('salma@session.test');
    sentMail.length = 0;
    await api.call('POST', '/auth/password/forgot', { body: { email: 'salma@session.test' } });
    let text = '';
    for (let i = 0; i < 50 && !text; i++) {
      text = sentMail.find((m) => m.to === 'salma@session.test')?.text ?? '';
      if (!text) await new Promise((res) => setTimeout(res, 20));
    }
    const token = /token=([\w-]+)/.exec(text)?.[1];
    assert.ok(token);
    assert.equal((await api.call('POST', '/auth/password/reset', { body: { token, password: 'salma-new-password' } })).status, 200);
    assert.equal(await me(phone), 401);
    assert.equal(await me(await signIn('salma@session.test', 'salma-new-password')), 200);
  });

  test('a deactivated account is signed out at once', async () => {
    const token = await signIn('owner@session.test');
    await sql(`update users set is_active = false where email = 'owner@session.test'`);
    try {
      assert.equal(await me(token), 401);
    } finally {
      await sql(`update users set is_active = true where email = 'owner@session.test'`);
    }
    assert.equal(await me(token), 200);
  });

  test('the role is read from the account, not from an older token', async () => {
    const token = await signIn('owner@session.test');
    // Only owner and HR may add employees; an empty body gets past the role check to validation.
    assert.equal((await api.call('POST', '/employees', { token, body: {} })).status, 400);
    await sql(`update users set role = 'employee' where email = 'owner@session.test'`);
    try {
      assert.equal((await api.call('POST', '/employees', { token, body: {} })).status, 403);
    } finally {
      await sql(`update users set role = 'owner' where email = 'owner@session.test'`);
    }
  });
});
