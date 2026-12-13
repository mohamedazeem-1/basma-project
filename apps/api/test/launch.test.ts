// The launch period: production settings without Paymob, email or SMS accounts.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

process.env.BILLING_PROVIDER = 'off';
process.env.CONTACT_EMAIL = 'hello@launch.test';
const { createBillingGateway } = await import('../dist/billing/gateway.js');
const { BillingService } = await import('../dist/billing/billing.module.js');
const { createResetLink } = await import('../dist/db/reset-link.js');

let api: TestApi;
let owner: string;
const PASSWORD = 'correct-horse-battery';

async function sql<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Launch Co', ownerName: 'Owner', email: 'owner@launch.test', password: PASSWORD } });
  assert.equal(r.status, 201, r.text);
  owner = r.body.accessToken;
});
after(async () => api?.close());

test('production without Paymob keys starts with payments off; with keys it needs all of them', () => {
  assert.equal(createBillingGateway({ NODE_ENV: 'production' }).name, 'off');
  assert.equal(createBillingGateway({ NODE_ENV: 'production', BILLING_PROVIDER: '' }).name, 'off');
  assert.throws(() => createBillingGateway({ NODE_ENV: 'production', PAYMOB_SECRET_KEY: 'k' }), /PAYMOB_PUBLIC_KEY/);
  assert.throws(() => createBillingGateway({ NODE_ENV: 'production', BILLING_PROVIDER: 'fake' }), /not allowed/);
});

test('the website is told that payments are off and how to get in touch', async () => {
  const r = await api.call('GET', '/site');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.paymentsOpen, false);
  assert.equal(r.body.contactEmail, 'hello@launch.test');
});

test('a company whose trial ran out keeps full access, and nothing can be paid', async () => {
  for (const status of ['trialing', 'read_only']) {
    await sql(`update subscriptions set status = $1, trial_ends_at = now() - interval '30 days'`, [status]);
    const hire = await api.call('POST', '/employees', { token: owner, body: { code: `L-${status}`, fullName: 'New Person', hireDate: '2024-01-01', basicSalary: 9000, gender: 'male' } });
    assert.equal(hire.status, 201, hire.text);
    assert.equal((await api.call('GET', '/payroll/runs', { token: owner })).status, 200);
  }
  const s = await api.call('GET', '/billing/subscription', { token: owner });
  assert.equal(s.body.paymentsOpen, false);
  assert.equal(s.body.readOnly, false);
  assert.equal((await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro' } })).status, 409);
  assert.equal((await sql('select count(*)::int as n from invoices'))[0].n, 0);
  const callback = await api.call('POST', '/billing/paymob/callback?hmac=x', { body: { type: 'TRANSACTION', obj: {} } });
  assert.equal(callback.status, 401);
});

test('the billing job keeps every trial at least 14 days long instead of ending it', async () => {
  await sql(`update subscriptions set status = 'trialing', trial_ends_at = now() - interval '3 days'`);
  const { DbService } = await import('../dist/db/db.service.js');
  const db = new DbService();
  try {
    const billing = new BillingService(db, null as never, null as never);
    assert.deepEqual(await billing.runCycle(new Date()), { companies: 1 });
    assert.deepEqual(await billing.runCycle(new Date()), { companies: 0 }, 'nothing left to do an hour later');
  } finally {
    await db.onModuleDestroy();
  }
  const [s] = await sql(`select status, trial_ends_at > now() + interval '14 days' as ok from subscriptions`);
  assert.deepEqual(s, { status: 'trialing', ok: true });
});

test('a reset link made on the server works once', async () => {
  const link = await createResetLink('owner@launch.test', process.env.MIGRATION_DATABASE_URL);
  const token = new URL(link).searchParams.get('token');
  const body = { token, password: 'another-good-password' };
  assert.equal((await api.call('POST', '/auth/password/reset', { body })).status, 200);
  assert.equal((await api.call('POST', '/auth/password/reset', { body })).status, 400);
  assert.equal((await api.call('POST', '/auth/login', { body: { email: 'owner@launch.test', password: body.password } })).status, 200);
  await assert.rejects(createResetLink('nobody@launch.test', process.env.MIGRATION_DATABASE_URL), /No account/);
});

test('the home page payslip matches the payroll engine and refuses nonsense', async () => {
  const { calculateMonthlyPayroll } = await import('@basma/payroll-eg');
  const r = await api.call('GET', '/site/payslip?gross=12000');
  assert.equal(r.status, 200, r.text);
  const expected = calculateMonthlyPayroll({ date: r.body.date, gross: 12000 });
  assert.equal(r.body.net, expected.net);
  assert.equal(r.body.incomeTax, expected.incomeTax);
  assert.equal(r.body.costToCompany, expected.costToCompany);
  assert.ok(r.body.law.minimumWage >= 7000);
  for (const bad of ['', '0', '-5', 'abc', '99999999']) assert.equal((await api.call('GET', `/site/payslip?gross=${bad}`)).status, 400, bad);
});

test('the dashboard trend counts people due in, ends yesterday, and is for staff only', async () => {
  const owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Trend Co', ownerName: 'Owner', email: 'owner@trend.test', password: PASSWORD } })).body.accessToken;
  const hire = await api.call('POST', '/employees', { token: owner, body: { code: 'T-1', fullName: 'Trend Person', hireDate: '2024-01-01', basicSalary: 9000, gender: 'male', login: { email: 'trend@launch.test', password: PASSWORD, role: 'employee' } } });
  assert.equal(hire.status, 201, hire.text);
  const days = (await api.call('GET', '/attendance/trend?days=14', { token: owner })).body;
  assert.equal(days.length, 14);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  assert.ok(days[13].date < today);
  const work = days.filter((d: any) => ![5, 6].includes(new Date(d.date).getUTCDay()));
  assert.ok(days.filter((d: any) => !work.includes(d)).every((d: any) => d.absent === 0), 'nobody is absent on a rest day');
  const day = work.at(-1);
  const before = day.absent;
  assert.ok(before >= 1);
  for (const [kind, at] of [['in', '10:30'], ['out', '17:00']]) {
    const r = await api.call('POST', '/attendance/manual', { token: owner, body: { employeeId: hire.body.id, kind, at: `${day.date}T${at}:00+02:00` } });
    assert.equal(r.status, 201, r.text);
  }
  const after = (await api.call('GET', '/attendance/trend?days=14', { token: owner })).body.find((d: any) => d.date === day.date);
  assert.deepEqual([after.absent, after.late], [before - 1, 1]);
  const staff = (await api.call('POST', '/auth/login', { body: { email: 'trend@launch.test', password: PASSWORD } })).body.accessToken;
  assert.equal((await api.call('GET', '/attendance/trend', { token: staff })).status, 403);
});
