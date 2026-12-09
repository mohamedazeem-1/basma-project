import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { fakeTransactionCallback, fakeTokenCallback, fakeCharges, paymobHmac } = await import('../dist/billing/gateway.js');
const { quote, periodEnd } = await import('../dist/billing/plans.js');
const { totp } = await import('../dist/auth/totp.js');
const { createAdmin } = await import('../dist/db/create-admin.js');

let api: TestApi;
let owner: string;
let accountant: string;
let hr: string;
let companyId: string;
let admin: string;
const PASSWORD = 'correct-horse-battery';

const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const db = async <T = any>(sql: string, params: unknown[] = []) => {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows as T[];
  } finally {
    await c.end();
  }
};
const sub = async () => (await api.call('GET', '/billing/subscription', { token: owner })).body;

async function hire(code: string, extra: Record<string, unknown> = {}) {
  return api.call('POST', '/employees', { token: owner, body: { code, fullName: `Employee ${code}`, hireDate: '2024-01-01', basicSalary: 8000, ...extra } });
}

/** Pays an invoice's checkout through the fake gateway's Paymob-style callback. */
async function payCheckout(orderId: string, totalEgp: number, success = true, saveToken?: string) {
  const t = fakeTransactionCallback(orderId, Math.round(totalEgp * 100), success);
  const r = await api.call('POST', `/billing/paymob/callback?hmac=${t.hmac}`, { body: t.body });
  assert.equal(r.status, 200, r.text);
  if (saveToken) {
    const k = fakeTokenCallback(orderId, saveToken);
    assert.equal((await api.call('POST', `/billing/paymob/callback?hmac=${k.hmac}`, { body: k.body })).status, 200);
  }
  return t;
}

const orderOf = (url: string) => new URL(url).searchParams.get('order')!;

before(async () => {
  await resetDatabase();
  api = await startApi();
  const reg = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Bill Co', ownerName: 'Omar Owner', email: 'owner@bill.test', password: PASSWORD } });
  owner = reg.body.accessToken;
  companyId = reg.body.user.companyId;
  for (const [code, email, role] of [['A-1', 'acc@bill.test', 'accountant'], ['H-1', 'hr@bill.test', 'hr']] as const) {
    assert.equal((await hire(code, { login: { email, password: PASSWORD, role } })).status, 201);
  }
  const login = async (email: string) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken as string;
  accountant = await login('acc@bill.test');
  hr = await login('hr@bill.test');
});

after(() => api?.close());

describe('plans and prices', () => {
  test('prices per employee with the plan minimum, 14% VAT and two free months a year', () => {
    const q = quote('basic', 'monthly', 4);
    assert.equal(q.billedEmployees, 10);
    assert.equal(q.subtotal, 450);
    assert.equal(q.vat, 63);
    assert.equal(q.total, 513);
    const y = quote('pro', 'annual', 20);
    assert.equal(y.subtotal, 20 * 75 * 10);
    assert.equal(y.total, 17100);
    assert.equal(periodEnd('2026-01-31', 'monthly'), '2026-02-28');
    assert.equal(periodEnd('2026-03-15', 'annual'), '2027-03-15');
  });

  test('the plans list is public', async () => {
    const r = await api.call('GET', '/billing/plans');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.plans.map((p: any) => p.id), ['starter', 'basic', 'pro', 'enterprise']);
    assert.equal(r.body.trialDays, 14);
  });
});

