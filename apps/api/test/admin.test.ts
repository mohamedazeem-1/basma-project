import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { createAdmin } = await import('../dist/db/create-admin.js');
const { totp } = await import('../dist/auth/totp.js');
const { todayInCairo } = await import('../dist/common/dates.js');

let api: TestApi;
let owner: string;
let admin: string;
let secret: string;
const PASSWORD = 'admin-pass-for-tests-only';

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  const r = await api.call('POST', '/auth/register', {
    body: { acceptTerms: true, companyName: 'Tenant Co', ownerName: 'Owner', email: 'owner@tenant.test', password: 'correct-horse-battery' },
  });
  owner = r.body.accessToken;
  const a = await createAdmin('staff@basma.test', 'Salma Reda', process.env.MIGRATION_DATABASE_URL, PASSWORD);
  secret = a.totpSecret;
});
after(async () => api?.close());

describe('platform admin', () => {
  test('sign-in needs the password and the two-factor code', async () => {
    const wrongCode = await api.call('POST', '/admin/auth/login', { body: { email: 'staff@basma.test', password: PASSWORD, totpCode: '000000' } });
    assert.equal(wrongCode.status, 401);
    const wrongPass = await api.call('POST', '/admin/auth/login', { body: { email: 'staff@basma.test', password: 'nope-nope', totpCode: totp(secret) } });
    assert.equal(wrongPass.status, 401);
    const ok = await api.call('POST', '/admin/auth/login', { body: { email: 'STAFF@basma.test', password: PASSWORD, totpCode: totp(secret) } });
    assert.equal(ok.status, 200, ok.text);
    admin = ok.body.accessToken;
    assert.equal(ok.body.admin.fullName, 'Salma Reda');
    const me = await api.call('GET', '/admin/auth/me', { token: admin });
    assert.equal(me.body.email, 'staff@basma.test');
  });

  test('company tokens never reach the admin panel, admin tokens never reach company routes', async () => {
    assert.equal((await api.call('GET', '/admin/companies', { token: owner })).status, 403);
    assert.equal((await api.call('GET', '/admin/rules/EG', { token: owner })).status, 403);
    assert.equal((await api.call('GET', '/admin/companies')).status, 401);
    assert.equal((await api.call('GET', '/employees', { token: admin })).status, 401);
    assert.equal((await api.call('GET', '/auth/me', { token: admin })).status, 401);
  });

  test('companies list shows summary figures across tenants', async () => {
    const r = await api.call('GET', '/admin/companies', { token: admin });
    assert.equal(r.status, 200, r.text);
    const c = r.body.find((x: { name: string }) => x.name === 'Tenant Co');
    assert.ok(c);
    assert.equal(c.users, 1);
    assert.equal(c.employees, 0);
  });

  test('rule pack: statuses, validation, preview, add, review, remove, history', async () => {
    const pack = await api.call('GET', '/admin/rules/EG', { token: admin });
    assert.equal(pack.status, 200, pack.text);
    const mw = pack.body.entries.filter((e: { kind: string }) => e.kind === 'minimumWage');
    assert.ok(mw.some((e: { status: string }) => e.status === 'in_force'));
    assert.equal((await api.call('GET', '/admin/rules/SA', { token: admin })).status, 404);

    const from = addDays(todayInCairo(), 40);
    // Bad figures are refused before they reach any payroll.
    for (const data of [{ rate: 0.5 }, { rate: '0.0005' }, { rate: 0.0005, extra: 1 }]) {
      const bad = await api.call('POST', '/admin/rules/EG/preview', { token: admin, body: { kind: 'martyrsFund', from, data } });
      assert.equal(bad.status, 400, JSON.stringify(data));
    }
    const badTax = await api.call('POST', '/admin/rules/EG/preview', {
      token: admin,
      body: { kind: 'incomeTax', from, data: { personalExemption: 20000, brackets: [{ upTo: 50000, rate: 0 }, { upTo: 40000, rate: 0.1 }, { upTo: null, rate: 0.2 }] } },
    });
    assert.equal(badTax.status, 400);

    // A higher minimum wage changes nothing on payslips; a higher employee insurance rate lowers net pay.
    const preview = await api.call('POST', '/admin/rules/EG/preview', {
      token: admin,
      body: { kind: 'socialInsurance', from, data: { minInsurableWage: 2700, maxInsurableWage: 16700, employeeRate: 0.12, employerRate: 0.1875 } },
    });
    assert.equal(preview.status, 200, preview.text);
    assert.ok(preview.body.checked > 20);
    assert.equal(preview.body.retroactive, false);
    const c10 = preview.body.cases.find((x: { gross: number }) => x.gross === 10000);
    assert.equal(c10.before.employeeInsurance, 1100);
    assert.equal(c10.after.employeeInsurance, 1200);
    assert.ok(c10.after.net < c10.before.net);

    const add = await api.call('POST', '/admin/rules/EG', {
      token: admin,
      body: { kind: 'minimumWage', from, data: { monthly: 9000 }, source: 'Test decree for the admin panel', needsReview: true, note: 'scheduled' },
    });
    assert.equal(add.status, 201, add.text);
    const dup = await api.call('POST', '/admin/rules/EG', { token: admin, body: { kind: 'minimumWage', from, data: { monthly: 9100 }, source: 'Duplicate date entry' } });
    assert.equal(dup.status, 409);

    const after1 = await api.call('GET', '/admin/rules/EG', { token: admin });
    const added = after1.body.entries.find((e: { kind: string; from: string }) => e.kind === 'minimumWage' && e.from === from);
    assert.equal(added.status, 'scheduled');
    assert.equal(added.needsReview, true);
    assert.equal(after1.body.changes[0].action, 'add');
    assert.equal(after1.body.changes[0].by, 'Salma Reda');

    // Companies see the new figure through the read-only endpoint.
    const tenantView = await api.call('GET', '/rules/EG', { token: owner });
    assert.ok(tenantView.body.some((e: { kind: string; from: string }) => e.kind === 'minimumWage' && e.from === from));

    assert.equal((await api.call('POST', `/admin/rules/EG/minimumWage/${from}/review`, { token: admin, body: { note: 'checked by counsel' } })).status, 200);
    assert.equal((await api.call('POST', `/admin/rules/EG/minimumWage/${from}/review`, { token: admin, body: {} })).status, 404);

    assert.equal((await api.call('DELETE', `/admin/rules/EG/minimumWage/${from}`, { token: admin, body: {} })).status, 200);
    const final = await api.call('GET', '/admin/rules/EG', { token: admin });
    assert.ok(!final.body.entries.some((e: { kind: string; from: string }) => e.kind === 'minimumWage' && e.from === from));
    assert.deepEqual(final.body.changes.slice(0, 3).map((c: { action: string }) => c.action), ['remove', 'review', 'add']);
  });

  test('entries in force cannot be removed or changed, even straight in the database', async () => {
    const pack = await api.call('GET', '/admin/rules/EG', { token: admin });
    const live = pack.body.entries.find((e: { kind: string; status: string }) => e.kind === 'martyrsFund' && e.status === 'in_force');
    const del = await api.call('DELETE', `/admin/rules/EG/martyrsFund/${live.from}`, { token: admin, body: {} });
    assert.equal(del.status, 400);

    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    try {
      await assert.rejects(c.query(`update rule_entries set data = '{"rate":0.001}' where kind = 'martyrsFund' and effective_from = $1`, [live.from]), /in force/);
      await assert.rejects(c.query(`delete from rule_entries where kind = 'martyrsFund' and effective_from = $1`, [live.from]), /in force/);
    } finally {
      await c.end();
    }
  });
});
