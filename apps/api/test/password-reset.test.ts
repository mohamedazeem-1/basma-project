import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { sentMail } = await import('../dist/mail/mail.js');

let api: TestApi;
let owner: string;
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'a-brand-new-password';

/** Emails go out after the answer, so wait a moment for them. */
async function mailTo(to: string, subject: RegExp): Promise<{ text: string; html: string; subject: string }> {
  for (let i = 0; i < 50; i++) {
    const m = [...sentMail].reverse().find((x) => x.to === to && subject.test(x.subject));
    if (m) return m;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`no email "${subject}" to ${to}`);
}

function tokenOf(text: string): string {
  const t = /reset-password\?token=([\w-]+)/.exec(text)?.[1];
  assert.ok(t, 'no link in the email');
  return t;
}

async function sql(q: string, params: unknown[] = []): Promise<any[]> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(q, params)).rows;
  } finally {
    await c.end();
  }
}

async function login(email: string, password: string): Promise<number> {
  return (await api.call('POST', '/auth/login', { body: { email, password } })).status;
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'شركة البريد', ownerName: 'Owner', email: 'owner@mail.test', password: PASSWORD } });
  assert.equal(r.status, 201, r.text);
  owner = r.body.accessToken;
  const e = await api.call('POST', '/employees', {
    token: owner,
    body: { code: 'M-1', fullName: 'Mona', hireDate: '2024-01-01', basicSalary: 9000, login: { email: 'mona@mail.test', password: PASSWORD } },
  });
  assert.equal(e.status, 201, e.text);
});
beforeEach(async () => {
  sentMail.length = 0;
  await sql('delete from password_reset_tokens');
});
after(async () => api?.close());

describe('forgot password', () => {
  test('a new company owner gets a welcome email', async () => {
    await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Welcome Co', ownerName: 'Wael', email: 'wael@mail.test', password: PASSWORD } });
    const m = await mailTo('wael@mail.test', /Welcome Co/);
    assert.match(m.text, /Wael/);
    assert.match(m.html, /dir="rtl"/);
  });

  test('the server says it offers password reset', async () => {
    const r = await api.call('GET', '/auth/methods');
    assert.equal(r.body.passwordReset, true);
  });

  test('a link by email sets a new password once', async () => {
    const r = await api.call('POST', '/auth/password/forgot', { body: { email: 'MONA@mail.test' } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.body, { sent: true });
    const token = tokenOf((await mailTo('MONA@mail.test', /كلمة المرور/)).text);

    // Only a hash is stored.
    const rows = await sql('select token_hash from password_reset_tokens');
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].token_hash, token);

    const done = await api.call('POST', '/auth/password/reset', { body: { token, password: NEW_PASSWORD } });
    assert.equal(done.status, 200, done.text);
    assert.equal(await login('mona@mail.test', PASSWORD), 401);
    assert.equal(await login('mona@mail.test', NEW_PASSWORD), 200);
    await mailTo('mona@mail.test', /تم تغيير/);

    const again = await api.call('POST', '/auth/password/reset', { body: { token, password: 'yet-another-password' } });
    assert.equal(again.status, 400);
    assert.equal(await login('mona@mail.test', NEW_PASSWORD), 200);
  });

  test('an unknown email gets the same answer and no email', async () => {
    const r = await api.call('POST', '/auth/password/forgot', { body: { email: 'nobody@mail.test' } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { sent: true });
    await new Promise((res) => setTimeout(res, 100));
    assert.equal(sentMail.length, 0);
  });

  test('a new link replaces the older one, and old links expire', async () => {
    await api.call('POST', '/auth/password/forgot', { body: { email: 'owner@mail.test' } });
    const first = tokenOf((await mailTo('owner@mail.test', /كلمة المرور/)).text);
    sentMail.length = 0;
    await api.call('POST', '/auth/password/forgot', { body: { email: 'owner@mail.test' } });
    const second = tokenOf((await mailTo('owner@mail.test', /كلمة المرور/)).text);
    assert.notEqual(first, second);
    assert.equal((await api.call('POST', '/auth/password/reset', { body: { token: first, password: NEW_PASSWORD } })).status, 400);

    await sql(`update password_reset_tokens set expires_at = now() - interval '1 minute'`);
    assert.equal((await api.call('POST', '/auth/password/reset', { body: { token: second, password: NEW_PASSWORD } })).status, 400);
    assert.equal(await login('owner@mail.test', PASSWORD), 200);
  });

  test('at most three links in a few minutes', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await api.call('POST', '/auth/password/forgot', { body: { email: 'owner@mail.test' } });
      assert.equal(r.status, 200);
    }
    const rows = await sql('select count(*)::int as n from password_reset_tokens');
    assert.equal(rows[0].n, 3);
  });

  test('a deactivated account gets no link, and its open link stops working', async () => {
    await api.call('POST', '/auth/password/forgot', { body: { email: 'mona@mail.test' } });
    const token = tokenOf((await mailTo('mona@mail.test', /كلمة المرور/)).text);
    await sql(`update users set is_active = false where lower(email) = 'mona@mail.test'`);
    try {
      assert.equal((await api.call('POST', '/auth/password/reset', { body: { token, password: 'one-more-password' } })).status, 400);
      sentMail.length = 0;
      await api.call('POST', '/auth/password/forgot', { body: { email: 'mona@mail.test' } });
      await new Promise((res) => setTimeout(res, 100));
      assert.equal(sentMail.length, 0);
    } finally {
      await sql(`update users set is_active = true where lower(email) = 'mona@mail.test'`);
    }
  });

  test('a short password or a made-up token is refused', async () => {
    await api.call('POST', '/auth/password/forgot', { body: { email: 'owner@mail.test' } });
    const token = tokenOf((await mailTo('owner@mail.test', /كلمة المرور/)).text);
    assert.equal((await api.call('POST', '/auth/password/reset', { body: { token, password: 'short' } })).status, 400);
    assert.equal((await api.call('POST', '/auth/password/reset', { body: { token: 'x'.repeat(43), password: NEW_PASSWORD } })).status, 400);
  });

  test('changing the password while signed in sends a notice', async () => {
    const r = await api.call('POST', '/auth/change-password', { token: owner, body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } });
    assert.equal(r.status, 200, r.text);
    await mailTo('owner@mail.test', /تم تغيير/);
  });
});