describe('trial and checkout', () => {
  test('a new company is on a 14-day Pro trial', async () => {
    const s = await sub();
    assert.equal(s.plan, 'pro');
    assert.equal(s.status, 'trialing');
    const days = (new Date(s.trialEndsAt).getTime() - Date.now()) / DAY;
    assert.ok(days > 13.9 && days <= 14, String(days));
    assert.equal(s.activeEmployees, 2);
    assert.equal(s.quotes.basic.monthly.total, 513);
  });

  test('only the owner chooses a plan; the accountant sees invoices', async () => {
    assert.equal((await api.call('POST', '/billing/checkout', { token: hr, body: { plan: 'basic' } })).status, 403);
    assert.equal((await api.call('POST', '/billing/checkout', { token: accountant, body: { plan: 'basic' } })).status, 403);
    assert.equal((await api.call('GET', '/billing/invoices', { token: accountant })).status, 200);
    assert.equal((await api.call('GET', '/billing/invoices', { token: hr })).status, 403);
  });

  test('a bad or missing signature is refused', async () => {
    const t = fakeTransactionCallback('nope', 100, true);
    assert.equal((await api.call('POST', '/billing/paymob/callback?hmac=00', { body: t.body })).status, 401);
    assert.equal((await api.call('POST', '/billing/paymob/callback', { body: t.body })).status, 401);
    const tampered = { ...t.body, obj: { ...t.body.obj, amount_cents: 1 } };
    assert.equal((await api.call('POST', `/billing/paymob/callback?hmac=${t.hmac}`, { body: tampered })).status, 401);
  });

  test("Paymob's HMAC is SHA-512 over the documented fields in order", () => {
    const obj = { amount_cents: 100, created_at: 'c', currency: 'EGP', error_occured: false, has_parent_transaction: false, id: 7, integration_id: 1, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: 9 }, owner: 2, pending: false, source_data: { pan: '1234', sub_type: 'Visa', type: 'card' }, success: true };
    const expected = createHmac('sha512', 'k').update('100cEGPfalsefalse71truefalsefalsefalsetruefalse92false1234Visacardtrue').digest('hex');
    assert.equal(paymobHmac('TRANSACTION', obj, 'k'), expected);
  });

  let invoiceId: string;
  let total: number;
  test('checkout makes an invoice and a payment link; a declined payment leaves it open', async () => {
    const r = await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'basic', cycle: 'monthly', method: 'card' } });
    assert.equal(r.status, 201, r.text);
    assert.match(r.body.url, /fake-checkout/);
    assert.match(r.body.invoice.number, /^BSM-\d{4}-\d{6}$/);
    invoiceId = r.body.invoice.id;
    total = r.body.invoice.total;
    assert.equal(total, 513);
    await payCheckout(orderOf(r.body.url), total, false);
    const s = await sub();
    assert.equal(s.status, 'trialing');
    assert.equal(s.openInvoice.id, invoiceId);
  });

  test('a paid checkout starts the period, saves the card, and a repeated callback is ignored', async () => {
    const r = await api.call('POST', `/billing/invoices/${invoiceId}/pay`, { token: owner, body: { method: 'card' } });
    assert.equal(r.status, 200, r.text);
    const t = await payCheckout(orderOf(r.body.url), total, true, 'tok_good_card');
    const again = await api.call('POST', `/billing/paymob/callback?hmac=${t.hmac}`, { body: t.body });
    assert.equal(again.body.duplicate, true);
    const s = await sub();
    assert.equal(s.plan, 'basic');
    assert.equal(s.status, 'active');
    assert.equal(s.periodStart, new Date().toISOString().slice(0, 10));
    assert.equal(s.card.masked, 'xxxx-xxxx-xxxx-2346');
    assert.equal(s.openInvoice, null);
    const inv = (await api.call('GET', `/billing/invoices/${invoiceId}`, { token: accountant })).body;
    assert.equal(inv.status, 'paid');
    assert.equal(inv.etaStatus, 'pending');
    assert.equal(inv.customer.name, 'Bill Co');
    // The card token is stored encrypted.
    const [row] = await db('select card_token from subscriptions where company_id = $1', [companyId]);
    assert.ok(!row.card_token.toString('utf8').includes('tok_good_card'));
    const n = await api.call('GET', '/notifications', { token: owner });
    assert.ok(n.body.items.some((x: any) => x.category === 'billing' && x.link === 'billing'), n.text);
  });

  test('after paying, people come back only to our own web app', async () => {
    const own = await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro', returnUrl: 'http://localhost:4200/app/billing?x=1' } });
    assert.equal(new URL(own.body.url).searchParams.get('back'), 'http://localhost:4200/app/billing');
    const evil = await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro', returnUrl: 'https://evil.example/app/billing' } });
    assert.match(new URL(evil.body.url).searchParams.get('back')!, /^http:\/\/localhost:4200\//);
  });

  test('an amount that does not match the invoice does not pay it', async () => {
    const r = await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro', cycle: 'annual' } });
    await payCheckout(orderOf(r.body.url), 1);
    assert.equal((await api.call('GET', `/billing/invoices/${r.body.invoice.id}`, { token: owner })).body.status, 'open');
    assert.equal((await sub()).plan, 'basic');
  });

  test('bank transfer is for annual payments and is confirmed by Basma staff', async () => {
    assert.equal((await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro', cycle: 'monthly', method: 'bank_transfer' } })).status, 400);
    const r = await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'pro', cycle: 'annual', method: 'bank_transfer' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.url, undefined);
    // The earlier open "new" invoice was replaced by this one.
    const list = (await api.call('GET', '/billing/invoices', { token: owner })).body;
    assert.equal(list.filter((i: any) => i.status === 'open').length, 1);
    // Left open for the admin test below.
  });
});

