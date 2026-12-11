import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let mgr: string;
let staff: string;
let mgrId: string;
let staffId: string;
const PASSWORD = 'correct-horse-battery';
const NID = '29001010100015';
const IBAN = 'EG380019000500000000263180002';

async function login(email: string): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

/** The database as its owner, to look at what is really stored. */
async function owned<T>(fn: (c: InstanceType<typeof pg.Client>) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Audit Co', ownerName: 'Owner Person', email: 'owner@audit.test', password: PASSWORD } })).body.accessToken;
  const m = await api.call('POST', '/employees', {
    token: owner,
    body: { code: 'U-1', fullName: 'Manager One', hireDate: '2024-01-01', basicSalary: 15000, login: { email: 'mgr@audit.test', password: PASSWORD, role: 'manager' } },
  });
  mgrId = m.body.id;
  const s = await api.call('POST', '/employees', {
    token: owner,
    body: {
      code: 'U-2', fullName: 'Staff Two', nationalId: NID, bankName: 'CIB', bankAccount: IBAN, hireDate: '2024-01-01', basicSalary: 10000, managerId: mgrId,
      login: { email: 'staff@audit.test', password: PASSWORD, role: 'employee' },
    },
  });
  assert.equal(s.status, 201, s.text);
  staffId = s.body.id;
  mgr = await login('mgr@audit.test');
  staff = await login('staff@audit.test');
});
after(async () => api?.close());

describe('encryption at rest', () => {
  test('national ID and bank account are stored encrypted and read back', async () => {
    const row = await owned(async (c) => (await c.query('select * from employees where id = $1', [staffId])).rows[0]);
    assert.ok(!('national_id' in row) && !('bank_account' in row), 'plain columns are gone');
    assert.equal(row.national_id_enc.subarray(0, 4).toString(), 'BSE1');
    assert.ok(!row.national_id_enc.includes(Buffer.from(NID)));
    assert.ok(!row.bank_account_enc.includes(Buffer.from(IBAN)));

    const e = await api.call('GET', `/employees/${staffId}`, { token: owner });
    assert.equal(e.body.nationalId, NID);
    assert.equal(e.body.bankAccount, IBAN);
    // The employee sees their own; their manager doesn't see the national ID.
    assert.equal((await api.call('GET', '/employees/me', { token: staff })).body.nationalId, NID);
    assert.equal((await api.call('GET', `/employees/${staffId}`, { token: mgr })).body.nationalId, null);
  });

  test('the same national ID twice in one company is refused', async () => {
    const r = await api.call('POST', '/employees', { token: owner, body: { code: 'U-3', fullName: 'Copy', nationalId: NID, hireDate: '2024-01-01', basicSalary: 9000 } });
    assert.equal(r.status, 409);
  });

  test('uploaded files are encrypted; the download is the original', async () => {
    const pdf = Buffer.from('%PDF-1.4\nsecret contract\n%%EOF\n');
    const form = new FormData();
    form.append('kind', 'contract');
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'contract.pdf');
    const up = await fetch(`${api.url}/api/v1/documents/employee/${staffId}`, { method: 'POST', body: form, headers: { authorization: `Bearer ${owner}` } });
    assert.equal(up.status, 201);
    const doc = (await up.json()) as { id: string };
    const key = await owned(async (c) => (await c.query('select storage_key from employee_documents where id = $1', [doc.id])).rows[0].storage_key as string);
    const stored = await readFile(join(process.env.FILES_DIR!, key));
    assert.equal(stored.subarray(0, 4).toString(), 'BSE1');
    assert.ok(!stored.includes(Buffer.from('secret contract')));
    const down = await fetch(`${api.url}/api/v1/documents/${doc.id}/file`, { headers: { authorization: `Bearer ${owner}` } });
    assert.deepEqual(Buffer.from(await down.arrayBuffer()), pdf);
  });
});