describe('plan limits and read-only', () => {
  test('Starter: up to 5 employees and no payroll', async () => {
    await db(`update subscriptions set plan = 'starter', status = 'active' where company_id = $1`, [companyId]);
    assert.equal((await api.call('GET', '/payroll/runs', { token: owner })).status, 402);
    for (const code of ['S-1', 'S-2', 'S-3']) assert.equal((await hire(code)).status, 201);
    const sixth = await hire('S-4');
    assert.equal(sixth.status, 402);
    assert.equal(sixth.body.code, 'plan_limit');
    // Choosing Starter is allowed with 5 active employees.
    assert.equal((await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'starter' } })).status, 201);
  });

  test('a read-only account can read but not change anything, except paying', async () => {
    await db(`update subscriptions set status = 'read_only' where company_id = $1`, [companyId]);
    assert.equal((await api.call('GET', '/employees', { token: owner })).status, 200);
    const w = await api.call('POST', '/company/departments', { token: owner, body: { name: 'Ops' } });
    assert.equal(w.status, 402);
    assert.equal(w.body.code, 'read_only');
    assert.equal((await api.call('GET', '/billing/subscription', { token: hr })).body.readOnly, true);
    assert.equal((await api.call('POST', '/billing/checkout', { token: owner, body: { plan: 'basic' } })).status, 201);
  });
});

describe('the billing job', () => {
  let co: string;
  let tok: string;
  const run = (days: number) => api.call('POST', '/admin/billing/run', { token: admin, body: { at: at(days) } });

  before(async () => {
    const a = await createAdmin('staff@basma.test', 'Staff', process.env.MIGRATION_DATABASE_URL, PASSWORD);
    const r = await api.call('POST', '/admin/auth/login', { body: { email: 'staff@basma.test', password: PASSWORD, totpCode: totp(a.totpSecret) } });
    assert.equal(r.status, 200, r.text);
    admin = r.body.accessToken;
    const reg = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Renew Co', ownerName: 'Rana', email: 'rana@renew.test', password: PASSWORD } });
    tok = reg.body.accessToken;
    co = reg.body.user.companyId;
  });

  const state = async () => (await db('select * from subscriptions where company_id = $1', [co]))[0];

  test('company tokens cannot use the admin billing routes', async () => {
    assert.equal((await api.call('GET', '/admin/billing/subscriptions', { token: owner })).status, 403);
  });

  test('a trial with 5 employees or fewer ends on the free plan', async () => {
    await run(15);
    const s = await state();
    assert.equal(s.plan, 'starter');
    assert.equal(s.status, 'active');
  });

  test('a renewal charges the saved card; a declined card is retried 3 times, then grace, then read-only', async () => {
    const start = new Date(Date.now() - 31 * DAY).toISOString().slice(0, 10);
    const end = new Date().toISOString().slice(0, 10);
    const { sealText } = await import('../dist/common/crypto.js');
    await db(`update subscriptions set plan = 'pro', status = 'active', period_start = $2, period_end = $3, card_token = $4, card_masked = 'x-1111' where company_id = $1`, [co, start, end, sealText('tok_ok')]);
    const before = fakeCharges.length;
    await run(0.1);
    assert.equal(fakeCharges.length, before + 1);
    let s = await state();
    assert.equal(s.status, 'active');
    assert.equal(String(s.period_end).slice(0, 10) > end, true);
    const paid = (await api.call('GET', '/billing/invoices', { token: tok })).body;
    assert.equal(paid[0].kind, 'renewal');
    assert.equal(paid[0].status, 'paid');
    assert.equal(paid[0].billedEmployees, 10);

    // Next period: the card is declined.
    await db(`update subscriptions set period_end = $2, card_token = $3 where company_id = $1`, [co, end, sealText('fail_card')]);
    await run(0.1);
    s = await state();
    assert.equal(s.status, 'past_due');
    assert.equal(s.failed_attempts, 1);
    await run(2.2);
    await run(4.3);
    s = await state();
    assert.equal(s.failed_attempts, 3);
    assert.equal(s.next_attempt_at, null);
    await run(5.9);
    assert.equal((await state()).status, 'past_due');
    await run(7.2);
    assert.equal((await state()).status, 'read_only');
    const n = await api.call('GET', '/notifications', { token: tok });
    assert.ok(n.body.items.some((x: any) => x.titleEn === 'The account is now read-only'));

    // Paying the open renewal turns it back on.
    const open = (await api.call('GET', '/billing/subscription', { token: tok })).body.openInvoice;
    const r = await api.call('POST', `/billing/invoices/${open.id}/pay`, { token: tok, body: { method: 'wallet' } });
    await payCheckout(orderOf(r.body.url), open.total);
    assert.equal((await state()).status, 'active');
  });

  test('a trial with more than 5 employees gets 7 days of grace', async () => {
    const reg = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Big Co', ownerName: 'Badr', email: 'badr@big.test', password: PASSWORD } });
    for (let i = 0; i < 6; i++) {
      const r = await api.call('POST', '/employees', { token: reg.body.accessToken, body: { code: `B-${i}`, fullName: `Big ${i}`, hireDate: '2024-01-01', basicSalary: 7000 } });
      assert.equal(r.status, 201);
    }
    await run(15);
    const [s] = await db('select * from subscriptions where company_id = $1', [reg.body.user.companyId]);
    assert.equal(s.status, 'past_due');
    assert.ok(s.grace_ends_at > new Date(Date.now() + 20 * DAY));
  });

  test('admin sees subscriptions, confirms a bank transfer and extends a trial', async () => {
    const list = (await api.call('GET', '/admin/billing/subscriptions', { token: admin })).body;
    assert.equal(list.length, 3);
    const bill = list.find((x: any) => x.companyId === companyId);
    const inv = (await api.call('GET', `/admin/billing/companies/${companyId}/invoices`, { token: admin })).body.find((i: any) => i.status === 'open');
    assert.ok(inv, 'an open invoice');
    const r = await api.call('POST', `/admin/billing/companies/${companyId}/invoices/${inv.id}/mark-paid`, { token: admin });
    assert.equal(r.status, 200, r.text);
    assert.equal((await db('select status from subscriptions where company_id = $1', [companyId]))[0].status, 'active');
    assert.ok(bill);
    const e = await api.call('POST', `/admin/billing/companies/${co}/extend-trial`, { token: admin, body: { days: 10 } });
    assert.equal(e.status, 200);
    assert.equal((await state()).status, 'trialing');
  });
});