describe('audit log', () => {
  test('a salary change is logged with before and after; the national ID only as changed', async () => {
    const r = await api.call('PATCH', `/employees/${staffId}`, { token: owner, body: { basicSalary: 11000, nationalId: '29105120100035' } });
    assert.equal(r.status, 200, r.text);
    const log = await api.call('GET', `/audit?entity=employee&entityId=${staffId}`, { token: owner });
    assert.equal(log.status, 200, log.text);
    const upd = log.body.items.find((x: any) => x.action === 'employee.update');
    assert.deepEqual(upd.changes.basicSalary, { from: 10000, to: 11000 });
    assert.deepEqual(upd.changes.nationalId, { changed: true });
    assert.equal(upd.actorName, 'Owner Person');
    assert.equal(upd.entityLabel, 'U-2 · Staff Two');
    assert.ok(!JSON.stringify(log.body).includes('29105120100035'));
    assert.ok(log.body.items.some((x: any) => x.action === 'employee.create'));

    // An edit that changes nothing leaves no entry.
    const before = log.body.items.length;
    await api.call('PATCH', `/employees/${staffId}`, { token: owner, body: { basicSalary: 11000 } });
    assert.equal((await api.call('GET', `/audit?entity=employee&entityId=${staffId}`, { token: owner })).body.items.length, before);
  });

  test('payroll calculation, approval, bank file and settings changes are logged', async () => {
    const run = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    assert.equal(run.status, 200, run.text);
    assert.equal((await api.call('POST', `/payroll/runs/${run.body.id}/approve`, { token: owner })).status, 200);
    const bank = await api.call('GET', `/payroll/runs/${run.body.id}/bank-file`, { token: owner });
    assert.match(bank.text, new RegExp(IBAN));
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { name: 'Audit Co 2' } })).status, 200);

    const pay = await api.call('GET', '/audit?entity=payroll', { token: owner });
    assert.deepEqual(pay.body.items.map((x: any) => x.action), ['payroll.bank_file', 'payroll.approve', 'payroll.calculate']);
    assert.equal(pay.body.items[1].entityLabel, '2026-11');
    const co = await api.call('GET', '/audit?entity=company', { token: owner });
    assert.deepEqual(co.body.items[0].changes.name, { from: 'Audit Co', to: 'Audit Co 2' });
  });

  test('only owners and HR can read it', async () => {
    assert.equal((await api.call('GET', '/audit', { token: mgr })).status, 403);
    assert.equal((await api.call('GET', '/audit', { token: staff })).status, 403);
  });

  test('rows cannot be changed, and a change made behind its back is detected', async () => {
    assert.deepEqual((await api.call('GET', '/audit/verify', { token: owner })).body.ok, true);
    await owned(async (c) => {
      await assert.rejects(c.query(`update audit_log set action = 'x'`), /cannot be changed/);
      await assert.rejects(c.query(`delete from audit_log`), /cannot be changed/);
      // Someone with full database access switches the guard off and edits a row.
      await c.query('alter table audit_log disable trigger audit_log_frozen');
      await c.query(`update audit_log set changes = '{"basicSalary":{"from":10000,"to":99999}}' where action = 'employee.update'`);
      await c.query('alter table audit_log enable trigger audit_log_frozen');
    });
    const v = await api.call('GET', '/audit/verify', { token: owner });
    assert.equal(v.body.ok, false);
    assert.ok(v.body.brokenAt > 0);
  });
});

describe('data export', () => {
  test('the employee downloads their own data; not someone else’s', async () => {
    const r = await api.call('GET', `/employees/${staffId}/export`, { token: staff });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.employee.fullName, 'Staff Two');
    assert.equal(r.body.employee.bankAccount, IBAN);
    assert.equal(r.body.account.email, 'staff@audit.test');
    assert.ok(Array.isArray(r.body.payslips) && r.body.payslips.length === 1);
    assert.equal(r.body.documents[0].kind, 'contract');
    assert.ok(!/password_hash|totp_secret|national_id_enc|BSE1/.test(r.text));

    assert.equal((await api.call('GET', `/employees/${mgrId}/export`, { token: staff })).status, 404);
    assert.equal((await api.call('GET', `/employees/${staffId}/export`, { token: mgr })).status, 404);
    assert.equal((await api.call('GET', `/employees/${staffId}/export`, { token: owner })).status, 200);

    const log = await api.call('GET', `/audit?action=employee.export&entityId=${staffId}`, { token: owner });
    assert.equal(log.body.items.length, 2);
  });
});
